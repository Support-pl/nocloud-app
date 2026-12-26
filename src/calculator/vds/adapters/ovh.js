// ovh vps / ovh cloud / ovh dedicated: products are keyed "<duration> <planCode>" in plan.products, the chosen
// tariff is sel.config.planCode, everything else (duration, pricing mode, datacenter, image id) is derived.
import { formatPrice, getDisk } from "../lib.js";
import { defaultPlanId } from "../context.js";
import * as rules from "../rules.js";
import { isCodeOrderable, isOsAvailable } from "../vpsAvailability.js";
import { merge } from "../selection.js";
import {
  addonUuids,
  baseInstance,
  createOptions,
  createReconciler,
  hasAddons,
  isEmpty,
  planOf,
} from "./common.js";

// period of the page -> OVH pricing mode (hooks/cloud/products.js `mode`)
export const MODE = { Annually: "upfront12", Biennially: "upfront24", Hourly: "hourly", Monthly: "default", Daily: "default" };

const durationMode = (duration) =>
  ({ P1H: "hourly", P1Y: "upfront12", P2Y: "upfront24" })[duration] ?? "default";

const PERIOD_OF_MODE = { upfront12: "Annually", upfront24: "Biennially", default: "Monthly", monthly: "Monthly", hourly: "Hourly" };

const PERIOD_LABEL = { Annually: "annually", Biennially: "biennially", Monthly: "ssl_product.Monthly", Hourly: "ssl_product.Hourly" };

// vps / dedicated do not sell hourly
const sellsHourly = (type) => type === "ovh cloud";

// the old page patched these into the product resources in place (cpu from meta, disk = drive_size), and the
// patched object is what the cloud order sent: keep the same shape
export function normalizedResources(product) {
  const resources = { ...(product?.resources ?? {}) };

  if (product?.meta?.cpu) resources.cpu = product.meta.cpu;
  if (!product?.meta?.disk) resources.disk = resources.drive_size;

  return resources;
}

// the products of a plan grouped by planCode (old hooks/cloud/products.js getOvhProducts)
export function ovhProducts(plan) {
  const result = [];

  Object.entries(plan?.products ?? {}).forEach(([key, product]) => {
    const [duration, value] = key.split(" ");
    const { title, price, meta = {}, group, public: enabled } = product;

    if (!enabled) return;
    const period = { price, duration, pricingMode: durationMode(duration), key };
    const found = result.find((item) => item.value === value);

    if (found) {
      found.periods.push(period);
      return;
    }
    const resources = normalizedResources(product);

    result.push({ value, title, resources, group, periods: [period], datacenter: meta.datacenter, price });
  });

  if (plan?.type === "ovh vps") sortVps(result);

  return result;
}

// the old comparator, kept as is: the order of the tariffs is part of what customers see
function sortVps(products) {
  products.sort((a, b) => {
    const resA = a.value.split("-");
    const resB = b.value.split("-");
    const isCpuEqual = resB.at(-3) === resA.at(-3);
    const isRamEqual = resB.at(-2) === resA.at(-2);

    if (isCpuEqual && isRamEqual) return resA.at(-1) - resB.at(-1);
    if (isCpuEqual) return resA.at(-2) - resB.at(-2);
    return resA.at(-3) - resB.at(-3);
  });
}

const regionOf = (ctx) => ctx.location?.extra?.region;

const DC_KEY = { "ovh vps": "vps_datacenter", "ovh cloud": "cloud_datacenter", "ovh dedicated": "dedicated_datacenter" };
const OS_KEY = { "ovh vps": "vps_os", "ovh cloud": "cloud_os", "ovh dedicated": "dedicated_os" };

// OVH reports one "dedicated" os list per duration: monthly products use P1M, the rest P1Y
const osDuration = (type, period) => (type === "ovh dedicated" ? (period === "Monthly" ? "P1M" : "P1Y") : MODE[period] === "default" ? "P1M" : "P1H");

// ram / disk addons of a dedicated product
const ramOf = (id = "") => parseInt(id.split(" ").at(-1).split("-")[1] ?? 0);

function diskTypeOf(id = "") {
  if (id.includes("hybrid")) return "SSD + HDD";
  if (id.match(/[0-9]x[0-9]{1,}sa/g)) return "HDD";
  return "SSD";
}

export function createOvhAdapter(type) {
  const kind = type.split(" ")[1];
  const adapter = {
    type,

    // ---- the catalog of this location
    catalog(ctx, sel) {
      const region = regionOf(ctx);
      const list = ovhProducts(planOf(ctx, sel)).filter(({ datacenter }) => datacenter?.includes(region));

      if (kind !== "vps") list.sort((a, b) => a.periods[0].price - b.periods[0].price);

      return list;
    },

    productOfCode: (ctx, sel, code = sel.config.planCode) => adapter.catalog(ctx, sel).find(({ value }) => value === code),

    steps(ctx, sel) {
      const result = ["location", "plan", "os"];

      if (kind !== "cloud" && hasAddons(ctx, planOf(ctx, sel), adapter.resolveProduct(ctx, sel)?.product)) result.push("addons");
      return result;
    },

    periods(ctx, sel) {
      const item = adapter.productOfCode(ctx, sel);
      const list = [];

      item?.periods.forEach(({ pricingMode }) => {
        const value = PERIOD_OF_MODE[pricingMode];

        if (!value || list.some((el) => el.value === value)) return;
        if (value === "Hourly" && !sellsHourly(type)) return;
        list.push({ value, label: PERIOD_LABEL[value] });
      });

      return list;
    },

    // the tariffs offered to the customer: vps groups, titles for the others
    products(ctx, sel) {
      const catalog = adapter.catalog(ctx, sel);

      if (kind === "vps") return [...new Set(catalog.map(({ group }) => group))];
      return [...new Set(catalog.map(({ title }) => title))];
    },

    // vps: the ram / disk / cpu variants of the chosen group
    variants(ctx, sel) {
      const item = adapter.productOfCode(ctx, sel);
      const cpu = new Set();
      const ram = new Set();
      const disk = new Set();

      adapter.catalog(ctx, sel)
        .filter(({ group }) => group === item?.group)
        .forEach(({ resources }) => {
          cpu.add(resources.cpu);
          ram.add(resources.ram / 1024);
          disk.add(resources.disk / 1024);
        });

      const sort = (set) => Array.from(set).sort((a, b) => a - b);

      return { cpu: sort(cpu), ram: sort(ram), disk: sort(disk) };
    },

    // vps: the planCode of a group with the given ram / disk (GB)
    codeFor(ctx, sel, { group, ram, disk }) {
      const found = adapter.catalog(ctx, sel).find(
        (item) => item.group === group && (ram === undefined || item.resources.ram / 1024 === ram) && (disk === undefined || item.resources.disk / 1024 === disk),
      );

      return found?.value;
    },

    resolveProduct(ctx, sel) {
      const plan = planOf(ctx, sel);
      const item = adapter.productOfCode(ctx, sel);
      const mode = MODE[sel.period];
      const period = item?.periods.find(({ pricingMode }) => pricingMode === mode);

      if (!plan || !period) return null;

      return { key: period.key, product: { ...plan.products[period.key], key: period.key }, plan, catalogPlan: plan, duration: period.duration, pricingMode: period.pricingMode };
    },

    // ---- vps: stock
    isCodeOrderable: (ctx, code, sel) => {
      const osNames = adapter.osNamesOfCode(ctx, sel, code);

      return isCodeOrderable(ctx.availability, code, osNames);
    },

    osNamesOfCode(ctx, sel, code) {
      const plan = planOf(ctx, sel);
      const uuids = new Set(
        Object.entries(plan?.products ?? {})
          .filter(([key]) => key.split(" ")[1] === code)
          .flatMap(([, product]) => product.addons ?? []),
      );

      return ctx.addons.filter((addon) => uuids.has(addon.uuid) && addon.meta?.type === "os").map(({ title }) => title);
    },

    // ---- images (the "os" step)
    images(ctx, sel) {
      const plan = planOf(ctx, sel);
      const resolved = adapter.resolveProduct(ctx, sel);

      if (kind === "vps") {
        const planProducts = Object.entries(plan?.products ?? {}).filter(([, { title }]) => title === sel.productSize);
        const product = resolved ? resolved.product : planProducts[0]?.[1];

        if (!product) return [];
        const code = sel.config.planCode;

        return ctx.addons
          .filter((a) => product.addons?.includes(a.uuid) && a.meta?.type == "os")
          .map((os) => {
            const price = os.periods?.[product.period];
            // no price for the period => not sold for it, unless the image is free in every period
            const isFree = Object.values(os.periods ?? {}).every((value) => !value);
            const unpriced = price === undefined && !isFree;

            return {
              id: os.uuid,
              uuid: os.uuid,
              name: os.title,
              price: formatPrice(price, ctx.currency),
              rawPrice: price ?? 0,
              unpriced,
              unavailable: unpriced || !isOsAvailable(ctx.availability, code, os.title),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
      }
      if (kind === "dedicated") {
        const product = plan?.products?.[`${osDuration(type, sel.period)} ${sel.config.planCode}`];
        const os = product?.meta?.os ? [...product.meta.os].sort() : [];

        return os.map((name) => ({ id: name, name, price: 0, unavailable: false }));
      }
      // cloud
      const region = regionOf(ctx);
      const period = osDuration(type, sel.period);
      const product = Object.values(plan?.products ?? {}).find(
        (p) => p.title === sel.productSize && p.resources?.period === period && p.meta?.region === region,
      );
      // the comparator is boolean on purpose: it decides the order the old page showed (and the index it sent)
      const os = product?.meta?.os ? [...product.meta.os].sort((a, b) => a.name < b.name) : [];

      return os.map(({ name, id }) => ({ id, name, price: 0, unavailable: false }));
    },

    // the os the customer clicked: the old page kept the index of the image as os.id and sent it as template_id
    // (vps images that were only defaulted keep -1)
    pickOs(ctx, sel, name) {
      const index = adapter.images(ctx, sel).findIndex((image) => image.name === name);

      return { id: index, name };
    },

    // ---- dedicated: ram / disk of the product
    resourceOptions(ctx, sel) {
      const plan = planOf(ctx, sel);
      const entries = Object.entries(plan?.products ?? {});
      const first = entries.find(([key]) => key.includes(sel.config.planCode))?.[1];
      const ram = [];
      const disk = [];

      first?.addons?.forEach((uuid) => {
        const resource = ctx.addons.find((a) => a.uuid === uuid);
        const id = resource?.meta?.id;

        if (!resource || !resource.public || !id) return;
        if (id.includes("ram")) {
          const value = ramOf(id);

          if (!ram.some((item) => item.value === value)) ram.push({ value, label: resource.title });
        }
        if (id.includes("raid")) {
          const value = getDisk(id);

          if (!disk.some((item) => item.value === value)) disk.push({ value, label: resource.title, type: diskTypeOf(id) });
        }
      });

      return { ram, disk };
    },

    // the ram / disk addon the chosen sizes mean (for the price)
    resourceAddons(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const uuids = new Set(resolved?.product.addons ?? []);
      const candidates = ctx.addons.filter((a) => uuids.has(a.uuid));
      const ram = candidates.find(({ meta }) => (meta?.id ?? "").includes("ram") && ramOf(meta.id) === sel.resources.ram);
      const disk = candidates.find(
        ({ meta }) => (meta?.id ?? "").includes("raid") && getDisk(meta.id) * 1024 === sel.resources.disk.size,
      );

      return { ram, disk };
    },

    // ---- addon groups (the "addons" step)
    addonGroups(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const plan = planOf(ctx, sel);

      if (!resolved || kind === "cloud") return {};
      const uuids = new Set(addonUuids(plan, resolved.product));
      const result = kind === "vps" ? { backup: {}, snapshot: {}, disk: {}, storage: {} } : { "Public network": {}, "Private network": {} };

      ctx.addons
        .filter(({ uuid }) => uuids.has(uuid))
        .forEach(({ uuid, title, periods, meta, system, group, public: enabled }) => {
          let key;

          if (kind === "vps") {
            const addonGroup = ["backup", "snapshot", "disk", "storage"].find((name) => (meta?.key ?? "").toLowerCase().includes(name));

            key = system && addonGroup ? addonGroup : group;
            if (!enabled || (group !== plan.uuid && system)) return;
            if (system && !addonGroup) return;
          } else {
            const addonGroup = ["bandwidth", "traffic", "vrack"].find((name) => (meta?.key ?? "").toLowerCase().includes(name));
            const id = meta?.id ?? "";
            const [, , addonKey] = id.split(" ");

            key = system && addonGroup ? addonGroup : group;
            if (addonKey?.startsWith("bandwidth") || id.includes("traffic")) key = "Public network";
            else if (id.includes("vrack")) key = "Private network";
            if (!enabled || (group !== plan.uuid && system)) return;
            if (system && !addonGroup) return;
          }
          if (!result[key]) result[key] = {};

          result[key][uuid] = {
            uuid,
            title,
            price: periods?.[resolved.product.period] ?? 0,
            required: kind === "vps" ? !!meta?.required : false,
          };
        });

      return result;
    },

    // a mandatory group (a free or required item) always has something selected: the cheapest
    mandatoryDefaults(ctx, sel, addons = sel.addons) {
      const next = [...addons];

      Object.values(adapter.addonGroups(ctx, sel)).forEach((group) => {
        const items = Object.values(group);

        if (items.some(({ uuid }) => next.includes(uuid))) return;
        if (!items.some((item) => item.price === 0 || item.required)) return;
        const [cheapest] = [...items].sort((a, b) => a.price - b.price);

        if (cheapest) next.push(cheapest.uuid);
      });

      return next;
    },

    // ---- defaults: everything that is still empty (the plan of the showcase, the tariff, the period, the
    // cheapest orderable os of a vps...). Fields the customer already filled are never touched.
    defaults(ctx, sel) {
      const patch = {};

      if (isEmpty(sel.planId) && ctx.locationId) {
        const planId = defaultPlanId({ showcases: ctx.showcases, showcaseId: ctx.showcaseId, locationId: ctx.locationId, filteredPlans: ctx.filteredPlans });

        if (planId) patch.planId = planId;
      }
      const filled = merge(sel, patch);

      return merge(patch, adapter.reconcile(ctx, filled).patch);
    },

    // the tariff the page starts with
    defaultCode(ctx, sel) {
      const catalog = adapter.catalog(ctx, sel);

      if (catalog.length < 1) return "";
      if (kind === "vps") {
        const groups = adapter.products(ctx, sel);
        const groupCode = (group) => catalog.find((item) => item.group === group)?.value;
        const first = groups[1] ?? groups[0];

        if (isCodeOrderable(ctx.availability, groupCode(first), adapter.osNamesOfCode(ctx, sel, groupCode(first)))) return groupCode(first);
        const orderable = groups.find((group) => adapter.isCodeOrderable(ctx, groupCode(group), sel));

        return groupCode(orderable ?? first);
      }

      // old code: sortedProducts[1].title crashed on a location with one tariff
      return (catalog[1] ?? catalog[0]).value;
    },

    // ---- keep what is valid, reset (and report) what is not
    reconcile(ctx, sel) {
      const r = createReconciler(sel);
      const was = (field) => !isEmpty(sel[field]);

      if (ctx.filteredPlans.length > 0 && !ctx.filteredPlans.some(({ uuid }) => uuid === sel.planId)) {
        const planId = defaultPlanId({ showcases: ctx.showcases, showcaseId: ctx.showcaseId, locationId: ctx.locationId, filteredPlans: ctx.filteredPlans });

        if (was("planId")) r.reset("planId", "unavailable", planId);
        else r.set("planId", planId);
      }

      const catalog = adapter.catalog(ctx, r.sel);

      if (catalog.length < 1) return r.result();

      // tariff
      const code = r.sel.config.planCode;
      const known = catalog.some(({ value }) => value === code);

      if (!known) {
        // a restored order / ?product= names the tariff by its title
        const byTitle = isEmpty(code) && !isEmpty(r.sel.productSize) ? catalog.find(({ title }) => title === r.sel.productSize)?.value : undefined;
        const next = byTitle ?? adapter.defaultCode(ctx, r.sel);

        if (!isEmpty(code)) r.reset("config.planCode", "unavailable", next);
        else r.set("config.planCode", next);
      } else if (kind === "vps" && !r.sel.config.planPicked && !adapter.isCodeOrderable(ctx, code, r.sel)) {
        // the default was a guess made before the stock was known
        const orderable = adapter.defaultCode(ctx, r.sel);

        if (orderable !== code) r.set("config.planCode", orderable);
      }

      const item = adapter.productOfCode(ctx, r.sel);

      r.set("productSize", item.title);

      // period
      const periods = adapter.periods(ctx, r.sel);

      if (periods.length > 0 && !periods.some(({ value }) => value === r.sel.period)) {
        if (was("period")) r.reset("period", "unavailable", periods[0].value);
        else r.set("period", periods[0].value);
      }

      // sizes
      const { resources } = item;

      r.set("resources.cpu", +resources.cpu);
      r.set("network.public.count", 1);
      if (kind === "vps") {
        r.set("resources.ram", resources.ram / 1024);
        r.set("resources.disk", { size: +resources.disk, type: "SSD" });
      } else if (kind === "cloud") {
        r.set("resources.ram", +(resources.ram / 1000).toFixed(2));
        r.set("resources.disk", { size: resources.drive_size, type: "SSD" });
      } else {
        const options = adapter.resourceOptions(ctx, r.sel);
        const ramOk = options.ram.some(({ value }) => value === r.sel.resources.ram);
        const disk = options.disk.find(({ value }) => value * 1024 === r.sel.resources.disk.size);

        if (options.ram.length > 0 && !ramOk) {
          if (!isEmpty(sel.config.planCode) && sel.resources.ram > 1 && sel.config.planCode === r.sel.config.planCode) r.reset("resources.ram", "unavailable", options.ram[0].value);
          else r.set("resources.ram", options.ram[0].value);
        }
        if (options.disk.length > 0 && !disk) {
          const first = options.disk[0];
          const value = { size: first.value * 1024, type: first.type };

          if (!isEmpty(sel.config.planCode) && sel.resources.disk.size > 0 && sel.config.planCode === r.sel.config.planCode) r.reset("resources.disk", "unavailable", value);
          else r.set("resources.disk", value);
        } else if (disk && disk.type !== r.sel.resources.disk.type) {
          r.set("resources.disk.type", disk.type);
        }
      }

      // os
      const images = adapter.images(ctx, r.sel);
      const osName = r.sel.os.name;
      const current = images.find(({ name }) => name === osName);
      const pick = () => {
        if (kind === "vps") return [...images].filter(({ unavailable }) => !unavailable).sort((a, b) => a.rawPrice - b.rawPrice)[0];
        return images.length === 1 ? images[0] : undefined;
      };

      if (images.length > 0 || kind === "vps") {
        if (current && !current.unavailable) {
          // keep
        } else if (!isEmpty(osName)) {
          const next = pick();

          r.reset("os", current ? "outOfStock" : "unavailable", { id: kind === "vps" ? -1 : next ? images.indexOf(next) : "", name: next?.name ?? "" });
        } else {
          const next = pick();

          if (next) r.set("os", { id: kind === "vps" ? -1 : images.indexOf(next), name: next.name });
        }
      }

      // addons: offered ones, plus the mandatory defaults. The addon uuids belong to one duration of the product:
      // after a period change the same addon (same meta.key) of the new duration takes the place of the old one.
      if (kind !== "cloud") {
        const groups = adapter.addonGroups(ctx, r.sel);
        const offered = Object.values(groups).flatMap((group) => Object.values(group));
        const offeredIds = new Set(offered.map(({ uuid }) => uuid));
        const isOsAddon = (uuid) => ctx.addons.find((a) => a.uuid === uuid)?.meta?.type === "os";
        const kept = [];

        if (ctx.addons.length > 0) {
          r.sel.addons.forEach((uuid) => {
            if (offeredIds.has(uuid)) return kept.push(uuid);
            // the os addon is derived from the chosen image
            if (kind === "vps" && isOsAddon(uuid)) return;
            const old = ctx.addons.find((a) => a.uuid === uuid);
            const twin = old && offered.find((item) => ctx.addons.find((a) => a.uuid === item.uuid)?.meta?.key === old.meta?.key);

            if (twin) kept.push(twin.uuid);
            else r.resets.push({ field: "addons", reason: "unavailable", details: uuid });
          });
          const next = adapter.mandatoryDefaults(ctx, r.sel, [...new Set(kept)]);
          const withOs = next;

          if (withOs.length !== r.sel.addons.length || withOs.some((uuid, i) => uuid !== r.sel.addons[i])) r.set("addons", withOs);
        }
      } else if (r.sel.addons.length > 0) {
        r.set("addons", []);
      }

      return r.result();
    },

    // ---- money (hooks/cloud/prices.js + the priceOVH the panels kept)
    price(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const lines = [];
      let periodic = 0;
      let installation = 0;
      let installationWithPromo = 0;

      if (resolved) {
        const { product } = resolved;
        const add = (key, label, amount) => {
          amount = Number.isFinite(amount) ? amount : 0;
          lines.push({ key, label, amount });
          periodic += amount;
        };

        add("plan", product.title, product.price);
        if (kind === "vps") {
          const image = adapter.images(ctx, sel).find(({ name }) => name === sel.os.name);

          if (image && image.price) add("os", image.name, +image.price);
        }
        if (kind === "dedicated") {
          const { ram, disk } = adapter.resourceAddons(ctx, sel);

          if (ram) add("ram", ram.title, ram.periods?.[product.period] ?? 0);
          if (disk) add("disk", disk.title, disk.periods?.[product.period] ?? 0);
        }
        Object.entries(adapter.addonGroups(ctx, sel)).forEach(([group, items]) => {
          const picked = Object.values(items).find(({ uuid }) => sel.addons.includes(uuid));

          if (picked) add(`addon:${group}`, picked.title || group, picked.price);
        });
        installation = product.installationFee ?? 0;
        installationWithPromo = ctx.promoPlan ? (ctx.promoPlan.products?.[resolved.key]?.installationFee ?? 0) : installation;
      }
      const total = periodic + installation;
      const totalWithPromo = periodic + installationWithPromo;

      if (installation) lines.push({ key: "installation", label: "installation", amount: installation });

      return {
        period: sel.period,
        periodic,
        installation,
        discount: ctx.promoPlan ? Math.max(total - totalWithPromo, 0) : 0,
        total,
        totalWithPromo,
        isSaleApply: !!ctx.promoPlan,
        lines,
        display: {
          periodic: formatPrice(periodic, ctx.currency),
          installation: formatPrice(installation, ctx.currency),
          total: formatPrice(total, ctx.currency),
          totalWithPromo: formatPrice(totalWithPromo, ctx.currency),
        },
      };
    },

    // the "from" price of the location step: the cheapest public product of the period in this datacenter
    previewPrice(ctx, sel) {
      const plan = planOf(ctx, sel);
      const region = regionOf(ctx);
      const mode = MODE[sel.period];
      const found = Object.entries(plan?.products ?? {})
        .filter(([key, p]) => p.public && p.meta?.datacenter?.includes(region) && durationMode(key.split(" ")[0]) === mode)
        .sort(([, a], [, b]) => a.price - b.price)[0];

      if (!found) return null;
      const periodic = found[1].price;
      const installation = found[1].installationFee ?? 0;

      return { period: sel.period, periodic, installation, discount: 0, total: periodic + installation, totalWithPromo: periodic + installation, lines: [] };
    },

    // ---- validation
    validate(ctx, sel, step = "all") {
      const errors = {};
      const add = (field, error, at) => {
        if (error && !errors[field]) errors[field] = { ...error, step: at };
      };
      const all = step === "all" || step === "order";

      if (all || step === "location") {
        if (!ctx.location) add("locationId", { code: "location.required", params: {} }, "location");
        else if (ctx.filteredPlans.length < 1) add("planId", { code: "plan.empty", params: {} }, "location");
      }
      if ((all || step === "plan") && ctx.location) {
        if (adapter.catalog(ctx, sel).length < 1) add("planCode", { code: "plan.empty", params: {} }, "plan");
        else if (!adapter.resolveProduct(ctx, sel)) add("period", { code: "period.unavailable", params: {} }, "plan");
        else if (kind === "vps" && !adapter.isCodeOrderable(ctx, sel.config.planCode, sel)) add("planCode", { code: "plan.outOfStock", params: {} }, "plan");
      }
      if ((all || step === "os") && ctx.location) {
        const image = adapter.images(ctx, sel).find(({ name }) => name === sel.os.name);

        if (isEmpty(sel.os.name)) add("os", { code: "os.required", params: {} }, "os");
        else if (image?.unavailable) add("os", { code: "os.outOfStock", params: {} }, "os");
        add("vmName", rules.vmName(sel.access.vmName), "os");
        if (kind === "cloud" && isEmpty(sel.access.sshKey)) add("sshKey", { code: "ssh.required", params: {} }, "os");
      }
      if (all && ctx.isLogged && isEmpty(sel.namespaceId)) {
        add("namespaceId", { code: "namespace.required", params: {} }, "location");
      }

      return errors;
    },

    // ---- order
    payload(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const plan = planOf(ctx, sel);
      const images = adapter.images(ctx, sel);
      const image = images.find(({ name }) => name === sel.os.name);
      const instance = baseInstance(ctx, sel, plan, {
        username: sel.access.username,
        password: sel.access.password,
        hostname: undefined,
      });

      instance.product = resolved?.key;
      instance.config = {
        ...instance.config,
        planCode: sel.config.planCode,
        duration: resolved?.duration,
        pricingMode: resolved?.pricingMode,
        ...(kind === "cloud" ? { monthlyBilling: resolved?.duration === "P1M" } : {}),
        configuration: {
          [DC_KEY[type]]: regionOf(ctx),
          [OS_KEY[type]]: kind === "cloud" ? image?.id : (image?.name ?? sel.os.name),
        },
        addons: [],
        type: kind,
      };

      if (kind === "vps") {
        const osUuids = images.map(({ uuid }) => uuid);

        instance.addons = [...sel.addons.filter((uuid) => !osUuids.includes(uuid)), ...(image?.uuid ? [image.uuid] : [])];
      }
      if (kind === "cloud") {
        instance.resources = { ...normalizedResources(resolved?.product), ips_private: 0, ips_public: 1 };
      }

      return { instance, createOptions: createOptions(ctx, sel) };
    },
  };

  return adapter;
}

export const ovhVps = createOvhAdapter("ovh vps");
export const ovhCloud = createOvhAdapter("ovh cloud");
export const ovhDedicated = createOvhAdapter("ovh dedicated");

// ione / proxmox (aliased to ione) and ione-vpn: static plans with sized products and dynamic (pay as you go) plans
// whose sizes come from `meta.linkedPlan`.
import {
  formatPrice,
  getPeriods,
  hasHighCPU,
  usernameByOs,
} from "../lib.js";
import { defaultPlanId } from "../context.js";
import * as rules from "../rules.js";
import { merge } from "../selection.js";
import {
  PERIOD_NAME,
  addonOf,
  addonUuids,
  baseInstance,
  createOptions,
  createReconciler,
  findProduct,
  hasAddons,
  ioneImages,
  isEmpty,
  periodicFrom,
  planOf,
} from "./common.js";

const MONTH_HOURS = 24 * 30;

const catalogPlanOf = (ctx, plan) =>
  plan?.kind === "DYNAMIC" ? (ctx.plans.find(({ uuid }) => uuid === plan.meta?.linkedPlan) ?? null) : plan;

function titles(products, { sorted }) {
  const values = Object.values(products ?? {});

  if (sorted) values.sort((a, b) => a.price - b.price).sort((a, b) => a.sorter - b.sorter);
  const result = [];

  values.forEach((product) => {
    if (!product.public) return;
    if (result.includes(product.title)) return;
    result.push(product.title);
  });

  return result;
}

// hourly price of the plan resources for the chosen sizes (hooks/cloud/prices.js getResourcesPrice)
function resourcesHourly(plan, sel) {
  let total = 0;

  for (const resource of plan?.resources ?? []) {
    const key = resource.key.toLowerCase();
    const price = resource.price || 0;

    if (key.includes("ip")) {
      total += (price / resource.period) * 3600 * sel.network.public.count;
    } else if (key.includes("drive")) {
      const type = sel.resources.disk.type.toLowerCase();

      if (key !== `drive_${type}`) continue;
      total += (price / resource.period) * 3600 * (sel.resources.disk.size / 1024);
    } else {
      const size = key === "cpu" ? sel.resources.cpu : key === "ram" ? sel.resources.ram : 0;

      total += (price / resource.period) * 3600 * size;
    }
  }

  return total;
}

// the monthly equivalent of the product price (hooks/cloud/prices.js getProductPrice)
function productMonthly(plan, key) {
  const values = Object.values(plan?.products ?? {}).filter((product) => product.public);
  const product = plan?.products?.[key];

  if (!product) return 0;
  const value = values.find((p) => p === product) ?? values.find(({ title }) => title === product.title);

  if (!value) return 0;
  return (value.price / value.period) * 3600 * 24 * 30;
}

const cheapestDrive = (plan) => {
  const drive = { type: "HDD", price: Infinity };

  plan?.resources?.forEach(({ key, price }) => {
    if (key.includes("drive") && price < drive.price) {
      drive.price = price;
      drive.type = key.split("_").at(-1).toUpperCase();
    }
  });

  return drive.type;
};

export function createIoneAdapter({ vpn = false } = {}) {
  const adapter = {
    type: vpn ? "ione-vpn" : "ione",

    // ---- structure
    steps(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const result = vpn ? ["location"] : ["location", "plan", "os"];

      if (hasAddons(ctx, planOf(ctx, sel), resolved?.product)) result.push("addons");
      return result;
    },

    periods(ctx, sel) {
      const list = getPeriods(sel.productSize, ctx.filteredPlans) ?? [];
      const seen = new Set();

      return list.filter(({ value }) => !seen.has(value) && seen.add(value));
    },

    products(ctx, sel) {
      const plan = planOf(ctx, sel);

      if (vpn) return titles(plan?.products, { sorted: false });
      return titles(catalogPlanOf(ctx, plan)?.products, { sorted: true });
    },

    hasHighCPU: (ctx) => hasHighCPU(ctx.filteredPlans),

    resolveProduct(ctx, sel) {
      return findProduct(ctx, sel);
    },

    images(ctx, sel) {
      return Object.entries(ioneImages(ctx, planOf(ctx, sel))).map(([id, image]) => ({ id, ...image }));
    },

    driveTypes(ctx, sel) {
      return (planOf(ctx, sel)?.resources ?? [])
        .filter(({ key }) => key.includes("drive"))
        .map(({ key }) => key.split("_").at(-1).toUpperCase());
    },

    diskLimits(ctx, sel) {
      const plan = planOf(ctx, sel);
      const resolved = adapter.resolveProduct(ctx, sel);
      const type = sel.resources.disk.type;
      const vars = ctx.provider?.vars ?? {};
      const min = resolved?.product.meta?.minDiskSize ?? (plan?.meta?.minDiskSize ? +plan.meta.minDiskSize[type] : 20);
      const max =
        resolved?.product.meta?.maxDiskSize ??
        (plan?.meta?.maxDiskSize ? +plan.meta.maxDiskSize[type] : (vars.max_drive_size?.value?.[type] ?? 480));

      return { min, max };
    },

    // ---- defaults for the empty fields
    defaults(ctx, sel) {
      const patch = {};
      const next = (path, value) => {
        const keys = path.split(".");

        keys.reduce((acc, key, i) => (acc[key] = i === keys.length - 1 ? value : (acc[key] ?? {})), patch);
      };

      if (isEmpty(sel.planId) && ctx.locationId) {
        const planId = defaultPlanId({
          showcases: ctx.showcases,
          showcaseId: ctx.showcaseId,
          locationId: ctx.locationId,
          filteredPlans: ctx.filteredPlans,
        });

        if (planId) next("planId", planId);
      }
      const current = { ...sel, ...patch };

      if (isEmpty(current.planId)) return patch;
      if (isEmpty(sel.productSize)) {
        const products = adapter.products(ctx, current);

        if (products.length > 0) next("productSize", (vpn || products.length >= 6 ? products[0] : (products[1] ?? products[0])));
      }
      const withProduct = { ...current, ...patch, productSize: patch.productSize ?? sel.productSize };

      if (isEmpty(sel.period)) {
        const period = adapter.periods(ctx, withProduct)[0]?.value;

        if (period) next("period", period);
      }

      if (isEmpty(sel.os.name)) {
        const [image] = adapter.images(ctx, current).filter(({ warning }) => !warning);

        if (image) {
          next("os.id", Number.isFinite(Number(image.id)) ? Number(image.id) : image.id);
          next("os.name", image.name);
        }
      }

      if (vpn && isEmpty(sel.access.vmName)) {
        const osName = patch.os?.name ?? sel.os.name;

        if (osName) {
          const name = `VPN Server ${osName}`;
          const count = 1 + (ctx.instances ?? []).filter((title) => `${title}`.startsWith(name)).length;

          next("access.vmName", name + (count > 1 ? ` ${count}` : ""));
        }
      }
      if (vpn && isEmpty(sel.access.password) && ctx.vpnPassword) next("access.password", ctx.vpnPassword);
      if (isEmpty(sel.access.sshKey)) {
        const key = ctx.service?.instancesGroups?.find(({ type }) => type && ctx.provider && ctx.provider.type === type.replace("proxmox", "ione"))?.config?.ssh;

        if (key) next("access.sshKey", key);
      }

      // the sizes and the account follow from what was just chosen
      return merge(patch, adapter.reconcile(ctx, merge(sel, patch), { changed: ["productSize"] }).patch);
    },

    // ---- keep what is valid, reset (and report) what is not
    reconcile(ctx, sel, { changed = [] } = {}) {
      const r = createReconciler(sel);
      const was = (field) => !isEmpty(sel[field]);

      // plan: must be one the showcase offers here
      const offered = (uuid) => ctx.filteredPlans.some((plan) => plan.uuid === uuid) || ctx.plans.some((plan) => plan.uuid === uuid && vpn);
      const linkedPlans = ctx.filteredPlans.map((plan) => plan.meta?.linkedPlan).filter(Boolean);

      if (ctx.filteredPlans.length > 0 && !(offered(sel.planId) || linkedPlans.includes(sel.planId))) {
        const planId = defaultPlanId({
          showcases: ctx.showcases,
          showcaseId: ctx.showcaseId,
          locationId: ctx.locationId,
          filteredPlans: ctx.filteredPlans,
        });

        if (was("planId")) r.reset("planId", "unavailable", planId);
        else r.set("planId", planId);
      }

      // product: one of the plan's sizes
      const products = adapter.products(ctx, r.sel);

      if (products.length > 0 && !products.includes(r.sel.productSize)) {
        const next = vpn || products.length >= 6 ? products[0] : (products[1] ?? products[0]);

        if (was("productSize")) r.reset("productSize", "unavailable", next);
        else r.set("productSize", next);
      }

      // period: one of the periods of that size
      const periods = adapter.periods(ctx, r.sel);

      if (periods.length > 0 && !periods.some(({ value }) => value === r.sel.period)) {
        if (was("period")) r.reset("period", "unavailable", periods[0].value);
        else r.set("period", periods[0].value);
      }

      // highCPU needs a product of that kind
      let resolved = adapter.resolveProduct(ctx, r.sel);

      if (!resolved && r.sel.highCPU) {
        const without = adapter.resolveProduct(ctx, { ...r.sel, highCPU: false });

        if (without) {
          r.reset("highCPU", "unavailable", false);
          resolved = without;
        }
      }

      // the plan follows the product (a size may live in another plan of the showcase)
      if (resolved && resolved.plan.uuid !== r.sel.planId) r.set("planId", resolved.plan.uuid);

      // sizes of the product
      if (resolved) {
        const { resources = {}, meta = {} } = resolved.product;
        const catalog = resolved.catalogPlan;
        const plan = resolved.plan;
        const productChanged = changed.some((key) => ["productSize", "highCPU", "planId", "locationId", "showcaseId"].includes(key));
        const type = catalog.meta?.preferedDiskType || r.sel.resources.disk.type || "SSD";

        r.set("resources.cpu", resources.cpu ?? 0);
        r.set("resources.ram", (resources.ram ?? 0) / 1024);

        if (vpn) {
          const preferred = plan.meta?.preferedDiskType || "SSD";

          if (productChanged || !r.sel.resources.disk.size) {
            r.set("resources.disk.type", preferred);
            r.set("resources.disk.size", (plan.meta?.minDiskSize?.[preferred] || 5) * 1024);
          }
        } else if (productChanged || !r.sel.resources.disk.size) {
          const minDisk = (catalog.meta?.minDiskSize ?? {})[type];
          const size = meta.minDiskSize ? meta.minDiskSize * 1024 : (resources.disk ?? (minDisk ?? 20) * 1024);

          r.set("resources.disk.type", type);
          r.set("resources.disk.size", size);
        }
      } else if (products.length === 0 && r.sel.resources.disk.size === 0) {
        r.set("resources.disk.size", 20 * 1024);
      }

      // os: one of the provider templates
      const images = adapter.images(ctx, r.sel);

      if (images.length > 0 && !isEmpty(r.sel.os.name) && !images.some(({ name }) => name === r.sel.os.name)) {
        const [image] = images.filter(({ warning }) => !warning);

        r.reset("os", "unavailable", { id: image ? (Number.isFinite(Number(image.id)) ? Number(image.id) : image.id) : "", name: image?.name ?? "" });
      }

      // addons: offered ones only, one per meta.tag
      const plan = resolved?.plan ?? planOf(ctx, r.sel);
      const offeredAddons = new Set(addonUuids(plan, resolved?.product).filter((uuid) => addonOf(ctx, uuid)));
      const tagged = new Map();
      const kept = [];

      if (ctx.addons.length > 0 || r.sel.addons.length === 0) {
        for (const uuid of r.sel.addons) {
          if (!offeredAddons.has(uuid)) {
            r.resets.push({ field: "addons", reason: "unavailable", details: uuid });
            continue;
          }
          const tag = addonOf(ctx, uuid)?.meta?.tag;

          if (tag && tagged.has(tag)) {
            r.resets.push({ field: "addons", reason: "conflict", details: tagged.get(tag) });
            kept.splice(kept.indexOf(tagged.get(tag)), 1);
          }
          if (tag) tagged.set(tag, uuid);
          kept.push(uuid);
        }
        if (kept.length !== r.sel.addons.length) r.set("addons", kept);
      }

      // mirrors
      const username = vpn ? "root" : usernameByOs(r.sel.os.name);

      if (r.sel.os.name && r.sel.access.username !== username) r.set("access.username", username);

      return r.result();
    },

    // toggles an addon; an addon with the same meta.tag replaces the other one
    toggleAddon(ctx, sel, uuid) {
      if (sel.addons.includes(uuid)) return { addons: sel.addons.filter((id) => id !== uuid) };
      const tag = addonOf(ctx, uuid)?.meta?.tag;
      const rest = tag ? sel.addons.filter((id) => addonOf(ctx, id)?.meta?.tag !== tag) : sel.addons;

      return { addons: [...rest, uuid] };
    },

    // ---- money
    price(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const plan = resolved?.plan ?? planOf(ctx, sel);
      const result = computePrice(ctx, sel, plan, resolved, ctx.promoPlan);

      return result;
    },

    // the "from" price of the location step: the cheapest size, the smallest resources
    previewPrice(ctx, sel) {
      const plan = planOf(ctx, sel);

      if (!plan || !sel.period) return null;
      const cheapest = Object.entries(plan.products ?? {})
        .filter(([, p]) => p.public)
        .sort(([, a], [, b]) => a.price - b.price)
        .find(([, p]) => adapter.periods(ctx, { ...sel, productSize: p.title }).some(({ value }) => value === sel.period) && isPeriod(p, sel.period));
      const driveType = cheapestDrive(plan);
      const product = cheapest?.[1];
      const preview = {
        ...sel,
        resources: {
          cpu: 1,
          ram: 1,
          disk: { type: driveType, size: product?.resources?.disk ?? product?.resources?.drive_size ?? 20 * 1024 },
        },
        network: { public: { count: 1 }, private: sel.network.private },
      };
      const resolved = cheapest ? { key: cheapest[0], product: { ...cheapest[1], key: cheapest[0] }, plan, catalogPlan: plan } : null;

      return computePrice(ctx, preview, plan, resolved, null);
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
      if (!vpn && (all || step === "plan") && ctx.location) {
        const products = adapter.products(ctx, sel);

        if (products.length > 0 && isEmpty(sel.productSize)) add("productSize", { code: "productSize.required", params: {} }, "plan");
        else if (products.length > 0 && !adapter.resolveProduct(ctx, sel)) add("period", { code: "period.unavailable", params: {} }, "plan");
      }
      if (!vpn && (all || step === "os") && ctx.location) {
        if (isEmpty(sel.os.name)) add("os", { code: "os.required", params: {} }, "os");
        add("vmName", rules.vmName(sel.access.vmName), "os");
        if (sel.os.name) add("username", rules.username(usernameByOs(sel.os.name)), "os");
        if (ctx.isLogged) {
          add("password", rules.ionePassword(sel.access.password) ?? rules.passwordStrength(ctx.passwordScore), "os");
        }
      }
      if (vpn && all && ctx.location) {
        if (!adapter.resolveProduct(ctx, sel)) add("period", { code: "period.unavailable", params: {} }, "location");
        add("vmName", rules.vmName(sel.access.vmName), "location");
      }
      if (all && ctx.isLogged && isEmpty(sel.namespaceId)) {
        add("namespaceId", { code: "namespace.required", params: {} }, "location");
      }

      return errors;
    },

    // ---- order
    payload(ctx, sel) {
      const resolved = adapter.resolveProduct(ctx, sel);
      const plan = resolved?.plan ?? planOf(ctx, sel);
      const instance = baseInstance(ctx, sel, plan, {
        username: vpn ? "root" : usernameByOs(sel.os.name),
        password: sel.access.password,
        hostname: undefined,
      });

      if (plan.kind === "STATIC" || plan.type !== "ione") instance.product = resolved?.key;

      return { instance, createOptions: createOptions(ctx, sel) };
    },

    // the `ovhConfig` of the old saved order format
    legacyConfig: () => ({ configuration: {}, addons: [] }),
  };

  return adapter;
}

const isPeriod = (product, period) =>
  ({ Hourly: 3600, Daily: 86400, Monthly: 2592000, Annually: 31536000, Biennially: 63072000 })[period] === +product.period;

function computePrice(ctx, sel, plan, resolved, promoPlan) {
  const currency = ctx.currency;
  const key = resolved?.key;
  const productPeriod = resolved?.product?.period;
  const selected = sel.addons
    .map((uuid) => addonOf(ctx, uuid))
    .filter(Boolean)
    .map((addon) => ({ addon, amount: addon.periods?.[productPeriod] }));
  const addonsPrice = selected.reduce((sum, { amount }) => (Number.isFinite(amount) ? sum + amount : sum), 0);

  const calc = (p) => {
    if (!p) return { periodic: 0, fee: 0 };
    const resourcesHour = resourcesHourly(p, sel);
    const resourcesPrice = p.type === "ione" ? resourcesHour * MONTH_HOURS : 0;
    const period = PERIOD_NAME[sel.period] ?? "";
    let price = period === "hour" ? resourcesHour : 0;

    if (p.kind === "STATIC") price = productMonthly(p, key);

    return {
      periodic: periodicFrom(period, price, resourcesPrice, addonsPrice),
      fee: p.kind === "STATIC" ? (p.products?.[key]?.installationFee ?? 0) : 0,
    };
  };

  const base = calc(plan);
  const sale = promoPlan ? calc(promoPlan) : base;
  const total = base.periodic + base.fee;
  const totalWithPromo = sale.periodic + sale.fee;
  const lines = [
    { key: "plan", label: "plan", amount: base.periodic - (PERIOD_NAME[sel.period] === "hour" ? 0 : addonsPrice) },
    ...selected.map(({ addon, amount }) => ({ key: `addon:${addon.uuid}`, label: addon.title, amount: Number.isFinite(amount) ? amount : 0, unpriced: !Number.isFinite(amount) })),
  ];

  if (base.fee) lines.push({ key: "installation", label: "installation", amount: base.fee });

  return {
    period: sel.period,
    periodic: base.periodic,
    installation: base.fee,
    discount: promoPlan ? Math.max(total - totalWithPromo, 0) : 0,
    total,
    totalWithPromo,
    isSaleApply: !!promoPlan,
    lines,
    display: {
      periodic: formatPrice(base.periodic, currency),
      installation: formatPrice(base.fee, currency),
      total: formatPrice(total, currency),
      totalWithPromo: formatPrice(totalWithPromo, currency),
    },
  };
}

export const ione = createIoneAdapter();

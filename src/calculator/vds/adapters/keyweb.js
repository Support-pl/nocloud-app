// keyweb: a static plan, one product per (size, period), the OS and the backup tiers are addons of the plan.
import { formatPrice, generateHostname, getPeriods, usernameByOs } from "../lib.js";
import { defaultPlanId } from "../context.js";
import * as rules from "../rules.js";
import { merge } from "../selection.js";
import {
  addonOf,
  addonUuids,
  baseInstance,
  createOptions,
  createReconciler,
  findProduct,
  hasAddons,
  isEmpty,
  planOf,
} from "./common.js";

const CYCLES = { Annually: "annually", Biennially: "biennially", Hourly: "hourly" };

// the plan's sizes: no public filter, price then sorter (old hooks/cloud/products.js getKeywebProducts)
function titles(plan) {
  const values = Object.values(plan?.products ?? {});

  values.sort((a, b) => a.price - b.price).sort((a, b) => a.sorter - b.sorter);
  const result = [];

  values.forEach(({ title }) => !result.includes(title) && result.push(title));

  return result;
}

// the addons offered for this product, by group: "backup" (system backup tiers) and every other plan group
export function addonGroups(ctx, plan, product) {
  const result = { backup: {} };
  const uuids = new Set(addonUuids(plan, product));

  ctx.addons
    .filter(({ uuid }) => uuids.has(uuid))
    .forEach(({ uuid, title, periods, meta, system, group, public: enabled }) => {
      const isBackup = (meta?.key ?? "").toLowerCase().includes("backup");
      const key = system && isBackup ? "backup" : group;

      if (!enabled || (group !== plan.uuid && system)) return;
      if (system && !isBackup) return;
      if (!result[key]) result[key] = {};

      result[key][uuid] = { uuid, title, required: !!system, price: periods?.[product.period] };
    });

  return result;
}

export function osImages(ctx, plan, product) {
  const uuids = new Set(addonUuids(plan, product));
  const list = [];

  ctx.addons
    .filter(({ uuid }) => uuids.has(uuid))
    .forEach(({ uuid, title, periods, meta, system, group, public: enabled }) => {
      if (title.toLowerCase().includes("disabled")) return;
      if (!system || !meta?.type?.includes("OS")) return;
      if (!enabled || group !== plan.uuid) return;
      list.push({ key: uuid, name: title, price: periods?.[product.period] });
    });

  return list;
}

// the default of a required group: the cheapest tier
function defaultOfGroup(group) {
  return Object.values(group)
    .filter(({ required }) => required)
    .sort((a, b) => a.price - b.price)[0];
}

export const keyweb = {
  type: "keyweb",

  steps(ctx, sel) {
    const resolved = keyweb.resolveProduct(ctx, sel);
    const result = ["location", "plan", "os"];

    if (hasAddons(ctx, planOf(ctx, sel), resolved?.product)) result.push("addons");
    return result;
  },

  periods: (ctx, sel) => getPeriods(sel.productSize, ctx.filteredPlans) ?? [],
  products: (ctx, sel) => titles(planOf(ctx, sel)),
  resolveProduct: (ctx, sel) => findProduct(ctx, sel),

  // the os the customer clicked: the old page kept the index of the image as os.id and sent it as template_id
  pickOs(ctx, sel, name) {
    return { id: keyweb.images(ctx, sel).findIndex((image) => image.name === name), name };
  },

  images(ctx, sel) {
    const resolved = keyweb.resolveProduct(ctx, sel);

    return resolved ? osImages(ctx, resolved.plan, resolved.product) : [];
  },

  addonGroups(ctx, sel) {
    const resolved = keyweb.resolveProduct(ctx, sel);

    return resolved ? addonGroups(ctx, resolved.plan, resolved.product) : {};
  },

  // everything that is still empty: the plan of the showcase, the size, the period (nothing the customer chose)
  defaults(ctx, sel) {
    const patch = {};

    if (isEmpty(sel.planId) && ctx.locationId) {
      const planId = defaultPlanId({
        showcases: ctx.showcases,
        showcaseId: ctx.showcaseId,
        locationId: ctx.locationId,
        filteredPlans: ctx.filteredPlans,
      });

      if (planId) patch.planId = planId;
    }

    return merge(patch, keyweb.reconcile(ctx, merge(sel, patch)).patch);
  },

  reconcile(ctx, sel) {
    const r = createReconciler(sel);
    const was = (field) => !isEmpty(sel[field]);

    if (ctx.filteredPlans.length > 0 && !ctx.filteredPlans.some(({ uuid }) => uuid === sel.planId)) {
      const planId = defaultPlanId({ showcases: ctx.showcases, showcaseId: ctx.showcaseId, locationId: ctx.locationId, filteredPlans: ctx.filteredPlans });

      if (was("planId")) r.reset("planId", "unavailable", planId);
      else r.set("planId", planId);
    }

    const products = keyweb.products(ctx, r.sel);

    if (products.length > 0 && !products.includes(r.sel.productSize)) {
      const next = products[1] ?? products[0];

      if (was("productSize")) r.reset("productSize", "unavailable", next);
      else r.set("productSize", next);
    }

    const periods = keyweb.periods(ctx, r.sel);

    if (periods.length > 0 && !periods.some(({ value }) => value === r.sel.period)) {
      if (was("period")) r.reset("period", "unavailable", periods[0].value);
      else r.set("period", periods[0].value);
    }

    const resolved = keyweb.resolveProduct(ctx, r.sel);

    if (resolved) {
      const { resources = {}, meta = {} } = resolved.product;

      r.set("resources.cpu", resources.cpu || 0);
      r.set("resources.ram", resources.ram || 0);
      r.set("resources.disk.size", (resources.disk || 0) * 1024);
      r.set("config.id", meta.keywebId);
      r.set("config.cycle", CYCLES[r.sel.period] ?? "monthly");

      // the OS image is an addon priced per product: it must exist for this product
      const images = osImages(ctx, resolved.plan, resolved.product);
      const osName = r.sel.os.name;

      if (!isEmpty(osName) && !images.some(({ name }) => name === osName)) {
        r.reset("os", "unavailable", { id: "", name: "" });
      }

      // addons: offered ones only, a required group always has its default
      const groups = addonGroups(ctx, resolved.plan, resolved.product);
      const offered = new Set(Object.values(groups).flatMap((group) => Object.keys(group)));
      const osUuids = new Set(images.map(({ key }) => key));
      const kept = r.sel.addons.filter((uuid) => offered.has(uuid) || osUuids.has(uuid));

      if (ctx.addons.length > 0 && kept.length !== r.sel.addons.length) {
        r.sel.addons.filter((uuid) => !kept.includes(uuid)).forEach((uuid) => r.resets.push({ field: "addons", reason: "unavailable", details: uuid }));
        r.set("addons", kept);
      }
      const current = r.sel.addons;
      const next = [...current];

      Object.values(groups).forEach((group) => {
        if (Object.keys(group).some((uuid) => next.includes(uuid))) return;
        const fallback = defaultOfGroup(group);

        if (fallback) next.push(fallback.uuid);
      });
      if (next.length !== current.length) r.set("addons", next);
    }

    // the host name follows the server name (it was wiped by the old calculator on every tariff/period change)
    if (!isEmpty(r.sel.access.vmName) && r.sel.access.hostname !== generateHostname(r.sel.access.vmName)) {
      r.set("access.hostname", generateHostname(r.sel.access.vmName));
    }
    if (r.sel.os.name && r.sel.access.username !== usernameByOs(r.sel.os.name)) {
      r.set("access.username", usernameByOs(r.sel.os.name));
    }

    return r.result();
  },

  price(ctx, sel) {
    const resolved = keyweb.resolveProduct(ctx, sel);
    const plan = resolved?.plan ?? planOf(ctx, sel);
    const currency = ctx.currency;
    const lines = [];
    let periodic = 0;

    if (resolved) {
      const { product } = resolved;
      const osImage = osImages(ctx, plan, product).find(({ name }) => name === sel.os.name);
      const groups = addonGroups(ctx, plan, product);

      lines.push({ key: "plan", label: "plan", amount: product.price });
      periodic += product.price;
      if (osImage?.price) {
        lines.push({ key: "os", label: osImage.name, amount: osImage.price });
        periodic += osImage.price;
      }
      Object.entries(groups).forEach(([group, items]) => {
        const picked = Object.values(items).find(({ uuid }) => sel.addons.includes(uuid));

        if (!picked) return;
        const amount = picked.price || 0;

        lines.push({ key: `addon:${group}`, label: picked.title, amount });
        periodic += amount;
      });
    }
    const fee = (id) => (id ? (id.products?.[resolved?.key]?.installationFee ?? 0) : 0);
    const installation = fee(plan);
    // the promo plan only moves the installation fee here, like in the old calculator
    const installationWithPromo = ctx.promoPlan ? fee(ctx.promoPlan) : installation;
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
        periodic: formatPrice(periodic, currency),
        installation: formatPrice(installation, currency),
        total: formatPrice(total, currency),
        totalWithPromo: formatPrice(totalWithPromo, currency),
      },
    };
  },

  // the cheapest public product of the chosen period
  previewPrice(ctx, sel) {
    const plan = planOf(ctx, sel);
    const values = Object.entries(plan?.products ?? {})
      .filter(([, p]) => p.public)
      .sort(([, a], [, b]) => a.price - b.price);
    const found = values.find(([, p]) => keyweb.periods(ctx, { ...sel, productSize: p.title }).some(({ value }) => value === sel.period) && isPeriod(p, sel.period));

    if (!found) return null;
    const periodic = found[1].price;
    const installation = found[1].installationFee ?? 0;

    return { period: sel.period, periodic, installation, discount: 0, total: periodic + installation, totalWithPromo: periodic + installation, lines: [] };
  },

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
      if (keyweb.products(ctx, sel).length < 1) add("productSize", { code: "plan.empty", params: {} }, "plan");
      else if (!keyweb.resolveProduct(ctx, sel)) add("period", { code: "period.unavailable", params: {} }, "plan");
    }
    if ((all || step === "os") && ctx.location) {
      if (isEmpty(sel.os.name)) add("os", { code: "os.required", params: {} }, "os");
      add("vmName", rules.vmName(sel.access.vmName), "os");
      add("hostname", rules.hostname(generateHostname(sel.access.vmName)), "os");
      if (sel.os.name) add("username", rules.username(usernameByOs(sel.os.name)), "os");
      if (ctx.isLogged) add("password", rules.keywebPassword(sel.access.password) ?? rules.passwordStrength(ctx.passwordScore), "os");
    }
    if (all && ctx.isLogged && isEmpty(sel.namespaceId)) {
      add("namespaceId", { code: "namespace.required", params: {} }, "location");
    }

    return errors;
  },

  payload(ctx, sel) {
    const resolved = keyweb.resolveProduct(ctx, sel);
    const plan = resolved?.plan ?? planOf(ctx, sel);
    const images = resolved ? osImages(ctx, plan, resolved.product) : [];
    const osImage = images.find(({ name }) => name === sel.os.name);
    const hostname = sel.access.hostname || generateHostname(sel.access.vmName);
    const username = usernameByOs(sel.os.name);
    const instance = baseInstance(ctx, sel, plan, {
      username,
      password: sel.access.password,
      hostname,
    });

    instance.product = resolved?.key;
    // the OS image is an addon too
    instance.addons = [...sel.addons.filter((uuid) => !images.some(({ key }) => key === uuid)), ...(osImage ? [osImage.key] : [])];
    instance.config = {
      configurations: sel.config.configurations ?? {},
      id: resolved?.product.meta?.keywebId,
      cycle: CYCLES[sel.period] ?? "monthly",
      ...instance.config,
    };
    instance.resources = {};

    return { instance, createOptions: createOptions(ctx, sel) };
  },
};

const isPeriod = (product, period) =>
  ({ Hourly: 3600, Daily: 86400, Monthly: 2592000, Annually: 31536000, Biennially: 63072000 })[period] === +product.period;

export { addonOf };

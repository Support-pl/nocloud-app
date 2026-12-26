// Helpers shared by the adapters (pure).
import { getTarification, isHighCPUProduct, numericId } from "../lib.js";
import { merge } from "../selection.js";

export const planOf = (ctx, sel) => ctx.plans.find(({ uuid }) => uuid === sel.planId) ?? null;

export const addonOf = (ctx, uuid) => ctx.addons.find((addon) => addon.uuid === uuid);

// the addon uuids a plan + product refer to (the old "addons exist" test)
export function addonUuids(plan, product) {
  return [...(product?.addons ?? []), ...(plan?.addons ?? [])];
}

export function hasAddons(ctx, plan, product) {
  return addonUuids(plan, product).some((uuid) => addonOf(ctx, uuid));
}

// the generic plan lookup of hooks/cloud/plans.js setProduct for every type but ione DYNAMIC and ovh cloud:
// the first filtered plan with a product of this title / period / highCPU flag
export function findProduct(ctx, sel, { dynamicHourly = true, byKey = null } = {}) {
  if (!sel.period || !sel.productSize) return null;

  for (let plan of ctx.filteredPlans) {
    const isHourly = sel.period === "Hourly";
    const isDynamic = plan.kind === "DYNAMIC";
    const isIone = plan.type === "ione";
    const dynamicProducts = dynamicHourly && isDynamic && isIone && isHourly;
    let uuid = null;
    const billingPlan = plan;

    if (dynamicProducts) {
      uuid = plan.uuid;
      plan = ctx.plans.find(({ uuid }) => uuid === plan.meta.linkedPlan);
      if (!plan) continue;
    }

    for (const [key, item] of Object.entries(plan.products ?? {})) {
      const { period, title } = item;
      const isEqualKey = byKey ? byKey(key) : true;
      const isEqualSize = title === sel.productSize;
      const isHighCpu = sel.highCPU === isHighCPUProduct(item, plan);
      const isEqualPeriod = dynamicProducts || getTarification(period) === sel.period;

      if (isEqualPeriod && isEqualKey && isEqualSize && isHighCpu) {
        return {
          key,
          product: { ...item, key },
          plan: dynamicProducts ? billingPlan : plan, // the plan the order is placed on
          catalogPlan: plan, // where the product lives
        };
      }
    }
  }

  return null;
}

// price of a period: the old getFullPrice switch (month = the base period of the maths)
export function periodicFrom(period, price, resourcesPrice, addonsPrice) {
  switch (period) {
    case "hour":
      return price;
    case "day":
      return (price + resourcesPrice) / 30 + addonsPrice;
    case "month":
      return price + resourcesPrice + addonsPrice;
    case "year":
      return ((price + resourcesPrice) / 30) * 365 + addonsPrice;
    case "2 years":
      return ((price + resourcesPrice) / 30) * 365 * 2 + addonsPrice;
    default:
      return 0;
  }
}

export const PERIOD_NAME = {
  Annually: "year",
  Biennially: "2 years",
  Monthly: "month",
  Daily: "day",
  Hourly: "hour",
};

// collects a patch and the resets of an adapter's reconcile()
export function createReconciler(sel) {
  const patch = {};
  const resets = [];
  let current = sel;

  return {
    get sel() {
      return current;
    },
    patch,
    resets,
    set(path, value) {
      const fragment = path.split(".").reduceRight((acc, key) => ({ [key]: acc }), value);

      Object.assign(patch, merge(patch, fragment));
      current = merge(current, fragment);
    },
    reset(field, reason, value, details) {
      resets.push({ field, reason, ...(details ? { details } : {}) });
      this.set(field, value);
    },
    result: () => ({ patch, resets }),
  };
}

export function isEmpty(value) {
  return value === "" || value === undefined || value === null;
}

// template ids of ione like providers: { id: { name, is_public, warning, min_size } }
export function ioneImages(ctx, plan) {
  const templates = ctx.provider?.publicData?.templates ?? {};
  const images = {};

  Object.entries(templates).forEach(([key, value]) => {
    if (plan?.meta?.hidedOs?.includes(key)) return;
    if (value.is_public !== false) images[key] = value;
  });

  return images;
}

// the common part of the instance every payload starts from (hooks of the old cloud store setInstance)
export function baseInstance(ctx, sel, plan, { username, password, hostname }) {
  const templateId = numericId(sel.os.id);
  const instance = {
    title: sel.access.vmName,
    config: {
      location: ctx.location?.title,
      ...(templateId !== null ? { template_id: templateId } : {}),
      username,
      password,
      auto_start: plan.meta?.auto_start,
      hostname,
    },
    resources: {
      cpu: sel.resources.cpu,
      ram: sel.resources.ram * 1024,
      drive_type: sel.resources.disk.type,
      drive_size: sel.resources.disk.size,
      ips_private: sel.network.private.count,
      ips_public: sel.network.public.count,
    },
    billing_plan: plan,
    addons: sel.addons,
  };

  if (sel.access.sshKey) {
    if (plan.type === "ovh cloud") instance.config.ssh = sel.access.sshKey;
    else instance.config.ssh_public_key = sel.access.sshKey;
  }

  return instance;
}

export const createOptions = (ctx, sel) => ({
  provider: ctx.provider?.uuid,
  promocode: sel.promocodeUuid || undefined,
});

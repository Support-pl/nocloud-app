// Builds the adapter context and the expected request body of a golden scenario from the API fixtures.
import { loadWorld, plansOfProvider, addonsForPlan } from "./world.mjs";
import { aliasEntity, driverType } from "../../../src/calculator/vds/lib.js";
import { buildContext } from "../../../src/calculator/vds/context.js";
import { getAdapter } from "../../../src/calculator/vds/registry.js";

export const world = loadWorld();
export const CURRENCY = { precision: 2, rounding: "ROUND_HALF" };

// like stores/plans.js setPlans
export function roundPlans(plans) {
  return plans.map(aliasEntity).map((plan) => {
    const copy = JSON.parse(JSON.stringify(plan));

    copy.resources = copy.resources.map((r) => ({ ...r, price: +r.price.toFixed(2) }));
    Object.keys(copy.products).forEach((key) => {
      copy.products[key].price = +copy.products[key].price.toFixed(2);
    });

    return copy;
  });
}

export function buildCtx(golden, extra = {}) {
  const sel = golden.selection;
  const providers = world.providers.map(aliasEntity);
  const base = buildContext({ showcases: world.showcases, providers, plans: [] }, { showcaseId: sel.showcaseId, locationId: sel.locationId });
  const plans = roundPlans(plansOfProvider(world, base.provider?.uuid));
  const addons = [];

  plans.forEach((plan) => addonsForPlan(world, plan.uuid).forEach((a) => !addons.find((b) => b.uuid === a.uuid) && addons.push(a)));
  const raw = {
    showcases: world.showcases,
    providers,
    plans,
    addons,
    availability: extra.availability ?? {},
    promoPlan: null,
    currency: CURRENCY,
    isLogged: !!golden.options?.logged,
    ...extra,
  };

  return buildContext(raw, { showcaseId: sel.showcaseId, locationId: sel.locationId });
}

export const adapterFor = (ctx, sel) => getAdapter(ctx.plans.find(({ uuid }) => uuid === sel.planId)?.type);

// what useCreateInstance().createInstance sends to InstancesService.Create (see hooks/instances/create.js)
// the order of the addons is not meaningful (the old page re-appended the OS addon on re-checks)
export const sortAddons = (body) => {
  if (body.instance.addons) body.instance.addons = [...body.instance.addons].sort();
  return body;
};

export function toRequestBody({ instance, createOptions }, { igUuid, existingTitles = [] } = {}) {
  const inst = JSON.parse(JSON.stringify(instance));
  const same = existingTitles.filter((title) => title.startsWith(inst.title));

  if (same.length > 0) inst.title = `${inst.title} ${same.length + 1}`;
  if (instance.billing_plan?.meta) {
    inst.config = inst.config ?? {};
    inst.config.auto_start = !!instance.billing_plan.meta.auto_start;
  }
  if (instance.billing_plan?.properties) {
    inst.meta = inst.meta ?? {};
    inst.meta.autoRenew = !!instance.billing_plan.properties.autoRenew;
  }
  inst.billingPlan = { uuid: instance.billing_plan.uuid };
  delete inst.billing_plan;
  const data = { ig: igUuid, instance: inst };

  if (createOptions.promocode) data.promocode = createOptions.promocode;

  const result = removeEmpty(JSON.parse(JSON.stringify(data)));

  // protobuf JSON leaves out empty repeated fields (instance.addons)
  if (result.instance.addons?.length === 0) delete result.instance.addons;

  if (result.instance.resources && Object.keys(result.instance.resources).length === 0) delete result.instance.resources;

  return sortAddons(result);
}

function removeEmpty(obj) {
  Object.keys(obj).forEach(
    (key) => (obj[key] && typeof obj[key] === "object" && removeEmpty(obj[key])) || ((obj[key] === undefined || obj[key] === null) && delete obj[key]),
  );
  return obj;
}

export const groupTypeOf = (instance) => driverType(instance.billing_plan)?.split(" ")[0];

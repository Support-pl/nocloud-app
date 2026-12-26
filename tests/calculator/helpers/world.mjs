// Loads the API fixtures and answers the questions the mock backend / the tests ask of them.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/api");
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8"));

export function loadWorld() {
  const world = {
    currencies: read("currencies"),
    account: read("account"),
    namespaces: read("namespaces"),
    services: read("services"),
    servicesExisting: read("services-existing"),
    providers: read("providers").pool,
    showcases: read("showcases").showcases,
    plans: read("plans").pool,
    addons: read("addons").addons,
    availability: read("availability"),
    promocodes: read("promocodes"),
  };

  return world;
}

// plan uuid -> service provider uuid (taken from the showcases; the linked plans of ione sit on the ione sp)
export function planProviders(world) {
  const map = {};

  world.showcases.forEach((showcase) =>
    showcase.items.forEach((item) => (map[item.plan] = item.servicesProvider)),
  );
  const ione = world.providers.find((sp) => sp.title === "IONE Minsk")?.uuid;

  world.plans.forEach((plan) => {
    if (!map[plan.uuid]) map[plan.uuid] = ione;
  });

  return map;
}

export function plansOfProvider(world, spUuid) {
  const map = planProviders(world);

  return world.plans.filter((plan) => map[plan.uuid] === spUuid);
}

// what AddonsService.List(filters.plan_uuid) returns: the addons the plan or its products refer to
export function addonsForPlan(world, planUuid) {
  const plan = world.plans.find(({ uuid }) => uuid === planUuid);

  if (!plan) return [];
  const uuids = new Set(plan.addons ?? []);

  Object.values(plan.products ?? {}).forEach((product) =>
    (product.addons ?? []).forEach((uuid) => uuids.add(uuid)),
  );

  return world.addons.filter(
    ({ uuid, group }) => uuids.has(uuid) || group === planUuid,
  );
}

// ApplySale: the plan with prices scaled by the promocode factor (rounded like the backend would to 2 digits)
export function applySale(plan, factor) {
  const scale = (value) => +(value * factor).toFixed(2);
  const copy = JSON.parse(JSON.stringify(plan));

  copy.resources = (copy.resources ?? []).map((r) => ({ ...r, price: scale(r.price) }));
  Object.values(copy.products ?? {}).forEach((p) => {
    p.price = scale(p.price);
  });

  return copy;
}

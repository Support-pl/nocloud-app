// Derives everything the adapters need from the raw API data (pure, no stores).
//
// raw = {
//   showcases,    // spStore.showcases (as loaded)
//   providers,    // spStore.servicesProviders (aliased with aliasEntity)
//   plans,        // billing plans of the current provider (aliased with aliasEntity)
//   addons,       // addons loaded for the current plan(s)
//   availability, // ovh vps: { [planCode]: { available, linuxStatus, windowsStatus } }
//   promoPlan,    // the plan returned by ApplySale for the applied promocode (aliased) or null
//   currency,     // { precision, rounding }
//   isLogged, userdata, service, instances, passwordScore,
// }
// ctx = raw + the values derived from the selection (showcaseId, locationId).
import { aliasEntity, aliasType } from "./lib.js";

// the showcase list of the page: a pseudo "all" entry first, empty showcases hidden
export function listShowcases(showcases = []) {
  const result = [{ title: "all", uuid: "" }];

  showcases.forEach((showcase) => {
    if ((showcase.locations ?? []).length < 1) return;
    result.push(showcase);
  });

  return result;
}

// every location of the shown showcases with the provider that serves it
export function buildLocations({ showcases = [], providers = [], showcaseId = "" }) {
  const locations = [];

  listShowcases(showcases).forEach((showcase) => {
    showcase.locations?.forEach((location) => {
      const sp = providers.find(
        ({ uuid, locations }) =>
          locations.find(
            ({ id, type }) => location.id.includes(id) && location.type === type,
          ) && showcase.items.find((item) => item.servicesProvider === uuid),
      );

      if (showcaseId === "" || showcaseId === showcase.uuid) {
        locations.push({
          ...location,
          // locations come from showcases, bypassing the sp store: alias the
          // type here or it will not match the already aliased plan type
          type: aliasType(location.type),
          sp: sp?.uuid,
          showcase: showcase.uuid,
        });
      }
    });
  });

  return locations;
}

// the public plans of the showcase item(s) of this provider that fit the location type
export function filterPlans({ plans = [], showcases = [], showcaseId = "", location, provider }) {
  const list = listShowcases(showcases);
  const { items } =
    list.find(({ uuid }) => (showcaseId === "" ? uuid === location?.showcase : uuid === showcaseId)) ?? {};
  const publicPlans = plans.filter((plan) => plan.public);

  if (!items) return publicPlans;
  const ids = [];

  items.forEach(({ servicesProvider, plan }) => {
    if (servicesProvider === provider?.uuid) ids.push(plan);
  });

  if (ids.length < 1) return publicPlans;
  return publicPlans.filter(
    ({ uuid, type }) => location?.type === type.split("-")[0] && ids.includes(uuid),
  );
}

// the plan to start with in a location: the showcase item of the location, else the first fitting plan
export function defaultPlanId({ showcases = [], showcaseId = "", locationId, filteredPlans = [] }) {
  const { items } = listShowcases(showcases).find(({ uuid }) => uuid === showcaseId) ?? {};
  const { plan } = items?.find((item) => item.locations.includes(locationId)) ?? {};

  return plan ?? filteredPlans[0]?.uuid ?? "";
}

export function buildContext(raw, { showcaseId = "", locationId = "" } = {}) {
  const showcases = listShowcases(raw.showcases);
  const locations = buildLocations({ showcases: raw.showcases, providers: raw.providers, showcaseId });
  const location = locations.find(({ id }) => id === locationId) ?? null;
  const provider = raw.providers?.find(({ uuid }) => uuid === location?.sp) ?? null;
  const plans = raw.plans ?? [];
  const filteredPlans = filterPlans({
    plans,
    showcases: raw.showcases,
    showcaseId,
    location,
    provider,
  });

  return {
    availability: {},
    addons: [],
    promoPlan: null,
    currency: { precision: 2, rounding: "ROUND_HALF" },
    isLogged: false,
    userdata: {},
    service: null,
    instances: [],
    ...raw,
    showcases,
    locations,
    location,
    provider,
    plans,
    filteredPlans,
    showcaseId,
    locationId,
  };
}

// a saved order stores the location as "<showcase>-<provider location id>": match by the tail
export function matchSavedLocation(locations, savedId = "") {
  const parts = savedId.split("-");

  parts.shift();
  const tail = parts.join("-");

  return locations.find(({ id }) => id.includes(tail))?.id ?? "";
}

// the plans of the API as the page uses them: aliased types and prices rounded to cents (stores/plans.js setPlans);
// a copy, the cached response is never changed
export function normalizePlans(pool = []) {
  return pool.map(aliasEntity).map((plan) => {
    const copy = JSON.parse(JSON.stringify(plan));

    copy.resources = (copy.resources ?? []).map((resource) => ({ ...resource, price: +resource.price.toFixed(2) }));
    Object.keys(copy.products ?? {}).forEach((key) => {
      copy.products[key].price = +copy.products[key].price.toFixed(2);
    });

    return copy;
  });
}

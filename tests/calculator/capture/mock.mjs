// Mock of the NoCloud API for the playwright capture scripts: REST (nocloudjsrest) + connect JSON.
import { loadWorld, plansOfProvider, addonsForPlan, applySale } from "../helpers/world.mjs";

const API = "https://api.nc2dev.support.by";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};

export function createMock({ logged = false, existingService = false, availability = "ok", failCreate = false } = {}) {
  const world = loadWorld();
  const state = {
    world,
    logged,
    existingService,
    availability, // key of fixtures availability, or "error"
    failCreate,
    requests: [], // writes: { kind, method, url, body }
    availabilityCalls: [],
  };
  let seq = 0;

  const json = (route, body, status = 200) =>
    route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });

  state.handle = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });

    const p = url.pathname.replace(/\/+$/, "");
    const raw = request.postData();
    let body = {};

    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }

    // ---- connect (POST /<package>.<Service>/<Method>)
    const connect = p.match(/^\/(nocloud\.[\w.]+)\/(\w+)$/);

    if (connect) {
      const [, service, rpc] = connect;

      switch (`${service.split(".").at(-1)}/${rpc}`) {
        case "CurrencyService/GetCurrencies":
          return json(route, { currencies: world.currencies.currencies });
        case "CurrencyService/GetExchangeRates":
          return json(route, { rates: world.currencies.rates });
        case "AddonsService/List":
          return json(route, {
            addons: (body.filters?.plan_uuid ?? [])
              .flatMap((uuid) => addonsForPlan(world, uuid))
              .filter((a, i, list) => list.findIndex((b) => b.uuid === a.uuid) === i),
          });
        case "PromocodesService/GetByCode":
          if (body.code !== world.promocodes.code) {
            return json(route, { code: "not_found", message: "promocode not found" }, 404);
          }
          return json(route, world.promocodes.promocode);
        case "PromocodesService/ApplySale": {
          const plan = world.plans.find(({ uuid }) => uuid === body.billingPlan);

          return json(route, { billingPlans: plan ? [applySale(plan, world.promocodes.factor)] : [], addons: [] });
        }
        case "InstancesService/Create":
          state.requests.push({ kind: "instances.create", method, url: request.url(), body });
          if (state.failCreate) return json(route, { code: "internal", message: "create failed" }, 500);
          return json(route, { result: true, id: `instance-${++seq}` });
        default:
          return json(route, { code: "unimplemented", message: `${service}/${rpc}` }, 404);
      }
    }

    // ---- whmcs
    if (p.endsWith("/modules/addons/nocloud/api/index.php")) {
      return json(route, { id: "1", firstname: "Test", lastname: "User" });
    }

    // ---- REST
    if (method === "GET" && p === "/sp") return json(route, { pool: world.providers });
    if (method === "GET" && p === "/billing/plans") {
      return json(route, { pool: plansOfProvider(world, url.searchParams.get("sp_uuid")) });
    }
    if (method === "GET" && p === "/showcases") return json(route, { showcases: world.showcases });
    if (method === "GET" && p.startsWith("/showcases/")) {
      const showcase = world.showcases.find(({ uuid }) => uuid === p.split("/").at(-1));

      return showcase ? json(route, showcase) : json(route, { message: "not found" }, 404);
    }
    if (method === "GET" && p === "/showcase_categories") return json(route, { categories: [] });
    if (method === "GET" && p === "/accounts/me") return json(route, world.account);
    if (method === "POST" && p === "/services") {
      return json(route, state.existingService ? world.servicesExisting : world.services);
    }
    if (method === "POST" && p === "/namespaces") return json(route, world.namespaces);

    if (method === "POST" && /^\/sp\/[\w-]+\/invoke$/.test(p)) {
      state.requests.push({ kind: "sp.invoke", method, url: request.url(), body });
      state.availabilityCalls.push(body);
      if (state.availability === "error") return json(route, { code: 13, message: "ovh is down" }, 500);
      const dc = body.params?.datacenter;
      const table = world.availability[state.availability]?.[dc] ?? {};
      const plans = {};

      (body.params?.planCodes ?? []).forEach((code) => {
        plans[code] = table[code] ?? { available: false, status: "unavailable", linuxStatus: "unavailable", windowsStatus: "unavailable" };
      });
      return json(route, { result: true, meta: { datacenter: dc, plans } });
    }

    if (method === "PUT" && p === "/services") {
      state.requests.push({ kind: "services.create", method, url: request.url(), body });
      const service = body.service ?? {};

      return json(route, {
        ...service,
        uuid: "00000000-0000-4000-8000-000000000a01",
        instancesGroups: (service.instancesGroups ?? []).map((group, i) => ({
          config: {}, resources: {}, instances: [], ...group, uuid: `00000000-0000-4000-8000-00000000b00${i}`,
        })),
      });
    }
    if (method === "PATCH" && p.startsWith("/services/")) {
      state.requests.push({ kind: "services.update", method, url: request.url(), body });

      return json(route, {
        ...body,
        instancesGroups: (body.instancesGroups ?? []).map((group, i) => ({
          config: {}, resources: {}, instances: [], uuid: `00000000-0000-4000-8000-00000000c00${i}`, ...group,
        })),
      });
    }
    if (method === "POST" && /^\/services\/[\w-]+\/up$/.test(p)) {
      state.requests.push({ kind: "services.up", method, url: request.url(), body });
      return json(route, {});
    }
    if (method === "POST" && p === "/accounts/change_language") return json(route, {});

    return json(route, { message: `mock: ${method} ${p}` }, 404);
  };

  return state;
}

export const isApi = (url) => url.startsWith(API) || url.includes("/modules/addons/nocloud/api/index.php");

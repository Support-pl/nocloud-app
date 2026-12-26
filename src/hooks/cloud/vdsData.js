// Data loaders of the order page. `watch` lives here and nowhere else in the calculator, and it only loads:
// the providers and showcases, the plans of the provider, the addons of the plan, the promocode plan and the
// OVH stock. Every loader numbers its requests: an answer that is not the latest is dropped, so a slow response
// never overwrites what the customer chose meanwhile. Each resource reports { state, error } to the store
// (idle | loading | ready | empty | error) and registers `retry` in store.retries.
import { watch } from "vue";
import { storeToRefs } from "pinia";
import { useRoute } from "vue-router";

import api from "@/api.js";
import { useAddonsStore } from "@/stores/addons.js";
import { useAuthStore } from "@/stores/auth.js";
import { useInstancesStore } from "@/stores/instances.js";
import { useNamespasesStore } from "@/stores/namespaces.js";
import { usePromocodesStore } from "@/stores/promocodes.js";
import { useSpStore } from "@/stores/sp.js";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { aliasEntity } from "@/calculator/vds/lib.js";
import { normalizePlans } from "@/calculator/vds/context.js";
import { parseAvailability } from "@/calculator/vds/vpsAvailability.js";

const errorText = (error) =>
  error?.response?.data?.message ?? error?.rawMessage ?? error?.message ?? String(error);

// one request at a time counts: `run` returns false for an answer that arrived too late
function createRunner() {
  let sequence = 0;

  return {
    next: () => ++sequence,
    cancel: () => ++sequence,
    isCurrent: (token) => token === sequence,
  };
}

export default function useVdsData() {
  const route = useRoute();
  const store = useVdsOrderStore();
  const spStore = useSpStore();
  const authStore = useAuthStore();
  const instancesStore = useInstancesStore();
  const namespacesStore = useNamespasesStore();
  const addonsStore = useAddonsStore();
  const promocodesStore = usePromocodesStore();
  const { isLogged } = storeToRefs(authStore);
  const { plansKey, addonsKey, availabilityParams, promoKey } = storeToRefs(store);

  const plansCache = new Map();
  const stockCache = new Map();

  // ---- providers, showcases, the customer's services and namespaces
  const catalog = createRunner();

  async function loadCatalog() {
    const token = catalog.next();

    store.setStatus("catalog", "loading");

    try {
      const guest = !isLogged.value;

      await spStore.fetch(guest);
      // App.vue loads the showcases at start; this covers a page opened before they arrived
      if (spStore.showcases.length < 1) await spStore.fetchShowcases(guest);
      if (route.query.service) await spStore.fetchShowcase(route.query.service);

      if (!guest) {
        const [services, namespaces] = await Promise.all([
          instancesStore.fetch(),
          namespacesStore.fetch(),
          authStore.fetchBillingData(),
        ]);

        if (!catalog.isCurrent(token)) return;
        store.setAccounts({ services: services?.pool ?? [], namespaces: namespaces?.pool ?? [] });
      }
      if (!catalog.isCurrent(token)) return;

      store.setStatus("catalog", "ready");
      store.init(route.query);
    } catch (error) {
      if (!catalog.isCurrent(token)) return;
      console.error(error);
      store.setStatus("catalog", "error", errorText(error));
    }
  }

  // logging in on this page reloads what depends on the customer
  watch(isLogged, loadCatalog, { immediate: true });
  store.retries.catalog = loadCatalog;

  // ---- plans of the provider of the chosen location
  const plans = createRunner();

  async function loadPlans() {
    const key = plansKey.value;
    const token = plans.next();

    if (!key) {
      store.setStatus("plans", "idle");
      return;
    }

    store.setStatus("plans", "loading");

    try {
      let pool = plansCache.get(key);

      if (!pool) {
        const [spUuid] = key.split("_");
        const response = await api.plans.list({ sp_uuid: spUuid, anonymously: !isLogged.value });

        pool = normalizePlans(response.pool);
        plansCache.set(key, pool);
      }
      if (!plans.isCurrent(token)) return;

      store.data.plans = pool;
      store.data.plansKey = key;
      store.setStatus("plans", pool.some(({ public: enabled }) => enabled) ? "ready" : "empty");
      store.settle();
    } catch (error) {
      if (!plans.isCurrent(token)) return;
      console.error(error);
      store.setStatus("plans", "error", errorText(error));
    }
  }

  watch(plansKey, loadPlans, { immediate: true });
  store.retries.plans = loadPlans;

  // ---- addons of the plan: reloaded for every plan the order moves to
  const addons = createRunner();

  async function loadAddons() {
    const key = addonsKey.value;
    const token = addons.next();

    if (!key) {
      store.setStatus("addons", "idle");
      return;
    }

    store.setStatus("addons", "loading");

    try {
      const [planUuid] = key.split("_");
      const list = await addonsStore.list({ filters: { plan_uuid: [planUuid] } });

      if (!addons.isCurrent(token)) return;
      store.data.addons = list;
      store.data.addonsKey = key;
      store.setStatus("addons", list.length > 0 ? "ready" : "empty");
      store.settle();
    } catch (error) {
      if (!addons.isCurrent(token)) return;
      console.error(error);
      store.setStatus("addons", "error", errorText(error));
    }
  }

  watch(addonsKey, loadAddons, { immediate: true });
  store.retries.addons = loadAddons;

  // ---- the promocode applied to the plan (the discounted prices)
  const promo = createRunner();

  async function loadPromo() {
    const key = promoKey.value;
    const token = promo.next();

    if (!key) {
      store.setStatus("promo", "idle");
      return;
    }

    store.setStatus("promo", "loading");

    try {
      const [promocode, planUuid] = key.split("|");
      const response = await promocodesStore.applyToPlan({
        promocodes: [promocode],
        billingPlan: planUuid,
        addons: store.data.addons.map(({ uuid }) => uuid),
      });

      if (!promo.isCurrent(token)) return;
      store.data.promoPlan = aliasEntity(response.toJson().billingPlans[0]);
      store.data.promoKey = key;
      store.setStatus("promo", "ready");
    } catch (error) {
      if (!promo.isCurrent(token)) return;
      console.error(error);
      store.setStatus("promo", "error", errorText(error));
    }
  }

  watch(promoKey, loadPromo, { immediate: true });
  store.retries.promo = loadPromo;

  // ---- OVH VPS stock of the datacenter
  const stock = createRunner();

  async function loadAvailability() {
    const params = availabilityParams.value;
    const token = stock.next();

    if (!params) {
      store.setStatus("availability", "idle");
      return;
    }

    store.setStatus("availability", "loading");

    try {
      let map = stockCache.get(params.key);

      if (!map) {
        const response = await api.servicesProviders.action({
          uuid: params.sp,
          action: "get_vps_availability",
          params: { datacenter: params.datacenter, planCodes: params.planCodes },
        });

        map = parseAvailability(response);
        stockCache.set(params.key, map);
      }
      if (!stock.isCurrent(token)) return;

      store.data.availability = map;
      store.data.availabilityKey = params.key;
      store.setStatus("availability", "ready");
    } catch (error) {
      if (!stock.isCurrent(token)) return;
      // no answer means nothing is greyed out: an unknown code, an expired token or a silent OVH never blocks an order
      console.error(error);
      store.data.availability = {};
      store.data.availabilityKey = params.key;
      store.setStatus("availability", "error", errorText(error));
    }
    store.settle();
  }

  watch(() => availabilityParams.value?.key ?? "", loadAvailability, { immediate: true });
  store.retries.availability = loadAvailability;
}

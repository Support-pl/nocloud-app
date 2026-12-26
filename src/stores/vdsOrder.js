// The one place of the /cloud/newVM order page.
//
// State: `selection` (calculator/vds/selection.js) and the UI state (`ui`). Everything else - provider, plans,
// adapter, steps, periods, product, price, errors, payload - is computed from them by the pure layer in
// src/calculator/vds. The loaders (hooks/cloud/vdsData.js) only fetch data into `data` / `status`.
// Defaults and reconcile run from the actions below and when a loader delivers data, never from watchers.
import { computed, reactive, ref } from "vue";
import { defineStore } from "pinia";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { message } from "ant-design-vue";
import { GeneratePassword } from "js-generate-password";

import api from "@/api.js";
import { useAppStore } from "@/stores/app.js";
import { useAuthStore } from "@/stores/auth.js";
import { useCurrenciesStore } from "@/stores/currencies.js";
import { useInstancesStore } from "@/stores/instances.js";
import { useSpStore } from "@/stores/sp.js";
import useCreateInstance from "@/hooks/instances/create.js";
import { useClipboard } from "@/hooks/utils";
import useCurrency from "@/hooks/utils/currency.js";

import { buildContext, defaultPlanId } from "@/calculator/vds/context.js";
import {
  canOpenStep,
  currentStepOf,
  describePrimary,
  errorsOfStep,
  firstFailure,
  leafPaths,
  nextStepOf,
  omitPaths,
  prevStepOf,
  visibleErrors,
} from "@/calculator/vds/flow.js";
import { clone } from "@/calculator/vds/lib.js";
import {
  needsBalanceCheck,
  nextAfterOrder,
  paygSubject,
  redirectAfterOrder,
} from "@/calculator/vds/order.js";
import { getAdapter } from "@/calculator/vds/registry.js";
import {
  parseSavedOrder,
  resolveSavedLocation,
  serializeSavedOrder,
} from "@/calculator/vds/savedOrder.js";
import { createSelection, merge } from "@/calculator/vds/selection.js";
import { parseAvailability } from "@/calculator/vds/vpsAvailability.js";
import { isEmpty } from "@/calculator/vds/adapters/common.js";

const STEP_OF_FIELD = {
  locationId: "location",
  showcaseId: "location",
  planId: "plan",
  productSize: "plan",
  period: "plan",
  highCPU: "plan",
  "config.planCode": "plan",
  "resources.ram": "plan",
  "resources.disk": "plan",
  os: "os",
  addons: "addons",
};

// the selection with everything that depends on the provider cleared; what the customer typed stays
function withoutProviderChoices(selection) {
  return {
    ...createSelection(),
    showcaseId: selection.showcaseId,
    locationId: selection.locationId,
    access: { ...selection.access, username: "", hostname: "" },
    serviceId: selection.serviceId,
    namespaceId: selection.namespaceId,
  };
}

function needsDefaults(sel, type) {
  if (isEmpty(sel.planId) || isEmpty(sel.productSize) || isEmpty(sel.period)) return true;
  if (type === "ione" || type === "ione-vpn") {
    if (isEmpty(sel.os.name)) return true;
    return type === "ione-vpn" && (isEmpty(sel.access.vmName) || isEmpty(sel.access.password));
  }
  if (type?.startsWith("ovh")) return isEmpty(sel.config.planCode);

  return false;
}

export const useVdsOrderStore = defineStore("vdsOrder", () => {
  const router = useRouter();
  const { t, locale } = useI18n();
  const { currency } = useCurrency();
  const { createInstance } = useCreateInstance();
  const { addToClipboard } = useClipboard();

  const appStore = useAppStore();
  const authStore = useAuthStore();
  const currenciesStore = useCurrenciesStore();
  const instancesStore = useInstancesStore();
  const spStore = useSpStore();

  // ------------------------------------------------------------------ state
  const selection = ref(createSelection());
  const ui = reactive({
    step: "location",
    visited: ["location"],
    touched: {},
    attempted: [],
    submitting: false,
    submitError: "",
    confirmOpen: false,
    notices: [],
    navigated: false,
    promocode: null, // { uuid, code, planId } of the applied promocode
    passwordScore: null,
  });

  // what the loaders brought, each with the key it was loaded for: data of another key is never used
  const data = reactive({
    plans: [],
    plansKey: "",
    addons: [],
    addonsKey: "",
    availability: {},
    availabilityKey: "",
    promoPlan: null,
    promoKey: "",
  });
  const blank = () => ({ state: "idle", error: "" });
  const status = reactive({
    catalog: blank(),
    plans: blank(),
    addons: blank(),
    availability: blank(),
    promo: blank(),
  });
  // the loaders put `retry` functions here: status name -> () => void
  const retries = {};

  const vpnPassword = GeneratePassword({ length: 32 });
  const userChanged = new Set(); // leaf paths of the selection the customer touched
  let pendingRestore = null;
  let initialized = false;

  // ------------------------------------------------------------------ derived data
  const ids = computed(() => ({
    showcaseId: selection.value.showcaseId,
    locationId: selection.value.locationId,
  }));
  const currencyCode = computed(() => currenciesStore.userCurrency?.code ?? "");

  // the provider of the chosen location (no plans yet): the key of the plans loader
  const located = computed(() =>
    buildContext(
      { showcases: spStore.showcases, providers: spStore.servicesProviders, plans: [] },
      ids.value,
    ),
  );
  const plansKey = computed(() => {
    const uuid = located.value.provider?.uuid;

    return uuid && currencyCode.value ? `${uuid}_${currencyCode.value}` : "";
  });

  const core = computed(() =>
    buildContext(
      {
        showcases: spStore.showcases,
        providers: spStore.servicesProviders,
        plans: data.plansKey && data.plansKey === plansKey.value ? data.plans : [],
      },
      ids.value,
    ),
  );
  const plan = computed(
    () => core.value.plans.find(({ uuid }) => uuid === selection.value.planId) ?? null,
  );
  const adapter = computed(() => (plan.value ? getAdapter(plan.value.type) : null));

  const addonsKey = computed(() =>
    plan.value && currencyCode.value ? `${plan.value.uuid}_${currencyCode.value}` : "",
  );
  const isVps = computed(() => adapter.value?.type === "ovh vps");
  // OVH stock: the planCodes of the datacenter, asked for logged in users only
  const availabilityParams = computed(() => {
    if (!isVps.value || !authStore.isLogged) return null;
    const sp = core.value.provider?.uuid;
    const datacenter = core.value.location?.extra?.region;
    const planCodes = [
      ...new Set(adapter.value.catalog(core.value, selection.value).map(({ value }) => value)),
    ];

    if (!sp || !datacenter || planCodes.length < 1) return null;

    return { sp, datacenter, planCodes, key: `${sp}|${datacenter}|${planCodes.join(",")}` };
  });
  const promoKey = computed(() =>
    selection.value.promocodeUuid && plan.value && data.addonsKey === addonsKey.value
      ? `${selection.value.promocodeUuid}|${plan.value.uuid}|${currencyCode.value}`
      : "",
  );

  const service = computed(
    () => instancesStore.services.find(({ uuid }) => uuid === selection.value.serviceId) ?? null,
  );

  const ctx = computed(() => ({
    ...core.value,
    addons: data.addonsKey && data.addonsKey === addonsKey.value ? data.addons : [],
    availability:
      availabilityParams.value && data.availabilityKey === availabilityParams.value.key
        ? data.availability
        : {},
    promoPlan: promoKey.value && data.promoKey === promoKey.value ? data.promoPlan : null,
    currency: { precision: currency.value.precision, rounding: currency.value.rounding },
    isLogged: authStore.isLogged,
    userdata: authStore.userdata,
    service: service.value,
    instances: (instancesStore.getInstances ?? []).map(({ title }) => title),
    passwordScore: ui.passwordScore,
    vpnPassword,
  }));

  const steps = computed(() =>
    adapter.value && status.plans.state === "ready" && core.value.location
      ? adapter.value.steps(ctx.value, selection.value)
      : ["location"],
  );
  const step = computed(() => currentStepOf(steps.value, ui.step));
  const stepIndex = computed(() => steps.value.indexOf(step.value));
  const isLastStep = computed(() => step.value === steps.value.at(-1));

  const periods = computed(() => (adapter.value ? adapter.value.periods(ctx.value, selection.value) : []));
  const resolved = computed(() => (adapter.value ? adapter.value.resolveProduct(ctx.value, selection.value) : null));
  const price = computed(() => (adapter.value ? adapter.value.price(ctx.value, selection.value) : null));
  const previewPrice = computed(() =>
    adapter.value ? adapter.value.previewPrice(ctx.value, selection.value) : null,
  );

  // the price must not be shown while an input of it is on the way
  const priceLoading = computed(
    () =>
      status.plans.state === "loading" ||
      (!!addonsKey.value && data.addonsKey !== addonsKey.value && status.addons.state !== "error") ||
      status.addons.state === "loading" ||
      (!!promoKey.value && data.promoKey !== promoKey.value && status.promo.state !== "error") ||
      status.promo.state === "loading",
  );

  const errors = computed(() => {
    const c = ctx.value;

    if (!c.location) {
      return { locationId: { code: "location.required", params: {}, step: "location" } };
    }
    if (status.plans.state === "empty") {
      return { planId: { code: "plan.empty", params: {}, step: "location" } };
    }
    if (status.plans.state !== "ready" || !adapter.value) return {};
    const result = adapter.value.validate(c, selection.value, "all");

    // a guest cannot own an ssh key yet: the key is asked after the login
    if (!authStore.isLogged) delete result.sshKey;

    return result;
  });
  const shownErrors = computed(() =>
    visibleErrors(errors.value, { touched: ui.touched, attempted: ui.attempted }),
  );

  const errorText = ({ code, params }) => t(`calculator.vds.errors.${code}`, params ?? {});
  const fieldError = (field) => (shownErrors.value[field] ? errorText(shownErrors.value[field]) : "");
  const fieldStatus = (field) => (shownErrors.value[field] ? "error" : "");

  const statuses = computed(() => ({
    catalog: status.catalog.state,
    plans: status.plans.state,
    addons: status.addons.state,
    availability: status.availability.state,
  }));

  const primary = computed(() => {
    const scope = isLastStep.value ? "all" : "step";
    const state = describePrimary({
      errors: errors.value,
      steps: steps.value,
      step: step.value,
      scope,
      statuses: statuses.value,
      submitting: ui.submitting,
    });
    const reason = state.reason
      ? /^(loading|error)\./.test(state.reason.code)
        ? t(`calculator.vds.blocked.${state.reason.code}`)
        : state.reason.code === "submitting"
          ? t("calculator.vds.blocked.submitting")
          : errorText(state.reason)
      : "";
    const label = isLastStep.value
      ? authStore.isLogged
        ? t("calculator.vds.actions.order")
        : t("calculator.vds.actions.loginToOrder")
      : t("calculator.vds.actions.next");

    return {
      disabled: state.disabled,
      reason,
      hint: state.hint ? errorText(state.hint) : "",
      label,
      isOrder: isLastStep.value,
    };
  });

  const showcases = computed(() => core.value.showcases);
  const locationDescription = computed(() => {
    const showcase = showcases.value.find(({ uuid }) => uuid === core.value.location?.showcase);

    return showcase?.promo?.[locale.value]?.service?.description ?? "";
  });
  const isPayg = computed(() =>
    plan.value ? !!needsBalanceCheck(paygSubject(plan.value, currentConfig())) : false,
  );

  function currentConfig() {
    try {
      return adapter.value?.payload(ctx.value, selection.value).instance.config ?? {};
    } catch {
      return {};
    }
  }

  // ------------------------------------------------------------------ loaders
  function setStatus(name, state, error = "") {
    status[name].state = state;
    status[name].error = error;
  }

  // ------------------------------------------------------------------ selection actions
  function notify(field, reason, details) {
    const key = `${field}:${reason}:${details ?? ""}`;

    if (ui.notices.some((item) => item.key === key)) return;
    const addon = details ? ctx.value.addons.find(({ uuid }) => uuid === details) : null;

    ui.notices.push({
      key,
      field,
      step: STEP_OF_FIELD[field] ?? "plan",
      text: t(`calculator.vds.reset.${reason}`, {
        field: addon?.title ?? t(`calculator.vds.fields.${field.replace(/\./g, "_")}`),
      }),
    });
  }

  function dismissNotice(key) {
    ui.notices = ui.notices.filter((item) => item.key !== key);
  }

  function commit(patch, { changed = [], user = true } = {}) {
    if (user) {
      leafPaths(patch).forEach((path) => userChanged.add(path));
      ui.navigated = true;
    }
    selection.value = merge(selection.value, patch);
    settle(changed);
  }

  function isReady() {
    if (!adapter.value || status.plans.state !== "ready") return false;
    if (data.addonsKey !== addonsKey.value || !["ready", "empty"].includes(status.addons.state)) return false;
    if (availabilityParams.value && data.availabilityKey !== availabilityParams.value.key) return false;

    return true;
  }

  // brings the selection in line with the data: the plan of the location, defaults for the empty fields,
  // the restored order, and a reconcile that keeps what is valid and resets (with a message) what is not
  function settle(changed = []) {
    if (status.plans.state === "ready" && core.value.location) {
      const sel = selection.value;

      if (core.value.filteredPlans.length > 0 && !core.value.plans.some(({ uuid }) => uuid === sel.planId)) {
        const planId = defaultPlanId({
          showcases: core.value.showcases,
          showcaseId: sel.showcaseId,
          locationId: sel.locationId,
          filteredPlans: core.value.filteredPlans,
        });

        if (planId) {
          if (sel.planId) notify("planId", "unavailable");
          selection.value = merge(sel, { planId });
        }
      }
    }

    for (let pass = 0; pass < 3 && isReady(); pass++) {
      const type = adapter.value.type;
      let sel = selection.value;
      const before = JSON.stringify(sel);

      if (needsDefaults(sel, type)) {
        const patch = adapter.value.defaults(ctx.value, sel);

        // the sizes follow a size that was just defaulted, never one the customer already has
        if (!isEmpty(sel.productSize) && patch.resources?.disk) delete patch.resources.disk;
        sel = merge(sel, patch);
      }

      let restoreStep = "";

      if (pendingRestore) {
        sel = merge(sel, omitPaths(pendingRestore.selection, [...userChanged]));
        if (!ui.navigated) restoreStep = pendingRestore.step;
        pendingRestore = null;
      }

      const { patch, resets } = adapter.value.reconcile(ctx.value, sel, { changed });

      sel = merge(sel, patch);
      resets.forEach(({ field, reason, details }) => notify(field, reason, details));
      selection.value = sel;
      if (restoreStep) openStepDirect(restoreStep);

      if (JSON.stringify(sel) === before) break;
      changed = [];
    }

    // a promocode belongs to the plan it was applied to
    if (selection.value.promocodeUuid && plan.value && ui.promocode && ui.promocode.planId !== plan.value.uuid) {
      clearPromocode();
      ui.notices.push({
        key: `promo:${Date.now()}`,
        field: "promocode",
        step: "plan",
        text: t("calculator.vds.reset.promocode"),
      });
    }
  }

  // a new showcase or location: a location the showcase does not offer is replaced by its default, and a new
  // provider invalidates what was chosen for the old one (the typed name and the ssh key stay)
  function relocate(patch) {
    const previous = located.value.provider?.uuid;

    selection.value = merge(selection.value, patch);
    ui.navigated = true;

    if (!core.value.locations.some(({ id }) => id === selection.value.locationId)) {
      const showcase = showcases.value.find(({ uuid }) => uuid === selection.value.showcaseId);
      const main = core.value.locations.find(({ id }) => id.includes(showcase?.main?.default));

      if (selection.value.locationId) notify("locationId", "unavailable");
      selection.value = merge(selection.value, { locationId: main?.id ?? "" });
    }

    const provider = located.value.provider?.uuid;

    if (previous && provider !== previous) {
      selection.value = withoutProviderChoices(selection.value);
      clearPromocode();
      ui.notices = ui.notices.filter(({ field }) => field === "locationId");
      ui.notices.push({
        key: `provider:${Date.now()}`,
        field: "planId",
        step: "plan",
        text: t("calculator.vds.reset.provider"),
      });
    }
    settle(["showcaseId", "locationId"]);
  }

  function setShowcase(showcaseId) {
    pendingRestore = null;
    userChanged.add("showcaseId");
    relocate({ showcaseId });
  }

  function setLocation(locationId) {
    pendingRestore = null;
    userChanged.add("locationId");
    relocate({ locationId });
  }

  const setProduct = (productSize) => commit({ productSize }, { changed: ["productSize"] });
  const setHighCPU = (highCPU) => commit({ highCPU }, { changed: ["highCPU"] });
  const setPeriod = (period) => commit({ period }, { changed: ["period"] });
  // ovh: the tariff is the plan code; picking one by hand stops the stock fallback of the default
  const setPlanCode = (planCode) =>
    commit({ config: { planCode, planPicked: true } }, { changed: ["config.planCode"] });
  const setResources = (resources) => commit({ resources });
  const setOs = (os) => commit({ os });
  const setAddons = (addons) => commit({ addons });
  const setAccess = (access) => commit({ access });

  function setAccessField(field, value) {
    ui.touched[field] = true;
    commit({ access: { [field]: value } });
  }

  function touch(field) {
    ui.touched[field] = true;
  }

  function setPasswordScore(score) {
    ui.passwordScore = score;
  }

  function setPromocode(response) {
    if (!response) return clearPromocode();
    ui.promocode = { uuid: response.uuid, code: response.code, planId: selection.value.planId };
    selection.value = merge(selection.value, { promocodeUuid: response.uuid });
  }

  function clearPromocode() {
    ui.promocode = null;
    selection.value = { ...selection.value, promocodeUuid: "" };
    data.promoPlan = null;
    data.promoKey = "";
  }

  // ------------------------------------------------------------------ steps
  function openStepDirect(target) {
    if (!steps.value.includes(target)) return;
    const index = steps.value.indexOf(target);

    steps.value.slice(0, index + 1).forEach((item) => {
      if (!ui.visited.includes(item)) ui.visited.push(item);
    });
    ui.step = target;
  }

  function goTo(target) {
    ui.navigated = true;
    if (canOpenStep(steps.value, ui.visited, target)) ui.step = target;
  }

  function back() {
    const previous = prevStepOf(steps.value, step.value);

    ui.navigated = true;
    if (previous) ui.step = previous;
  }

  const attempt = (target) => {
    if (!ui.attempted.includes(target)) ui.attempted.push(target);
  };

  // the primary button of the footer: Next validates this step only, the last step is the order
  function primaryAction() {
    ui.navigated = true;
    if (primary.value.disabled) return false;
    if (isLastStep.value) return order();
    attempt(step.value);
    if (Object.keys(errorsOfStep(errors.value, step.value)).length > 0) return false;
    const target = nextStepOf(steps.value, step.value);

    openStepDirect(target);

    return true;
  }

  // validates every step; the first failing one is opened
  function validateAll() {
    steps.value.forEach(attempt);
    const failure = firstFailure(errors.value, steps.value);

    if (!failure) return true;
    openStepDirect(failure.step);

    return false;
  }

  function order() {
    if (!validateAll()) return false;
    if (!authStore.isLogged) {
      loginToOrder();
      return false;
    }
    ui.submitError = "";
    ui.confirmOpen = true;

    return true;
  }

  function closeConfirm() {
    if (ui.submitting) return;
    ui.confirmOpen = false;
    ui.submitError = "";
  }

  // ------------------------------------------------------------------ guest
  function savedOrder() {
    const route = router.currentRoute.value;

    return serializeSavedOrder(selection.value, ctx.value, {
      path: route.path,
      query: route.query,
      activeKey: step.value,
    });
  }

  function loginToOrder() {
    const showcase = showcases.value.find(({ uuid }) => uuid === selection.value.showcaseId) ?? {};

    localStorage.setItem("data", JSON.stringify(savedOrder()));
    appStore.onLogin.info = {
      type: "vdc",
      title: [showcase.promo?.[locale.value]?.title ?? showcase.title ?? "VDS", selection.value.productSize].join(" - "),
      cost: price.value?.periodic ?? 0,
      currency: currenciesStore.unloginedCurrency.title,
    };
    router.push({ name: "login" });
  }

  function copyLink() {
    const link = new URL(location.href);

    link.searchParams.set("data", JSON.stringify(savedOrder()));
    addToClipboard(link.href);
  }

  // ------------------------------------------------------------------ order
  async function recheckStock() {
    const c = ctx.value;
    const code = selection.value.config.planCode;
    const datacenter = c.location?.extra?.region;

    if (!c.provider?.uuid || !datacenter || !code) return;

    try {
      const response = await api.servicesProviders.action({
        uuid: c.provider.uuid,
        action: "get_vps_availability",
        params: { datacenter, planCodes: [code] },
      });
      const fresh = parseAvailability(response)[code];
      const params = availabilityParams.value;

      // no answer means orderable
      if (!fresh || !params) return;
      const known = data.availabilityKey === params.key ? data.availability : {};

      data.availability = { ...known, [code]: fresh };
      data.availabilityKey = params.key;
    } catch (error) {
      console.error(error);
    }
  }

  // balance: App.vue checkBalance (shows its own window); stays false when the money is not there
  async function createOrder({ checkBalance } = {}) {
    if (ui.submitting) return false;
    ui.submitError = "";

    if (!validateAll()) {
      ui.confirmOpen = false;
      return false;
    }

    ui.submitting = true;
    let success = false;

    try {
      const subject = paygSubject(plan.value, currentConfig());

      if (needsBalanceCheck(subject) && checkBalance && !checkBalance(price.value.total)) {
        ui.confirmOpen = false;
        return false;
      }

      if (isVps.value) {
        // the page may have shown the stock for minutes: ask OVH once more
        await recheckStock();

        if (!validateAll()) {
          ui.confirmOpen = false;
          message.error(t("calculator.vds.errors.plan.outOfStock"));
          return false;
        }
      }

      const { instance, createOptions } = adapter.value.payload(ctx.value, selection.value);
      const redirect = redirectAfterOrder(paygSubject(plan.value, instance.config));

      // createInstance changes what it gets (title, billing plan): a retry must start from a clean copy
      await createInstance(clone(instance), createOptions);
      success = true;

      localStorage.removeItem("data");
      appStore.onLogin.redirect = "";
      appStore.onLogin.info = {};
      ui.confirmOpen = false;
      router.push({ path: redirect });

      return true;
    } catch (error) {
      console.error(error);
      ui.submitError = error?.response?.data?.message ?? error?.message ?? String(error);

      return false;
    } finally {
      // after a success the page is left: the order button stays shut
      if (!success) ui.submitting = false;
    }
  }

  // ------------------------------------------------------------------ restore, lifecycle
  // the catalog (providers, showcases, the customer's services) is here: the location and the saved order
  function init(query = {}) {
    if (initialized) return;
    initialized = true;

    if (query.service && !selection.value.showcaseId) {
      selection.value = merge(selection.value, { showcaseId: String(query.service) });
    }
    const raw = localStorage.getItem("data");
    const parsed = parseSavedOrder({
      localStorageData: raw,
      queryData: query.data,
      queryProduct: query.product,
    });

    if (!parsed.valid) {
      if (raw !== null) localStorage.removeItem("data");
    } else if (parsed.source) {
      pendingRestore = parsed;
    }

    if (!userChanged.has("locationId")) {
      const savedId = parsed.locationHint ? resolveSavedLocation(core.value.locations, parsed.locationHint) : "";
      const showcase = showcases.value.find(({ uuid }) => uuid === selection.value.showcaseId);
      const main = parsed.source ? null : core.value.locations.find(({ id }) => id.includes(showcase?.main?.default));
      const locationId = savedId || main?.id || "";

      if (locationId) selection.value = merge(selection.value, { locationId });
    }
    settle();
  }

  // the customer's own service and namespace are the ones the order goes to
  function setAccounts({ services = [], namespaces = [] } = {}) {
    const service = services.find(({ status }) => status !== "DEL") ?? services[0];

    selection.value = merge(selection.value, {
      serviceId: selection.value.serviceId || service?.uuid || "",
      namespaceId: selection.value.namespaceId || namespaces[0]?.uuid || "",
    });
  }

  function reset() {
    selection.value = createSelection();
    Object.assign(ui, {
      step: "location",
      visited: ["location"],
      touched: {},
      attempted: [],
      submitting: false,
      submitError: "",
      confirmOpen: false,
      notices: [],
      navigated: false,
      promocode: null,
      passwordScore: null,
    });
    Object.assign(data, {
      plans: [],
      plansKey: "",
      addons: [],
      addonsKey: "",
      availability: {},
      availabilityKey: "",
      promoPlan: null,
      promoKey: "",
    });
    Object.keys(status).forEach((key) => setStatus(key, "idle"));
    userChanged.clear();
    pendingRestore = null;
    initialized = false;
  }

  return {
    // state
    selection,
    ui,
    data,
    status,
    retries,
    // derived
    ctx,
    core,
    located,
    plan,
    adapter,
    steps,
    step,
    stepIndex,
    isLastStep,
    periods,
    resolved,
    price,
    previewPrice,
    priceLoading,
    errors,
    shownErrors,
    primary,
    showcases,
    locationDescription,
    isPayg,
    currency,
    plansKey,
    addonsKey,
    availabilityParams,
    promoKey,
    nextAfter: computed(() => (plan.value ? nextAfterOrder(paygSubject(plan.value, currentConfig())) : "invoice")),
    // helpers for the components
    errorText,
    fieldError,
    fieldStatus,
    // loaders
    setStatus,
    settle,
    setAccounts,
    // actions
    setShowcase,
    setLocation,
    setProduct,
    setHighCPU,
    setPeriod,
    setPlanCode,
    setResources,
    setOs,
    setAddons,
    setAccess,
    setAccessField,
    touch,
    setPasswordScore,
    setPromocode,
    clearPromocode,
    dismissNotice,
    goTo,
    back,
    primaryAction,
    order,
    closeConfirm,
    createOrder,
    loginToOrder,
    copyLink,
    init,
    reset,
  };
});

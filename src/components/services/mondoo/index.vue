<template>
  <div class="order_wrapper">
    <div v-if="!fetchLoading && !plansLoading" class="order">
      <a-empty v-if="products.length === 0" :description="$t('mondoo.unavailable')" />

      <template v-else>
        <section class="intro">
          <div class="intro__head">
            <div class="intro__icon"><shield-icon /></div>
            <div>
              <h1 class="intro__title">
                {{ $t(isSsh ? "mondoo.landing.ssh title" : "mondoo.landing.title") }}
                <span v-if="showcase?.meta?.beta" class="intro__beta">Beta</span>
              </h1>
              <div class="intro__subtitle">
                {{ $t(isSsh ? "mondoo.landing.ssh subtitle" : "mondoo.landing.subtitle") }}
              </div>
            </div>
          </div>

          <div class="intro__features">
            <div v-for="feature in features" :key="feature.key" class="feature">
              <component :is="feature.icon" class="feature__icon" />
              <div>
                <div class="feature__title">
                  {{ $t(`mondoo.landing.features.${feature.key}.title`) }}
                </div>
                <div class="feature__text">
                  {{ $t(`mondoo.landing.features.${feature.key}.text`) }}
                </div>
              </div>
            </div>
          </div>
        </section>

        <div class="order__columns">
          <div class="order__form">
            <section v-if="products.length > 1" class="card">
              <div class="card__title">
                <span class="card__step">1</span>{{ $t("mondoo.choose plan") }}
              </div>
              <a-row :gutter="[12, 12]">
                <a-col v-for="item in products" :key="item.key" :xs="24" :sm="12">
                  <div
                    class="product"
                    :class="{ 'product--active': item.key === product }"
                    @click="product = item.key"
                  >
                    <div class="product__head">
                      <span class="product__title">{{ item.title }}</span>
                      <a-tag v-if="item.trialDays && !trialUsed(item)" color="green">
                        {{ $t("mondoo.trial days", { n: item.trialDays }) }}
                      </a-tag>
                    </div>
                    <div class="product__limit">
                      {{ item.isSsh ? $t("mondoo.per server") : $t("mondoo.per domain") }}
                    </div>
                    <div class="product__price">
                      {{ item.price }} {{ userCurrency?.code }}
                      <span class="product__period">/ {{ item.period }}</span>
                    </div>
                  </div>
                </a-col>
              </a-row>
            </section>

            <section class="card">
              <div class="card__title">
                <span class="card__step">{{ products.length > 1 ? 2 : 1 }}</span>
                {{ $t(isSsh ? "mondoo.machine" : "mondoo.domain") }}
              </div>

              <template v-if="isSsh">
                <a-select
                  v-model:value="machine"
                  size="large"
                  style="width: 100%"
                  :placeholder="$t('mondoo.machine placeholder')"
                  :not-found-content="$t('mondoo.no machines')"
                  :options="machines"
                />
                <div class="card__hint">{{ $t("mondoo.machine hint") }}</div>
              </template>

              <template v-else>
                <a-input
                  v-model:value="domainInput"
                  size="large"
                  allow-clear
                  :placeholder="$t('mondoo.domain placeholder')"
                  :status="domainError ? 'error' : ''"
                >
                  <template #prefix><global-icon class="card__input-icon" /></template>
                </a-input>
                <div class="card__hint" :class="{ 'card__hint--error': domainError }">
                  {{ domainError || $t("mondoo.domain hint") }}
                </div>

                <div v-if="suggestions.length" class="suggest">
                  <div class="suggest__label">{{ $t("mondoo.landing.your domains") }}</div>
                  <div class="suggest__list">
                    <button
                      v-for="item in suggestions"
                      :key="item"
                      type="button"
                      class="suggest__item"
                      :class="{ 'suggest__item--active': item === domain }"
                      @click="domainInput = item"
                    >
                      {{ item }}
                    </button>
                  </div>
                </div>

                <a-alert
                  v-if="existingScan"
                  type="info"
                  show-icon
                  class="card__alert"
                  :message="$t('mondoo.landing.already scanned', { domain: scanDomainOf(existingScan) })"
                >
                  <template #action>
                    <router-link :to="{ name: 'service', params: { id: existingScan.uuid } }">
                      <a-button size="small">{{ $t("mondoo.badge.open") }}</a-button>
                    </router-link>
                  </template>
                </a-alert>
              </template>
            </section>

            <section v-if="selected?.description" class="card">
              <!-- eslint-disable-next-line vue/no-v-html -- written by the admin -->
              <div class="order__description" v-html="selected.description" />
            </section>
          </div>

          <aside class="order__aside">
            <section class="card summary">
              <div class="summary__product">{{ selected?.title }}</div>
              <div class="summary__target">
                {{ (isSsh ? machineTitle : domain) || $t(isSsh ? "mondoo.machine placeholder" : "mondoo.landing.no domain") }}
              </div>

              <div v-if="onTrial" class="summary__trial">
                <div class="summary__trial-price">{{ $t("mondoo.landing.free") }}</div>
                <div>{{ $t("mondoo.landing.trial for", { n: selected.trialDays }) }}</div>
                <div class="summary__then">
                  {{ $t("mondoo.landing.then") }} {{ selected?.price }} {{ userCurrency?.code }} / {{ selected?.period }}
                </div>
              </div>
              <div v-else class="summary__price">
                {{ selected?.price }} {{ userCurrency?.code }}
                <span class="product__period">/ {{ selected?.period }}</span>
              </div>

              <a-button
                type="primary"
                size="large"
                block
                :disabled="!canOrder"
                @click="modal.confirmCreate = true"
              >
                {{ onTrial ? $t("mondoo.start trial") : $t("mondoo.order") }}
              </a-button>
              <div class="summary__note">{{ $t("mondoo.landing.cancel note") }}</div>
            </section>

            <section class="card sample">
              <div class="sample__label">{{ $t("mondoo.landing.sample") }}</div>
              <div class="sample__head">
                <div class="sample__grade">B</div>
                <div>
                  <div class="sample__domain">example.com</div>
                  <div class="sample__verdict">{{ $t("mondoo.verdict.B") }} · {{ $t("mondoo.score", { n: 78 }) }}</div>
                </div>
              </div>
              <div class="sample__bar">
                <span v-for="part in sample" :key="part.key" :style="{ flexGrow: part.n, background: part.color }" />
              </div>
              <ul class="sample__list">
                <li v-for="key in sampleFindings" :key="key">
                  {{ $t(`mondoo.landing.sample findings.${key}`) }}
                </li>
              </ul>
            </section>
          </aside>
        </div>

        <a-modal
          :title="$t('Confirm')"
          :open="modal.confirmCreate"
          :confirm-loading="modal.confirmLoading"
          :cancel-text="$t('Cancel')"
          @ok="orderClickHandler"
          @cancel="modal.confirmCreate = false"
        >
          <p>
            {{ $t("order_services.Do you want to order") }}:
            {{ selected?.title }} ({{ isSsh ? machineTitle : domain }})
          </p>
          <p v-if="onTrial">{{ $t("mondoo.trial confirm", { n: selected.trialDays }) }}</p>
        </a-modal>
      </template>
    </div>

    <loading v-else />
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { storeToRefs } from "pinia";
import { useNotification } from "@/hooks/utils";
import Loading from "@/components/ui/loading.vue";

import { useAppStore } from "@/stores/app.js";
import { useAuthStore } from "@/stores/auth.js";
import { useSpStore } from "@/stores/sp.js";
import { usePlansStore } from "@/stores/plans.js";
import { useNamespasesStore } from "@/stores/namespaces.js";
import { useInstancesStore } from "@/stores/instances.js";
import { useCurrenciesStore } from "@/stores/currencies";
import { useDescriptionsStore } from "@/stores/descriptions";
import useCreateInstance from "@/hooks/instances/create";
import useServiceId from "@/hooks/services/serviceId";
import {
  cleanDomains,
  isDomain,
  ownDomains,
  periodLabel,
  ratings,
  scanFor,
  trialGroup,
} from "./shared.js";

const shieldIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/SafetyCertificateOutlined")
);
const globalIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/GlobalOutlined")
);
const apiIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/ApiOutlined")
);
const lockIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/LockOutlined")
);
const mailIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/MailOutlined")
);
const clusterIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/ClusterOutlined")
);
const bugIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/BugOutlined")
);
const settingIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/SettingOutlined")
);
const timeIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/FieldTimeOutlined")
);

const domainFeatures = [
  { key: "exposure", icon: apiIcon },
  { key: "tls", icon: lockIcon },
  { key: "mail", icon: mailIcon },
  { key: "subdomains", icon: clusterIcon },
];
const sshFeatures = [
  { key: "packages", icon: bugIcon },
  { key: "hardening", icon: settingIcon },
  { key: "schedule", icon: timeIcon },
];

// The made-up report beside the order button, to show what one looks like.
const sampleCounts = { HIGH: 2, MEDIUM: 5, LOW: 3, NONE: 2 };
const sample = ratings
  .filter(({ key }) => sampleCounts[key])
  .map(({ key, color }) => ({ key, color, n: sampleCounts[key] }));
const sampleFindings = ["dmarc", "hsts", "dnssec"];

const router = useRouter();
const route = useRoute();
const { locale, t } = useI18n();
const { openNotification } = useNotification();

const appStore = useAppStore();
const authStore = useAuthStore();
const spStore = useSpStore();
const plansStore = usePlansStore();
const namespacesStore = useNamespasesStore();
const instancesStore = useInstancesStore();
const { userCurrency } = storeToRefs(useCurrenciesStore());
const descriptionsStore = useDescriptionsStore();
const { getShowcases } = storeToRefs(spStore);
const { createInstance } = useCreateInstance(spStore);

const { serviceId } = useServiceId("mondoo");

const plan = ref(null);
const provider = ref(null);
const product = ref(null);
// A link from a service on a domain (hosting, SSL) brings that domain along.
const domainInput = ref(String(route.query.domain ?? ""));

const cachedPlans = reactive({});
const fetchLoading = ref(false);
const plansLoading = ref(false);
const modal = ref({ confirmCreate: false, confirmLoading: false });

const showcase = computed(() =>
  getShowcases.value.find(({ uuid }) => uuid === serviceId.value)
);

// getShowcases reshapes showcases for display; the plan/provider pairs are
// on the raw ones.
const showcaseItems = computed(
  () =>
    spStore.showcases.find(({ uuid }) => uuid === serviceId.value)?.items ?? []
);

const plans = computed(
  () =>
    cachedPlans[`${provider.value}_${userCurrency.value?.code}`]?.filter(
      ({ type, uuid }) => {
        const items = showcaseItems.value;
        const allowed = items
          .filter(({ servicesProvider }) => servicesProvider === provider.value)
          .map(({ plan }) => plan);

        if (allowed.length < 1) return type === "mondoo";
        return type === "mondoo" && allowed.includes(uuid);
      }
    ) ?? []
);

const planItem = computed(() =>
  plans.value.find(({ uuid }) => uuid === plan.value)
);

const products = computed(() =>
  Object.entries(planItem.value?.products ?? {})
    .filter(([, item]) => item.public !== false)
    .sort(([, a], [, b]) => (a.sorter ?? 0) - (b.sorter ?? 0))
    .map(([key, item]) => ({
      ...item,
      key,
      isSsh: item.meta?.kind === "ssh",
      // The admin's description editor keeps it apart, by descriptionId.
      description:
        descriptionsStore.cachedADescriptions[item.descriptionId]?.text ||
        item.meta?.description,
      period: periodLabel(+item.period, t),
      trialDays: Math.round((+item.meta?.trial?.period || 0) / 86400),
    }))
);

const selected = computed(() =>
  products.value.find(({ key }) => key === product.value)
);

watch(products, (value) => {
  if (!value.find(({ key }) => key === product.value)) {
    product.value = value[0]?.key ?? null;
  }
});

// One domain per order: each further domain is ordered on its own.
const domain = computed(() => cleanDomains([domainInput.value])[0] ?? "");
const domainError = computed(() => {
  if (/[\s,;]/.test(domainInput.value.trim())) return t("mondoo.one domain");
  if (domain.value && !isDomain(domain.value)) {
    return t("mondoo.invalid domain", { domain: domain.value });
  }
  return "";
});

// A trial is once per account and kind (its group). Only instances still
// listed are known here; billing has the final word and issues an invoice
// for an order whose trial was already used.
function trialUsed(item) {
  const group = trialGroup(item, planItem.value);
  return instancesStore.getInstances.some(
    (inst) =>
      inst.config?.trial_ends &&
      trialGroup(inst.billingPlan?.products?.[inst.product], inst.billingPlan) === group
  );
}
const onTrial = computed(
  () => !!selected.value?.trialDays && !trialUsed(selected.value)
);

// A product of kind "ssh" scans one of the customer's machines over SSH
// instead of a set of domains.
const isSsh = computed(() => selected.value?.meta?.kind === "ssh");
const machine = ref(null);
const machines = computed(() =>
  instancesStore.getInstances
    // a scan of a machine is not itself a machine, and neither is a domain scan
    .filter(
      (inst) =>
        (inst.type !== "mondoo" || inst.config?.host) &&
        !inst.config?.instance &&
        !["DELETED", "INIT"].includes(inst.state?.state)
    )
    .map((inst) => ({ value: inst.uuid, label: inst.title }))
);
const machineTitle = computed(
  () => machines.value.find(({ value }) => value === machine.value)?.label ?? ""
);

const features = computed(() => (isSsh.value ? sshFeatures : domainFeatures));

// The customer's own domains that have no scan yet, to pick with one click.
const suggestions = computed(() =>
  ownDomains(instancesStore.getInstances)
    .filter((item) => !scanFor(instancesStore.getInstances, item))
    .slice(0, 8)
);
// A scan the customer already has that covers the typed domain.
const existingScan = computed(() =>
  domain.value && !domainError.value
    ? scanFor(instancesStore.getInstances, domain.value)
    : undefined
);
const scanDomainOf = (inst) => cleanDomains(inst?.config?.domains).join(", ");

const canOrder = computed(() => {
  if (!selected.value) return false;
  if (isSsh.value) return !!machine.value;
  return !!domain.value && !domainError.value;
});

const sp = computed(() => {
  const items = showcaseItems.value;

  return spStore.servicesProviders.filter(({ uuid }) =>
    items.find((item) => uuid === item.servicesProvider)
  );
});

watch(
  sp,
  (value) => {
    if (value.length > 0) provider.value = value[0].uuid;
  },
  { immediate: true }
);

async function fetchPlans(sp) {
  if (!sp) return;
  const cacheKey = `${sp}_${userCurrency.value?.code}`;

  if (cachedPlans[cacheKey]) {
    plan.value = plans.value[0]?.uuid;
    return;
  }
  plansLoading.value = true;
  try {
    const { pool } = await plansStore.fetch({
      anonymously: !authStore.isLogged,
      sp_uuid: sp,
    });

    await Promise.allSettled(
      pool
        .flatMap((p) => Object.values(p.products ?? {}))
        .map(({ descriptionId }) => descriptionId)
        .filter(Boolean)
        .map((id) => descriptionsStore.fetchById(id))
    );

    cachedPlans[cacheKey] = pool;
    plan.value = plans.value[0]?.uuid;
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;

    openNotification("error", { message });
  } finally {
    plansLoading.value = false;
  }
}

watch(provider, (uuid) => fetchPlans(uuid), { immediate: true });
watch(userCurrency, () => fetchPlans(provider.value));

function orderClickHandler() {
  if (!canOrder.value) return;

  const instance = {
    config: isSsh.value
      ? { instance: machine.value, auto_renew: false }
      : { domains: [domain.value], auto_renew: false },
    title: isSsh.value
      ? `${machineTitle.value} ${t("mondoo.scan title suffix")}`
      : `${domain.value} ${t("mondoo.title suffix")}`,
    billing_plan: planItem.value,
    product: product.value,
  };

  if (!authStore.userdata.uuid) {
    appStore.onLogin.redirect = route.name;
    appStore.onLogin.redirectQuery = route.query;
    appStore.onLogin.info = {
      type: "mondoo",
      title:
        showcase.value?.promo?.[locale.value]?.title ??
        showcase.value?.title ??
        "Mondoo",
      cost: selected.value.price,
      currency: userCurrency.value.code,
    };
    appStore.onLogin.action = () => {
      orderClickHandler();
    };

    router.push({ name: "login" });
    return;
  }

  create(instance);
}

async function create(instance) {
  modal.value.confirmLoading = true;

  try {
    await createInstance(instance, {
      provider: provider.value,
      instancesGroupType: "mondoo",
    });
    router.push({ path: "/services" });
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;

    openNotification("error", { message });
    console.error(error);
  } finally {
    modal.value.confirmLoading = false;
    modal.value.confirmCreate = false;
  }
}

async function fetch() {
  try {
    fetchLoading.value = true;
    const promises = [
      authStore.fetchBillingData(),
      spStore.fetch(!authStore.isLogged),
    ];

    if (authStore.isLogged) {
      promises.push(namespacesStore.fetch(), instancesStore.fetch());
    }

    await Promise.all(promises);
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;

    if (error.response?.data?.code === 16) return;
    openNotification("error", { message: t(message) });
    console.error(error);
  } finally {
    fetchLoading.value = false;
  }
}

fetch();
</script>

<script>
export default { name: "MondooComponent" };
</script>

<style scoped>
.order_wrapper {
  position: relative;
  width: 100%;
  min-height: 100%;
}

.order {
  position: absolute;
  left: 50%;
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 1024px;
  margin-top: 15px;
  padding-bottom: 20px;
  transform: translateX(-50%);
}

.card,
.intro {
  padding: 20px;
  border-radius: 20px;
  background: var(--bright_font);
  box-shadow: 5px 8px 10px rgba(0, 0, 0, 0.08), 0px 0px 12px rgba(0, 0, 0, 0.05);
}

.intro__head {
  display: flex;
  gap: 16px;
  align-items: center;
}

.intro__icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--main) 12%, transparent);
  color: var(--main);
  font-size: 28px;
}

.intro__title {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.25;
}

.intro__beta {
  display: inline-block;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: 10px;
  background: linear-gradient(135deg, #7b61ff, #4a6cf7);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  vertical-align: middle;
}

.intro__subtitle {
  margin-top: 2px;
  color: var(--gray);
}

.intro__features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
  margin-top: 20px;
}

.feature {
  display: flex;
  gap: 10px;
}

.feature__icon {
  flex: none;
  margin-top: 3px;
  color: var(--main);
  font-size: 18px;
}

.feature__title {
  font-weight: 600;
}

.feature__text {
  color: var(--gray);
  font-size: 0.9rem;
}

.order__columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 16px;
  align-items: start;
}

.order__form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.order__aside {
  position: sticky;
  top: 15px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

@media (max-width: 860px) {
  .order__columns {
    grid-template-columns: minmax(0, 1fr);
  }

  .order__aside {
    position: static;
  }
}

.card__title {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 14px;
  font-size: 1.1rem;
  font-weight: 700;
}

.card__step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--main);
  color: #fff;
  font-size: 0.85rem;
}

.card__hint {
  margin-top: 6px;
  color: var(--gray);
  font-size: 0.9rem;
}

.card__hint--error {
  color: var(--err);
}

.card__input-icon {
  color: var(--gray);
}

.card__alert {
  margin-top: 12px;
}

.suggest {
  margin-top: 14px;
}

.suggest__label {
  margin-bottom: 6px;
  color: var(--gray);
  font-size: 0.85rem;
}

.suggest__list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.suggest__item {
  padding: 3px 12px;
  border: 1px solid var(--border_color, #e5e5e5);
  border-radius: 14px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}

.suggest__item:hover,
.suggest__item--active {
  border-color: var(--main);
}

.suggest__item--active {
  background: color-mix(in srgb, var(--main) 10%, transparent);
}

.order__description {
  color: var(--gray);
}

.product {
  height: 100%;
  padding: 14px 16px;
  border: 2px solid var(--border_color, #e5e5e5);
  border-radius: 14px;
  cursor: pointer;
  transition: border-color 0.2s;
}

.product--active {
  border-color: var(--main);
}

.product__head {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  justify-content: space-between;
}

.product__title {
  font-weight: 600;
}

.product__limit {
  margin-top: 2px;
  color: var(--gray);
  font-size: 0.9rem;
}

.product__price {
  margin-top: 10px;
  font-size: 1.3rem;
  font-weight: 700;
}

.product__period {
  font-size: 0.9rem;
  font-weight: 400;
  color: var(--gray);
}

.summary__product {
  color: var(--gray);
  font-size: 0.9rem;
}

.summary__target {
  margin-bottom: 14px;
  font-size: 1.15rem;
  font-weight: 600;
  word-break: break-all;
}

.summary__price {
  margin-bottom: 14px;
  font-size: 1.6rem;
  font-weight: 700;
}

.summary__trial {
  margin-bottom: 14px;
}

.summary__trial-price {
  color: var(--success);
  font-size: 1.6rem;
  font-weight: 700;
}

.summary__then,
.summary__note {
  color: var(--gray);
  font-size: 0.85rem;
}

.summary__note {
  margin-top: 8px;
  text-align: center;
}

.sample__label {
  margin-bottom: 10px;
  color: var(--gray);
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.sample__head {
  display: flex;
  gap: 12px;
  align-items: center;
}

.sample__grade {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 3px solid #689f38;
  border-radius: 50%;
  color: #689f38;
  font-size: 1.3rem;
  font-weight: 800;
}

.sample__domain {
  font-weight: 600;
}

.sample__verdict {
  color: var(--gray);
  font-size: 0.85rem;
}

.sample__bar {
  display: flex;
  gap: 3px;
  height: 8px;
  margin: 14px 0 10px;
  overflow: hidden;
  border-radius: 4px;
}

.sample__bar span {
  flex-basis: 0;
}

.sample__list {
  margin: 0;
  padding-left: 18px;
  color: var(--gray);
  font-size: 0.85rem;
}
</style>

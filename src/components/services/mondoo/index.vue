<template>
  <div class="order_wrapper">
    <div v-if="!fetchLoading && !plansLoading" class="order">
      <a-empty
        v-if="!domainProduct && !serverProduct"
        :description="$t('mondoo.unavailable')"
      />

      <template v-else>
        <section class="intro">
          <div class="intro__head">
            <div class="intro__icon"><shield-icon /></div>
            <div>
              <h1 class="intro__title">
                {{ $t("mondoo.landing.title") }}
                <span v-if="showcase?.meta?.beta" class="intro__beta">Beta</span>
              </h1>
              <div class="intro__subtitle">{{ $t(subtitleKey) }}</div>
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
            <section class="card">
              <div class="card__title">{{ $t("mondoo.pick.title") }}</div>
              <a-alert
                v-if="route.query.instance && !serverProduct"
                type="info"
                show-icon
                class="pick__alert"
                :message="$t('mondoo.pick.no server product')"
              />

              <!-- Servers: scanned from the inside, over SSH. -->
              <div v-if="serverProduct" class="group">
                <div class="group__head">
                  <cloud-server-icon class="group__icon" />
                  <div>
                    <div class="group__title">{{ $t("mondoo.pick.servers") }}</div>
                    <div class="group__hint">{{ $t("mondoo.pick.servers hint") }}</div>
                  </div>
                  <span class="group__price">
                    {{ serverProduct.price }} {{ userCurrency?.code }} / {{ serverProduct.period }}
                  </span>
                </div>

                <div v-if="!authStore.isLogged" class="group__empty">
                  {{ $t("mondoo.pick.login for servers") }}
                </div>
                <div v-else-if="!servers.length" class="group__empty">
                  {{ $t("mondoo.no machines") }}
                </div>
                <div v-else class="targets">
                  <template v-for="server in servers" :key="server.uuid">
                    <router-link
                      v-if="server.scan"
                      class="target target--done"
                      :to="{ name: 'service', params: { id: server.scan.uuid } }"
                    >
                      <check-icon class="target__mark target__mark--done" />
                      <span class="target__main">
                        <span class="target__name">{{ server.title }}</span>
                        <span class="target__sub">{{ server.ip }}</span>
                      </span>
                      <span class="target__status">{{ $t("mondoo.pick.scanning") }} →</span>
                    </router-link>
                    <button
                      v-else
                      type="button"
                      class="target"
                      :class="{ 'target--on': isPicked('server', server.uuid) }"
                      @click="toggle('server', server.uuid)"
                    >
                      <span class="target__mark" />
                      <span class="target__main">
                        <span class="target__name">{{ server.title }}</span>
                        <span class="target__sub">{{ server.ip }}</span>
                      </span>
                    </button>
                  </template>
                </div>
              </div>

              <!-- Domains: scanned from the outside, subdomains included. -->
              <div v-if="domainProduct" class="group">
                <div class="group__head">
                  <global-icon class="group__icon" />
                  <div>
                    <div class="group__title">{{ $t("mondoo.pick.domains") }}</div>
                    <div class="group__hint">{{ $t("mondoo.pick.domains hint") }}</div>
                  </div>
                  <span class="group__price">
                    {{ domainProduct.price }} {{ userCurrency?.code }} / {{ domainProduct.period }}
                  </span>
                </div>

                <div v-if="domainOptions.length" class="targets">
                  <template v-for="item in domainOptions" :key="item.name">
                    <router-link
                      v-if="item.scan"
                      class="target target--done"
                      :to="{ name: 'service', params: { id: item.scan.uuid } }"
                    >
                      <check-icon class="target__mark target__mark--done" />
                      <span class="target__main">
                        <span class="target__name">{{ item.name }}</span>
                      </span>
                      <span class="target__status">{{ $t("mondoo.pick.scanning") }} →</span>
                    </router-link>
                    <button
                      v-else
                      type="button"
                      class="target"
                      :class="{ 'target--on': isPicked('domain', item.name) }"
                      @click="toggle('domain', item.name)"
                    >
                      <span class="target__mark" />
                      <span class="target__main">
                        <span class="target__name">{{ item.name }}</span>
                      </span>
                    </button>
                  </template>
                </div>

                <div class="add-domain">
                  <a-input
                    v-model:value="domainInput"
                    allow-clear
                    :placeholder="$t('mondoo.pick.other domain')"
                    :status="domainError ? 'error' : ''"
                    @press-enter="addDomain"
                  >
                    <template #prefix><plus-icon class="card__input-icon" /></template>
                  </a-input>
                  <a-button :disabled="!domain || !!domainError" @click="addDomain">
                    {{ $t("mondoo.pick.add") }}
                  </a-button>
                </div>
                <div v-if="domainError" class="card__hint card__hint--error">
                  {{ domainError }}
                </div>
              </div>
            </section>

            <section v-for="item in descriptions" :key="item.key" class="card">
              <!-- eslint-disable-next-line vue/no-v-html -- written by the admin -->
              <div class="order__description" v-html="item.description" />
            </section>
          </div>

          <!-- A real report, so the customer sees what they will get. -->
          <mondoo-sample-report :prefer="samplePrefer" class="order__sample" />

          <aside class="order__aside">
            <section class="card summary">
              <div class="summary__head">{{ $t("mondoo.pick.summary") }}</div>

              <div v-if="!lines.length" class="summary__empty">
                {{ $t("mondoo.pick.nothing") }}
              </div>
              <ul v-else class="summary__lines">
                <li v-for="line in lines" :key="line.key" class="summary__line">
                  <component
                    :is="line.kind === 'server' ? cloudServerIcon : globalIcon"
                    class="summary__icon"
                  />
                  <span class="summary__name">{{ line.label }}</span>
                  <span v-if="line.trial" class="summary__free">
                    {{ $t("mondoo.trial days", { n: line.product.trialDays }) }}
                  </span>
                  <span v-else class="summary__cost">
                    {{ line.product.price }} {{ userCurrency?.code }}
                  </span>
                  <button
                    type="button"
                    class="summary__remove"
                    :title="$t('Cancel')"
                    @click="toggle(line.kind, line.value)"
                  >
                    ×
                  </button>
                </li>
              </ul>

              <!-- What the order comes with: fills the card beside the taller ones. -->
              <ul class="summary__perks">
                <li v-if="trialDays">{{ $t("mondoo.pick.perks.trial", { n: trialDays }) }}</li>
                <li>{{ $t("mondoo.pick.perks.install") }}</li>
                <li>{{ $t("mondoo.pick.perks.daily") }}</li>
                <li>{{ $t("mondoo.pick.perks.cancel") }}</li>
              </ul>

              <div v-if="lines.length" class="summary__total">
                <span>{{ $t("mondoo.pick.total") }}</span>
                <span v-if="total > 0" class="summary__price">
                  {{ total }} {{ userCurrency?.code }}
                </span>
                <span v-else class="summary__trial-price">{{ $t("mondoo.landing.free") }}</span>
              </div>
              <div v-if="trialLines.length" class="summary__then">
                {{ $t("mondoo.pick.then", { price: renewal, currency: userCurrency?.code, period: lines[0].product.period }) }}
              </div>

              <a-button
                type="primary"
                size="large"
                block
                class="summary__button"
                :disabled="!lines.length"
                @click="modal.confirmCreate = true"
              >
                {{ orderLabel }}
              </a-button>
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
          <!-- All on trial: ask to start the free test; otherwise the usual order question. -->
          <p class="confirm__question">
            <template v-if="allTrial">
              {{ $t("mondoo.confirm.trial question", { n: trialLines[0].product.trialDays }) }}
            </template>
            <template v-else>{{ $t("order_services.Do you want to order") }}:</template>
          </p>
          <ul class="confirm__list">
            <li v-for="line in lines" :key="line.key">
              <span class="confirm__kind">{{ $t(`mondoo.confirm.${line.kind}`) }}:</span>
              {{ line.label }}
              <span v-if="!allTrial && line.trial" class="confirm__trial">
                · {{ $t("mondoo.confirm.free days", { n: line.product.trialDays }) }}
              </span>
            </li>
          </ul>
          <p v-if="trialLines.length" class="confirm__terms">
            {{ $t("mondoo.confirm.after trial") }}
          </p>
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
  domainOwners,
  isDomain,
  ownDomains,
  scannedDomains,
  ownServers,
  periodLabel,
  scanFor,
  serverScan,
  trialGroup,
} from "./shared.js";

const shieldIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/SafetyCertificateOutlined")
);
const globalIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/GlobalOutlined")
);
const cloudServerIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/CloudServerOutlined")
);
const checkIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/CheckCircleFilled")
);
const plusIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/PlusOutlined")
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

const MondooSampleReport = defineAsyncComponent(() => import("./sampleReport.vue"));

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

const provider = ref(null);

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

const products = computed(() =>
  // Every plan of the showcase: the domain and the server products may sit
  // in one plan or in two.
  plans.value
    .flatMap((plan) =>
      Object.entries(plan.products ?? {}).map(([key, item]) => [key, item, plan])
    )
    .filter(([, item]) => item.public !== false)
    .sort(([, a], [, b]) => (a.sorter ?? 0) - (b.sorter ?? 0))
    .map(([key, item, plan]) => ({
      ...item,
      key,
      plan,
      isSsh: item.meta?.kind === "ssh",
      // The admin's description editor keeps it apart, by descriptionId.
      description:
        descriptionsStore.cachedADescriptions[item.descriptionId]?.text ||
        item.meta?.description,
      period: periodLabel(+item.period, t),
      trialDays: Math.round((+item.meta?.trial?.period || 0) / 86400),
    }))
);

// The customer buys "a security check" and picks what to check: domains,
// servers or both. Behind it the plan has a product per kind of scan, and
// each picked target becomes its own service.
const domainProduct = computed(() => products.value.find((p) => !p.isSsh));
const serverProduct = computed(() => products.value.find((p) => p.isSsh));
// The sample opens on the kind of check the customer came for.
// The longest trial on offer, for the order card.
const trialDays = computed(() =>
  Math.max(domainProduct.value?.trialDays || 0, serverProduct.value?.trialDays || 0)
);
// The sample shows the kind of check picked last ("server:..." or
// "domain:..."), or the one the customer came for.
const samplePrefer = computed(() => {
  const last = picked.value.at(-1)?.split(":")[0];
  if (last === "server" || last === "domain") return last;
  return serverProduct.value && (!domainProduct.value || route.query.instance) ? "server" : "domain";
});
const productOf = (kind) =>
  kind === "server" ? serverProduct.value : domainProduct.value;

const descriptions = computed(() =>
  [domainProduct.value, serverProduct.value].filter((p) => p?.description)
);

const subtitleKey = computed(() => {
  if (domainProduct.value && serverProduct.value) return "mondoo.pick.subtitle";
  return serverProduct.value
    ? "mondoo.landing.ssh subtitle"
    : "mondoo.landing.subtitle";
});
const features = computed(() => {
  if (domainProduct.value && serverProduct.value) {
    return [domainFeatures[0], domainFeatures[1], sshFeatures[0], sshFeatures[1]];
  }
  return serverProduct.value ? sshFeatures : domainFeatures;
});

// What to scan. A key is "server:<uuid>" or "domain:<name>".
const picked = ref([]);
const keyOf = (kind, value) => `${kind}:${value}`;
const isPicked = (kind, value) => picked.value.includes(keyOf(kind, value));
function toggle(kind, value) {
  const key = keyOf(kind, value);

  picked.value = picked.value.includes(key)
    ? picked.value.filter((item) => item !== key)
    : [...picked.value, key];
}

const servers = computed(() =>
  ownServers(instancesStore.getInstances).map((server) => ({
    ...server,
    scan: serverScan(instancesStore.getInstances, server.uuid),
  }))
);

// Domains typed in by hand, besides the ones of the customer's services.
const customDomains = ref([]);
const domainOptions = computed(() =>
  cleanDomains([
    ...ownDomains(instancesStore.getInstances),
    ...scannedDomains(instancesStore.getInstances),
    ...customDomains.value,
  ]).map((name) => ({
    name,
    scan: scanFor(instancesStore.getInstances, name),
  }))
);

const domainInput = ref("");
const domain = computed(() => cleanDomains([domainInput.value])[0] ?? "");
const domainError = computed(() => {
  if (/[\s,;]/.test(domainInput.value.trim())) return t("mondoo.one domain");
  if (domain.value && !isDomain(domain.value)) {
    return t("mondoo.invalid domain", { domain: domain.value });
  }
  return "";
});

function addDomain() {
  if (!domain.value || domainError.value) return;
  pickDomain(domain.value);
  domainInput.value = "";
}

function pickDomain(name) {
  if (!customDomains.value.includes(name)) {
    customDomains.value = [...customDomains.value, name];
  }
  if (!isPicked("domain", name)) toggle("domain", name);
}

// A link from a service brings what to scan along: ?domain= from a hosting,
// SSL or domain page (several, comma separated, after a login), ?instance=
// from a server's page.
cleanDomains(String(route.query.domain ?? "").split(","))
  .filter(isDomain)
  .forEach(pickDomain);
if (route.query.instance) toggle("server", String(route.query.instance));

// A product's free trial is counted, as billing counts it, per account
// (scope "account", the default) or per target (scope "config:<key>": one
// trial per domain, or per server, whoever orders it). Only this account's
// instances are known here; billing has the final word and issues an
// invoice for an order whose trial was already used.
const trialScope = (product) => product?.meta?.trial?.scope || "account";
const trialKey = (product) =>
  trialScope(product).startsWith("config:")
    ? trialScope(product).slice("config:".length)
    : "";
const sameTrial = (inst, product) =>
  inst.config?.trial_ends &&
  trialGroup(inst.billingPlan?.products?.[inst.product], inst.billingPlan) ===
    trialGroup(product, product.plan);

function trialUsed(product, value) {
  const key = trialKey(product);

  return instancesStore.getInstances.some(
    (inst) =>
      sameTrial(inst, product) &&
      (!key || String(inst.config?.[key] ?? "").toLowerCase() === value)
  );
}

// The picked targets that can be ordered, in the order shown: servers first.
const lines = computed(() => {
  const result = [];

  if (serverProduct.value) {
    servers.value
      .filter((server) => !server.scan && isPicked("server", server.uuid))
      .forEach((server) =>
        result.push({ kind: "server", value: server.uuid, label: server.title })
      );
  }
  if (domainProduct.value) {
    domainOptions.value
      .filter((item) => !item.scan && isPicked("domain", item.name))
      .forEach((item) =>
        result.push({ kind: "domain", value: item.name, label: item.name })
      );
  }

  // A trial per account goes to the first target of its group only; a trial
  // per target goes to each target that has not had one.
  const trialTaken = new Set();
  return result.map((line) => {
    const product = productOf(line.kind);
    const perTarget = !!trialKey(product);
    const group = trialGroup(product, product.plan);
    const trial =
      !!product.trialDays &&
      !trialUsed(product, line.value) &&
      (perTarget || !trialTaken.has(group));

    if (trial) trialTaken.add(group);
    return { ...line, key: keyOf(line.kind, line.value), product, trial };
  });
});

const trialLines = computed(() => lines.value.filter((line) => line.trial));
const allTrial = computed(
  () => !!lines.value.length && trialLines.value.length === lines.value.length
);
const round = (n) => Math.round(n * 100) / 100;
const total = computed(() =>
  round(
    lines.value
      .filter((line) => !line.trial)
      .reduce((sum, line) => sum + +line.product.price, 0)
  )
);
const renewal = computed(() =>
  round(lines.value.reduce((sum, line) => sum + +line.product.price, 0))
);

const orderLabel = computed(() => {
  const n = lines.value.length;

  if (n && trialLines.value.length === n) return t("mondoo.start trial");
  return n > 1 ? t("mondoo.pick.order n", { n }) : t("mondoo.order");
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
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;

    openNotification("error", { message });
  } finally {
    plansLoading.value = false;
  }
}

watch(provider, (uuid) => fetchPlans(uuid), { immediate: true });
watch(userCurrency, () => fetchPlans(provider.value));

// One service per target: the driver scans one domain or one server each.
function instanceFor(line) {
  const server = line.kind === "server";

  return {
    config: server
      ? { instance: line.value, auto_renew: false }
      : // domain repeats the one domain as a plain value: billing ties a
        // per-domain free trial to it (trial scope "config:domain").
        { domains: [line.value], domain: line.value, auto_renew: false },
    title: server
      ? `${line.label} ${t("mondoo.scan title suffix")}`
      : `${line.label} ${t("mondoo.title suffix")}`,
    billing_plan: line.product.plan,
    product: line.product.key,
  };
}

function orderClickHandler() {
  if (!lines.value.length) return;

  if (!authStore.userdata.uuid) {
    // Only typed domains can be picked before a login: keep them in the link.
    const domains = lines.value
      .filter((line) => line.kind === "domain")
      .map((line) => line.value);

    appStore.onLogin.redirect = route.name;
    appStore.onLogin.redirectQuery = { ...route.query, domain: domains.join(",") };
    appStore.onLogin.info = {
      type: "mondoo",
      title:
        showcase.value?.promo?.[locale.value]?.title ??
        showcase.value?.title ??
        "Mondoo",
      cost: total.value,
      currency: userCurrency.value.code,
    };
    appStore.onLogin.action = () => {
      orderClickHandler();
    };

    router.push({ name: "login" });
    return;
  }

  create();
}

// Where the customer goes after ordering: to the service the check is for,
// which shows its results (their server, their hosting or domain); for a
// domain they have no service of, to the check itself. Several checks: the
// services list. Replaced, so "back" skips the order page.
function afterOrder(ordered) {
  if (ordered.length !== 1) return { path: "/services" };
  const [line] = ordered;
  const instances = instancesStore.getInstances;

  if (line.kind === "server") {
    return { name: "openCloud", params: { uuid: line.value } };
  }
  const owner = domainOwners(instances)[line.value];
  if (owner) return { name: "service", params: { id: owner } };

  const scan = scanFor(instances, line.value);
  return scan ? { name: "service", params: { id: scan.uuid } } : { path: "/services" };
}

async function create() {
  modal.value.confirmLoading = true;
  let created = 0;

  try {
    // One after another: each order updates the same service.
    for (const line of lines.value) {
      await createInstance(instanceFor(line), {
        provider: provider.value,
        instancesGroupType: "mondoo",
      });
      created++;
      await instancesStore.fetch(true);
    }
    router.replace(afterOrder(lines.value));
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;

    openNotification("error", {
      message,
      description: created ? t("mondoo.pick.partial", { n: created }) : undefined,
    });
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
  max-width: 1400px;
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
  align-items: flex-start;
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

/* What to check, a real report, and the order on the right. Narrower: the
   report goes under what to check; narrower still, everything in one column. */
.order__columns {
  display: grid;
  grid-template-areas: "pick sample order";
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) 300px;
  gap: 16px;
  align-items: stretch;
}

/* Side by side the three cards are one height; the order's button sits at
   its bottom, level with the others. */
.order__form > .card:first-child,
.order__aside > .summary {
  flex: 1;
}

.order__aside > .summary {
  display: flex;
  flex-direction: column;
}

.summary__perks {
  margin: 4px 0 16px;
  padding: 0;
  list-style: none;
  color: var(--gray);
  font-size: 0.85rem;
}

.summary__perks li {
  padding: 2px 0;
}

.summary__perks li::before {
  margin-right: 6px;
  color: var(--success);
  content: "✓";
}

.order__aside > .summary > .summary__perks {
  margin-bottom: auto;
  padding-bottom: 16px;
}

.order__form {
  display: flex;
  flex-direction: column;
  grid-area: pick;
  gap: 16px;
}

.order__sample {
  grid-area: sample;
}

.order__aside {
  position: sticky;
  top: 15px;
  display: flex;
  flex-direction: column;
  grid-area: order;
  gap: 16px;
}

@media (max-width: 1280px) {
  .order__columns {
    grid-template-areas: "pick order" "sample order";
    grid-template-columns: minmax(0, 1fr) 300px;
  }

  .order__aside {
    align-self: start;
  }
}

@media (max-width: 860px) {
  .order__columns {
    grid-template-areas: "pick" "order" "sample";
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

.order__description {
  color: var(--gray);
}

.summary__price {
  margin-bottom: 14px;
  font-size: 1.6rem;
  font-weight: 700;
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


.group + .group {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--border_color, #ececec);
}

.group__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 12px;
}

.group__icon {
  flex: none;
  margin-top: 3px;
  color: var(--main);
  font-size: 20px;
}

.group__title {
  font-weight: 600;
}

.group__hint,
.group__empty {
  color: var(--gray);
  font-size: 0.9rem;
}

.group__price {
  flex: none;
  margin-left: auto;
  color: var(--gray);
  font-size: 0.9rem;
  white-space: nowrap;
}

/* Long lists scroll instead of stretching the cards beside them. */
.targets {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
  max-height: 228px;
  overflow-y: auto;
  padding: 2px;
}

.target {
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  padding: 10px 12px;
  border: 1.5px solid var(--border_color, #e5e5e5);
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}

.target:hover {
  border-color: var(--main);
  color: inherit;
}

.target--on {
  border-color: var(--main);
  background: color-mix(in srgb, var(--main) 8%, transparent);
}

.target--done {
  border-style: dashed;
}

.target__mark {
  position: relative;
  flex: none;
  width: 18px;
  height: 18px;
  border: 1.5px solid var(--border_color, #c9c9c9);
  border-radius: 5px;
}

.target--on .target__mark {
  border-color: var(--main);
  background: var(--main);
}

.target--on .target__mark::after {
  position: absolute;
  top: 1px;
  left: 5px;
  width: 5px;
  height: 10px;
  border: solid #fff;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
  content: "";
}

.target__mark--done {
  width: auto;
  height: auto;
  border: none;
  color: var(--success);
  font-size: 18px;
}

.target__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.target__name {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.target__sub {
  color: var(--gray);
  font-size: 0.8rem;
}

.target__status {
  flex: none;
  color: var(--main);
  font-size: 0.8rem;
}

.pick__alert {
  margin-bottom: 16px;
}

.add-domain {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.summary__head {
  margin-bottom: 12px;
  font-size: 1.1rem;
  font-weight: 700;
}

.summary__empty {
  margin-bottom: 14px;
  color: var(--gray);
}

.summary__lines {
  max-height: 172px;
  margin: 0 0 12px;
  padding: 0 4px 0 0;
  overflow-y: auto;
  list-style: none;
}

.summary__line {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid var(--border_color, #f0f0f0);
}

.summary__icon {
  flex: none;
  color: var(--gray);
}

.summary__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary__free {
  color: var(--success);
  font-size: 0.85rem;
  white-space: nowrap;
}

.summary__cost {
  white-space: nowrap;
}

.summary__remove {
  padding: 0 2px;
  border: none;
  background: none;
  color: var(--gray);
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;
}

.summary__remove:hover {
  color: var(--err);
}

.summary__total {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-weight: 600;
}

.summary__total .summary__price,
.summary__total .summary__trial-price {
  margin: 0;
  font-size: 1.4rem;
}

.summary__button {
  margin-top: 14px;
}

.confirm__question {
  font-weight: 600;
}
.confirm__kind {
  color: var(--gray);
}
.confirm__trial {
  color: var(--success);
}
.confirm__terms {
  white-space: pre-line;
}
.confirm__list {
  padding-left: 18px;
}
</style>

<template>
  <div class="service-page">
    <div class="container">
      <div class="service-page-card">
        <template v-if="service">
          <!-- A Mondoo scan: its subscription first (what it costs, when it
               renews, an invoice to pay), then the results. -->
          <template v-if="isMondoo">
            <div class="service-page__section">
              {{ t("mondoo.subscription") }}
            </div>
            <div class="subscription">
              <div class="subscription__facts">
                <span v-if="mondooTrialEnds" class="subscription__trial">
                  {{ t("mondoo.trial line", { date: mondooTrialEnds }) }}
                </span>
                <span>
                  <template v-if="mondooTrialEnds">{{ t("mondoo.landing.then") }}&nbsp;</template>
                  <b>{{ service.recurringamount }} {{ currency.title }}</b>
                  / {{ service.billingcycle?.toLowerCase() }}
                </span>
                <span v-if="service.nextduedate !== '0000-00-00'">
                  {{ t("mondoo.renews", { date: localDate(service.nextduedate) }) }}
                </span>
                <span v-if="lastInvoice">
                  {{ capitalize(t("invoice status")) }}:
                  <a-tag :color="getInvoiceStatusColor" class="subscription__tag">
                    {{ t(lastInvoice.status) }}
                  </a-tag>
                </span>
                <span v-if="lastInvoice">
                  {{ capitalize(t("userService.auto renew")) }}:
                  <a-switch
                    size="small"
                    :loading="isUpdateAutoRenewLoading"
                    :checked="service.meta?.autoRenew"
                    @update:checked="updateInstanceAutoRenew"
                  />
                </span>
              </div>
              <div
                v-if="isActionsActive || lastInvoice"
                class="subscription__actions"
              >
                <a-button
                  v-if="lastInvoice"
                  size="small"
                  :type="invoiceUnpaid ? 'primary' : 'default'"
                  @click="clickOnInvoice"
                >
                  {{ t(invoiceUnpaid ? "mondoo.pay" : "open") }}
                </a-button>
                <a-button
                  v-if="
                    isActionsActive &&
                    !invoiceUnpaid &&
                    service.nextduedate !== '0000-00-00' &&
                    authStore.can('invoice')
                  "
                  size="small"
                  @click="sendRenew"
                >
                  {{ capitalize(t("renew")) }}
                </a-button>
                <a-button
                  v-if="isActionsActive && !authStore.isMember"
                  danger
                  size="small"
                  @click="sendDelete"
                >
                  {{ t("Delete") }}
                </a-button>
              </div>
            </div>
            <component :is="getModuleButtons" :service="service" />
          </template>

          <div v-else class="service-page__header">
            <div class="service-page__title">
              {{ service.name }}
            </div>
            <!-- <div v-if="service.domain" class="service-page__domain">
              <a :href="service.domain">{{ service.domain }}</a>
            </div> -->

            <div v-if="service.groupname === 'b24-apps'">
              <a
                style="font-size: 1rem; margin-right: 10px"
                href="https://crmkonsultant.pl/blog/instrukcje/instrukcje-dotyczace-instalacji-i-konfiguracji-telefonii-play-w-bitrix24/"
                >FAQ</a
              >
            </div>
          </div>

          <!-- No security check yet: the offer, right under the title. -->
          <mondoo-badge
            v-if="hasDomainScan && service.domain && !domainScanned"
            :domain="service.domain"
          />

          <div
            v-if="
              service.domain &&
              service.groupname !== 'b24-apps' &&
              !isMondoo
            "
            class="service-page__info"
          >
            <div class="service-page__info-title">
              {{
                /^[a-z0-9][a-z0-9-]*\.[a-z]{2,}$/i.test(service.domain)
                  ? t("ssl_product.domain")
                  : capitalize(t("key"))
              }}:
              <span style="font-weight: 400">{{ service.domain }}</span>
            </div>
          </div>

          <div
            class="service-page__info"
            v-if="service.groupname === 'b24-apps'"
          >
            <div style="display: flex">
              <a-row style="width: 60%">
                <a-col :span="24">
                  <a-form-item
                    :help="domainError ? $t('domain is wrong') : ''"
                    :label="$t('bitrix_domain')"
                    :validate-status="domainError ? 'error' : ''"
                  >
                    <a-input
                      v-model:value="service.resources.bitrix_domain"
                      :placeholder="$t('bitrix_domain')"
                      @blur="validateDomain"
                    />
                  </a-form-item>
                </a-col>
              </a-row>
              <a-button
                :loading="isUpdateDomainLoading"
                @click="updateInstanceDomain"
                style="margin-left: 10px"
                type="primary"
              >
                {{ t("Save") }}
              </a-button>
            </div>
          </div>

          <div
            v-if="!isMondoo"
            class="service-page__info"
            :style="
              service.groupname === 'OpenAI'
                ? { display: 'inline-block', width: '50%' }
                : null
            "
          >
            <div class="service-page__info-title">
              {{ capitalize(t("status")) }}:
              <a-tag :color="getTagColor">
                {{ t(service.status) }}
              </a-tag>
            </div>
          </div>

          <div
            v-if="isActionsActive && !isMondoo"
            class="service-page__info"
            :style="
              service.groupname === 'OpenAI'
                ? { display: 'inline-block', width: '50%' }
                : null
            "
          >
            <div class="service-page__info-title">
              {{ t("Actions") }}:
              <div style="display: inline-flex; gap: 8px">
                <a-button
                  v-if="
                    service.nextduedate !== '0000-00-00' &&
                    authStore.can('invoice')
                  "
                  size="small"
                  @click="sendRenew"
                >
                  {{ capitalize(t("renew")) }}
                </a-button>
                <a-button
                  v-if="!authStore.isMember"
                  danger
                  size="small"
                  @click="sendDelete"
                >
                  {{ t("Delete") }}
                </a-button>
              </div>
            </div>
          </div>

          <div v-if="lastInvoice && !isMondoo" class="service-page__info">
            <div
              class="service-page__info-title"
              :style="{ display: 'inline-block', width: '50%', verticalAlign: 'top' }"
            >
              {{ capitalize(t("invoice status")) }}:
              <a-tag :color="getInvoiceStatusColor">
                {{ t(lastInvoice.status) }}
              </a-tag>
              <a-button size="small" type="primary" @click="clickOnInvoice">
                {{ t("open") }}
              </a-button>
            </div>

            <div
              class="service-page__info-title"
              :style="{ display: 'inline-block', width: '50%', verticalAlign: 'top' }"
            >
              {{ capitalize(t("userService.auto renew")) }}:

              <a-switch
                :loading="isUpdateAutoRenewLoading"
                :checked="service.meta?.autoRenew"
                @update:checked="updateInstanceAutoRenew"
              ></a-switch>
              <div class="service-page__info-hint">
                {{ t("userService.auto renew hint") }}
              </div>
            </div>
          </div>

          <!-- SSL -->
          <div v-if="service.groupname === 'SSL'" class="service-page__info">
            <div
              v-if="true || service.SSL.sslstatus === 'Completed'"
              class="service-page__info-title"
            >
              {{ t("ssl_product.configuration status") }}:
              <a-tag :color="getTagColorSSL">
                {{ t("ssl_product.completed") }}
              </a-tag>

              <router-link
                :to="{ name: 'ssl', params: { id: $route.params.id } }"
              >
                <a-button size="small" type="primary">
                  {{ t("open") }}
                </a-button>
              </router-link>
            </div>

            <div v-else class="service-page__info-title">
              {{ t("ssl_product.configuration status") }}:
              <a-tag :color="getTagColorSSL">
                {{ t("ssl_product.awaiting configuration") }}
              </a-tag>
              <router-link
                :to="{
                  name: 'certificate',
                  params: { id: $route.params.id },
                }"
              >
                <a-button size="small" type="primary">
                  {{ t("ssl_product.configure") }}
                </a-button>
              </router-link>
            </div>
          </div>

          <service-info
            v-if="service.groupname !== 'OpenAI' && !isMondoo"
            :service="service"
            :info="info"
          />
          <a-collapse
            v-else-if="service.groupname === 'OpenAI'"
            class="service-page__collapse"
            :bordered="false"
          >
            <template #expandIcon="{ isActive }">
              <caret-right-icon :rotate="isActive ? 90 : 0" />
            </template>

            <a-collapse-panel :header="capitalize(t('info'))">
              <service-info :service="service" :info="info" />
            </a-collapse-panel>
          </a-collapse>

          <div
            v-if="description && !isMondoo"
            class="service-page__info"
            style="margin-top: 10px"
          >
            <div class="service-page__info-title">
              {{ capitalize(t("description")) }}:
            </div>
            <div class="service-page__info-value">
              <div
                v-if="typeof description === 'string'"
                style="margin-top: 15px"
                :style="service.desc_product ? 'padding: 0 15px' : ''"
                v-html="description"
              />
              <table v-else class="product__specs">
                <tr
                  v-for="resource of description.properties"
                  :key="resource.GROUP"
                >
                  <td>
                    {{ capitalize(t(`virtual_product.${resource.GROUP}`)) }}
                  </td>
                  <td>{{ resource.TITLE }}</td>
                </tr>
              </table>
            </div>
          </div>

          <div v-if="isPreparing" class="service-page__preparing">
            <a-spin size="large" />
            <div class="service-page__preparing-title">
              {{ t("ai_packages.preparing_title") }}
            </div>
            <div class="service-page__preparing-text">
              {{ t("ai_packages.preparing_text") }}
            </div>
          </div>

          <!-- A security check: its results, after the service's own details. -->
          <mondoo-badge
            v-if="hasDomainScan && service.domain && domainScanned"
            :domain="service.domain"
          />

          <component
            :is="getModuleButtons"
            v-if="!isMondoo"
            :service="service"
          />
        </template>

        <loading v-else />
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  computed,
  defineAsyncComponent,
  h,
  onUnmounted,
  ref,
  watch,
} from "vue";
import { useCurrency, useNotification, usePeriod } from "@/hooks/utils";
import config from "@/appconfig.js";

import { useAuthStore } from "@/stores/auth.js";
import { useChatsStore } from "@/stores/chats.js";
import { useProductsStore } from "@/stores/products.js";
import { useInstancesStore } from "@/stores/instances.js";

import loading from "@/components/ui/loading.vue";
import serviceInfo from "@/components/ui/serviceInfo.vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { Modal } from "ant-design-vue";
import { useInvoicesStore } from "@/stores/invoices";
import { GetInvoicesRequest } from "nocloud-proto/proto/es/billing/billing_pb";
import { storeToRefs } from "pinia";
import { getInstStatusColor } from "@/functions";
import { scanFor } from "@/components/services/mondoo/shared.js";

const caretRightIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/CaretRightOutlined")
);
const mondooBadge = defineAsyncComponent(() =>
  import("@/components/services/mondoo/badge.vue")
);

const authStore = useAuthStore();
const instancesStore = useInstancesStore();
const productsStore = useProductsStore();
const { products } = storeToRefs(productsStore);
const chatsStore = useChatsStore();
const invoicesStore = useInvoicesStore();

const { getPeriod } = usePeriod();
const { currency } = useCurrency();
const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();
const notification = useNotification();

const info = ref([
  // {
  //  title: 'first payment',
  //  key: 'firstpaymentamount',
  //  type: 'money',
  // },
  {
    title: "billing cycle",
    key: "billingcycle",
    type: "text",
  },
  {
    title: "renewal amount",
    key: "recurringamount",
    type: "money",
  },
  {
    title: "registration date",
    key: "regdate",
    type: "date",
  },
  {
    title: "next payment date",
    key: "nextduedate",
    type: "date",
  },
]);
const service = ref(null);
const lastInvoice = ref(null);
const domainError = ref(false);

const isUpdateAutoRenewLoading = ref(false);
const isUpdateDomainLoading = ref(false);

const getTagColor = computed(() => {
  const status = service.value.status.replace("cloudStateItem.", "");

  return getInstStatusColor(status);
});
const getTagColorSSL = computed(() => {
  switch (service.SSL.value?.sslstatus) {
    case "Completed":
      return "green";
    case "Awaiting Configuration":
      return "red";
    default:
      return "";
  }
});
const getInvoiceStatusColor = computed(() => {
  switch (lastInvoice.value.status) {
    case "PAID":
      return "green";
    case "UNPAID":
      return "red";
    default:
      return "";
  }
});
const invoiceUnpaid = computed(() => lastInvoice.value?.status === "UNPAID");
const getModuleButtons = computed(() => {
  if (!service.value.groupname) return;
  const { status, state } = service.value;
  const serviceType = config
    .getServiceType(service.value.groupname)
    ?.toLowerCase();

  const components = import.meta.glob("@/components/services/*/draw.vue");
  const component = Object.keys(components).find((key) =>
    key.includes(`/${serviceType}/draw.vue`)
  );

  if (!components[component]) return;
  if (serviceType === undefined) return;
  // A Mondoo scan page is its results block, in every state: it says itself
  // when there is nothing to show yet, and a suspended scan keeps its copy.
  const always = serviceType === "mondoo";
  if (!(status === "Active" || state?.state === "RUNNING" || always)) return;
  return defineAsyncComponent(() => components[component]());
});
const isMondoo = computed(() => service.value?.groupname === "Mondoo");
// A Mondoo trial runs until config.trial_ends (unix seconds); billing starts then.
const mondooTrialEnds = computed(() => {
  const ends = +service.value?.config?.trial_ends * 1000;

  return ends > Date.now() ? localDate(ends) : "";
});
function localDate(value) {
  const date = new Date(value);

  return isNaN(date) ? "-" : date.toLocaleDateString(locale.value);
}
// Services that live on a domain show the Mondoo scan of that domain, or offer one.
const domainScanned = computed(
  () => !!scanFor(instancesStore.getInstances, service.value?.domain)
);
const hasDomainScan = computed(() =>
  ["Shared Hosting", "SSL", "Domains"].includes(service.value?.groupname)
);
const isActionsActive = computed(() => {
  const key = service.value.product ?? service.value.config?.product;
  const { meta } = service.value.billingPlan?.products[key] ?? {};

  // Renewing needs invoices and deleting no subaccount may, so a member without invoices has none.
  if (!authStore.can("invoice")) return false;
  return !service.value.clientid && meta?.renew !== false;
});
const description = computed(() => {
  const serviceData = service.value.config?.service_data;
  // Jodit leaves markup such as "<p><br></p>" behind when cleared, so check the text.
  const hasServiceData = !!serviceData
    ?.replace(/<[^>]*>|&nbsp;/g, "")
    .trim();
  if (service.value.billingPlan?.type === "empty" && hasServiceData) {
    return serviceData;
  }

  const key = service.value.product ?? service.value.config?.product;
  const { meta } = service.value.billingPlan?.products[key] ?? {};
  let description = service.value.desc_product?.replace(
    "/templates",
    `${config.whmcsSiteUrl}$&`
  );

  try {
    description = JSON.parse(description);
  } catch {}

  return meta?.description ?? description;
});

async function onStart() {
  await authStore.fetchBillingData();
  await instancesStore.fetch();

  const domain = instancesStore.getInstances.find(
    ({ uuid }) => uuid === route.params.id
  );
  let groupname = "Domains";
  let date = "year";

  if (!domain) {
    if (products.value.length === 0) {
      await productsStore.fetch(authStore.billingUser.client_id);
    }

    const product = products.value.find(
      ({ id }) => `${id}` === `${route.params.id}`
    );

    if (product) {
      service.value = product;

      info.value.pop();
    }
  } else {
    switch (domain.billingPlan.type) {
      case "cpanel": {
        const { period } = domain.billingPlan.products[domain.product];

        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
        domain.resources.period = getPeriod(period);
        groupname = "Shared Hosting";
        break;
      }
      case "openai": {
        const products = Object.values(
          domain.billingPlan.resources || {}
        ).reduce(
          (result, resource) => ({
            ...result,
            [resource.key]: resource.price,
          }),
          {}
        );

        domain.resources = {
          ...products,
          period: t("PayG"),
          recurringamount: 0,
          inputKilotoken: products.input_kilotoken,
          outputKilotoken: products.output_kilotoken,
        };

        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
        groupname = "OpenAI";

        chatsStore.startStream();
        break;
      }

      case "bots": {
        groupname = "AIBot";
        break;
      }

      case "bitrix24":
      case "virtual":
      case "empty": {
        const { period } = domain.billingPlan.products[domain.product];

        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
        domain.resources.period = getPeriod(period);
        groupname = "Custom";

        if (domain.billingPlan.type === "bitrix24") {
          groupname = "b24-apps";
        }
        break;
      }

      case "mondoo": {
        const { period } = domain.billingPlan.products[domain.product] ?? {};

        domain.data ??= {};
        domain.resources ??= {};
        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || domain.created * 1000 || "0000-00-00",
        };
        domain.resources.period = getPeriod(period);
        domain.resources.domain = domain.config?.domains?.join(", ");
        groupname = "Mondoo";
        break;
      }

      case "goget": {
        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
        groupname = "SSL";
        date = "month";
        break;
      }

      case "opensrs": {
        domain.data.expiry = {
          expiredate: formatDate(domain.data.next_payment_date ?? 0),
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
        groupname = "Domains";
        break;
      }

      default: {
        const key = Object.keys(domain.config.items)[0];
        const { period } = domain.billingPlan.products[key];

        domain.resources = {
          period: getPeriod(period),
          recurringamount: domain.config.items.reduce(
            (sum, key) => sum + domain.billingPlan.products[key].price,
            0
          ),
        };
        domain.data.expiry = {
          expiredate: domain.data.expires_at.split("T")[0],
          regdate: domain.data.creation * 1000 || "0000-00-00",
        };
      }
    }

    const { period, recurringamount } = domain.resources;
    const { expiredate, regdate } = domain.data.expiry || {};

    service.value = {
      ...domain,
      groupname,
      regdate,
      name: domain.title,
      status: `cloudStateItem.${domain.state?.state || "UNKNOWN"}`,
      domain: domain.resources.domain ?? domain.config.domain,
      autorenew: domain.config.auto_renew ? "enabled" : "disabled",
      billingcycle: typeof period === "string" ? period : t(date, period),
      recurringamount:
        recurringamount ??
        domain.billingPlan.products[domain.product]?.price ??
        "?",
      nextduedate: expiredate,
    };
    info.value[0].type = "";
  }
}

onStart();

async function clickOnInvoice() {
  const paymentLink = await invoicesStore.getPaymentLink(
    lastInvoice.value.uuid
  );

  window.open(paymentLink, "_blank");
}
async function sendRenew() {
  Modal.confirm({
    title: t("Do you want to renew service?"),
    okText: t("Yes"),
    cancelText: t("Cancel"),
    okButtonProps: { disabled: service.value.data.blocked },
    onOk: async () => {
      return invoicesStore
        .createRenewInvoice(service.value)
        .then(() => {
          notification.openNotification("success", { message: "Done!" });
          service.value.data.blocked = true;
        })
        .catch((err) => {
          notification.openNotification("error", {
            message: `Error: ${err?.response?.data?.message ?? "Unknown"}.`,
          });
        })
        .finally(() => Modal.destroyAll());
    },
    onCancel() {},
  });
}
function sendDelete() {
  Modal.confirm({
    title: t("Do you want to delete this service?"),
    okType: "danger",
    okText: t("Yes"),
    cancelText: t("Cancel"),
    content: () =>
      h("div", { style: "color: red" }, t("All data will be deleted!")),
    onOk: async () => {
      return instancesStore
        .deleteInstance(service.value.uuid)
        .then(() => {
          notification.openNotification("success", { message: "Done!" });
          router.push({ path: "/services" });
        })
        .catch((err) => {
          notification.openNotification("error", {
            message: `Error: ${err?.response?.data?.message ?? "Unknown"}.`,
          });
          console.error(err);
        });
    },
    onCancel() {},
  });
}

function formatDate(timestamp) {
  if (timestamp < 1) return "0000-00-00";

  const date = new Date(timestamp * 1000);

  const year = date.getFullYear();
  let month = date.getMonth() + 1;
  let day = date.getDate();

  if (`${month}`.length < 2) month = `0${month}`;
  if (`${day}`.length < 2) day = `0${day}`;

  return `${year}-${month}-${day}`;
}

const updateInstanceAutoRenew = async (value) => {
  isUpdateAutoRenewLoading.value = true;
  try {
    if (!service.value.meta) {
      service.value.meta = {};
    }

    service.value.meta.autoRenew = value;

    const instance = {
      uuid: service.value.uuid,
      meta: service.value.meta,
      billingPlan: service.value.billingPlan,
    };

    await instancesStore.updateInstance(instance);
  } finally {
    isUpdateAutoRenewLoading.value = false;
  }
};

const updateInstanceDomain = async () => {
  validateDomain();
  if (domainError.value) return;

  isUpdateDomainLoading.value = true;
  try {
    const instance = {
      uuid: service.value.uuid,
      billingPlan: service.value.billingPlan,
      resources: {
        ...service.value.resources,
        bitrix_domain: service.value.resources.bitrix_domain,
      },
    };

    await instancesStore.updateInstance(instance);

    notification.openNotification("success", { message: t("Done") });
  } finally {
    isUpdateDomainLoading.value = false;
  }
};

function validateDomain() {
  const domain = service.value.resources.bitrix_domain?.trim();

  if (!domain) {
    domainError.value = true;
    return;
  }

  const cleanDomain = domain.replace(/^https?:\/\//, "");

  const domainOnly = cleanDomain.split("/")[0];

  const domainPattern =
    /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)\.(?:[a-zA-Z0-9-]{1,63}(?<!-)\.)*[a-zA-Z]{2,}$/;

  domainError.value = !domainPattern.test(domainOnly);
  service.value.domain = domainOnly;
}

/** The states an instance passes through before its driver starts it. */
const STARTING = ["PENDING", "INIT", "UNKNOWN", "OPERATION", "BOOT"];

/** An AI package paid for (or free) whose driver has not started it yet. */
const isPreparing = computed(() => {
  const key = service.value?.product ?? service.value?.config?.product;
  const product = service.value?.billingPlan?.products?.[key];
  if (!(+product?.meta?.ai_credit > 0)) return false;

  const state = service.value.status?.replace("cloudStateItem.", "");
  return STARTING.includes(state) && lastInvoice.value?.status !== "UNPAID";
});

/** Rereads the instance, and the page once its state moves on or its invoice is due. */
const refreshPreparing = async () => {
  await instancesStore.fetch(true);
  const instance = instancesStore.getInstances.find(
    ({ uuid }) => uuid === route.params.id
  );

  if (instance && instance.state?.state !== service.value.state?.state) {
    onStart();
  } else if (!lastInvoice.value) {
    fetchLastInvoice();
  }
};

let preparingTimer;
watch(isPreparing, (preparing) => {
  clearInterval(preparingTimer);
  if (preparing) preparingTimer = setInterval(refreshPreparing, 5000);
});
onUnmounted(() => clearInterval(preparingTimer));

watch(service, () => fetchLastInvoice());

async function fetchLastInvoice() {
  if (!authStore.can("invoice")) return;
  const invoices = await invoicesStore.invoicesApi.getInvoices(
    GetInvoicesRequest.fromJson({
      page: 1,
      limit: 3,
      sort: "DESC",
      field: "created",
      filters: { instances: [service.value.uuid] },
    })
  );
  lastInvoice.value = invoices.toJson().pool?.[0];
}
</script>

<script>
export default {
  name: "UserServiceView",
};
</script>

<style scoped>
.service-page {
  padding-top: 20px;
}

.service-page__section {
  margin: 24px 0 12px;
  padding-top: 16px;
  border-top: 1px solid var(--border_color, #ececec);
  font-size: 1.1rem;
  font-weight: 700;
}
/* The subscription heads the page: no rule above it. */
.service-page__section:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}
.subscription {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border_color, #ececec);
}
.subscription__tag {
  margin: 0;
}
.subscription__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
}
.subscription__trial {
  color: var(--success);
  font-weight: 600;
}
.subscription__actions {
  display: flex;
  gap: 8px;
}
.service-page__preparing {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 24px;
  padding: 32px 16px;
  border-top: 1px solid var(--border_color);
  text-align: center;
}

.service-page__preparing-title {
  margin-top: 8px;
  font-size: 1.2rem;
  font-weight: 600;
}

.service-page__preparing-text {
  max-width: 420px;
  color: var(--gray);
}

.service-page-card {
  background: var(--bright_font);
  border-radius: 10px;
  padding: 10px 15px 15px;
}

.service-page__header {
  margin-bottom: 10px;
  display: flex;
  justify-content: space-between;
}

.service-page__title {
  font-size: 1.6rem;
}

.service-page__domain {
  font-size: 1rem;
}

.service-page__info:not(:last-of-type) {
  margin-bottom: 5px;
}

.service-page__info-title {
  font-weight: bold;
}

.service-page__info-hint {
  font-weight: 400;
  font-size: 0.85rem;
  color: var(--gray);
}

.service-page__info-value {
  font-size: 1.1rem;
}

.service-page__info-value div > .img_prod {
  display: block;
  max-width: 200px;
  margin: 0 auto 10px;
}

.service-page__collapse,
.service-page__collapse :deep(.ant-collapse-content) {
  color: inherit;
}

.service-page__collapse :deep(.ant-collapse-header) {
  font-weight: 700;
  color: inherit;
}

.product__specs {
  --color: rgb(126, 126, 126);
  color: var(--color);
  margin: 0 auto;
  --border-color: #dbdbdb;
  --border-line-weight: 1px;
  --border-line-type: solid;
  width: 80%;
  font-size: 1.2rem;
}

.product__specs td {
  padding: 10px 20px;
  position: relative;
}

.product__specs td:nth-child(1) {
  font-weight: 500;
}

.product__specs td:nth-child(2) {
  text-align: right;
  color: rgba(0, 0, 0, 0.7);
}

.product__specs tr {
  border-bottom: var(--border-line-weight) var(--border-line-type)
    var(--border-color);
}

.product__specs td:last-child::before {
  content: "";
  width: 2px;
  height: 50%;
  background: #f5f5f5;
  display: block;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
}

@media screen and (max-width: 768px) {
  .service-page {
    padding-left: 10px;
    padding-right: 10px;
  }
}

@media screen and (max-width: 576px) {
  .product__specs {
    width: 100%;
  }

  .product__specs td {
    padding: 3px 7px;
  }

  .product__specs td:last-child::before {
    transform: translate(-10px, -50%);
  }
}
</style>

<template>
  <a-config-provider :theme="{ token }">
    <router-view
      v-if="!isInitLoading"
      v-slot="{ Component }"
      :style="{
        position: 'absolute',
        width: '100%',
        height: '100%',
        minHeight: authStore.isLogged ? 'auto' : '100vh',
      }"
    >
      <transition name="slide">
        <component :is="Component" />
      </transition>
    </router-view>
    <update-notification />
    <consent-banner />

    <a-float-button
      v-if="isThemeButtonVisible"
      type="primary"
      class="theme-button"
      @click="isDarkTheme = !isDarkTheme"
    >
      <template #icon>
        <bulb-icon v-if="isDarkTheme" style="color: var(--bright_bg)" />
        <bulb-icon v-else />
      </template>
    </a-float-button>

    <add-funds
      v-if="modal.visible"
      :sum="modal.amount"
      :modal-visible="modal.visible"
      :hide-modal="() => (modal.visible = false)"
    />
  </a-config-provider>
</template>

<script setup>
import {
  computed,
  defineAsyncComponent,
  onMounted,
  provide,
  ref,
  watch,
} from "vue";
import { Modal, theme } from "ant-design-vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";

import api, { addApiInterceptors } from "@/api.js";
import config from "@/appconfig.js";

import { useAppStore } from "@/stores/app.js";
import { useAuthStore } from "@/stores/auth.js";

import addFunds from "@/components/ui/addFunds.vue";
import updateNotification from "@/components/ui/updateNotification.vue";
import consentBanner from "@/components/ui/consentBanner.vue";
import { useCurrenciesStore } from "./stores/currencies";
import { useSpStore } from "./stores/sp";

const bulbIcon = defineAsyncComponent(
  () => import("@ant-design/icons-vue/BulbFilled"),
);

const router = useRouter();
const route = useRoute();
const i18n = useI18n();

const appStore = useAppStore();
const spStore = useSpStore();
const authStore = useAuthStore();
const currenciesStore = useCurrenciesStore();

watch(
  () => authStore.billingUser,
  (value) => {
    const isServicesExist = value.roles && !value.roles.services;

    if (isServicesExist && ["root", "services"].includes(route.name)) {
      router.replace("settings");
    }
  },
);

const isInitLoading = ref(true);

const modal = ref({
  amount: 0,
  visible: false,
});
provide("checkBalance", checkBalance);

function checkBalance(price = 0) {
  const { balance = 0 } = authStore.userdata;

  if (!authStore.isLogged) return true;
  if (balance < parseFloat(price)) {
    Modal.confirm({
      title: i18n.t("You do not have enough funds on your balance"),
      content: i18n.t(
        "Click OK to replenish the account with the missing amount",
      ),
      onOk: () => {
        modal.value.amount = +(parseFloat(price) - balance).toFixed(2);
        modal.value.visible = true;
      },
    });
    return false;
  }
  return true;
}

function isRouteExist(name) {
  if (name === "root") name = "services";
  if (!authStore.billingUser.roles) return true;
  // Ordering pages: one per service type, and the cloud ones.
  if (name?.startsWith("service-") || ["newPaaS", "newVDC"].includes(name)) {
    return authStore.billingUser.roles.order;
  }

  switch (name) {
    case "billing":
    case "invoiceFS":
    case "transaction":
      return authStore.billingUser.roles?.invoice;

    case "ticket":
      return authStore.billingUser.roles?.support;

    case "settings":
      return true;

    default:
      if (!(name in authStore.billingUser.roles)) {
        return true;
      }
      return authStore.billingUser.roles[name];
  }
}

function routeByType({ uuid, type }) {
  switch (type) {
    case "ovh":
    case "ione":
    case "keyweb":
      return { name: "openCloud", params: { uuid } };

    default:
      return { name: "service", params: { id: uuid } };
  }
}

function redirectByType(data) {
  router.replace(routeByType(data));
}

/** `?open=top_up`, the chat's "Top up": a guest signs in first and gets the same window after. */
function handleOpenQuery(param) {
  if (param === "top_up" && !authStore.isLogged) {
    if (!["login", "register"].includes(route.name)) {
      router.replace({ name: "login", query: { open: param } });
    }
    return;
  }

  if (param === "top_up") {
    setTimeout(() => {
      if (authStore.isLogged) {
        appStore.openAddFundsModal();
      }
    }, 1500);
  }

  router.replace({ query: { ...route.query, open: undefined } });
}

window.addEventListener("message", async ({ data, origin }) => {
  if (!origin.includes("https://api.")) return;
  const switchedAccount = authStore.isLogged && authStore.token !== data.token;

  api.applyToken(data.token);
  authStore.setToken(data.token);
  authStore.load();

  // Another account was open in this tab: reload so none of its state survives.
  if (switchedAccount) {
    let target = { name: "root" };

    if (data.chatId) target = { name: "ticket", params: { id: data.chatId } };
    else if (data.uuid) target = routeByType(data);

    window.location.replace(router.resolve(target).href);
    return;
  }

  addApiInterceptors();

  await Promise.all([
    authStore.fetchUserData(true),
    authStore.fetchBillingData(true),
  ]);

  if (data.chatId)
    router.replace({ name: "ticket", params: { id: data.chatId } });
  else if (data.uuid) redirectByType(data);
  else if (route.name.includes("login")) {
    router.replace({ name: "root" });
  }
});

// Opened by the admin panel's "log in as the client": ask for the token as soon as the listener above
// is there, not after the page has mounted, so it arrives while the rest loads.
if (window.opener) {
  window.opener.postMessage("ready", "*");
  window.opener = null;
}

router.beforeEach((to, _, next) => {
  const mustBeLoggined = to.matched.some((el) => !!el.meta?.mustBeLoggined);

  if (localStorage.getItem("oauth")) {
    appStore.isButtonsVisible = false;
  } else {
    appStore.isButtonsVisible = true;
  }

  if (mustBeLoggined && !authStore.isLogged) {
    next({ name: "login", query: to.query });
  } else if (!isRouteExist(to.name)) {
    if (!authStore.billingUser.roles?.services) {
      next({ name: "settings" });
    } else {
      next({ name: "root" });
    }
  } else if (
    to.name === "login" &&
    authStore.isLogged &&
    !to.query.next?.includes("authorize")
  ) {
    next({ name: "root" });
  } else next();
});

onMounted(async () => {
  authStore.load();

  const lang = route.query.lang ?? localStorage.getItem("lang");

  if (lang) i18n.locale.value = lang;
  await router.isReady();

  const mustUnloggined =
    route.meta.mustBeUnloggined &&
    authStore.isLogged &&
    !route.query.next?.includes("authorize");
  const isIncluded = ["cabinet", "settings"].includes(route.name);
  const { firstname, id } = await authStore.fetchBillingData();

  if (firstname && localStorage.getItem("oauth")) {
    localStorage.removeItem("oauth");
    appStore.isButtonsVisible = true;
  } else if (!id && config.whmcsSiteUrl) {
    appStore.isButtonsVisible = false;
  }

  watch(
    () => ["login", "register"].includes(route.name) ? undefined : route.query.open,
    (param) => {
      if (param) handleOpenQuery(param);
    },
    { immediate: true },
  );

  if (
    route.meta?.mustBeLoggined &&
    !authStore.isLogged &&
    !isInitLoading.value
  ) {
    router.replace("login", { query: route.query });
  } else if (localStorage.getItem("oauth") && !isIncluded) {
    router.replace("cabinet");
  } else if (mustUnloggined) {
    router.replace("/");
  }
});

watch(
  () => appStore.notification,
  (value) => {
    if (!value) return;
    setTimeout(() => {
      const app = document.getElementById("app");
      const elements = document.querySelectorAll(
        ".ant-notification-notice-close",
      );
      const close = Array.from(elements);
      const open = () => {
        if (close.length > 1) close.pop();
        else app.classList.remove("block-page");
      };

      close.forEach((el) => {
        el.addEventListener("click", open);
      });
      app.classList.add("block-page");
    }, 100);
  },
);

watch(
  () => authStore.isLogged,
  () => {
    currenciesStore.fetchCurrencies();
  },
);

const isThemeButtonVisible = import.meta.env.DEV;
const isDarkTheme = ref(
  matchMedia("(prefers-color-scheme: dark)") && isThemeButtonVisible,
);

const cssVars = computed(() => {
  const colors = isDarkTheme.value
    ? {
        main: "#3d73da",
        success: "#328d53",
        warn: "#f9f038",
        err: "#e81313",
        gray: "#919191",
        gloomy_font: "rgba(255, 255, 255, 0.85)",
        bright_font: "#272727",
        bright_bg: "#424242",
        border_color: "rgba(255, 255, 255, 0.85)",
      }
    : config.colors;

  if (!colors.gloomy_font) {
    colors.gloomy_font = "#fff";
  }
  if (!colors.border_color) {
    colors.border_color = "rgba(0, 0, 0, 0.15)";
  }

  return Object.entries(colors).map(([key, value]) => [`--${key}`, value]);
});

const token = computed(() => {
  if (isDarkTheme.value) {
    return {
      ...theme.darkAlgorithm(theme.defaultSeed),
      colorBgContainer: "#424242",
      colorPrimary: config.colors.main,
      colorPrimaryBorder: config.colors.main,
      colorBorder: "#272727",
    };
  }
  const colors = config.colors;

  return {
    colorPrimary: colors.main,
    colorSuccess: colors.success,
    colorWarning: colors.warn,
    colorError: colors.err,
  };
});

document.title = appStore.domainInfo.name ?? (config.appTitle || "Cloud");
if (localStorage.getItem("theme")) {
  isDarkTheme.value = localStorage.getItem("theme") === "dark";
}

async function firstLoad() {
  try {
    authStore.load();

    isInitLoading.value = true;

    // without the rates the account is still needed, and the other way round
    await Promise.allSettled([
      currenciesStore.fetchCurrencies(),
      authStore.isLogged && authStore.fetchUserData(),
    ]);

    await spStore.fetchShowcases(!authStore.isLogged);
  } finally {
    isInitLoading.value = false;
  }
}
watch(
  () => authStore.isLogged,
  () => spStore.fetchShowcases(!authStore.isLogged),
);

firstLoad();

setTheme();
watch(isDarkTheme, setTheme);
provide("theme", isDarkTheme);

function setTheme() {
  if (isDarkTheme.value) {
    document.body.classList.add("dark");
    localStorage.setItem("theme", "dark");
  } else {
    document.body.classList.remove("dark");
    localStorage.setItem("theme", "light");
  }

  document.body.setAttribute(
    "style",
    cssVars.value.map(([k, v]) => `${k}:${v}`).join(";"),
  );
}
</script>

<script>
export default { name: "App" };
</script>

<style>
html {
  box-sizing: border-box;
}

*,
*::before,
*::after {
  box-sizing: inherit;
}

html,
body {
  padding: 0;
  margin: 0;
  height: 100%;
}

#app {
  height: 100%;
}

.block-page::before {
  content: "";
  position: absolute;
  z-index: 1001;
  height: 100%;
  width: 100%;
  background: rgba(0, 0, 0, 0.3);
}

.ant-divider.ant-divider-horizontal:not(.ant-divider-with-text) {
  background-color: var(--gloomy_font);
}

.ant-divider-horizontal.ant-divider-with-text::before,
.ant-divider-horizontal.ant-divider-with-text::after {
  background-color: var(--gloomy_font);
}

.slide-enter-active,
.slide-leave-active {
  /* transition: transform .5s; */
  transition: opacity 0.5s ease;
}
.slide-enter-from,
.slide-leave-to {
  /* transform: translateX(100%); */
  opacity: 0;
}
/* .slide-leave-to {
  transform: translateX(-100%);
} */

body.dark {
  color: rgba(255, 255, 255, 0.85);
}

body.dark .ant-select .ant-select-selection-placeholder {
  color: rgba(255, 255, 255, 0.55);
}

.theme-button {
  width: 60px;
  height: 60px;
}

.theme-button .ant-float-btn-body {
  background: var(--border_color);
}

.theme-button .ant-float-btn-body .ant-float-btn-content .ant-float-btn-icon {
  width: auto;
  font-size: 30px;
}
</style>

import { computed, ref, watch } from "vue";
import { defineStore, storeToRefs } from "pinia";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import cookies from "js-cookie";

import api, { addApiInterceptors } from "@/api.js";
import config from "@/appconfig.js";
import { useProductsStore } from "./products.js";
import { useCurrenciesStore } from "./currencies.js";
import { debounce } from "@/functions.js";

const COOKIES_NAME = "noCloudinApp-token";

let loggingOut = false;

export const useAuthStore = defineStore("auth", () => {
  const router = useRouter();
  const i18n = useI18n();
  const products = useProductsStore();
  const currenciesStore = useCurrenciesStore();

  const { userCurrency } = storeToRefs(currenciesStore);

  const token = ref("");
  const userdata = ref({ data: {} });
  const billingUser = ref({});
  const billingUserPromise = ref();
  /** The latest billing request: an older one, made with a token since replaced, keeps quiet. */
  let billingRequest = 0;

  const loginButtons = ref([]);
  const baseURL = `${config.whmcsSiteUrl}/modules/addons/nocloud/api/index.php`;
  const isLogged = computed(() => token.value.length > 0);
  const userBalance = computed(() =>
    !isLogged.value
      ? 0
      : +userdata.value.balance?.toFixed(userCurrency.value.precision || 0),
  );

  // A subaccount sees what its organization allows: the footer and the router hide the rest by
  // roles, and NoCloud refuses it anyway.
  function applyMemberRoles() {
    if (!userdata.value.accountOwner) return;
    const access = userdata.value.data?.member_access ?? [];
    // The services tab comes with ordering only. Access saved before the form ticked what an
    // access needs may still lack the rest, so pages check each role they call.
    const order = access.includes("order");

    billingUser.value = {
      ...billingUser.value,
      roles: {
        services: order,
        invoice: access.includes("invoices"),
        support: access.includes("support"),
        order,
      },
    };
  }

  const isMember = computed(() => !!userdata.value.accountOwner);
  // Whether the user has a member role (services, invoice, support, order); anyone but a subaccount
  // has them all. Deleting services no member may: check isMember for that.
  function can(role) {
    if (!isMember.value) return true;
    return !!billingUser.value.roles?.[role];
  }

  function setToken(value) {
    const expires = new Date(Date.now() + 7776e6);

    token.value = value;
    cookies.set(COOKIES_NAME, value, { expires });
  }

  const changeLangaugeCodeDebounced = debounce((newLocale) => {
    if (newLocale === userdata.value.languageCode) return;
    api.post("/accounts/change_language", { languageCode: newLocale });
  }, 1000);

  watch(i18n.locale, (newLocale) => {
    if (isLogged.value) {
      changeLangaugeCodeDebounced(newLocale);
    }
  });

  return {
    token,
    userdata,
    billingUser,
    userBalance,

    baseURL,
    isLogged,
    isMember,
    can,
    loginButtons,
    setToken,

    async login({ login, password, type, uuid }) {
      try {
        const response = await api.axios.post(
          "/token",
          {
            auth: { type, data: [login, password] },
            exp: Math.round((Date.now() + 7776e6) / 1000),
            uuid,
          },
          { withCredentials: true },
        );

        api.applyToken(response.data.token);

        addApiInterceptors();

        setToken(response.data.token);

        return response;
      } catch (error) {
        console.error(error);
        throw error;
      }
    },

    async logout({ query } = {}) {
      if (!isLogged.value || loggingOut) return;
      loggingOut = true;

      try {
        await api.axios.post("/logout", {}, { withCredentials: true });
      } catch (error) {
        // An expired token is the usual reason to be here: clean up anyway.
        console.error(error);
      }

      const keep = {
        globalConfig: localStorage.getItem("globalConfig"),
        lang: localStorage.getItem("lang") ?? i18n.locale.value,
        theme: localStorage.getItem("theme"),
        consent_decision: localStorage.getItem("consent_decision"),
      };

      localStorage.clear();
      sessionStorage.clear();
      Object.entries(keep).forEach(([key, value]) => {
        if (value !== null) localStorage.setItem(key, value);
      });

      products.resetProducts();

      token.value = "";
      billingUser.value = { data: {} };
      userdata.value = {};
      cookies.remove(COOKIES_NAME);
      delete api.axios.defaults.headers.common.Authorization;

      // A full page load drops every store, stream and socket of the previous account.
      window.location.replace(router.resolve({ name: "login", query }).href);
    },

    load() {
      const getToken = cookies.get(COOKIES_NAME);
      if (getToken) {
        api.axios.defaults.headers.common.Authorization = "Bearer " + getToken;
        token.value = getToken;
      }
    },

    async fetchUserData(update) {
      if (userdata.value.uuid && !update) {
        return userdata.value;
      }

      try {
        const response = await api.accounts.get("me");

        if (!response.data) response.data = {};

        userdata.value = response;
        applyMemberRoles();
        return response;
      } catch (error) {
        console.error(error);
        throw error;
      }
    },

    async fetchBillingData(update) {
      if (billingUser.value.firstname && !update) {
        return billingUser.value;
      }
      if (!config.whmcsSiteUrl) return billingUser.value;
      // An update asks again: the request in flight may carry the token it replaces.
      if (billingUserPromise.value && !update) return billingUserPromise.value;

      const current = ++billingRequest;
      const request = api.get(baseURL, {
        params: { run: "client_detail" },
      });
      billingUserPromise.value = request;
      try {
        const response = (await request) ?? {};
        if (current !== billingRequest) return billingUser.value;

        if (!response.id) response.id = "none";
        billingUser.value = response;
        applyMemberRoles();

        return response;
      } catch (error) {
        if (current !== billingRequest) return billingUser.value;
        console.error(error);
        throw error;
      } finally {
        if (billingUserPromise.value === request) billingUserPromise.value = null;
      }
    },

    async addSSH(data) {
      try {
        const response = await api.accounts.update(data.id, data.body);

        if (response.result === false) {
          throw new Error(response.message ?? "[Error]: Unknown");
        }
        return response;
      } catch (error) {
        console.error(error);
        throw error;
      }
    },

    async fetchAuth() {
      try {
        const response = await api.get("/oauth");

        loginButtons.value = response || [];
        return response;
      } catch (error) {
        console.error(error);
        throw error;
      }
    },

    async linkAccount(type) {
      try {
        const { url } = await api.get(`/oauth/${type}/link`, {
          params: {
            state: Math.random().toString(16).slice(2),
            redirect: `https://${location.host}/login`,
          },
        });

        location.assign(url);
      } catch (error) {
        console.error(error);
        throw error;
      }
    },
  };
});

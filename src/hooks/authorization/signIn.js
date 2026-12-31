import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { useAppStore } from "@/stores/app.js";
import { useAuthStore } from "@/stores/auth.js";

/** Signs the user in and takes them on: back to the order they started as a guest, or to the root. */
function useSignIn() {
  const i18n = useI18n();
  const route = useRoute();
  const router = useRouter();
  const appStore = useAppStore();
  const authStore = useAuthStore();

  /** Whether the user went back to something they had started before signing in. */
  const isReturning = ref(false);

  async function authorize(email, password) {
    const trimmed = email.trim();
    const login = `${trimmed[0].toLowerCase()}${trimmed.slice(1)}`;

    try {
      await authStore.login({ login, password, type: "whmcs" });
    } catch {
      await authStore.login({ login, password, type: "standard" });
    }
  }

  function getDestination() {
    const data = localStorage.getItem("data");

    if (data) {
      try {
        const { path, query } = JSON.parse(data);
        return { path, query };
      } catch {
        localStorage.removeItem("data");
      }
    }

    const { redirect, redirectQuery, info } = appStore.onLogin;
    if (!redirect) return null;

    return {
      name: redirect,
      query: { ...redirectQuery, service: redirectQuery?.service || info?.title },
    };
  }

  function applyUserLanguage() {
    const { languageCode } = authStore.userdata;
    if (!languageCode || i18n.locale.value === languageCode) return;

    i18n.locale.value = languageCode;
    localStorage.setItem("lang", languageCode);
  }

  async function signIn({ email, password }) {
    await authorize(email, password);

    if (route.query.next) {
      window.location.href = decodeURIComponent(route.query.next);
      return;
    }

    const billing = authStore.fetchBillingData(true).catch(() => {});

    // The next page shows prices in the account's currency, so the account comes first.
    try {
      await authStore.fetchUserData(true);
      applyUserLanguage();
    } catch (error) {
      console.error(error);
    }

    const destination = getDestination();
    isReturning.value = !!destination;
    const { open } = route.query;
    await router.replace(destination ?? { name: "root", query: open ? { open } : {} });
    await billing;
  }

  return { signIn, isReturning };
}

export default useSignIn;

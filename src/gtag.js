import VueGtag, { pageview } from "vue-gtag";

let app = null;
let router = null;
let initialized = false;

export function registerGtagTargets(vueApp, vueRouter) {
  app = vueApp;
  router = vueRouter;
}

export function initGtag() {
  if (initialized || !app) return;
  initialized = true;
  app.use(VueGtag, { config: { id: VUE_APP_GA_ID } }, router);
}

/** A sign-up is counted by a view of /new-user, a page the client no longer stops at. */
export function trackSignUp() {
  if (!initialized) return;
  pageview({
    page_title: "new-user",
    page_path: "/new-user",
    page_location: `${window.location.origin}/new-user`,
  });
}

export function isGtagInitialized() {
  return initialized;
}

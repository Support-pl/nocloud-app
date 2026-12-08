import { ref } from "vue";

import api from "@/api.js";
import { useAddonsStore } from "@/stores/addons";
import { useAuthStore } from "@/stores/auth.js";
import { useCloudStore } from "@/stores/cloud.js";

// Live OVH stock for the picked datacenter: the catalog datacenter list on
// product.meta says "we sell it there", this says "OVH can deliver it now".
// ponytail: module-level state, both the plan and the os panel read the same slice
const plans = ref({});
const cache = new Map();
// OVH stock moves during a session: an answer older than this is asked again,
// so a tab left open does not keep selling a tariff that has run out since
const CACHE_TTL = 2 * 60 * 1000;
let lastRequest = 0;

async function requestAvailability(sp, datacenter, planCodes) {
  try {
    const { meta } = await api.servicesProviders.action({
      uuid: sp,
      action: "get_vps_availability",
      params: { datacenter, planCodes },
    });

    return meta?.plans ?? {};
  } catch (error) {
    // no answer means no greying: an unknown planCode, an expired token or a
    // sulking OVH must never block an order that would actually go through
    console.error(error);
    return {};
  }
}

function useVpsAvailability() {
  async function fetchAvailability(sp, datacenter, planCodes) {
    if (!sp || !datacenter || planCodes.length < 1) return;
    // the invoke is for authorized users only
    if (!useAuthStore().isLogged) return;

    const key = `${sp}|${datacenter}|${planCodes.join(",")}`;
    const cached = cache.get(key);
    const request = ++lastRequest;

    if (cached && Date.now() - cached.at < CACHE_TTL) {
      plans.value = cached.plans;
      return;
    }

    // the previous datacenter's stock must not stand in for this one while
    // the answer is on its way
    plans.value = {};

    const result = await requestAvailability(sp, datacenter, planCodes);

    cache.set(key, { plans: result, at: Date.now() });
    // a datacenter picked after this request started owns the slice now
    if (request === lastRequest) plans.value = result;
  }

  // the last word before an order is placed: asks OVH again, bypassing the
  // cache, and greys the tariff out on the page if it has run out meanwhile
  async function checkOrderable(sp, datacenter, planCode, osName) {
    if (!sp || !datacenter || !planCode) return true;

    const fresh = await requestAvailability(sp, datacenter, [planCode]);

    if (!fresh[planCode]) return true;

    plans.value = { ...plans.value, [planCode]: fresh[planCode] };
    cache.clear();

    return isCodeOrderable(planCode) && isOsAvailable(planCode, osName);
  }

  function isPlanAvailable(planCode) {
    return plans.value[planCode]?.available !== false;
  }

  function isOsAvailable(planCode, osName = "") {
    const plan = plans.value[planCode];

    if (!plan) return true;

    const status = /windows/i.test(osName)
      ? plan.windowsStatus
      : plan.linuxStatus;

    return status === undefined || status === "available";
  }

  // a tariff whose whole OS list is out of stock is not orderable either: the
  // plan-level status only covers the range, not the images bound to it
  function hasOrderableOs(planCode, osNames) {
    if (!plans.value[planCode] || osNames.length < 1) return true;

    return osNames.some((name) => isOsAvailable(planCode, name));
  }

  // the OS addon uuids live on the plan product, keyed "<duration> <planCode>";
  // product.meta.addons holds billing plan resource keys, not uuids
  function planOsNames(planCode) {
    const uuids = new Set(
      Object.entries(useCloudStore().plan?.products ?? {})
        .filter(([key]) => key.split(" ")[1] === planCode)
        .flatMap(([, product]) => product.addons ?? []),
    );

    return useAddonsStore()
      .addons.filter(
        (addon) => uuids.has(addon.uuid) && addon.meta?.type === "os",
      )
      .map(({ title }) => title);
  }

  // orderable = OVH can deliver the range here AND at least one of its images
  // is in stock (a tariff with neither linux nor windows cannot be ordered)
  function isCodeOrderable(planCode) {
    return (
      isPlanAvailable(planCode) &&
      hasOrderableOs(planCode, planOsNames(planCode))
    );
  }

  return {
    availability: plans,
    fetchAvailability,
    isPlanAvailable,
    isOsAvailable,
    hasOrderableOs,
    isCodeOrderable,
    checkOrderable,
  };
}

export default useVpsAvailability;

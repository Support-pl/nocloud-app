import { computed, reactive, ref, watch } from "vue";
import { defineStore } from "pinia";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";

import { useAuthStore } from "./auth.js";
import { useSpStore } from "./sp.js";
import { usePlansStore } from "./plans.js";
import { useNamespasesStore } from "./namespaces.js";
import { useInstancesStore } from "./instances.js";
import useCreateInstance from "@/hooks/instances/create.js";
import { aliasEntity, aliasType, checkPayg, driverType } from "@/functions.js";
import { usePromocodesStore } from "./promocodes.js";
import { useAddonsStore } from "./addons.js";
import useCurrency from "@/hooks/utils/currency.js";
import { useAppStore } from "./app.js";

export const useCloudStore = defineStore("cloud", () => {
  const router = useRouter();
  const i18n = useI18n();
  const { createInstance } = useCreateInstance();
  const { currency } = useCurrency();

  const authStore = useAuthStore();
  const spStore = useSpStore();
  const plansStore = usePlansStore();
  const namespacesStore = useNamespasesStore();
  const instancesStore = useInstancesStore();
  const promocodesStore = usePromocodesStore();
  const addonsStore = useAddonsStore();
  const appStore = useAppStore();

  const authData = reactive({
    vmName: "",
    username: "",
    hostname: "",
    password: "",
    password_valid: true,
    sshKey: undefined,
    score: null,
    is_username_valid: true,
  });

  const validationPanels = reactive({});
  // bumped when the user presses "next" while a panel is still invalid: the
  // panels listen for it and run their form's validate() to show field errors
  const revealErrors = ref(0);

  const deployMessage = i18n.t("VM created successfully");

  const locationId = ref("Location");
  const showcaseId = ref("");
  const planId = ref();
  const promocode = ref();
  const planWithApplyedPromocode = ref();
  const serviceId = ref();
  const namespaceId = ref();

  const showcases = computed(() => {
    const result = [{ title: "all", uuid: "" }];

    spStore.showcases.forEach((showcase) => {
      if (showcase.locations.length < 1) return;

      result.push(showcase);
    });

    return result;
  });

  const locations = computed(() => {
    const locations = [];

    showcases.value.forEach((showcase) => {
      showcase.locations?.forEach((location) => {
        const sp = spStore.servicesProviders.find(
          ({ uuid, locations }) =>
            locations.find(
              ({ id, type }) =>
                location.id.includes(id) && location.type === type,
            ) && showcase.items.find((item) => item.servicesProvider === uuid),
        );

        if (showcaseId.value === "" || showcaseId.value === showcase.uuid) {
          locations.push({
            ...location,
            // locations come from showcases, bypassing the sp store: alias the
            // type here or it will not match the already aliased plan type
            type: aliasType(location.type),
            sp: sp?.uuid,
            showcase: showcase.uuid,
          });
        }
      });
    });

    return locations;
  });

  const provider = computed(() => {
    const { sp } =
      locations.value.find(({ id }) => id === locationId.value) ?? {};

    return spStore.servicesProviders.find(({ uuid }) => uuid === sp) ?? null;
  });

  const plan = computed(
    () => plansStore.plans.find(({ uuid }) => uuid === planId.value) ?? {},
  );

  watch(plan, () => {
    setTimeout(() => {
      authData.password_valid = true;
      authData.is_username_valid = true;
      Object.keys(validationPanels).forEach((key) => {
        validationPanels[key] = false;
      });
    }, 100);
  });

  const service = computed(
    () =>
      instancesStore.services.find(({ uuid }) => uuid === serviceId.value) ??
      {},
  );

  async function createOrder(options, product) {
    localStorage.removeItem("data");

    appStore.onLogin.redirect = "";
    appStore.onLogin.info = {};

    const [newInstance, newGroup] = setInstance(options, product);
    let instancesGroups;

    if (newGroup.type === "ovh") {
      newInstance.config = {
        ...newInstance.config,
        ...options.config,
        type: plan.value.type.split(" ")[1],
      };

      if (newInstance.config.type === "cloud") {
        const { resources } = plan.value.products[newInstance.product];

        newInstance.resources = { ...resources, ips_private: 0, ips_public: 1 };
      }
    } else if (newGroup.type === "keyweb") {
      // ponytail: authData (username/password/template_id) is the reliable
      // source; options.config gets wiped by the provider/location reset watch.
      newInstance.config = {
        ...options.config,
        ...newInstance.config,
      };
      newInstance.resources = {};
    }

    if (service.value?.instancesGroups?.length < 1) {
      service.value.instancesGroups = [newGroup];
    }

    if (serviceId.value) {
      const response = await updateService(newGroup, newInstance, options);

      instancesGroups = response.instancesGroups;
    } else {
      const response = await createService(newInstance);

      instancesGroups = response.instancesGroups;
    }

    if (!checkPayg(newInstance)) {
      const { instances } =
        instancesGroups.find(({ sp }) => sp === provider.value.uuid) ?? {};
      let instance;

      for (let i = instances.length - 1; i >= 0; i--) {
        const {
          title,
          billingPlan: { uuid },
        } = instances[i];
        const isIdsEqual = uuid === newInstance.billing_plan.uuid;

        if (title === newInstance.title && isIdsEqual) {
          instance = instances[i];
        }
      }
      const { access } = namespacesStore.namespaces.find(
        ({ uuid }) => uuid === namespaceId.value,
      );
      const account = access.namespace ?? namespaceId.value;

      router.push({ path: "/billing" });
    } else {
      router.push({ path: "/services" });
    }
  }

  function setInstance(options, product) {
    const locationItem = locations.value.find(
      ({ id }) => id === locationId.value,
    );

    const templateId = Number(options.os.id);
    const instance = {
      title: authData.vmName,
      config: {
        location: locationItem.title,
        ...(Number.isFinite(templateId) ? { template_id: templateId } : {}),
        username: authData.username,
        password: authData.password,
        auto_start: plan.value.meta.auto_start,
        hostname: options.config.hostname,
      },
      resources: {
        cpu: options.cpu.size,
        ram: options.ram.size * 1024,
        drive_type: options.disk.type,
        drive_size: options.disk.size,
        ips_private: options.network.private.count,
        ips_public: options.network.public.count,
      },
      billing_plan: plan.value,
      addons: options.addons,
    };

    if (plan.value.kind === "STATIC" || plan.value.type !== "ione") {
      instance.product = product.value.key;
    }
    if (authData.sshKey && plan.value.type === "ovh cloud") {
      instance.config.ssh = authData.sshKey;
    } else if (authData.sshKey) {
      instance.config.ssh_public_key = authData.sshKey;
    }

    const group = {
      title: authStore.userdata.title + Date.now(),
      resources: { ips_private: 0, ips_public: 0 },
      type: driverType(provider.value),
      instances: [],
      sp: provider.value.uuid,
    };

    return [instance, group];
  }

  function createService(newInstance) {
    return createInstance(newInstance, {
      provider: provider.value.uuid,
      promocode: promocode.value?.uuid,
    });
  }

  function updateService(newGroup, newInstance) {
    return createInstance(newInstance, {
      provider: provider.value.uuid,
      promocode: promocode.value?.uuid,
    });
  }

  watch([promocode, currency, planId], async () => {
    if (!promocode.value || !planId.value) {
      planWithApplyedPromocode.value = null;
      return;
    }

    const response = await promocodesStore.applyToPlan({
      promocodes: [promocode.value.uuid],
      billingPlan: planId.value,
      addons: addonsStore.addons.map((a) => a.uuid),
    });

    planWithApplyedPromocode.value = aliasEntity(
      response.toJson().billingPlans[0],
    );
  });

  watch(planId, () => {
    promocode.value = null;
  });

  return {
    authData,
    provider,
    plan,

    locationId,
    showcaseId,

    planId,
    promocode,
    planWithApplyedPromocode,
    serviceId,
    namespaceId,

    showcases,
    locations,

    validationPanels,
    revealErrors,

    createOrder,
    $reset: () => {
      authData.vmName = "";
      authData.username = "";
      authData.password = "";
      authData.sshKey = null;
      authData.score = null;

      locationId.value = "Location";
      showcaseId.value = "";
      planId.value = null;
      promocode.value = null;
      serviceId.value = null;
      namespaceId.value = null;
    },
  };
});

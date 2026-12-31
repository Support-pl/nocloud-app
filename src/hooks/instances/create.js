import { message as openMessage } from "ant-design-vue";
import { useI18n } from "vue-i18n";
import { useNotification } from "@/hooks/utils";
import { useInstancesStore } from "@/stores/instances.js";
import api from "@/api.js";
import { CreateRequest } from "nocloud-proto/proto/es/instances/instances_pb";
import { driverType, removeEmptyValues } from "@/functions.js";
import { storeToRefs } from "pinia";
import { useAuthStore } from "@/stores/auth.js";
import { useNamespasesStore } from "@/stores/namespaces.js";

function useCreateInstance() {
  const i18n = useI18n();
  const instancesStore = useInstancesStore();
  const { services } = storeToRefs(instancesStore);
  const authStore = useAuthStore();
  const namespasesStore = useNamespasesStore();

  const { openNotification } = useNotification();

  async function deployService(uuid, message) {
    try {
      await api.services.up(uuid);

      if (message) openMessage.success(message);
      else openNotification("success", { message: i18n.t("Done") });
    } catch (error) {
      const message = error.response?.data?.message ?? error.message ?? error;

      openNotification("error", { message: i18n.t(message) });
    }
  }

  /** An AI package bought again is told apart by its date, other services by their number. */
  function getUniqueTitle({ title, billing_plan, product }) {
    const { meta } = billing_plan?.products?.[product] ?? {};
    const titles = instancesStore.getInstances.map((inst) => inst.title);
    const countOf = (prefix) =>
      titles.filter((item) => item.startsWith(prefix)).length;

    if (+meta?.ai_credit > 0) {
      if (!titles.includes(title)) return title;

      const dated = `${title} ${new Date().toLocaleDateString(i18n.locale.value)}`;
      const same = countOf(dated);
      return same > 0 ? `${dated} (${same + 1})` : dated;
    }

    const same = countOf(title);
    return same > 0 ? `${title} ${same + 1}` : title;
  }

  async function createInstance(
    instance,
    { provider, instancesGroupType, promocode }
  ) {
    //original values
    const service = services.value.filter((s) => s.status !== "DEL")[0];
    const namespace = namespasesStore.namespaces[0];

    instance.title = getUniqueTitle(instance);

    //Add some base data as AutoRenew & AutoStart
    if (instance.billing_plan?.meta) {
      if (!instance.config) {
        instance.config = {};
      }
      instance.config.auto_start = !!instance.billing_plan.meta.auto_start;
    }

    if (instance.billing_plan?.properties) {
      if (!instance.meta) {
        instance.meta = {};
      }
      instance.meta.autoRenew = !!instance.billing_plan.properties.autoRenew;
    }

    //update or create Service & Instance Group block
    const newService = !service
      ? {
          title: authStore.userdata.title,
          context: {},
          version: "1",
          instancesGroups: [],
        }
      : JSON.parse(JSON.stringify(service));

    let currentGroup = newService.instancesGroups.find(
      ({ sp }) => sp === provider
    );

    if (!currentGroup) {
      newService.instancesGroups.push({
        title: authStore.userdata.title + Date.now(),
        // the group type goes to the backend: use the real driver, not the alias
        type:
          instancesGroupType || driverType(instance.billing_plan)?.split(" ")[0],
        sp: provider,
        instances: [],
      });
      currentGroup = newService.instancesGroups.at(-1);
    }

    //ione fix ips
    if (instance.billing_plan?.type === "ione") {
      if (!currentGroup.resources) {
        currentGroup.resources = {};
      }
      const res = currentGroup.instances.reduce(
        (prev, curr) => ({
          private: prev.private + (curr.resources.ips_private ?? 0),
          public: prev.public + (curr.resources.ips_public ?? 0),
        }),
        {
          private: instance.resources.ips_private ?? 0,
          public: instance.resources.ips_public ?? 0,
        }
      );

      currentGroup.resources.ips_private = res.private;
      currentGroup.resources.ips_public = res.public;
    }

    //real service with uuid & all staff
    let resultService;
    if (!service) {
      resultService = await instancesStore[`createService`]({
        service: newService,
        namespace: namespace.uuid,
      });
    } else {
      resultService = await instancesStore[`updateService`](newService);
    }

    const ig = resultService.instancesGroups.find(
      (el) => el.sp === provider && !el.data?.imported
    );

    //trim instance billing_plan
    instance.billing_plan = {
      uuid: instance.billing_plan.uuid,
    };

    const data = { ig: ig.uuid, instance };
    if (promocode) {
      data.promocode = promocode;
    }

    const created = await instancesStore.instancesApi.create(
      CreateRequest.fromJson(removeEmptyValues(data))
    );

    if (resultService.uuid) {
      await deployService(resultService.uuid);

      resultService.instanceId = created.id;
      return resultService;
    } else {
      throw new Error("[Error]: Service uuid not found");
    }
  }

  return {
    deployService,

    createInstance,
  };
}

export default useCreateInstance;

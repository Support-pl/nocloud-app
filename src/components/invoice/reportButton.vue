<template>
  <a-button :loading="isLoading" @click="download">
    <template #icon><download-icon /></template>
    {{ t("invoices.full_report.download") }}
  </a-button>
</template>

<script setup>
import { defineAsyncComponent, ref } from "vue";
import { useI18n } from "vue-i18n";
import { storeToRefs } from "pinia";
import dayjs from "dayjs";

import { useAuthStore } from "@/stores/auth.js";
import { useAppStore } from "@/stores/app.js";
import { useChatsStore } from "@/stores/chats";
import { useApiKeysStore } from "@/stores/apiKeys.js";
import { useInstancesStore } from "@/stores/instances";
import { useNamespasesStore } from "@/stores/namespaces.js";
import { useTransactionsStore } from "@/stores/transactions.js";
import { useCurrency, useNotification } from "@/hooks/utils";
import { buildReport, downloadReport, toRow } from "./report.js";

const downloadIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/DownloadOutlined")
);

/** The filters of the transactions list, the same object its fetch sends. */
const props = defineProps({
  filters: { type: Object, required: true },
});

const { t } = useI18n();
const authStore = useAuthStore();
const { toDate } = useAppStore();
const chatsStore = useChatsStore();
const apiKeys = useApiKeysStore();
const instancesStore = useInstancesStore();
const namespacesStore = useNamespasesStore();
const transactionsStore = useTransactionsStore();
const { currency } = useCurrency();
const { openNotification } = useNotification();
const { allInstances } = storeToRefs(instancesStore);

const isLoading = ref(false);

/** What the names come from, loaded once: a failure leaves ids in their place, not a broken file. */
async function loadNames() {
  const tasks = [apiKeys.fetch(), chatsStore.fetch_models_list()];
  if (!authStore.userdata.accountOwner && namespacesStore.accounts.length < 1) {
    tasks.push(namespacesStore.fetchAccounts());
  }
  await Promise.allSettled(tasks);
}

function accountName(uuid) {
  const { userdata } = authStore;
  if (uuid === userdata.uuid) {
    return `${userdata.title} (${t("invoices.full_report.you")})`;
  }
  const account = namespacesStore.accounts.find((acc) => acc.uuid === uuid);
  return account?.title ?? uuid.split("-")[0];
}

function modelName(key) {
  return (
    chatsStore.globalModelsList.find((model) => model.key === key)?.name ?? key
  );
}

function period() {
  const { from, to } = props.filters.exec ?? {};
  if (!from || !to) {
    return { text: t("invoices.reports.show_all"), file: "all" };
  }
  const start = dayjs.unix(from).format("YYYY-MM-DD");
  const end = dayjs.unix(to).format("YYYY-MM-DD");
  return { text: `${start} — ${end}`, file: `${start}_${end}` };
}

async function download() {
  isLoading.value = true;
  try {
    const [records] = await Promise.all([
      transactionsStore.fetchAll(props.filters),
      loadNames(),
    ]);
    if (records.length < 1) {
      openNotification("info", { message: t("invoices.full_report.empty") });
      return;
    }

    const ctx = {
      accountName,
      modelName,
      toDate,
      instance: (uuid) => allInstances.value.find((inst) => inst.uuid === uuid),
      keyName: (id) =>
        `${t("invoices.reports.key")}: ${apiKeys.name(id, t("invoices.reports.unknown_key"))}`,
      currency: currency.value,
      labels: {
        ai: "AI",
        other: t("invoices.full_report.other"),
        deleted: t("invoices.reports.deleted_service"),
      },
    };

    const { text, file } = period();
    downloadReport(buildReport(records.map((record) => toRow(record, ctx))), {
      t,
      period: text,
      fileName: `report_${file}.xlsx`,
    });
  } catch (error) {
    const message = error.response?.data?.message ?? error.message ?? error;
    openNotification("error", { message });
  } finally {
    isLoading.value = false;
  }
}
</script>

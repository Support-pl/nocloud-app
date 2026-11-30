<template>
  <a-table
    v-model:expanded-row-keys="expanded"
    :columns="columns"
    :data-source="items"
    :loading="loading"
    :pagination="pagination"
    row-key="mrn"
    size="small"
    expand-row-by-click
    table-layout="fixed"
    :scroll="singleHost ? undefined : { x: 640 }"
    @change="({ current }) => (page = current)"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'rating'">
        <span class="rating">
          <span class="rating__dot" :style="{ background: ratingColor(record.rating) }" />
          {{ $t(`mondoo.rating.${record.rating}`) }}
        </span>
      </template>
      <template v-else-if="column.key === 'title'">
        {{ record.title }}
        <span v-if="record.id" class="finding-id">{{ record.id }}</span>
      </template>
      <template v-else-if="column.key === 'last_updated'">
        {{ shortDate(record.last_updated, locale) }}
      </template>
    </template>
    <template #expandedRowRender="{ record }">
      <mondoo-finding-details
        :uuid="uuid"
        :mrn="record.mrn"
        :rating="rating"
        :state="state"
        :namespace="namespace"
        @fix="emit('fix')"
      />
    </template>
  </a-table>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { message } from "ant-design-vue";
import { useI18n } from "vue-i18n";
import api from "@/api.js";
import MondooFindingDetails from "./findingDetails.vue";
import { ratingColor, shortDate } from "./shared.js";

const props = defineProps({
  uuid: { type: String, required: true },
  rating: { type: String, default: "" },
  state: { type: String, default: "" },
  // Limits the list to one domain namespace; all of them when empty.
  namespace: { type: String, default: "" },
  // Free text over finding titles and CVE/advisory ids.
  search: { type: String, default: "" },
  pageSize: { type: Number, default: 10 },
  // Changing it reloads the current page.
  refreshKey: { type: Number, default: 0 },
  // With one host every finding has 1 affected host and the same date, so
  // those columns are left out.
  singleHost: { type: Boolean, default: false },
});
const emit = defineEmits(["total", "fix"]);

const { t, locale } = useI18n();

const page = ref(1);
const loading = ref(false);
const items = ref([]);
const total = ref(0);
const expanded = ref([]);

const columns = computed(() => [
  { title: t("mondoo.columns.rating"), key: "rating", width: 140 },
  { title: t("mondoo.columns.finding"), key: "title" },
  ...(props.singleHost
    ? []
    : [
        { title: t("mondoo.columns.affected"), dataIndex: "assets", key: "assets", width: 130 },
        { title: t("mondoo.columns.updated"), key: "last_updated", width: 110 },
      ]),
]);

const pagination = computed(() => ({
  current: page.value,
  pageSize: props.pageSize,
  total: total.value,
  showSizeChanger: false,
  hideOnSinglePage: true,
}));

async function load() {
  loading.value = true;
  try {
    const { meta = {} } = await api.instances.action({
      uuid: props.uuid,
      action: "finding_groups",
      params: {
        limit: props.pageSize,
        offset: (page.value - 1) * props.pageSize,
        ...(props.rating && { rating: props.rating }),
        ...(props.state && { state: props.state }),
        ...(props.namespace && { namespace: props.namespace }),
        ...(props.search && { search: props.search }),
      },
    });

    items.value = meta.items ?? [];
    expanded.value = [];
    total.value = +meta.total || 0;
    emit("total", total.value);
  } catch (error) {
    message.error(error.response?.data?.message ?? error.message ?? error);
  } finally {
    loading.value = false;
  }
}

watch(page, load);
watch(() => props.refreshKey, load);
watch(
  () => [props.rating, props.state, props.namespace, props.search],
  () => {
    if (page.value !== 1) page.value = 1;
    else load();
  }
);

onMounted(load);
</script>

<script>
export default { name: "MondooFindingsTable" };
</script>

<style scoped>
.rating {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
}

.rating__dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.finding-id {
  margin-left: 6px;
  color: var(--gray);
  font-size: 0.85em;
}

:deep(.ant-table-row) {
  cursor: pointer;
}
</style>

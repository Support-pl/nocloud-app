<template>
  <a-table
    v-model:expanded-row-keys="expanded"
    :columns="columns"
    :data-source="items"
    :loading="loading"
    :pagination="pagination"
    row-key="mrn"
    :row-class-name="(record) => (marks[record.mrn] ? `finding-row--${markKind(record.mrn)}` : '')"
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
        <a-tag v-if="marks[record.mrn]" :color="markColor[markKind(record.mrn)]" class="finding-mark">
          <template v-if="markKind(record.mrn) === 'running'" #icon><sync-icon spin /></template>
          {{ $t(`mondoo.fix.mark.${marks[record.mrn]}`) }}
        </a-tag>
      </template>
      <template v-else-if="column.key === 'last_updated'">
        {{ shortDate(record.last_updated, locale) }}
      </template>
    </template>
    <template #expandedRowRender="{ record }">
      <mondoo-finding-details
        :uuid="uuid"
        :mrn="record.mrn"
        :preset="sample?.details?.[record.mrn] ?? null"
        :rating="rating"
        :state="state"
        :namespace="namespace"
        :fix-busy="fixBusy"
        @fix="emit('fix')"
      />
    </template>
  </a-table>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from "vue";
import { message } from "ant-design-vue";
import { useI18n } from "vue-i18n";
import api from "@/api.js";
import MondooFindingDetails from "./findingDetails.vue";
import { ratingColor, shortDate } from "./shared.js";

const props = defineProps({
  // Empty for a sample report.
  uuid: { type: String, default: "" },
  // A saved report ({ items, details }) shown instead of a live one.
  sample: { type: Object, default: null },
  // Fixes by finding: mrn -> requested, running, done or failed.
  marks: { type: Object, default: () => ({}) },
  // The finding whose fix is under way on the server, if any: one runs at a time.
  fixBusy: { type: String, default: "" },
  // A finding of the sample to open, on its page, when the table is shown.
  openMrn: { type: String, default: "" },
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

const syncIcon = defineAsyncComponent(() => import("@ant-design/icons-vue/SyncOutlined"));
const markKind = (mrn) =>
  ({ requested: "running", running: "running", done: "done", failed: "failed" })[props.marks[mrn]];
const markColor = { running: "processing", done: "success", failed: "error" };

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

// A sample is filtered and paged here. The finding asked for is opened once,
// so paging away from it afterwards works.
let pendingOpen = props.openMrn;
function loadSample() {
  const search = props.search.trim().toLowerCase();
  const found = (props.sample.items ?? []).filter(
    (item) =>
      (!props.rating || item.rating === props.rating) &&
      (!search || `${item.title} ${item.id ?? ""}`.toLowerCase().includes(search))
  );
  const opening = pendingOpen;
  pendingOpen = "";
  const at = opening ? found.findIndex((item) => item.mrn === opening) : -1;
  if (at >= 0) page.value = Math.floor(at / props.pageSize) + 1;
  const from = (page.value - 1) * props.pageSize;

  items.value = found.slice(from, from + props.pageSize);
  expanded.value = at >= 0 ? [opening] : [];
  total.value = found.length;
  emit("total", total.value);
}

async function load() {
  if (props.sample) return loadSample();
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
watch(() => props.sample, () => (page.value !== 1 ? (page.value = 1) : load()));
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

.finding-mark {
  margin-left: 8px;
}

:deep(.finding-row--running > td) {
  background: color-mix(in srgb, #1677ff 7%, transparent);
}

:deep(.finding-row--done > td) {
  background: color-mix(in srgb, #52c41a 8%, transparent);
}

:deep(.finding-row--failed > td) {
  background: color-mix(in srgb, #ff4d4f 7%, transparent);
}
</style>

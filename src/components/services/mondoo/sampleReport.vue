<template>
  <!-- A real report beside the order: its grade and first findings, the
       whole of it in a dialog. -->
  <section v-if="kinds.length" class="card sample-report">
    <div class="sample-report__title">{{ $t("mondoo.sample.title") }}</div>
    <a-segmented
      v-if="kinds.length > 1"
      v-model:value="kind"
      block
      size="small"
      class="sample-report__kinds"
      :options="kindOptions"
    />

    <template v-if="report">
      <div class="sample-report__hero">
        <div class="sample-report__grade" :style="{ '--grade': gradeColor(grade.grade) }">
          {{ grade.grade || "–" }}
        </div>
        <div class="sample-report__about">
          <div class="sample-report__target">{{ report.target }}</div>
          <div v-if="grade.grade" class="sample-report__verdict" :style="{ color: gradeColor(grade.grade) }">
            {{ $t(`mondoo.verdict.${grade.grade.charAt(0)}`) }}
            <template v-if="grade.score !== undefined">· {{ $t("mondoo.score", { n: grade.score }) }}</template>
          </div>
        </div>
      </div>

      <div class="sample-report__bar">
        <span v-for="part in counts" :key="part.key" :style="{ flexGrow: part.n, background: part.color }" />
      </div>

      <div class="sample-report__legend">
        <span v-for="part in counts" :key="part.key">
          <span class="sample-report__dot" :style="{ background: part.color }" />
          {{ $t(`mondoo.rating.${part.key}`) }}: {{ part.n }}
        </span>
      </div>

      <ul class="sample-report__list">
        <li v-for="item in top" :key="item.mrn" @click="show(item.mrn)">
          <span class="sample-report__dot" :style="{ background: ratingColor(item.rating) }" />
          <span class="sample-report__item">{{ item.title }}</span>
        </li>
      </ul>

      <a-button block class="sample-report__open" @click="show()">
        {{ $t("mondoo.sample.open", { n: report.items?.length ?? 0 }) }}
      </a-button>
    </template>
    <a-spin v-else />

    <a-modal
      v-model:open="open"
      :footer="null"
      width="960px"
      destroy-on-close
      :title="$t('mondoo.sample.title')"
    >
      <div class="sample-report__subtitle">{{ $t("mondoo.sample.subtitle") }}</div>
      <a-segmented v-if="kinds.length > 1" v-model:value="kind" :options="kindOptions" />

      <template v-if="report">
        <div class="sample-report__hero sample-report__hero--full">
          <div class="sample-report__grade" :style="{ '--grade': gradeColor(grade.grade) }">
            {{ grade.grade || "–" }}
          </div>
          <div class="sample-report__about">
            <div class="sample-report__target">{{ report.target }}</div>
            <div class="sample-report__counts">
              <button
                v-for="part in counts"
                :key="part.key"
                type="button"
                class="sample-report__count"
                :class="{ 'sample-report__count--on': rating === part.key }"
                @click="rating = rating === part.key ? '' : part.key"
              >
                <span class="sample-report__dot" :style="{ background: part.color }" />
                {{ $t(`mondoo.rating.${part.key}`) }}: <b>{{ part.n }}</b>
              </button>
            </div>
          </div>
        </div>

        <mondoo-findings-table
          :sample="report"
          :rating="rating"
          :open-mrn="focus"
          :page-size="10"
          single-host
        />
      </template>
    </a-modal>
  </section>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from "vue";
import MondooFindingsTable from "./findingsTable.vue";
import { useI18n } from "vue-i18n";
import { gradeColor, ratingColor, ratings } from "./shared.js";

const props = defineProps({
  // Which report to open first: "domain" or "server".
  prefer: { type: String, default: "domain" },
});

// Saved reports from real scans, names and addresses replaced. A kind with no
// file is not offered.
const files = import.meta.glob("./sample/*.json", { import: "default" });
const loaders = Object.fromEntries(
  Object.entries(files).map(([path, load]) => [path.match(/([^/]+)\.json$/)[1], load])
);
const kinds = ["domain", "server"].filter((key) => loaders[key]);

const kind = ref(kinds.includes(props.prefer) ? props.prefer : kinds[0]);
watch(
  () => props.prefer,
  (value) => kinds.includes(value) && (kind.value = value)
);

const { t } = useI18n();
const kindOptions = computed(() =>
  kinds.map((value) => ({ value, label: t(`mondoo.sample.${value}`) }))
);
const open = ref(false);
// The finding clicked in the short list, opened in the full report.
const focus = ref("");
function show(mrn = "") {
  focus.value = mrn;
  rating.value = "";
  open.value = true;
}

const report = shallowRef(null);
const rating = ref("");
watch(
  kind,
  async (value) => {
    report.value = null;
    rating.value = "";
    if (value) report.value = await loaders[value]();
  },
  { immediate: true }
);

const grade = computed(() => {
  const summary = report.value?.summary ?? {};
  if (summary.grade) return { grade: summary.grade, score: summary.score };
  return (
    (summary.namespaces ?? [])
      .filter((ns) => ns.grade)
      .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0] ?? {}
  );
});

// The worst first: the driver sorts findings by risk.
const top = computed(() => (report.value?.items ?? []).slice(0, 8));

const counts = computed(() => {
  const by = report.value?.summary?.findings_by_rating ?? {};
  return ratings
    .filter(({ key }) => key !== "NONE" && +by[key])
    .map(({ key, color }) => ({ key, color, n: +by[key] }));
});
</script>

<script>
export default { name: "MondooSampleReport" };
</script>

<style scoped>
.sample-report {
  display: flex;
  flex-direction: column;
}

.sample-report__open {
  margin-top: auto;
}

.sample-report__title {
  margin-bottom: 10px;
  font-size: 1.1rem;
  font-weight: 700;
}

.sample-report__kinds {
  margin-bottom: 12px;
}

.sample-report__subtitle {
  margin-bottom: 12px;
  color: var(--gray);
  font-size: 0.9rem;
}

.sample-report__hero {
  display: flex;
  gap: 12px;
  align-items: center;
}

.sample-report__hero--full {
  margin: 14px 0 10px;
}

.sample-report__grade {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 3px solid var(--grade);
  border-radius: 50%;
  color: var(--grade);
  font-size: 1.2rem;
  font-weight: 800;
}

.sample-report__target {
  font-weight: 600;
}

.sample-report__verdict {
  font-size: 0.85rem;
  font-weight: 600;
}

.sample-report__bar {
  display: flex;
  gap: 3px;
  height: 6px;
  margin: 12px 0 6px;
  overflow: hidden;
  border-radius: 3px;
}

.sample-report__bar span {
  flex-basis: 0;
}

.sample-report__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  margin-bottom: 10px;
  color: var(--gray);
  font-size: 0.8rem;
}

.sample-report__legend > span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.sample-report__list {
  margin: 0 0 16px;
  padding: 0;
  list-style: none;
  font-size: 0.85rem;
}

.sample-report__list li {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 3px 0;
  cursor: pointer;
}

.sample-report__list li:hover .sample-report__item {
  color: var(--main);
}

.sample-report__item {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sample-report__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.sample-report__count {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 2px 10px;
  border: 1px solid var(--border_color, #e5e5e5);
  border-radius: 12px;
  background: none;
  color: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.sample-report__count--on {
  border-color: var(--main);
  background: color-mix(in srgb, var(--main) 8%, transparent);
}

.sample-report__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>

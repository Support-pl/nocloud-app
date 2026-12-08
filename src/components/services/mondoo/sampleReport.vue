<template>
  <section v-if="kinds.length" class="card sample-report">
    <div class="sample-report__head">
      <div>
        <div class="sample-report__title">{{ $t("mondoo.sample.title") }}</div>
        <div class="sample-report__subtitle">{{ $t("mondoo.sample.subtitle") }}</div>
      </div>
      <a-segmented
        v-if="kinds.length > 1"
        v-model:value="kind"
        :options="kinds.map((value) => ({ value, label: $t(`mondoo.sample.${value}`) }))"
      />
    </div>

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

      <mondoo-findings-table :sample="report" :rating="rating" :page-size="8" single-host />
    </template>
    <a-spin v-else />
  </section>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from "vue";
import MondooFindingsTable from "./findingsTable.vue";
import { gradeColor, ratings } from "./shared.js";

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
.sample-report__head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 16px;
}

.sample-report__title {
  font-size: 1.15rem;
  font-weight: 700;
}

.sample-report__subtitle {
  max-width: 720px;
  margin-top: 4px;
  color: var(--gray);
  font-size: 0.9rem;
}

.sample-report__hero {
  display: flex;
  gap: 16px;
  align-items: center;
  margin-bottom: 14px;
}

.sample-report__grade {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border: 4px solid var(--grade);
  border-radius: 50%;
  color: var(--grade);
  font-size: 1.5rem;
  font-weight: 800;
}

.sample-report__target {
  font-weight: 600;
}

.sample-report__verdict {
  font-size: 0.9rem;
  font-weight: 600;
}

.sample-report__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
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
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
</style>

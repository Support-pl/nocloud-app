<template>
  <div class="mondoo">
    <a-alert
      v-if="trialActive"
      type="success"
      show-icon
      :message="$t('mondoo.trial until', { date: trialEnds })"
      class="mondoo__alert"
    />
    <a-alert
      v-if="service.state?.state === 'SUSPENDED'"
      type="warning"
      show-icon
      :message="$t('mondoo.suspended')"
      class="mondoo__alert"
    />

    <a-alert
      v-if="scanInfo.error"
      type="warning"
      show-icon
      :message="$t('mondoo.scan failed')"
      :description="scanInfo.error"
      class="mondoo__alert"
    >
      <template v-if="canScan && summary.accepts_login" #action>
        <a-button size="small" @click="askLogin = true">
          {{ $t("mondoo.login.scan with") }}
        </a-button>
      </template>
    </a-alert>

    <a-alert
      v-if="fix.status"
      :type="fixAlert"
      show-icon
      :message="$t(`mondoo.fix.status.${fix.status}`, { title: fix.title })"
      class="mondoo__alert"
    >
      <!-- A failed fix: what to do first, the technical reason under it. -->
      <template v-if="fix.status === 'failed' || fix.error" #description>
        <div v-if="fix.status === 'failed'">{{ $t("mondoo.fix.failed hint") }}</div>
        <div v-if="fix.error" class="mondoo__alert-detail">{{ fix.error }}</div>
      </template>
    </a-alert>

    <div class="hero">
      <div class="hero__grade" :style="{ '--grade-color': gradeColor(worst?.grade) }">
        <svg viewBox="0 0 80 80" class="hero__ring" aria-hidden="true">
          <circle cx="40" cy="40" r="34" class="hero__ring-track" />
          <circle
            cx="40"
            cy="40"
            r="34"
            class="hero__ring-value"
            :stroke-dasharray="`${ringLength} ${ringCircumference}`"
          />
        </svg>
        <div class="hero__letter">{{ worst?.grade ?? "–" }}</div>
      </div>

      <div class="hero__main">
        <div class="hero__kind">
          {{ $t(isSsh ? "mondoo.kind.ssh" : "mondoo.kind.attack_surface") }}
          <a-tag v-if="state !== 'RUNNING'" :color="statusColor" class="hero__status">
            {{ $t(`cloudStateItem.${state}`) }}
          </a-tag>
        </div>
        <div class="hero__title">{{ target }}</div>
        <div v-if="worst?.grade" class="hero__verdict" :style="{ color: gradeColor(worst.grade) }">
          {{ $t(`mondoo.verdict.${gradeLetter}`) }}
          <span v-if="worst.score !== undefined" class="hero__score">
            · {{ $t("mondoo.score", { n: worst.score }) }}
          </span>
        </div>
        <div class="hero__meta">
          <span>{{ $t("mondoo.last scan") }}: {{ syncedAt }}</span>
          <span v-if="!isSsh">{{ $t("mondoo.daily") }}</span>
          <span v-if="summary.assets > 1">{{ $t("mondoo.hosts count", { n: summary.assets }) }}</span>
        </div>
        <div v-if="reading" class="hero__fresh">
          <a-spin size="small" />
          {{ $t("mondoo.updating") }}
        </div>
        <div v-else-if="staleHosts" class="hero__fresh">
          {{ $t("mondoo.stale hosts", { n: staleHosts }) }}
        </div>
      </div>

      <div v-if="canScan" class="hero__actions">
        <a-dropdown-button
          v-if="summary.accepts_login"
          type="primary"
          :loading="scanning"
          @click="scan()"
        >
          {{ $t("mondoo.scan now") }}
          <template #overlay>
            <a-menu @click="askLogin = true">
              <a-menu-item key="login">{{ $t("mondoo.login.scan with") }}</a-menu-item>
            </a-menu>
          </template>
        </a-dropdown-button>
        <a-button v-else type="primary" :loading="scanning" @click="scan()">
          {{ $t("mondoo.scan now") }}
        </a-button>
      </div>
    </div>

    <!-- Synced, but nothing came back yet: no hosts, no grade. Not "all clear". -->
    <div v-if="showCounts && !hasResults" class="severity">
      <div class="severity__title">{{ $t("mondoo.no results") }}</div>
      <div class="severity__text">{{ $t("mondoo.no results text") }}</div>
    </div>

    <!-- Nothing open: say so plainly, with what was looked at. -->
    <div v-else-if="showCounts && openTotal === 0" class="severity severity--clean">
      <span class="severity__ok">✓</span>
      <div>
        <div class="severity__title">{{ $t("mondoo.no open findings") }}</div>
        <div class="severity__text">
          {{ $t(isSsh ? "mondoo.card.clean server" : "mondoo.card.clean domain") }}
        </div>
      </div>
    </div>

    <!-- What is open, by how serious: a click on a level filters the list. -->
    <div v-else-if="showCounts" class="severity">
      <div class="severity__title">
        {{ $t("mondoo.open findings") }}: {{ openTotal }}
      </div>
      <div class="severity__bar">
        <div
          v-for="rating in openRatings"
          :key="rating.key"
          class="severity__segment"
          :style="{ flexGrow: byRating[rating.key], background: rating.color }"
        />
      </div>
      <div class="severity__legend">
        <button
          v-for="rating in openRatings"
          :key="rating.key"
          type="button"
          class="severity__item"
          :class="{ 'severity__item--active': filter.rating === rating.key }"
          @click="filterRating(rating.key)"
        >
          <span class="severity__dot" :style="{ background: rating.color }" />
          <b>{{ byRating[rating.key] }}</b>
          {{ $t(`mondoo.rating.${rating.key}`).toLowerCase() }}
        </button>
      </div>
      <div v-if="worstRating" class="severity__text">
        {{ $t(`mondoo.card.explain.${worstRating}`) }}
      </div>
    </div>

    <a-empty
      v-if="!summary.synced_at"
      :description="$t(isActive ? 'mondoo.first scan pending' : 'mondoo.inactive')"
      class="mondoo__empty"
    />

    <template v-else>
      <div v-if="!showAssets" class="mondoo__heading">
        {{ $t("mondoo.findings") }} ({{ findings.total }})
      </div>
      <div v-else class="mondoo__toolbar">
        <a-radio-group v-model:value="tab" button-style="solid">
          <a-radio-button value="findings">
            {{ $t("mondoo.findings") }} ({{ findings.total }})
          </a-radio-button>
          <a-radio-button value="assets">
            {{ $t(isSsh ? "mondoo.assets" : "mondoo.objects") }} ({{ assets.total }})
          </a-radio-button>
        </a-radio-group>
      </div>

      <div v-if="tab === 'findings'" class="mondoo__filters">
        <a-input-search
          v-model:value="searchText"
          allow-clear
          :placeholder="$t('mondoo.search')"
          class="mondoo__search"
        />
        <a-select v-model:value="filter.state" class="mondoo__select">
          <a-select-option value="">{{ $t("mondoo.state.open") }}</a-select-option>
          <a-select-option value="CLOSED">{{ $t("mondoo.state.passing") }}</a-select-option>
          <a-select-option value="ALL">{{ $t("mondoo.state.all") }}</a-select-option>
        </a-select>
        <a-select
          v-if="namespaces.length > 1"
          v-model:value="filter.namespace"
          class="mondoo__select"
        >
          <a-select-option value="">{{ $t("mondoo.all domains") }}</a-select-option>
          <a-select-option v-for="ns in namespaces" :key="ns.name" :value="ns.name">
            {{ ns.name }}
            <template v-if="ns.grade"> · {{ ns.grade }}</template>
            <template v-if="ns.configured === false"> · {{ $t("mondoo.discovered") }}</template>
          </a-select-option>
        </a-select>
      </div>

      <mondoo-findings-table
        v-if="tab === 'findings'"
        :uuid="service.uuid"
        :rating="filter.rating"
        :state="filter.state"
        :namespace="filter.namespace"
        :search="filter.search"
        :page-size="pageSize"
        :refresh-key="refreshKey"
        :single-host="(summary.assets ?? 0) <= 1"
        :marks="fixMarks"
        :fix-busy="fixActive ? fix.mrn ?? '' : ''"
        @total="findings.total = $event"
        @fix="watchFix"
      />

      <a-table
        v-else
        :columns="assetColumns"
        :data-source="assets.items"
        :loading="loading"
        :pagination="pagination"
        row-key="mrn"
        size="small"
        :scroll="{ x: 560 }"
        @change="changePage"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'grade'">
            <span v-if="record.grade" :style="{ color: gradeColor(record.grade), fontWeight: 700 }">
              {{ record.grade }}
            </span>
            <span v-else>-</span>
          </template>
          <template v-else-if="column.key === 'platform'">
            <a-tag v-if="record.type === 'domain-namespace'">{{ $t("mondoo.columns.domain") }}</a-tag>
            <template v-else-if="record.platform === 'host'">{{ $t("mondoo.columns.host") }}</template>
            <template v-else>{{ record.platform || "-" }}</template>
          </template>
          <template v-else-if="column.key === 'updated_at'">
            {{ shortDate(record.updated_at, locale) }}
          </template>
        </template>
      </a-table>
    </template>

    <a-modal
      :open="askLogin"
      :title="$t('mondoo.login.scan title')"
      :ok-text="$t('mondoo.scan now')"
      :cancel-text="$t('Cancel')"
      :confirm-loading="scanning"
      @ok="scan(login)"
      @cancel="askLogin = false"
    >
      <mondoo-login-form v-model:value="login" expanded />
    </a-modal>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { message } from "ant-design-vue";
import { useI18n } from "vue-i18n";
import api from "@/api.js";
import MondooFindingsTable from "./findingsTable.vue";
import MondooLoginForm from "./loginForm.vue";
import { getInstStatusColor } from "@/functions.js";
import {
  dateTime,
  emptyLogin,
  gradeColor,
  loginParams,
  ratings,
  shortDate,
} from "./shared.js";

const props = defineProps({
  service: { type: Object, required: true },
});

const { t, locale } = useI18n();
const pageSize = 25;

const tab = ref("findings");
const page = ref(1);
const loading = ref(false);
const scanning = ref(false);
// A scan with an SSH login typed in for it, when our own key no longer works.
const askLogin = ref(false);
const login = ref(emptyLogin());
const findings = reactive({ total: 0 });
const assets = reactive({ items: [], total: 0 });
const refreshKey = ref(0);
const filter = reactive({ rating: "", state: "", namespace: "", search: "" });
// Typing must not fire a request per key.
const searchText = ref("");
let searchTimer;
watch(searchText, (value) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => (filter.search = (value ?? "").trim()), 350);
});

const data = computed(() => props.service.data ?? {});
// The copy in instance data is refreshed by the driver's monitoring pass and
// can lag a sync; ask the driver directly and fall back to the copy.
const liveSummary = ref(null);
// The counts wait for the driver's live summary: the copy in the instance's
// data can be older, and showing it first made the numbers jump.
const countsLoaded = ref(false);
const summary = computed(() => liveSummary.value ?? data.value.summary ?? {});
const byRating = computed(() => summary.value.findings_by_rating ?? {});
const showCounts = computed(() => !!summary.value.synced_at && countsLoaded.value);
// Whether the scan brought anything back: hosts, domains or findings.
const hasResults = computed(
  () =>
    (summary.value.assets ?? 0) > 0 ||
    (summary.value.namespaces?.length ?? 0) > 0 ||
    openTotal.value > 0
);

// The levels with open findings, most serious first.
const openRatings = computed(() =>
  ratings.filter(({ key }) => +byRating.value[key] > 0)
);
const worstRating = computed(
  () => openRatings.value.find(({ key }) => key !== "NONE")?.key
);
const namespaces = computed(() => summary.value.namespaces ?? []);
// An SSH scan has one machine and no domains; its grade comes with the summary.
const scanInfo = computed(() => summary.value.scan ?? {});
// The last fix run on the server, and whether it is still under way.
const fix = computed(() => summary.value.remediation ?? {});
const fixActive = computed(() => ["requested", "running"].includes(fix.value.status));
const fixAlert = computed(
  () => ({ done: "success", failed: "error" })[fix.value.status] ?? "info"
);

// Fixes shown on their findings until a scan has run after them: the list
// itself only changes with that scan. The driver keeps only the last fix, so
// earlier ones are remembered in the browser.
const fixesKey = computed(() => `mondoo-fixes:${props.service.uuid}`);
const rememberedFixes = ref({});
function readFixes() {
  try {
    rememberedFixes.value = JSON.parse(localStorage.getItem(fixesKey.value) || "{}");
  } catch {
    rememberedFixes.value = {};
  }
}
readFixes();
watch(
  () => [fix.value.mrn, fix.value.status, fix.value.finished_at, scanInfo.value.finished_at],
  () => {
    const next = { ...rememberedFixes.value };
    if (fix.value.mrn && fix.value.status) {
      next[fix.value.mrn] = {
        status: fix.value.status,
        at: +fix.value.finished_at || +fix.value.requested_at || 0,
      };
    }
    // A scan after the fix has the last word: the finding is gone or not.
    const scanned = +scanInfo.value.finished_at || 0;
    for (const [mrn, item] of Object.entries(next)) {
      const active = ["requested", "running"].includes(item.status);
      if (!active && item.at && scanned >= item.at) delete next[mrn];
      // A fix that is no longer the driver's current one cannot be running.
      if (active && mrn !== fix.value.mrn) delete next[mrn];
    }
    rememberedFixes.value = next;
    localStorage.setItem(fixesKey.value, JSON.stringify(next));
  },
  { immediate: true }
);
const fixMarks = computed(() =>
  Object.fromEntries(
    Object.entries(rememberedFixes.value).map(([mrn, item]) => [mrn, item.status])
  )
);

// After a fix is requested, follow it: its status first, then the scan that
// comes after it, and reload the findings once that scan is in.
let fixTimer;
function watchFix() {
  clearInterval(fixTimer);
  let ticks = 0;
  fixTimer = setInterval(async () => {
    await loadCounts();
    const rescanned = +scanInfo.value.finished_at >= +fix.value.finished_at;
    if (++ticks > 72 || (!fixActive.value && fix.value.finished_at && rescanned)) {
      clearInterval(fixTimer);
      fixTimer = undefined;
      refreshKey.value++;
    }
  }, 5000);
}
// A fix already under way when the page opens is followed the same way.
watch(fixActive, (active) => active && !fixTimer && watchFix(), { immediate: true });
onBeforeUnmount(() => {
  unmounted = true;
  clearInterval(fixTimer);
  clearTimeout(askTimer);
});
const worst = computed(() => {
  if (summary.value.grade) {
    return { grade: summary.value.grade, score: summary.value.score };
  }
  return [...namespaces.value]
    .filter((ns) => ns.grade)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];
});

const formatTs = (seconds) => dateTime(seconds, locale.value);
const syncedAt = computed(
  () => formatTs(+summary.value.synced_at) || t("mondoo.never")
);

const state = computed(() => props.service.state?.state || "UNKNOWN");
const statusColor = computed(() => getInstStatusColor(state.value));
const isActive = computed(() => ["RUNNING", "SUSPENDED"].includes(state.value));
const isSsh = computed(
  () =>
    summary.value.kind === "ssh" ||
    props.service.billingPlan?.products?.[props.service.product]?.meta?.kind === "ssh"
);
// What is scanned: the domain, or the server for an SSH scan.
const target = computed(() =>
  isSsh.value
    ? props.service.title ?? props.service.name
    : props.service.config?.domains?.join(", ") || props.service.title
);
// With one domain and one host the list would hold the domain twice, as a
// domain and as its host: it says nothing the header does not.
const showAssets = computed(
  () => (summary.value.assets ?? 0) > 1 || namespaces.value.length > 1
);
watch(showAssets, (value) => {
  if (!value) tab.value = "findings";
});

const openTotal = computed(() =>
  Object.values(byRating.value).reduce((sum, n) => sum + (+n || 0), 0)
);

// The ring around the grade shows the score out of 100.
const ringCircumference = 2 * Math.PI * 34;
const ringLength = computed(
  () => (Math.min(Math.max(+worst.value?.score || 0, 0), 100) / 100) * ringCircumference
);
const gradeLetter = computed(() =>
  String(worst.value?.grade ?? "").charAt(0).toUpperCase()
);
const trialEnds = computed(() => formatTs(+props.service.config?.trial_ends));
const trialActive = computed(
  () => +props.service.config?.trial_ends * 1000 > Date.now()
);
// An imported integration is read-only for the driver.
// Only a server scan is run by hand. A domain is checked once a day on its
// own, so a button there would promise more than it gives.
const canScan = computed(
  () =>
    isSsh.value &&
    !data.value.imported &&
    props.service.state?.state === "RUNNING"
);

const assetColumns = computed(() => [
  { title: t("mondoo.columns.host"), dataIndex: "name", key: "name" },
  { title: t("mondoo.columns.grade"), key: "grade", width: 80 },
  { title: t("mondoo.columns.type"), key: "platform" },
  { title: t("mondoo.columns.updated"), key: "updated_at", width: 110 },
]);

const pagination = computed(() => ({
  current: page.value,
  pageSize,
  total: assets.total,
  showSizeChanger: false,
  hideOnSinglePage: true,
}));

async function invoke(action, params) {
  const { meta } = await api.instances.action({
    uuid: props.service.uuid,
    action,
    params,
  });

  return meta ?? {};
}

// The hosts page; findings tables load themselves.
async function load() {
  if (!props.service.uuid || tab.value !== "assets") return;

  loading.value = true;
  try {
    const meta = await invoke("assets", {
      limit: pageSize,
      offset: (page.value - 1) * pageSize,
    });

    assets.items = meta.items ?? [];
    assets.total = +meta.total || 0;
  } catch (error) {
    message.error(error.response?.data?.message ?? error.message ?? error);
  } finally {
    loading.value = false;
  }
}

// What a scan changed in a host's findings is read when somebody looks, and
// a view waits a few seconds for it. A read that takes longer goes on behind
// the answer, which says so (refreshing): ask again until it is through, then
// show what it brought. Hosts that could not be read this time are counted
// in stale_assets.
const reading = ref(false);
const staleHosts = computed(() => +liveSummary.value?.stale_assets || 0);
// An ask waits up to 10 seconds on the other side, so this is a few minutes.
const maxAsks = 12;
let asks = 0;
let askTimer;
let unmounted = false;

async function loadCounts(again = false) {
  clearTimeout(askTimer);
  if (!again) asks = 0;
  // Until the live summary comes, the copy in the instance's data tells
  // whether there is anything to read.
  if (!liveSummary.value) reading.value = +data.value.summary?.stale_assets > 0;
  try {
    const [meta, live] = await Promise.all([
      invoke("assets", { limit: 1 }),
      invoke("summary"),
    ]);
    if (unmounted) return;

    assets.total = +meta.total || 0;
    liveSummary.value = live;
    reading.value = !!live.refreshing && ++asks < maxAsks;
    clearTimeout(askTimer);
    if (reading.value) {
      askTimer = setTimeout(() => loadCounts(true), 2000);
    } else if (again) {
      load();
      refreshKey.value++;
    }
  } catch {
    // the table's own load reports errors
    reading.value = false;
  } finally {
    countsLoaded.value = true;
  }
}

function changePage({ current }) {
  page.value = current;
}

function filterRating(rating) {
  tab.value = "findings";
  filter.rating = filter.rating === rating ? "" : rating;
}

async function scan(withLogin) {
  const params = loginParams(withLogin);

  if (withLogin && !params.login) {
    message.warning(t("mondoo.login.incomplete"));
    return;
  }
  scanning.value = true;
  try {
    await invoke("scan", params);
    askLogin.value = false;
    login.value = emptyLogin();
    message.success(t("mondoo.scan started"));
    loadCounts();
    refreshKey.value++;
  } catch (error) {
    message.error(error.response?.data?.message ?? error.message ?? error);
  } finally {
    scanning.value = false;
  }
}

watch(tab, () => {
  if (page.value !== 1) page.value = 1;
  else load();
});
watch(page, load);
onMounted(() => loadCounts());
</script>

<script>
export default { name: "MondooDraw" };
</script>

<style scoped>
.mondoo {
  width: 100%;
}

.mondoo__alert {
  margin-bottom: 12px;
}

.mondoo__alert-detail {
  margin-top: 4px;
  color: var(--gray);
  font-size: 0.8rem;
}

.hero {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: center;
  padding: 4px 0 20px;
}

.hero__grade {
  position: relative;
  flex: none;
  width: 96px;
  height: 96px;
}

.hero__ring {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.hero__ring-track,
.hero__ring-value {
  fill: none;
  stroke-width: 7;
}

.hero__ring-track {
  stroke: var(--border_color, #ececec);
}

.hero__ring-value {
  stroke: var(--grade-color);
  stroke-linecap: round;
  transition: stroke-dasharray 0.4s;
}

.hero__letter {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2.4rem;
  font-weight: 800;
  color: var(--grade-color);
}

.hero__main {
  flex: 1 1 240px;
  min-width: 0;
}

.hero__kind {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  color: var(--gray);
  font-size: 0.9rem;
}

.hero__status {
  margin: 0;
  font-size: 0.75rem;
}

.hero__title {
  margin: 2px 0;
  font-size: 1.6rem;
  font-weight: 700;
  line-height: 1.25;
  word-break: break-all;
}

.hero__verdict {
  font-weight: 600;
}

.hero__score {
  color: var(--gray);
  font-weight: 400;
}

.hero__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 6px;
  color: var(--gray);
  font-size: 0.9rem;
}

.hero__fresh {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  color: var(--gray);
  font-size: 0.9rem;
}

.hero__actions {
  flex: none;
  margin-left: auto;
}

.severity {
  padding: 14px 16px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--main) 5%, transparent);
}

.severity--clean {
  display: flex;
  gap: 14px;
  align-items: center;
  background: color-mix(in srgb, var(--success, #2e7d32) 8%, transparent);
}

.severity__ok {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--success, #2e7d32);
  color: #fff;
  font-size: 1.1rem;
  font-weight: 700;
}

.severity__title {
  font-weight: 700;
}

.severity__text {
  margin-top: 4px;
  color: var(--gray);
  font-size: 0.9rem;
}

.severity__bar {
  display: flex;
  gap: 3px;
  height: 10px;
  margin: 10px 0 8px;
  overflow: hidden;
  border-radius: 5px;
}

.severity__segment {
  flex-basis: 0;
  min-width: 6px;
}

.severity__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.severity__item {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 2px 10px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.9rem;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
}

.severity__item:hover {
  background: color-mix(in srgb, var(--main) 8%, transparent);
}

.severity__item--active {
  border-color: var(--main);
  background: color-mix(in srgb, var(--main) 10%, transparent);
}

.severity__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.mondoo__toolbar {
  margin: 20px 0 10px;
}

.mondoo__heading {
  margin: 24px 0 10px;
  font-size: 1.1rem;
  font-weight: 700;
}

.mondoo__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.mondoo__search {
  flex: 1 1 220px;
}

.mondoo__select {
  flex: 0 1 190px;
  min-width: 150px;
}

.mondoo__empty {
  margin-top: 24px;
}
</style>

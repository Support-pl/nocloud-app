<template>
  <!-- The account has a scan of this domain or server: what it found. -->
  <router-link
    v-if="scan"
    class="security"
    :class="`security--${mode}`"
    :to="{ name: 'service', params: { id: scan.uuid } }"
  >
    <div class="security__ring">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle class="security__track" cx="32" cy="32" r="28" />
        <circle
          v-if="mode === 'result' || mode === 'clean'"
          class="security__arc"
          cx="32"
          cy="32"
          r="28"
          :stroke="ringColor"
          :stroke-dasharray="`${ringLength} 176`"
        />
      </svg>
      <span v-if="mode === 'pending'" class="security__spinner" />
      <check-icon v-else-if="mode === 'clean'" class="security__check" />
      <span v-else class="security__grade" :style="{ color: ringColor }">
        {{ grade?.grade ?? "–" }}
      </span>
    </div>

    <div class="security__body">
      <div class="security__eyebrow">
        {{ $t(server ? "mondoo.card.server" : "mondoo.card.domain") }}
        <template v-if="!server && scanDomain && scanDomain !== host">· {{ scanDomain }}</template>
        <template v-if="summary.synced_at">
          · {{ $t("mondoo.card.checked", { date: dateTime(+summary.synced_at, $i18n.locale) }) }}
        </template>
        <template v-if="reading">· {{ $t("mondoo.card.updating") }}</template>
      </div>

      <template v-if="mode === 'pending'">
        <div class="security__headline">{{ $t("mondoo.badge.pending") }}</div>
        <div class="security__text">{{ $t("mondoo.card.pending text") }}</div>
      </template>

      <template v-else-if="mode === 'empty'">
        <div class="security__headline">{{ $t("mondoo.no results") }}</div>
        <div class="security__text">{{ $t("mondoo.no results text") }}</div>
      </template>

      <template v-else-if="mode === 'clean'">
        <div class="security__headline">{{ $t("mondoo.no open findings") }}</div>
        <div class="security__text">
          {{ $t(server ? "mondoo.card.clean server" : "mondoo.card.clean domain") }}
        </div>
      </template>

      <template v-else>
        <div class="security__headline">
          {{ verdict }}
          <span v-if="grade?.score != null" class="security__score">
            {{ $t("mondoo.score", { n: grade.score }) }}
          </span>
        </div>

        <div class="security__bar">
          <span
            v-for="part in counts"
            :key="part.key"
            :style="{ flexGrow: part.count, background: part.color }"
          />
        </div>
        <div class="security__legend">
          <span v-for="part in counts" :key="part.key" class="security__count">
            <span class="security__dot" :style="{ background: part.color }" />
            {{ $t(`mondoo.rating.${part.key}`) }}: {{ part.count }}
          </span>
        </div>

        <div v-if="worst" class="security__text">
          {{ $t(`mondoo.card.explain.${worst}`) }}
        </div>
        <ul v-if="top.length" class="security__top">
          <li v-for="item in top" :key="item.mrn ?? item.title">
            <span class="security__dot" :style="{ background: ratingColor(item.rating) }" />
            <span class="security__top-title">{{ item.title }}</span>
          </li>
        </ul>

        <div v-if="state === 'SUSPENDED'" class="security__note">
          {{ $t("mondoo.badge.suspended") }}
        </div>
      </template>

      <!-- An unpaid invoice for the check: pay it here, without the link. -->
      <div v-if="unpaidInvoice" class="security__note">
        {{ $t("mondoo.card.unpaid") }}
      </div>

      <div class="security__actions">
        <button
          v-if="unpaidInvoice"
          type="button"
          class="security__pay"
          @click.prevent.stop="payInvoice"
        >
          {{ $t("mondoo.pay") }}
        </button>
        <!-- The whole card is the link; this only says so. -->
        <span class="security__cta">{{ $t("mondoo.card.open") }} →</span>
      </div>
    </div>
  </router-link>

  <!-- No scan yet: what one would show, as an example, and the way to order it. -->
  <router-link
    v-else-if="canOrder"
    class="security security--offer"
    :to="{ name: 'service-mondoo', query: server ? { instance: server } : { domain: host } }"
  >
    <div class="offer__icon"><warning-icon /></div>

    <div class="security__body">
      <div class="offer__eyebrow">
        <span class="security__flag">{{ $t("mondoo.card.unchecked") }}</span>
        <span>{{ $t(server ? "mondoo.card.server" : "mondoo.card.domain") }}</span>
      </div>
      <div class="offer__headline">
        {{ $t(server ? "mondoo.card.offer server" : "mondoo.card.offer domain") }}
      </div>
      <div class="offer__text">
        {{ $t(server ? "mondoo.card.offer server text" : "mondoo.card.offer domain text") }}
      </div>
      <ul class="security__threats">
        <li v-for="n in 3" :key="n">
          {{ $t(`mondoo.card.threat.${server ? "server" : "domain"}.${n}`) }}
        </li>
      </ul>
    </div>

    <a-button type="primary" danger size="large" class="offer__button">
      {{ $t("mondoo.card.offer button") }}
    </a-button>
  </router-link>
</template>

<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import api from "@/api.js";
import { useInstancesStore } from "@/stores/instances.js";
import { useSpStore } from "@/stores/sp.js";
import { useAuthStore } from "@/stores/auth.js";
import { useInvoicesStore } from "@/stores/invoices.js";
import { GetInvoicesRequest } from "nocloud-proto/proto/es/billing/billing_pb";
import {
  cleanDomains,
  covers as coversDomain,
  dateTime,
  gradeColor,
  mondooShowcase,
  ratingColor,
  ratings,
  scanFor,
  scannable,
  serverScan,
} from "./shared.js";

// The security of a domain or a server, for the pages of the services on it
// (hosting, SSL, a domain, a VDS): what its Mondoo scan found, or, when it
// has none, an example of what a scan shows and the way to order one. The
// full report is the scan's own page. Domain scans are matched by name: a
// scan of example.com covers shop.example.com too, since it finds and checks
// subdomains. A server's scan is the one ordered for that server.
const warningIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/WarningFilled")
);
const checkIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/CheckOutlined")
);

const props = defineProps({
  domain: { type: String, default: "" },
  server: { type: String, default: "" },
});

const { t } = useI18n();
const spStore = useSpStore();
const { instances } = storeToRefs(useInstancesStore());
const { servicesProviders, showcases } = storeToRefs(spStore);

const host = computed(() => cleanDomains([props.domain])[0] ?? "");

const covers = (scanned) => coversDomain(host.value, scanned);
const scan = computed(() =>
  props.server
    ? serverScan(instances.value, props.server)
    : scanFor(instances.value, props.domain)
);

const scanDomain = computed(() =>
  props.server
    ? ""
    : cleanDomains(scan.value?.config?.domains).find(covers) ?? ""
);
const state = computed(() => scan.value?.state?.state);
// The driver's live summary once it comes: the copy in the instance's data
// can be older than what the driver has now.
const liveSummary = ref(null);
const summary = computed(
  () => liveSummary.value ?? scan.value?.data?.summary ?? {}
);
// What a scan changed in the findings is read when somebody looks, and a
// view waits a few seconds for it. A read that takes longer goes on behind
// the answer, which says so (refreshing): ask again until it is through.
const reading = ref(false);
// An ask waits up to 10 seconds on the other side, so this is a few minutes.
const maxAsks = 12;
let asks = 0;
let askTimer;
let unmounted = false;
async function loadSummary(again = false) {
  clearTimeout(askTimer);
  const uuid = scan.value?.uuid;
  if (!again) {
    liveSummary.value = null;
    // Until the live summary comes, the copy in the instance's data tells
    // whether there is anything to read.
    reading.value = !!uuid && +scan.value?.data?.summary?.stale_assets > 0;
    asks = 0;
  }
  if (!uuid) return;
  try {
    const { meta } = await api.instances.action({ uuid, action: "summary" });
    if (unmounted || uuid !== scan.value?.uuid) return;
    liveSummary.value = meta ?? null;
    reading.value = !!meta?.refreshing && ++asks < maxAsks;
    clearTimeout(askTimer);
    if (reading.value) {
      askTimer = setTimeout(() => loadSummary(true), 2000);
    } else if (again) {
      loadTop();
    }
  } catch {
    // the copy in the instance's data will do
    reading.value = false;
  }
}
watch(() => scan.value?.uuid, () => loadSummary(), { immediate: true });

// The check's latest invoice, when it is waiting for payment: after the trial
// the subscription bills itself, and the card offers to pay right here.
const authStore = useAuthStore();
const invoicesStore = useInvoicesStore();
const unpaidInvoice = ref(null);
async function loadInvoice() {
  const uuid = scan.value?.uuid;
  unpaidInvoice.value = null;
  if (!uuid || !authStore.can("invoice")) return;
  try {
    const invoices = await invoicesStore.invoicesApi.getInvoices(
      GetInvoicesRequest.fromJson({
        page: 1,
        limit: 1,
        sort: "DESC",
        field: "created",
        filters: { instances: [uuid] },
      })
    );
    const last = invoices.toJson().pool?.[0];
    if (uuid === scan.value?.uuid && last?.status === "UNPAID") {
      unpaidInvoice.value = last;
    }
  } catch {
    // no invoice to offer
  }
}
watch(() => scan.value?.uuid, loadInvoice, { immediate: true });
async function payInvoice() {
  const link = await invoicesStore.getPaymentLink(unpaidInvoice.value.uuid);
  window.open(link, "_blank");
}
onBeforeUnmount(() => {
  unmounted = true;
  clearTimeout(askTimer);
});

const grade = computed(() => {
  if (summary.value.grade) {
    return { grade: summary.value.grade, score: summary.value.score };
  }
  const namespaces = summary.value.namespaces ?? [];

  return (
    namespaces.find((ns) => ns.name === scanDomain.value && ns.grade) ??
    [...namespaces]
      .filter((ns) => ns.grade)
      .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0]
  );
});

const counts = computed(() => {
  const byRating = summary.value.findings_by_rating ?? {};

  return ratings
    .filter(({ key }) => key !== "NONE" && +byRating[key] > 0)
    .map((rating) => ({ ...rating, count: +byRating[rating.key] }));
});
const worst = computed(() => counts.value[0]?.key);

const mode = computed(() => {
  if (!summary.value.synced_at) return state.value === "SUSPENDED" ? "result" : "pending";
  if (counts.value.length) return "result";
  // Synced with nothing back (no hosts, no domains) is not "all clear".
  const found = (summary.value.assets ?? 0) > 0 || (summary.value.namespaces?.length ?? 0) > 0;
  return found ? "clean" : "empty";
});

const letter = computed(() => String(grade.value?.grade ?? "").charAt(0).toUpperCase());
const verdict = computed(() =>
  letter.value ? t(`mondoo.verdict.${letter.value}`) : t("mondoo.card.found")
);
const ringColor = computed(() =>
  mode.value === "clean" ? gradeColor("A") : gradeColor(grade.value?.grade)
);
// 176 is the ring's length (2π·28).
const ringLength = computed(() => {
  if (mode.value === "clean") return 176;
  const score = Math.max(0, Math.min(100, +grade.value?.score || 0));
  return (score / 100) * 176;
});

// The few findings that matter most, to name them on the spot.
const top = ref([]);
async function loadTop() {
  top.value = [];
  if (!scan.value?.uuid || mode.value !== "result") return;
  try {
    const { meta = {} } = await api.instances.action({
      uuid: scan.value.uuid,
      action: "finding_groups",
      params: { limit: 3, offset: 0 },
    });
    top.value = meta.items ?? [];
  } catch {
    // the names are a nicety: the counts above say enough
  }
}
watch(() => [scan.value?.uuid, summary.value.synced_at], loadTop, { immediate: true });


// Offer a scan only to accounts that see a Mondoo showcase: in beta that is
// the testers. Showcases are loaded for the whole app, providers are not.
onMounted(() => {
  if (!scan.value && !servicesProviders.value.length && !spStore.isLoading) {
    spStore.fetch().catch(() => {});
  }
});
const canOrder = computed(
  () =>
    (props.server
      ? !!instances.value?.find((inst) => inst.uuid === props.server && scannable(inst))
      : !!host.value) &&
    !!mondooShowcase(showcases.value, servicesProviders.value)
);
</script>

<script>
export default { name: "MondooBadge" };
</script>

<style scoped>
.security {
  display: flex;
  gap: 18px;
  align-items: flex-start;
  margin: 12px 0 16px;
  padding: 16px 18px;
  border-radius: 16px;
  background: linear-gradient(
    120deg,
    color-mix(in srgb, var(--main) 7%, transparent),
    color-mix(in srgb, var(--main) 2%, transparent)
  );
  color: inherit;
  transition: background 0.2s, box-shadow 0.2s;
}

.security:hover {
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.06);
  color: inherit;
}

/* No scan yet: a plain banner with a red accent, its button on the right,
   or under the text where the page around it is narrow. */
.security--offer {
  --alarm: #e5383b;
  container-type: inline-size;
  flex-wrap: wrap;
  align-items: center;
  border: 1px solid color-mix(in srgb, var(--alarm) 22%, transparent);
  border-left: 4px solid var(--alarm);
  background: color-mix(in srgb, var(--alarm) 5%, var(--bright_font, #fff));
}

.security--offer:hover {
  box-shadow: 0 4px 18px color-mix(in srgb, var(--alarm) 16%, transparent);
}

.offer__icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  align-self: flex-start;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--alarm) 12%, transparent);
  color: var(--alarm);
  font-size: 24px;
}

.security--offer .security__body {
  flex: 1 1 300px;
}

.offer__eyebrow {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: center;
  color: var(--gray);
  font-size: 0.8rem;
}

.offer__headline {
  margin-top: 4px;
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1.3;
}

.offer__text {
  margin-top: 2px;
  font-size: 0.88rem;
  opacity: 0.8;
}

.security--offer .security__threats {
  margin-top: 8px;
}

.offer__button {
  flex: none;
  margin-left: auto;
}

@container (max-width: 600px) {
  .offer__button {
    width: 100%;
  }
}

.security__flag {
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--alarm);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.security__threats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.security__threats li {
  padding: 2px 10px 2px 8px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--alarm) 10%, transparent);
  color: var(--alarm);
  font-size: 0.8rem;
  font-weight: 500;
}

.security__threats li::before {
  content: "⚠ ";
}


.security__ring {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
}

.security__ring svg {
  position: absolute;
  inset: 0;
  transform: rotate(-90deg);
}

.security__track,
.security__arc {
  fill: none;
  stroke-width: 6;
}

.security__track {
  stroke: color-mix(in srgb, var(--main) 12%, transparent);
}

.security__track--dashed {
  stroke: color-mix(in srgb, var(--main) 45%, transparent);
  stroke-dasharray: 6 5;
  stroke-width: 3;
}

.security__arc {
  stroke-linecap: round;
  transition: stroke-dasharray 0.6s ease;
}

.security__grade {
  font-size: 1.5rem;
  font-weight: 800;
}

.security__grade--unknown {
  color: var(--main);
}

.security__check {
  color: v-bind("ringColor");
  font-size: 1.5rem;
}

.security__spinner {
  width: 26px;
  height: 26px;
  border: 3px solid color-mix(in srgb, var(--main) 20%, transparent);
  border-top-color: var(--main);
  border-radius: 50%;
  animation: security-spin 0.9s linear infinite;
}

@keyframes security-spin {
  to {
    transform: rotate(360deg);
  }
}

.security__body {
  flex: 1;
  min-width: 0;
}

.security__eyebrow {
  color: var(--gray);
  font-size: 0.8rem;
  letter-spacing: 0.02em;
}

.security__headline {
  margin-top: 1px;
  font-size: 1.1rem;
  font-weight: 700;
}

.security__score {
  margin-left: 6px;
  color: var(--gray);
  font-size: 0.9rem;
  font-weight: 400;
}

.security__text {
  margin-top: 4px;
  color: var(--gray);
  font-size: 0.9rem;
}

.security__bar {
  display: flex;
  gap: 3px;
  height: 8px;
  margin: 10px 0 6px;
  overflow: hidden;
  border-radius: 4px;
}

.security__bar span {
  flex-basis: 0;
}

.security__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: 0.85rem;
}

.security__count {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}

.security__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.security__top {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-size: 0.88rem;
}

.security__top li {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.security__top-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.security__note {
  margin-top: 6px;
  color: var(--err);
  font-size: 0.85rem;
}






.security__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.security__pay {
  padding: 5px 16px;
  border: 0;
  border-radius: 8px;
  background: var(--err);
  color: #fff;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}

.security__pay:hover {
  filter: brightness(1.08);
}

.security__cta {
  display: inline-block;
  padding: 5px 16px;
  border-radius: 8px;
  background: var(--main);
  color: #fff;
  font-weight: 500;
  white-space: nowrap;
  transition: filter 0.2s;
}

.security:hover .security__cta {
  filter: brightness(1.08);
}

.security__button {
  flex: none;
  align-self: center;
}


@media (max-width: 576px) {
  .security {
    flex-wrap: wrap;
  }

  .security__cta,
  .security__button {
    width: 100%;
    text-align: center;
  }
}
</style>

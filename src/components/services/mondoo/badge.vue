<template>
  <router-link
    v-if="scan"
    class="mondoo-badge"
    :to="{ name: 'service', params: { id: scan.uuid } }"
  >
    <div class="mondoo-badge__grade" :style="{ color: gradeColor(grade?.grade), borderColor: gradeColor(grade?.grade) }">
      {{ grade?.grade ?? "–" }}
    </div>

    <div class="mondoo-badge__main">
      <div class="mondoo-badge__title">
        {{ $t("mondoo.badge.title") }}
        <span v-if="scanDomain !== host" class="mondoo-badge__domain">{{ scanDomain }}</span>
      </div>
      <div class="mondoo-badge__line">
        <template v-if="state === 'SUSPENDED'">{{ $t("mondoo.badge.suspended") }}</template>
        <template v-else-if="!summary.synced_at">{{ $t("mondoo.badge.pending") }}</template>
        <template v-else-if="!serious.length">{{ $t("mondoo.no open findings") }}</template>
        <template v-else>
          <span v-for="item in serious" :key="item.key" class="mondoo-badge__count">
            <span class="mondoo-badge__dot" :style="{ background: item.color }" />
            {{ $t(`mondoo.rating.${item.key}`) }}: {{ item.count }}
          </span>
        </template>
        <span v-if="summary.synced_at" class="mondoo-badge__date">
          · {{ shortDate(+summary.synced_at, $i18n.locale) }}
        </span>
      </div>
    </div>

    <span class="mondoo-badge__open">{{ $t("mondoo.badge.open") }} →</span>
  </router-link>

  <router-link
    v-else-if="canOrder"
    class="mondoo-badge mondoo-badge--offer"
    :to="{ name: 'service-mondoo', query: { domain: host } }"
  >
    <div class="mondoo-badge__shield"><shield-icon /></div>
    <div class="mondoo-badge__main">
      <div class="mondoo-badge__title">{{ $t("mondoo.badge.offer") }}</div>
      <div class="mondoo-badge__line">{{ $t("mondoo.badge.offer hint") }}</div>
    </div>
    <a-button type="primary" ghost class="mondoo-badge__button">
      {{ $t("mondoo.badge.offer button") }}
    </a-button>
  </router-link>
</template>

<script setup>
import { computed, defineAsyncComponent, onMounted } from "vue";
import { storeToRefs } from "pinia";
import { useInstancesStore } from "@/stores/instances.js";
import { useSpStore } from "@/stores/sp.js";
import {
  cleanDomains,
  covers as coversDomain,
  gradeColor,
  mondooShowcase,
  ratings,
  scanFor,
  shortDate,
} from "./shared.js";

// A compact view of the Mondoo scan of a domain, for the pages of services
// on that domain (hosting, SSL, the domain itself). The full report is the
// scan's own page. Scans are matched by name: a scan of example.com covers
// shop.example.com too, since it finds and checks subdomains.
const shieldIcon = defineAsyncComponent(() =>
  import("@ant-design/icons-vue/SafetyCertificateOutlined")
);

const props = defineProps({
  domain: { type: String, required: true },
});

const spStore = useSpStore();
const { instances } = storeToRefs(useInstancesStore());
const { servicesProviders, showcases } = storeToRefs(spStore);

const host = computed(() => cleanDomains([props.domain])[0] ?? "");

const covers = (scanned) => coversDomain(host.value, scanned);
const scan = computed(() => scanFor(instances.value, props.domain));

const scanDomain = computed(
  () => cleanDomains(scan.value?.config?.domains).find(covers) ?? ""
);
const state = computed(() => scan.value?.state?.state);
const summary = computed(() => scan.value?.data?.summary ?? {});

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

// Only what needs attention: critical and high, else medium.
const serious = computed(() => {
  const counts = summary.value.findings_by_rating ?? {};
  const pick = (keys) =>
    ratings
      .filter(({ key }) => keys.includes(key) && +counts[key] > 0)
      .map((rating) => ({ ...rating, count: +counts[rating.key] }));
  const top = pick(["CRITICAL", "HIGH"]);

  return top.length ? top : pick(["MEDIUM"]);
});

// Offer a scan only to accounts that see a Mondoo showcase: in beta that is
// the testers. Showcases are loaded for the whole app, providers are not.
onMounted(() => {
  if (!scan.value && !servicesProviders.value.length && !spStore.isLoading) {
    spStore.fetch().catch(() => {});
  }
});
const canOrder = computed(
  () => !!host.value && !!mondooShowcase(showcases.value, servicesProviders.value)
);
</script>

<script>
export default { name: "MondooBadge" };
</script>

<style scoped>
.mondoo-badge {
  display: flex;
  gap: 14px;
  align-items: center;
  margin: 16px 0 0;
  padding: 12px 16px;
  border: 1px solid var(--border_color, #e5e5e5);
  border-radius: 12px;
  color: inherit;
  transition: border-color 0.2s, box-shadow 0.2s;
}

.mondoo-badge:hover {
  border-color: var(--main);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
  color: inherit;
}

.mondoo-badge--offer {
  border-color: color-mix(in srgb, var(--main) 25%, transparent);
  background: color-mix(in srgb, var(--main) 5%, transparent);
}

.mondoo-badge__shield {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--main) 12%, transparent);
  color: var(--main);
  font-size: 22px;
}

.mondoo-badge__button {
  flex: none;
}

.mondoo-badge__grade {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 3px solid;
  border-radius: 50%;
  font-size: 1.3rem;
  font-weight: 800;
}

.mondoo-badge__main {
  flex: 1;
  min-width: 0;
}

.mondoo-badge__title {
  font-weight: 600;
}

.mondoo-badge__domain {
  margin-left: 6px;
  color: var(--gray);
  font-weight: 400;
}

.mondoo-badge__line {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  color: var(--gray);
  font-size: 0.9rem;
}

.mondoo-badge__count {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: var(--main_font, inherit);
}

.mondoo-badge__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.mondoo-badge__open {
  flex: none;
  color: var(--main);
  white-space: nowrap;
}

@media (max-width: 576px) {
  .mondoo-badge__open,
  .mondoo-badge__button {
    display: none;
  }
}
</style>

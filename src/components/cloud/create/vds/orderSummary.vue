<template>
  <aside class="vds-summary vds-card">
    <h3 class="vds-summary__title">{{ $t("calculator.vds.summary.title") }}</h3>

    <dl class="vds-summary__list">
      <template v-for="row of rows" :key="row.key">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </template>
    </dl>

    <div v-if="store.periods.length > 0" class="vds-summary__period">
      <period-switch />
    </div>

    <div class="vds-summary__lines" :class="{ 'vds-summary__lines--loading': store.priceLoading }">
      <template v-if="lines.length > 0 && !store.priceLoading && !isPreview">
        <div v-for="line of lines" :key="line.key" class="vds-summary__line">
          <span class="vds-summary__line-label">{{ line.label }}</span>
          <span class="vds-summary__line-amount">{{ line.amount }} {{ store.currency.title }}</span>
        </div>
      </template>
    </div>

    <promocode-menu
      v-if="store.plan"
      class="vds-summary__promo"
      :is-flavors-loading="store.status.plans.state === 'loading'"
      :plan-id="store.selection.planId"
      :applyed-promocode="store.ui.promocode"
      @update:promocode="store.setPromocode"
    />

    <div v-if="discount && !isPreview" class="vds-summary__line vds-summary__line--discount">
      <span>{{ $t("calculator.vds.summary.discount") }}</span>
      <span>-{{ discount }} {{ store.currency.title }}</span>
    </div>
    <div v-if="installation && !isPreview" class="vds-summary__line">
      <span>{{ capitalize($t("calculator.vds.summary.installation")) }}</span>
      <span>{{ installation }} {{ store.currency.title }}</span>
    </div>

    <div class="vds-summary__total">
      <span>{{ $t("calculator.vds.total") }}</span>
      <price-total class="vds-summary__total-value" />
    </div>
    <div v-if="periodText && !isPreview" class="vds-summary__period-text vds-muted">{{ periodText }}</div>
  </aside>
</template>

<script setup>
import { capitalize, computed } from "vue";
import { useI18n } from "vue-i18n";
import promocodeMenu from "@/components/ui/promocode-menu.vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { formatPrice } from "@/calculator/vds/lib.js";
import { formatSize } from "@/calculator/vds/view.js";
import periodSwitch from "./periodSwitch.vue";
import priceTotal from "./priceTotal.vue";

const store = useVdsOrderStore();
const { t } = useI18n();

const isPreview = computed(() => store.step === "location" && store.steps.length > 1);
const money = (value) => formatPrice(value, store.ctx.currency);

const rows = computed(() => {
  const sel = store.selection;
  const list = [];

  if (store.core.location) list.push({ key: "location", label: t("calculator.vds.steps.location"), value: store.core.location.title });
  if (store.plan && store.resolved) {
    const { cpu, disk } = sel.resources;

    list.push({ key: "plan", label: t("calculator.vds.steps.plan"), value: sel.productSize || store.resolved.product.title });
    list.push({
      key: "resources",
      label: t("calculator.vds.summary.resources"),
      value: [`${cpu} ${sel.highCPU ? "hCPU" : "vCPU"}`, `${+(+sel.resources.ram).toFixed(2)} GB RAM`, disk.size ? `${formatSize(disk.size)} ${disk.type}` : ""]
        .filter(Boolean)
        .join(" · "),
    });
  }
  if (sel.os.name) list.push({ key: "os", label: t("calculator.vds.steps.os"), value: sel.os.name.replace(/_/g, " ") });

  return list;
});

const price = computed(() => store.price);
const lines = computed(() =>
  (price.value?.lines ?? [])
    .filter(({ key }) => key !== "installation")
    .map(({ key, label, amount, unpriced }) => ({
      key,
      label: label === "plan" ? store.selection.productSize : label,
      amount: unpriced ? "-" : money(amount),
    })),
);
const installation = computed(() => (price.value?.installation ? money(price.value.installation) : ""));
const discount = computed(() => (price.value?.discount > 0 && !store.priceLoading ? money(price.value.discount) : ""));
const periodText = computed(() => {
  const period = store.periods.find(({ value }) => value === store.selection.period);

  return period ? `${t("calculator.vds.summary.recurring")}: ${money(price.value?.periodic ?? 0)} ${store.currency.title} / ${t(`calculator.vds.periods.${period.value}`)}` : "";
});
</script>

<style scoped>
.vds-summary {
  padding: 16px;
}

.vds-summary__title {
  margin: 0 0 10px;
  font-size: 1.2rem;
  color: inherit;
}

.vds-summary__list {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 12px;
  margin: 0 0 12px;
  font-size: 0.95rem;
}

.vds-summary__list dt {
  opacity: 0.7;
}

.vds-summary__list dd {
  margin: 0;
  text-align: right;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.vds-summary__period {
  margin-bottom: 12px;
}

.vds-summary__lines {
  min-height: 24px;
  margin-bottom: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border_color);
}

.vds-summary__line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.95rem;
}

.vds-summary__line-label {
  min-width: 0;
  overflow-wrap: anywhere;
}

.vds-summary__line-amount {
  white-space: nowrap;
}

.vds-summary__line--discount {
  color: var(--success, var(--main));
}

.vds-summary__promo {
  margin: 8px 0;
}

.vds-summary__promo :deep(.ant-row) {
  font-size: 1rem !important;
  margin-top: 0 !important;
}

.vds-summary__total {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border_color);
  font-size: 1.2rem;
  font-weight: 700;
}

.vds-summary__total-value {
  font-size: 1.4rem;
  justify-content: flex-end;
}

.vds-summary__period-text {
  margin-top: 4px;
  text-align: right;
  font-size: 0.85rem;
}
</style>

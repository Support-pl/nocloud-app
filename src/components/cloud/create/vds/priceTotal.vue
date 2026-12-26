<template>
  <span class="vds-total" :class="{ 'vds-total--loading': store.priceLoading }">
    <a-spin v-if="store.priceLoading" size="small" />
    <template v-else-if="amounts">
      <span v-if="amounts.from" class="vds-total__from">{{ capitalize($t("calculator.vds.from")) }}</span>
      <s v-if="amounts.old" class="vds-total__old">{{ amounts.old }} {{ store.currency.title }}</s>
      <span>{{ amounts.value }} {{ store.currency.title }}</span>
    </template>
    <span v-else>-</span>
  </span>
</template>

<script setup>
import { capitalize, computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { formatPrice } from "@/calculator/vds/lib.js";

// the total of the order; while a price input is loading a spinner stands in, never the old number
const store = useVdsOrderStore();
const amounts = computed(() => {
  const currency = store.ctx.currency;

  if (store.step === "location" && store.steps.length > 1 && store.previewPrice) {
    return { from: true, value: formatPrice(store.previewPrice.total, currency) };
  }
  const price = store.price;

  if (!price || !store.resolved) return null;
  const value = formatPrice(price.totalWithPromo, currency);
  const old = price.discount > 0 ? formatPrice(price.total, currency) : "";

  return { from: false, value, old };
});
</script>

<style scoped>
.vds-total {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 6px;
  min-height: 1.5em;
}

.vds-total--loading {
  align-items: center;
}

.vds-total__old {
  opacity: 0.6;
}

.vds-total__from {
  font-size: 0.8em;
  opacity: 0.7;
}
</style>

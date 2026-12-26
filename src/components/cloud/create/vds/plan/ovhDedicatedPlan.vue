<template>
  <div>
    <div v-if="catalog.length > 0" class="vds-tiles">
      <button
        v-for="item of catalog"
        :key="item.value"
        type="button"
        class="vds-tile"
        :class="{ 'vds-tile--active': item.value === store.selection.config.planCode }"
        @click="store.setPlanCode(item.value)"
      >
        <span class="vds-tile__title">{{ item.title }}</span>
        <span class="vds-tile__meta">CPU: {{ item.resources.cpu ?? "?" }}</span>
      </button>
    </div>
    <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.emptyPlans')" />

    <div v-if="options.ram.length > 0" class="vds-row vds-dedicated__row">
      <span class="vds-row__label">RAM:</span>
      <a-select
        class="vds-row__control"
        :value="store.selection.resources.ram"
        :options="options.ram.map(({ value, label }) => ({ value, label }))"
        @change="(value) => store.setResources({ ram: value })"
      />
    </div>
    <div v-if="options.disk.length > 0" class="vds-row">
      <span class="vds-row__label">{{ $t("calculator.vds.fields.drive") }}:</span>
      <a-select
        class="vds-row__control"
        :value="store.selection.resources.disk.size / 1024"
        :options="options.disk.map(({ value, label }) => ({ value, label }))"
        @change="pickDisk"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";

const store = useVdsOrderStore();
const catalog = computed(() => store.adapter.catalog(store.ctx, store.selection));
const options = computed(() => store.adapter.resourceOptions(store.ctx, store.selection));

function pickDisk(value) {
  const item = options.value.disk.find((option) => option.value === value);

  store.setResources({ disk: { size: value * 1024, type: item?.type ?? "SSD" } });
}
</script>

<style scoped>
.vds-dedicated__row {
  margin-top: 16px;
}
</style>

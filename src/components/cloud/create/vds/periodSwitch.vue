<template>
  <a-radio-group
    v-if="periods.length > 0"
    class="vds-period"
    button-style="solid"
    :value="store.selection.period"
    :disabled="disabled"
    @update:value="store.setPeriod"
  >
    <a-radio-button v-for="period of periods" :key="period.value" :value="period.value">
      {{ capitalize($t(`calculator.vds.periods.${period.value}`)) }}
    </a-radio-button>
  </a-radio-group>
</template>

<script setup>
import { capitalize, computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";

const store = useVdsOrderStore();
const periods = computed(() => store.periods);
const disabled = computed(() => store.status.plans.state === "loading");
</script>

<style scoped>
.vds-period {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.vds-period :deep(.ant-radio-button-wrapper) {
  flex: 1 1 auto;
  min-width: 0;
  text-align: center;
  border-radius: 8px;
  border-inline-start-width: 1px;
}

.vds-period :deep(.ant-radio-button-wrapper:not(:first-child)::before) {
  content: none;
}
</style>

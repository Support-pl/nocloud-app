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
        <span class="vds-tile__meta">{{ item.resources.cpu ?? "?" }} vCPU · {{ ram(item) }} GB</span>
        <span class="vds-tile__meta">{{ diskGb(item) }} GB</span>
        <span v-if="item.resources.gpu_name" class="vds-tile__meta">
          GPU {{ item.resources.gpu_name }} (x{{ item.resources.gpu_count }})
        </span>
      </button>
    </div>
    <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.emptyPlans')" />
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";

const store = useVdsOrderStore();
const catalog = computed(() => store.adapter.catalog(store.ctx, store.selection));
const ram = (item) => +((item.resources.ram ?? 0) / 1000).toFixed(2);
const diskGb = (item) => +((item.resources.drive_size ?? 0) / 1024).toFixed(1);
</script>

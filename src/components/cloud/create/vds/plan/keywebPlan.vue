<template>
  <div>
    <div v-if="products.length > 0" class="vds-tiles">
      <button
        v-for="item of cards"
        :key="item.title"
        type="button"
        class="vds-tile"
        :class="{ 'vds-tile--active': item.title === store.selection.productSize }"
        @click="store.setProduct(item.title)"
      >
        <span class="vds-tile__title">{{ item.title }}</span>
        <span class="vds-tile__meta">{{ item.cpu }} vCPU · {{ item.ram }} GB · {{ item.disk }} GB</span>
      </button>
    </div>
    <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.emptyPlans')" />

    <editor-container
      v-if="description"
      class="vds-keyweb__description"
      :value="description"
    />
  </div>
</template>

<script setup>
import { computed } from "vue";
import { EditorContainer } from "nocloud-ui";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { productInfo } from "@/calculator/vds/view.js";

const store = useVdsOrderStore();
const products = computed(() => store.adapter.products(store.ctx, store.selection));
const cards = computed(() => products.value.map((title) => productInfo(store.ctx, store.selection, title)));
const description = computed(() => store.resolved?.product?.meta?.description ?? "");
</script>

<style scoped>
.vds-keyweb__description {
  margin-top: 14px;
}
</style>

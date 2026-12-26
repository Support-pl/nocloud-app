<template>
  <div v-if="items.length > 0" class="vds-notices">
    <a-alert
      v-for="item of items"
      :key="item.key"
      type="warning"
      show-icon
      closable
      :message="item.text"
      @close="store.dismissNotice(item.key)"
    />
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";

// what the page had to reset on this step and why (non-blocking)
const props = defineProps({ step: { type: String, required: true } });
const store = useVdsOrderStore();
const items = computed(() => store.ui.notices.filter((item) => item.step === props.step));
</script>

<style scoped>
.vds-notices {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}
</style>

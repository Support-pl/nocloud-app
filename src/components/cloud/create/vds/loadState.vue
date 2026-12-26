<template>
  <div class="vds-load" :style="{ minHeight: `${minHeight}px` }">
    <div v-if="state === 'loading'" class="vds-load__center">
      <a-spin :tip="$t('calculator.vds.loading')" />
    </div>

    <div v-else-if="state === 'error'" class="vds-load__center">
      <a-alert
        type="error"
        show-icon
        class="vds-load__alert"
        :message="$t('calculator.vds.loadError')"
        :description="error"
      >
        <template #action>
          <a-button size="small" type="primary" @click="retry">
            {{ $t("calculator.vds.retry") }}
          </a-button>
        </template>
      </a-alert>
    </div>

    <div v-else-if="state === 'empty' && emptyText" class="vds-load__center">
      <a-empty :description="emptyText" />
    </div>

    <slot v-else />
  </div>
</template>

<script setup>
// one place for "loading / failed (with Retry) / empty / content": the box keeps its height, so the page does not jump
defineProps({
  state: { type: String, default: "ready" },
  error: { type: String, default: "" },
  emptyText: { type: String, default: "" },
  minHeight: { type: Number, default: 120 },
});
const emit = defineEmits(["retry"]);

function retry() {
  emit("retry");
}
</script>

<style scoped>
.vds-load__center {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: inherit;
}

.vds-load__alert {
  width: 100%;
}
</style>

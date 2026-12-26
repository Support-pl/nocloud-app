<template>
  <div class="vds-bar">
    <div class="vds-bar__note">
      <span v-if="store.primary.reason" class="vds-bar__reason vds-error-text" role="status">
        {{ store.primary.reason }}
      </span>
      <span v-else-if="store.primary.hint" class="vds-bar__hint vds-muted" role="status">
        {{ store.primary.hint }}
      </span>
    </div>

    <div class="vds-bar__price">
      <span class="vds-bar__price-label">{{ $t("calculator.vds.total") }}</span>
      <price-total class="vds-bar__price-value" />
    </div>

    <div class="vds-bar__buttons">
      <a-button v-if="store.stepIndex > 0" class="vds-bar__back" @click="store.back()">
        {{ $t("calculator.vds.actions.back") }}
      </a-button>
      <a-button
        type="primary"
        class="vds-bar__primary"
        :disabled="store.primary.disabled"
        :loading="store.ui.submitting"
        @click="emit('primary')"
      >
        {{ store.primary.label }}
      </a-button>
    </div>
  </div>
</template>

<script setup>
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import priceTotal from "./priceTotal.vue";

const emit = defineEmits(["primary"]);
const store = useVdsOrderStore();
</script>

<style scoped>
/* desktop: a card of its own under the step; <= 991px: pinned to the bottom edge of the page scroll area,
   above the app footer (sticky, not fixed, so the footer stays reachable) */
.vds-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 14px 20px;
  border-radius: 20px;
  background-color: var(--bright_font);
  box-shadow:
    5px 8px 10px rgba(0, 0, 0, 0.08),
    0 0 12px rgba(0, 0, 0, 0.05);
}

.vds-bar__note {
  flex: 1 1 100%;
  min-height: 1.4em;
  font-size: 0.9rem;
  order: 3;
}

.vds-bar__note:not(:has(span)) {
  display: none;
}

.vds-bar__price {
  display: none;
}

.vds-bar__buttons {
  display: flex;
  gap: 8px;
  margin-left: auto;
  order: 2;
}

@media (max-width: 991px) {
  .vds-bar {
    position: sticky;
    bottom: 0;
    z-index: 30;
    flex-wrap: nowrap;
    margin: 0 -10px;
    padding: 8px 12px;
    border-radius: 0;
    border-top: 1px solid var(--border_color);
    box-shadow: 0 -4px 12px rgba(0, 0, 0, 0.12);
  }

  .vds-bar__note {
    position: absolute;
    right: 12px;
    bottom: 100%;
    left: 12px;
    flex: none;
    min-height: 0;
    padding: 0 0 4px;
    font-size: 0.8rem;
    line-height: 1.2;
    order: 0;
  }

  .vds-bar__note span {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 8px;
    background-color: var(--bright_font);
    box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.12);
  }

  .vds-bar__price {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
    line-height: 1.2;
  }

  .vds-bar__price-label {
    font-size: 0.75rem;
    opacity: 0.7;
  }

  .vds-bar__price-value {
    font-size: 1.1rem;
    font-weight: 700;
  }

  .vds-bar__buttons {
    flex: 0 0 auto;
    margin-left: 0;
  }
}
</style>

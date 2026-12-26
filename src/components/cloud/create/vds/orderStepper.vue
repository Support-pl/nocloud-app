<template>
  <nav class="vds-stepper vds-card" :aria-label="$t('calculator.vds.stepsLabel')">
    <ol class="vds-stepper__list">
      <li v-for="(item, index) of items" :key="item.step" class="vds-stepper__li">
        <button
          type="button"
          class="vds-stepper__step"
          :class="{
            'vds-stepper__step--active': item.active,
            'vds-stepper__step--done': item.reachable && !item.active,
          }"
          :disabled="!item.reachable"
          :aria-current="item.active ? 'step' : undefined"
          @click="store.goTo(item.step)"
        >
          <span class="vds-stepper__number">{{ index + 1 }}</span>
          <span class="vds-stepper__text">
            <span class="vds-stepper__title">{{ $t(`calculator.vds.steps.${item.step}`) }}</span>
            <span class="vds-stepper__value">{{ item.value }}</span>
          </span>
        </button>
      </li>
    </ol>
  </nav>
</template>

<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { canOpenStep } from "@/calculator/vds/flow.js";

const store = useVdsOrderStore();
const { t } = useI18n();

// what the customer has chosen so far, shown under the step title
function valueOf(step) {
  const sel = store.selection;

  switch (step) {
    case "location":
      return store.core.location?.title ?? "";
    case "plan":
      return store.status.plans.state === "ready" ? sel.productSize : "";
    case "os":
      return sel.os.name ? sel.os.name.replace(/_/g, " ") : "";
    case "addons":
      return sel.addons.length > 0 ? t("calculator.vds.addonsCount", { count: sel.addons.length }) : "";
    default:
      return "";
  }
}

const items = computed(() =>
  store.steps.map((step) => ({
    step,
    active: step === store.step,
    reachable: canOpenStep(store.steps, store.ui.visited, step),
    value: valueOf(step),
  })),
);
</script>

<style scoped>
.vds-stepper {
  padding: 8px;
}

.vds-stepper__list {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.vds-stepper__li {
  flex: 1 1 0;
  min-width: 0;
}

.vds-stepper__step {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
  padding: 8px 10px;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.vds-stepper__step:disabled {
  cursor: default;
  opacity: 0.5;
}

.vds-stepper__step:focus-visible {
  outline: 2px solid var(--main);
}

.vds-stepper__step--active {
  background-color: color-mix(in srgb, var(--main) 14%, var(--bright_font));
}

.vds-stepper__step--done:hover {
  background-color: color-mix(in srgb, var(--main) 8%, var(--bright_font));
}

.vds-stepper__number {
  display: inline-flex;
  flex: 0 0 28px;
  align-items: center;
  justify-content: center;
  height: 28px;
  border: 2px solid var(--main);
  border-radius: 50%;
  font-weight: 700;
  font-size: 0.9rem;
}

.vds-stepper__step--active .vds-stepper__number {
  background: var(--main);
  color: var(--gloomy_font);
}

.vds-stepper__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.vds-stepper__title {
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.vds-stepper__value {
  min-height: 1.2em;
  font-size: 0.85rem;
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 575px) {
  .vds-stepper__text {
    display: none;
  }

  .vds-stepper__step {
    justify-content: center;
  }

  .vds-stepper__step--active .vds-stepper__text {
    display: flex;
  }

  .vds-stepper__li {
    flex: 0 0 auto;
  }

  .vds-stepper__li:has(.vds-stepper__step--active) {
    flex: 1 1 0;
  }
}
</style>

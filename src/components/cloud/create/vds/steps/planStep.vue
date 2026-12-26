<template>
  <load-state
    :state="state"
    :error="store.status.plans.error"
    :empty-text="$t('calculator.vds.emptyPlans')"
    :min-height="220"
    @retry="store.retries.plans"
  >
    <div class="vds-plan__period">
      <span class="vds-plan__period-label">{{ $t("calculator.vds.fields.period") }}:</span>
      <period-switch />
    </div>
    <a-form-item
      v-if="store.shownErrors.period || store.shownErrors.productSize || store.shownErrors.planCode"
      :validate-status="'error'"
      :help="
        store.fieldError('period') || store.fieldError('productSize') || store.fieldError('planCode')
      "
    />

    <component :is="component" v-if="component" />
    <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.unsupported')" />
  </load-state>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import loadState from "../loadState.vue";
import periodSwitch from "../periodSwitch.vue";
import ionePlan from "../plan/ionePlan.vue";
import keywebPlan from "../plan/keywebPlan.vue";
import ovhCloudPlan from "../plan/ovhCloudPlan.vue";
import ovhDedicatedPlan from "../plan/ovhDedicatedPlan.vue";
import ovhVpsPlan from "../plan/ovhVpsPlan.vue";

// the plan step of every provider: the registry of the page components mirrors the adapter registry
const COMPONENTS = {
  ione: ionePlan,
  keyweb: keywebPlan,
  "ovh vps": ovhVpsPlan,
  "ovh cloud": ovhCloudPlan,
  "ovh dedicated": ovhDedicatedPlan,
};

const store = useVdsOrderStore();
const component = computed(() => COMPONENTS[store.adapter?.type] ?? null);
const state = computed(() => {
  const value = store.status.plans.state;

  if (value === "ready" && !store.adapter) return "loading";
  return value === "idle" ? "loading" : value;
});
</script>

<style scoped>
.vds-plan__period {
  display: none;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.vds-plan__period-label {
  font-weight: 600;
}

@media (max-width: 768px) {
  .vds-plan__period {
    display: flex;
    flex-wrap: wrap;
  }
}
</style>

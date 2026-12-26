<template>
  <div class="vds-location">
    <a-form layout="vertical" class="vds-location__selects">
      <a-form-item :label="$t('calculator.vds.fields.showcase')" class="vds-location__select">
        <a-select
          :value="store.selection.showcaseId"
          :placeholder="$t('calculator.vds.selectShowcase')"
          :options="showcaseOptions"
          @change="store.setShowcase"
        />
      </a-form-item>

      <a-form-item
        :label="$t('calculator.vds.fields.locationId')"
        class="vds-location__select"
        :validate-status="store.fieldStatus('locationId')"
        :help="store.fieldError('locationId')"
      >
        <a-select
          :value="store.selection.locationId || undefined"
          :placeholder="$t('calculator.vds.selectLocation')"
          :options="locationOptions"
          @change="pick"
        />
      </a-form-item>
    </a-form>

    <div class="vds-location__map">
      <nc-map
        :value="store.selection.locationId"
        :markers="store.core.locations"
        :marker-color="store.core.provider?.meta?.markerColor"
        :marker-url="store.core.provider?.meta?.markerUrl"
        @input="pick"
      />
    </div>

    <load-state
      v-if="store.selection.locationId"
      class="vds-location__status"
      :state="plansState"
      :error="store.status.plans.error"
      :empty-text="$t('calculator.vds.emptyPlans')"
      :min-height="48"
      @retry="store.retries.plans"
    >
      <editor-container v-if="store.locationDescription" :value="store.locationDescription" />
    </load-state>
    <editor-container v-else-if="store.locationDescription" :value="store.locationDescription" />
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { EditorContainer } from "nocloud-ui";

// local fork of nocloud-ui NcMap: zoom buttons/wheel were broken there
import NcMap from "@/components/ui/map.vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import loadState from "../loadState.vue";

const store = useVdsOrderStore();
const { locale } = useI18n();

const showcaseOptions = computed(() =>
  store.showcases.map((item) => ({
    value: item.uuid,
    label: item?.promo?.[locale.value]?.title ?? item?.title,
  })),
);
const locationOptions = computed(() =>
  store.core.locations.map(({ id, title }) => ({ value: id, label: title })),
);

// "empty" of the plans of a location (nothing to sell here) and "ready" with no public plan of the showcase
const plansState = computed(() => {
  const state = store.status.plans.state;

  if (state === "ready" && store.core.filteredPlans.length < 1) return "empty";
  return state === "idle" ? "ready" : state;
});

function pick(id) {
  if (id && id !== store.selection.locationId) store.setLocation(id);
}
</script>

<style scoped>
.vds-location__selects {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}

.vds-location__select {
  flex: 1 1 200px;
  min-width: 0;
}

.vds-location__map {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  margin-bottom: 12px;
}

.vds-location__map :deep(.map_ui > .map__popup) {
  color: #000;
}

.vds-location__status {
  margin-top: 8px;
}
</style>

<template>
  <load-state
    :state="state"
    :error="store.status.addons.error"
    :min-height="160"
    @retry="store.retries.addons"
  >
    <div v-if="groups.length > 0" class="vds-addons">
      <section v-for="group of groups" :key="group.name" class="vds-addons__group">
        <h4 class="vds-addons__title">{{ title(group.name) }}</h4>

        <!-- ione: every addon is a switch; addons with the same tag replace each other -->
        <template v-if="!grouped">
          <label v-for="item of group.items" :key="item.uuid" class="vds-addons__item">
            <a-checkbox :checked="selected.includes(item.uuid)" @change="toggle(item.uuid)" />
            <span class="vds-addons__text">
              <span class="vds-addons__name">{{ item.title }}</span>
              <span v-if="item.description" class="vds-addons__description" v-html="item.description" />
            </span>
            <span class="vds-addons__price">{{ priceText(item) }}</span>
          </label>
        </template>

        <!-- keyweb, ovh: one choice per group; a mandatory group has no empty choice -->
        <a-select
          v-else
          class="vds-addons__select"
          :value="current(group)"
          :options="options(group)"
          @change="(value) => choose(group, value)"
        />
      </section>
    </div>
    <a-alert v-else type="info" show-icon :message="$t('calculator.vds.noAddons')" />
  </load-state>
</template>

<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useCurrency } from "@/hooks/utils";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { addonGroupsOf } from "@/calculator/vds/view.js";
import loadState from "../loadState.vue";

const NONE = "";
const store = useVdsOrderStore();
const { t, te } = useI18n();
const { currency, formatPrice } = useCurrency();

const state = computed(() => {
  const value = store.status.addons.state;

  if (value === "ready" || value === "empty") return store.data.addonsKey === store.addonsKey ? "ready" : "loading";
  return value === "idle" ? "loading" : value;
});
const selected = computed(() => store.selection.addons);
// the adapters with `addonGroups` offer one choice per group
const grouped = computed(() => !!store.adapter?.addonGroups);
const groups = computed(() =>
  store.adapter
    ? addonGroupsOf(store.adapter, store.ctx, store.selection, store.resolved?.plan ?? store.plan, store.resolved?.product)
    : [],
);

const GROUP_TITLES = {
  backup: "calculator.addons.backup",
  snapshot: "calculator.addons.snapshot",
  disk: "calculator.addons.disk",
  storage: "calculator.addons.storage",
};
const title = (name) => {
  const key = GROUP_TITLES[name] ?? name;

  if (!name) return t("calculator.vds.steps.addons");

  return te(key) ? t(key) : name;
};

const priceText = ({ price }) =>
  Number.isFinite(price) && price !== null ? `${formatPrice(price)} ${currency.value.title}` : "-";

const isMandatory = (group) => group.items.some((item) => item.price === 0 || item.required);
const current = (group) => group.items.find(({ uuid }) => selected.value.includes(uuid))?.uuid ?? (isMandatory(group) ? group.items[0].uuid : NONE);

function options(group) {
  const list = group.items.map((item) => ({ value: item.uuid, label: `${item.title} (${priceText(item)})` }));

  return isMandatory(group) ? list : [{ value: NONE, label: t("calculator.vds.none") }, ...list];
}

function choose(group, value) {
  const ours = group.items.map(({ uuid }) => uuid);
  const rest = selected.value.filter((uuid) => !ours.includes(uuid));

  store.setAddons(value === NONE ? rest : [...rest, value]);
}

function toggle(uuid) {
  store.setAddons(store.adapter.toggleAddon(store.ctx, store.selection, uuid).addons);
}
</script>

<style scoped>
.vds-addons {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.vds-addons__title {
  margin: 0 0 8px;
  text-transform: capitalize;
  color: inherit;
}

.vds-addons__item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 6px;
  border: 1px solid var(--border_color);
  border-radius: 12px;
  cursor: pointer;
}

.vds-addons__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.vds-addons__name {
  font-weight: 700;
  overflow-wrap: anywhere;
}

.vds-addons__description {
  font-size: 0.9rem;
  opacity: 0.8;
}

.vds-addons__price {
  font-weight: 700;
  white-space: nowrap;
}

.vds-addons__select {
  width: 100%;
}
</style>

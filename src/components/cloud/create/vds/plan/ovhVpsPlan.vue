<template>
  <div>
    <div v-if="groups.length > 0" class="vds-tiles">
      <button
        v-for="item of groups"
        :key="item.group"
        type="button"
        class="vds-tile"
        :class="{ 'vds-tile--active': item.group === current?.group }"
        @click="store.setPlanCode(item.code)"
      >
        <span class="vds-tile__title">{{ item.group }}</span>
        <span v-if="item.soldOut" class="vds-tile__meta vds-error-text">
          {{ $t("calculator.vds.errors.plan.outOfStock") }}
        </span>
      </button>
    </div>
    <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.emptyPlans')" />

    <template v-if="current">
      <div v-for="row of rows" :key="row.key" class="vds-row vds-vps__row">
        <span class="vds-row__label">{{ row.label }}:</span>
        <a-radio-group
          class="vds-row__control"
          button-style="solid"
          :value="row.value"
          @update:value="row.pick"
        >
          <a-radio-button v-for="option of row.options" :key="option" :value="option">
            {{ option }} {{ row.unit }}
          </a-radio-button>
        </a-radio-group>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";

const store = useVdsOrderStore();
const adapter = computed(() => store.adapter);
const catalog = computed(() => adapter.value.catalog(store.ctx, store.selection));
const current = computed(() => adapter.value.productOfCode(store.ctx, store.selection));
const variants = computed(() => adapter.value.variants(store.ctx, store.selection));
const resources = computed(() => store.selection.resources);

// a tariff group is picked as its first plan code of this datacenter
const groups = computed(() =>
  adapter.value.products(store.ctx, store.selection).map((group) => {
    const code = catalog.value.find((item) => item.group === group)?.value;

    return { group, code, soldOut: !adapter.value.isCodeOrderable(store.ctx, code, store.selection) };
  }),
);

const inGroup = computed(() => catalog.value.filter(({ group }) => group === current.value?.group));

// picks the plan code with the wanted value of one resource, keeping the others when such a plan exists
function pick(match, keep) {
  const wanted = inGroup.value.filter(match);
  const best = wanted.find(keep) ?? wanted[0];

  if (best) store.setPlanCode(best.value);
}

const rows = computed(() => {
  const ram = resources.value.ram;
  const disk = resources.value.disk.size / 1024;
  const cpu = resources.value.cpu;
  const gb = (item, key) => item.resources[key] / 1024;

  return [
    {
      key: "cpu",
      label: "CPU",
      unit: "vCPU",
      options: variants.value.cpu,
      value: cpu,
      pick: (value) => pick((item) => +item.resources.cpu === value, (item) => gb(item, "ram") === ram && gb(item, "disk") === disk),
    },
    {
      key: "ram",
      label: "RAM",
      unit: "GB",
      options: variants.value.ram,
      value: ram,
      pick: (value) => pick((item) => gb(item, "ram") === value, (item) => gb(item, "disk") === disk),
    },
    {
      key: "disk",
      label: "Disk",
      unit: "GB",
      options: variants.value.disk,
      value: disk,
      pick: (value) => pick((item) => gb(item, "disk") === value, (item) => gb(item, "ram") === ram),
    },
  ].filter(({ options }) => options.length > 0);
});
</script>

<style scoped>
.vds-vps__row:first-of-type {
  margin-top: 16px;
}
</style>

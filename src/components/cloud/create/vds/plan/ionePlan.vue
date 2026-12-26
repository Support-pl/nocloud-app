<template>
  <div class="vds-ione">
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
        <span class="vds-tile__meta">{{ item.cpu }} {{ cpuUnit }} · {{ item.ram }} GB</span>
      </button>
    </div>
    <a-alert
      v-else
      type="info"
      show-icon
      class="vds-ione__custom"
      :message="$t('calculator.vds.customSizes')"
    />

    <div v-if="hasHighCPU" class="vds-row vds-ione__hcpu">
      <span class="vds-row__label">CPU:</span>
      <a-switch
        checked-children="hCPU"
        un-checked-children="CPU"
        :checked="store.selection.highCPU"
        @change="store.setHighCPU"
      />
      <a-tooltip :title="$t('calculator.vds.highCPU')">
        <question-circle-icon class="vds-ione__hint" />
      </a-tooltip>
    </div>

    <div v-if="products.length === 0" class="vds-row">
      <span class="vds-row__label">CPU:</span>
      <a-input-number
        class="vds-row__control"
        :value="resources.cpu"
        :min="1"
        :max="32"
        @change="(value) => store.setResources({ cpu: value ?? 1 })"
      />
    </div>
    <div v-if="products.length === 0" class="vds-row">
      <span class="vds-row__label">RAM:</span>
      <a-input-number
        class="vds-row__control"
        :value="resources.ram"
        :min="1"
        :max="64"
        @change="(value) => store.setResources({ ram: value ?? 1 })"
      />
    </div>

    <div class="vds-ione__summary">
      <span>{{ resources.cpu }} {{ cpuUnit }}</span>
      <span>{{ resources.ram }} GB RAM</span>
      <span>{{ formatSize(resources.disk.size) }} {{ resources.disk.type }}</span>
    </div>

    <div v-if="driveTypes.length > 1" class="vds-row">
      <span class="vds-row__label">{{ $t("calculator.vds.fields.drive") }}:</span>
      <a-radio-group
        button-style="solid"
        :value="resources.disk.type"
        @update:value="setDiskType"
      >
        <a-radio-button v-for="type of driveTypes" :key="type" :value="type">{{ type }}</a-radio-button>
      </a-radio-group>
    </div>

    <div class="vds-row">
      <span class="vds-row__label">{{ $t("calculator.vds.fields.disk") }}:</span>
      <a-slider
        class="vds-row__control vds-ione__slider"
        :tip-formatter="null"
        :min="limits.min"
        :max="limits.max"
        :value="diskGb"
        @change="setDisk"
      />
      <a-input-number
        class="vds-ione__disk"
        :value="diskGb"
        :min="limits.min"
        :max="limits.max"
        addon-after="GB"
        @change="setDisk"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { formatSize, productInfo } from "@/calculator/vds/view.js";

const questionCircleIcon = defineAsyncComponent(() => import("@ant-design/icons-vue/QuestionCircleOutlined"));

const store = useVdsOrderStore();
const adapter = computed(() => store.adapter);
const products = computed(() => adapter.value.products(store.ctx, store.selection));
const cards = computed(() => products.value.map((title) => productInfo(store.ctx, store.selection, title)));
const hasHighCPU = computed(() => adapter.value.hasHighCPU(store.ctx));
const driveTypes = computed(() => adapter.value.driveTypes(store.ctx, store.selection));
const resources = computed(() => store.selection.resources);
const cpuUnit = computed(() => (store.selection.highCPU ? "hCPU" : "vCPU"));
const limits = computed(() => adapter.value.diskLimits(store.ctx, store.selection));
const diskGb = computed(() => Math.round(resources.value.disk.size / 1024));

function setDisk(value) {
  if (!Number.isFinite(+value)) return;
  store.setResources({ disk: { size: Math.min(Math.max(+value, limits.value.min), limits.value.max) * 1024 } });
}

// a drive of another type has other limits: the size is kept when it fits
function setDiskType(type) {
  const next = adapter.value.diskLimits(store.ctx, { ...store.selection, resources: { ...resources.value, disk: { ...resources.value.disk, type } } });
  const size = Math.min(Math.max(diskGb.value, next.min), next.max) * 1024;

  store.setResources({ disk: { type, size } });
}
</script>

<style scoped>
.vds-ione__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 14px 0;
  font-weight: 600;
}

.vds-ione__hcpu,
.vds-ione__custom {
  margin-top: 14px;
}

.vds-ione__hint {
  color: #ff9140;
}

.vds-ione__slider {
  margin: 8px 6px;
}

.vds-ione__disk {
  width: 130px;
}
</style>

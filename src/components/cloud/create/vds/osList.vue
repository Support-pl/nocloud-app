<template>
  <div class="vds-os" role="radiogroup">
    <div
      v-for="group in groups"
      :key="group.title"
      class="vds-os__item"
      :class="{
        'vds-os__item--active': active(group).image.name === selected,
        'vds-os__item--disabled': isOff(active(group).image),
      }"
      role="radio"
      :aria-checked="active(group).image.name === selected"
      tabindex="0"
      @click="select(group)"
      @keydown.enter.prevent="select(group)"
      @keydown.space.prevent="select(group)"
    >
      <div class="vds-os__head">
        <img class="vds-os__icon" :src="`/img/OS/${getImageName(group.title)}.png`" alt="" @error="onError" />
        <span class="vds-os__name">{{ group.title }}</span>
      </div>

      <select
        v-if="group.versions.length > 1"
        class="vds-os__version"
        :value="versionIndex(group)"
        @click.stop
        @keydown.stop
        @change="chooseVersion(group, $event.target.value)"
      >
        <option v-for="(item, index) in group.versions" :key="index" :value="index">
          {{ $t("calculator.vds.version") }} {{ item.version }}
        </option>
      </select>
      <div v-else-if="active(group).version" class="vds-os__version vds-os__version--static">
        {{ $t("calculator.vds.version") }} {{ active(group).version }}
      </div>

      <div class="vds-os__price">
        <template v-if="active(group).image.unavailable">
          {{ $t("calculator.vds.errors.os.outOfStock") }}
        </template>
        <template v-else-if="!active(group).image.warning">
          <template v-if="+active(group).image.price > 0">
            {{ formatPrice(+active(group).image.price) }} {{ currency.title }}
          </template>
          <template v-else>{{ $t("calculator.vds.free") }}</template>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { message } from "ant-design-vue";
import { getImageName, onError } from "@/functions.js";
import { useCurrency } from "@/hooks/utils";
import { groupImages } from "@/calculator/vds/view.js";

const props = defineProps({
  images: { type: Array, required: true },
  selected: { type: String, default: "" },
});
const emit = defineEmits(["pick"]);

const { currency, formatPrice } = useCurrency();
const groups = computed(() => groupImages(props.images));

// the version shown on the card: the chosen one, else the first
const chosen = {};
const isOff = (image) => !!(image.unavailable || image.warning);

function versionIndex(group) {
  const index = group.versions.findIndex(({ image }) => image.name === props.selected);

  return index >= 0 ? index : (chosen[group.title] ?? 0);
}
const active = (group) => group.versions[versionIndex(group)] ?? group.versions[0];

function pick(image) {
  if (image.warning) return message.warn(image.warning);
  if (image.unavailable) return;
  emit("pick", image);
}

const select = (group) => pick(active(group).image);

function chooseVersion(group, index) {
  chosen[group.title] = +index;
  pick(group.versions[+index].image);
}
</script>

<style scoped>
.vds-os {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 12px;
}

.vds-os__item {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 2px solid var(--border_color);
  border-radius: 12px;
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.vds-os__item:hover {
  border-color: var(--main);
}

.vds-os__item:focus-visible {
  outline: 2px solid var(--main);
  outline-offset: 2px;
}

.vds-os__item--active {
  border-color: var(--main);
  background-color: color-mix(in srgb, var(--main) 12%, var(--bright_font));
}

.vds-os__item--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.vds-os__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px;
  font-weight: 600;
}

.vds-os__icon {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  object-fit: contain;
}

.vds-os__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.vds-os__version {
  margin: 0 12px 10px;
  padding: 6px 10px;
  border: 1px solid var(--border_color);
  border-radius: 6px;
  background: var(--bright_font);
  color: var(--main);
  font-weight: 600;
}

.vds-os__version--static {
  border-color: transparent;
  padding-left: 0;
}

.vds-os__price {
  min-height: 1.6em;
  padding: 2px 12px 10px;
  font-size: 0.85em;
  font-weight: 700;
  color: var(--main);
}

@media (max-width: 575px) {
  .vds-os {
    grid-template-columns: 1fr 1fr;
  }
}
</style>

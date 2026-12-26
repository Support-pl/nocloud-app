<template>
  <load-state
    :state="state"
    :error="store.status.addons.error"
    :min-height="200"
    @retry="store.retries.addons"
  >
    <a-form-item
      class="vds-os-step__images"
      :validate-status="store.fieldStatus('os')"
      :help="store.fieldError('os')"
    >
      <os-list v-if="images.length > 0" :images="images" :selected="store.selection.os.name" @pick="pick" />
      <a-alert v-else type="warning" show-icon :message="$t('calculator.vds.emptyImages')" />
    </a-form-item>

    <access-form />
  </load-state>
</template>

<script setup>
import { computed } from "vue";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { numericId } from "@/calculator/vds/lib.js";
import accessForm from "../accessForm.vue";
import loadState from "../loadState.vue";
import osList from "../osList.vue";

const store = useVdsOrderStore();
// the images of keyweb and OVH VPS are addons of the plan: they wait for them
const state = computed(() => {
  if (!["keyweb", "ovh vps"].includes(store.adapter?.type)) return "ready";
  const value = store.status.addons.state;

  if (value === "ready" || value === "empty") return store.data.addonsKey === store.addonsKey ? "ready" : "loading";
  return value === "idle" ? "loading" : value;
});
const images = computed(() => (store.adapter ? store.adapter.images(store.ctx, store.selection) : []));

function pick(image) {
  const adapter = store.adapter;

  store.touch("os");
  if (adapter.pickOs) return store.setOs(adapter.pickOs(store.ctx, store.selection, image.name));
  // ione: the template number is the id; another kind of id is not sent as template_id (numericId)
  store.setOs({ id: numericId(image.id) ?? image.id, name: image.name });
}
</script>

<style scoped>
.vds-os-step__images {
  margin-bottom: 0;
}
</style>

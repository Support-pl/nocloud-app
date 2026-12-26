<template>
  <div class="newCloud_wrapper">
    <div class="vds">
      <div class="vds__main">
        <order-stepper />

        <load-state
          :state="catalogState"
          :error="store.status.catalog.error"
          :min-height="300"
          @retry="store.retries.catalog"
        >
          <section ref="stepCard" class="vds__step vds-card">
            <h2 class="vds__step-title">{{ $t(`calculator.vds.steps.${store.step}`) }}</h2>

            <reset-notices :step="store.step" />

            <component :is="stepComponent" />

            <div v-if="isGuestNote" class="vds__guest">
              {{ $t("calculator.vds.guest.after") }}
              <a href="#" @click.prevent="store.loginToOrder()">{{ $t("calculator.vds.guest.login") }}</a>.
              <br />
              <a href="#" @click.prevent="store.copyLink()">
                {{ $t("calculator.vds.guest.copyLink") }} <copy-outlined />
              </a>
            </div>
          </section>
        </load-state>
      </div>

      <div class="vds__aside">
        <order-summary />
      </div>

      <promo-block class="vds__promo" />

      <action-bar class="vds__bar" @primary="primary" />
    </div>

    <confirm-modal />
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { Modal } from "ant-design-vue";
import { CopyOutlined } from "@ant-design/icons-vue";
import { onBeforeRouteLeave } from "vue-router";

import { useAuthStore } from "@/stores/auth.js";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import useVdsData from "@/hooks/cloud/vdsData.js";

import promoBlock from "@/components/ui/promo.vue";
import actionBar from "@/components/cloud/create/vds/actionBar.vue";
import confirmModal from "@/components/cloud/create/vds/confirmModal.vue";
import loadState from "@/components/cloud/create/vds/loadState.vue";
import resetNotices from "@/components/cloud/create/vds/resetNotices.vue";
import orderStepper from "@/components/cloud/create/vds/orderStepper.vue";
import orderSummary from "@/components/cloud/create/vds/orderSummary.vue";
import addonsStep from "@/components/cloud/create/vds/steps/addonsStep.vue";
import locationStep from "@/components/cloud/create/vds/steps/locationStep.vue";
import osStep from "@/components/cloud/create/vds/steps/osStep.vue";
import planStep from "@/components/cloud/create/vds/steps/planStep.vue";
import "@/components/cloud/create/vds/vds.css";

const STEPS = { location: locationStep, plan: planStep, os: osStep, addons: addonsStep };

const { t } = useI18n();
const authStore = useAuthStore();
const store = useVdsOrderStore();
const stepCard = ref(null);

// the only watchers of the order page are the data loaders in this hook
useVdsData();

const stepComponent = computed(() => STEPS[store.step]);
const catalogState = computed(() => {
  const state = store.status.catalog.state;

  return state === "idle" ? "loading" : state === "empty" ? "ready" : state;
});
const isGuestNote = computed(
  () => !authStore.isLogged && store.step !== "location" && !!store.selection.os.name && !!store.selection.access.vmName,
);

function primary() {
  if (!store.primaryAction()) stepCard.value?.scrollIntoView?.({ block: "start", behavior: "smooth" });
}

// a restored order that is not ordered yet is lost when the customer leaves: ask first
onBeforeRouteLeave(() => {
  if (!(localStorage.getItem("data") && authStore.isLogged)) return true;

  return new Promise((resolve) => {
    Modal.confirm({
      title: t("calculator.vds.leave.title"),
      content: t("calculator.vds.leave.content"),
      okText: t("calculator.vds.leave.ok"),
      cancelText: t("calculator.vds.actions.cancel"),
      onOk: () => {
        localStorage.removeItem("data");
        resolve(true);
      },
      onCancel: () => resolve(false),
    });
  });
});

onUnmounted(() => store.reset());
</script>

<script>
export default { name: "NewCloudOrder" };
</script>

<style scoped>
.newCloud_wrapper {
  position: relative;
  width: 100%;
  min-height: 100%;
}

/* desktop: the step and its buttons on the left, the summary on the right */
.vds {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  grid-template-areas:
    "main aside"
    "bar aside"
    "promo aside"
    ". aside";
  grid-template-rows: auto auto auto 1fr;
  gap: 16px 20px;
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
  padding: 15px;
}

.vds__main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  grid-area: main;
}

.vds__aside {
  position: sticky;
  top: 15px;
  align-self: start;
  min-width: 0;
  grid-area: aside;
}

.vds__bar {
  grid-area: bar;
}

.vds__promo {
  min-width: 0;
  grid-area: promo;
}

.vds__step {
  padding: 20px;
}

.vds__step-title {
  margin: 0 0 14px;
  font-size: 1.4rem;
  color: inherit;
}

.vds__guest {
  margin-top: 16px;
  text-align: center;
}

/* one column: the bar is the last child, so it stays pinned while the page scrolls */
@media (max-width: 991px) {
  .vds {
    display: flex;
    flex-direction: column;
    padding: 10px 10px 0;
  }

  .vds__aside {
    position: static;
  }

  .vds__bar {
    margin-top: 6px;
  }
}

@media (max-width: 768px) {
  .vds__step {
    padding: 14px;
  }
}
</style>

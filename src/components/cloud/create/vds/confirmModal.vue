<template>
  <a-modal
    :open="store.ui.confirmOpen"
    :title="$t('calculator.vds.confirm.title')"
    :confirm-loading="store.ui.submitting"
    :ok-text="store.ui.submitError ? $t('calculator.vds.confirm.retry') : okText"
    :cancel-text="$t('calculator.vds.actions.cancel')"
    :ok-button-props="{ disabled: store.ui.submitting }"
    :cancel-button-props="{ disabled: store.ui.submitting }"
    :mask-closable="!store.ui.submitting"
    :closable="!store.ui.submitting"
    :keyboard="!store.ui.submitting"
    :width="560"
    centered
    @ok="submit"
    @cancel="store.closeConfirm()"
  >
    <dl class="vds-confirm__list">
      <template v-for="row of rows" :key="row.key">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </template>
    </dl>

    <div class="vds-confirm__prices">
      <div v-for="line of lines" :key="line.key" class="vds-confirm__line">
        <span>{{ line.label }}</span>
        <span>{{ line.amount }} {{ store.currency.title }}</span>
      </div>
      <div v-if="installation" class="vds-confirm__line">
        <span>{{ capitalize($t("calculator.vds.summary.installation")) }}</span>
        <span>{{ installation }} {{ store.currency.title }}</span>
      </div>
      <div v-if="discount" class="vds-confirm__line vds-confirm__line--discount">
        <span>{{ $t("calculator.vds.summary.discount") }}</span>
        <span>-{{ discount }} {{ store.currency.title }}</span>
      </div>
      <div class="vds-confirm__line vds-confirm__total">
        <span>{{ $t("calculator.vds.total") }}</span>
        <span>{{ total }} {{ store.currency.title }}</span>
      </div>
      <div v-if="periodLabel" class="vds-confirm__period vds-muted">{{ periodLabel }}</div>
    </div>

    <a-alert
      class="vds-confirm__next"
      type="info"
      show-icon
      :message="$t(`calculator.vds.confirm.${store.nextAfter}`)"
    />

    <a-alert
      v-if="store.ui.submitError"
      class="vds-confirm__error"
      type="error"
      show-icon
      :message="$t('calculator.vds.confirm.failed')"
      :description="store.ui.submitError"
    />
  </a-modal>
</template>

<script setup>
import { capitalize, computed, inject } from "vue";
import { useI18n } from "vue-i18n";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { formatPrice } from "@/calculator/vds/lib.js";
import { formatSize } from "@/calculator/vds/view.js";

const store = useVdsOrderStore();
const { t } = useI18n();
const checkBalance = inject("checkBalance", () => true);

const money = (value) => formatPrice(value, store.ctx.currency);
const okText = computed(() => t(store.nextAfter === "charge" ? "calculator.vds.confirm.okCharge" : "calculator.vds.confirm.ok"));
const price = computed(() => store.price);

const rows = computed(() => {
  const sel = store.selection;
  const { cpu, ram, disk } = sel.resources;
  const list = [
    { key: "location", label: t("calculator.vds.steps.location"), value: store.core.location?.title },
    { key: "plan", label: t("calculator.vds.steps.plan"), value: sel.productSize },
    {
      key: "resources",
      label: t("calculator.vds.summary.resources"),
      value: [`${cpu} ${sel.highCPU ? "hCPU" : "vCPU"}`, `${+(+ram).toFixed(2)} GB RAM`, disk.size ? `${formatSize(disk.size)} ${disk.type}` : ""].filter(Boolean).join(" · "),
    },
    { key: "os", label: t("calculator.vds.steps.os"), value: sel.os.name?.replace(/_/g, " ") },
    { key: "vmName", label: t("calculator.vds.fields.vmName"), value: sel.access.vmName },
    { key: "username", label: t("calculator.vds.fields.username"), value: sel.access.username },
    { key: "ssh", label: t("calculator.vds.fields.sshKey"), value: sel.access.sshKey ? t("calculator.vds.confirm.sshSet") : "" },
    { key: "period", label: t("calculator.vds.fields.period"), value: periodLabel.value },
  ];

  // the password is never shown
  return list.filter(({ value }) => value);
});

const lines = computed(() =>
  (price.value?.lines ?? [])
    .filter(({ key }) => key !== "installation")
    .map(({ key, label, amount, unpriced }) => ({
      key,
      label: label === "plan" ? store.selection.productSize : label,
      amount: unpriced ? "-" : money(amount),
    })),
);
const installation = computed(() => (price.value?.installation ? money(price.value.installation) : ""));
const discount = computed(() => (price.value?.discount > 0 ? money(price.value.discount) : ""));
const total = computed(() => money(price.value?.totalWithPromo ?? 0));
const periodLabel = computed(() => {
  const period = store.periods.find(({ value }) => value === store.selection.period);

  return period ? capitalize(t(`calculator.vds.periods.${period.value}`)) : "";
});

function submit() {
  return store.createOrder({ checkBalance });
}
</script>

<style scoped>
.vds-confirm__list {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 6px 16px;
  margin: 0 0 12px;
}

.vds-confirm__list dt {
  opacity: 0.7;
}

.vds-confirm__list dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.vds-confirm__prices {
  margin-bottom: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border_color);
}

.vds-confirm__line {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.vds-confirm__line--discount {
  color: var(--success, var(--main));
}

.vds-confirm__total {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--border_color);
  font-size: 1.2rem;
  font-weight: 700;
}

.vds-confirm__period {
  text-align: right;
  font-size: 0.85rem;
}

.vds-confirm__error {
  margin-top: 12px;
}
</style>

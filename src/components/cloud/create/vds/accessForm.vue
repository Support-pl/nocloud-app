<template>
  <a-form layout="vertical" autocomplete="off" class="vds-access">
    <a-form-item
      class="vds-access__item"
      :label="`${capitalize($t('calculator.vds.fields.vmName'))}:`"
      :validate-status="store.fieldStatus('vmName') || store.fieldStatus('hostname')"
      :help="store.fieldError('vmName') || store.fieldError('hostname')"
    >
      <a-input
        :value="access.vmName"
        :maxlength="64"
        @update:value="store.setAccessField('vmName', $event)"
        @blur="store.touch('vmName')"
      />
    </a-form-item>

    <a-form-item
      v-if="showUsername"
      class="vds-access__item"
      :label="`${capitalize($t('calculator.vds.fields.username'))}:`"
      :validate-status="store.fieldStatus('username')"
      :help="store.fieldError('username')"
    >
      <a-input disabled :value="access.username" />
    </a-form-item>

    <a-form-item
      v-if="showPassword"
      class="vds-access__item"
      :label="`${capitalize($t('calculator.vds.fields.password'))}:`"
      :validate-status="store.fieldStatus('password')"
      :help="store.fieldError('password')"
    >
      <password-meter
        class="vds-access__meter"
        :style="{ height: access.password.length > 0 ? '10px' : '0' }"
        :password="access.password"
        @score="(value) => store.setPasswordScore(value.score)"
      />
      <a-input-password
        autocomplete="new-password"
        :value="access.password"
        @update:value="store.setAccessField('password', $event)"
        @blur="store.touch('password')"
      >
        <template #iconRender="visible">
          <span class="vds-access__icons">
            <eye-two-tone v-if="visible" />
            <eye-invisible-outlined v-else />
            <a-tooltip :title="`${$t('ssl_product.generate')} ${$t('calculator.vds.fields.password')}`">
              <a-button type="text" shape="circle" size="small" @click.stop="generate">
                <template #icon><thunderbolt-outlined /></template>
              </a-button>
            </a-tooltip>
          </span>
        </template>
      </a-input-password>
    </a-form-item>

    <a-form-item
      v-if="showSsh"
      class="vds-access__item"
      :label="`${$t('calculator.vds.fields.sshKey')}:`"
      :validate-status="store.fieldStatus('sshKey')"
      :help="store.fieldError('sshKey')"
    >
      <div class="vds-access__ssh">
        <a-select
          allow-clear
          :value="access.sshKey || undefined"
          :options="sshOptions"
          @change="(value) => store.setAccessField('sshKey', value ?? '')"
        />
        <add-ssh>
          <template #actions="{ showModal }">
            <a-button type="text" shape="circle" @click="showModal">
              <template #icon><plus-outlined /></template>
            </a-button>
          </template>
        </add-ssh>
      </div>
    </a-form-item>
  </a-form>
</template>

<script setup>
import { capitalize, computed } from "vue";
import passwordMeter from "vue-simple-password-meter";
import {
  EyeInvisibleOutlined,
  EyeTwoTone,
  PlusOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons-vue";

import addSsh from "@/components/ui/addSSH.vue";
import { useAuthStore } from "@/stores/auth.js";
import { useVdsOrderStore } from "@/stores/vdsOrder.js";
import { generatePassword } from "@/calculator/vds/password.js";

const store = useVdsOrderStore();
const authStore = useAuthStore();
const access = computed(() => store.selection.access);
const type = computed(() => store.adapter?.type);

// ione and keyweb ask for an account; OVH creates its own (no password field); a guest sets a password after the login
const showUsername = computed(() => ["ione", "keyweb"].includes(type.value) && !!store.selection.os.name);
const showPassword = computed(() => authStore.isLogged && ["ione", "keyweb"].includes(type.value));
const sshOptions = computed(() =>
  (authStore.userdata.data?.ssh_keys ?? []).map(({ title, value }) => ({ label: title, value })),
);
const showSsh = computed(
  () => authStore.isLogged && (type.value === "ovh cloud" || (type.value === "ione" && sshOptions.value.length > 0)),
);

function generate() {
  store.setAccessField("password", generatePassword());
}
</script>

<style scoped>
.vds-access {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
  margin-top: 16px;
}

.vds-access__item {
  min-width: 0;
}

.vds-access__meter {
  margin: 0 0 4px;
  max-width: 100%;
}

.vds-access__icons {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.vds-access__ssh {
  display: flex;
  align-items: center;
  gap: 6px;
}

.vds-access__ssh :deep(.ant-select) {
  flex: 1;
  min-width: 0;
}

@media (max-width: 575px) {
  .vds-access {
    grid-template-columns: 1fr;
  }
}
</style>

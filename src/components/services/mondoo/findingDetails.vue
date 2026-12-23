<template>
  <a-spin v-if="loading" />
  <div v-else class="finding">
    <div v-if="facts.length" class="finding__facts">
      <a-tag v-for="fact in facts" :key="fact.label">
        <a v-if="fact.href" :href="fact.href" target="_blank" rel="noopener noreferrer">
          {{ fact.label }}: {{ fact.value }}
        </a>
        <template v-else>{{ fact.label }}: {{ fact.value }}</template>
      </a-tag>
    </div>

    <div class="finding__title">
      {{ $t("mondoo.details.affected") }} ({{ details.assets?.length ?? 0 }})
    </div>
    <div class="finding__hosts">
      <a-tag v-for="asset in details.assets" :key="asset.asset">
        {{ asset.asset_name }}
        <span v-for="pkg in asset.packages" :key="pkg.name" class="finding__package">
          · {{ pkg.name }} {{ pkg.installed }}
          <template v-if="pkg.available">→ {{ pkg.available }}</template>
        </span>
      </a-tag>
    </div>

    <template v-if="details.description || details.message">
      <div class="finding__title">{{ $t("mondoo.details.meaning") }}</div>
      <!-- eslint-disable-next-line vue/no-v-html -- rendered with HTML disabled -->
      <div class="finding__text" v-html="render(meaning.shown)" />
      <a v-if="meaning.more" class="finding__more" @click="showAll = !showAll">
        {{ $t(showAll ? "mondoo.details.less" : "mondoo.details.more") }}
      </a>
    </template>

    <div class="finding__title">{{ $t("mondoo.details.fix") }}</div>
    <div v-if="!preset && details.ansible_fix && details.can_fix" class="finding__fix">
      <a-button
        type="primary"
        :disabled="fixRequested || otherFixRunning"
        :loading="fixing"
        @click="confirmFix = true"
      >
        {{ $t("mondoo.fix.button") }}
      </a-button>
      <span v-if="fixRequested" class="finding__fix-note">{{ $t("mondoo.fix.requested") }}</span>
      <span v-else-if="otherFixRunning" class="finding__fix-note">{{ $t("mondoo.fix.busy") }}</span>

      <a-modal
        :open="confirmFix"
        :title="$t('mondoo.fix.confirm title')"
        :ok-text="$t('mondoo.fix.run')"
        :cancel-text="$t('Cancel')"
        :confirm-loading="fixing"
        width="760px"
        @ok="runFix"
        @cancel="confirmFix = false"
      >
        <p>{{ $t("mondoo.fix.warning") }}</p>
        <ol class="finding__steps">
          <li v-for="(step, index) in fixSteps" :key="index">{{ step }}</li>
        </ol>
        <mondoo-login-form v-if="details.accepts_login" v-model:value="login" />
      </a-modal>
    </div>

    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="details.remediation" class="finding__text" v-html="render(details.remediation)" />
    <div v-else-if="details.details_loading" class="finding__text finding__text--muted">
      <a-spin size="small" /> {{ $t("mondoo.details.loading") }}
    </div>
    <div v-else class="finding__text finding__text--muted">
      {{ details.details_error ? $t("mondoo.details.unavailable") : $t("mondoo.details.no fix") }}
    </div>

    <a-collapse v-if="details.audit" ghost class="finding__audit">
      <a-collapse-panel key="audit" :header="$t('mondoo.details.verify')">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="finding__text" v-html="render(details.audit)" />
      </a-collapse-panel>
    </a-collapse>

    <template v-if="details.references?.length">
      <div class="finding__title">{{ $t("mondoo.details.references") }}</div>
      <ul class="finding__text">
        <li v-for="reference in details.references" :key="reference.url">
          <a :href="reference.url" target="_blank" rel="noopener noreferrer">
            {{ reference.title || reference.url }}
          </a>
        </li>
      </ul>
    </template>

  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { message } from "ant-design-vue";
import { useI18n } from "vue-i18n";
import markdown from "markdown-it";
import api from "@/api.js";
import MondooLoginForm from "./loginForm.vue";
import { emptyLogin, loginParams } from "./shared.js";

const props = defineProps({
  uuid: { type: String, default: "" },
  mrn: { type: String, required: true },
  // The finding itself, from a sample report: nothing is loaded.
  preset: { type: Object, default: null },
  rating: { type: String, default: "" },
  state: { type: String, default: "" },
  namespace: { type: String, default: "" },
  // The finding whose fix is under way on the server, if any.
  fixBusy: { type: String, default: "" },
});

// HTML in the source is escaped, not rendered.
const md = markdown({ html: false, linkify: false });
const openLink =
  md.renderer.rules.link_open ??
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer");
  return openLink(tokens, idx, options, env, self);
};
const render = (text) => md.render(String(text ?? ""));

const loading = ref(true);
const details = ref({});

// Mondoo's explanations run to many paragraphs; the first says what is wrong,
// the rest is there on request.
const showAll = ref(false);
const meaning = computed(() => {
  const text = String(details.value.description || details.value.message || "");
  const parts = text.split(/\n\s*\n/);
  const more = parts.length > 1 && text.length > 400;

  return { more, shown: more && !showAll.value ? parts[0] : text };
});

const i18n = useI18n();
const emit = defineEmits(["fix"]);
const confirmFix = ref(false);
const fixing = ref(false);
const fixRequested = ref(false);
// The driver runs one fix per server at a time: while another one runs, this
// one waits instead of being refused.
const otherFixRunning = computed(() => !!props.fixBusy && props.fixBusy !== props.mrn);
watch(
  () => props.fixBusy,
  (mrn) => {
    if (mrn === props.mrn) fixRequested.value = true;
  },
  { immediate: true }
);
const login = ref(emptyLogin());

async function runFix() {
  fixing.value = true;
  try {
    await api.instances.action({
      uuid: props.uuid,
      action: "fix",
      params: { mrn: props.mrn, ...loginParams(login.value) },
    });
    login.value = emptyLogin();
    fixRequested.value = true;
    emit("fix");
  } catch (error) {
    const text = String(error.response?.data?.message ?? error.message ?? error);
    // Another fix started in the meantime (in another tab, say).
    message.error(/another fix is still running/i.test(text) ? i18n.t("mondoo.fix.busy") : text);
  } finally {
    fixing.value = false;
    confirmFix.value = false;
  }
}

// What the fix does, as its steps are named. The customer is shown these,
// not the play they are part of.
const fixSteps = computed(() => {
  const lines = String(details.value.ansible_fix ?? "").split("\n");
  const from = lines.findIndex((line) => /^\s*tasks:\s*$/.test(line));

  return lines
    .slice(from + 1)
    .map((line) => line.match(/^\s*- name:\s*(.+?)\s*$/)?.[1])
    .filter(Boolean)
    .map((name) => name.replace(/^(["'])(.*)\1$/, "$2"));
});

const facts = computed(() => {
  const d = details.value;
  const out = [];

  if (d.id) {
    out.push({
      label: "ID",
      value: d.id,
      href: /^CVE-/.test(d.id)
        ? `https://nvd.nist.gov/vuln/detail/${d.id}`
        : undefined,
    });
  }
  if (d.cvss !== undefined) out.push({ label: "CVSS", value: d.cvss });
  return out;
});

// What a finding means and how to fix it is fetched the first time somebody
// opens it. When that takes long the answer says so, and is asked for again.
let retryTimer = null;
let retries = 0;

async function load() {
  try {
    const { meta = {} } = await api.instances.action({
      uuid: props.uuid,
      action: "finding",
      params: {
        mrn: props.mrn,
        ...(props.rating && { rating: props.rating }),
        ...(props.state && { state: props.state }),
        ...(props.namespace && { namespace: props.namespace }),
      },
    });

    details.value = meta;
    if (meta.details_loading && retries++ < 12) {
      retryTimer = setTimeout(load, 5000);
    }
  } catch (error) {
    message.error(error.response?.data?.message ?? error.message ?? error);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  // a sample report brings its finding along: nothing to load
  if (props.preset) {
    details.value = props.preset;
    loading.value = false;
    return;
  }

  load();
});
onBeforeUnmount(() => clearTimeout(retryTimer));
</script>

<script>
export default { name: "MondooFindingDetails" };
</script>

<style scoped>
.finding__fix {
  margin: 2px 0 12px;
}

.finding__fix-note {
  margin-left: 10px;
  color: var(--gray);
}

.finding__steps {
  max-height: 46vh;
  overflow: auto;
  margin: 0 0 12px;
  padding: 10px 10px 10px 32px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.05);
  line-height: 1.6;
}

.finding {
  min-width: 0;
  padding: 4px 0 8px;
  white-space: normal;
  overflow-wrap: anywhere;
}

.finding__more {
  display: inline-block;
  margin: -4px 0 12px;
}

.finding__facts {
  margin-bottom: 10px;
}

.finding__title {
  margin: 6px 0;
  font-weight: 600;
}

.finding__text {
  margin-bottom: 12px;
  line-height: 1.55;
}

.finding__text--muted,
.finding__package {
  color: var(--gray);
}

.finding__hosts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 0;
  margin-bottom: 12px;
}

.finding__audit {
  margin: 0 0 12px -16px;
}

.finding__text :deep(p),
.finding__text :deep(ul),
.finding__text :deep(ol) {
  margin: 0 0 8px;
}

.finding__text :deep(ul),
.finding__text :deep(ol),
ul.finding__text {
  padding-left: 22px;
}

.finding__text :deep(h1),
.finding__text :deep(h2),
.finding__text :deep(h3),
.finding__text :deep(h4) {
  margin: 10px 0 4px;
  font-size: 1em;
  font-weight: 600;
}

.finding__text :deep(code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: rgba(128, 128, 128, 0.18);
  font-size: 0.9em;
}

.finding__text :deep(pre) {
  max-width: 100%;
  margin: 0 0 8px;
  white-space: pre-wrap;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(128, 128, 128, 0.14);
  overflow-x: auto;
}

.finding__text :deep(pre code) {
  padding: 0;
  background: none;
}
</style>

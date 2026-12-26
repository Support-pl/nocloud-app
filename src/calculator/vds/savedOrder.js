// The "saved order": what the page keeps in localStorage.data when a guest logs in, and puts into the
// ?data= link of "copy link". The format is the one of the old calculator, in both directions, so links made by
// the old page open in the new one and the other way round. The password is never stored.
import { createSelection, merge } from "./selection.js";
import { matchSavedLocation } from "./context.js";
import { getAdapter } from "./registry.js";

const STEPS = ["location", "plan", "os", "addons"];

function safeParse(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    const data = JSON.parse(value);

    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

// priority of the old page: localStorage.data first, then ?data=; ?product= only names the tariff
export function parseSavedOrder({ localStorageData, queryData, queryProduct } = {}) {
  const fromStorage = localStorageData !== null && localStorageData !== undefined && localStorageData !== "";
  const raw = fromStorage ? localStorageData : queryData;
  const data = safeParse(raw);

  if (!data) {
    // ?product=<title> alone (ovh dedicated)
    if (queryProduct) return { valid: true, source: "product", step: "plan", selection: { productSize: String(queryProduct) }, locationHint: "" };
    return { valid: !raw, source: null, step: null, selection: {}, locationHint: "" };
  }

  const selection = {};

  if (data.tarification) selection.period = data.tarification;
  if (data.productSize) selection.productSize = data.productSize;
  else if (queryProduct) selection.productSize = String(queryProduct);
  if (data.titleVM) selection.access = { vmName: data.titleVM };

  if (data.config && (data.config.template_name !== undefined || data.config.template_id !== undefined)) {
    selection.os = { id: data.config.template_id ?? "", name: data.config.template_name ?? "" };
  }

  if (data.ovhConfig) {
    const { planCode, ssh, ...rest } = data.ovhConfig;

    if (planCode) selection.config = { planCode, planPicked: true };
    if (rest.id !== undefined) selection.config = { ...selection.config, id: rest.id, cycle: rest.cycle, configurations: rest.configurations };
    if (ssh) selection.access = { ...selection.access, sshKey: ssh };
  }

  if (data.resources) {
    const { drive_size, drive_type, cpu, ram, ips_private, ips_public } = data.resources;

    selection.resources = {};
    if (drive_size !== undefined || drive_type !== undefined) {
      selection.resources.disk = {};
      if (drive_size !== undefined) selection.resources.disk.size = drive_size;
      if (drive_type !== undefined) selection.resources.disk.type = drive_type;
    }
    if (cpu) selection.resources.cpu = cpu;
    if (ram) selection.resources.ram = ram / 1024;
    if (ips_private !== undefined || ips_public !== undefined) {
      selection.network = {};
      if (ips_private !== undefined) selection.network.private = { count: ips_private };
      if (ips_public !== undefined) selection.network.public = { count: ips_public };
    }
  }

  if (Array.isArray(data.addons)) selection.addons = [...data.addons];
  if (data.billing_plan?.uuid) selection.planHint = data.billing_plan.uuid;

  // the old page restored "os" when the saved key was missing
  const step = STEPS.includes(data.activeKey) ? data.activeKey : "os";

  return {
    valid: true,
    source: fromStorage ? "localStorage" : "query",
    step,
    selection,
    locationHint: data.locationId ?? "",
    path: data.path,
    query: data.query,
    titleSP: data.titleSP,
  };
}

// the saved location id is "<showcase uuid>-<provider location id>"; the showcase part may differ
export function resolveSavedLocation(locations, hint) {
  return hint ? matchSavedLocation(locations, hint) : "";
}

// a selection from the parsed order (planHint is only a hint and never overrides the plan the showcase offers)
export function applySavedOrder(base, parsed, locations = []) {
  const { planHint, ...rest } = parsed.selection;
  const selection = merge(base ?? createSelection(), rest);
  const locationId = resolveSavedLocation(locations, parsed.locationHint);

  if (locationId) selection.locationId = locationId;

  return { selection, step: parsed.step, planHint };
}

// the old format. `activeKey` is the step the client is on, path / query the address of the page.
export function serializeSavedOrder(sel, ctx, { path = "/cloud/newVM", query = {}, activeKey = "location" } = {}) {
  const plan = ctx.plans.find(({ uuid }) => uuid === sel.planId);
  const adapter = getAdapter(plan?.type);
  let ovhConfig = { configuration: {}, addons: [] };

  if (adapter && plan && (plan.type.startsWith("ovh") || plan.type === "keyweb")) {
    const { config } = adapter.payload(ctx, sel).instance;
    // keyweb: the old page kept username / password in config too: the password never leaves the page
    const { username, password, location, template_id, auto_start, ...kept } = config; // eslint-disable-line no-unused-vars

    ovhConfig = plan.type === "keyweb" ? kept : { configuration: {}, addons: [], ...kept };
    delete ovhConfig.type;
  }

  const data = {
    path,
    query,
    titleSP: ctx.provider?.title,
    tarification: sel.period,
    productSize: sel.productSize,
    titleVM: sel.access.vmName,
    locationId: sel.locationId,
    activeKey,
    resources: {
      cpu: sel.resources.cpu,
      ram: sel.resources.ram * 1024,
      drive_type: sel.resources.disk.type,
      drive_size: sel.resources.disk.size,
      ips_private: sel.network.private.count,
      ips_public: sel.network.public.count,
    },
    config: { template_id: sel.os.id, template_name: sel.os.name },
    billing_plan: { uuid: sel.planId },
    ovhConfig,
    addons: sel.addons,
  };

  if (ovhConfig && sel.access.sshKey && plan?.type === "ovh cloud") ovhConfig.ssh = sel.access.sshKey;

  return JSON.parse(JSON.stringify(data));
}

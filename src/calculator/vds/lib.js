// Pure helpers shared by the VDS order calculator and the rest of the app.
// NO imports of vue / pinia / api / the '@/' alias: this module is loaded by `node --test`.
// src/functions.js re-exports the helpers that other pages use (same names, same behaviour).

// ponytail: proxmox == ione data-wise — resources (cpu/ram/drive_type/
// drive_size/ips_public/ips_private), config.template_id, sp.publicData.templates,
// plan.meta.minDiskSize/maxDiskSize. The type is aliased when read from the API;
// the real driver is kept in _driver and read back via driverType() when writing
// to the API. Ceiling: breaks once proxmox grows its own resources schema — then
// branch on driverType() at that specific spot, as done for VNC.
export const TYPE_ALIASES = { proxmox: "ione" };

export const aliasType = (type) => TYPE_ALIASES[type] ?? type;

export const aliasEntity = (entity) =>
  TYPE_ALIASES[entity?.type]
    ? { ...entity, type: TYPE_ALIASES[entity.type], _driver: entity.type }
    : entity;

export const driverType = (entity) => entity?._driver ?? entity?.type;

// highCPU lives either on the product (proxmox: both variants in one plan) or on
// the plan (ione: variants split across two plans). The toggle is needed for both.
export const hasHighCPU = (plans = []) =>
  plans.some(
    (plan) =>
      plan.meta?.highCPU ||
      Object.values(plan.products ?? {}).some((p) => p.meta?.highCPU),
  );

// The two modes never mix: once any product carries the highCPU key, the
// plan-level flag is ignored entirely and a missing key on the remaining products
// reads as false. Otherwise a plan-level flag would mark every product as high-CPU
// at once and the pair would never be found.
export function isHighCPUProduct(product, plan) {
  const byProduct = Object.values(plan?.products ?? {}).some(
    (p) => p?.meta?.highCPU !== undefined,
  );

  return byProduct ? !!product?.meta?.highCPU : !!plan?.meta?.highCPU;
}

export function getDisk(key) {
  const keys = key?.match(/[0-9]{1,}x[0-9]{1,}/g) ?? [];

  return keys.reduce((sum, key) => {
    const [count, size] = key.split("x");

    return sum + count * size;
  }, 0);
}

export function getTarification(timestamp) {
  const day = 3600 * 24;
  const month = day * 30;
  const year = day * 365;

  switch (+timestamp) {
    case 3600:
      return "Hourly";
    case day:
      return "Daily";
    case month:
      return "Monthly";
    case year:
      return "Annually";
    case year * 2:
      return "Biennially";
  }
}

export function getPeriods(productSize, plans) {
  const value = [];
  const types = new Set();
  const day = 3600 * 24;
  const month = day * 30;
  const year = day * 365;

  plans.forEach((plan) => {
    types.add(plan.type);

    if (plan.kind === "DYNAMIC") {
      value.push({ value: "Hourly", label: "ssl_product.Hourly" });
    }

    if (plan.kind !== "STATIC") return;
    const periods = Object.values(plan.products)
      .filter(({ title }) => title === productSize)
      .map((el) => +el.period);

    if (value.find(({ period }) => periods.includes(period))) return;
    if (periods.includes(day)) {
      value.push({ value: "Daily", label: "daily", period: day });
    }

    if (periods.includes(month)) {
      value.push({
        value: "Monthly",
        label: "ssl_product.Monthly",
        period: month,
      });
    }

    if (periods.includes(year)) {
      value.push({ value: "Annually", label: "annually", period: year });
    }

    if (periods.includes(year * 2)) {
      value.push({
        value: "Biennially",
        label: "biennially",
        period: year * 2,
      });
    }
  });

  if (types.size > 1) return;
  value.sort((a, b) => (a.value === "Hourly" ? 1 : a.period - b.period));

  return value;
}

export function checkPayg(instance) {
  const { config } = instance ?? {};
  const { type, kind } = instance.billingPlan ?? instance.billing_plan ?? {};

  if (type === "openai") return true;
  if (config.duration === "P1H") return true;
  return type === "ione" && kind === "DYNAMIC";
}

// ---- helpers new to the calculator

export const capitalize = (value) =>
  value ? `${value}`.charAt(0).toUpperCase() + `${value}`.slice(1) : "";

// the page rounds every displayed price with the currency rules (hooks/utils/currency.js)
export function formatPrice(price, currency = {}) {
  price = +price || 0;
  const precision = currency.precision || 0;
  const rounding = ROUNDING[currency.rounding] ?? currency.rounding ?? "ROUND_HALF";

  if (price == 0) return 0;
  if (price < 0.01 && price > -1) return parseFloat(price.toFixed(10));
  if (rounding === "ROUND_HALF") return +price.toFixed(precision).toString();

  const fn = rounding === "ROUND_DOWN" ? Math.floor : Math.round;

  return fn(price * Math.pow(10, precision)) / Math.pow(10, precision);
}

const ROUNDING = { 0: "ROUND_HALF", 1: "ROUND_UP", 2: "ROUND_DOWN" };

export const SECONDS = { hour: 3600, day: 3600 * 24, month: 3600 * 24 * 30, year: 3600 * 24 * 365 };

// a value that may be used as the numeric template_id (ione/proxmox templates are numbered)
export function numericId(value) {
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value === "boolean") return null;
  const id = Number(value);

  return Number.isFinite(id) ? id : null;
}

export const isWindows = (osName = "") => /windows/i.test(String(osName));

// the account the OS image creates for the customer
export const usernameByOs = (osName = "") =>
  isWindows(osName) ? "Administrator" : "root";

// hostnames are alphanumeric and at least 3 characters long
export function generateHostname(serverName = "") {
  const normalized = String(serverName).replace(/[^a-zA-Z0-9]/g, "");

  if (normalized.length >= 3) return normalized;
  return `${normalized}${"srv".slice(0, 3 - normalized.length)}`;
}

export const clone = (value) =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value));

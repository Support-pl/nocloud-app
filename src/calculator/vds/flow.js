// Order flow rules of the page (pure): which step comes next, which errors are shown, why a button is disabled,
// what a restored order may change. The store (stores/vdsOrder.js) only holds the state and calls these.

// errors the customer cannot fix by typing: they block the button instead of waiting for a click
export const HARD_CODES = ["plan.empty", "plan.outOfStock", "os.outOfStock", "period.unavailable"];

export const nextStepOf = (steps, step) => steps[steps.indexOf(step) + 1] ?? null;

export const prevStepOf = (steps, step) => {
  const index = steps.indexOf(step);

  return index > 0 ? steps[index - 1] : null;
};

// a step can be opened when it is the current one, was visited, or is before one that was
export function canOpenStep(steps, visited, step) {
  if (!steps.includes(step)) return false;
  const furthest = Math.max(...visited.map((item) => steps.indexOf(item)), 0);

  return steps.indexOf(step) <= furthest;
}

export const currentStepOf = (steps, step) => (steps.includes(step) ? step : (steps[0] ?? "location"));

// "access.vmName" style paths of every leaf of a plain object (arrays are leaves)
export function leafPaths(value, prefix = "") {
  if (!value || typeof value !== "object" || Array.isArray(value)) return prefix ? [prefix] : [];
  const keys = Object.keys(value);

  if (keys.length === 0) return prefix ? [prefix] : [];
  return keys.flatMap((key) => leafPaths(value[key], prefix ? `${prefix}.${key}` : key));
}

// the object without the leaves at the given paths
export function omitPaths(value, paths) {
  const copy = JSON.parse(JSON.stringify(value ?? {}));

  paths.forEach((path) => {
    const keys = path.split(".");
    const last = keys.pop();
    const parent = keys.reduce((acc, key) => acc?.[key], copy);

    if (parent && typeof parent === "object") delete parent[last];
  });

  return copy;
}

// fields shown as invalid: touched by the customer, or on a step the customer tried to leave
export function visibleErrors(errors = {}, { touched = {}, attempted = [] } = {}) {
  const result = {};

  Object.entries(errors).forEach(([field, error]) => {
    if (touched[field] || attempted.includes(error.step)) result[field] = error;
  });

  return result;
}

export const errorsOfStep = (errors = {}, step) =>
  Object.fromEntries(Object.entries(errors).filter(([, error]) => error.step === step));

// the first failing step in the order of the stepper, with its first field
export function firstFailure(errors = {}, steps = []) {
  for (const step of steps) {
    const field = Object.keys(errors).find((key) => errors[key].step === step);

    if (field) return { step, field, error: errors[field] };
  }

  // an error of a step the provider does not show (it must not happen): open the first step
  const field = Object.keys(errors)[0];

  return field ? { step: steps[0] ?? "location", field, error: errors[field] } : null;
}

// the state of the primary button of the footer.
//   scope   "step" (Next) or "all" (Order)
//   loading names of the resources that are loading / failed: { plans: "loading", addons: "error" ... }
// returns { disabled, reason: { code, params } | null, hint: error | null }:
//   reason - why the button cannot be pressed at all; hint - what is still missing (the button stays pressable
//   and a click shows the field errors)
export function describePrimary({ errors = {}, steps = [], step, scope = "step", statuses = {}, submitting = false }) {
  if (submitting) return { disabled: true, reason: { code: "submitting", params: {} }, hint: null };

  for (const name of ["catalog", "plans", "addons", "availability"]) {
    const status = statuses[name];

    if (status === "loading") return { disabled: true, reason: { code: `loading.${name}`, params: {} }, hint: null };
    if (status === "error" && name !== "availability") return { disabled: true, reason: { code: `error.${name}`, params: {} }, hint: null };
  }

  const scoped = scope === "all" ? errors : errorsOfStep(errors, step);
  const hard = Object.values(scoped).find(({ code }) => HARD_CODES.includes(code));

  if (hard) return { disabled: true, reason: hard, hint: null };
  const first = firstFailure(scoped, steps);

  return { disabled: false, reason: null, hint: first?.error ?? null };
}

// Order level rules (pure): who pays how, where the page goes afterwards.
import { checkPayg } from "./lib.js";

// pay-as-you-go orders are charged from the balance, so the balance is checked before the order is placed
export const isPayg = (instance) => checkPayg(instance);

export function needsBalanceCheck(instance) {
  return isPayg(instance);
}

// the instance as the old page passed it to checkPayg: the config of the order and the plan
export function paygSubject(plan, config = {}) {
  return { config, billingPlan: plan };
}

// the balance must cover the total of the order (the old page compared the price without the promocode)
export function hasEnoughBalance(balance, total) {
  return Number.isFinite(+balance) && +balance >= (+total || 0);
}

// payg orders are running at once: /services; the others wait for the invoice: /billing
export const redirectAfterOrder = (instance) => (isPayg(instance) ? "/services" : "/billing");

// what the confirm window says comes next
export const nextAfterOrder = (instance) => (isPayg(instance) ? "charge" : "invoice");

// a double click must create one order: true when a new submit is allowed
export const canSubmit = (state) => !state.submitting;

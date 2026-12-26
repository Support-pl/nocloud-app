// Explicit registry of the order adapters, one per (aliased) plan type: proxmox is ione in the UI.
//
// Adapter interface (every method is pure: (ctx, sel) in, data out; ctx comes from context.js buildContext):
//   type                      plan type the adapter serves
//   steps(ctx, sel)           subset of ['location', 'plan', 'os', 'addons'] the provider shows
//   periods(ctx, sel)         [{ value, label, period? }] the periods the chosen size is sold for
//   products(ctx, sel)        product titles (sizes) of the chosen plan / location
//   resolveProduct(ctx, sel)  { key, product, plan } | null: the product the selection means (found by KEY)
//   defaults(ctx, sel)        partial selection for the fields that are still empty
//   reconcile(ctx, sel)       { patch, resets: [{ field, reason }] }: keeps what is valid, resets only what is not
//   price(ctx, sel)           { period, periodic, installation, discount, total, totalWithPromo, lines }
//   previewPrice(ctx, sel)    the "from" price of the location step (or null)
//   validate(ctx, sel, step)  { field: { code, params, step } } for one step or 'all'
//   payload(ctx, sel)         { instance, createOptions: { provider, promocode } } for useCreateInstance().createInstance
import { ione } from "./adapters/ione.js";
import { ioneVpn } from "./adapters/ione-vpn.js";
import { keyweb } from "./adapters/keyweb.js";
import { ovhCloud, ovhDedicated, ovhVps } from "./adapters/ovh.js";

export const ADAPTERS = {
  ione,
  "ione-vpn": ioneVpn,
  keyweb,
  "ovh vps": ovhVps,
  "ovh cloud": ovhCloud,
  "ovh dedicated": ovhDedicated,
};

export const getAdapter = (planType) => ADAPTERS[planType] ?? null;

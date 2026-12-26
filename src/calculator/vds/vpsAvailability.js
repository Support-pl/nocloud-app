// OVH VPS stock rules over an availability map { [planCode]: { available, linuxStatus, windowsStatus } }
// (the `meta.plans` of the sp action get_vps_availability). Missing data never blocks an order.

// the answer of the invoke -> the map; anything unexpected = no data = orderable
export const parseAvailability = (response) => response?.meta?.plans ?? {};

export function isPlanAvailable(map, planCode) {
  return map?.[planCode]?.available !== false;
}

// OVH reports linux and windows stock separately
export function isOsAvailable(map, planCode, osName = "") {
  const plan = map?.[planCode];

  if (!plan) return true;
  const status = /windows/i.test(osName) ? plan.windowsStatus : plan.linuxStatus;

  return status === undefined || status === "available";
}

// a tariff whose whole OS list is out of stock is not orderable either: the
// plan-level status only covers the range, not the images bound to it
export function hasOrderableOs(map, planCode, osNames = []) {
  if (!map?.[planCode] || osNames.length < 1) return true;

  return osNames.some((name) => isOsAvailable(map, planCode, name));
}

export function isCodeOrderable(map, planCode, osNames = []) {
  return isPlanAvailable(map, planCode) && hasOrderableOs(map, planCode, osNames);
}

// the OS addons (uuid -> title) of the products of a plan code
export function planOsNames(plan, addons, planCode) {
  const uuids = new Set(
    Object.entries(plan?.products ?? {})
      .filter(([key]) => key.split(" ")[1] === planCode)
      .flatMap(([, product]) => product.addons ?? []),
  );

  return addons
    .filter((addon) => uuids.has(addon.uuid) && addon.meta?.type === "os")
    .map(({ title }) => title);
}

// the order itself is allowed: orderable code and the chosen OS in stock
export function isOrderable(map, plan, addons, planCode, osName) {
  return (
    isCodeOrderable(map, planCode, planOsNames(plan, addons, planCode)) &&
    isOsAvailable(map, planCode, osName)
  );
}

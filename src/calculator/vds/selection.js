// The one state object of the order calculator. Everything else (steps, periods, products, prices,
// validation, payload) is computed from it by the adapters.
//
// Units are the ones the old calculator kept in `options` and converts exactly like it when the payload is built:
//   resources.cpu        vCPU / cores
//   resources.ram        GB (payload: ram * 1024)
//   resources.disk.size  MB (payload drive_size as is)
//   resources.disk.type  "SSD" | "HDD" | "SSD + HDD"
// For products with a fixed size (every plan with products) cpu/ram come from the product, disk is the product
// default the customer may change (ione); `reconcile` / `selectProduct` of the adapter keep them in line.

export function createSelection(overrides = {}) {
  const base = {
    showcaseId: "",
    locationId: "",
    planId: "",
    productSize: "", // product title (ione/keyweb/ovh)
    period: "", // "Hourly" | "Daily" | "Monthly" | "Annually" | "Biennially"
    highCPU: false,
    resources: { cpu: 1, ram: 1, disk: { type: "SSD", size: 0 } },
    network: { public: { count: 1 }, private: { count: 0 } },
    os: { id: "", name: "" }, // id: numeric template id (ione/proxmox) or the OS image id (ovh cloud)
    addons: [], // addon uuids chosen by the customer (the OS addon of ovh vps / keyweb is derived from os.name)
    // provider specific, only what cannot be derived:
    //   ovh: { planCode, planPicked }   keyweb/ione: {}
    config: {},
    access: { vmName: "", username: "", password: "", sshKey: "", hostname: "" },
    promocodeUuid: "",
    serviceId: "",
    namespaceId: "",
  };

  return merge(base, overrides);
}

// deep merge for plain objects; arrays and primitives are replaced
export function merge(target, patch) {
  const result = Array.isArray(target) ? [...target] : { ...target };

  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value === undefined) continue;
    if (value && typeof value === "object" && !Array.isArray(value) && target?.[key] && typeof target[key] === "object" && !Array.isArray(target[key])) {
      result[key] = merge(target[key], value);
    } else {
      result[key] = Array.isArray(value) ? [...value] : value && typeof value === "object" ? merge({}, value) : value;
    }
  }

  return result;
}

export const withPatch = (selection, patch) => merge(selection, patch);

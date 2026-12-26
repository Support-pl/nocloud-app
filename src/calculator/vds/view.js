// What the step components show (pure): product cards, image groups, readable units.
import { isHighCPUProduct } from "./lib.js";

const dynamicCatalog = (ctx, plan) =>
  plan?.kind === "DYNAMIC" ? (ctx.plans.find(({ uuid }) => uuid === plan.meta?.linkedPlan) ?? null) : plan;

// the resources of a size (product title) for the cards, any period: { cpu, ram (GB), disk (GB), group }
export function productInfo(ctx, sel, title) {
  const matches = [];

  ctx.filteredPlans.forEach((plan) => {
    const catalog = dynamicCatalog(ctx, plan);

    Object.values(catalog?.products ?? {}).forEach((product) => {
      if (product.title === title) matches.push({ product, catalog });
    });
  });

  const found = matches.find(({ product, catalog }) => isHighCPUProduct(product, catalog) === !!sel.highCPU) ?? matches[0];

  if (!found) return { title, cpu: 0, ram: 0, disk: 0, group: undefined };
  const { resources = {}, group } = found.product;
  // keyweb counts ram in GB and disk in GB, the others in MB
  const keyweb = found.catalog.type === "keyweb";

  return {
    title,
    cpu: resources.cpu ?? 0,
    ram: keyweb ? (resources.ram ?? 0) : +((resources.ram ?? 0) / 1024).toFixed(1),
    disk: keyweb ? (resources.disk ?? 0) : +((resources.disk ?? 0) / 1024).toFixed(1),
    group,
  };
}

// "Windows_Server_2016_Standard" -> { title: "Windows Server", version: "2016 Standard" }
export function splitImageName(rawName = "") {
  const name = rawName.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const match = name.match(/^(.*?)[\s-]*(\d[\d.]*.*)$/);

  if (!match) return { title: name, version: "" };
  const [, title, version] = match;

  return { title: title.replace(/[-\s]+$/, "").trim() || name, version };
}

// images -> cards of one OS with a version list
export function groupImages(images = []) {
  const map = new Map();

  images.forEach((image, index) => {
    if (image.warning || image.name.includes("none")) {
      map.set(`single-${index}`, { title: image.name.replace(/_/g, " ").replace(/\s+/g, " ").trim(), versions: [{ image, version: "" }] });
      return;
    }
    const { title, version } = splitImageName(image.name);
    const key = title.toLowerCase();

    if (!map.has(key)) map.set(key, { title, versions: [] });
    map.get(key).versions.push({ image, version });
  });

  map.forEach((group) => group.versions.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true })));

  return [...map.values()];
}

// MB -> "40 GB" / "1.5 TB"
export function formatSize(megabytes = 0) {
  const gb = megabytes / 1024;

  if (gb >= 1024) return `${+(gb / 1024).toFixed(1)} TB`;
  if (gb >= 1) return `${+gb.toFixed(1)} GB`;
  return `${+megabytes.toFixed(0)} MB`;
}

// the addon groups the "addons" step shows: ione lists the addons of the plan by `group`, the others come
// from the adapter; every group is { name, items: [{ uuid, title, price, required, description }] }
export function addonGroupsOf(adapter, ctx, sel, plan, product) {
  if (adapter.addonGroups) {
    return Object.entries(adapter.addonGroups(ctx, sel))
      .map(([name, items]) => ({ name, items: Object.values(items).sort((a, b) => (a.price ?? 0) - (b.price ?? 0)) }))
      .filter(({ items }) => items.length > 0);
  }

  const uuids = [...(product?.addons ?? []), ...(plan?.addons ?? [])];
  const groups = new Map();

  ctx.addons
    .filter(({ uuid }) => uuids.includes(uuid))
    .forEach((addon) => {
      const name = addon.group || "addons";

      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ uuid: addon.uuid, title: addon.title, price: addon.periods?.[product?.period], required: false, description: addon.description });
    });

  return [...groups.entries()].map(([name, items]) => ({ name, items }));
}

// Generates the API fixtures in ./api from plain data. Run: node tests/calculator/fixtures/generate.mjs
// Shapes follow the REST gateway / connect JSON of nocloud-proto (camelCase, int64 as keys of periods).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "api");
fs.mkdirSync(out, { recursive: true });
const write = (name, data) =>
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 2) + "\n");

const H = 3600;
const M = 2592000;
const Y = 31536000;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ---- ids
const SP = { ione: id(101), proxmox: id(102), vpn: id(103), keyweb: id(104), ovh: id(105) };
const SC = {
  vds: id(201), vdc: id(202), proxmox: id(203), vpn: id(204), keyweb: id(205),
  ovhVps: id(206), ovhCloud: id(207), ovhDedicated: id(208),
};
const PL = {
  ioneStatic: id(301), ioneDynamic: id(302), ioneDynamicHcpu: id(303), ioneLinked: id(304),
  ioneLinkedHcpu: id(305), proxmox: id(306), vpn: id(307), keyweb: id(308),
  ovhVps: id(309), ovhCloud: id(310), ovhDedicated: id(311),
};

// ---- currencies / account
const byn = { id: 1, title: "BYN", code: "BYN", precision: 2, rounding: "ROUND_HALF", default: true, public: true };
const usd = { id: 2, title: "USD", code: "USD", precision: 2, rounding: "ROUND_HALF", public: true };
write("currencies", {
  currencies: [byn, { ...usd }],
  rates: [{ from: byn, to: usd, rate: 0.3 }],
});
write("account", {
  uuid: id(900),
  title: "Test User",
  currency: byn,
  balance: 1000,
  data: {
    ssh_keys: [{ title: "laptop", value: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAItestkey laptop" }],
  },
});
write("namespaces", { pool: [{ uuid: id(901), title: "Test User", access: { level: "ROOT", namespace: id(901) } }] });
write("services", { pool: [] });
write("services-existing", {
  pool: [{ uuid: id(902), title: "Test User", status: "UP", instancesGroups: [] }],
});

// ---- providers
const loc = (lid, title, type, region) => ({ id: lid, title, type, extra: { region }, x: 520, y: 150 });
const templates = {
  1: { name: "CentOS_7.9", is_public: true, min_size: 10240 },
  2: { name: "Ubuntu_22.04", is_public: true, min_size: 10240 },
  3: { name: "Windows_Server_2022", is_public: true, min_size: 40960 },
  4: { name: "Hidden_Image", is_public: true, min_size: 10240 },
  5: { name: "Private_Image", is_public: false, min_size: 10240 },
  "tpl-custom": { name: "Custom_Image", is_public: true, min_size: 10240 },
};
const providers = [
  {
    uuid: SP.ione, title: "IONE Minsk", type: "ione",
    locations: [loc("minsk", "Minsk", "ione", "minsk"), loc("brest", "Brest", "ione", "brest")],
    publicData: { templates },
    vars: { min_drive_size: { value: { SSD: 20, HDD: 50 } }, max_drive_size: { value: { SSD: 480, HDD: 960 } } },
    meta: {},
  },
  {
    uuid: SP.proxmox, title: "Proxmox Warsaw", type: "proxmox",
    locations: [loc("warsaw", "Warsaw", "proxmox", "warsaw")],
    publicData: { templates: { 9001: { name: "Ubuntu_22.04", is_public: true }, 9002: { name: "Debian_12", is_public: true } } },
    vars: {}, meta: {},
  },
  {
    uuid: SP.vpn, title: "VPN Netherlands", type: "ione",
    locations: [loc("nl", "Netherlands", "ione", "nl")],
    publicData: { templates: { 11: { name: "Ubuntu_22.04", is_public: true } } },
    vars: {}, meta: {},
  },
  {
    uuid: SP.keyweb, title: "Keyweb DE", type: "keyweb",
    locations: [loc("de", "Germany", "keyweb", "de")],
    publicData: {}, vars: {}, meta: {},
  },
  {
    uuid: SP.ovh, title: "OVH", type: "ovh",
    locations: [
      loc("vps-gra", "Gravelines", "ovh vps", "GRA"),
      loc("vps-waw", "Warsaw", "ovh vps", "WAW"),
      loc("cloud-gra9", "Gravelines (cloud)", "ovh cloud", "GRA9"),
      loc("cloud-waw1", "Warsaw (cloud)", "ovh cloud", "WAW1"),
      loc("ded-rbx", "Roubaix", "ovh dedicated", "rbx"),
    ],
    publicData: {}, vars: {}, meta: {},
  },
];
write("providers", { pool: providers });

// ---- showcases
const promo = (title, description) => ({
  en: { title, previewEnable: false, service: { description } },
  ru: { title, previewEnable: false, service: { description } },
});
const showcase = (uuid, title, type, sp, plans, locations, def, extra = {}) => ({
  uuid,
  title,
  icon: "",
  locations: locations.map((l) => ({ ...l, id: `${title.replaceAll(" ", "_")}-${l.id}` })),
  items: plans.map((plan) => ({
    plan,
    servicesProvider: sp,
    locations: locations.map((l) => `${title.replaceAll(" ", "_")}-${l.id}`),
  })),
  main: { default: def },
  meta: extra.meta ?? {},
  promo: promo(title, `<p>${title}: location description</p>`),
});
const pl = (l) => providers.flatMap((p) => p.locations).find((x) => x.id === l);
const showcases = [
  showcase(SC.vds, "VDS", "ione", SP.ione, [PL.ioneStatic], [pl("minsk"), pl("brest")], "minsk"),
  showcase(SC.vdc, "VDC", "ione", SP.ione, [PL.ioneDynamic, PL.ioneDynamicHcpu, PL.ioneLinked, PL.ioneLinkedHcpu], [pl("minsk")], "minsk"),
  showcase(SC.proxmox, "Proxmox", "proxmox", SP.proxmox, [PL.proxmox], [pl("warsaw")], "warsaw"),
  showcase(SC.vpn, "VPN", "ione-vpn", SP.vpn, [PL.vpn], [pl("nl")], "nl", { meta: { type: "ione-vpn" } }),
  showcase(SC.keyweb, "Keyweb", "keyweb", SP.keyweb, [PL.keyweb], [pl("de")], "de"),
  showcase(SC.ovhVps, "OVH VPS", "ovh", SP.ovh, [PL.ovhVps], [pl("vps-gra"), pl("vps-waw")], "vps-gra"),
  showcase(SC.ovhCloud, "OVH Cloud", "ovh", SP.ovh, [PL.ovhCloud], [pl("cloud-gra9"), pl("cloud-waw1")], "cloud-gra9"),
  showcase(SC.ovhDedicated, "OVH Dedicated", "ovh", SP.ovh, [PL.ovhDedicated], [pl("ded-rbx")], "ded-rbx"),
];
write("showcases", { showcases });

// ---- addons
const addons = [];
const addon = (n, a) => {
  const result = {
    uuid: id(1000 + n), public: true, system: false, group: "", meta: {}, periods: {}, kind: "PREPAID", ...a,
  };
  addons.push(result);
  return result.uuid;
};

// ione addons (custom, grouped by title; same meta.tag = mutually exclusive)
const A = {};
A.backupDaily = addon(1, { title: "Daily backup", group: "Backups", meta: { tag: "backup" }, periods: { [M]: 8, [Y]: 80 } });
A.backupWeekly = addon(2, { title: "Weekly backup", group: "Backups", meta: { tag: "backup" }, periods: { [M]: 4, [Y]: 40 } });
A.monitoring = addon(3, { title: "Monitoring", group: "Services", meta: { tag: "monitoring" }, periods: { [M]: 3, [Y]: 30 } });
A.extraIp = addon(4, { title: "Extra IPv4", group: "Services", periods: { [M]: 5, [Y]: 50 } });

// keyweb addons (system, group = plan uuid)
const kw = (n, title, key, type, mp, yp) =>
  addon(n, { title, system: true, group: PL.keyweb, meta: { key, ...(type ? { type } : {}) }, periods: { [M]: mp, [Y]: yp } });
A.kwUbuntu = kw(10, "Ubuntu 22.04", "os-ubuntu-2204", "Linux OS", 0, 0);
A.kwDebian = kw(11, "Debian 12", "os-debian-12", "Linux OS", 0, 0);
A.kwWindows = kw(12, "Windows Server 2022", "os-windows-2022", "Windows OS", 8, 88);
A.kwBackup0 = kw(13, "No backup", "0|No Backup", null, 0, 0);
A.kwBackup1 = kw(14, "Weekly backup", "1|Backup weekly", null, 4, 40);
A.kwBackup2 = kw(15, "Daily backup", "2|Backup daily", null, 9, 90);

// ovh vps addons
const os = (n, title, key, mp, yp) =>
  addon(n, { title, system: true, group: PL.ovhVps, meta: { key, type: "os" }, periods: { ...(mp !== undefined ? { [M]: mp } : {}), ...(yp !== undefined ? { [Y]: yp } : {}) } });
A.vpsUbuntu = os(20, "Ubuntu 22.04 LTS", "vps-os-ubuntu", 0, 0);
A.vpsDebian = os(21, "Debian 12", "vps-os-debian", 0, 0);
A.vpsWin22 = os(22, "Windows Server 2022", "vps-os-win2022", 25, 275);
A.vpsWin19 = os(23, "Windows Server 2019", "vps-os-win2019", 20); // no annual price: not sold for a year
A.vpsBackup = addon(24, { title: "Automated backup", system: true, group: PL.ovhVps, meta: { key: "automatedBackup" }, periods: { [M]: 3, [Y]: 33 } });
A.vpsSnapshot = addon(25, { title: "Snapshot", system: true, group: PL.ovhVps, meta: { key: "snapshot" }, periods: { [M]: 0, [Y]: 0 } });
A.vpsSnapshotPlus = addon(26, { title: "Snapshot plus", system: true, group: PL.ovhVps, meta: { key: "snapshot-plus" }, periods: { [M]: 2, [Y]: 22 } });
A.vpsDisk = addon(27, { title: "Additional disk 100 GB", system: true, group: PL.ovhVps, meta: { key: "additionaldisk-100" }, periods: { [M]: 10, [Y]: 110 } });
const vpsAddons = [A.vpsUbuntu, A.vpsDebian, A.vpsWin22, A.vpsWin19, A.vpsBackup, A.vpsSnapshot, A.vpsSnapshotPlus, A.vpsDisk];

// ovh dedicated addons, one set per duration ("<duration> <planCode> <addonKey>")
const ded = {};
const dedAddon = (n, duration, planCode, key, title, group, price) =>
  addon(n, {
    title,
    system: group === "network",
    group: group === "network" ? PL.ovhDedicated : "",
    meta: { id: `${duration} ${planCode} ${key}`, key },
    periods: { [duration === "P1Y" ? Y : M]: price },
  });
let dn = 40;
for (const [duration, mult] of [["P1M", 1], ["P1Y", 11]]) {
  for (const planCode of ["24ska01", "24sk20"]) {
    const list = [];
    list.push(dedAddon(dn++, duration, planCode, "ram-32g-ecc-2400", "32 GB DDR4 ECC", "res", 0));
    list.push(dedAddon(dn++, duration, planCode, "ram-64g-ecc-2400", "64 GB DDR4 ECC", "res", 20 * mult));
    list.push(dedAddon(dn++, duration, planCode, "ram-128g-ecc-2400", "128 GB DDR4 ECC", "res", 60 * mult));
    list.push(dedAddon(dn++, duration, planCode, `softraid-2x480ssd-${planCode}`, "2x480 GB SSD", "res", 0));
    list.push(dedAddon(dn++, duration, planCode, `softraid-2x960ssd-${planCode}`, "2x960 GB SSD", "res", 15 * mult));
    list.push(dedAddon(dn++, duration, planCode, `softraid-2x2000sa-${planCode}`, "2x2 TB HDD", "res", 10 * mult));
    list.push(dedAddon(dn++, duration, planCode, "bandwidth-500-unguaranteed", "500 Mbps public", "network", 0));
    list.push(dedAddon(dn++, duration, planCode, "bandwidth-1000-unguaranteed", "1 Gbps public", "network", 10 * mult));
    list.push(dedAddon(dn++, duration, planCode, "vrack-bandwidth-100", "", "network", 5 * mult));
    ded[`${duration} ${planCode}`] = list;
  }
}
write("addons", { addons });

// ---- plans
const product = (o) => ({
  kind: "PREPAID", price: 0, period: M, resources: {}, meta: {}, sorter: 0, public: true, group: "", addons: [], ...o,
});
const planBase = (o) => ({
  public: true, kind: "STATIC", resources: [], products: {}, meta: {}, addons: [], properties: {}, fee: null, ...o,
});
const res = (key, price, period = M) => ({ key, kind: "PREPAID", price, period });

// ione STATIC: 5 sizes (<6 => slider UI, default product is the second one) x (monthly, annual); Pro has an installation fee and a product-level addon
const sizes = [
  ["Start", 1, 1024, 20480, 10, 105],
  ["Basic", 1, 2048, 40960, 20, 210],
  ["Standard", 2, 4096, 61440, 35, 367.5],
  ["Pro", 4, 8192, 102400, 60, 630],
  ["Business", 6, 12288, 204800, 100, 1050],
];
const ioneProducts = {};
sizes.forEach(([title, cpu, ram, disk, pm, py], i) => {
  const slug = title.toLowerCase();
  for (const [suffix, price, period] of [["m", pm, M], ["y", py, Y]]) {
    ioneProducts[`${slug}-${suffix}`] = product({
      title, price, period, sorter: i + 1,
      resources: { cpu, ram, disk, drive_type: "SSD" },
      ...(title === "Pro" ? { installationFee: 15, addons: [A.extraIp] } : {}),
    });
  }
});
const ioneResourcesStatic = [res("ips_public", 3.6)];
const ioneDynResources = (cpu) => [
  res("cpu", cpu), res("ram", 7.2), res("drive_ssd", 0.36), res("drive_hdd", 0.18),
  res("ips_public", 3.6), res("ips_private", 1.8),
];
const diskMeta = { minDiskSize: { SSD: 20, HDD: 50 }, maxDiskSize: { SSD: 480, HDD: 960 } };

const linked = (hcpu) => {
  const list = [
    ["Nano", 1, 1024, 20480], ["Micro", 1, 2048, 30720], ["Small", 2, 4096, 40960],
    ["Medium", 4, 8192, 81920], ["Large", 8, 16384, 163840],
  ];
  const products = {};
  list.forEach(([title, cpu, ram, disk], i) => {
    products[title.toLowerCase()] = product({
      title, period: H, price: 0.05 * (i + 1), sorter: i + 1,
      resources: { cpu: hcpu ? cpu * 2 : cpu, ram, disk },
    });
  });
  return products;
};

const plans = [
  planBase({
    uuid: PL.ioneStatic, title: "VDS prepaid", type: "ione", kind: "STATIC",
    resources: ioneResourcesStatic, products: ioneProducts,
    meta: { auto_start: true, ...diskMeta, hidedOs: ["4"] },
    addons: [A.backupDaily, A.backupWeekly, A.monitoring],
  }),
  planBase({
    uuid: PL.ioneDynamic, title: "VDC pay as you go", type: "ione", kind: "DYNAMIC",
    resources: ioneDynResources(14.4), meta: { auto_start: true, linkedPlan: PL.ioneLinked, ...diskMeta },
  }),
  planBase({
    uuid: PL.ioneDynamicHcpu, title: "VDC pay as you go hCPU", type: "ione", kind: "DYNAMIC",
    resources: ioneDynResources(28.8), meta: { auto_start: true, linkedPlan: PL.ioneLinkedHcpu, highCPU: true, ...diskMeta },
  }),
  planBase({ uuid: PL.ioneLinked, title: "VDC sizes", type: "ione", kind: "STATIC", public: true, products: linked(false), meta: {} }),
  planBase({ uuid: PL.ioneLinkedHcpu, title: "VDC sizes hCPU", type: "ione", kind: "STATIC", public: true, products: linked(true), meta: { highCPU: true } }),
];

// proxmox: the high-CPU variant is a product of the same plan sharing the title
const pxProducts = {};
[["Start", 1, 2048, 30720, 12, 18], ["Basic", 2, 4096, 61440, 24, 36], ["Pro", 4, 8192, 122880, 48, 72]].forEach(
  ([title, cpu, ram, disk, price, hprice], i) => {
    pxProducts[title.toLowerCase()] = product({ title, price, sorter: i + 1, resources: { cpu, ram, disk, drive_type: "SSD" } });
    pxProducts[`${title.toLowerCase()}-hcpu`] = product({
      title, price: hprice, sorter: i + 1, resources: { cpu: cpu * 2, ram, disk, drive_type: "SSD" }, meta: { highCPU: true },
    });
  },
);
plans.push(
  planBase({
    uuid: PL.proxmox, title: "Proxmox VPS", type: "proxmox", kind: "STATIC",
    resources: [res("drive_ssd", 0), res("ips_public", 0)], products: pxProducts,
    meta: { auto_start: true, ...diskMeta },
  }),
  planBase({
    uuid: PL.vpn, title: "VPN", type: "ione-vpn", kind: "STATIC",
    products: {
      "P1M vpn-basic": product({ title: "VPN", price: 5, period: M, resources: { cpu: 1, ram: 1024, drive_size: 10240 } }),
      "P1Y vpn-basic": product({ title: "VPN", price: 50, period: Y, resources: { cpu: 1, ram: 1024, drive_size: 10240 } }),
    },
    meta: { auto_start: true },
  }),
);

// keyweb
const kwProducts = {};
[["KVM 1", 101, 12, 120, 2, 4, 50], ["KVM 2", 201, 24, 240, 4, 8, 100], ["KVM 3", 301, 48, 480, 8, 16, 200]].forEach(
  ([title, keywebId, pm, py, cpu, ram, disk], i) => {
    for (const [suffix, price, period] of [["m", pm, M], ["y", py, Y]]) {
      kwProducts[`${title.replace(" ", "").toLowerCase()}-${suffix}`] = product({
        title, price, period, sorter: i + 1, resources: { cpu, ram, disk }, meta: { keywebId, description: `<p>${title}</p>` },
      });
    }
  },
);
plans.push(
  planBase({
    uuid: PL.keyweb, title: "Keyweb VPS", type: "keyweb", kind: "STATIC", products: kwProducts,
    meta: { auto_start: true }, addons: [A.kwUbuntu, A.kwDebian, A.kwWindows, A.kwBackup0, A.kwBackup1, A.kwBackup2],
  }),
);

// ovh vps
const vpsProducts = {};
[["VPS-1", "vps-2025-model1", 4, 8192, 76800, 6.5, 70, ["GRA", "WAW"]],
 ["VPS-2", "vps-2025-model2", 6, 12288, 102400, 12, 130, ["GRA", "WAW"]],
 ["VPS-3", "vps-2025-model3", 8, 24576, 204800, 24, 260, ["GRA"]]].forEach(([title, code, cpu, ram, disk, pm, py, dc]) => {
  for (const [duration, price, period] of [["P1M", pm, M], ["P1Y", py, Y]]) {
    vpsProducts[`${duration} ${code}`] = product({
      title, price, period, group: title,
      resources: { cpu, ram, drive_size: disk },
      meta: { datacenter: dc, addons: [] },
      addons: code === "vps-2025-model3" ? vpsAddons.filter((u) => u !== A.vpsWin19) : vpsAddons,
    });
  }
});
plans.push(
  planBase({ uuid: PL.ovhVps, title: "OVH VPS", type: "ovh vps", kind: "STATIC", products: vpsProducts, addons: vpsAddons, meta: { auto_start: true } }),
);

// ovh cloud: GRA9 has three plans, WAW1 exactly one
const cloudOs = [
  { name: "Debian 12", id: "7f1c5b0e-1111-4aaa-8bbb-000000000001" },
  { name: "Ubuntu 22.04", id: "7f1c5b0e-1111-4aaa-8bbb-000000000002" },
];
const cloudProducts = {};
[["B3-8", "b3-8", 2, 8000, 51200, 0.04, 24, "GRA9"],
 ["B3-16", "b3-16", 4, 16000, 102400, 0.08, 48, "GRA9"],
 ["B3-32", "b3-32", 8, 32000, 204800, 0.16, 96, "GRA9"],
 ["D2-4", "d2-4", 2, 4000, 25600, 0.02, 12, "WAW1"]].forEach(([title, code, cpu, ram, disk, ph, pm, region]) => {
  for (const [duration, price, period] of [["P1H", ph, H], ["P1M", pm, M]]) {
    cloudProducts[`${duration} ${code}`] = product({
      title, price, period, group: title,
      resources: { cpu, ram, drive_size: disk, gpu_name: "", gpu_count: 0, period: duration, traffic: 0, network: 500 },
      meta: { datacenter: [region], region, os: cloudOs, addons: [] },
    });
  }
});
plans.push(planBase({ uuid: PL.ovhCloud, title: "OVH Cloud", type: "ovh cloud", kind: "STATIC", products: cloudProducts, meta: { auto_start: true } }));

// ovh dedicated
const dedProducts = {};
[["KS-A", "24ska01", 4, 49, 490], ["KS-B", "24sk20", 8, 89, 890]].forEach(([title, code, cpu, pm, py]) => {
  for (const [duration, price, period] of [["P1M", pm, M], ["P1Y", py, Y]]) {
    dedProducts[`${duration} ${code}`] = product({
      title, price, period, group: "KS-1", installationFee: 49,
      resources: { cpu },
      meta: {
        datacenter: ["rbx", "gra"],
        addons: ["ram-32g-ecc-2400", `softraid-2x480ssd-${code}`],
        os: ["ubuntu2204-server_64", "debian12_64"],
        description: `<p>${title}</p>`,
      },
      addons: ded[`${duration} ${code}`],
    });
  }
});
plans.push(
  planBase({
    uuid: PL.ovhDedicated, title: "OVH Dedicated", type: "ovh dedicated", kind: "STATIC", products: dedProducts,
    resources: [res("ram-32g-ecc-2400", 0), res("softraid-2x480ssd-24ska01", 0), res("softraid-2x480ssd-24sk20", 0)],
    addons: [], meta: { auto_start: true }, // addons are attached to the products (per duration and planCode)
  }),
);
write("plans", { pool: plans });

// ---- availability (response of the sp invoke get_vps_availability), by datacenter
const av = (status, linux = status, windows = status, extra = {}) => ({
  available: status === "available", status, linuxStatus: linux, windowsStatus: windows, daysBeforeDelivery: 0, code: "", ...extra,
});
write("availability", {
  // everything in stock
  ok: {
    GRA: { "vps-2025-model1": av("available"), "vps-2025-model2": av("available"), "vps-2025-model3": av("available") },
    WAW: { "vps-2025-model1": av("available"), "vps-2025-model2": av("available") },
  },
  // model2: no windows images; model3: out of stock entirely
  stock: {
    GRA: {
      "vps-2025-model1": av("available"),
      "vps-2025-model2": av("available", "available", "out-of-stock"),
      "vps-2025-model3": av("out-of-stock"),
    },
    WAW: { "vps-2025-model1": av("available"), "vps-2025-model2": av("available") },
  },
  // the default tariff (model2) is out of stock: the default must fall to the first orderable one
  model2Out: {
    GRA: {
      "vps-2025-model1": av("available"),
      "vps-2025-model2": av("out-of-stock"),
      "vps-2025-model3": av("available"),
    },
    WAW: { "vps-2025-model1": av("available"), "vps-2025-model2": av("available") },
  },
  // "error" is answered with HTTP 500 by the mock: no data = orderable
});

// ---- promocode: a 20% discount on plan prices (applySale mock scales products and resources)
write("promocodes", {
  code: "SAVE20",
  factor: 0.8,
  promocode: { uuid: id(950), title: "Save 20", code: "SAVE20", status: "ACTIVE", condition: "USABLE" },
});
console.log("fixtures written to", out);

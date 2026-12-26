// Scenarios driven through the OLD UI. `run(h, golden)` ends in the state to record; unless `order: false`
// the runner then clicks Create + OK and records the requests.
import fs from "node:fs";

const SC = {
  vds: "00000000-0000-4000-8000-000000000201",
  vdc: "00000000-0000-4000-8000-000000000202",
  proxmox: "00000000-0000-4000-8000-000000000203",
  vpn: "00000000-0000-4000-8000-000000000204",
  keyweb: "00000000-0000-4000-8000-000000000205",
  ovhVps: "00000000-0000-4000-8000-000000000206",
  ovhCloud: "00000000-0000-4000-8000-000000000207",
  ovhDedicated: "00000000-0000-4000-8000-000000000208",
};
const PASSWORD = "Xk9-vQ2_mP7+zLw4Rt";
const goldenDir = new URL("../fixtures/golden/", import.meta.url);
const readGolden = (name) => JSON.parse(fs.readFileSync(new URL(`${name}.json`, goldenDir), "utf8"));

// ione family: location -> plan (size, period) -> os (name, password) [-> addons]
async function ione(h, { size, period, os = "Ubuntu", name = "web-1", hcpu = false }) {
  await h.next();
  if (hcpu) await h.page.locator(".hcpu-block .ant-switch").click();
  await h.product(size);
  if (period) await h.period(period);
  await h.next();
  await h.os(os);
  await h.fillName(name);
  if (h.logged) await h.fillPassword(PASSWORD);
  if ((await h.pageState()).panels.includes("addons")) await h.next();
}

async function snapshotNote(h, golden, key) {
  golden[key] = await h.snap();
}

export const scenarios = [
  {
    name: "ione-static-monthly",
    description: "ione STATIC, Standard, monthly, no addons, no service yet (PUT /services)",
    options: { logged: true },
    query: `service=${SC.vds}`,
    run: (h) => ione(h, { size: "Standard", period: "Monthly" }),
  },
  {
    name: "ione-static-annual-fee",
    description: "ione STATIC, Pro, annually (installation fee 15), existing service (PATCH /services)",
    options: { logged: true, existingService: true },
    query: `service=${SC.vds}`,
    run: (h) => ione(h, { size: "Pro", period: "Yearly" }),
    bug: "installation fee is scaled together with the periodic price for Annually (price += fee before the period switch)",
  },
  {
    name: "ione-static-addons-tags",
    description: "ione STATIC, Standard monthly; Daily backup then Weekly backup (same meta.tag => exclusive) + Monitoring",
    options: { logged: true },
    query: `service=${SC.vds}`,
    async run(h) {
      await ione(h, { size: "Standard", period: "Monthly" });
      await h.addon("Daily backup");
      await h.addon("Monitoring");
      await h.addon("Weekly backup");
    },
  },
  {
    name: "ione-static-product-addon",
    description: "ione STATIC, Pro monthly with the product-level addon Extra IPv4",
    options: { logged: true },
    query: `service=${SC.vds}`,
    async run(h) {
      await ione(h, { size: "Pro", period: "Monthly" });
      await h.addon("Extra IPv4");
    },
  },
  {
    name: "ione-static-promocode",
    description: "ione STATIC, Standard monthly with promocode SAVE20 (-20% on plan prices)",
    options: { logged: true },
    query: `service=${SC.vds}`,
    async run(h) {
      await ione(h, { size: "Standard", period: "Monthly" });
      await h.promocode("SAVE20");
    },
  },
  {
    name: "ione-static-nonnumeric-os",
    description: "ione STATIC, CentOS first then a template with a non-numeric id (old code keeps the previous numeric id)",
    options: { logged: true },
    query: `service=${SC.vds}`,
    async run(h) {
      await h.next();
      await h.product("Basic");
      await h.next();
      await h.os("CentOS");
      await h.os("Custom Image");
      await h.fillName("custom-1");
      await h.fillPassword(PASSWORD);
      await h.next();
    },
    bug: "template_id of the previously chosen numeric template is sent for a template with a non-numeric id",
  },
  {
    name: "ione-dynamic-hourly",
    description: "ione DYNAMIC hourly (linkedPlan products), Small, pay-as-you-go",
    options: { logged: true },
    query: `service=${SC.vdc}`,
    run: (h) => ione(h, { size: "Small", period: "Hourly" }),
  },
  {
    name: "ione-dynamic-hcpu",
    description: "ione DYNAMIC hourly with the highCPU switch on (plan-level highCPU), Medium",
    options: { logged: true },
    query: `service=${SC.vdc}`,
    run: (h) => ione(h, { size: "Medium", period: "Hourly", hcpu: true }),
  },
  {
    name: "proxmox-hcpu",
    description: "proxmox (aliased to ione in the UI), Basic with the product-level highCPU variant, monthly",
    options: { logged: true },
    query: `service=${SC.proxmox}`,
    run: (h) => ione(h, { size: "Basic", period: "Monthly", hcpu: true }),
  },
  {
    name: "proxmox-plain",
    description: "proxmox, Pro without highCPU, monthly",
    options: { logged: true },
    query: `service=${SC.proxmox}`,
    run: (h) => ione(h, { size: "Pro", period: "Monthly" }),
  },
  {
    name: "ione-vpn-monthly",
    description: "ione-vpn: only the location step, os/name/password are filled by the page",
    options: { logged: true },
    query: `service=${SC.vpn}`,
    async run(h, golden) {
      await h.settle(1000);
      golden.note = "password is generated randomly; vmName is generated from the os name";
    },
  },
  {
    name: "ione-vpn-annual",
    description: "ione-vpn annually",
    options: { logged: true },
    query: `service=${SC.vpn}`,
    async run(h) {
      await h.settle(1000);
      await h.period("Yearly");
    },
  },
  {
    name: "keyweb-monthly-backup",
    description: "keyweb KVM 2 monthly, Debian, weekly backup",
    options: { logged: true },
    query: `service=${SC.keyweb}`,
    async run(h) {
      await h.next();
      await h.product("KVM 2");
      await h.period("Monthly");
      await h.next();
      await h.os("Debian");
      await h.fillName("kw-1");
      await h.fillPassword(PASSWORD);
      await h.next();
      await h.selectRow(/Backup/i, "Weekly backup");
    },
  },
  {
    name: "keyweb-annual-period-change",
    description: "keyweb KVM 3: os/name chosen on monthly, then the period is switched to yearly (old code wipes the hostname)",
    options: { logged: true },
    query: `service=${SC.keyweb}`,
    async run(h) {
      await h.next();
      await h.product("KVM 3");
      await h.period("Monthly");
      await h.next();
      await h.os("Ubuntu");
      await h.fillName("kw-2");
      await h.fillPassword(PASSWORD);
      await h.period("Yearly");
      await h.next();
      await h.selectRow(/Backup/i, "Daily backup");
    },
    bug: "config.hostname is lost when the period (or tariff) changes after the name was typed",
  },
  {
    name: "ovh-vps-monthly-linux",
    description: "ovh vps, default tariff (second one), monthly, default OS (cheapest available), optional backup",
    options: { logged: true, availability: "ok" },
    query: `service=${SC.ovhVps}`,
    async run(h) {
      await h.next();
      await h.settle(800);
      await h.next();
      await h.fillName("vps-1");
      await h.next();
      await h.selectRow(/Backup/i, "Automated backup");
    },
  },
  {
    name: "ovh-vps-annual-windows",
    description: "ovh vps VPS-1 yearly with Windows Server 2022 (priced) and the extra disk addon",
    options: { logged: true, availability: "ok" },
    query: `service=${SC.ovhVps}`,
    async run(h) {
      await h.next();
      await h.product("VPS-1");
      await h.period("Yearly");
      await h.next();
      await h.os("Windows");
      await h.fillName("vps-win");
      await h.next();
      await h.selectRow(/Disk/i, "Additional disk");
    },
    bug: "the availability re-check right before the order re-runs the default OS pick and silently replaces the chosen Windows by the cheapest OS: the order is created with Debian while the summary showed (and charged) Windows",
    // what the order must contain for the selection the customer actually made
    expected(instance, selection) {
      const windows = "00000000-0000-4000-8000-000000001022";
      const debian = "00000000-0000-4000-8000-000000001021";

      instance.config.configuration.vps_os = selection.os.name;
      instance.addons = instance.addons.map((uuid) => (uuid === debian ? windows : uuid));
    },
  },
  {
    name: "ovh-vps-out-of-stock",
    description: "ovh vps VPS-3 is out of stock in GRA: the order button is disabled",
    options: { logged: true, availability: "stock" },
    query: `service=${SC.ovhVps}`,
    order: false,
    async run(h, golden) {
      await h.next();
      await h.product("VPS-3");
      await h.settle(800);
      golden.nextButton = await h.page.locator(".newCloud__calculate button.ant-btn-primary").last().innerText();
      golden.nextDisabled = await h.page.locator(".newCloud__calculate button.ant-btn-primary").last().isDisabled();
    },
  },
  {
    name: "ovh-vps-windows-out-of-stock",
    description: "ovh vps VPS-2 (default): linux in stock, windows out of stock => windows images are greyed, default os is linux",
    options: { logged: true, availability: "stock" },
    query: `service=${SC.ovhVps}`,
    async run(h, golden) {
      await h.next();
      await h.next();
      await h.fillName("vps-lin");
      golden.unavailableOs = await h.page.locator(".newCloud__template-item.unavailable .newCloud__template-name").allInnerTexts();
      golden.availableOs = await h.page.locator(".newCloud__template-item:not(.unavailable) .newCloud__template-name").allInnerTexts();
      await h.next();
    },
  },
  {
    name: "ovh-vps-default-falls-back",
    description: "ovh vps: the default tariff VPS-2 is out of stock => the first orderable tariff is picked",
    options: { logged: true, availability: "model2Out" },
    query: `service=${SC.ovhVps}`,
    async run(h) {
      await h.settle(1000);
      await h.next();
      await h.next();
      await h.fillName("vps-fb");
      await h.next();
    },
  },
  {
    name: "ovh-vps-availability-error",
    description: "ovh vps: get_vps_availability fails (500) => everything stays orderable",
    options: { logged: true, availability: "error" },
    query: `service=${SC.ovhVps}`,
    async run(h) {
      await h.next();
      await h.next();
      await h.fillName("vps-err");
      await h.next();
    },
  },
  {
    name: "ovh-cloud-hourly-ssh",
    description: "ovh cloud B3-16 hourly with an ssh key (config.ssh); pay-as-you-go",
    options: { logged: true },
    query: `service=${SC.ovhCloud}`,
    async run(h) {
      await h.next();
      await h.settle(800);
      await h.period("Hourly");
      await h.next();
      await h.fillName("cloud-1");
      await h.selectSsh("laptop");
    },
  },
  {
    name: "ovh-cloud-monthly",
    description: "ovh cloud B3-32 monthly",
    options: { logged: true },
    query: `service=${SC.ovhCloud}`,
    async run(h) {
      await h.next();
      await h.product("B3-32");
      await h.period("Monthly");
      await h.next();
      await h.fillName("cloud-2");
      await h.selectSsh("laptop");
    },
  },
  {
    name: "ovh-cloud-single-plan-location",
    description: "ovh cloud: a location with exactly one plan (WAW1) - the old default selection throws",
    options: { logged: true },
    query: `service=${SC.ovhCloud}`,
    order: false,
    async run(h) {
      await h.location("Warsaw");
      await h.next();
    },
    expectCrash: "sortedProducts.value[1].title throws when the location has a single plan; the plan is never selected",
  },
  {
    name: "ovh-dedicated-monthly",
    description: "ovh dedicated KS-A monthly: ram 64 GB, raid 2x960 SSD, public network 1 Gbps, installation fee",
    options: { logged: true },
    query: `service=${SC.ovhDedicated}`,
    async run(h) {
      await h.next();
      await h.product("KS-A");
      await h.next();
      await h.selectRow(/RAM/i, "64 GB");
      await h.selectRow(/Drive/i, "2x960");
      await h.next();
      await h.fillName("ded-1");
      await h.next();
      await h.selectRow(/Public network/i, "1 Gbps");
    },
  },
  {
    name: "ovh-dedicated-annual",
    description: "ovh dedicated KS-B yearly with the default ram/disk",
    options: { logged: true },
    query: `service=${SC.ovhDedicated}`,
    async run(h) {
      await h.next();
      await h.product("KS-B");
      await h.period("Yearly");
      await h.next();
      await h.next();
      await h.fillName("ded-2");
      await h.next();
    },
  },
  {
    name: "guest-saved-order",
    description: "guest (not logged in) builds an ione order: the link / localStorage.data format",
    options: { logged: false },
    query: `service=${SC.vds}`,
    order: false,
    async run(h, golden) {
      await ione(h, { size: "Pro", period: "Monthly", name: "guest-1" });
      golden.passwordFieldVisible = await h.page.locator("input[type=password]").count();
      golden.snapshotOverride = await h.snap(); // the page is left (and its state reset) by the login click below
      await h.page.locator(".products__unregistred a", { hasText: /Copy link/i }).click();
      await h.settle(300);
      golden.copiedLink = await h.page.evaluate(() => window.__clipboard.at(-1));
      golden.savedData = JSON.parse(new URL(golden.copiedLink).searchParams.get("data"));
      await h.page.locator(".products__unregistred a", { hasText: /Log ?in/i }).click();
      await h.settle(500);
      golden.localStorageData = await h.page.evaluate(() => JSON.parse(localStorage.getItem("data")));
    },
  },
  {
    name: "restore-local-storage",
    description: "logged in user returns with localStorage.data from the guest order",
    options: () => ({ logged: true, localStorageData: readGolden("guest-saved-order").localStorageData }),
    query: `service=${SC.vds}`,
    order: false,
    async run(h) {
      await h.settle(2500);
    },
  },
  {
    name: "restore-query-data",
    description: "the copied link (?data=...) is opened by a guest",
    options: { logged: false },
    query: () => `service=${SC.vds}&data=${encodeURIComponent(JSON.stringify(readGolden("guest-saved-order").savedData))}`,
    order: false,
    async run(h) {
      await h.settle(2500);
    },
  },
  {
    name: "restore-query-product",
    description: "ovh dedicated opened with ?product=KS-B (the configuration view of that product)",
    options: { logged: true },
    query: `service=${SC.ovhDedicated}&product=KS-B`,
    order: false,
    async run(h) {
      await h.settle(2500);
    },
  },
];

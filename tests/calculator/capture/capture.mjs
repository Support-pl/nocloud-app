// Records the behaviour of the OLD calculator (base commit in golden/README.md) into ../fixtures/golden/<scenario>.json.
// Usage (dev server of the OLD code with the temporary window.__calc hook running on :8080):
//   node tests/calculator/capture/capture.mjs [scenario-name ...]
// playwright-core is the global one (not a dependency of the app).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openScenario } from "./drive.mjs";
import { loadWorld } from "../helpers/world.mjs";
import { scenarios } from "./scenarios.mjs";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/golden");
const world = loadWorld();
const only = process.argv.slice(2);

function normalize(value) {
  return JSON.parse(JSON.stringify(value).replace(/(Test User)\d{13}/g, "$1<ts>"));
}

// old options/authData -> the selection shape of the new layer (units are the old ones: ram GB, disk MB)
function toSelection(snap) {
  const { options: o, authData: a } = snap;
  const plan = world.plans.find(({ uuid }) => uuid === snap.planId);
  const type = plan?.type ?? "";
  const cfg = o.config ?? {};
  const sel = {
    showcaseId: snap.showcaseId,
    locationId: snap.locationId,
    planId: snap.planId,
    productSize: snap.productSize,
    period: snap.tarification,
    highCPU: o.highCPU,
    resources: { cpu: o.cpu.size, ram: o.ram.size, disk: { type: o.disk.type, size: o.disk.size } },
    network: { public: { count: o.network.public.count }, private: { count: o.network.private.count } },
    os: { id: o.os.id, name: o.os.name },
    addons: o.addons,
    config: {},
    access: {
      vmName: a.vmName,
      username: a.username,
      hostname: a.hostname || cfg.hostname || "",
      password: a.password,
      sshKey: a.sshKey ?? cfg.ssh ?? null,
    },
    promocodeUuid: snap.promocode?.uuid ?? null,
    serviceId: snap.serviceId ?? null,
    namespaceId: snap.namespaceId ?? null,
  };

  if (type.startsWith("ovh")) {
    const { planCode, duration, pricingMode, monthlyBilling, configuration, addons } = cfg;

    sel.config = { planCode, duration, pricingMode, monthlyBilling, configuration, addons };
  } else if (type === "keyweb") {
    sel.config = { id: cfg.id, cycle: cfg.cycle, configurations: cfg.configurations };
  }

  return sel;
}

function toPrices(snap) {
  const p = snap.prices;

  return {
    periodic: p.periodic,
    installation: p.minProduct?.installationFee ?? 0,
    total: p.start,
    totalWithPromo: p.startWithSale,
    isSaleApply: p.isSaleApply,
  };
}

fs.mkdirSync(out, { recursive: true });

for (const scenario of scenarios) {
  if (only.length && !only.includes(scenario.name)) continue;
  console.log(`# ${scenario.name}`);
  const options = typeof scenario.options === "function" ? scenario.options() : (scenario.options ?? {});
  const query = typeof scenario.query === "function" ? scenario.query() : (scenario.query ?? "");
  const h = await openScenario(options);
  const golden = { scenario: scenario.name, description: scenario.description, options: { ...options, localStorageData: options.localStorageData ? "<localStorage.data>" : undefined }, query };

  try {
    await h.goto(query);
    const initial = await h.snap();

    golden.preview = toPrices(initial);
    golden.previewPeriods = (await h.pageState()).periods;
    await scenario.run(h, golden);

    const snap = golden.snapshotOverride ?? (await h.snap());
    delete golden.snapshotOverride;
    const state = await h.pageState();

    golden.panels = state.panels;
    golden.periods = state.periods;
    golden.selection = toSelection(snap);
    golden.prices = toPrices(snap);
    golden.oldState = snap;
    golden.consoleErrors = [...h.errors];
    if (scenario.order !== false && !golden.skipOrder) {
      await h.create();
      golden.redirect = await h.page.evaluate(() => location.pathname);
    }
    golden.requests = normalize(h.mock.requests.map(({ kind, body }) => ({ kind, body })));
    if (scenario.expected) {
      const created = golden.requests.find(({ kind }) => kind === "instances.create");

      golden.expectedInstance = JSON.parse(JSON.stringify(created.body.instance));
      scenario.expected(golden.expectedInstance, golden.selection);
    }
  } catch (error) {
    golden.captureError = String(error.message ?? error).split("\n").slice(0, 6).join(" | ");
    golden.requests = normalize(h.mock.requests.map(({ kind, body }) => ({ kind, body })));
    golden.consoleErrors = h.errors;
    console.log("  FAILED:", golden.captureError);
  }
  if (scenario.expectCrash) golden.knownBug = scenario.expectCrash;
  if (scenario.bug) golden.knownBug = scenario.bug;
  fs.writeFileSync(path.join(out, `${scenario.name}.json`), JSON.stringify(golden, null, 2) + "\n");
  await h.close();
}

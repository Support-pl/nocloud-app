// The new layer must reproduce what the OLD calculator displayed and sent (tests/calculator/fixtures/golden,
// see golden/README.md). Where the old output was a bug the test asserts the FIXED behaviour.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCtx, adapterFor, toRequestBody, groupTypeOf, sortAddons, world } from "./helpers/build.mjs";
import { applySale } from "./helpers/world.mjs";
import { aliasEntity, formatPrice } from "../../src/calculator/vds/lib.js";
import { getAdapter } from "../../src/calculator/vds/registry.js";
import { createSelection, merge } from "../../src/calculator/vds/selection.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures/golden");
const goldens = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const cur = (v) => formatPrice(v, { precision: 2, rounding: "ROUND_HALF" });

function extraFor(golden) {
  const extra = {};
  const sel = golden.selection;

  if (sel?.promocodeUuid) {
    const plan = world.plans.find(({ uuid }) => uuid === sel.planId);

    extra.promoPlan = aliasEntity(applySale(plan, world.promocodes.factor));
  }
  // what get_vps_availability answered (the mock answers for every requested plan code)
  const key = golden.options?.availability;

  if (key && key !== "error") {
    const location = world.showcases.flatMap((s) => s.locations).find(({ id }) => sel.locationId.includes(id));
    const table = world.availability[key]?.[location?.extra?.region] ?? {};
    const plan = world.plans.find(({ uuid }) => uuid === sel.planId);
    const map = {};

    Object.keys(plan.products).forEach((k) => {
      const code = k.split(" ")[1];

      map[code] = table[code] ?? { available: false, status: "unavailable", linuxStatus: "unavailable", windowsStatus: "unavailable" };
    });
    extra.availability = map;
  }

  return extra;
}

// the fixed behaviour of the scenarios whose old output was a bug (README of the golden data)
const FIXES = {
  "ione-static-annual-fee": {
    // the old page scaled the installation fee together with the yearly price: 856.3 instead of 688.8
    total: (golden) => golden.prices.periodic + golden.prices.installation,
  },
  "ione-static-nonnumeric-os": {
    selection: (sel) => ({ ...sel, os: { id: "custom-image", name: "Custom_Image" } }),
    expected: (body) => {
      delete body.instance.config.template_id;
    },
  },
  "keyweb-annual-period-change": {
    expected: (body, golden) => {
      body.instance.config.hostname = golden.selection.access.hostname;
    },
  },
  "ovh-vps-annual-windows": {
    // the old availability re-check silently swapped the chosen Windows for the cheapest OS
    expected: (body) => {
      body.instance.config.configuration.vps_os = "Windows Server 2022";
      body.instance.addons = body.instance.addons.map((uuid) => (uuid.endsWith("1021") ? uuid.replace("1021", "1022") : uuid));
    },
  },
};

for (const golden of goldens) {
  const created = golden.requests.find(({ kind }) => kind === "instances.create");
  const fix = FIXES[golden.scenario] ?? {};

  if (!golden.prices || golden.captureError) continue;
  test(`golden ${golden.scenario}: price`, () => {
    // a restored link showed a stale price in the old page (golden README)
    if (golden.scenario.startsWith("restore-")) return;
    const ctx = buildCtx(golden, extraFor(golden));
    const adapter = adapterFor(ctx, golden.selection);
    const price = adapter.price(ctx, golden.selection);

    assert.equal(cur(price.periodic), cur(golden.prices.periodic), "periodic");
    assert.equal(cur(price.installation), cur(golden.prices.installation), "installation");
    assert.equal(cur(price.total), cur(fix.total ? fix.total(golden) : golden.prices.total), "total");
    assert.equal(cur(price.totalWithPromo), cur(fix.total ? fix.total(golden) : golden.prices.totalWithPromo), "totalWithPromo");
    assert.ok(price.lines.length > 0 || price.total === 0);
  });

  if (!created) continue;
  test(`golden ${golden.scenario}: instances.create payload`, () => {
    const ctx = buildCtx(golden, extraFor(golden));
    const selection = fix.selection ? fix.selection(golden.selection) : golden.selection;
    const adapter = adapterFor(ctx, selection);
    const payload = adapter.payload(ctx, selection);
    const body = toRequestBody(payload, { igUuid: created.body.ig });
    const expected = sortAddons(JSON.parse(JSON.stringify(created.body)));

    fix.expected?.(expected, golden);
    sortAddons(expected);
    assert.deepEqual(body, expected);

    const service = golden.requests.find(({ kind }) => kind.startsWith("services."))?.body;
    const type = (service?.service ?? service)?.instancesGroups?.[0]?.type;

    if (type) assert.equal(groupTypeOf(payload.instance), type, "instances group type");
    assert.equal(payload.createOptions.provider, ctx.provider.uuid);
    assert.equal(payload.createOptions.promocode, golden.selection.promocodeUuid || undefined);
  });
}

test("golden proxmox: the UI type is ione, the API gets the real driver", () => {
  const golden = goldens.find(({ scenario }) => scenario === "proxmox-plain");
  const ctx = buildCtx(golden);
  const plan = ctx.plans.find(({ uuid }) => uuid === golden.selection.planId);

  assert.equal(plan.type, "ione");
  assert.equal(plan._driver, "proxmox");
  assert.equal(getAdapter(plan.type).type, "ione");
  assert.equal(groupTypeOf(getAdapter(plan.type).payload(ctx, golden.selection).instance), "proxmox");
});

// old bug: sortedProducts[1].title threw on a location with a single tariff and no plan was ever selected
test("golden ovh-cloud-single-plan-location: the only tariff is selected (old code crashed)", () => {
  const golden = goldens.find(({ scenario }) => scenario === "ovh-cloud-single-plan-location");
  const ctx = buildCtx(golden);
  const adapter = adapterFor(ctx, golden.selection);
  const sel = createSelection({ showcaseId: golden.selection.showcaseId, locationId: golden.selection.locationId, planId: golden.selection.planId });
  const { patch } = adapter.reconcile(ctx, sel);

  assert.ok(patch.config.planCode, "a tariff is selected");
  assert.equal(adapter.catalog(ctx, sel).length, 1);
  assert.ok(patch.period);
});

test("golden ovh-vps-out-of-stock: the order is blocked on the tariff", () => {
  const golden = goldens.find(({ scenario }) => scenario === "ovh-vps-out-of-stock");
  const ctx = buildCtx(golden, extraFor(golden));
  const adapter = adapterFor(ctx, golden.selection);
  const errors = adapter.validate(ctx, golden.selection, "all");

  assert.equal(errors.planCode?.code, "plan.outOfStock");
  assert.equal(errors.planCode.step, "plan");
});

test("golden ovh-vps-windows-out-of-stock: windows greyed, the default OS is linux", () => {
  const golden = goldens.find(({ scenario }) => scenario === "ovh-vps-windows-out-of-stock");
  const ctx = buildCtx(golden, extraFor(golden));
  const adapter = adapterFor(ctx, golden.selection);
  const images = adapter.images(ctx, golden.selection);

  assert.ok(images.find(({ name }) => /windows/i.test(name))?.unavailable);
  assert.ok(images.filter(({ unavailable }) => !unavailable).length > 0);
  assert.equal(adapter.validate(ctx, golden.selection, "all").os, undefined);
});

test("golden ovh-vps-availability-error: no answer means orderable", () => {
  const golden = goldens.find(({ scenario }) => scenario === "ovh-vps-availability-error");
  const ctx = buildCtx(golden);
  const adapter = adapterFor(ctx, golden.selection);

  assert.deepEqual(adapter.validate(ctx, { ...golden.selection, access: { ...golden.selection.access, password: "" } }, "all").planCode, undefined);
});

test("golden selections reconcile to themselves (nothing valid is reset)", () => {
  for (const golden of goldens) {
    if (!golden.prices || golden.captureError || golden.scenario.startsWith("restore-") || golden.scenario.includes("single-plan")) continue;
    const ctx = buildCtx(golden, extraFor(golden));
    const adapter = adapterFor(ctx, golden.selection);
    const sel = merge(createSelection(), golden.selection);
    const { resets } = adapter.reconcile(ctx, sel);

    assert.deepEqual(resets, [], `${golden.scenario}: ${JSON.stringify(resets)}`);
  }
});

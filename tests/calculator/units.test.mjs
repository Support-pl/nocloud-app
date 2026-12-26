import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scenario, fresh, golden } from "./helpers/scenarios.mjs";
import { buildCtx } from "./helpers/build.mjs";
import { createSelection, merge } from "../../src/calculator/vds/selection.js";
import { getAdapter, ADAPTERS } from "../../src/calculator/vds/registry.js";
import { parseSavedOrder, serializeSavedOrder, applySavedOrder } from "../../src/calculator/vds/savedOrder.js";
import { redirectAfterOrder, nextAfterOrder, hasEnoughBalance } from "../../src/calculator/vds/order.js";
import * as lib from "../../src/calculator/vds/lib.js";
import * as stock from "../../src/calculator/vds/vpsAvailability.js";
import * as rules from "../../src/calculator/vds/rules.js";

const here = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- the layer is pure
test("the domain layer imports nothing from vue, pinia, stores, the @ alias or .vue files", () => {
  const root = path.join(here, "../../src/calculator/vds");
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : files.push(path.join(dir, e.name))));

  walk(root);
  assert.ok(files.length > 8);
  for (const file of files) {
    const imports = [...fs.readFileSync(file, "utf8").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);

    imports.forEach((spec) => {
      assert.ok(spec.startsWith("."), `${file}: ${spec} is not relative`);
      assert.ok(!spec.endsWith(".vue"));
    });
  }
});

test("the registry is explicit: one adapter per plan type, proxmox is ione", () => {
  assert.deepEqual(Object.keys(ADAPTERS).sort(), ["ione", "ione-vpn", "keyweb", "ovh cloud", "ovh dedicated", "ovh vps"]);
  assert.equal(getAdapter(lib.aliasType("proxmox")), ADAPTERS.ione);
  assert.equal(getAdapter("unknown"), null);
  for (const adapter of Object.values(ADAPTERS)) {
    for (const method of ["steps", "periods", "products", "resolveProduct", "defaults", "reconcile", "price", "validate", "payload"]) {
      assert.equal(typeof adapter[method], "function", `${adapter.type}.${method}`);
    }
  }
});

// ---------------------------------------------------------------- lib
test("lib: aliases, driver type, highCPU, periods", () => {
  const plan = { type: "proxmox", uuid: "p" };
  const aliased = lib.aliasEntity(plan);

  assert.equal(aliased.type, "ione");
  assert.equal(lib.driverType(aliased), "proxmox");
  assert.equal(lib.driverType({ type: "keyweb" }), "keyweb");
  assert.equal(lib.aliasType("ovh vps"), "ovh vps");
  assert.equal(lib.getTarification(3600 * 24 * 30), "Monthly");
  assert.equal(lib.getDisk("softraid-2x480ssd"), 960);
  // product level flag wins over the plan level flag, a missing key reads as false
  const pair = { products: { a: { meta: { highCPU: true } }, b: { meta: {} } }, meta: { highCPU: true } };

  assert.equal(lib.isHighCPUProduct(pair.products.a, pair), true);
  assert.equal(lib.isHighCPUProduct(pair.products.b, pair), false);
  assert.equal(lib.isHighCPUProduct({}, { meta: { highCPU: true }, products: {} }), true);
});

test("lib: checkPayg", () => {
  assert.equal(lib.checkPayg({ config: { duration: "P1H" }, billingPlan: { type: "ovh cloud" } }), true);
  assert.equal(lib.checkPayg({ config: {}, billingPlan: { type: "ione", kind: "DYNAMIC" } }), true);
  assert.equal(lib.checkPayg({ config: {}, billingPlan: { type: "ione", kind: "STATIC" } }), false);
  assert.equal(lib.checkPayg({ config: {}, billingPlan: { type: "keyweb" } }), false);
});

// ---------------------------------------------------------------- defaults
test("defaults: ione static picks the size, the period and the first OS without a warning", () => {
  const { ctx, adapter, selection } = fresh("ione-static-monthly");
  const d = adapter.defaults(ctx, selection);

  assert.equal(d.productSize, "Basic");
  assert.equal(d.period, "Monthly");
  assert.equal(d.os.name, "CentOS_7.9");
  assert.equal(d.resources.disk.size, 40960);
});

test("defaults: keyweb takes the second size and the cheapest required backup tier", () => {
  const { ctx, adapter, selection } = fresh("keyweb-monthly-backup");
  const d = adapter.defaults(ctx, selection);

  assert.equal(d.productSize, "KVM 2");
  assert.ok(d.addons.includes("00000000-0000-4000-8000-000000001013"), "No backup is selected");
  assert.equal(d.os, undefined, "keyweb asks for an OS");
});

test("defaults: ovh cloud takes the second cheapest tariff, the only one when there is a single tariff", () => {
  const several = fresh("ovh-cloud-hourly-ssh");
  const catalog = several.adapter.catalog(several.ctx, several.selection);

  assert.ok(catalog.length > 1);
  assert.equal(several.adapter.defaults(several.ctx, several.selection).config.planCode, catalog[1].value);
  const one = fresh("ovh-cloud-single-plan-location");

  assert.equal(one.adapter.catalog(one.ctx, one.selection).length, 1);
  assert.equal(one.adapter.defaults(one.ctx, one.selection).config.planCode, one.adapter.catalog(one.ctx, one.selection)[0].value);
});

test("defaults: ovh vps picks the cheapest AVAILABLE OS that has a price for the period", () => {
  const { ctx, adapter, selection } = scenario("ovh-vps-windows-out-of-stock", availabilityOf("ovh-vps-windows-out-of-stock"));
  const sel = createSelection({ showcaseId: selection.showcaseId, locationId: selection.locationId, planId: selection.planId });
  const d = adapter.defaults(ctx, sel);
  const images = adapter.images(ctx, merge(sel, d));
  const picked = images.find(({ name }) => name === d.os.name);

  assert.ok(picked && !picked.unavailable && !picked.unpriced);
  assert.ok(!/windows/i.test(picked.name), "windows is out of stock");
  assert.equal(d.os.id, -1);
  const cheapest = images.filter(({ unavailable }) => !unavailable).sort((a, b) => a.rawPrice - b.rawPrice)[0];

  assert.equal(picked.rawPrice, cheapest.rawPrice);
});

test("defaults: ovh vps leaves an out of stock default tariff for the first orderable one", () => {
  const { ctx, adapter, selection } = scenario("ovh-vps-default-falls-back", availabilityOf("ovh-vps-default-falls-back"));
  const sel = createSelection({ showcaseId: selection.showcaseId, locationId: selection.locationId, planId: selection.planId });
  const code = adapter.defaults(ctx, sel).config.planCode;

  assert.ok(adapter.isCodeOrderable(ctx, code, sel));
  assert.equal(code, selection.config.planCode);
});

test("ovh vps: an OS without a price for the period is not sold", () => {
  const { ctx, adapter, selection } = scenario("ovh-vps-monthly-linux");
  const annual = adapter.images(ctx, { ...selection, period: "Annually" });
  const monthly = adapter.images(ctx, selection);

  assert.ok(monthly.some(({ unpriced }) => unpriced) || annual.some(({ unpriced }) => unpriced), "the fixture has an OS priced for one period only");
  [...monthly, ...annual].filter(({ unpriced }) => unpriced).forEach((image) => assert.equal(image.unavailable, true));
});

function availabilityOf(name) {
  const g = golden(name);
  const ctx = buildCtx(g);
  const region = ctx.location.extra.region;
  const table = JSON.parse(fs.readFileSync(path.join(here, "fixtures/api/availability.json"), "utf8"))[g.options.availability]?.[region] ?? {};
  const plan = ctx.plans.find(({ uuid }) => uuid === g.selection.planId);
  const map = {};

  Object.keys(plan.products).forEach((k) => {
    const code = k.split(" ")[1];

    map[code] = table[code] ?? { available: false, linuxStatus: "unavailable", windowsStatus: "unavailable" };
  });

  return { availability: map };
}

// ---------------------------------------------------------------- reconcile
test("reconcile: keyweb keeps the host name when the size or the period changes (old code wiped it)", () => {
  const { ctx, adapter, selection } = scenario("keyweb-monthly-backup");

  for (const change of [{ period: "Annually" }, { productSize: "KVM 3" }, { productSize: "KVM 1", period: "Annually" }]) {
    const sel = merge(selection, change);
    const { patch } = adapter.reconcile(ctx, sel);
    const next = merge(sel, patch);

    assert.equal(next.access.hostname, "kw1");
    assert.equal(next.access.vmName, "kw-1");
    assert.equal(next.os.name, selection.os.name, "the OS survives");
    assert.equal(next.config.cycle, change.period === "Annually" ? "annually" : "monthly");
  }
});

test("reconcile: only what became invalid is reset and the reason is reported", () => {
  const { ctx, adapter, selection } = scenario("ione-static-addons-tags");
  // a period the size is not sold for + an addon that does not belong to the plan
  const sel = merge(selection, { period: "Biennially", addons: [...selection.addons, "00000000-0000-4000-8000-00000000ffff"] });
  const { patch, resets } = adapter.reconcile(ctx, sel);
  const fields = resets.map(({ field }) => field).sort();

  assert.deepEqual(fields, ["addons", "period"]);
  assert.ok(resets.every(({ reason }) => typeof reason === "string" && reason));
  const next = merge(sel, patch);

  assert.equal(next.os.name, selection.os.name);
  assert.equal(next.access.vmName, selection.access.vmName);
  assert.equal(next.productSize, selection.productSize);
  assert.deepEqual(next.addons, selection.addons);
  assert.notEqual(next.period, "Biennially");
});

test("reconcile: a size without highCPU variant drops only the highCPU flag", () => {
  const { ctx, adapter, selection } = scenario("ione-static-monthly");
  const { patch, resets } = adapter.reconcile(ctx, merge(selection, { highCPU: true }));

  assert.deepEqual(resets.map(({ field }) => field), ["highCPU"]);
  assert.equal(merge(merge(selection, { highCPU: true }), patch).highCPU, false);
  assert.equal(merge(selection, patch).productSize, selection.productSize);
});

test("reconcile: ovh keeps the OS and the ram / disk when only the period changes", () => {
  const { ctx, adapter, selection } = scenario("ovh-dedicated-monthly");
  const sel = merge(selection, { period: "Annually" });
  const { patch, resets } = adapter.reconcile(ctx, sel);
  const next = merge(sel, patch);

  assert.deepEqual(resets, []);
  assert.equal(next.os.name, selection.os.name);
  assert.equal(next.resources.ram, 64);
  assert.equal(next.resources.disk.size, 1966080);
});

test("reconcile: a vps OS that went out of stock is replaced by the cheapest available and reported", () => {
  const extra = availabilityOf("ovh-vps-windows-out-of-stock");
  const { ctx, adapter, selection } = scenario("ovh-vps-windows-out-of-stock", extra);
  const sel = merge(selection, { os: { id: 3, name: "Windows Server 2022" } });
  const { patch, resets } = adapter.reconcile(ctx, sel);

  assert.deepEqual(resets.filter(({ field }) => field === "os").map(({ reason }) => reason), ["outOfStock"]);
  assert.ok(!/windows/i.test(merge(sel, patch).os.name));
});

test("ione: addons with the same meta.tag exclude each other", () => {
  const { ctx, adapter, selection } = scenario("ione-static-addons-tags");
  const [weekly, monitoring] = ["1002", "1003"].map((n) => `00000000-0000-4000-8000-00000000${n}`);
  const daily = "00000000-0000-4000-8000-000000001001";
  const tagOf = (uuid) => ctx.addons.find((a) => a.uuid === uuid)?.meta?.tag;

  assert.equal(tagOf(daily), tagOf(weekly));

  const toggled = adapter.toggleAddon(ctx, merge(selection, { addons: [daily] }), weekly);

  assert.deepEqual(toggled.addons, [weekly]);
  assert.deepEqual(adapter.toggleAddon(ctx, merge(selection, { addons: [weekly, monitoring] }), daily).addons.sort(), [daily, monitoring].sort());
  assert.deepEqual(adapter.toggleAddon(ctx, merge(selection, { addons: [weekly] }), weekly).addons, []);
  // a restored selection with both is reconciled to one
  const { patch, resets } = adapter.reconcile(ctx, merge(selection, { addons: [daily, weekly] }));

  assert.equal(merge(selection, patch).addons.length, 1);
  assert.ok(resets.some(({ field }) => field === "addons"));
});

test("steps: the provider decides which steps exist", () => {
  const stepsOf = (name) => {
    const { ctx, adapter, selection } = scenario(name);

    return adapter.steps(ctx, selection);
  };

  assert.deepEqual(stepsOf("ione-vpn-monthly").slice(0, 1), ["location"]);
  assert.ok(!stepsOf("ione-vpn-monthly").includes("plan"));
  assert.ok(!stepsOf("ovh-cloud-monthly").includes("addons"));
  assert.deepEqual(stepsOf("ovh-dedicated-monthly"), ["location", "plan", "os", "addons"]);
  assert.deepEqual(stepsOf("keyweb-monthly-backup"), ["location", "plan", "os", "addons"]);
  assert.ok(stepsOf("ione-static-monthly").includes("os"));
});

// ---------------------------------------------------------------- validation
const codes = (errors) => Object.fromEntries(Object.entries(errors).map(([field, { code }]) => [field, code]));

test("validate: Next checks only the current step, Order checks everything", () => {
  const { ctx, adapter, selection } = scenario("ione-static-monthly", { isLogged: true });
  const empty = merge(selection, { os: { id: "", name: "" }, access: { vmName: "", password: "" } });

  assert.deepEqual(adapter.validate(ctx, empty, "location"), {});
  assert.deepEqual(adapter.validate(ctx, empty, "plan"), {});
  assert.deepEqual(Object.keys(adapter.validate(ctx, empty, "os")).sort(), ["os", "password", "vmName"]);
  const all = adapter.validate(ctx, empty, "all");

  assert.ok(all.vmName && all.password && all.os);
  assert.equal(all.vmName.step, "os", "Order opens the step with the error");
});

test("validate: nothing is reported for a valid selection", () => {
  for (const name of ["ione-static-monthly", "keyweb-monthly-backup", "ovh-vps-monthly-linux", "ovh-cloud-hourly-ssh", "ovh-dedicated-monthly", "proxmox-plain", "ione-dynamic-hourly"]) {
    const { ctx, adapter, selection } = scenario(name, { isLogged: true, passwordScore: 4 });

    assert.deepEqual(adapter.validate(ctx, selection, "all"), {}, name);
  }
});

test("validate: password errors differ for ione and keyweb and name the unmet rule", () => {
  const ione = scenario("ione-static-monthly", { isLogged: true });
  const kw = scenario("keyweb-monthly-backup", { isLogged: true });
  const check = (s, password) => codes(s.adapter.validate(s.ctx, merge(s.selection, { access: { password } }), "os")).password;

  // only the digit / length / chars rules apply to ione, keyweb also wants lower and upper case
  assert.equal(check(ione, "abcdefghi"), "password.digit");
  assert.equal(check(kw, "abcdefghi"), "password.digit");
  assert.equal(check(ione, "abcdefgh1"), undefined);
  assert.equal(check(kw, "abcdefgh1"), "password.upper");
  assert.equal(check(kw, "ABCDEFGH1"), "password.lower");
  assert.equal(check(ione, "ab1"), "password.length");
  assert.equal(check(kw, "Abcdefgh1 x"), "password.chars");
  assert.equal(check(kw, "Abcdefgh1!"), "password.lastSpecial");
  assert.equal(check(ione, ""), "password.required");
  assert.deepEqual(rules.keywebPassword("ab").params, { min: 9, max: 32 });
  assert.equal(rules.keywebPassword("Abcdefgh1xyz"), null);
});

test("validate: a weak password (meter score below 4) blocks ione and keyweb, guests have no password check", () => {
  const ione = scenario("ione-static-monthly", { isLogged: true, passwordScore: 2 });

  assert.equal(codes(ione.adapter.validate(ione.ctx, ione.selection, "os")).password, "password.weak");
  const kw = scenario("keyweb-monthly-backup", { isLogged: true, passwordScore: 3 });

  assert.equal(codes(kw.adapter.validate(kw.ctx, kw.selection, "os")).password, "password.weak");
  const guest = scenario("ione-static-monthly", { isLogged: false });
  const noPassword = merge(guest.selection, { access: { password: "" } });

  assert.equal(guest.adapter.validate(guest.ctx, noPassword, "all").password, undefined);
  assert.equal(guest.adapter.validate(guest.ctx, noPassword, "all").namespaceId, undefined);
});

test("validate: vmName, username and hostname rules of the old page", () => {
  assert.equal(rules.vmName("a").code, "vmName.min");
  assert.equal(rules.vmName("ab"), null);
  assert.equal(rules.hostname("ab").code, "hostname.min");
  assert.equal(rules.hostname("my-host").code, "hostname.special");
  assert.equal(rules.username("ro ot").code, "username.special");
});

test("validate: ovh cloud needs an ssh key, ovh vps reports stock on the plan and the OS", () => {
  const cloud = scenario("ovh-cloud-hourly-ssh", { isLogged: true });
  const noKey = merge(cloud.selection, { access: { sshKey: "" } });

  assert.equal(codes(cloud.adapter.validate(cloud.ctx, noKey, "os")).sshKey, "ssh.required");
  assert.equal(cloud.adapter.validate(cloud.ctx, cloud.selection, "os").sshKey, undefined);

  const out = scenario("ovh-vps-out-of-stock", { isLogged: true, ...availabilityOf("ovh-vps-out-of-stock") });

  assert.equal(codes(out.adapter.validate(out.ctx, out.selection, "plan")).planCode, "plan.outOfStock");
  assert.deepEqual(out.adapter.validate(out.ctx, out.selection, "location"), {});
});

// ---------------------------------------------------------------- payload
test("payload: ssh goes to config.ssh for ovh cloud and config.ssh_public_key for the others", () => {
  const cloud = scenario("ovh-cloud-hourly-ssh");
  const ione = scenario("ione-static-monthly");
  const keyweb = scenario("keyweb-monthly-backup");
  const key = "ssh-ed25519 AAAA test";

  assert.equal(cloud.adapter.payload(cloud.ctx, merge(cloud.selection, { access: { sshKey: key } })).instance.config.ssh, key);
  assert.equal(cloud.adapter.payload(cloud.ctx, cloud.selection).instance.config.ssh_public_key, undefined);
  for (const s of [ione, keyweb]) {
    const { config } = s.adapter.payload(s.ctx, merge(s.selection, { access: { sshKey: key } })).instance;

    assert.equal(config.ssh_public_key, key);
    assert.equal(config.ssh, undefined);
  }
});

test("payload: a template id that is not a number is not sent", () => {
  const { ctx, adapter, selection } = scenario("ione-static-monthly");

  for (const id of ["custom-image", "", undefined, null, NaN, "abc"]) {
    const { config } = adapter.payload(ctx, { ...selection, os: { id, name: "X" } }).instance;

    assert.ok(!("template_id" in config), `id ${String(id)}`);
  }
  assert.equal(adapter.payload(ctx, merge(selection, { os: { id: "7", name: "X" } })).instance.config.template_id, 7);
});

test("payload: ione DYNAMIC has no product key, STATIC and the other providers have one; units are converted", () => {
  const dynamic = scenario("ione-dynamic-hourly");
  const stat = scenario("ione-static-monthly");
  const { instance } = stat.adapter.payload(stat.ctx, stat.selection);

  assert.equal(dynamic.adapter.payload(dynamic.ctx, dynamic.selection).instance.product, undefined);
  assert.ok(instance.product);
  assert.equal(instance.resources.ram, stat.selection.resources.ram * 1024);
  assert.equal(instance.resources.drive_size, stat.selection.resources.disk.size);
  assert.equal(instance.billing_plan.uuid, stat.selection.planId);
  const kw = scenario("keyweb-monthly-backup");

  assert.deepEqual(kw.adapter.payload(kw.ctx, kw.selection).instance.resources, {});
});

test("payload: the promocode goes to createOptions", () => {
  const { ctx, adapter, selection } = scenario("ione-static-promocode");
  const { createOptions } = adapter.payload(ctx, selection);

  assert.equal(createOptions.promocode, selection.promocodeUuid);
  assert.equal(createOptions.provider, ctx.provider.uuid);
});

// ---------------------------------------------------------------- price
test("price: installation fee is added once, not scaled with the period; promocode discount is reported", () => {
  const fee = scenario("ione-static-annual-fee");
  const price = fee.adapter.price(fee.ctx, fee.selection);

  assert.equal(price.installation, 15);
  assert.ok(Math.abs(price.total - (price.periodic + 15)) < 1e-9);
  const promo = scenario("ione-static-promocode", { promoPlan: golden("ione-static-promocode") && undefined });

  assert.equal(promo.adapter.price(promo.ctx, promo.selection).discount, 0, "no promo plan loaded yet = no discount");
});

test("price: the location step shows the cheapest product as the 'from' price", () => {
  const { ctx, adapter, selection } = fresh("keyweb-monthly-backup");
  const from = adapter.previewPrice(ctx, merge(selection, { planId: golden("keyweb-monthly-backup").selection.planId, period: "Monthly" }));

  assert.equal(from.periodic, 12);
});

// ---------------------------------------------------------------- saved order
test("savedOrder: the old localStorage.data / ?data= formats are read, localStorage wins", () => {
  const sample = golden("guest-saved-order").savedData;
  const other = { ...sample, titleVM: "from-query", tarification: "Annually" };
  const fromStorage = parseSavedOrder({ localStorageData: JSON.stringify(sample), queryData: JSON.stringify(other) });

  assert.equal(fromStorage.source, "localStorage");
  assert.equal(fromStorage.selection.access.vmName, "guest-1");
  assert.equal(fromStorage.selection.period, "Monthly");
  assert.equal(fromStorage.selection.os.name, "Ubuntu_22.04");
  assert.equal(fromStorage.selection.os.id, 2);
  assert.equal(fromStorage.selection.resources.ram, 8);
  assert.equal(fromStorage.selection.resources.disk.size, 102400);
  assert.equal(fromStorage.step, "addons");
  assert.equal(fromStorage.locationHint, "VDS-minsk");
  const fromQuery = parseSavedOrder({ localStorageData: null, queryData: JSON.stringify(other) });

  assert.equal(fromQuery.source, "query");
  assert.equal(fromQuery.selection.period, "Annually");
});

test("savedOrder: ?product= names the tariff, broken data is reported and not thrown", () => {
  assert.equal(parseSavedOrder({ queryProduct: "KS-B" }).selection.productSize, "KS-B");
  assert.equal(parseSavedOrder({ localStorageData: "{broken" }).valid, false);
  assert.equal(parseSavedOrder({}).valid, true);
  assert.deepEqual(parseSavedOrder({}).selection, {});
});

test("savedOrder: the old ?data= link is restored onto the location of the page", () => {
  const sample = golden("guest-saved-order").savedData;
  const { ctx } = scenario("guest-saved-order");
  const parsed = parseSavedOrder({ queryData: JSON.stringify({ ...sample, locationId: "Other-VDS-minsk" }) });
  const { selection, step } = applySavedOrder(createSelection(), parsed, ctx.locations);

  assert.equal(selection.locationId, "VDS-minsk", "the first part of the saved id is ignored");
  assert.equal(step, "addons");
  assert.equal(selection.productSize, "Pro");
});

test("savedOrder: serialize -> parse round trip keeps the choice, the password is never stored", () => {
  for (const name of ["ione-static-addons-tags", "keyweb-monthly-backup", "ovh-vps-monthly-linux", "ovh-cloud-hourly-ssh", "ovh-dedicated-monthly"]) {
    const { ctx, selection } = scenario(name);
    const json = serializeSavedOrder(selection, ctx, { activeKey: "os" });
    const text = JSON.stringify(json);

    assert.ok(!text.includes(selection.access.password || "\u0000never"), `${name}: password not stored`);
    assert.ok(!/"password"/.test(text), `${name}: no password key`);
    const parsed = parseSavedOrder({ localStorageData: text });
    const restored = merge(createSelection(), parsed.selection);

    assert.equal(restored.access.vmName, selection.access.vmName, name);
    assert.equal(restored.period, selection.period, name);
    assert.equal(restored.os.name, selection.os.name, name);
    assert.deepEqual(restored.addons, selection.addons, name);
    assert.equal(restored.resources.disk.size, selection.resources.disk.size, name);
    if (selection.config.planCode) assert.equal(restored.config.planCode, selection.config.planCode, name);
    assert.equal(parsed.step, "os");
  }
});

test("savedOrder: the format has exactly the keys of the old page", () => {
  const { ctx, selection } = scenario("ione-static-monthly");
  const keys = Object.keys(serializeSavedOrder(selection, ctx));

  assert.deepEqual(keys, ["path", "query", "titleSP", "tarification", "productSize", "titleVM", "locationId", "activeKey", "resources", "config", "billing_plan", "ovhConfig", "addons"]);
});

// ---------------------------------------------------------------- vps stock
test("vpsAvailability: linux and windows are separate, missing data is orderable", () => {
  const map = { code1: { available: true, linuxStatus: "available", windowsStatus: "unavailable" }, code2: { available: false } };

  assert.equal(stock.isOsAvailable(map, "code1", "Debian 12"), true);
  assert.equal(stock.isOsAvailable(map, "code1", "Windows Server 2022"), false);
  assert.equal(stock.isPlanAvailable(map, "code2"), false);
  assert.equal(stock.isPlanAvailable(map, "unknown"), true);
  assert.equal(stock.isOsAvailable({}, "x", "Windows"), true);
  assert.equal(stock.isOsAvailable(undefined, "x", "Debian"), true);
  assert.equal(stock.hasOrderableOs(map, "code1", ["Windows 2022"]), false);
  assert.equal(stock.hasOrderableOs(map, "code1", ["Windows 2022", "Debian"]), true);
  assert.equal(stock.isCodeOrderable(map, "code2", []), false);
  assert.deepEqual(stock.parseAvailability(undefined), {});
  assert.deepEqual(stock.parseAvailability({ meta: { plans: map } }), map);
});

// ---------------------------------------------------------------- order helpers
test("order: payg goes to /services, the rest to /billing, the balance is checked for payg only", () => {
  const dyn = { config: {}, billingPlan: { type: "ione", kind: "DYNAMIC" } };
  const hourly = { config: { duration: "P1H" }, billingPlan: { type: "ovh cloud" } };
  const monthly = { config: {}, billingPlan: { type: "keyweb" } };

  assert.equal(redirectAfterOrder(dyn), "/services");
  assert.equal(redirectAfterOrder(hourly), "/services");
  assert.equal(redirectAfterOrder(monthly), "/billing");
  assert.equal(nextAfterOrder(dyn), "charge");
  assert.equal(nextAfterOrder(monthly), "invoice");
  assert.equal(hasEnoughBalance(10, 9.99), true);
  assert.equal(hasEnoughBalance(1, 2), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  canOpenStep,
  currentStepOf,
  describePrimary,
  errorsOfStep,
  firstFailure,
  leafPaths,
  nextStepOf,
  omitPaths,
  prevStepOf,
  visibleErrors,
} from "../../src/calculator/vds/flow.js";
import { formatSize, groupImages, productInfo, splitImageName } from "../../src/calculator/vds/view.js";
import { normalizePlans } from "../../src/calculator/vds/context.js";

const steps = ["location", "plan", "os", "addons"];
const err = (code, step) => ({ code, params: {}, step });

test("steps: next, previous, which can be opened", () => {
  assert.equal(nextStepOf(steps, "plan"), "os");
  assert.equal(nextStepOf(steps, "addons"), null);
  assert.equal(prevStepOf(steps, "plan"), "location");
  assert.equal(prevStepOf(steps, "location"), null);
  assert.ok(canOpenStep(steps, ["location", "plan", "os"], "plan"));
  assert.ok(canOpenStep(steps, ["location", "plan", "os"], "os"));
  assert.ok(!canOpenStep(steps, ["location", "plan"], "addons"));
  assert.ok(!canOpenStep(["location"], ["location"], "os"));
  assert.equal(currentStepOf(["location", "plan"], "addons"), "location");
});

test("leafPaths / omitPaths keep what the customer changed", () => {
  const saved = { period: "Monthly", access: { vmName: "web", username: "root" }, addons: ["a"], resources: { disk: { size: 20 } } };

  assert.deepEqual(leafPaths(saved).sort(), ["access.username", "access.vmName", "addons", "period", "resources.disk.size"]);
  assert.deepEqual(omitPaths(saved, ["access.vmName", "period"]), { access: { username: "root" }, addons: ["a"], resources: { disk: { size: 20 } } });
  assert.deepEqual(omitPaths(saved, ["nothing.here"]), saved);
});

test("nothing is shown before the first action, then touched fields and attempted steps", () => {
  const errors = { vmName: err("vmName.min", "os"), password: err("password.required", "os"), locationId: err("location.required", "location") };

  assert.deepEqual(visibleErrors(errors, {}), {});
  assert.deepEqual(Object.keys(visibleErrors(errors, { touched: { vmName: true } })), ["vmName"]);
  assert.deepEqual(Object.keys(visibleErrors(errors, { attempted: ["os"] })).sort(), ["password", "vmName"]);
  assert.deepEqual(Object.keys(errorsOfStep(errors, "location")), ["locationId"]);
});

test("the failing step to open is the first one of the stepper", () => {
  const errors = { vmName: err("vmName.min", "os"), productSize: err("productSize.required", "plan") };

  assert.equal(firstFailure(errors, steps).step, "plan");
  assert.equal(firstFailure({}, steps), null);
  assert.equal(firstFailure({ x: err("x", "gone") }, steps).step, "location");
});

test("the primary button: blockers disable it with a reason, field errors only hint", () => {
  const errors = { vmName: err("vmName.min", "os"), plan: err("plan.outOfStock", "plan") };

  assert.equal(describePrimary({ errors, steps, step: "plan" }).reason.code, "plan.outOfStock");
  assert.equal(describePrimary({ errors, steps, step: "plan" }).disabled, true);
  const soft = describePrimary({ errors, steps, step: "os" });

  assert.equal(soft.disabled, false);
  assert.equal(soft.hint.code, "vmName.min");
  // Order looks at every step
  assert.equal(describePrimary({ errors, steps, step: "os", scope: "all" }).reason.code, "plan.outOfStock");
  assert.equal(describePrimary({ errors: {}, steps, step: "os" }).hint, null);
  assert.equal(describePrimary({ errors: {}, steps, step: "os", statuses: { plans: "loading" } }).reason.code, "loading.plans");
  assert.equal(describePrimary({ errors: {}, steps, step: "os", statuses: { addons: "error" } }).reason.code, "error.addons");
  assert.equal(describePrimary({ errors: {}, steps, step: "os", statuses: { availability: "error" } }).disabled, false);
  assert.equal(describePrimary({ errors: {}, steps, step: "os", submitting: true }).reason.code, "submitting");
});

test("image names are grouped by OS with versions, newest first", () => {
  assert.deepEqual(splitImageName("Windows_Server_2016_Standard"), { title: "Windows Server", version: "2016 Standard" });
  const groups = groupImages([{ name: "Debian 11" }, { name: "Debian 12" }, { name: "Alma 9" }, { name: "none", warning: "x" }]);

  assert.equal(groups.length, 3);
  assert.deepEqual(groups[0].versions.map(({ version }) => version), ["12", "11"]);
});

test("sizes are readable", () => {
  assert.equal(formatSize(20 * 1024), "20 GB");
  assert.equal(formatSize(1536 * 1024), "1.5 TB");
  assert.equal(formatSize(512), "512 MB");
});

test("normalizePlans copies, aliases proxmox and rounds the prices", () => {
  const pool = [{ uuid: "p", type: "proxmox", resources: [{ key: "cpu", price: 1.23456 }], products: { a: { price: 9.9999, title: "S" } } }];
  const [plan] = normalizePlans(pool);

  assert.equal(plan.type, "ione");
  assert.equal(plan._driver, "proxmox");
  assert.equal(plan.resources[0].price, 1.23);
  assert.equal(plan.products.a.price, 10);
  assert.equal(pool[0].products.a.price, 9.9999);
});

test("productInfo: ione sizes in GB, the highCPU variant is preferred when switched on", () => {
  const plan = {
    uuid: "p",
    type: "ione",
    kind: "STATIC",
    products: {
      a: { title: "S", resources: { cpu: 2, ram: 2048, disk: 20480 }, meta: { highCPU: false } },
      b: { title: "S", resources: { cpu: 4, ram: 2048, disk: 20480 }, meta: { highCPU: true } },
    },
  };
  const ctx = { plans: [plan], filteredPlans: [plan] };

  assert.deepEqual(productInfo(ctx, { highCPU: false }, "S"), { title: "S", cpu: 2, ram: 2, disk: 20, group: undefined });
  assert.equal(productInfo(ctx, { highCPU: true }, "S").cpu, 4);
  assert.equal(productInfo(ctx, {}, "none").cpu, 0);
});

import { generatePassword } from "../../src/calculator/vds/password.js";
import { ionePassword, keywebPassword } from "../../src/calculator/vds/rules.js";

test("a generated password passes the ione and the keyweb rules", () => {
  for (let i = 0; i < 200; i++) {
    const password = generatePassword();

    assert.equal(ionePassword(password), null, password);
    assert.equal(keywebPassword(password), null, password);
  }
});

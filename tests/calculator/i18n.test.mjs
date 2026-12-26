import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LOCALES = ["en", "ru", "pl", "fr", "vi"];
const read = (locale) => JSON.parse(fs.readFileSync(path.join(root, `src/i18n/locales/${locale}.json`), "utf8"))[locale];

function leaves(value, prefix = "") {
  return Object.entries(value).flatMap(([key, item]) =>
    item && typeof item === "object" ? leaves(item, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

test("calculator.vds has the same keys in en, ru, pl, fr and vi, none empty", () => {
  const base = leaves(read("en").calculator.vds).sort();

  assert.ok(base.length > 80);
  for (const locale of LOCALES) {
    const vds = read(locale).calculator.vds;

    assert.deepEqual(leaves(vds).sort(), base, locale);
    for (const key of base) {
      const value = key.split(".").reduce((acc, part) => acc[part], vds);

      assert.ok(typeof value === "string" && value.trim() !== "", `${locale}: ${key}`);
    }
  }
});

test("every error code of the adapters and rules has a message in every locale", () => {
  const codes = new Set();

  // the codes of the field rules and of the adapters (flow.js has its own blocker texts: calculator.vds.blocked)
  walk(path.join(root, "src/calculator/vds"))
    .filter((file) => !file.endsWith("flow.js"))
    .forEach((file) => {
      for (const match of fs.readFileSync(file, "utf8").matchAll(/code: "([\w.]+)"/g)) codes.add(match[1]);
    });
  assert.ok(codes.size > 15);
  for (const locale of LOCALES) {
    const errors = read(locale).calculator.vds.errors;

    for (const code of codes) {
      const value = code.split(".").reduce((acc, part) => acc?.[part], errors);

      assert.equal(typeof value, "string", `${locale}: errors.${code}`);
    }
  }
});

test("messages use the same placeholders in every locale", () => {
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const en = read("en").calculator.vds;

  for (const locale of LOCALES.slice(1)) {
    const vds = read(locale).calculator.vds;

    for (const key of leaves(en)) {
      const get = (tree) => key.split(".").reduce((acc, part) => acc[part], tree);

      assert.equal(placeholders(get(vds)), placeholders(get(en)), `${locale}: ${key}`);
    }
  }
});

test("the blocker reasons of the primary button have texts", () => {
  for (const locale of LOCALES) {
    const { blocked } = read(locale).calculator.vds;

    ["catalog", "plans", "addons", "availability"].forEach((name) => assert.ok(blocked.loading[name], `${locale}: loading.${name}`));
    ["catalog", "plans", "addons"].forEach((name) => assert.ok(blocked.error[name], `${locale}: error.${name}`));
    assert.ok(blocked.submitting);
  }
});

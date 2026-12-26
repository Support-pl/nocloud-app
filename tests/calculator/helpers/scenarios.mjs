// Small helpers for the unit tests: a golden scenario gives a ready context and a valid selection to start from.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCtx, adapterFor } from "./build.mjs";
import { createSelection, merge } from "../../../src/calculator/vds/selection.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/golden");

export const golden = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8"));

export function scenario(name, extra = {}) {
  const g = golden(name);
  const ctx = buildCtx(g, extra);
  const selection = merge(createSelection(), g.selection);

  return { g, ctx, selection, adapter: adapterFor(ctx, selection) };
}

// an empty selection at the location of a scenario (what the page has right after choosing the location)
export function fresh(name, extra = {}) {
  const { g, ctx, adapter } = scenario(name, extra);
  const selection = createSelection({ showcaseId: g.selection.showcaseId, locationId: g.selection.locationId, planId: g.selection.planId });

  return { g, ctx, adapter, selection };
}

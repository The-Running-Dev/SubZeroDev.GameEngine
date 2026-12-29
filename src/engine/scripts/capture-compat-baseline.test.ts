/**
 * W104.2 — every 0.10 built-in campaign registry still produces the same canonical runtime
 * content (initial `Scene` — projection, available actions, status — and Tier-1/2 findings)
 * as its recorded `v0.10.0` baseline (`fixtures/compat/v0.10.0/*.json`, captured by this same
 * script — `capture-compat-baseline.ts` header — run against that tag).
 *
 * None of these campaigns opt into any field W93-W103 added (projects, businesses, event
 * chains, ...); they predate the additive programme, so this is the "fields omitted" half of
 * the criterion by construction, not by a separate toggle — there is no field to omit that
 * these fixtures ever populated. A future built-in campaign that *does* opt in belongs in its
 * own comparison, not this one.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { ENTRIES, captureEntry } from "./capture-compat-baseline.js";

const BASELINE_DIR = fileURLToPath(new URL("../fixtures/compat/v0.10.0/", import.meta.url));

describe("W104.2 compatibility baseline — v0.10.0 vs HEAD", () => {
  it.each(ENTRIES)("$label: matches the committed v0.10.0 baseline", async (entry) => {
    const baseline = JSON.parse(readFileSync(`${BASELINE_DIR}${entry.label}.json`, "utf8"));
    const captured = await captureEntry(entry);
    // `SceneBody.bindings` is an additive optional field (04 §6) that 0.10.0 did not have, so it is
    // set aside here; `text` and everything else must still match.
    const scene = (captured as { initialScene: { body: { bindings?: unknown } } }).initialScene;
    delete scene.body.bindings;
    // `SimulationView.planning` (10 §9.1) is likewise additive, and only the simulation kind's.
    delete (captured as { initialScene: { view?: { kindView?: { planning?: unknown } } } }).initialScene.view?.kindView?.planning;
    // 0.10.0 called this home unreachable, though the campaign's winning run moves into it (S212).
    // The recording keeps the warning; only that one, on that one home, may be missing now.
    if (entry.label === "long-horizon-win") {
      const withdrawn = (w: { code: string; path: string }): boolean => w.code === "unreachable_content" && w.path === "housing-upgraded";
      const findings = (baseline as { validation: { warnings: { code: string; path: string }[] } }).validation;
      expect(findings.warnings.some(withdrawn)).toBe(true);
      findings.warnings = findings.warnings.filter((w) => !withdrawn(w));
    }
    expect(captured).toEqual(baseline);
  });
});

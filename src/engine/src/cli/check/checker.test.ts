/** S203: every registry finding is the combined build's, and names the inputs it arose from. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { KindRegistry } from "../../core/kernel/types.js";
import { simulationKind } from "../../kinds/simulation/kind.js";
import { storyGraphKind } from "../../kinds/story-graph/kind.js";
import { worldGraphKind } from "../../kinds/world-graph/kind.js";
import { checkDocuments, type CheckDocument, type CheckFinding } from "./checker.js";

const kinds = { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;

interface Options {
  /** Module ids this campaign includes. */
  readonly includes?: readonly string[];
  /** A choice label key with no string behind it. */
  readonly missingKey?: string;
  readonly strings?: Readonly<Record<string, string>>;
  /** Adds a node nothing reaches, which story-graph validation warns about. */
  readonly orphan?: boolean;
}

function campaign(id: string, options: Options = {}): CheckDocument {
  const includes = options.includes ?? [];
  const document = {
    formatVersion: 2,
    catalog: { title: id, description: id, duration: "short", contentNotice: "none", featured: false },
    campaign: {
      id,
      kindId: "story-graph",
      version: "1.0.0",
      titleKey: `${id}.title`,
      content: {
        descriptionKey: `${id}.desc`,
        variables: {},
        startNodeId: "start",
        achievements: [],
        module: { inputs: [], outputs: [] },
        nodes: {
          start: { id: "start", kind: "choice", textKey: `${id}.start`, choices: [{ id: "go", labelKey: options.missingKey ?? `${id}.go`, goto: "end" }] },
          end: { id: "end", kind: "ending", textKey: `${id}.end`, endingId: "done" },
          ...(options.orphan ? { orphan: { id: "orphan", kind: "ending", textKey: `${id}.end`, endingId: "never" } } : {}),
        },
      },
      ...(includes.length === 0
        ? {}
        : { includes: includes.map((target) => ({ alias: target, ref: { id: target, version: "1.0.0" }, binding: { exits: { done: "end" } } })) }),
    },
    strings: {
      [`${id}.title`]: id,
      [`${id}.desc`]: id,
      [`${id}.start`]: id,
      [`${id}.go`]: id,
      [`${id}.end`]: id,
      ...options.strings,
    },
  };
  return { input: `${id}.json`, document };
}

const registry = (findings: readonly CheckFinding[]) => findings.map((f) => ({ code: f.code, inputs: f.inputs, campaignId: f.campaignId }));

describe("S203 — findings carry the inputs they arose from", () => {
  it("accepts a sound set with a composed module", () => {
    const checked = checkDocuments([campaign("a", { includes: ["b"] }), campaign("b")], kinds);
    expect(checked.errors).toEqual([]);
    expect(checked.registry).toBeDefined();
  });

  it("S203.1 reports an include cycle for the set, and no include_missing", () => {
    const checked = checkDocuments([campaign("a", { includes: ["b"] }), campaign("b", { includes: ["a"] })], kinds);
    expect(registry(checked.errors)).toEqual([{ code: "include_cycle", inputs: ["a.json", "b.json"], campaignId: undefined }]);
  });

  it("S203.2 names a shared fault once per campaign that has it", () => {
    const checked = checkDocuments(
      [campaign("a", { includes: ["b"], missingKey: "shared.gone" }), campaign("b"), campaign("c", { missingKey: "shared.gone" })],
      kinds,
    );
    expect(registry(checked.errors)).toEqual([
      { code: "missing_string_key", inputs: ["a.json", "b.json"], campaignId: "a" },
      { code: "missing_string_key", inputs: ["c.json"], campaignId: "c" },
    ]);
  });

  it("S203.3 attributes warnings by the same rules", () => {
    const checked = checkDocuments([campaign("a", { includes: ["b"], orphan: true }), campaign("b"), campaign("c")], kinds);
    expect(checked.warnings.length).toBeGreaterThan(0);
    for (const warning of checked.warnings) expect(warning).toMatchObject({ inputs: ["a.json", "b.json"], campaignId: "a" });
  });

  it("S203.4 names the host of a missing include target", () => {
    const checked = checkDocuments([campaign("a", { includes: ["gone"] }), campaign("c")], kinds);
    expect(registry(checked.errors)).toEqual([{ code: "include_missing", inputs: ["a.json"], campaignId: "a" }]);
  });

  it("S203.4 names every holder of a conflicting string", () => {
    const checked = checkDocuments(
      [campaign("a", { strings: { "shared.key": "one" } }), campaign("b"), campaign("c", { strings: { "shared.key": "two" } })],
      kinds,
    );
    expect(registry(checked.errors)).toEqual([{ code: "string_conflict", inputs: ["a.json", "c.json"], campaignId: undefined }]);
  });

  it("S203.4 names every input for a finding tied to no campaign", () => {
    const gap = { ...kinds, "story-graph": { ...storyGraphKind, reasonCodes: ["no_message"] } } as unknown as KindRegistry;
    const checked = checkDocuments([campaign("a"), campaign("b")], gap);
    expect(registry(checked.errors)).toEqual([{ code: "missing_kind_reason_message", inputs: ["a.json", "b.json"], campaignId: undefined }]);
  });

  it("names the host and its modules for a composition the kind rejects", () => {
    // The module's one ending is left unmapped, which only `composeContent` can see.
    const host = campaign("a", { includes: ["b"] });
    (host.document as { campaign: { includes: { binding: { exits: Record<string, string> } }[] } }).campaign.includes[0]!.binding.exits = {};
    const checked = checkDocuments([host, campaign("b"), campaign("c")], kinds);
    expect(checked.errors.length).toBeGreaterThan(0);
    for (const error of checked.errors) expect(error).toMatchObject({ inputs: ["a.json", "b.json"], campaignId: "a" });
  });

  it("S203.1 `game-engine mcp` exits 5 on a cycle and names both files", () => {
    const dir = mkdtempSync(join(tmpdir(), "game-engine-check-"));
    try {
      const files = [campaign("a", { includes: ["b"] }), campaign("b", { includes: ["a"] })].map(({ input, document }) => {
        writeFileSync(join(dir, input), JSON.stringify(document));
        return join(dir, input);
      });
      const run = spawnSync(
        process.execPath,
        ["--import", "tsx", "src/cli/main.ts", "mcp", "--data", join(dir, "data"), ...files.flatMap((file) => ["--campaign", file])],
        { cwd: fileURLToPath(new URL("../../../", import.meta.url)), encoding: "utf8", input: "", timeout: 60_000 },
      );
      expect(run.status).toBe(5);
      expect(run.stderr).toContain(`${files[0]}, ${files[1]}: include_cycle`);
      expect(run.stderr).not.toContain("include_missing");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

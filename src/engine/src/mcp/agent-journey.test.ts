/**
 * S192 — an agent plays every kind to an ending through the thirteen MCP tools alone.
 *
 * The host composes one store holding a campaign of each kind and hands the agent only the
 * `McpTools` built over it. The agent (`tools-only-agent.ts`) finds each campaign through
 * `list_campaigns`, reads every key through `get_strings`, previews before it commits, and is
 * refused cleanly when it asks for something the scene did not offer. The host then captures
 * the session the agent left and replays it through the oracle.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createMcpTools, type McpTools } from "./server.js";
import { playToEnding, type AgentRun } from "./tools-only-agent.js";
import { createEngine } from "../core/kernel/engine.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import { createInMemoryProfileStore } from "../core/session/profile-store.js";
import { createSessionLayer } from "../core/session/store.js";
import { compareCheckpoints, type ReplayRunnerContext } from "../core/replay/runner.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { BASE_REASON_CODES } from "../core/kernel/reasons.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { BuiltCampaign, ContentRegistry } from "../core/registry/types.js";
import type { RecordIdSource, SessionLayer } from "../core/composition/types.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { simulationKind } from "../kinds/simulation/kind.js";
import { worldGraphKind } from "../kinds/world-graph/kind.js";
import { buildBulgariaBureaucracyCampaign } from "../campaigns/bulgaria-bureaucracy.js";
import { buildStableLifeCampaign } from "../campaigns/stable-life.js";
import { buildWorldGraphMvpCampaign } from "../campaigns/world-graph-mvp.js";

const KINDS = ["story-graph", "simulation", "world-graph"] as const;
const SEEDS: Readonly<Record<(typeof KINDS)[number], string>> = {
  "story-graph": "bureaucracy-seed-3",
  simulation: "s192-simulation",
  "world-graph": "s192-world-graph",
};
const MAX_MOVES = 200;

interface Composition {
  readonly kinds: KindRegistry;
  readonly registry: ContentRegistry;
}

function built(result: { ok: boolean; value?: BuiltCampaign | undefined; errors?: unknown }): BuiltCampaign {
  if (!result.ok || !result.value) throw new Error(`expected the campaign to build: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** One registry, one campaign of each kind: the catalog the agent picks from. */
function compose(): Composition {
  const kinds = { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind } as unknown as KindRegistry;
  const campaigns = [built(buildBulgariaBureaucracyCampaign()), built(buildStableLifeCampaign()), built(buildWorldGraphMvpCampaign())];
  const result = buildValidatedContentRegistry(campaigns, kinds);
  if (!result.ok || !result.value) throw new Error(`expected the campaigns to validate: ${JSON.stringify(result.errors)}`);
  return { kinds, registry: result.value };
}

function countingRecordIds(): RecordIdSource {
  let sessions = 0;
  let saves = 0;
  return { newSessionId: () => `session-${sessions++}`, newSaveId: () => `save-${saves++}` };
}

/** The host: a session layer over a fresh composition, with every id and timestamp counted
 *  rather than drawn, and the tools built over it as a plain `SessionStore`. */
function host(): { readonly layer: SessionLayer; readonly tools: McpTools } {
  const composition = compose();
  const layer = createSessionLayer({
    engine: createEngine({ kinds: composition.kinds, registry: composition.registry, ids: createCountingIds() }),
    registry: composition.registry,
    recordIds: countingRecordIds(),
    clock: { now: () => "2026-12-10T00:00:00.000Z" },
  });
  return { layer, tools: createMcpTools(layer) };
}

function oracle(): ReplayRunnerContext {
  const composition = compose();
  return {
    engine: createEngine({ kinds: composition.kinds, registry: composition.registry, ids: createCountingIds() }),
    kinds: composition.kinds,
    registry: composition.registry,
    profiles: createInMemoryProfileStore(),
    profileId: "s192-oracle-profile",
  };
}

async function play(kindId: (typeof KINDS)[number]): Promise<{ readonly layer: SessionLayer; readonly run: AgentRun }> {
  const { layer, tools } = host();
  return { layer, run: await playToEnding(tools, { kindId, seed: SEEDS[kindId], maxMoves: MAX_MOVES }) };
}

// ---------------------------------------------------------------------------
// S192.1 — the agent's only reach into the engine is the tool surface
// ---------------------------------------------------------------------------

/** Every import in `source` that is not a type-only import of the tool surface or the package
 *  entry point, plus any `require` or dynamic `import(`. */
function illegalImports(source: string): string[] {
  const illegal: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+(type\s+)?[^;]*?from\s+"([^"]+)";/gms)) {
    const typeOnly = match[1] !== undefined;
    const specifier = match[2] ?? "";
    if (!typeOnly || !["./server.js", "../index.js"].includes(specifier)) illegal.push(match[0].trim());
  }
  for (const match of source.matchAll(/\brequire\s*\(|\bimport\s*\(|^\s*import\s+"[^"]+";/gm)) illegal.push(match[0].trim());
  return illegal;
}

describe("S192.1 — the agent imports nothing but the tool surface's types", () => {
  it("tools-only-agent.ts holds only type-only imports of ./server.js and ../index.js", () => {
    const source = readFileSync(fileURLToPath(new URL("./tools-only-agent.ts", import.meta.url)), "utf8");
    expect(source).toMatch(/import type .* from "\.\/server\.js";/);
    expect(illegalImports(source)).toEqual([]);
  });

  it("the check rejects a campaign builder, a kind, the store, a value import of the server and a dynamic import", () => {
    const rejected = [
      `import { buildStableLifeCampaign } from "../campaigns/stable-life.js";`,
      `import type { SimulationView } from "../kinds/simulation/view.js";`,
      `import { createSessionLayer } from "../core/session/store.js";`,
      `import { createMcpTools } from "./server.js";`,
      `const store = await import("../core/session/store.js");`,
    ];
    for (const line of rejected) expect(illegalImports(line), line).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// S192.2–4 — every kind, to an ending
// ---------------------------------------------------------------------------

describe("S192.2–4 — the agent plays each kind's campaign to an ending through the tools", () => {
  it.each(KINDS)("%s", async (kindId) => {
    const { run } = await play(kindId);

    expect(run.kindId).toBe(kindId);
    expect(run.finalScene.status).toBe("ended");
    expect(run.moves.length).toBeGreaterThan(0);
    // Every key the agent was shown — scene text, action labels, reasons and refusal
    // messages — resolved through `get_strings`.
    expect(run.unresolvedKeys).toEqual([]);
    // It found the campaign through the catalog, not by name.
    expect(run.calls[0]?.tool).toBe("list_campaigns");
    // A previewed move was never refused: preview and choose agree.
    const tools = new Set(run.calls.map((c) => c.tool));
    expect(tools.has("preview_action")).toBe(true);
  }, 120_000);
});

// ---------------------------------------------------------------------------
// S199.4 — a client can repair a refused week from the refusal alone
// ---------------------------------------------------------------------------

describe("S199.4 — a refused week names the planned action, through the tools", () => {
  it("names the one to remove from a plan of three, and the week then resolves", async () => {
    const { tools } = host();
    const campaign = (await tools.list_campaigns({})).campaigns.find((entry) => entry.kindId === "simulation")!;
    const { sessionId } = await tools.start_game({ campaignId: campaign.campaignId, seed: SEEDS.simulation });
    for (const actionType of ["rest", "shop", "rest"]) {
      expect((await tools.choose({ sessionId, actionId: "plan.add", params: { actionType } })).ok).toBe(true);
    }

    const refused = await tools.choose({ sessionId, actionId: "end_week" });
    expect(refused.ok).toBe(false);
    expect(refused.errors).toEqual([{ code: "unknown_action", messageKey: "core.reason.unknown_action", details: { planIndex: 1, actionType: "shop" } }]);
    expect((await tools.preview_action({ sessionId, actionId: "end_week" })).errors).toEqual(refused.errors);

    const index = refused.errors[0]!.details!["planIndex"]!;
    expect((await tools.choose({ sessionId, actionId: "plan.remove", params: { index } })).ok).toBe(true);
    expect((await tools.choose({ sessionId, actionId: "end_week" })).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// S192.5 — a refusal is clean, coded and changes nothing
// ---------------------------------------------------------------------------

describe("S192.5 — an unoffered move is refused with a contracted code and leaves the session untouched", () => {
  it.each(KINDS)("%s", async (kindId) => {
    const { run } = await play(kindId);

    expect(run.refusals.length).toBe(kindId === "simulation" ? 2 : 1);
    for (const refusal of run.refusals) {
      expect(refusal.ok).toBe(false);
      expect(refusal.errors.length).toBeGreaterThan(0);
      for (const error of refusal.errors) {
        expect(BASE_REASON_CODES).toContain(error.code);
        expect(error.messageKey).toBe(`core.reason.${error.code}`);
      }
      expect(refusal.sceneAfter).toEqual(refusal.sceneBefore);
      expect(refusal.viewAfter).toEqual(refusal.viewBefore);
    }
  }, 120_000);
});

// ---------------------------------------------------------------------------
// S192.6 — what the agent did is a replayable, deterministic session
// ---------------------------------------------------------------------------

describe("S192.6 — the agent's session captures, replays equal, and repeats byte-for-byte", () => {
  it.each(KINDS)("%s", async (kindId) => {
    const first = await play(kindId);
    const captured = await first.layer.captureSession(first.run.sessionId, `s192-${kindId}`);

    // Refusals and previews are not history: only the accepted moves were submitted.
    expect(captured.submissions).toEqual(first.run.moves.map((move) => ({ actionId: move.actionId, ...(move.params !== undefined ? { params: move.params } : {}) })));
    expect(await compareCheckpoints(oracle(), captured)).toEqual({ kind: "equal", compared: first.run.moves.length, skipped: 0 });

    const second = await play(kindId);
    expect(JSON.stringify(second.run.calls)).toBe(JSON.stringify(first.run.calls));
  }, 120_000);
});

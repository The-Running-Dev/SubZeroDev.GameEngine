import { describe, it, expect } from "vitest";
import { createMcpTools, type McpTools } from "./server.js";
import { TextClient } from "../clients/text/client.js";
import { createEngine } from "../core/kernel/engine.js";
import { createInMemorySessionStore } from "../core/session/store.js";
import { buildValidatedContentRegistry } from "../core/validation/tiered.js";
import { storyGraphKind } from "../kinds/story-graph/kind.js";
import { simulationKind } from "../kinds/simulation/kind.js";
import { createCountingIds } from "../core/determinism/counting-ids.js";
import type { KindRegistry } from "../core/kernel/types.js";
import type { SessionStore } from "../core/session/types.js";
import type { IdSource } from "../core/composition/types.js";
import { buildBulgariaBureaucracyCampaign, BULGARIA_BUREAUCRACY_CAMPAIGN_ID } from "../campaigns/bulgaria-bureaucracy.js";
import { buildStableLifeCampaign, STABLE_LIFE_CAMPAIGN_ID } from "../campaigns/stable-life.js";
import { createInMemoryProfileStore } from "../core/session/profile-store.js";
import type { ProfileStore } from "../core/session/types.js";

// The scan-verified seed whose first weighted pick at clerk_review (3 expired : 1 room_14)
// lands on room_14 — see plans/22-w15-bureaucracy-campaign-and-broken-fixtures.md.
const SEED = "bureaucracy-seed-3";

function buildStore(ids?: IdSource, profiles?: ProfileStore): SessionStore {
  const built = buildBulgariaBureaucracyCampaign();
  if (!built.ok || !built.value) throw new Error("expected the real campaign to build");
  const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
  const registryResult = buildValidatedContentRegistry([built.value], kinds);
  if (!registryResult.ok || !registryResult.value) throw new Error("expected the real campaign to validate");

  const engine = createEngine({ kinds, registry: registryResult.value, ...(ids ? { ids } : {}) });
  return createInMemorySessionStore({ engine, registry: registryResult.value, ...(profiles ? { profiles } : {}) });
}

function makeTools(): McpTools {
  return createMcpTools(buildStore());
}

describe("McpTools — the API coverage checklist (09-clients.md §4)", () => {
  it("list_campaigns — returns the real campaign summary", async () => {
    const tools = makeTools();
    const catalog = await tools.list_campaigns({});
    expect(catalog.campaigns).toEqual([{ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, kindId: "story-graph", titleKey: "bureaucracy.campaign.title" }]);
    expect(catalog.strings["bureaucracy.campaign.title"]).toBe("The Bureaucracy");
  });

  it("start_game — args { campaignId, seed?, profileId? }, returns { sessionId, scene }", async () => {
    const tools = makeTools();
    const result = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    expect(result.sessionId).toBeTruthy();
    expect(result.scene.body.text).toContain("A handwritten");
    expect(result.scene.actions.map((a) => a.id).sort()).toEqual(["ask_guard", "coffee", "try_another_entrance", "wait"]);
  });

  it("start_game — never forwards audience to the store, even if a caller bypasses the type system", async () => {
    // StartGameArgs has no `audience` field, so this can't be expressed through the
    // type — simulating an untyped MCP transport (real JSON-RPC args from an LLM aren't
    // type-checked) attempting the widening finding 1 flagged. A recording fake store
    // (not the real one) proves what config actually reaches createSession, since the
    // real story-graph kind's project() doesn't branch on audience and so can't show a
    // difference through get_state alone.
    let capturedConfig: unknown;
    const recordingStore = {
      listCampaigns: () => Promise.resolve({ campaigns: [], strings: {} }),
      getScene: () => Promise.reject(new Error("unused")),
      getView: () => Promise.reject(new Error("unused")),
      getStrings: () => Promise.reject(new Error("unused")),
      createSession: (config: unknown) => {
        capturedConfig = config;
        return Promise.resolve({ sessionId: "s1", scene: { gameId: "g1", status: "active" as const, body: { textKey: "t", text: "t" }, actions: [], view: { gameId: "g1", status: "active" as const, kindView: {} } } });
      },
      resumeSession: () => Promise.reject(new Error("unused")),
      submitAction: () => Promise.reject(new Error("unused")),
      saveGame: () => Promise.reject(new Error("unused")),
      loadGame: () => Promise.reject(new Error("unused")),
    } as unknown as SessionStore;

    const tools = createMcpTools(recordingStore);
    const untypedArgs = { campaignId: "c", seed: "s", audience: "ai" } as unknown as Parameters<McpTools["start_game"]>[0];
    await tools.start_game(untypedArgs);

    expect(capturedConfig).toEqual({ campaignId: "c", seed: "s" });
    expect(capturedConfig).not.toHaveProperty("audience");
  });

  it("continue_game — returns the current scene unchanged, no side effect", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const resumed = await tools.continue_game({ sessionId: created.sessionId });
    expect(resumed).toEqual(created.scene);
  });

  it("get_scene — matches what start_game returned for the same session", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const scene = await tools.get_scene({ sessionId: created.sessionId });
    expect(scene).toEqual(created.scene);
  });

  it("get_state — returns the real StoryGraphView through PlayerView", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const view = await tools.get_state({ sessionId: created.sessionId });
    const kindView = view.kindView as { turn: number; stats: { var: string }[] };
    expect(kindView.turn).toBe(0);
    expect(kindView.stats.map((s) => s.var).sort()).toEqual(["connections", "preparation", "pressure"]);
  });

  it("get_strings — resolves LocKeys through the registry", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const strings = await tools.get_strings({ sessionId: created.sessionId });
    expect(strings["bureaucracy.municipality.choice_wait"]).toBe("Wait for the municipal registry");
  });

  it("choose — submitAction under the MCP name; carries the new Scene, never the envelope", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const result = await tools.choose({ sessionId: created.sessionId, actionId: "wait" });
    expect(result.ok).toBe(true);
    expect(result.scene?.body.text).toContain("quietly circles");
    expect(result).not.toHaveProperty("kindState");
    expect(result).not.toHaveProperty("actionLog");
  });

  it("preview_action — returns the prospective scene without changing the session", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const preview = await tools.preview_action({ sessionId: created.sessionId, actionId: "wait" });

    expect(preview.ok).toBe(true);
    expect(preview.scene?.body.text).toContain("quietly circles");
    expect(await tools.get_scene({ sessionId: created.sessionId })).toEqual(created.scene);
  });

  it("save_game — narrows the store's SaveHandle to { saveId } only", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const saved = await tools.save_game({ sessionId: created.sessionId });
    expect(Object.keys(saved)).toEqual(["saveId"]);
    expect(saved.saveId).toBeTruthy();
  });

  it("load_game — a fresh session from the save renders the same scene the save point was at", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    await tools.choose({ sessionId: created.sessionId, actionId: "wait" });
    const sceneAfterWait = await tools.get_scene({ sessionId: created.sessionId });
    const saved = await tools.save_game({ sessionId: created.sessionId });

    const loaded = await tools.load_game({ saveId: saved.saveId });
    expect(loaded.sessionId).not.toBe(created.sessionId);
    expect(loaded.scene).toEqual(sceneAfterWait);
  });

  it("list_saves — a player-keyed save list, args { profileId }", async () => {
    const store = buildStore();
    const tools = createMcpTools(store);
    const profileId = "mcp-lifecycle-profile";

    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED, profileId });
    await tools.choose({ sessionId: created.sessionId, actionId: "wait" });
    const saved = await store.saveGame(created.sessionId);

    const saves = await tools.list_saves({ profileId });
    expect(saves).toEqual([{ saveId: saved.saveId, campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, savedAt: expect.any(String), savedAtSeq: 1 }]);
    expect(await tools.list_saves({ profileId: "someone-else" })).toEqual([]);
  });

  it("branch_session — args { sessionId, atActionCount }, returns { sessionId, scene } for a session identical to the source", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    await tools.choose({ sessionId: created.sessionId, actionId: "wait" });

    const branched = await tools.branch_session({ sessionId: created.sessionId, atActionCount: 1 });
    expect(branched.sessionId).not.toBe(created.sessionId);
    expect(branched.scene).toEqual(await tools.get_scene({ sessionId: created.sessionId }));
  });

  it("delete_save — args { profileId, saveId, expectedSavedAt }, removes exactly the addressed save", async () => {
    const store = buildStore();
    const tools = createMcpTools(store);
    const profileId = "mcp-delete-profile";

    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED, profileId });
    const saved = await store.saveGame(created.sessionId);
    const [summary] = await tools.list_saves({ profileId });

    await tools.delete_save({ profileId, saveId: saved.saveId, expectedSavedAt: summary!.savedAt });
    expect(await tools.list_saves({ profileId })).toEqual([]);
  });

  it("delete_session — args { sessionId, profileId? }, removes the session under its own profile only", async () => {
    const tools = createMcpTools(buildStore());
    const { sessionId } = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED, profileId: "p" });

    await expect(tools.delete_session({ sessionId })).rejects.toMatchObject({ code: "unknown_session" });
    await tools.delete_session({ sessionId, profileId: "p" });
    await expect(tools.get_scene({ sessionId })).rejects.toMatchObject({ code: "unknown_session" });
  });
});

function buildSimulationStore(): SessionStore {
  const built = buildStableLifeCampaign();
  if (!built.ok || !built.value) throw new Error("expected the Stable Life fixture campaign to build");
  const kinds = { simulation: simulationKind } as unknown as KindRegistry;
  const registryResult = buildValidatedContentRegistry([built.value], kinds);
  if (!registryResult.ok || !registryResult.value) throw new Error("expected the Stable Life fixture campaign to validate");

  const engine = createEngine({ kinds, registry: registryResult.value });
  return createInMemorySessionStore({ engine, registry: registryResult.value });
}

function makeSimulationTools(): McpTools {
  return createMcpTools(buildSimulationStore());
}

// A simulation column (W50) — the same ten operations, proven against a kind whose
// actions carry declared `params`, mirroring the text-client suite's own "sim.N" numbering.
describe("McpTools — the API coverage checklist, simulation kind (09-clients.md §4, W50)", () => {
  it("sim.1. list_campaigns — includes the Stable Life campaign summary", async () => {
    const tools = makeSimulationTools();
    const catalog = await tools.list_campaigns({});
    expect(catalog.campaigns).toContainEqual({ campaignId: STABLE_LIFE_CAMPAIGN_ID, kindId: "simulation", titleKey: "stable-life.campaign.title" });
  });

  it("sim.2. start_game — returns { sessionId, scene } for Stable Life", async () => {
    const tools = makeSimulationTools();
    const result = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    expect(result.sessionId).toBeTruthy();
    expect(result.scene.actions.map((a) => a.id).sort()).toEqual(["end_week", "plan.add", "plan.clear", "plan.remove"]);
  });

  it("sim.3. continue_game — returns the current scene unchanged, no side effect", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const resumed = await tools.continue_game({ sessionId: created.sessionId });
    expect(resumed).toEqual(created.scene);
  });

  it("sim.4. get_scene — matches what start_game returned for the same session", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const scene = await tools.get_scene({ sessionId: created.sessionId });
    expect(scene).toEqual(created.scene);
  });

  it("sim.5. get_state — returns the real SimulationView through PlayerView", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const view = await tools.get_state({ sessionId: created.sessionId });
    const kindView = view.kindView as { calendar: { currentWeek: number } };
    expect(kindView.calendar.currentWeek).toBe(1);
  });

  it("sim.6. get_strings — resolves LocKeys through the registry", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const strings = await tools.get_strings({ sessionId: created.sessionId });
    expect(strings["stable-life.scene.status"]).toContain("Week {week}");
  });

  it("sim.7. choose — plan.add's declared actionType param reaches the kind through the MCP name", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const result = await tools.choose({ sessionId: created.sessionId, actionId: "plan.add", params: { actionType: "rest" } });
    expect(result.ok).toBe(true);
    expect(result).not.toHaveProperty("kindState");
  });

  it("sim.8. preview_action — returns the prospective result without committing it", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const preview = await tools.preview_action({ sessionId: created.sessionId, actionId: "plan.add", params: { actionType: "rest" } });
    expect(preview.ok).toBe(true);
    expect(await tools.get_scene({ sessionId: created.sessionId })).toEqual(created.scene);
  });

  it("sim.9. save_game — narrows the store's SaveHandle to { saveId } only", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    const saved = await tools.save_game({ sessionId: created.sessionId });
    expect(Object.keys(saved)).toEqual(["saveId"]);
  });

  it("sim.10. load_game — a fresh session from the save renders the same scene the save point was at", async () => {
    const tools = makeSimulationTools();
    const created = await tools.start_game({ campaignId: STABLE_LIFE_CAMPAIGN_ID, seed: "sim-mcp-seed" });
    await tools.choose({ sessionId: created.sessionId, actionId: "plan.add", params: { actionType: "rest" } });
    const sceneAfterAdd = await tools.get_scene({ sessionId: created.sessionId });
    const saved = await tools.save_game({ sessionId: created.sessionId });

    const loaded = await tools.load_game({ saveId: saved.saveId });
    expect(loaded.scene).toEqual(sceneAfterAdd);
  });
});

describe("McpTools — an agent is a player (09-clients.md §7)", () => {
  it("completes the Bureaucracy arc through choose alone, reaching the ending and the achievement", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const sessionId = created.sessionId;

    let scene = created.scene;
    let result;
    while (scene.status !== "ended") {
      const action = scene.actions.find((candidate) => candidate.available);
      if (!action) throw new Error("expected an available action");
      result = await tools.choose({ sessionId, actionId: action.id });
      if (!result.scene) throw new Error("expected a projected scene");
      scene = result.scene;
    }

    expect(result?.ok).toBe(true);
    expect(result?.scene?.status).toBe("ended");
    expect(result?.scene?.body.text).toContain("Document Obtained");

    const view = await tools.get_state({ sessionId });
    const kindView = view.kindView as { unlockedAchievements: string[]; ending?: { endingId: string } };
    expect(kindView.unlockedAchievements).toContain("it_builds_character");
    expect(kindView.ending?.endingId).toBe("document_obtained");
  });

  it("sees no more than a human client does — a hidden choice returns unknown_action, not a richer error", async () => {
    const tools = makeTools();
    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
    const result = await tools.choose({ sessionId: created.sessionId, actionId: "totally_fake_action" });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([{ code: "unknown_action", messageKey: "core.reason.unknown_action" }]);
  });
});

describe("catalog progress reflects a reached terminal (W98.4, W98.5)", () => {
  it("list_campaigns' progress is discovered:0 before finishing and discovered:1 after, gated by profileId", async () => {
    const profiles = createInMemoryProfileStore();
    const store = buildStore(undefined, profiles);
    const tools = createMcpTools(store);
    const profileId = "mcp-progress-profile";

    const before = await tools.list_campaigns({ profileId });
    const beforeSummary = before.campaigns.find((c) => c.campaignId === BULGARIA_BUREAUCRACY_CAMPAIGN_ID);
    expect(beforeSummary?.progress?.discovered).toBe(0);
    expect(beforeSummary?.progress?.total).toBeGreaterThan(0);

    const created = await tools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED, profileId });
    let scene = created.scene;
    let result;
    while (scene.status !== "ended") {
      const action = scene.actions.find((candidate) => candidate.available);
      if (!action) throw new Error("expected an available action");
      result = await tools.choose({ sessionId: created.sessionId, actionId: action.id });
      if (!result.scene) throw new Error("expected a projected scene");
      scene = result.scene;
    }
    expect(result?.scene?.status).toBe("ended");

    const after = await tools.list_campaigns({ profileId });
    const afterSummary = after.campaigns.find((c) => c.campaignId === BULGARIA_BUREAUCRACY_CAMPAIGN_ID);
    expect(afterSummary?.progress).toEqual({ discovered: 1, total: beforeSummary?.progress?.total });
  });

  it("without a profileId, no summary carries a progress field at all", async () => {
    const tools = createMcpTools(buildStore(undefined, createInMemoryProfileStore()));
    const catalog = await tools.list_campaigns({});
    const summary = catalog.campaigns.find((c) => c.campaignId === BULGARIA_BUREAUCRACY_CAMPAIGN_ID);
    expect(summary?.progress).toBeUndefined();
  });
});

describe("the client contract's proof (09-clients.md §1)", () => {
  it("the same seed and choices, under the same counting IdSource, produce identical scene/view sequences through TextClient and McpTools", async () => {
    const textClient = new TextClient(buildStore(createCountingIds()));
    const mcpTools = createMcpTools(buildStore(createCountingIds()));

    async function runViaTextClient(): Promise<unknown[]> {
      const snapshots: unknown[] = [];
      const created = await textClient.createSession({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
      const sessionId = created.value.sessionId;
      snapshots.push(created.value.scene, (await textClient.getView(sessionId)).value);

      let scene = created.value.scene;
      while (scene.status !== "ended") {
        const actionId = scene.actions.find((action) => action.available)?.id;
        if (!actionId) throw new Error("expected an available action");
        const result = await textClient.submitAction(sessionId, actionId);
        if (!result.value.scene) throw new Error("expected a projected scene");
        scene = result.value.scene;
        snapshots.push(result.value.scene, (await textClient.getView(sessionId)).value);
      }
      return snapshots;
    }

    async function runViaMcpTools(): Promise<unknown[]> {
      const snapshots: unknown[] = [];
      const created = await mcpTools.start_game({ campaignId: BULGARIA_BUREAUCRACY_CAMPAIGN_ID, seed: SEED });
      const sessionId = created.sessionId;
      snapshots.push(created.scene, await mcpTools.get_state({ sessionId }));

      let scene = created.scene;
      while (scene.status !== "ended") {
        const actionId = scene.actions.find((action) => action.available)?.id;
        if (!actionId) throw new Error("expected an available action");
        const result = await mcpTools.choose({ sessionId, actionId });
        if (!result.scene) throw new Error("expected a projected scene");
        scene = result.scene;
        snapshots.push(result.scene, await mcpTools.get_state({ sessionId }));
      }
      return snapshots;
    }

    const textClientSnapshots = await runViaTextClient();
    const mcpSnapshots = await runViaMcpTools();

    expect(mcpSnapshots).toEqual(textClientSnapshots);
    // Not vacuous: the two runs actually reached the ending, not just failed identically.
    const finalScene = textClientSnapshots.at(-2) as { status: string };
    expect(finalScene.status).toBe("ended");
  });
});

// S121 — the review's probe, through the MCP names: a hidden story-graph variable set by a
// choice must not reach a caller through `choose` or `preview_action` (20-contract.md §7).
describe("S121 — MCP results carry no hidden record", () => {
  const SECRET = 8675309;

  function hiddenVariableTools(): McpTools {
    const campaign = {
      id: "hidden-probe",
      kindId: "story-graph" as const,
      version: "1",
      titleKey: "t",
      content: {
        descriptionKey: "t",
        startNodeId: "start",
        achievements: [],
        variables: { secret: { type: "int", initial: 0, visible: false } },
        nodes: {
          start: {
            id: "start",
            kind: "choice",
            textKey: "t",
            choices: [{ id: "go", labelKey: "t", goto: "end", effects: [{ op: "set", var: "secret", value: SECRET }] }],
          },
          end: { id: "end", kind: "ending", textKey: "t", endingId: "finished" },
        },
      },
    };
    const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
    const strings = new Map([["t", "Test"]]);
    const validation = storyGraphKind.validateCampaign(campaign, strings);
    if (!validation.ok) throw new Error(`expected the probe campaign to validate: ${JSON.stringify(validation.errors)}`);
    const registry = { campaigns: new Map([[campaign.id, campaign]]), strings };
    const engine = createEngine({ kinds, registry });
    return createMcpTools(createInMemorySessionStore({ engine, registry }));
  }

  for (const tool of ["preview_action", "choose"] as const) {
    it(`${tool}: the whole result omits the hidden variable's change`, async () => {
      const tools = hiddenVariableTools();
      const { sessionId } = await tools.start_game({ campaignId: "hidden-probe" });
      const result = await tools[tool]({ sessionId, actionId: "go" });

      expect(result.ok).toBe(true);
      expect(JSON.stringify(result)).not.toContain(String(SECRET));
      expect(result.changes.every((change) => change.visible)).toBe(true);
    });
  }
});

// Capture is a host operation (20-contract.md, "Capturing a session"): no agent can export a
// session, so no tool reaches SessionLayer.captureSession.
describe("S139.9 — no MCP tool captures a session", () => {
  it("the fourteen tools are unchanged and none names capture", () => {
    const names = Object.keys(makeTools());
    expect(names).toHaveLength(14);
    expect(names.filter((name) => name.includes("capture"))).toEqual([]);
  });
});

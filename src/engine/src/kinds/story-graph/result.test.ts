/**
 * S184 — a trusted host reports an encounter result no client can submit (20-contract §2, §3,
 * §4, §10.2, §12; 03 §3, §8, §9, §11).
 *
 * One fixture drives every layer: the start node `arena` awaits the result `wave`, whose one
 * value `remaining` is bounded above by the visible variable `hp` and written into it; its
 * player choices stay offered — `wait` loops back onto the node (a fresh ticket), `flee` leaves
 * it. The result's `goto` is `camp`, which awaits nothing.
 */

import { describe, it, expect } from "vitest";
import { storyGraphKind } from "./kind.js";
import { validateCampaign } from "./validate.js";
import type { StoryGraphCampaign } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";
import type { StoryGraphView } from "./view.js";
import type { Engine, GameState, KindRegistry, ResultReport } from "../../core/kernel/types.js";
import type { Campaign, ContentRegistry } from "../../core/registry/types.js";
import type { LocKey } from "../../core/localization/types.js";
import type { SessionStore } from "../../core/session/types.js";
import { createEngine } from "../../core/kernel/engine.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { runFixture } from "../../core/determinism/harness.js";
import { createSessionLayer } from "../../core/session/store.js";
import { BASE_REASON_CODES, CORE_REASON_MESSAGES } from "../../core/kernel/reasons.js";
import { buildReplayOutcome, compareCheckpoints, createReplayContext } from "../../core/replay/runner.js";

function content(): StoryGraphCampaign {
  return {
    descriptionKey: "d",
    variables: {
      hp: { type: "int", initial: 10, min: 0, max: 10, visible: true, labelKey: "stat.hp" },
      waves: { type: "int", initial: 0 },
    },
    startNodeId: "arena",
    achievements: [],
    nodes: {
      arena: {
        id: "arena",
        kind: "choice",
        textKey: "t",
        awaits: {
          result: "wave",
          values: { remaining: { type: "int", min: 0, max: { var: "hp" } } },
          effects: [
            { op: "set_param", var: "hp", param: "remaining" },
            { op: "increment", var: "waves", by: 1 },
          ],
          goto: "camp",
        },
        choices: [
          { id: "wait", labelKey: "choice.wait", goto: "arena" },
          { id: "flee", labelKey: "choice.flee", goto: "camp" },
        ],
      },
      camp: { id: "camp", kind: "choice", textKey: "t", choices: [{ id: "go", labelKey: "choice.go", goto: "end" }] },
      end: { id: "end", kind: "ending", textKey: "t", endingId: "done" },
    },
  };
}

const strings = new Map<LocKey, string>([
  ["t", "An arena."],
  ["d", "Waves."],
  ["title", "Arena"],
  ["stat.hp", "Health"],
  ["choice.wait", "Wait"],
  ["choice.flee", "Flee"],
  ["choice.go", "Go"],
]);

const campaignOf = (c: StoryGraphCampaign): Campaign => ({ id: "arena", kindId: "story-graph", version: "1", titleKey: "title", content: c });

function registryOf(c: StoryGraphCampaign = content()): ContentRegistry {
  return {
    campaigns: new Map([["arena", campaignOf(c)]]),
    strings,
    provenance: new Map([["arena", { strings, attachments: [] }]]),
  };
}

const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
const ids = () => ({ newGameId: () => "fixed-game-id", newSeed: () => "fixed-seed" });

function engineOf(c: StoryGraphCampaign = content(), k: KindRegistry = kinds): Engine {
  return createEngine({ kinds: k, registry: registryOf(c), ids: ids() });
}

function started(engine: Engine = engineOf()): GameState {
  const created = engine.createGame({ campaignId: "arena", seed: "s184" });
  if (!created.ok || !created.value) throw new Error(`expected a game — ${JSON.stringify(created.errors)}`);
  return created.value;
}

function act(engine: Engine, state: GameState, actionId: string): GameState {
  const result = engine.submitAction(state, actionId);
  if (!result.ok || !result.value) throw new Error(`expected ${actionId} — ${JSON.stringify(result.errors)}`);
  return result.value;
}

const kindStateOf = (state: GameState): StoryGraphKindState => state.kindState as StoryGraphKindState;
const report = (overrides?: Partial<ResultReport>): ResultReport => ({ resultId: "wave", ticket: 1, values: { remaining: 4 }, ...overrides });

describe("S184.3/S184.9 — a ticket counts every transition onto an awaiting node", () => {
  it("a start node that awaits issues ticket 1 before any action, and pendingResult names it", () => {
    const engine = engineOf();
    const state = started(engine);
    expect(kindStateOf(state).ticket).toBe(1);
    expect(engine.pendingResult(state)).toEqual({
      resultId: "wave",
      ticket: 1,
      values: { remaining: { type: "int", min: 0, max: 10 } },
    });
  });

  it("a start node that awaits nothing leaves the ticket at 0, absent from state", () => {
    const plain = content();
    plain.startNodeId = "camp";
    plain.nodes["camp"] = { id: "camp", kind: "choice", textKey: "t", choices: [{ id: "go", labelKey: "choice.go", goto: "end" }] };
    const arena = plain.nodes["arena"]!;
    if (arena.kind !== "choice") throw new Error("fixture");
    delete arena.awaits;
    delete plain.nodes["arena"];
    const engine = engineOf(plain);
    const state = started(engine);
    expect("ticket" in kindStateOf(state)).toBe(false);
    expect(engine.pendingResult(state)).toBeNull();
  });

  it("a choice leading from the node back to itself issues a fresh ticket", () => {
    const engine = engineOf();
    const looped = act(engine, started(engine), "wait");
    expect(kindStateOf(looped).ticket).toBe(2);
    expect(engine.pendingResult(looped)?.ticket).toBe(2);
  });

  it("the node's player choices stay offered while it waits, and the view names the awaited result only", () => {
    const engine = engineOf();
    const state = started(engine);
    expect(engine.availableActions(state).map((a) => a.id)).toEqual(["wait", "flee"]);
    const view = engine.view(state, "player").kindView as StoryGraphView;
    expect(view.awaitedResult).toBe("wave");
    expect(JSON.stringify(view)).not.toMatch(/ticket|remaining/);
  });

  it("a bound read from a variable moves with it", () => {
    const engine = engineOf();
    const state = started(engine);
    const hurt = { ...state, kindState: { ...kindStateOf(state), variables: { ...kindStateOf(state).variables, hp: 6 } } };
    expect(engine.pendingResult(hurt)?.values).toEqual({ remaining: { type: "int", min: 0, max: 6 } });
  });
});

describe("S184.4 — an accepted report", () => {
  it("applies effects, moves to goto, settles, and appends one LoggedResult in formatVersion 3", () => {
    const engine = engineOf();
    const before = started(engine);
    const sent = report();
    const result = engine.reportResult(before, sent);
    expect(result.errors).toEqual([]);
    const after = result.value!;
    expect(kindStateOf(after).currentNodeId).toBe("camp");
    expect(kindStateOf(after).variables).toMatchObject({ hp: 4, waves: 1 });
    expect(after.actionLog).toEqual([{ seq: 0, system: "result", report: { resultId: "wave", ticket: 1, values: { remaining: 4 } } }]);
    expect(after.formatVersion).toBe(3);
    expect(before.formatVersion).toBe(1);
    expect(engine.pendingResult(after)).toBeNull();
    expect(result.changes.map((c) => c.path)).toEqual(["var.hp", "var.waves"]);

    (sent.values as Record<string, unknown>)["remaining"] = 9; // the engine owns what it logs
    expect(after.actionLog[0]).toMatchObject({ report: { values: { remaining: 4 } } });
  });

  it("a game state carrying a result round-trips through serialize and deserialize", () => {
    const engine = engineOf();
    const after = engine.reportResult(started(engine), report()).value!;
    const restored = engine.deserialize(engine.serialize(after));
    expect(restored.errors).toEqual([]);
    expect(engine.serialize(restored.value!)).toBe(engine.serialize(after));
  });

  it("a log without a result serializes byte-identically — formatVersion 1, no ticket field moved", () => {
    const engine = engineOf();
    const state = act(engine, started(engine), "flee");
    expect(state.formatVersion).toBe(1);
    expect(JSON.parse(engine.serialize(state))).not.toHaveProperty("actionLog.0.system");
  });
});

describe("S184.4/S184.7 — each refusal changes nothing and logs nothing", () => {
  const cases: [string, (engine: Engine) => GameState, unknown, string][] = [
    ["a different result id", (e) => started(e), report({ resultId: "duel" }), "no_pending_result"],
    ["a node that awaits nothing", (e) => act(e, started(e), "flee"), report(), "no_pending_result"],
    ["an ended game", (e) => act(e, act(e, started(e), "flee"), "go"), report(), "no_pending_result"],
    ["an earlier ticket", (e) => started(e), report({ ticket: 0 }), "stale_result"],
    ["a later ticket", (e) => started(e), report({ ticket: 2 }), "stale_result"],
    ["a value missing", (e) => started(e), report({ values: {} }), "invalid_result"],
    ["a value undeclared", (e) => started(e), report({ values: { remaining: 4, bonus: 1 } }), "invalid_result"],
    ["a value of the wrong type", (e) => started(e), report({ values: { remaining: "4" } }), "invalid_result"],
    ["a value above its variable bound", (e) => started(e), report({ values: { remaining: 11 } }), "invalid_result"],
    ["a value below its constant bound", (e) => started(e), report({ values: { remaining: -1 } }), "invalid_result"],
    ["a value that is not whole", (e) => started(e), report({ values: { remaining: 1.5 } }), "invalid_result"],
    ["a value that is not finite", (e) => started(e), report({ values: { remaining: Number.NaN } }), "invalid_result"],
    ["a report that is not an object", (e) => started(e), null, "invalid_result"],
    ["a ticket that is not a number", (e) => started(e), { resultId: "wave", ticket: "1", values: { remaining: 4 } }, "invalid_result"],
    ["values that are not an object", (e) => started(e), { resultId: "wave", ticket: 1, values: 4 }, "invalid_result"],
    ["a different id and a stale ticket — the id is checked first", (e) => started(e), report({ resultId: "duel", ticket: 7 }), "no_pending_result"],
    ["a stale ticket and bad values — the ticket is checked second", (e) => started(e), report({ ticket: 7, values: {} }), "stale_result"],
  ];

  for (const [label, at, sent, code] of cases) {
    it(`${code}: ${label}`, () => {
      const engine = engineOf();
      const before = at(engine);
      const bytes = engine.serialize(before);
      const result = engine.reportResult(before, sent as ResultReport);
      expect(result.ok).toBe(false);
      expect(result.errors).toEqual([{ code, messageKey: `core.reason.${code}` }]);
      expect(result.value).toBeUndefined();
      expect(result.changes).toEqual([]);
      expect(engine.serialize(before)).toBe(bytes);
    });
  }

  it("a report for a ticket a player choice has moved on is stale; the fresh ticket is accepted", () => {
    const engine = engineOf();
    const looped = act(engine, started(engine), "wait");
    expect(engine.reportResult(looped, report({ ticket: 1 })).errors[0]?.code).toBe("stale_result");
    expect(engine.reportResult(looped, report({ ticket: 2 })).ok).toBe(true);
  });

  it("S184.9 — the start node's report is accepted at the start, and refused once an action has moved off it", () => {
    const engine = engineOf();
    const start = started(engine);
    expect(engine.reportResult(start, report()).ok).toBe(true);
    const fled = act(engine, start, "flee");
    expect(engine.reportResult(fled, report()).errors[0]?.code).toBe("no_pending_result");
  });

  it("a kind without acceptResult refuses with no_pending_result", () => {
    const bare: Partial<typeof storyGraphKind> = { ...storyGraphKind };
    delete bare.acceptResult;
    delete bare.pendingResult;
    const engine = engineOf(content(), { "story-graph": bare } as unknown as KindRegistry);
    const state = started(engine);
    expect(engine.pendingResult(state)).toBeNull();
    expect(engine.reportResult(state, report()).errors[0]?.code).toBe("no_pending_result");
  });

  it("the three codes are base codes with shipped messages", () => {
    for (const code of ["no_pending_result", "invalid_result", "stale_result"] as const) {
      expect(BASE_REASON_CODES).toContain(code);
      expect(CORE_REASON_MESSAGES.get(`core.reason.${code}`)).toBeTruthy();
    }
  });
});

describe("S184.5 — no client path reaches a report", () => {
  it("the result id submitted as an action is refused as an action the scene does not offer", () => {
    const engine = engineOf();
    const state = started(engine);
    expect(engine.submitAction(state, "wave").errors[0]?.code).toBe("unknown_action");
    expect(engine.submitAction(state, "wave", { remaining: 4 }).errors[0]?.code).toBe("unexpected_params");
  });

  /** Every `SessionStore` member, which the compiler keeps complete and exact. */
  const SESSION_STORE_MEMBERS: Record<keyof SessionStore, true> = {
    listCampaigns: true,
    getScene: true,
    getView: true,
    getStrings: true,
    listSaves: true,
    previewAction: true,
    createSession: true,
    resumeSession: true,
    submitAction: true,
    saveGame: true,
    loadGame: true,
    deleteSave: true,
    deleteSession: true,
    branchSession: true,
  };

  it("SessionStore carries neither result member", () => {
    expect(Object.keys(SESSION_STORE_MEMBERS)).not.toContain("reportResult");
    expect(Object.keys(SESSION_STORE_MEMBERS)).not.toContain("pendingResult");
  });

  it("driving every SessionStore member at a waiting session never calls acceptResult", async () => {
    let accepts = 0;
    const counted = {
      ...storyGraphKind,
      acceptResult: (...args: Parameters<NonNullable<typeof storyGraphKind.acceptResult>>) => {
        accepts += 1;
        return storyGraphKind.acceptResult!(...args);
      },
    };
    const registry = registryOf();
    const store: SessionStore = createSessionLayer({
      engine: createEngine({ kinds: { "story-graph": counted } as unknown as KindRegistry, registry, ids: createCountingIds() }),
      registry,
    });

    const driven = new Set<keyof SessionStore>();
    const drive = async <K extends keyof SessionStore>(member: K, call: () => Promise<unknown>) => {
      driven.add(member);
      await call().catch(() => undefined);
    };
    const { sessionId } = await store.createSession({ campaignId: "arena", profileId: "p1" });
    driven.add("createSession");
    await drive("listCampaigns", () => store.listCampaigns("p1"));
    await drive("getScene", () => store.getScene(sessionId));
    await drive("getView", () => store.getView(sessionId));
    await drive("getStrings", () => store.getStrings(sessionId));
    await drive("previewAction", () => store.previewAction(sessionId, "wave", { remaining: 4 }));
    await drive("submitAction", () => store.submitAction(sessionId, "wave", { remaining: 4 }));
    await drive("resumeSession", () => store.resumeSession(sessionId));
    const save = await store.saveGame(sessionId);
    driven.add("saveGame");
    let savedAt = "";
    await drive("listSaves", async () => {
      savedAt = (await store.listSaves("p1")).find((s) => s.saveId === save.saveId)!.savedAt;
    });
    await drive("loadGame", () => store.loadGame(save.saveId));
    await drive("branchSession", () => store.branchSession(sessionId, 0));
    await drive("deleteSave", () => store.deleteSave("p1", save.saveId, savedAt));
    await drive("deleteSession", () => store.deleteSession(sessionId, "p1"));

    expect([...driven].sort()).toEqual(Object.keys(SESSION_STORE_MEMBERS).sort());
    expect(accepts).toBe(0);
  });
});

describe("S184.6/S184.7 — the host input through the session layer, and replay", () => {
  function layer() {
    const registry = registryOf();
    const engine = createEngine({ kinds, registry, ids: createCountingIds() });
    return { engine, registry, store: createSessionLayer({ engine, registry }) };
  }

  it("a resumed session accepts the report it was waiting on", async () => {
    const { store } = layer();
    const { sessionId } = await store.createSession({ campaignId: "arena" });
    await store.resumeSession(sessionId);
    const pending = await store.pendingResult(sessionId);
    expect(pending).toEqual({ resultId: "wave", ticket: 1, values: { remaining: { type: "int", min: 0, max: 10 } } });

    const accepted = await store.reportResult(sessionId, { resultId: "wave", ticket: pending!.ticket, values: { remaining: 7 } });
    expect(accepted.errors).toEqual([]);
    expect(await store.pendingResult(sessionId)).toBeNull();
    expect((await store.getView(sessionId)).kindView).toMatchObject({ stats: [{ value: 7 }] });
  });

  it("a refused report writes nothing", async () => {
    const { store } = layer();
    const { sessionId } = await store.createSession({ campaignId: "arena" });
    const before = JSON.stringify(await store.getView(sessionId));
    const refused = await store.reportResult(sessionId, { resultId: "wave", ticket: 9, values: { remaining: 7 } });
    expect(refused.errors.map((e) => e.code)).toEqual(["stale_result"]);
    expect(JSON.stringify(await store.getView(sessionId))).toBe(before);
    expect(await store.pendingResult(sessionId)).toMatchObject({ ticket: 1 });
  });

  it("a captured session with results replays to the same outcome and the same checkpoint digests", async () => {
    const { engine, registry, store } = layer();
    const { sessionId } = await store.createSession({ campaignId: "arena" });
    await store.submitAction(sessionId, "wait");
    await store.reportResult(sessionId, { resultId: "wave", ticket: 1, values: { remaining: 1 } }); // stale: not logged
    await store.reportResult(sessionId, { resultId: "wave", ticket: 2, values: { remaining: 3 } });
    await store.submitAction(sessionId, "go");

    const fixture = await store.captureSession(sessionId, "arena-results");
    expect(fixture.submissions).toEqual([
      { actionId: "wait" },
      { result: { resultId: "wave", ticket: 2, values: { remaining: 3 } } },
      { actionId: "go" },
    ]);
    expect(fixture.checkpoints).toHaveLength(3);

    const ctx = createReplayContext(engine, registry);
    expect(await compareCheckpoints(ctx, fixture)).toEqual({ kind: "equal", compared: 3, skipped: 0 });
    const replayed = await buildReplayOutcome(createReplayContext(engine, registry), fixture);
    if (replayed.kind !== "outcome") throw new Error("expected an outcome");
    expect(replayed.outcome.decisions[1]).toMatchObject({ index: 1, seq: 1, resultId: "wave", accepted: true });
    expect(replayed.outcome.finalStatus).toBe("ended");
  });

  it("the determinism harness replays a log with results from its seed to the same bytes", () => {
    const engine = engineOf();
    const waited = act(engine, started(engine), "wait");
    const reported = engine.reportResult(waited, report({ ticket: 2, values: { remaining: 2 } })).value!;
    const ended = act(engine, reported, "go");
    expect(ended.status).toBe("ended");
    expect(ended.actionLog.map((e) => ("system" in e ? e.system : "actionId" in e ? e.actionId : "?"))).toEqual(["wait", "result", "go"]);

    const replayed = runFixture(engineOf(), {
      name: "s184",
      config: { campaignId: "arena", seed: "s184" },
      actionLog: ended.actionLog,
    });
    expect(replayed).toBe(engine.serialize(ended));
  });
});

describe("S184.2 — campaign validation", () => {
  const codes = (c: StoryGraphCampaign): string[] => validateCampaign(campaignOf(c), strings).errors.map((e) => e.code);
  const awaitsOf = (c: StoryGraphCampaign) => {
    const arena = c.nodes["arena"]!;
    if (arena.kind !== "choice" || arena.awaits === undefined) throw new Error("fixture");
    return arena.awaits;
  };

  it("accepts the fixture, and reaches camp through the result alone", () => {
    expect(codes(content())).toEqual([]);
    const c = content();
    const arena = c.nodes["arena"]!;
    if (arena.kind !== "choice") throw new Error("fixture");
    arena.choices = arena.choices.filter((x) => x.id !== "flee");
    expect(validateCampaign(campaignOf(c), strings).warnings.map((w) => w.code)).not.toContain("unreachable_node");
  });

  const rejections: [string, (c: StoryGraphCampaign) => void, string][] = [
    ["an awaits with no values", (c) => { awaitsOf(c).values = {}; awaitsOf(c).effects = []; }, "empty_result_values"],
    ["an awaits whose goto names an unknown node", (c) => { awaitsOf(c).goto = "nowhere"; }, "dangling_reference"],
    ["a set_param naming a value it does not declare", (c) => {
      awaitsOf(c).effects!.push({ op: "set_param", var: "waves", param: "kills" });
    }, "undeclared_param"],
    ["a value declared incorrectly", (c) => { awaitsOf(c).values = { remaining: { type: "float" } as never }; awaitsOf(c).effects = []; }, "invalid_param_declaration"],
  ];

  for (const [label, mutate, code] of rejections) {
    it(`${code}: ${label}`, () => {
      const c = content();
      mutate(c);
      expect(codes(c)).toEqual([code]);
    });
  }
});

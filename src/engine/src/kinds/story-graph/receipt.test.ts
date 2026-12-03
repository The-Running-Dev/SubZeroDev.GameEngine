/**
 * S185 — a host result is accepted once, even when the host retries (03 §8.1, §8.2, §8.3;
 * 20-contract §4).
 *
 * The fixture is S184's arena: the start node `arena` awaits `wave`, whose one value
 * `remaining` is written into `hp`; every accepted report also adds one to `waves`, the
 * reward that must land exactly once. `wait` loops back onto the node for a fresh ticket.
 * The result's `goto` is `camp`; a variant sends it straight to the ending instead.
 */

import { describe, it, expect } from "vitest";
import { storyGraphKind } from "./kind.js";
import { adoptContent } from "./adopt.js";
import { validateStoryGraphState } from "./validateState.js";
import { STORY_GRAPH_REASON_CODES, STORY_GRAPH_REASON_MESSAGES } from "./reasons.js";
import type { StoryGraphCampaign } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";
import type { Engine, GameState, KindRegistry, ResultReport } from "../../core/kernel/types.js";
import type { Campaign, ContentRegistry } from "../../core/registry/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { createEngine } from "../../core/kernel/engine.js";
import { BASE_REASON_CODES } from "../../core/kernel/reasons.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { ReplayFixture } from "../../core/replay/types.js";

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

/** The same arena, but the result ends the game. */
function endingContent(): StoryGraphCampaign {
  const c = content();
  const arena = c.nodes["arena"]!;
  if (arena.kind !== "choice" || !arena.awaits) throw new Error("fixture");
  arena.awaits.goto = "end";
  return c;
}

/** The same arena, but the result's goto re-enters it, issuing the next ticket. */
function loopingContent(): StoryGraphCampaign {
  const c = content();
  const arena = c.nodes["arena"]!;
  if (arena.kind !== "choice" || !arena.awaits) throw new Error("fixture");
  arena.awaits.goto = "arena";
  return c;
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

function engineOf(c: StoryGraphCampaign = content()): Engine {
  return createEngine({ kinds, registry: registryOf(c), ids: { newGameId: () => "fixed-game-id", newSeed: () => "fixed-seed" } });
}

function started(engine: Engine): GameState {
  const created = engine.createGame({ campaignId: "arena", seed: "s185" });
  if (!created.ok || !created.value) throw new Error(`expected a game — ${JSON.stringify(created.errors)}`);
  return created.value;
}

function act(engine: Engine, state: GameState, actionId: string): GameState {
  const result = engine.submitAction(state, actionId);
  if (!result.ok || !result.value) throw new Error(`expected ${actionId} — ${JSON.stringify(result.errors)}`);
  return result.value;
}

function accept(engine: Engine, state: GameState, report: ResultReport): GameState {
  const result = engine.reportResult(state, report);
  if (!result.ok || !result.value) throw new Error(`expected the report accepted — ${JSON.stringify(result.errors)}`);
  return result.value;
}

const kindStateOf = (state: GameState): StoryGraphKindState => state.kindState as StoryGraphKindState;
const report = (overrides?: Partial<ResultReport>): ResultReport => ({ resultId: "wave", ticket: 1, values: { remaining: 4 }, ...overrides });

/** Reports `again` against `state` and asserts it was refused with `code` and changed nothing. */
function expectRefused(engine: Engine, state: GameState, again: ResultReport, code: string): void {
  const before = engine.serialize(state);
  const result = engine.reportResult(state, again);
  expect(result.ok).toBe(false);
  expect(result.value).toBeUndefined();
  expect(result.errors.map((e) => e.code)).toEqual([code]);
  expect(engine.serialize(state)).toBe(before);
}

describe("S185.1 — the state remembers the last accepted result", () => {
  it("is absent until the first report, so a game that never reports serializes as before", () => {
    const engine = engineOf();
    const state = act(engine, started(engine), "wait");
    expect("lastResult" in kindStateOf(state)).toBe(false);
    expect(engine.serialize(state)).not.toContain("lastResult");
  });

  it("is written by the commit that accepts a report, with that report's ticket and values", () => {
    const engine = engineOf();
    const waited = act(engine, started(engine), "wait");
    const accepted = accept(engine, waited, report({ ticket: 2, values: { remaining: 6 } }));
    expect(kindStateOf(accepted).lastResult).toEqual({ ticket: 2, values: { remaining: 6 } });
  });

  it("is the engine's own copy: mutating the report afterwards changes nothing", () => {
    const engine = engineOf();
    const sent = report();
    const accepted = accept(engine, started(engine), sent);
    (sent.values as Record<string, unknown>)["remaining"] = 9;
    expect(kindStateOf(accepted).lastResult).toEqual({ ticket: 1, values: { remaining: 4 } });
  });

  it("survives serialize and deserialize", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    const restored = engine.deserialize(engine.serialize(accepted));
    if (!restored.ok || !restored.value) throw new Error(`expected a state — ${JSON.stringify(restored.errors)}`);
    expect(kindStateOf(restored.value).lastResult).toEqual({ ticket: 1, values: { remaining: 4 } });
  });

  it("content adoption carries it unchanged", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    const grown = content();
    grown.variables["morale"] = { type: "int", initial: 3 };
    const decision = adoptContent(kindStateOf(accepted), campaignOf(content()), campaignOf(grown));
    if (!decision.adopt) throw new Error("expected the additive change adopted");
    expect(decision.state.lastResult).toEqual(kindStateOf(accepted).lastResult);
  });

  describe("validateState checks its shape and that its ticket is not ahead of the current one", () => {
    const campaign = campaignOf(content());
    const base = (): Record<string, unknown> => {
      const engine = engineOf();
      return JSON.parse(JSON.stringify(accept(engine, act(engine, started(engine), "wait"), report({ ticket: 2 })).kindState)) as Record<string, unknown>;
    };

    it("accepts the state an accepted report leaves, and a lastResult behind the current ticket", () => {
      expect(validateStoryGraphState(base(), campaign)).toBe(true);
      expect(validateStoryGraphState({ ...base(), ticket: 5, lastResult: { ticket: 3, values: { remaining: 1 } } }, campaign)).toBe(true);
    });

    const rejected: [string, (state: Record<string, unknown>) => unknown][] = [
      ["not an object", () => "yes"],
      ["an array", () => [2]],
      ["a negative ticket", () => ({ ticket: -1, values: {} })],
      ["a fractional ticket", () => ({ ticket: 1.5, values: {} })],
      ["a missing ticket", () => ({ values: {} })],
      ["a ticket ahead of the current one", (state) => ({ ticket: (state["ticket"] as number) + 1, values: {} })],
      ["values that are not an object", () => ({ ticket: 1, values: [4] })],
      ["a value that is not a primitive", () => ({ ticket: 1, values: { remaining: { n: 4 } } })],
    ];
    it.each(rejected)("rejects %s", (_label, make) => {
      const state = base();
      expect(validateStoryGraphState({ ...state, lastResult: make(state) }, campaign)).toBe(false);
    });

    it("rejects a lastResult in a state that has never issued a ticket", () => {
      const engine = engineOf();
      const plain = JSON.parse(JSON.stringify(act(engine, started(engine), "flee").kindState)) as Record<string, unknown>;
      delete plain["ticket"];
      expect(validateStoryGraphState({ ...plain, lastResult: { ticket: 1, values: {} } }, campaign)).toBe(false);
    });
  });
});

describe("S185.2 — a report for the accepted ticket is refused before any other check", () => {
  it("the same values again are already_accepted, changing and logging nothing", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expectRefused(engine, accepted, report(), "already_accepted");
  });

  it("different values for the same ticket are conflicting_result, changing and logging nothing", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expectRefused(engine, accepted, report({ values: { remaining: 5 } }), "conflicting_result");
  });

  it("an extra or missing value is a different result, not a malformed one", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expectRefused(engine, accepted, report({ values: { remaining: 4, bonus: 1 } }), "conflicting_result");
    expectRefused(engine, accepted, report({ values: {} }), "conflicting_result");
  });

  it("precedes no_pending_result: the node the result led to awaits nothing", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expect(engine.pendingResult(accepted)).toBeNull();
    expectRefused(engine, accepted, report(), "already_accepted");
    expectRefused(engine, accepted, report({ resultId: "other" }), "already_accepted");
  });

  it("precedes no_pending_result when the result ended the game", () => {
    const engine = engineOf(endingContent());
    const ended = accept(engine, started(engine), report());
    expect(ended.status).toBe("ended");
    expectRefused(engine, ended, report(), "already_accepted");
    expectRefused(engine, ended, report({ values: { remaining: 0 } }), "conflicting_result");
    expectRefused(engine, ended, report({ ticket: 2 }), "no_pending_result");
  });

  it("precedes stale_result once a later wait has issued a newer ticket", () => {
    // A result whose goto re-enters an awaiting node leaves the accepted ticket behind the new one.
    const loopEngine = engineOf(loopingContent());
    const reentered = accept(loopEngine, started(loopEngine), report());
    expect(kindStateOf(reentered).ticket).toBe(2);
    expectRefused(loopEngine, reentered, report(), "already_accepted");
    expectRefused(loopEngine, reentered, report({ values: { remaining: 1 } }), "conflicting_result");
  });

  it("a malformed report is still invalid_result: the engine cannot compare what it cannot read", () => {
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expectRefused(engine, accepted, { resultId: "wave", ticket: 1, values: { remaining: [4] } } as unknown as ResultReport, "invalid_result");
  });

  it("both codes are story-graph's own, with shipped messages, and neither is a base code", () => {
    for (const code of ["already_accepted", "conflicting_result"] as const) {
      expect(STORY_GRAPH_REASON_CODES).toContain(code);
      expect((BASE_REASON_CODES as readonly string[]).includes(code)).toBe(false);
      expect(STORY_GRAPH_REASON_MESSAGES.get(`story-graph.reason.${code}`)).toBeTruthy();
    }
    const engine = engineOf();
    const accepted = accept(engine, started(engine), report());
    expect(engine.reportResult(accepted, report()).errors).toEqual([
      { code: "already_accepted", messageKey: "story-graph.reason.already_accepted" },
    ]);
  });
});

describe("S185.3 — the reward lands once, across a save and reload, and replay ignores the retry", () => {
  function layer(c: StoryGraphCampaign = content()) {
    const registry = registryOf(c);
    const engine = createEngine({ kinds, registry, ids: createCountingIds() });
    return { engine, registry, store: createSessionLayer({ engine, registry }) };
  }

  /** The captured session's submissions, replayed from its seed: the state its log rebuilds. */
  function replayed(engine: Engine, fixture: ReplayFixture): GameState {
    let state = started({ ...engine, createGame: (config) => engine.createGame({ ...config, ...fixture.config }) });
    for (const submission of fixture.submissions) {
      if ("result" in submission) state = accept(engine, state, submission.result);
      else if ("actionId" in submission) state = act(engine, state, submission.actionId);
      else throw new Error("fixture: no adoption expected");
    }
    return state;
  }

  it("a retry after a save and reload is already_accepted, and the reward is applied once", async () => {
    const { engine, store } = layer();
    const { sessionId } = await store.createSession({ campaignId: "arena" });
    expect((await store.reportResult(sessionId, report())).errors).toEqual([]);
    const { saveId } = await store.saveGame(sessionId);
    const { sessionId: reloaded } = await store.loadGame(saveId);

    const retried = await store.reportResult(reloaded, report());
    expect(retried.errors.map((e) => e.code)).toEqual(["already_accepted"]);
    const fixture = await store.captureSession(reloaded, "retried");
    expect(fixture.submissions.filter((s) => "result" in s)).toHaveLength(1);
    expect(kindStateOf(replayed(engine, fixture)).variables).toMatchObject({ hp: 4, waves: 1 });
  });

  it("a different result for the accepted ticket after a reload is conflicting_result, and the reward is applied once", async () => {
    const { engine, store } = layer();
    const { sessionId } = await store.createSession({ campaignId: "arena" });
    await store.reportResult(sessionId, report());
    const { saveId } = await store.saveGame(sessionId);
    const { sessionId: reloaded } = await store.loadGame(saveId);

    const conflicting = await store.reportResult(reloaded, report({ values: { remaining: 9 } }));
    expect(conflicting.errors.map((e) => e.code)).toEqual(["conflicting_result"]);
    const fixture = await store.captureSession(reloaded, "conflicted");
    expect(fixture.submissions.filter((s) => "result" in s)).toHaveLength(1);
    expect(kindStateOf(replayed(engine, fixture)).variables).toMatchObject({ hp: 4, waves: 1 });
  });

  it("a report for a ticket abandoned without a result stays stale_result, before and after a later acceptance", () => {
    const engine = engineOf(loopingContent());
    const waited = act(engine, started(engine), "wait"); // ticket 1 abandoned, ticket 2 issued
    expectRefused(engine, waited, report({ ticket: 1 }), "stale_result");
    const accepted = accept(engine, waited, report({ ticket: 2 })); // re-enters: ticket 3
    expect(kindStateOf(accepted).ticket).toBe(3);
    expectRefused(engine, accepted, report({ ticket: 1 }), "stale_result");
    expectRefused(engine, accepted, report({ ticket: 2 }), "already_accepted");
    expect(kindStateOf(accepted).variables["waves"]).toBe(1);
  });

  it("a session whose host retried replays to the same state as one that did not", async () => {
    const run = async (retry: boolean) => {
      const { engine, store } = layer();
      const { sessionId } = await store.createSession({ campaignId: "arena" });
      await store.submitAction(sessionId, "wait");
      await store.reportResult(sessionId, report({ ticket: 2, values: { remaining: 3 } }));
      if (retry) {
        await store.reportResult(sessionId, report({ ticket: 2, values: { remaining: 3 } }));
        await store.reportResult(sessionId, report({ ticket: 2, values: { remaining: 1 } }));
      }
      await store.submitAction(sessionId, "go");
      const fixture = await store.captureSession(sessionId, "arena-retry");
      return { fixture, final: engine.serialize(replayed(engine, fixture)) };
    };
    const quiet = await run(false);
    const retried = await run(true);
    expect(retried.fixture.submissions).toEqual(quiet.fixture.submissions);
    expect(retried.fixture.checkpoints).toEqual(quiet.fixture.checkpoints);
    expect(retried.final).toBe(quiet.final);
    expect(kindStateOf(engineOf().deserialize(retried.final).value!).variables).toMatchObject({ hp: 3, waves: 1 });
  });
});

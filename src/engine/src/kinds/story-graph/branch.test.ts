/**
 * S179 — a story-graph node can branch on state without a player choice (03 §3, §8.2, §11).
 *
 * A `branch` node takes its first arm whose `when` holds, or `otherwise`, applies that arm's
 * consequences and moves on inside the same settle that follows `auto` nodes. Each branch
 * counts against `SETTLE_STEPS`. Validation names an armless branch and every dangling arm,
 * and reachability follows every arm.
 */

import { describe, it, expect } from "vitest";
import { SETTLE_STEPS, settle } from "./settle.js";
import { validateCampaign } from "./validate.js";
import { buildStoryGraphCampaign, type StoryGraphCampaignSource } from "./source.js";
import { storyGraphKind } from "./kind.js";
import { STORY_GRAPH_REASON_MESSAGES } from "./reasons.js";
import type { StoryGraphKindState } from "./state.js";
import type { Node } from "./nodes.js";
import type { StoryGraphCampaign } from "./campaign.js";
import type { VariableSchema } from "./variables.js";
import type { RngHandle } from "../../core/determinism/types.js";
import type { ResolutionEmitter, Severity, EventName, EventData } from "../../core/observability/types.js";
import type { ReasonCode } from "../../core/kernel/reasons.js";
import type { KindRegistry } from "../../core/kernel/types.js";
import type { LocKey } from "../../core/localization/types.js";
import type { BuiltCampaign } from "../../core/registry/types.js";
import { createEngine } from "../../core/kernel/engine.js";
import { createCountingIds } from "../../core/determinism/counting-ids.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { checkCampaignReachability } from "../../authoring/reachability.js";

interface RecordedEvent {
  name: EventName;
  severity: Severity;
  reason?: ReasonCode;
  data?: EventData;
}

function recordingEmitter(): { emitter: ResolutionEmitter; events: RecordedEvent[] } {
  const events: RecordedEvent[] = [];
  return {
    emitter: {
      emit(name, severity, detail) {
        events.push({ name, severity, ...(detail?.reason !== undefined ? { reason: detail.reason } : {}), ...(detail?.data !== undefined ? { data: detail.data } : {}) });
      },
    },
    events,
  };
}

/** A branch node never rolls; any roll is a defect this handle makes loud. */
function noRng(): RngHandle {
  const fail = (): never => {
    throw new Error("a branch node must not draw from the rng");
  };
  return { nextInt: fail, nextPercent: fail, pick: fail, weightedPick: fail };
}

const schema: VariableSchema = {
  hp: { type: "int", initial: 5, min: 0, max: 10 },
  wave: { type: "int", initial: 0, min: 0, max: 9 },
  last: { type: "bool", initial: false },
};

function baseState(overrides?: Partial<StoryGraphKindState>): StoryGraphKindState {
  return {
    currentNodeId: "b",
    variables: { hp: 5, wave: 0, last: false },
    turn: 0,
    visitedCounts: { b: 1 },
    unlockedAchievements: [],
    ...overrides,
  };
}

const stop = (id: string): Node => ({ id, kind: "choice", textKey: "t", choices: [] });

describe("S179.2/S179.4 — settle resolves a branch node", () => {
  /** `hp >= 3` → high; `hp >= 1` → low; otherwise → dead. Both arms hold at hp 5. */
  function threeWay(): Record<string, Node> {
    return {
      b: {
        id: "b",
        kind: "branch",
        textKey: "t",
        branches: [
          { when: { field: "var.hp", operator: "greater_or_equal", value: 3 }, effects: [{ op: "set", var: "wave", value: 1 }], goto: "high" },
          { when: { field: "var.hp", operator: "greater_or_equal", value: 1 }, effects: [{ op: "set", var: "wave", value: 2 }], goto: "low" },
        ],
        otherwise: { effects: [{ op: "set", var: "wave", value: 3 }], goto: "dead" },
      },
      high: stop("high"),
      low: stop("low"),
      dead: stop("dead"),
    };
  }

  it("takes the first arm whose condition holds, even when a later one holds too", () => {
    const { emitter } = recordingEmitter();
    const result = settle(threeWay(), schema, baseState(), noRng(), emitter);
    expect(result.status).toBe("active");
    expect(result.state.currentNodeId).toBe("high");
    expect(result.state.variables["wave"]).toBe(1);
  });

  it("falls through to a later arm when an earlier one does not hold", () => {
    const { emitter } = recordingEmitter();
    const result = settle(threeWay(), schema, baseState({ variables: { hp: 2, wave: 0, last: false } }), noRng(), emitter);
    expect(result.state.currentNodeId).toBe("low");
    expect(result.state.variables["wave"]).toBe(2);
  });

  it("takes otherwise, with its consequences, when no arm holds", () => {
    const { emitter } = recordingEmitter();
    const result = settle(threeWay(), schema, baseState({ variables: { hp: 0, wave: 0, last: false } }), noRng(), emitter);
    expect(result.state.currentNodeId).toBe("dead");
    expect(result.state.variables["wave"]).toBe(3);
  });

  it("takes otherwise when the node has no arms at all (runtime never relies on validation for this)", () => {
    const nodes: Record<string, Node> = {
      b: { id: "b", kind: "branch", textKey: "t", branches: [], otherwise: { goto: "end" } },
      end: { id: "end", kind: "ending", textKey: "t", endingId: "fin" },
    };
    const { emitter } = recordingEmitter();
    const result = settle(nodes, schema, baseState(), noRng(), emitter);
    expect(result.status).toBe("ended");
    expect(result.state.endingId).toBe("fin");
  });

  it("applies an arm's consequences before the next node settles, so a following branch reads them", () => {
    // b raises wave to 9 and enters c; c's first arm holds only if wave is already 9.
    const nodes: Record<string, Node> = {
      b: {
        id: "b",
        kind: "branch",
        textKey: "t",
        branches: [{ when: { field: "var.wave", operator: "equals", value: 0 }, effects: [{ op: "increment", var: "wave", by: 9 }], goto: "c" }],
        otherwise: { goto: "wrong" },
      },
      c: {
        id: "c",
        kind: "branch",
        textKey: "t",
        branches: [{ when: { field: "var.wave", operator: "equals", value: 9 }, effects: [{ op: "set", var: "last", value: true }], goto: "right" }],
        otherwise: { goto: "wrong" },
      },
      right: stop("right"),
      wrong: stop("wrong"),
    };
    const { emitter, events } = recordingEmitter();
    const result = settle(nodes, schema, baseState(), noRng(), emitter);
    expect(result.state.currentNodeId).toBe("right");
    expect(result.state.variables).toEqual({ hp: 5, wave: 9, last: true });
    expect(result.changes.map((c) => c.path)).toEqual(["var.wave", "var.last"]);
    expect(result.state.turn).toBe(2);
    expect(result.state.visitedCounts).toEqual({ b: 1, c: 1, right: 1 });
    expect(events.filter((e) => e.name === "kind.story-graph.node.entered").map((e) => e.data?.["nodeId"])).toEqual(["c", "right"]);
    expect(events.filter((e) => e.name === "kind.story-graph.settle.step").map((e) => e.data?.["nodeKind"])).toEqual(["branch", "branch", "choice"]);
  });

  it("reads every condition field a choice can: turn and visit counts as well as variables", () => {
    const nodes: Record<string, Node> = {
      b: {
        id: "b",
        kind: "branch",
        textKey: "t",
        branches: [
          { when: { field: "visited.b", operator: "greater_or_equal", value: 2 }, goto: "again" },
          { when: { field: "turn", operator: "greater_or_equal", value: 4 }, goto: "late" },
        ],
        otherwise: { goto: "first" },
      },
      again: stop("again"),
      late: stop("late"),
      first: stop("first"),
    };
    const run = (s: StoryGraphKindState) => settle(nodes, schema, s, noRng(), recordingEmitter().emitter).state.currentNodeId;
    expect(run(baseState())).toBe("first");
    expect(run(baseState({ turn: 4 }))).toBe("late");
    expect(run(baseState({ turn: 4, visitedCounts: { b: 2 } }))).toBe("again");
  });

  it("counts each branch node against SETTLE_STEPS: a chain that fits settles, one more trips", () => {
    const chain = (length: number): Record<string, Node> => {
      const nodes: Record<string, Node> = { stop: stop("stop") };
      for (let i = 0; i < length; i++) {
        nodes[`b${i}`] = { id: `b${i}`, kind: "branch", textKey: "t", branches: [], otherwise: { goto: i + 1 < length ? `b${i + 1}` : "stop" } };
      }
      return nodes;
    };
    const fits = settle(chain(SETTLE_STEPS - 1), schema, baseState({ currentNodeId: "b0" }), noRng(), recordingEmitter().emitter);
    expect(fits.state.currentNodeId).toBe("stop");
    expect(() => settle(chain(SETTLE_STEPS), schema, baseState({ currentNodeId: "b0" }), noRng(), recordingEmitter().emitter)).toThrow(/SETTLE_STEPS/);
  });

  it("a cycle of branch nodes trips settle_guard_tripped as a cycle of auto nodes does", () => {
    const nodes: Record<string, Node> = {
      b: { id: "b", kind: "branch", textKey: "t", branches: [{ when: { field: "var.hp", operator: "greater_than", value: 0 }, goto: "c" }], otherwise: { goto: "out" } },
      c: { id: "c", kind: "branch", textKey: "t", branches: [], otherwise: { goto: "b" } },
      out: stop("out"),
    };
    const { emitter, events } = recordingEmitter();
    expect(() => settle(nodes, schema, baseState(), noRng(), emitter)).toThrow(/SETTLE_STEPS/);
    const tripped = events.filter((e) => e.name === "kind.story-graph.settle.guard_tripped");
    expect(tripped).toHaveLength(1);
    expect(tripped[0]!.reason).toBe("settle_guard_tripped");
  });
});

// ---------------------------------------------------------------------------
// S179.3 — validation and reachability
// ---------------------------------------------------------------------------

const strings = new Map<LocKey, string>([
  ["t", "A gate."],
  ["d", "Waves."],
  ["waves.title", "Waves"],
  ["arena.title", "Arena"],
  ["host.title", "Host"],
  ["choice.fight", "Fight"],
  ["choice.rest", "Rest"],
  ["choice.flee", "Flee"],
]);

/**
 * start → fight or rest → check (branch): wave 3 → won; hp 0 → lost; otherwise → start.
 * Fighting costs hp, resting does not, so both arms' endings are reachable.
 */
function content(): StoryGraphCampaign {
  return {
    descriptionKey: "d",
    variables: {
      hp: { type: "int", initial: 2, min: 0, max: 10 },
      wave: { type: "int", initial: 0, min: 0, max: 9 },
    },
    startNodeId: "start",
    achievements: [],
    nodes: {
      start: {
        id: "start",
        kind: "choice",
        textKey: "t",
        choices: [
          { id: "fight", labelKey: "choice.fight", effects: [{ op: "increment", var: "wave", by: 1 }, { op: "decrement", var: "hp", by: 1 }], goto: "check" },
          { id: "rest", labelKey: "choice.rest", effects: [{ op: "increment", var: "wave", by: 1 }], goto: "check" },
          { id: "flee", labelKey: "choice.flee", goto: "fled" },
        ],
      },
      check: {
        id: "check",
        kind: "branch",
        textKey: "t",
        branches: [
          { when: { field: "var.wave", operator: "greater_or_equal", value: 3 }, goto: "won" },
          { when: { field: "var.hp", operator: "equals", value: 0 }, effects: [{ op: "set", var: "wave", value: 0 }], goto: "lost" },
        ],
        otherwise: { goto: "start" },
      },
      won: { id: "won", kind: "ending", textKey: "t", endingId: "won" },
      lost: { id: "lost", kind: "ending", textKey: "t", endingId: "lost" },
      fled: { id: "fled", kind: "ending", textKey: "t", endingId: "fled" },
    },
  };
}

function branchOf(c: StoryGraphCampaign, id = "check") {
  const node = c.nodes[id]!;
  if (node.kind !== "branch") throw new Error("fixture");
  return node;
}

function validated(c: StoryGraphCampaign) {
  return validateCampaign({ id: "waves", kindId: "story-graph", version: "1", titleKey: "waves.title", content: c }, strings);
}

const errorsOf = (c: StoryGraphCampaign): [string, string | undefined][] => validated(c).errors.map((e) => [e.code, e.path]);
const warningsOf = (c: StoryGraphCampaign): [string, string | undefined][] => validated(c).warnings.map((e) => [e.code, e.path]);

describe("S179.3 — validation", () => {
  it("accepts the fixture with no errors and no warnings", () => {
    expect(errorsOf(content())).toEqual([]);
    expect(warningsOf(content())).toEqual([]);
  });

  type Mutate = (c: StoryGraphCampaign) => void;
  const rejections: [string, Mutate, [string, string]][] = [
    ["a branch node with no arms", (c) => { branchOf(c).branches = []; }, ["empty_branch", "check"]],
    ["an arm pointing at an unknown node", (c) => { branchOf(c).branches[1]!.goto = "nowhere"; }, ["dangling_reference", "nowhere"]],
    ["otherwise pointing at an unknown node", (c) => { branchOf(c).otherwise.goto = "elsewhere"; }, ["dangling_reference", "elsewhere"]],
    ["an arm condition naming an undeclared variable", (c) => { branchOf(c).branches[0]!.when = { field: "var.ghost", operator: "equals", value: 1 }; }, ["unknown_condition_field", "var.ghost"]],
    ["an arm consequence writing an undeclared variable", (c) => { branchOf(c).branches[0]!.effects = [{ op: "set", var: "ghost", value: 1 }]; }, ["undeclared_variable", "ghost"]],
    ["otherwise writing a value of the wrong type", (c) => { branchOf(c).otherwise.effects = [{ op: "set", var: "hp", value: true }]; }, ["invalid_consequence_value", "hp"]],
    ["set_param in a branch arm, which has no parameters", (c) => { branchOf(c).branches[0]!.effects = [{ op: "set_param", var: "hp", param: "amount" }]; }, ["undeclared_param", "amount"]],
  ];

  it.each(rejections)("rejects %s with a named code", (_label, mutate, expected) => {
    const c = content();
    mutate(c);
    expect(errorsOf(c)).toContainEqual(expected);
  });

  it("every code it raises is in the story-graph reason table", () => {
    expect(STORY_GRAPH_REASON_MESSAGES.has("story-graph.reason.empty_branch")).toBe(true);
  });

  it("follows every arm and otherwise for reachability: no node behind one is unreachable", () => {
    // `lost` is reached only through the second arm, `start` only back through otherwise.
    expect(warningsOf(content()).filter(([code]) => code === "unreachable_node")).toEqual([]);
    const c = content();
    branchOf(c).branches.splice(1, 1);
    expect(warningsOf(c)).toContainEqual(["unreachable_node", "lost"]);
  });

  it("a cycle of branch nodes that never reaches a choice or ending is an unreachable_cycle", () => {
    const c = content();
    c.nodes["loop"] = { id: "loop", kind: "branch", textKey: "t", branches: [], otherwise: { goto: "loop" } };
    branchOf(c).otherwise.goto = "loop";
    expect(warningsOf(c)).toContainEqual(["unreachable_cycle", "loop"]);
  });
});

describe("S179.3 — the authoring reachability search follows the arm each state takes", () => {
  function built(c: StoryGraphCampaign): BuiltCampaign {
    return { campaign: { id: "waves", kindId: "story-graph", version: "1", titleKey: "waves.title", content: c }, strings };
  }

  it("reaches every ending behind a branch arm, and through otherwise back to the choice", () => {
    const report = checkCampaignReachability(built(content()));
    expect(report.endings.map((e) => [e.endingId, e.status]).sort()).toEqual([
      ["fled", "reachable"],
      ["lost", "reachable"],
      ["won", "reachable"],
    ]);
  });

  it("reports an ending behind an arm no state satisfies as unreachable", () => {
    const c = content();
    branchOf(c).branches[0]!.when = { field: "var.wave", operator: "greater_than", value: 9 };
    // Without the loop back to start the search is finite, so "never" is provable rather
    // than "unknown" (visit counts grow on every lap of a loop, so a looping state space
    // is bounded by the search's caps, not exhausted).
    branchOf(c).otherwise.goto = "fled";
    const report = checkCampaignReachability(built(c));
    expect(report.endings.find((e) => e.endingId === "won")?.status).toBe("unreachable");
  });
});

describe("S179 — a branch node through the authoring builder, composition and an engine", () => {
  it("the source builder lifts a branch node's text and keeps its arms", () => {
    const source: StoryGraphCampaignSource = {
      description: { key: "d", text: "Waves." },
      variables: { hp: { type: "int", initial: 1, min: 0, max: 1 } },
      startNodeId: "check",
      achievements: [],
      nodes: {
        check: {
          kind: "branch",
          text: { key: "t", text: "A gate." },
          branches: [{ when: { field: "var.hp", operator: "equals", value: 0 }, goto: "end" }],
          otherwise: { effects: [{ op: "set", var: "hp", value: 0 }], goto: "end" },
        },
        end: { kind: "ending", text: { key: "e", text: "Fin." }, endingId: "fin" },
      },
    };
    const { content: built } = buildStoryGraphCampaign(source);
    expect(built.nodes["check"]).toEqual({
      id: "check",
      kind: "branch",
      textKey: "t",
      branches: [{ when: { field: "var.hp", operator: "equals", value: 0 }, goto: "end" }],
      otherwise: { effects: [{ op: "set", var: "hp", value: 0 }], goto: "end" },
    });
  });

  function composeArena(module: StoryGraphCampaign) {
    const host: StoryGraphCampaign = {
      descriptionKey: "d",
      variables: { life: { type: "int", initial: 3, min: 0, max: 10 } },
      startNodeId: "gate",
      achievements: [],
      nodes: {
        gate: { id: "gate", kind: "choice", textKey: "t", choices: [{ id: "fight", labelKey: "choice.fight", goto: "arena" }] },
        home: { id: "home", kind: "ending", textKey: "t", endingId: "home" },
      },
    };
    const builtCampaigns: BuiltCampaign[] = [
      { campaign: { id: "arena", kindId: "story-graph", version: "1.0.0", titleKey: "arena.title", content: module }, strings },
      {
        campaign: {
          id: "host",
          kindId: "story-graph",
          version: "1.0.0",
          titleKey: "host.title",
          content: host,
          includes: [{ alias: "arena", ref: { id: "arena", version: "1.0.0" }, binding: { exits: { won: "home", lost: "home", fled: "home" }, inputs: { hp: "life" }, outputs: { hp: "life" } } }],
        },
        strings,
      },
    ];
    return buildValidatedContentRegistry(builtCampaigns, { "story-graph": storyGraphKind } as unknown as KindRegistry);
  }

  function arenaModule(): StoryGraphCampaign {
    const module = content();
    module.module = { inputs: ["hp"], outputs: ["hp"] };
    return module;
  }

  it("composition prefixes an included branch node's conditions, consequences and gotos", () => {
    const result = composeArena(arenaModule());
    if (!result.ok || !result.value) throw new Error(`expected a registry — ${JSON.stringify(result.errors)}`);
    const composed = result.value.campaigns.get("host")!.content as StoryGraphCampaign;
    expect(composed.nodes["arena::check"]).toEqual({
      id: "arena::check",
      kind: "branch",
      textKey: "t",
      branches: [
        { when: { field: "var.arena::wave", operator: "greater_or_equal", value: 3 }, goto: "arena::won" },
        { when: { field: "var.arena::hp", operator: "equals", value: 0 }, effects: [{ op: "set", var: "arena::wave", value: 0 }], goto: "arena::lost" },
      ],
      otherwise: { goto: "arena::start" },
    });
  });

  it("a module whose branch arm reads `ending` is refused as an include, as a choice condition reading it is", () => {
    const module = arenaModule();
    branchOf(module).branches[0]!.when = { field: "ending", operator: "equals", value: "won" };
    const result = composeArena(module);
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => [e.code, e.path])).toContainEqual(["include_not_module", "host.arena"]);
  });

  it("an engine plays through a branch node: the choice's settle runs it and the game ends where its arm leads", () => {
    const builtCampaign: BuiltCampaign = { campaign: { id: "waves", kindId: "story-graph", version: "1.0.0", titleKey: "waves.title", content: content() }, strings };
    const reg = buildValidatedContentRegistry([builtCampaign], { "story-graph": storyGraphKind } as unknown as KindRegistry);
    if (!reg.ok || !reg.value) throw new Error(`expected a registry — ${JSON.stringify(reg.errors)}`);
    const engine = createEngine({ kinds: { "story-graph": storyGraphKind } as unknown as KindRegistry, registry: reg.value, ids: createCountingIds() });
    let state = engine.createGame({ campaignId: "waves", seed: "s179" }).value!;
    const step = (actionId: string) => {
      const result = engine.submitAction(state, actionId);
      if (!result.ok || !result.value) throw new Error(`expected ${actionId} to apply — ${JSON.stringify(result.errors)}`);
      state = result.value;
    };
    step("fight"); // hp 1, wave 1 → otherwise → start
    expect((state.kindState as StoryGraphKindState).currentNodeId).toBe("start");
    step("fight"); // hp 0, wave 2 → second arm → lost, wave reset
    expect(state.status).toBe("ended");
    expect((state.kindState as StoryGraphKindState).endingId).toBe("lost");
    expect((state.kindState as StoryGraphKindState).variables["wave"]).toBe(0);
  });
});

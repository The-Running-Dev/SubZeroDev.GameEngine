/**
 * S178 — a story-graph choice can take declared, bounded parameters (03 §4, §5, §8.2 step 0,
 * §8.3, §9, §11).
 *
 * One fixture drives every layer: `bet` declares an integer bounded above by the visible
 * variable `cap`, a boolean and an enum, and writes each into a variable with `set_param`;
 * `raise` moves `cap`, so a bound read at submission is seen moving with its variable.
 */

import { describe, it, expect } from "vitest";
import { advance } from "./advance.js";
import { project } from "./view.js";
import { validateCampaign } from "./validate.js";
import { applyConsequences } from "./variables.js";
import { storyGraphKind } from "./kind.js";
import { STORY_GRAPH_REASON_MESSAGES } from "./reasons.js";
import type { StoryGraphCampaign } from "./campaign.js";
import type { StoryGraphKindState } from "./state.js";
import type { StoryGraphView } from "./view.js";
import type { ActionParams, KindRegistry, ProjectionContext } from "../../core/kernel/types.js";
import type { ContentRegistry } from "../../core/registry/types.js";
import type { LocKey } from "../../core/localization/types.js";
import { createEngine } from "../../core/kernel/engine.js";
import { runFixture } from "../../core/determinism/harness.js";
import { createRecordingEmitter, makeResolutionEmitters } from "../../core/observability/emitter.js";

function content(): StoryGraphCampaign {
  return {
    descriptionKey: "d",
    variables: {
      cap: { type: "int", initial: 3, visible: true, labelKey: "stat.cap" },
      wager: { type: "int", initial: 0, min: 0, max: 10 },
      bold: { type: "bool", initial: false },
      mood: { type: "enum", values: ["calm", "angry", "sad"], initial: "calm" },
      secret: { type: "int", initial: 4 },
    },
    startNodeId: "start",
    achievements: [],
    nodes: {
      start: {
        id: "start",
        kind: "choice",
        textKey: "t",
        choices: [
          {
            id: "bet",
            labelKey: "choice.bet",
            params: {
              amount: { type: "int", min: 1, max: { var: "cap" } },
              brave: { type: "bool" },
              tone: { type: "enum", values: ["calm", "angry"] },
            },
            effects: [
              { op: "set_param", var: "wager", param: "amount" },
              { op: "set_param", var: "bold", param: "brave" },
              { op: "set_param", var: "mood", param: "tone" },
            ],
            goto: "start",
          },
          { id: "raise", labelKey: "choice.raise", effects: [{ op: "increment", var: "cap", by: 9 }], goto: "start" },
          {
            id: "hidden_bet",
            labelKey: "choice.hidden_bet",
            showWhen: { field: "var.bold", operator: "equals", value: true },
            params: { stake: { type: "int", min: 0, max: 1 } },
            effects: [{ op: "set_param", var: "wager", param: "stake" }],
            goto: "start",
          },
          {
            id: "gated_bet",
            labelKey: "choice.gated_bet",
            requirements: { field: "var.cap", operator: "greater_or_equal", value: 100 },
            params: { all_in: { type: "bool" } },
            goto: "start",
          },
          { id: "leave", labelKey: "choice.leave", goto: "end" },
        ],
      },
      end: { id: "end", kind: "ending", textKey: "t", endingId: "left" },
    },
  };
}

const strings = new Map<LocKey, string>([
  ["t", "A table."],
  ["d", "A wager."],
  ["title", "Wager"],
  ["stat.cap", "Cap"],
  ["choice.bet", "Bet"],
  ["choice.raise", "Raise"],
  ["choice.hidden_bet", "Hidden bet"],
  ["choice.gated_bet", "Gated bet"],
  ["choice.leave", "Leave"],
]);

function state(overrides?: Partial<StoryGraphKindState>): StoryGraphKindState {
  return {
    currentNodeId: "start",
    variables: { cap: 3, wager: 0, bold: false, mood: "calm", secret: 4 },
    turn: 0,
    visitedCounts: { start: 1 },
    unlockedAchievements: [],
    ...overrides,
  };
}

function ctxFor(c: StoryGraphCampaign): { ctx: ProjectionContext; events: () => readonly { name: string }[] } {
  const sink = createRecordingEmitter();
  const emit = makeResolutionEmitters(sink, "g", 0).forKind("story-graph", storyGraphKind.eventNames);
  return {
    ctx: {
      registry: { campaigns: new Map(), strings },
      campaign: { id: "c", kindId: "story-graph", version: "1", titleKey: "title", content: c },
      rng: { nextInt: () => 0, nextPercent: () => 0, pick: (items) => items[0]!, weightedPick: (items) => items[0]!.item },
      derive() {
        return this.rng;
      },
      seq: 0,
      emit,
      engineRef: (key) => key,
    },
    events: () => sink.events,
  };
}

const valid: ActionParams = { amount: 2, brave: true, tone: "angry" };

describe("S178.2 — step 0 refuses before anything is committed", () => {
  const refusals: [string, string, ActionParams | undefined, string][] = [
    ["an undeclared key beside declared ones", "bet", { ...valid, extra: 1 }, "unexpected_params"],
    ["any key on a choice declaring none", "leave", { amount: 1 }, "unexpected_params"],
    ["any key on a showWhen-hidden choice", "hidden_bet", { stake: 0 }, "unexpected_params"],
    ["any key on an unknown id", "nonexistent", { stake: 0 }, "unexpected_params"],
    ["no params at all", "bet", undefined, "invalid_param"],
    ["a declared parameter missing", "bet", { amount: 2, brave: true }, "invalid_param"],
    ["an integer given as a string", "bet", { ...valid, amount: "2" }, "invalid_param"],
    ["an integer that is not finite", "bet", { ...valid, amount: Number.POSITIVE_INFINITY }, "invalid_param"],
    ["an integer that is NaN", "bet", { ...valid, amount: Number.NaN }, "invalid_param"],
    ["an integer that is not whole", "bet", { ...valid, amount: 1.5 }, "invalid_param"],
    ["an integer below its constant min", "bet", { ...valid, amount: 0 }, "invalid_param"],
    ["an integer above its variable max", "bet", { ...valid, amount: 4 }, "invalid_param"],
    ["a boolean given as a string", "bet", { ...valid, brave: "true" }, "invalid_param"],
    ["an enum value outside its values", "bet", { ...valid, tone: "sad" }, "invalid_param"],
    ["an enum given as a number", "bet", { ...valid, tone: 1 }, "invalid_param"],
  ];

  for (const [label, choiceId, params, code] of refusals) {
    it(`${code}: ${label}`, () => {
      const before = state();
      const { ctx, events } = ctxFor(content());
      const result = advance(before, choiceId, params, ctx);
      expect(result.error?.code).toBe(code);
      expect(result.error?.messageKey).toBe(`story-graph.reason.${code}`);
      expect(result.state).toBe(before);
      expect(result.changes).toEqual([]);
      expect(events()).toEqual([]);
    });
  }

  it("a hidden choice and an unknown id refuse identically, so params reveal no secret path", () => {
    const { ctx } = ctxFor(content());
    const hidden = advance(state(), "hidden_bet", { stake: 0 }, ctx);
    const unknown = advance(state(), "nonexistent", { stake: 0 }, ctx);
    expect(hidden.error).toEqual(unknown.error);
    expect(hidden.messages).toEqual(unknown.messages);
  });

  it("every new code has a shipped message", () => {
    for (const code of ["invalid_param", "undeclared_param", "invalid_param_declaration"]) {
      expect(STORY_GRAPH_REASON_MESSAGES.get(`story-graph.reason.${code}`)).toBeTruthy();
    }
  });
});

describe("S178.3 — set_param writes a supplied value", () => {
  it("writes each parameter into its variable", () => {
    const { ctx } = ctxFor(content());
    const result = advance(state(), "bet", valid, ctx);
    expect(result.error).toBeUndefined();
    expect(result.state.variables).toMatchObject({ wager: 2, bold: true, mood: "angry" });
    expect(result.changes.map((c) => c.path)).toEqual(["var.bold", "var.mood", "var.wager"]);
  });

  it("the variable's static bounds clamp the written value, as for every consequence", () => {
    const { ctx } = ctxFor(content());
    const result = advance(state({ variables: { ...state().variables, cap: 12 } }), "bet", { ...valid, amount: 12 }, ctx);
    expect(result.state.variables["wager"]).toBe(10);
  });

  it("a set_param with no supplied value is a runtime backstop throw, not a silent write", () => {
    const decl = content().variables;
    expect(() => applyConsequences(decl, state().variables, [{ op: "set_param", var: "wager", param: "amount" }])).toThrow(
      /parameter "amount"/,
    );
  });
});

describe("S178.1/S178.5 — an integer bound read from a variable moves with it", () => {
  it("refuses 5 while cap is 3 and accepts it once cap has moved to 12", () => {
    const { ctx } = ctxFor(content());
    expect(advance(state(), "bet", { ...valid, amount: 5 }, ctx).error?.code).toBe("invalid_param");

    const raised = advance(state(), "raise", undefined, ctx);
    expect(raised.state.variables["cap"]).toBe(12);
    const bet = advance(raised.state, "bet", { ...valid, amount: 5 }, ctx);
    expect(bet.error).toBeUndefined();
    expect(bet.state.variables["wager"]).toBe(5);
  });
});

describe("S178.4 — the view projects offered choices' parameters, bounds resolved", () => {
  it("projects every offered choice that declares parameters, hidden ones omitted", () => {
    const { ctx } = ctxFor(content());
    const view = project(state(), "player", ctx);
    expect(view.choiceParams).toEqual({
      bet: {
        amount: { type: "int", min: 1, max: 3 },
        brave: { type: "bool" },
        tone: { type: "enum", values: ["calm", "angry"] },
      },
      gated_bet: { all_in: { type: "bool" } },
    });
  });

  it("re-resolves a variable bound as the variable moves", () => {
    const { ctx } = ctxFor(content());
    const view = project(state({ variables: { ...state().variables, cap: 7 } }), "player", ctx);
    expect(view.choiceParams?.["bet"]?.["amount"]).toEqual({ type: "int", min: 1, max: 7 });
  });

  it("shows a hidden choice's parameters only once it is shown", () => {
    const { ctx } = ctxFor(content());
    const view = project(state({ variables: { ...state().variables, bold: true } }), "player", ctx);
    expect(view.choiceParams?.["hidden_bet"]).toEqual({ stake: { type: "int", min: 0, max: 1 } });
  });

  it("projects nothing new when no offered choice declares parameters", () => {
    const plain = content();
    const start = plain.nodes["start"]!;
    if (start.kind !== "choice") throw new Error("fixture");
    start.choices = start.choices.filter((c) => c.params === undefined);
    const { ctx } = ctxFor(plain);
    const view: StoryGraphView = project(state(), "player", ctx);
    expect(Object.keys(view)).toEqual(["turn", "stats", "unlockedAchievements"]);
  });

  it("projects nothing new at an ending", () => {
    const { ctx } = ctxFor(content());
    const view = project(state({ currentNodeId: "end", endingId: "left" }), "player", ctx);
    expect("choiceParams" in view).toBe(false);
  });
});

describe("S178.5 — replay of a logged parameterized choice", () => {
  it("replays the logged params from seed and log to the same canonical state", () => {
    const registry: ContentRegistry = {
      campaigns: new Map([["wager", { id: "wager", kindId: "story-graph", version: "1", titleKey: "title", content: content() }]]),
      strings,
    };
    const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
    const ids = { newGameId: () => "fixed-game-id", newSeed: () => "fixed-seed" };
    const engine = createEngine({ kinds, registry, ids });

    const created = engine.createGame({ campaignId: "wager", seed: "s178" });
    if (!created.ok || !created.value) throw new Error("expected a game");
    const raised = engine.submitAction(created.value, "raise");
    if (!raised.ok || !raised.value) throw new Error("expected raise");
    const params = { amount: 9, brave: true, tone: "calm" };
    const bet = engine.submitAction(raised.value, "bet", params);
    if (!bet.ok || !bet.value) throw new Error(`expected bet — ${JSON.stringify(bet.errors)}`);
    params.amount = 1; // the engine owns what it logs

    expect(bet.value.actionLog.at(-1)).toEqual({ seq: 1, actionId: "bet", params: { amount: 9, brave: true, tone: "calm" } });
    const replayed = runFixture(createEngine({ kinds, registry, ids }), {
      name: "s178",
      config: { campaignId: "wager", seed: "s178" },
      actionLog: bet.value.actionLog,
    });
    expect(replayed).toBe(engine.serialize(bet.value));
  });

  it("a refused parameterized choice is not logged", () => {
    const registry: ContentRegistry = {
      campaigns: new Map([["wager", { id: "wager", kindId: "story-graph", version: "1", titleKey: "title", content: content() }]]),
      strings,
    };
    const engine = createEngine({ kinds: { "story-graph": storyGraphKind } as unknown as KindRegistry, registry });
    const created = engine.createGame({ campaignId: "wager", seed: "s178" });
    if (!created.ok || !created.value) throw new Error("expected a game");
    const result = engine.submitAction(created.value, "bet", { ...valid, amount: 99 });
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.code).toBe("invalid_param");
    expect(result.value).toBeUndefined();
  });
});

describe("S178.1/S178.3 — campaign validation", () => {
  type Mutate = (c: StoryGraphCampaign) => void;
  const choice = (c: StoryGraphCampaign, id: string) => {
    const start = c.nodes["start"]!;
    if (start.kind !== "choice") throw new Error("fixture");
    return start.choices.find((x) => x.id === id)!;
  };
  const codes = (c: StoryGraphCampaign): string[] => validateCampaign(
    { id: "wager", kindId: "story-graph", version: "1", titleKey: "title", content: c },
    strings,
  ).errors.map((e) => e.code);

  it("accepts the fixture", () => {
    expect(codes(content())).toEqual([]);
  });

  const rejections: [string, Mutate, string][] = [
    ["set_param naming a parameter the choice does not declare", (c) => {
      choice(c, "bet").effects!.push({ op: "set_param", var: "wager", param: "missing" });
    }, "undeclared_param"],
    ["set_param on a choice declaring no parameters", (c) => {
      choice(c, "leave").effects = [{ op: "set_param", var: "wager", param: "amount" }];
    }, "undeclared_param"],
    ["set_param in an auto node's effects", (c) => {
      c.nodes["pass"] = { id: "pass", kind: "auto", textKey: "t", effects: [{ op: "set_param", var: "wager", param: "amount" }], goto: "end" };
      choice(c, "leave").goto = "pass";
    }, "undeclared_param"],
    ["set_param in a random transition's effects", (c) => {
      c.nodes["roll"] = { id: "roll", kind: "random", textKey: "t", transitions: [{ weight: 1, goto: "end", effects: [{ op: "set_param", var: "wager", param: "amount" }] }] };
      choice(c, "leave").goto = "roll";
    }, "undeclared_param"],
    ["set_param into an undeclared variable", (c) => {
      choice(c, "bet").effects!.push({ op: "set_param", var: "nowhere", param: "amount" });
    }, "undeclared_variable"],
    ["an integer parameter into a bool variable", (c) => {
      choice(c, "bet").effects!.push({ op: "set_param", var: "bold", param: "amount" });
    }, "invalid_consequence_value"],
    ["a bool parameter into an enum variable", (c) => {
      choice(c, "bet").effects!.push({ op: "set_param", var: "mood", param: "brave" });
    }, "invalid_consequence_value"],
    ["an enum parameter into an int variable", (c) => {
      choice(c, "bet").effects!.push({ op: "set_param", var: "wager", param: "tone" });
    }, "invalid_consequence_value"],
    ["an enum parameter with a value the variable cannot hold", (c) => {
      choice(c, "bet").params!["tone"] = { type: "enum", values: ["calm", "furious"] };
    }, "invalid_consequence_value"],
    ["a parameter of an unknown type", (c) => {
      choice(c, "bet").params!["odd"] = { type: "float" } as never;
    }, "invalid_param_declaration"],
    ["params that are not an object", (c) => {
      choice(c, "leave").params = [] as never;
    }, "invalid_param_declaration"],
    ["an integer bound that is not whole", (c) => {
      choice(c, "bet").params!["amount"] = { type: "int", min: 0.5, max: { var: "cap" } };
    }, "invalid_param_declaration"],
    ["an integer bound that is missing", (c) => {
      choice(c, "bet").params!["amount"] = { type: "int", min: 1 } as never;
    }, "invalid_param_declaration"],
    ["constant bounds with min above max", (c) => {
      choice(c, "gated_bet").params = { n: { type: "int", min: 5, max: 4 } };
    }, "invalid_param_declaration"],
    ["a variable bound naming an undeclared variable", (c) => {
      choice(c, "bet").params!["amount"] = { type: "int", min: 1, max: { var: "nowhere" } };
    }, "undeclared_variable"],
    ["a variable bound naming a bool variable", (c) => {
      choice(c, "bet").params!["amount"] = { type: "int", min: 1, max: { var: "bold" } };
    }, "invalid_param_declaration"],
    ["a variable bound naming a hidden variable", (c) => {
      choice(c, "bet").params!["amount"] = { type: "int", min: 1, max: { var: "secret" } };
    }, "invalid_param_declaration"],
    ["an enum parameter with no values", (c) => {
      choice(c, "gated_bet").params = { e: { type: "enum", values: [] } };
    }, "invalid_param_declaration"],
    ["an enum parameter with a repeated value", (c) => {
      choice(c, "gated_bet").params = { e: { type: "enum", values: ["a", "a"] } };
    }, "invalid_param_declaration"],
    ["an enum parameter with a non-string value", (c) => {
      choice(c, "gated_bet").params = { e: { type: "enum", values: [1] as never } };
    }, "invalid_param_declaration"],
  ];

  for (const [label, mutate, code] of rejections) {
    it(`${code}: ${label}`, () => {
      const c = content();
      mutate(c);
      expect(codes(c)).toEqual([code]);
    });
  }
});

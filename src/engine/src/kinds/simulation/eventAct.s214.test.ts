/**
 * S214 — an event that acts as it fires and is then answered: what it took is settled there and
 * then, the answer can only give part of it back, and the view says so before the choice is made.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../core/kernel/types.js";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup, setupExactly } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";
import type { SimulationKindState } from "./state.js";
import type { SimulationView } from "./view.js";

type Event = SimulationCampaignSource["events"][number];
const text = (key: string) => ({ key: `s214.${key}`, text: key });
const stress = (operation: "add" | "subtract", value: number) => ({ target: "player.needs.stress", operation, value, sourceId: "theft" });
const cash = (value: number, keepCents?: number) => ({ type: "money" as const, value, ...(keepCents !== undefined ? { parameters: { keepCents } } : {}) });
const inWeek = (week: number) => ({ field: "calendar.currentWeek", operator: "equals" as const, value: week });

/** Takes $20 and 8 calm. Reporting costs a unit and leaves at most $8 lost. */
const theft = (id: string, week: number, weight = 1): Event => ({
  id, category: "crime", title: text(id), description: text(`${id}.d`), weight, conditions: inWeek(week), unique: true, tags: [],
  automaticOutcome: { effects: [stress("add", 8)], rewards: [cash(-2000)], messages: [] },
  choices: [
    { id: "report", labelKey: "s214.report", timeCost: 1, outcomes: [{ outcome: { effects: [stress("subtract", 4)], rewards: [cash(1200, 800)], messages: [] } }] },
    { id: "accept", labelKey: "s214.accept", outcomes: [{ outcome: { effects: [], messages: [] } }] },
  ],
});
const events = (...list: Event[]): Edit => (s) => {
  s.events = list;
  s.eventEffects = "once";
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.items = [];
  for (const home of s.housing) home.weeklyCostCents = 0;
  s.locations[0]!.actionTypes.push("deposit_savings", "borrow_money", "rest");
};
const holding = (cents: number): Edit => (s) => { s.scenarios[0]!.startingCashCents = cents; };
const money = (changes: readonly { path: string; reason: string; value: unknown; previous?: unknown }[]) =>
  changes.filter((c) => c.path === "player.finances.cashCents" && c.reason.startsWith("reward_"))
    .map((c) => (c.value as number) - (c.previous as number));
const pendingOf = (game: ReturnType<typeof play>) => game.kind.pendingEventResponses;
const planningOf = (game: ReturnType<typeof play>) =>
  (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning;
const option = (game: ReturnType<typeof play>, choiceId: string) =>
  planningOf(game).options.find((o) => o.actionType === "respond_to_event" && o.choiceId === choiceId)!;
const answer = (game: ReturnType<typeof play>, choiceId: string, pending = pendingOf(game)[0]!.id) =>
  game.plan("respond_to_event", { targetId: pending, choiceId });

describe("S214 — what an event takes before it asks", () => {
  it.each([
    [5000, 2000, 1200], [2000, 2000, 1200], [1999, 1999, 1199], [1500, 1500, 700], [801, 801, 1], [800, 800, 0], [500, 500, 0], [0, 0, 0], [-300, 0, 0],
  ])("S214.1 with %i held takes %i at once, and reporting gives back %i", (held, taken, back) => {
    for (const choice of ["report", "accept"]) {
      const game = play([events(theft("theft", 1)), holding(held)]);
      const before = game.kind.player.finances.cashCents;
      game.endWeek();
      expect(game.kind.player.finances.cashCents).toBe(before - taken);
      expect(pendingOf(game)).toMatchObject([{ eventId: "theft", takenCents: taken }]);

      const { answer: preview, available, moneyCostCents } = option(game, choice);
      expect([available, moneyCostCents, preview!.takenCents, preview!.results]).toEqual([true, 0, taken, []]);
      const shown = preview!.sure.filter((e) => e.target === "player.finances.cashCents");
      expect(shown.map((e) => [e.kind, e.value])).toEqual(choice === "report" && back > 0 ? [["recovery", back]] : []);

      expect(answer(game, choice).ok).toBe(true);
      expect(planningOf(game).entries[0]!.answer).toEqual(preview);
      expect(game.endWeek().ok).toBe(true);
      expect(money(game.week)).toEqual(choice === "report" && back > 0 ? [back] : []);
      expect(game.kind.player.finances.cashCents).toBe(before - taken + (choice === "report" ? back : 0));
      expect(pendingOf(game)).toEqual([]);
      game.endWeek();
      expect(money(game.week)).toEqual([]);
    }
  });

  it("S214.2 is not moved by what the player earns, spends or saves afterwards", () => {
    const actions: [string, number][] = [["deposit_savings", 700], ["borrow_money", 9000]];
    for (const [type, amountCents] of actions) {
      const game = play([events(theft("theft", 1)), holding(2700)]);
      game.endWeek();
      expect(answer(game, "report").ok).toBe(true);
      expect(game.plan(type, { amountCents }).ok).toBe(true);
      expect(option(game, "report")).toBeUndefined();
      game.endWeek();
      expect(money(game.week)).toEqual([1200]);
    }
  });

  it("S214.2 keeps several answers apart, each with its own loss", () => {
    const first = theft("first", 1);
    first.automaticOutcome = { effects: [], rewards: [], messages: [], scheduledEvents: [{ eventId: "a", inWeeks: 1 }, { eventId: "b", inWeeks: 1 }] };
    const game = play([events(first, { ...theft("a", 9), weight: 0 }, { ...theft("b", 9), weight: 0 }), holding(3000)]);
    game.endWeek();
    answer(game, "accept");
    game.endWeek();
    expect(pendingOf(game).map((p) => p.takenCents)).toEqual([2000, 1000]);
    const [a, b] = pendingOf(game).map((p) => p.id);
    expect(answer(game, "report", b).ok).toBe(true);
    expect(game.act("end_week").ok).toBe(false);
    expect(answer(game, "report", a).ok).toBe(true);
    game.endWeek();
    expect(money(game.week).sort((x, y) => x - y)).toEqual([200, 1200]);
    expect(game.kind.player.finances.cashCents).toBe(1400);
  });

  it("S214.3 pays once: a second answer is refused, and so is one after the week", () => {
    const game = play([events(theft("theft", 1)), holding(5000)]);
    game.endWeek();
    const id = pendingOf(game)[0]!.id;
    expect(answer(game, "report", id).ok).toBe(true);
    expect(answer(game, "report", id).ok).toBe(false);
    expect(answer(game, "accept", id).ok).toBe(false);
    game.endWeek();
    expect(answer(game, "report", id).ok).toBe(false);
    expect(game.kind.player.finances.cashCents).toBe(4200);
  });
});

describe("S214 — when the game ends", () => {
  const goal = (atLeast: number, failBelow?: number): Edit => (s) => {
    s.goals = [{
      id: "goal", label: text("goal"), description: text("goal.d"), rewards: [],
      conditions: { field: "player.finances.cashCents", operator: "greater_or_equal", value: atLeast },
      ...(failBelow !== undefined ? { failureConditions: { field: "player.finances.cashCents", operator: "less_than", value: failBelow } } : {}),
    }] as never;
    s.scenarios[0]!.goalIds = ["goal"];
  };
  const limit = (weekLimit: number): Edit => (s) => { s.scenarios[0]!.weekLimit = weekLimit; };
  const ended = (...edits: Edit[]) => {
    const game = play([events(theft("theft", 1)), holding(5000), ...edits]);
    game.endWeek();
    return game;
  };

  it("S214.4 judges a win on the cash the theft left", () => {
    expect(ended(goal(3000)).kind.resolution?.resolution).toBe("goals_met");
    const kept = ended(goal(3001));
    expect(kept.kind.resolution ?? null).toBeNull();
    expect(pendingOf(kept)).toHaveLength(1);
    // The answer then decides: reporting brings the cash back over the line.
    answer(kept, "report");
    kept.endWeek();
    expect(kept.kind.resolution?.resolution).toBe("goals_met");
  });

  it("S214.4 settles it in the last week, a win, a loss or neither, and leaves nothing to answer", () => {
    for (const [edits, resolution] of [
      [[goal(3000), limit(1)], "goals_met"], [[goal(3001), limit(1)], "week_limit_reached"], [[goal(9000, 3001)], "failed"], [[limit(1)], "week_limit_reached"],
    ] as const) {
      const game = ended(...edits);
      expect(game.kind.resolution?.resolution).toBe(resolution);
      expect(game.kind.player.finances.cashCents).toBe(3000);
      expect(pendingOf(game)).toEqual([]);
      expect(game.state.status).not.toBe("active");
      expect(planningOf(game).options.filter((o) => o.actionType === "respond_to_event")).toEqual([]);
    }
  });

  it("S214.4 settles an answer given in the last week before the goals", () => {
    const game = ended(goal(4200), limit(2));
    answer(game, "report");
    game.endWeek();
    expect(game.kind.resolution?.resolution).toBe("goals_met");
  });
});

describe("S214 — what a choice will do", () => {
  const mugging = (chance: number): Event => ({
    ...theft("mugging", 1),
    choices: [{
      id: "run", labelKey: "s214.run", check: { difficulty: 0, minimumChance: chance, maximumChance: chance },
      outcomes: [
        { onDegree: ["success", "critical"], outcome: { effects: [{ ...stress("subtract", 8) }], rewards: [cash(2000)], messages: [] } },
        { onDegree: ["failure", "critical_failure"], outcome: { effects: [{ ...stress("add", 2) }], rewards: [cash(-500)], messages: [] } },
      ],
    }],
  });
  const need = (operation: string, value: number) => ({ kind: "need", target: "player.needs.stress", operation, value });
  const paid = (kind: string, operation: string, value: number) => ({ kind, target: "player.finances.cashCents", operation, value });

  it("S214.5 keeps the results of a check apart and says which only where it is certain", () => {
    const seen = (chance: number) => {
      const game = play([events(mugging(chance)), holding(5000)]);
      game.endWeek();
      const state = game.engine.serialize(game.state);
      const { answer: preview, successChance } = option(game, "run");
      expect(successChance).toBe(chance);
      expect(game.engine.serialize(game.state)).toBe(state);
      return preview;
    };
    const won = [paid("recovery", "add", 2000), need("subtract", 8)];
    const lost = [paid("loss", "subtract", 500), need("add", 2)];
    expect(seen(50)).toEqual({ takenCents: 2000, sure: [], results: [{ result: "success", effects: won }, { result: "failure", effects: lost }] });
    expect(seen(100)).toEqual({ takenCents: 2000, sure: won, results: [] });
    expect(seen(0)).toEqual({ takenCents: 2000, sure: lost, results: [] });
  });

  it("S214.5 the week does exactly one of the results it showed", () => {
    const did = new Set<string>();
    for (const seed of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const game = play([events(mugging(50)), holding(5000)], seed);
      game.endWeek();
      const results = option(game, "run").answer!.results;
      answer(game, "run");
      game.endWeek();
      const moved = money(game.week)[0]!;
      const match = results.filter((r) => r.effects.some((e) => e.target.endsWith("cashCents") && e.value === Math.abs(moved) && (e.operation === "add") === moved > 0));
      expect(match).toHaveLength(1);
      did.add(match[0]!.result!);
    }
    expect([...did].sort()).toEqual(["failure", "success"]);
  });

  it("S214.6 tells a fee from a loss, and states every way conditions and weights leave open", () => {
    const asks = (outcomes: NonNullable<Event["choices"]>[number]["outcomes"]): Edit => events({
      ...theft("ask", 1), automaticOutcome: undefined as never,
      choices: [{ id: "pay", labelKey: "s214.pay", moneyCostCents: 300, outcomes }],
    });
    const of = (value: number, extra = {}) => ({ outcome: { effects: [], rewards: [cash(value)], messages: [] }, ...extra });
    const preview = (...outcomes: Parameters<typeof asks>[0]) => {
      const game = play([asks(outcomes), holding(5000)]);
      game.endWeek();
      const { moneyCostCents, answer: shown } = option(game, "pay");
      expect(moneyCostCents).toBe(300);
      return shown;
    };
    const never = { condition: inWeek(99) };
    expect(preview(of(-700))).toEqual({ sure: [paid("loss", "subtract", 700)], results: [] });
    expect(preview(of(700))).toEqual({ sure: [paid("gain", "add", 700)], results: [] });
    expect(preview(of(100), of(200))!.sure).toEqual([paid("gain", "add", 100)]);
    expect(preview(of(100, never), of(200), of(300))!.results.map((r) => r.effects[0]!.value)).toEqual([100, 200]);
    expect(preview(of(100, never))!.results).toEqual([{ effects: [paid("gain", "add", 100)] }, { effects: [] }]);
    expect(preview(of(100, { weight: 1 }), of(200, { weight: 1 }), of(300))!.results.map((r) => r.effects[0]!.value)).toEqual([100, 200]);
  });
});

describe("S214 — saves and other campaigns", () => {
  it("S214.7 gives the same game from a save at any point", () => {
    const run = (reload: boolean) => {
      const game = play([events(theft("theft", 1)), holding(1500)]);
      let state: GameState = game.state;
      const step = (id: string, params?: Record<string, string>) => {
        const result = game.engine.submitAction(state, id, params);
        expect(result.ok).toBe(true);
        state = reload ? game.engine.deserialize(game.engine.serialize(result.value!)).value! : result.value!;
      };
      step("end_week");
      step("plan.add", { actionType: "respond_to_event", targetId: "pending-theft-1", choiceId: "report" });
      step("end_week");
      return game.engine.serialize(state);
    };
    expect(run(true)).toBe(run(false));
  });

  it.each([[5000, 2000, 1200], [1500, 1500, 700], [500, 500, 0], [0, 0, 0], [-300, 0, 0]])(
    "S214.7 a save made before the event acted, with %i held, shows %i taken and %i to recover, and the week pays that", (held, taken, back) => {
      const game = play([events(theft("theft", 1)), holding(5000)]);
      game.endWeek();
      const old = JSON.parse(game.engine.serialize(game.state)) as GameState;
      const kind = old.kindState as SimulationKindState;
      delete kind.pendingEventResponses[0]!.takenCents;
      kind.player.finances.cashCents = held;
      const stress = kind.player.needs.stress;
      let state = game.engine.deserialize(JSON.stringify(old)).value!;
      const seen = () => game.engine.view(state, "player").kindView as SimulationView;
      const shown = () => seen().planning.options.find((o) => o.choiceId === "report")!.answer!;
      const cashEffects = (a: ReturnType<typeof shown>) => a.sure.filter((e) => e.kind !== "need").map((e) => [e.kind, e.value]);

      expect(seen().finances.cashCents).toBe(held - taken);
      expect(shown().takenCents).toBe(taken);
      expect(cashEffects(shown())).toEqual(back > 0 ? [["recovery", back]] : []);

      // A refused action settles nothing for good; the first accepted one reports the loss, once.
      expect(game.engine.submitAction(state, "end_week").ok).toBe(false);
      const added = game.engine.submitAction(state, "plan.add", { actionType: "respond_to_event", targetId: "pending-theft-1", choiceId: "report" });
      expect(money(added.changes)).toEqual(taken > 0 ? [-taken] : []);
      state = game.engine.deserialize(game.engine.serialize(added.value!)).value!;
      expect(seen().finances.cashCents).toBe(held - taken);
      expect((state.kindState as SimulationKindState).player.needs.stress).toBe(stress + 8);

      const week = game.engine.submitAction(state, "end_week");
      expect(money(week.changes)).toEqual(back > 0 ? [back] : []);
      expect((week.value!.kindState as SimulationKindState).player.finances.cashCents).toBe(held - taken + back);
    });

  it("S214.8 leaves a campaign without corrections exactly as it was: the outcome beside choices is ignored", () => {
    const { engine } = setupExactly([events(theft("theft", 1)), holding(5000)]);
    let state = engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
    state = engine.submitAction(state, "end_week").value!;
    const kind = state.kindState as SimulationKindState;
    expect(kind.player.finances.cashCents).toBe(5000);
    expect(kind.pendingEventResponses).toEqual([{ id: "pending-theft-1", eventId: "theft", rolledWeek: 1, presentWeek: 2, availableChoiceIds: ["report", "accept"] }]);
  });

  it("S214.8 refuses a keepCents that is not a whole amount", () => {
    for (const keep of [-1, 1.5]) {
      const broken = theft("theft", 1);
      broken.choices![0]!.outcomes[0]!.outcome.rewards = [cash(1200, keep)];
      expect(() => setup(events(broken))).toThrow(/invalid_tuning_value/);
    }
    expect(() => setup(events(theft("theft", 1)))).not.toThrow();
  });
});

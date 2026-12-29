/**
 * S214 — one event firing more than once in a week: each firing is its own question, with its own
 * identity, its own loss and its own answer (§2.3, §7.6).
 */
import { describe, expect, it } from "vitest";
import { runFixture, type PlaythroughFixture } from "../../core/determinism/harness.js";
import type { GameState } from "../../core/kernel/types.js";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup, setupExactly } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";
import type { SimulationKindState } from "./state.js";

type Event = SimulationCampaignSource["events"][number];
type Engine = ReturnType<typeof setup>["engine"];
const text = (key: string) => ({ key: `s214o.${key}`, text: key });
const cash = (value: number, keepCents?: number) => ({ type: "money" as const, value, ...(keepCents !== undefined ? { parameters: { keepCents } } : {}) });
const inWeek = (week: number) => ({ field: "calendar.currentWeek", operator: "equals" as const, value: week });
const CASH = "player.finances.cashCents";

/** Takes $20; reporting leaves at most $8 lost. Weight 0: it fires only where it is scheduled. */
const theft = (id: string, extra: Partial<Event> = {}): Event => ({
  id, category: "crime", title: text(id), description: text(`${id}.d`), weight: 0, conditions: inWeek(99), tags: [],
  automaticOutcome: { effects: [], rewards: [cash(-2000)], messages: [] },
  choices: [
    { id: "report", labelKey: "s214o.report", timeCost: 1, outcomes: [{ outcome: { effects: [], rewards: [cash(1200, 800)], messages: [] } }] },
    { id: "accept", labelKey: "s214o.accept", outcomes: [{ outcome: { effects: [], messages: [] } }] },
  ],
  ...extra,
});
/** Fires in week 1 and books `ids` for week 2. */
const books = (...ids: string[]): Event => ({
  id: "books", category: "crime", title: text("books"), description: text("books.d"), weight: 1, conditions: inWeek(1), unique: true, tags: [],
  automaticOutcome: { effects: [], messages: [], scheduledEvents: ids.map((eventId) => ({ eventId, inWeeks: 1 })) },
});
const quiet = (...events: Event[]): Edit => (s) => {
  s.events = events;
  s.eventEffects = "once";
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.items = [];
  for (const home of s.housing) home.weeklyCostCents = 0;
  s.locations[0]!.actionTypes.push("rest");
};
const holding = (cents: number): Edit => (s) => { s.scenarios[0]!.startingCashCents = cents; };
type Game = ReturnType<typeof play>;
const pending = (game: Game) => game.kind.pendingEventResponses;
const ids = (game: Game) => pending(game).map((p) => p.id);
const planning = (engine: Engine, state: GameState) => (engine.view(state, "player").kindView as { planning: SimulationPlanning }).planning;
const shown = (game: Game, id: string, choiceId: string) =>
  planning(game.engine, game.state).options.find((o) => o.targetId === id && o.choiceId === choiceId)!.answer!;
const answer = (game: Game, targetId: string, choiceId: string) => game.plan("respond_to_event", { targetId, choiceId });
const money = (changes: readonly { path: string; reason: string; value: unknown; previous?: unknown }[]) =>
  changes.filter((c) => c.path === CASH && c.reason.startsWith("reward_")).map((c) => (c.value as number) - (c.previous as number));

/** Week 2 has ended: `events` has fired whatever `books` put there. */
function twice(held: number, extra: Event[] = [theft("theft")], due = ["theft", "theft"], ...edits: Edit[]): Game {
  const game = play([quiet(books(...due), ...extra), holding(held), ...edits]);
  expect(game.endWeek().ok).toBe(true);
  expect(game.endWeek().ok).toBe(true);
  return game;
}

describe("S214 — the same event more than once in a week", () => {
  it("S214.9 gives each firing its own id and loss, the first keeping the id it always had", () => {
    const game = twice(3000);
    expect(pending(game).map((p) => [p.id, p.takenCents])).toEqual([["pending-theft-2", 2000], ["pending-theft-2-1", 1000]]);
    expect(money(game.week)).toEqual([-2000, -1000]);
    expect(ids(twice(3000))).toEqual(ids(game));
  });

  it.each([[["pending-theft-2", "pending-theft-2-1"]], [["pending-theft-2-1", "pending-theft-2"]]])(
    "S214.9 answers one without touching the other, in the order %j", (order) => {
      const game = twice(3000);
      expect(shown(game, "pending-theft-2", "report")).toMatchObject({ takenCents: 2000, sure: [{ kind: "recovery", value: 1200 }] });
      expect(shown(game, "pending-theft-2-1", "report")).toMatchObject({ takenCents: 1000, sure: [{ kind: "recovery", value: 200 }] });

      expect(answer(game, order[0]!, "report").ok).toBe(true);
      expect(game.act("end_week").ok).toBe(false);
      expect(answer(game, order[0]!, "accept").ok).toBe(false);
      expect(planning(game.engine, game.state).options.filter((o) => o.actionType === "respond_to_event" && o.available).map((o) => o.targetId))
        .toEqual([order[1], order[1]]);
      expect(answer(game, order[1]!, "report").ok).toBe(true);
      expect(planning(game.engine, game.state).entries.map((e) => e.answer!.takenCents)).toEqual(order[0] === "pending-theft-2" ? [2000, 1000] : [1000, 2000]);

      expect(game.endWeek().ok).toBe(true);
      expect(money(game.week)).toEqual([1200, 200]);
      expect(game.kind.player.finances.cashCents).toBe(1400);
      expect(pending(game)).toEqual([]);
    });

  it("S214.9 lets each be answered its own way", () => {
    for (const [reported, back] of [["pending-theft-2", 1200], ["pending-theft-2-1", 200]] as const) {
      const game = twice(3000);
      for (const id of ids(game)) expect(answer(game, id, id === reported ? "report" : "accept").ok).toBe(true);
      expect(game.endWeek().ok).toBe(true);
      expect(money(game.week)).toEqual([back]);
    }
  });

  it("S214.9 tells a scheduled firing from one drawn the same week", () => {
    const game = twice(5000, [theft("theft", { weight: 1, conditions: inWeek(2), cooldownWeeks: 0 })], ["theft"]);
    expect(pending(game).map((p) => [p.id, p.takenCents])).toEqual([["pending-theft-2", 2000], ["pending-theft-2-1", 2000]]);
    for (const id of ids(game)) expect(answer(game, id, "report").ok).toBe(true);
    game.endWeek();
    expect(game.kind.player.finances.cashCents).toBe(5000 - 4000 + 2400);
  });

  it("S214.9 keeps apart other events, even one whose own id ends like a repeat", () => {
    // `theft-2` in week 2 would take the very id the third `theft` gets.
    const game = twice(9000, [theft("theft"), theft("theft-2"), theft("mugging")], ["theft-2", "theft", "theft", "theft", "mugging"]);
    expect(pending(game)).toHaveLength(5);
    expect(new Set(ids(game)).size).toBe(5);
    expect(pending(game).map((p) => p.takenCents).sort()).toEqual([1000, 2000, 2000, 2000, 2000]);
    for (const id of ids(game).reverse()) expect(answer(game, id, "report").ok).toBe(true);
    expect(game.endWeek().ok).toBe(true);
    expect(money(game.week).sort((a, b) => a - b)).toEqual([200, 1200, 1200, 1200, 1200]);
  });

  it("S214.9 keeps every question of an event that only asks", () => {
    const asks = theft("ask");
    delete asks.automaticOutcome;
    asks.choices![0]!.outcomes[0]!.outcome.rewards = [cash(-300)];
    const game = twice(5000, [asks], ["ask", "ask"]);
    for (const id of ids(game)) expect(answer(game, id, "report").ok).toBe(true);
    expect(game.endWeek().ok).toBe(true);
    expect(money(game.week)).toEqual([-300, -300]);
  });

  it("S214.9 rolls for each on its own", () => {
    const mugging = theft("mugging", {
      choices: [{ id: "run", labelKey: "s214o.run", check: { attribute: "charisma", difficulty: 0, minimumChance: 50, maximumChance: 50 }, outcomes: [
        { onDegree: ["success", "critical"], outcome: { effects: [], rewards: [cash(2000)], messages: [] } },
        { onDegree: ["failure", "critical_failure"], outcome: { effects: [], messages: [] } },
      ] }],
    });
    const seen = new Set<number>();
    for (const seed of "abcdefghijklmnop") {
      const game = play([quiet(books("mugging", "mugging"), mugging), holding(9000)], seed);
      game.endWeek();
      game.endWeek();
      for (const id of ids(game)) expect(answer(game, id, "run").ok).toBe(true);
      game.endWeek();
      expect(game.week.filter((c) => c.path === "checks.mugging.run")).toHaveLength(2);
      seen.add(money(game.week).length);
    }
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it("S214.9 settles them all when the game ends", () => {
    const game = twice(3000, undefined, undefined, (s) => { s.scenarios[0]!.weekLimit = 2; });
    expect(game.state.status).toBe("ended");
    expect(game.kind.player.finances.cashCents).toBe(0);
    expect(pending(game)).toEqual([]);
  });
});

describe("S214 — repeated events in saves and recordings", () => {
  const reload = (engine: Engine, state: GameState): GameState => engine.deserialize(engine.serialize(state)).value!;
  const respond = (targetId: string, choiceId = "report") => ({ actionType: "respond_to_event", targetId, choiceId });

  it("S214.10 gives the same game from a save at any point, and from its own action log", () => {
    const { engine } = setup(quiet(books("theft", "theft"), theft("theft")), holding(3000));
    const steps: [string, Record<string, string>?][] = [
      ["end_week"], ["end_week"], ["plan.add", respond("pending-theft-2-1")], ["plan.add", respond("pending-theft-2")], ["end_week"],
    ];
    const run = (saving: boolean): GameState => steps.reduce((state, [id, params]) => {
      const result = engine.submitAction(state, id, params);
      expect(result.ok).toBe(true);
      return saving ? reload(engine, result.value!) : result.value!;
    }, engine.createGame({ campaignId: "s212", seed: "seed" }).value!);
    const played = run(false);
    expect(engine.serialize(run(true))).toBe(engine.serialize(played));
    expect(played.actionLog).toHaveLength(steps.length);
    const recording = { name: "twice", config: { campaignId: "s212", seed: "seed" }, actionLog: played.actionLog };
    expect(runFixture(engine, recording as unknown as PlaythroughFixture)).toBe(engine.serialize(played));
  });

  /** As saved before firings were told apart: every id the same. */
  function ambiguous(game: Game, forget: boolean): GameState {
    const old = JSON.parse(game.engine.serialize(game.state)) as GameState;
    for (const p of (old.kindState as SimulationKindState).pendingEventResponses) {
      p.id = "pending-theft-2";
      if (forget) delete p.takenCents;
    }
    return game.engine.deserialize(JSON.stringify(old)).value!;
  }

  it.each([[false], [true]])("S214.10 tells apart what an old save holds under one id (no loss recorded: %s)", (forget) => {
    const game = twice(3000);
    let state = ambiguous(game, forget);
    if (forget) (state.kindState as SimulationKindState).player.finances.cashCents = 3000;
    const act = (id: string, params?: Record<string, string>) => {
      const result = game.engine.submitAction(state, id, params);
      if (result.ok) state = reload(game.engine, result.value!);
      return result;
    };
    const waiting = () => (game.engine.view(state, "player").kindView as SimulationKindState).pendingEventResponses.map((p) => [p.id, p.takenCents]);
    expect(waiting()).toEqual([["pending-theft-2", 2000], ["pending-theft-2-1", 1000]]);
    expect(act("plan.add", respond("pending-theft-2")).ok).toBe(true);
    expect(act("end_week").ok).toBe(false);
    expect(act("plan.add", respond("pending-theft-2-1")).ok).toBe(true);
    const week = act("end_week");
    expect(money(week.changes)).toEqual([1200, 200]);
    expect((state.kindState as SimulationKindState).player.finances.cashCents).toBe(1400);
  });

  it("S214.10 takes an answer already planned in an old save as the first one's", () => {
    const game = twice(3000);
    answer(game, "pending-theft-2", "accept");
    const state = ambiguous(game, false);
    expect(game.engine.submitAction(state, "end_week").ok).toBe(false);
    const added = game.engine.submitAction(state, "plan.add", respond("pending-theft-2-1"));
    expect(added.ok).toBe(true);
    expect(money(game.engine.submitAction(added.value!, "end_week").changes)).toEqual([200]);
  });

  it("S214.10 rolls the same for a response whose event a migration renamed", () => {
    const asks = (id: string) => theft(id, {
      choices: [{ id: "run", labelKey: "s214o.run", check: { attribute: "charisma", difficulty: 0, minimumChance: 50, maximumChance: 50 },
        outcomes: [{ outcome: { effects: [], messages: [] } }] }],
    });
    const rolls = (name: string, rename: boolean) => [..."abcdefghijkl"].map((seed) => {
      const { engine } = setup(quiet(books(rename ? "old" : name), asks("old"), asks(name)), holding(9000));
      let state = engine.createGame({ campaignId: "s212", seed }).value!;
      for (let i = 0; i < 2; i++) state = engine.submitAction(state, "end_week").value!;
      const old = JSON.parse(engine.serialize(state)) as GameState;
      for (const p of (old.kindState as SimulationKindState).pendingEventResponses) p.eventId = name;
      state = engine.deserialize(JSON.stringify(old)).value!;
      const [p] = (state.kindState as SimulationKindState).pendingEventResponses;
      state = engine.submitAction(state, "plan.add", respond(p!.id, "run")).value!;
      return engine.submitAction(state, "end_week").changes.find((c) => c.path === `checks.${name}.run`)!.value;
    });
    expect(rolls("new", true)).toEqual(rolls("new", false));
  });

  it("S214.10 replays a campaign without corrections as it was recorded: one answer settles both", () => {
    const { engine } = setupExactly([quiet(books("theft", "theft"), theft("theft")), holding(5000)]);
    let state = engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
    const steps: [string, Record<string, string>?][] = [["end_week"], ["end_week"], ["plan.add", respond("pending-theft-2")], ["end_week"]];
    for (const [id, params] of steps) {
      const result = engine.submitAction(state, id, params);
      expect(result.ok).toBe(true);
      state = result.value!;
      if (id === "end_week" && state.actionLog.length === 2) {
        expect((state.kindState as SimulationKindState).pendingEventResponses.map((p) => p.id)).toEqual(["pending-theft-2", "pending-theft-2"]);
      }
    }
    expect((state.kindState as SimulationKindState).pendingEventResponses).toEqual([]);
  });
});

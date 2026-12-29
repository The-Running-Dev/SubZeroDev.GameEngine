/**
 * S214.11 — a check that is settled as the week ends is judged on how things stand then, so its
 * preview may leave out only what no state could bring (§7.16).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../core/kernel/types.js";
import type { RngHandle } from "../../core/determinism/types.js";
import type { CheckDefinition } from "./content.js";
import type { SimulationPlanning } from "./planning.js";
import { bike, type Edit, owns, play } from "./review.s212.test-support.js";
import { checkChance, type CheckDegree, possibleDegrees, rollCheck } from "./rules.js";
import type { SimulationCampaignSource } from "./source.js";
import type { SimulationKindState } from "./state.js";

type Event = SimulationCampaignSource["events"][number];
type Outcome = NonNullable<Event["choices"]>[number]["outcomes"][number];
const text = (key: string) => ({ key: `s214c.${key}`, text: key });
const CASH = "player.finances.cashCents";
const cash = (value: number) => ({ type: "money" as const, value });
/** Told apart by the cash each brings: 700 won, 7000 won outright, 11 lost, 1100 lost outright. */
const BRINGS: Record<CheckDegree, number> = { success: 700, critical: 7000, failure: -11, critical_failure: -1100 };
const by = (...degrees: CheckDegree[]): Outcome[] =>
  degrees.map((d) => ({ onDegree: [d], outcome: { effects: [], rewards: [cash(BRINGS[d])], messages: [] } }));
const either = (): Outcome[] => [
  { onDegree: ["success", "critical"], outcome: { effects: [], rewards: [cash(700)], messages: [] } },
  { onDegree: ["failure", "critical_failure"], outcome: { effects: [], rewards: [cash(-11)], messages: [] } },
];
const event = (id: string, choice: Partial<NonNullable<Event["choices"]>[number]>): Event => ({
  id, category: "crime", title: text(id), description: text(`${id}.d`), weight: 0, tags: [], conditions: { field: "calendar.currentWeek", operator: "equals", value: 1 },
  choices: [{ id: "go", labelKey: "s214c.go", outcomes: [{ outcome: { effects: [], messages: [] } }], ...choice }],
});
const books = (...ids: string[]): Event => ({
  id: "books", category: "crime", title: text("books"), description: text("books.d"), weight: 1, unique: true, tags: [],
  conditions: { field: "calendar.currentWeek", operator: "equals", value: 1 },
  automaticOutcome: { effects: [], messages: [], scheduledEvents: ids.map((eventId) => ({ eventId, inWeeks: 1 })) },
});
const cooking = (extra: Partial<CheckDefinition> = {}): CheckDefinition => ({ skill: "cooking", difficulty: 50, minimumChance: 0, maximumChance: 100, ...extra });
/** Moves the skill or need the later check reads. */
const lesson = (target: string, value: number): Event => event("lesson", {
  outcomes: [{ outcome: target.startsWith("player.needs.")
    ? { effects: [{ target, operation: "add", value, sourceId: "lesson" } as never], messages: [] }
    : { effects: [], rewards: [{ type: "skill", target, value } as never], messages: [] } }],
});
const stage = (check: CheckDefinition, outcomes: Outcome[], ...first: Event[]): Edit => (s) => {
  const ids = [...first.map((e) => e.id), "test"];
  s.events = [books(...ids), ...first, event("test", { check, outcomes })];
  s.eventEffects = "once";
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  for (const home of s.housing) home.weeklyCostCents = 0;
  s.locations[0]!.actionTypes.push("rest", "exercise");
};
type Game = ReturnType<typeof play>;
function waiting(edits: Edit[], seed?: string): Game {
  const game = play(edits, seed);
  expect(game.endWeek().ok).toBe(true);
  expect(game.endWeek().ok).toBe(true);
  return game;
}
const planning = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning;
const option = (game: Game) => planning(game).options.find((o) => o.actionType === "respond_to_event" && o.targetId === "pending-test-2")!;
const entry = (game: Game) => planning(game).entries.find((e) => e.targetId === "pending-test-2")!;
const go = (game: Game, id: string) => expect(game.plan("respond_to_event", { targetId: `pending-${id}-2`, choiceId: "go" }).ok).toBe(true);
/** The money each result listed would bring, `sure` counted into every one. */
const listed = (shown: { answer?: SimulationPlanning["options"][number]["answer"] }): number[] => {
  const { sure, results } = shown.answer!;
  const sum = (effects: typeof sure) => effects.filter((e) => e.target === CASH).reduce((n, e) => n + (e.operation === "add" ? e.value : -e.value), 0);
  return (results.length > 0 ? results.map((r) => sum(r.effects)) : [0]).map((n) => n + sum(sure)).sort((a, b) => a - b);
};
const settled = (game: Game) => {
  expect(game.endWeek().ok).toBe(true);
  return {
    degree: game.week.find((c) => c.path === "checks.test.go")!.value as CheckDegree,
    money: game.week.filter((c) => c.path === CASH && c.reason.startsWith("reward_")).reduce((n, c) => n + (c.value as number) - (c.previous as number), 0),
  };
};

const LEARNS = cooking({ difficulty: 100 });
const FRETS: CheckDefinition = { difficulty: -200, minimumChance: 0, maximumChance: 100, modifiers: [{ source: "need", key: "stress", weight: -5 }] };
const SEEDS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];

describe("S214.11 — a check settled as the week ends", () => {
  it.each<[string, CheckDefinition, Event, number, CheckDegree, number]>([
    ["0% until an earlier answer teaches the skill", LEARNS, lesson("cooking", 100), 0, "success", 700],
    ["100% until an earlier answer adds stress", FRETS, lesson("player.needs.stress", 100), 100, "failure", -11],
  ])("lists both results of a chance that is %s", (_name, check, first, chance, degree, money) => {
    const game = waiting([stage(check, either(), first)]);
    expect(option(game)).toMatchObject({ successChance: chance, chanceMayChange: true });
    go(game, "lesson");
    go(game, "test");
    expect(entry(game)).toMatchObject({ successChance: chance, chanceMayChange: true });
    expect(entry(game).answer).toMatchObject({ sure: [], results: [{ result: "success" }, { result: "failure" }] });
    expect(settled(game)).toEqual({ degree, money });
  });

  it("lists both where a later entry in the plan moves the chance off 0%", () => {
    // 50 + 50 - stress x 5: nothing at 20, and a chance once exercise has taken some of it.
    const degrees = new Set<CheckDegree>();
    for (const seed of SEEDS) {
      const game = waiting([stage({ ...FRETS, difficulty: 0 }, either()), (s) => { s.exerciseNeedDeltas = { stress: -8 }; }], seed);
      const save = JSON.parse(game.engine.serialize(game.state)) as GameState;
      (save.kindState as SimulationKindState).player.needs.stress = 20;
      let state = game.engine.deserialize(JSON.stringify(save)).value!;
      const add = (params: Record<string, string>) => {
        const result = game.engine.submitAction(state, "plan.add", params);
        expect(result.ok).toBe(true);
        state = result.value!;
      };
      const planned = () => (game.engine.view(state, "player").kindView as { planning: SimulationPlanning }).planning.entries[0]!;
      add({ actionType: "respond_to_event", targetId: "pending-test-2", choiceId: "go" });
      add({ actionType: "exercise" });
      add({ actionType: "exercise" });
      expect(planned()).toMatchObject({ successChance: 0, chanceMayChange: true });
      expect(listed(planned())).toEqual([-11, 700]);
      degrees.add(game.engine.submitAction(state, "end_week").changes.find((c) => c.path === "checks.test.go")!.value as CheckDegree);
    }
    expect([...degrees].sort()).toEqual(["failure", "success"]);
  });

  it.each<[string, CheckDefinition, number, number]>([
    ["nothing it reads, at 0%", { difficulty: 200, minimumChance: 0, maximumChance: 100 }, 0, -11],
    ["nothing it reads, at 100%", { difficulty: -200, minimumChance: 0, maximumChance: 100 }, 100, 700],
    ["bounds that meet at 0", cooking({ maximumChance: 0 }), 0, -11],
    ["bounds that meet at 100", cooking({ minimumChance: 100 }), 100, 700],
    ["only a modifier of no weight", { difficulty: 200, minimumChance: 0, maximumChance: 100, modifiers: [{ source: "need", key: "stress", weight: 0 }] }, 0, -11],
  ])("still promises a result where the check has %s", (_name, check, chance, money) => {
    const game = waiting([stage(check, either(), lesson("cooking", 100))]);
    go(game, "lesson");
    go(game, "test");
    expect(entry(game).successChance).toBe(chance);
    expect(entry(game)).not.toHaveProperty("chanceMayChange");
    expect(entry(game).answer!.results).toEqual([]);
    expect(listed(entry(game))).toEqual([money]);
    expect(settled(game).money).toBe(money);
  });

  it("keeps what every result shares as certain", () => {
    const shared = either().map((o) => ({ ...o, outcome: { ...o.outcome, rewards: [cash(5), ...o.outcome.rewards!] } }));
    const game = waiting([stage(LEARNS, shared, lesson("cooking", 100))]);
    expect(option(game).answer!.sure).toEqual([{ kind: "gain", target: CASH, operation: "add", value: 5 }]);
    expect(listed(option(game))).toEqual([-6, 705]);
  });

  const margins = { criticalSuccessMargin: 40, criticalFailureMargin: 40 };
  it.each<[string, CheckDefinition, CheckDegree[]]>([
    ["odds that may move", cooking(margins), ["critical_failure", "failure", "success", "critical"]],
    ["a fixed 100%, which a margin still grades", cooking({ ...margins, minimumChance: 100 }), ["success", "critical"]],
    ["a fixed 0%, which a margin still grades", cooking({ ...margins, maximumChance: 0 }), ["critical_failure", "failure"]],
    ["a fixed 30%, too low to win outright", cooking({ ...margins, minimumChance: 30, maximumChance: 30 }), ["critical_failure", "failure", "success"]],
    ["a fixed 70%, too high to lose outright", cooking({ ...margins, minimumChance: 70, maximumChance: 70 }), ["failure", "success", "critical"]],
  ])("lists every degree open to %s, and the week settles on one of them", (_name, check, degrees) => {
    const expected = degrees.map((d) => BRINGS[d]).sort((a, b) => a - b);
    for (const seed of SEEDS) {
      const game = waiting([stage(check, by("success", "critical", "failure", "critical_failure"))], seed);
      expect(listed(option(game))).toEqual(expected);
      go(game, "test");
      const { degree, money } = settled(game);
      expect(degrees).toContain(degree);
      expect(money).toBe(BRINGS[degree]);
    }
  });

  it("leaves out only the degrees no chance and no roll can give", () => {
    const { kind } = play();
    const bounds = [-20, 0, 1, 5, 30, 50, 95, 99, 100, 130];
    const margins = [undefined, 0, 1, 2, 40, 99, 100];
    const rolled = (check: CheckDefinition, roll: number) => rollCheck(kind, check, { nextPercent: () => roll } as RngHandle);
    let compared = 0;
    for (const minimumChance of bounds) for (const maximumChance of bounds) for (const well of margins) for (const badly of margins) {
      const graded = { ...(well !== undefined ? { criticalSuccessMargin: well } : {}), ...(badly !== undefined ? { criticalFailureMargin: badly } : {}) };
      const real = new Set<CheckDegree>();
      // Every chance between the bounds, given as a check that reads nothing, against every roll.
      const least = Math.min(minimumChance, maximumChance);
      for (let chance = least; chance <= maximumChance; chance += 1) {
        for (let roll = 1; roll <= 100; roll += 1) real.add(rolled({ difficulty: 0, minimumChance: chance, maximumChance: chance, ...graded }, roll));
      }
      const open = possibleDegrees(kind, cooking({ minimumChance, maximumChance, ...graded }));
      expect([...open].sort(), JSON.stringify({ minimumChance, maximumChance, ...graded })).toEqual([...real].sort());
      compared += 1;
    }
    expect(compared).toBe(4900);
  }, 30_000);

  const { kind } = play();
  const fixedAt = (chance: number, well?: number, badly?: number): CheckDefinition => ({
    difficulty: 50, minimumChance: chance, maximumChance: chance,
    ...(well !== undefined ? { criticalSuccessMargin: well } : {}), ...(badly !== undefined ? { criticalFailureMargin: badly } : {}),
  });

  /** Every degree `rollCheck` gives over all hundred rolls of one chance. */
  const atChance = new Map<string, Set<CheckDegree>>();
  const graded = (chance: number, well?: number, badly?: number): Set<CheckDegree> => {
    const key = `${chance}/${well}/${badly}`;
    const known = atChance.get(key) ?? new Set(Array.from({ length: 100 }, (_, i) =>
      rollCheck(kind, fixedAt(chance, well, badly), { nextPercent: () => i + 1 } as RngHandle)));
    atChance.set(key, known);
    return known;
  };

  it.each<[number, number | undefined, number | undefined, CheckDegree[]]>([
    [99.5, undefined, 0.25, ["success", "critical_failure"]],
    [1.5, 0.25, undefined, ["critical", "failure"]],
    [30.5, 0.1, 0.1, ["critical", "critical_failure"]],
    [30.5, 0.5, 0.5, ["critical", "critical_failure"]],
    [30.5, 0.6, 0.6, ["success", "critical", "failure", "critical_failure"]],
    [0.5, undefined, undefined, ["failure"]],
    [0.5, 0.1, 0.6, ["failure", "critical_failure"]],
    [99.5, undefined, undefined, ["success", "failure"]],
    [100.5, 0.6, 0.1, ["success", "critical"]],
    [-0.5, 0.1, 1.5, ["critical_failure"]],
  ])("grades a fixed %s with margins of %s and %s as the roll does", (chance, well, badly, degrees) => {
    const check = fixedAt(chance, well, badly);
    expect([...graded(chance, well, badly)].sort()).toEqual([...degrees].sort());
    expect(possibleDegrees(kind, check)).toEqual(degrees);
  });

  it("leaves out only impossible degrees where bounds and margins are not whole", () => {
    const bounds = [-0.5, 0, 0.5, 1, 1.5, 30.2, 30.8, 31, 98.5, 99, 99.5, 100, 100.5];
    const margins = [undefined, 0, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 69.5, 99.5];
    const wrong: string[] = [];
    let compared = 0;
    for (const minimumChance of bounds) for (const maximumChance of bounds) {
      // The chances the engine itself comes to between these bounds, whatever the check reads.
      const chances = new Set(Array.from({ length: 301 }, (_, i) => checkChance(kind, { difficulty: i - 100, minimumChance, maximumChance })));
      for (const well of margins) for (const badly of margins) {
        const real = new Set([...chances].flatMap((chance) => [...graded(chance, well, badly)]));
        const open = possibleDegrees(kind, cooking({ ...fixedAt(0, well, badly), minimumChance, maximumChance }));
        if (open.length !== real.size || !open.every((degree) => real.has(degree))) wrong.push(JSON.stringify({ minimumChance, maximumChance, well, badly, open }));
        compared += 1;
      }
    }
    expect(wrong).toEqual([]);
    expect(compared).toBe(16_900);
  });

  it.each<[string, CheckDefinition, CheckDegree[]]>([
    ["99.5 with a margin of 0.25", fixedAt(99.5, undefined, 0.25), ["critical_failure", "success"]],
    ["1.5 with a margin of 0.25", fixedAt(1.5, 0.25), ["critical", "failure"]],
    ["30.5 with margins of 0.1", fixedAt(30.5, 0.1, 0.1), ["critical_failure", "critical"]],
  ])("shows no effect of a degree that cannot come at %s, before or after a save", (_name, check, degrees) => {
    const money = degrees.map((d) => BRINGS[d]).sort((a, b) => a - b);
    for (const seed of SEEDS) {
      const game = waiting([stage(check, by("success", "critical", "failure", "critical_failure"))], seed);
      expect(listed(option(game))).toEqual(money);
      go(game, "test");
      const saved = game.engine.serialize(game.state);
      const reloaded = game.engine.deserialize(saved).value!;
      expect((game.engine.view(reloaded, "player").kindView as { planning: SimulationPlanning }).planning).toEqual(planning(game));
      const again = game.engine.serialize(game.engine.submitAction(reloaded, "end_week").value!);
      const { degree, money: moved } = settled(game);
      expect(game.engine.serialize(game.state)).toBe(again);
      expect(degrees).toContain(degree);
      expect(moved).toBe(BRINGS[degree]);
    }
  });

  it.each([[0.5, 0], [1.5, 1], [30, 30], [99.5, 99], [100.5, 100], [-0.5, 0], [130, 100]])(
    "states the rolls that pass, for an answer, an application and upkeep held to %s", (held, chance) => {
      const check = fixedAt(held);
      let passes = 0;
      for (let roll = 1; roll <= 100; roll += 1) passes += rollCheck(kind, check, { nextPercent: () => roll } as RngHandle) === "success" ? 1 : 0;
      expect(passes).toBe(chance);
      expect(option(waiting([stage(check, either())])).successChance).toBe(chance);
      const rule = { intervalWeeks: 1, costCents: 0, timeCost: 1, conditionLossIfSkipped: 0, breakageChanceAtZeroCondition: 0, skillCheck: check };
      const game = play([(s) => { s.jobs[0]!.hiringCheck = check; }, bike({ maintenanceRules: [rule] }), owns]);
      game.plan("search_for_work");
      for (const type of ["apply_for_job", "maintain_item"]) {
        expect(planning(game).options.find((o) => o.actionType === type && o.successChance !== undefined)!.successChance, type).toBe(chance);
      }
    });

  it.each([[0.5, 0], [1, 0], [1.5, 1], [50, 49], [50.5, 50], [100.5, 100]])("states the rolls that win a raise with charisma at %s", (charisma, chance) => {
    const game = play([(s) => { s.locations[0]!.actionTypes.push("negotiate_job_terms"); }]).hire();
    const save = JSON.parse(game.engine.serialize(game.state)) as GameState;
    (save.kindState as SimulationKindState).player.attributes.charisma = charisma;
    const state = game.engine.deserialize(JSON.stringify(save)).value!;
    const { options } = (game.engine.view(state, "player").kindView as { planning: SimulationPlanning }).planning;
    expect(options.find((o) => o.actionType === "negotiate_job_terms")!.successChance).toBe(chance);
  });

  it("says a job application's odds may move, and an item's upkeep's do not", () => {
    const hiring: Edit = (s) => { s.jobs[0]!.hiringCheck = LEARNS; };
    const rule = { intervalWeeks: 1, costCents: 0, timeCost: 1, conditionLossIfSkipped: 0, breakageChanceAtZeroCondition: 0, skillCheck: LEARNS };
    const game = play([hiring, bike({ maintenanceRules: [rule] }), owns]);
    game.plan("search_for_work");
    const found = (type: string) => planning(game).options.find((o) => o.actionType === type && o.successChance !== undefined);
    expect(found("apply_for_job")).toMatchObject({ targetId: "job-cashier", successChance: 0, chanceMayChange: true });
    expect(found("maintain_item")!.successChance).toBe(0);
    expect(found("maintain_item")).not.toHaveProperty("chanceMayChange");
  });

  it("changes nothing by looking, and the game is the same looked at or not, saved or not", () => {
    const run = (looking: boolean): string => {
      const game = waiting([stage(cooking({ difficulty: 0 }), either(), lesson("cooking", 10))]);
      go(game, "lesson");
      go(game, "test");
      const before = game.engine.serialize(game.state);
      if (looking) {
        const first = planning(game);
        expect(planning(game)).toEqual(first);
        expect(game.engine.serialize(game.state)).toBe(before);
      }
      const state = looking ? game.engine.deserialize(before).value! : game.state;
      return game.engine.serialize(game.engine.submitAction(state, "end_week").value!);
    };
    expect(run(true)).toBe(run(false));
  });
});

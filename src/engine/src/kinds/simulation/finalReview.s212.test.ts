/**
 * S212 — the findings of the final review: one credential rule for every source, a forecast that
 * keeps "unusable" apart from "broken", and reachability that needs `travel`.
 */
import { describe, it, expect } from "vitest";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { planResult, planningFor } from "./planning.js";
import type { SimulationKindState } from "./state.js";
import { KINDS, base, bike, build, owns, play, projection, type Edit } from "./review.s212.test-support.js";

const COURSE = "course-bookkeeping";

describe("final review: credentials from a completed course and from rewards", () => {
  type Level = "certificate" | "diploma" | "degree";
  type Source = "opportunity" | "project" | "event" | "goal";
  const awarded = { exists: { collection: "player.education.credentials", where: { field: "courseId", operator: "equals" as const, value: COURSE } } };
  const reward = (value: Level) => [{ type: "credential" as const, target: COURSE, value }];

  /** The opportunity and the project pay out while the plan runs, before the course completes; the
   *  event and the goal wait for its credential, so they pay out after it in the same week. */
  const place: Record<Source, (level: Level) => Edit> = {
    opportunity: (level) => (s) => {
      s.opportunities = [{
        id: "gift", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.gift", text: "Gift" }, description: { key: "s212.gift.d", text: "A gift." },
        durationWeeks: 20, weight: 1, contested: false, tags: [], acceptRewards: reward(level),
      }];
      s.locations[0]!.actionTypes.push("accept_opportunity");
    },
    project: (level) => (s) => {
      s.projects = [{
        id: "p", name: { key: "s212.p", text: "P" }, description: { key: "s212.p.d", text: "P." }, requirements: [],
        startCostCents: 0, requiredUnits: 1, weeklyTimeCost: 1, rewards: reward(level), tags: [],
      }];
      s.locations[0]!.actionTypes.push("start_project", "work_on_project");
    },
    event: (level) => (s) => {
      s.events = [{
        id: "graduation", category: "test", title: { key: "s212.g", text: "G" }, description: { key: "s212.g.d", text: "G." }, weight: 1, unique: true,
        conditions: awarded, tags: [], automaticOutcome: { effects: [], messages: [], rewards: reward(level) },
      }];
    },
    goal: (level) => (s) => {
      s.goals = [...s.goals, { ...structuredClone(s.goals[0]!), id: "goal-learned", conditions: awarded, rewards: reward(level) }];
      delete s.goals[1]!.requiredDurationWeeks;
      delete s.goals[1]!.failureConditions;
      s.scenarios[0]!.goalIds = [...s.scenarios[0]!.goalIds, "goal-learned"];
    },
  };
  const course: Edit = (s) => {
    Object.assign(s.courses[0]!, { durationWeeks: 1, awardsCredential: "certificate", rewards: [] });
    s.courses[0]!.failureRules = { ...s.courses[0]!.failureRules, minimumStudyUnitsPerWeek: 0, minimumAttendanceRatio: 0, maximumMissedSessions: 9 };
  };

  /** Everything ready, the course completes and each source pays out in one week. */
  function graduate(sources: Partial<Record<Source, Level>>, ...edits: Edit[]) {
    const game = play([course, ...Object.entries(sources).map(([source, level]) => place[source as Source](level)), ...edits]);
    for (let week = 0; sources.opportunity && game.kind.activeOpportunities.length === 0 && week < 20; week += 1) game.endWeek();
    if (sources.project) game.plan("start_project", { targetId: "p" });
    expect(game.plan("enroll_course", { targetId: COURSE }).ok).toBe(true);
    game.endWeek();
    expect(game.kind.player.education.credentials).toEqual([]);
    if (sources.opportunity) expect(game.plan("accept_opportunity", { targetId: game.kind.activeOpportunities[0]!.id }).ok).toBe(true);
    if (sources.project) expect(game.plan("work_on_project", { targetId: game.kind.player.projects[0]!.instanceId }).ok).toBe(true);
    const week = game.kind.calendar.currentWeek;
    game.endWeek();
    const { credentials, completedCourseIds } = game.kind.player.education;
    expect(completedCourseIds).toEqual([COURSE]);
    if (sources.event) expect(game.kind.world.firedUniqueEvents).toEqual(["graduation"]);
    if (sources.goal) expect(game.kind.goals.find((g) => g.definitionId === "goal-learned")!.status).toBe("completed");
    const announced = game.week.filter((c) => c.path === "player.education.credentials").map((c) => c.value);
    expect(announced).toEqual(credentials.map((c) => c.id));
    expect(credentials.every((c) => c.awardedWeek === week && c.courseId === COURSE)).toBe(true);
    return { credentials, plain: `${COURSE}-credential-${week}`, save: game.engine.serialize(game.state) };
  }

  const sources: Source[] = ["opportunity", "project", "event", "goal"];
  it.each(sources)("%s: the level the course awards is awarded once", (source) => {
    const { credentials, plain } = graduate({ [source]: "certificate" });
    expect(credentials.map((c) => [c.id, c.level])).toEqual([[plain, "certificate"]]);
  });

  it.each(sources)("%s: another level is kept, with its own id", (source) => {
    const { credentials, plain } = graduate({ [source]: "diploma" });
    expect(credentials.map((c) => c.id)).toEqual([plain, `${plain}-1`]);
    const before = source === "opportunity" || source === "project";
    expect(credentials.map((c) => c.level)).toEqual(before ? ["diploma", "certificate"] : ["certificate", "diploma"]);
  });

  it("holds with every source at once, and replays to the same save", () => {
    const all = { opportunity: "diploma", project: "certificate", event: "diploma", goal: "degree" } as const;
    const { credentials, save } = graduate(all);
    expect(credentials.map((c) => c.level).sort()).toEqual(["certificate", "degree", "diploma"]);
    expect(new Set(credentials.map((c) => c.id)).size).toBe(3);
    expect(graduate(all).save).toBe(save);
  });

  it("without rewards all, completion alone awards, under the id it always had", () => {
    const { credentials, plain } = graduate({ project: "diploma", goal: "diploma" }, (s) => { delete s.rewards; });
    expect(credentials.map((c) => [c.id, c.level])).toEqual([[plain, "certificate"]]);
  });
});

describe("final review: a worn-out item is unusable, not broken", () => {
  const TRANSPORT = 700;
  const van: Edit[] = [
    bike({
      tags: ["vehicle"], weeklyCostCents: 200,
      effects: [{ target: "player.attributes.charisma", operation: "add", value: 5, sourceId: "item-bike" }],
      maintenanceRules: [{ intervalWeeks: 2, costCents: 100, timeCost: 1, conditionLossIfSkipped: 50, breakageChanceAtZeroCondition: 100 }],
    }),
    owns,
    (s) => {
      s.housing[0]!.transportCents = TRANSPORT;
      s.goals[0]!.conditions = { field: "calendar.currentWeek", operator: "less_than", value: 0 };
      delete s.goals[0]!.failureConditions;
    },
  ];
  /** What the week made of the item, read from what it charged and applied. */
  function lived(game: ReturnType<typeof play>, before: SimulationKindState) {
    const charged = (reason: string) => game.week.filter((c) => c.reason === reason).reduce((sum, c) => sum + (c.value as number), 0);
    const { weeklyCostCents, utilitiesCents } = before.player.housing;
    return {
      transport: charged("rent_charged") - weeklyCostCents - utilitiesCents,
      running: charged("item_cost_charged"),
      effect: game.kind.activeEffects.some((e) => e.sourceKind === "item"),
    };
  }
  const WORKS = { transport: 0, running: 200, effect: true };
  const IDLE = { transport: TRANSPORT, running: 0, effect: false };

  it("matches each week as it wears out, stays out, is repaired and is serviced", () => {
    const game = play(van);
    const id = game.kind.player.inventory[0]!.instanceId;
    // Each week: the action planned, then the condition and use of the item the week leaves.
    const weeks: [string | undefined, number, typeof WORKS][] = [
      [undefined, 100, WORKS], [undefined, 50, WORKS], [undefined, 0, IDLE], [undefined, 0, IDLE],
      ["repair_item", 50, WORKS], ["maintain_item", 50, WORKS], [undefined, 0, IDLE], ["repair_item", 50, WORKS],
    ];
    for (const [index, [action, condition, use]] of weeks.entries()) {
      if (action) expect(game.plan(action, { targetId: id }).ok, `week ${index}`).toBe(true);
      const before = game.kind;
      const planned = planResult(before, "player", projection(game)).state.player.inventory[0]!;
      const forecast = planningFor(before, "player", projection(game)).forecast!;
      game.endWeek();
      const item = game.kind.player.inventory[0]!;
      const actual = lived(game, before);
      expect([item.condition, actual], `week ${index}`).toEqual([condition, use]);
      expect(forecast.wear, `week ${index}`).toEqual(item.condition === planned.condition ? [] : [
        { instanceId: id, condition: item.condition, unusable: !actual.effect, broken: item.broken },
      ]);
      expect(forecast.runningCostCents).toBe(actual.running);
      expect(forecast.housingChargeCents).toBe(before.player.housing.weeklyCostCents + before.player.housing.utilitiesCents + actual.transport);
      expect(forecast.cashCents).toBe(game.kind.player.finances.cashCents);
      // Breakage is certain at zero condition in this content, and still never happens.
      expect(item.broken).toBe(false);
    }
  });

  it("lists an item a course grants and the same week wears out", () => {
    const [vehicle, , housing] = van as [Edit, Edit, Edit];
    const game = play([vehicle, housing, (s) => {
      s.items[0]!.maintenanceRules![0] = { ...s.items[0]!.maintenanceRules![0]!, intervalWeeks: 1, conditionLossIfSkipped: 100 };
      Object.assign(s.courses[0]!, { durationWeeks: 1, rewards: [{ type: "item", target: "item-bike" }] });
      s.courses[0]!.failureRules = { ...s.courses[0]!.failureRules, minimumStudyUnitsPerWeek: 0, minimumAttendanceRatio: 0, maximumMissedSessions: 9 };
    }]);
    game.plan("enroll_course", { targetId: COURSE });
    game.endWeek();
    const { wear } = planningFor(game.kind, "player", projection(game)).forecast!;
    game.endWeek();
    const [item] = game.kind.player.inventory;
    expect(item!.condition).toBe(0);
    expect(wear).toEqual([{ instanceId: item!.instanceId, condition: 0, unusable: true, broken: false }]);
  });

  it("reports a stored breakage as stored, while the item still works", () => {
    const game = play(van);
    game.endWeek();
    const from = game.kind;
    const kindState = { ...from, player: { ...from.player, inventory: from.player.inventory.map((i) => ({ ...i, broken: true })) } };
    const { wear } = planningFor(kindState, "player", projection(game)).forecast!;
    const ended = game.engine.submitAction({ ...game.state, kindState }, "end_week").value!.kindState as SimulationKindState;
    const item = ended.player.inventory[0]!;
    expect(ended.activeEffects.some((e) => e.sourceKind === "item")).toBe(true);
    expect(wear).toEqual([{ instanceId: item.instanceId, condition: 50, unusable: false, broken: item.broken }]);
    expect(item.broken).toBe(true);
  });
});

describe("final review: a place is reachable only by travelling to it", () => {
  type Place = { connections: string[]; actionTypes: string[] };
  /** Content the validator calls unreachable, with home → street → mall laid out as given. */
  const unreachable = (places: Record<string, Place>, ...edits: Edit[]): string[] => {
    const laid: Edit = (s) => {
      s.housing = [...s.housing, { ...structuredClone(s.housing[0]!), id: "housing-other" }];
      const home = s.locations[0]!;
      s.locations = Object.entries(places).map(([id, p]) => ({ ...structuredClone(home), id, ...p } as never));
    };
    const result = buildValidatedContentRegistry([build("1.0.0", [base, bike(), laid, ...edits])], KINDS);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.warnings.filter((w) => w.code === "unreachable_content").map((w) => w.path!)
      .filter((path) => path === "housing-other" || path === "item-bike").sort();
  };
  const town = (home: string[], street: string[], mall: string[], joined = true): Record<string, Place> => ({
    home: { connections: ["street"], actionTypes: home },
    street: { connections: joined ? ["mall"] : [], actionTypes: street },
    mall: { connections: [], actionTypes: mall },
  });
  const BOTH = ["housing-other", "item-bike"];

  it.each<[string, Record<string, Place>, string[]]>([
    ["travel permitted all the way", town(["travel"], ["travel"], ["shop", "move_housing"]), []],
    ["travel not permitted at the start", town(["rest"], ["travel"], ["shop", "move_housing"]), BOTH],
    ["travel not permitted at a later departure", town(["travel"], ["rest"], ["shop", "move_housing"]), BOTH],
    ["travel permitted only where the journey ends", town(["rest"], ["rest"], ["travel", "shop", "move_housing"]), BOTH],
    ["no connection", town(["travel"], ["travel"], ["shop", "move_housing"], false), BOTH],
    ["both at the start, with nowhere to go", town(["shop", "move_housing"], [], []), []],
    ["one stop away", town(["travel"], ["shop", "move_housing"], []), []],
    ["only shop in reach", town(["travel"], ["shop"], ["move_housing"]), ["housing-other"]],
    ["only move_housing in reach", town(["travel"], ["move_housing"], ["shop"]), ["item-bike"]],
  ])("%s", (_name, places, expected) => {
    expect(unreachable(places)).toEqual(expected);
  });

  it("counts an item a reward grants, only where rewards are granted", () => {
    const granted: Edit = (s) => { s.goals[0]!.rewards = [{ type: "item", target: "item-bike" }]; };
    const nowhere = town(["rest"], [], []);
    expect(unreachable(nowhere, granted)).toEqual(["housing-other"]);
    expect(unreachable(nowhere, granted, (s) => { delete s.rewards; })).toEqual(BOTH);
  });
});

/**
 * S212 — one reproduction per finding of the independent review of the week rules.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, GameState, KindRegistry, ProjectionContext } from "../../core/kernel/types.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import { buildCampaign } from "../../core/registry/build.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { TextClient } from "../../clients/text/client.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { simulationKind } from "./kind.js";
import { legacyPromotion, legacyWeek } from "./legacyPromotion.test-support.js";
import { buildSimulationCampaign, type SimulationCampaignSource } from "./source.js";
import { planningFor, type SimulationPlanning } from "./planning.js";
import { runStartOfWeek } from "./startOfWeek.js";
import type { Modifier, SimulationKindState } from "./state.js";
import type { SimulationCampaign } from "./campaign.js";
import { applySimulationMigration } from "./migration.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

function build(version: string, edits: readonly Edit[]) {
  const source = structuredClone(stableLifeSource);
  for (const edit of edits) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  return buildCampaign(
    { id: "s212", kindId: "simulation", version, titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  ).value!;
}

const setup = (...edits: Edit[]) => setupExactly([base, ...edits]);

/** Without `base`, so with none of the S212 fields. */
function setupExactly(edits: readonly Edit[]) {
  const result = buildValidatedContentRegistry([build("1.0.0", edits)], KINDS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const registry = result.value!;
  const engine = createEngine({ kinds: KINDS, registry, ids: { newGameId: () => "game", newSeed: () => "seed" } });
  return { engine, registry };
}

/** Job A (`job-cashier`) pays 20000 for 6 units; job B (`job-accountant`) pays 30000 for 8. */
const base: Edit = (s) => {
  s.jobs[0]!.compensation = { baseWeeklyPayCents: 20000 };
  s.jobs[1]!.compensation = { baseWeeklyPayCents: 30000 };
  s.jobs[1]!.schedule = { weeklyTimeCost: 8, flexibility: 50 };
  s.jobs[1]!.requirements = [];
  s.scenarios[0]!.startingCashCents = 1_000_000;
  s.corrections = "apply";
  s.minimumFreeTimeUnits = 3;
  s.rentShortfall = "arrears";
  s.planValidation = "strict";
  s.checks = "roll";
  s.rewards = "all";
  s.employmentRules = { commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true };
};

function play(edits: Edit[] = [], seed = "seed") {
  const { engine, registry } = setup(...edits);
  let state: GameState = engine.createGame({ campaignId: "s212", seed }).value!;
  let weekChanges: StateChange[] = [];
  const game = {
    engine,
    registry,
    get state() { return state; },
    get kind() { return state.kindState as SimulationKindState; },
    get job() { return game.kind.player.career.currentEmployment?.jobId; },
    get week() { return weekChanges; },
    act(actionId: string, params?: ActionParams) {
      const result = engine.submitAction(state, actionId, params);
      if (result.ok && result.value) state = result.value;
      return result;
    },
    plan(actionType: string, extra: Record<string, string | number> = {}) {
      return game.act("plan.add", { actionType, ...extra });
    },
    endWeek() {
      const result = game.act("end_week");
      weekChanges = result.changes;
      return result;
    },
    apply(jobId: string) {
      game.plan("search_for_work");
      return game.plan("apply_for_job", { targetId: jobId });
    },
    hire(jobId = "job-cashier") {
      game.apply(jobId);
      game.endWeek();
      game.endWeek();
      return game;
    },
    wages: () => weekChanges.filter((c) => c.reason === "wage_payment").map((c) => c.value),
    severance: () => weekChanges.filter((c) => c.reason === "severance_paid").map((c) => c.value),
  };
  return game;
}


const bike = (extra: Record<string, unknown> = {}): Edit => (s) => {
  s.items = [{
    id: "item-bike", name: { key: "s212.bike", text: "Bike" }, description: { key: "s212.bike.d", text: "A bike." },
    category: "transport", purchasePriceCents: 1000, baseResaleValueCents: 0, weeklyCostCents: 200, effects: [], stacking: "stack",
    requirements: [], tags: [], ...extra,
  }];
  s.locations[0]!.actionTypes.push("shop", "maintain_item", "repair_item", "accept_opportunity");
};
const owns: Edit = (s) => { s.scenarios[0]!.startingInventory = [{ definitionId: "item-bike", quantity: 1 }]; };
const broke: Edit = (s) => { s.scenarios[0]!.startingCashCents = 0; };
const exhausted: Edit = (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 7 }]; };
const fullTime: Edit = (s) => { s.jobs[0]!.schedule = { weeklyTimeCost: 10, flexibility: 50 }; };

async function planningOf(edits: Edit[], actions: Record<string, string | number>[]): Promise<SimulationPlanning> {
  const { engine, registry } = setup(...edits);
  const client = new TextClient(createInMemorySessionStore({ engine, registry }));
  const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
  for (const params of actions) await client.submitAction(session, "plan.add", params);
  return ((await client.getScene(session)).value.view!.kindView as { planning: SimulationPlanning }).planning;
}

/** The context the projection gives `planningFor`, for a game already under way. */
const projection = (game: ReturnType<typeof play>): ProjectionContext => ({
  campaign: game.registry.campaigns.get("s212")!, engineRef: (key: string) => key,
  derive: () => ({ nextPercent: () => 1 }),
}) as never;

describe("review: employment commitment", () => {
  it("a job whose hours could not be committed cannot be worked for free", () => {
    const game = play([fullTime, (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 7 }]; }]).hire();
    expect(game.plan("work").errors[0]?.code).toBe("time_not_committed");
    expect(game.plan("work_overtime").errors[0]?.code).toBe("time_not_committed");
    game.endWeek();
    expect(game.wages()).toEqual([]);
  });

  it("E18: a passed threshold leaves the minimum free time", () => {
    const game = play([fullTime, exhausted]).hire();
    const { totalTimeUnits, committedTimeUnits } = game.kind.calendar;
    expect(totalTimeUnits - committedTimeUnits).toBeGreaterThanOrEqual(3);
  });
});

describe("second review: chances on the plan", () => {
  it("shows an application's chance on its entry, without making later entries conditional", async () => {
    const checked: Edit = (s) => { s.jobs[0]!.hiringCheck = { attribute: "discipline", difficulty: 50 }; };
    const { entries } = await planningOf([checked], [
      { actionType: "search_for_work" }, { actionType: "apply_for_job", targetId: "job-cashier" }, { actionType: "rest" },
    ]);
    expect(entries.map((e) => [e.successChance, e.certainty])).toEqual([[undefined, "guaranteed"], [50, "guaranteed"], [undefined, "guaranteed"]]);
  });
});

describe("review: goal progress", () => {
  const goal: Edit = (s) => {
    s.goals[0]!.conditions = { all: [
      { field: "player.finances.cashCents", operator: "greater_or_equal", value: 2_000_000 },
      { field: "player.finances.debtCents", operator: "equals", value: 0 },
    ] };
  };
  const notesOf = async (edits: Edit[]) => {
    const { engine, registry } = setup(...edits);
    const client = new TextClient(createInMemorySessionStore({ engine, registry }));
    const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
    const view = (await client.getScene(session)).value.view!.kindView as { goals: { progressNotes: unknown[] }[] };
    const stored = (engine.createGame({ campaignId: "s212", seed: "seed" }).value!.kindState as SimulationKindState).goals[0]!.progressNotes;
    return { notes: view.goals[0]!.progressNotes, stored };
  };

  it("shows one note per clause, without storing any", async () => {
    expect(await notesOf([goal])).toEqual({ stored: [], notes: [
      { conditionIndex: 0, satisfied: false, currentValue: 1_000_000, targetValue: 2_000_000 },
      { conditionIndex: 1, satisfied: true, currentValue: 0, targetValue: 0 },
    ] });
  });

  it("is unchanged for a campaign without corrections", async () => {
    expect((await notesOf([goal, (s) => { delete s.corrections; }])).notes).toEqual([]);
  });
});

describe("review: a withdrawn goal", () => {
  const winnable: Edit = (s) => {
    s.goals[0]!.conditions = { field: "player.finances.cashCents", operator: "greater_or_equal", value: 0 };
    delete s.goals[0]!.requiredDurationWeeks;
    delete s.goals[0]!.failureConditions;
  };
  const withdrawn: Edit = (s) => {
    s.goals = [...s.goals, { ...structuredClone(s.goals[0]!), id: "goal-withdrawn" }];
    s.scenarios[0]!.goalIds = [...s.scenarios[0]!.goalIds, "goal-withdrawn"];
  };

  it("leaves a migrated save, which can then be won on the goals that remain", () => {
    const old = play([winnable, withdrawn]);
    const next = setup(winnable);
    const content = next.registry.campaigns.get("s212")!.content as SimulationCampaign;
    const migrated = applySimulationMigration(old.state.kindState, "0.1.0", content, {
      fromVersion: "0.1.0",
      steps: [{ op: "remove", domain: "goal", ids: ["goal-withdrawn"] }, { op: "require", domain: "goal" }],
    });
    expect(migrated.ok).toBe(true);
    const state = { ...old.state, kindState: migrated.value } as GameState;
    const ended = next.engine.submitAction(state, "end_week").value!;
    expect((ended.kindState as SimulationKindState).resolution?.resolution).toBe("goals_met");
  });

  it("is refused by require when left in place", () => {
    const old = play([winnable, withdrawn]);
    const content = setup(winnable).registry.campaigns.get("s212")!.content as SimulationCampaign;
    const result = applySimulationMigration(old.state.kindState, "0.1.0", content, {
      fromVersion: "0.1.0", steps: [{ op: "require", domain: "goal" }],
    });
    expect(result.ok).toBe(false);
  });
});

describe("review: stochastic dependencies", () => {
  it("marks an entry that follows a draw as conditional", async () => {
    const hired = play([(s) => { s.locations[0]!.actionTypes.push("negotiate_job_terms"); }]).hire();
    hired.plan("negotiate_job_terms");
    hired.plan("rest");
    const { planResult } = await import("./planning.js");
    const ctx = { campaign: hired.registry.campaigns.get("s212")!, derive: () => ({ nextPercent: () => 1 }) };
    const entries = planResult(hired.kind, "player", ctx as never).entries;
    expect(entries.map((e) => e.certainty)).toEqual(["guaranteed", "conditional"]);
  });
});

describe("review: forecast", () => {
  const worn: Edit[] = [bike({
    maintenanceRules: [{ intervalWeeks: 1, costCents: 0, timeCost: 1, conditionLossIfSkipped: 100, breakageChanceAtZeroCondition: 0 }],
    tags: ["vehicle"],
  }), owns];
  const commute: Edit = (s) => { s.housing[0]!.transportCents = 700; s.housing[0]!.utilitiesCents = 300; };
  const cash = (cents: number): Edit => (s) => { s.scenarios[0]!.startingCashCents = cents; };
  const interest: Edit = (s) => { s.debtInterestBasisPointsPerWeek = 1000; };
  const food: Edit = (s) => {
    s.items = [...s.items, { ...structuredClone(s.items[0]!), id: "item-bread", weeklyCostCents: 0, tags: [], maintenanceRules: [], consumable: { group: "food", needDeltas: { satiety: 5 } } }];
    s.scenarios[0]!.startingInventory = [...(s.scenarios[0]!.startingInventory ?? []), { definitionId: "item-bread", quantity: 2 }];
  };
  /** A goal met by one planned `rest`, read from the counter that action adds to, paying 5000. */
  const counted: Edit = (s) => {
    s.goals[0]!.conditions = { field: "player.counters.action_rest", operator: "greater_or_equal", value: 1 };
    delete s.goals[0]!.requiredDurationWeeks;
    delete s.goals[0]!.failureConditions;
    s.goals[0]!.rewards = [{ type: "money", value: 5000 }];
  };

  /** What the week did, read from its changes and the states around it, never from the forecast. */
  function happened(game: ReturnType<typeof play>, before: SimulationKindState) {
    const sum = (...reasons: string[]) => game.week
      .filter((c) => reasons.includes(c.reason) && c.path.startsWith("player.")).reduce((n, c) => n + (c.value as number), 0);
    const { finances, housing } = game.kind.player;
    return {
      wageCents: sum("wage_payment"),
      severanceCents: sum("severance_paid"),
      runningCostCents: sum("item_cost_charged", "running_cost_owed"),
      interestCents: sum("debt_interest"),
      cashCents: finances.cashCents,
      debtCents: finances.debtCents,
      overdueRentCents: housing.overdueRentCents,
      overdueAdded: housing.overdueRentCents - before.player.housing.overdueRentCents,
      rentPaid: sum("rent_charged"),
      nextCommittedTimeUnits: game.kind.calendar.committedTimeUnits,
      consumed: game.week.filter((c) => c.reason === "item_consumed" && c.path.startsWith("player.inventory.")).length,
    };
  }

  const cases: readonly (readonly [string, Edit[], string[], Record<string, number>])[] = [
    ["rent and a running cost", [bike(), owns], [], { housingChargeCents: 5000, runningCostCents: 200, shortfallCents: 0, lateFeeCents: 0 }],
    ["a sound vehicle waives transport", [commute, bike({ tags: ["vehicle"] }), owns], [], { housingChargeCents: 5300, runningCostCents: 200 }],
    ["a vehicle that breaks this week does not, and costs nothing to run", [commute, ...worn], [], { housingChargeCents: 6000, runningCostCents: 0 }],
    ["no cash at all", [commute, bike(), owns, broke, interest], [],
      { housingChargeCents: 6000, shortfallCents: 6000, lateFeeCents: 600, runningCostCents: 200, interestCents: 20, cashCents: 0, debtCents: 220 }],
    ["cash spent on running costs before rent", [bike(), owns, cash(1200), interest], [],
      { housingChargeCents: 5000, shortfallCents: 4000, lateFeeCents: 400, runningCostCents: 200, interestCents: 0, cashCents: 0 }],
    ["food used up", [bike(), owns, food], [], { housingChargeCents: 5000 }],
    ["a goal reward earned by a planned action's counter", [counted], ["rest"], { cashCents: 1_000_000 - 5000 + 5000 }],
  ];
  it.each(cases)("equals what the week then does: %s", async (_name, edits, actions, expected) => {
    const { forecast } = await planningOf(edits, actions.map((actionType) => ({ actionType })));
    const game = play(edits);
    for (const action of actions) game.plan(action);
    const before = game.kind;
    game.endWeek();
    const { overdueAdded, rentPaid, consumed, ...figures } = happened(game, before);
    expect(forecast).toMatchObject({ ...figures, ...expected, dismissed: false });
    expect(forecast!.shortfallCents + forecast!.lateFeeCents).toBe(overdueAdded);
    expect(forecast!.housingChargeCents - forecast!.shortfallCents).toBe(rentPaid);
    expect(forecast!.consumption.filter((c) => c.definitionId !== undefined)).toHaveLength(consumed);
  });

  it("equals what the week then does to a wage, a dismissal and its severance", async () => {
    const strictJob: Edit = (s) => {
      s.jobs[0]!.terminationRules = [{
        condition: { field: "player.career.currentEmployment.jobId", operator: "equals", value: "job-cashier" },
        warningsBeforeTermination: 0, severanceWeeks: 2, code: "no_show", messageKey: "core.reason.requirement_unmet",
      }];
    };
    const game = play([strictJob]);
    game.apply("job-cashier");
    game.endWeek();
    if (game.job === undefined) game.endWeek();
    game.plan("work");
    const { forecast } = planningFor(game.kind, "player", projection(game));
    const before = game.kind;
    game.endWeek();
    const { cashCents, debtCents, overdueRentCents, nextCommittedTimeUnits } = happened(game, before);
    expect(game.job).toBeUndefined();
    expect([game.wages(), game.severance()]).toEqual([[20000], [40000]]);
    expect(forecast).toMatchObject({ cashCents, debtCents, overdueRentCents, nextCommittedTimeUnits, wageCents: 20000, severanceCents: 40000, dismissed: true });
  });

  it("names a draw only where one is made, and what cannot fail is not one", async () => {
    const promotes = (baseChance: number): Edit => (s) => {
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 1, minimumPerformance: 0, requirements: [], contested: false, baseChance }];
    };
    const idle = await planningOf([], []);
    expect(idle.forecast!.uncertain).toEqual([]);
    for (const [chance, uncertain] of [[50, ["checks"]], [100, []]] as const) {
      const game = play([promotes(chance)]).hire();
      expect(planningFor(game.kind, "player", projection(game)).forecast!.uncertain).toEqual(uncertain);
    }
  });

  it("E19: a running cost never takes cash below zero", () => {
    const game = play([bike(), owns, broke]);
    game.endWeek();
    expect(game.kind.player.finances.cashCents).toBe(0);
    expect(game.kind.player.finances.debtCents).toBe(200);
  });

  it("shows a plan for content whose condition cannot be read, as the engine did before", () => {
    const unreadable: Edit = (s) => {
      s.jobs[1]!.requirements = [{
        type: "money", condition: { field: "player.housing.quality", operator: "greater_or_equal", value: 1 },
        failureCode: "requirement_unmet", messageKey: "core.reason.requirement_unmet",
      }];
    };
    const game = play([unreadable]);
    game.plan("search_for_work");
    game.endWeek();
    const option = planningFor(game.kind, "player", projection(game)).options.find((o) => o.targetId === "job-accountant");
    expect(option).toMatchObject({ available: false, reasonCode: "requirement_unmet" });
  });
});

describe("second review: promotion timing without any S212 field", () => {
  const recorded = JSON.parse(readFileSync(fileURLToPath(new URL("../../../fixtures/compat/d8712e7/simulation-promotion.json", import.meta.url)), "utf8")) as {
    weeks: { job: string | null; changes: StateChange[]; save: string }[];
  };
  const { engine } = setupExactly([legacyPromotion]);
  const playWeek = (from: GameState, week: number) => {
    let state = from;
    let changes: readonly StateChange[] = [];
    for (const { actionId, params } of legacyWeek(week)) {
      const result = engine.submitAction(state, actionId, params);
      state = result.value!;
      changes = result.changes;
    }
    return { state, changes };
  };

  it("replays each week to the state, changes and pay recorded before S212", () => {
    let state = engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
    for (const [index, week] of recorded.weeks.entries()) {
      const played = playWeek(state, index + 1);
      state = played.state;
      expect((state.kindState as SimulationKindState).player.career.currentEmployment?.jobId ?? null, `week ${index + 1}`).toBe(week.job);
      expect(played.changes).toEqual(week.changes);
      expect(engine.serialize(state)).toBe(week.save);
    }
  });

  it.each(recorded.weeks.map((_, index) => index))("continues a save written after week index %i, resaving as it goes", (from) => {
    let state = engine.deserialize(recorded.weeks[from]!.save).value!;
    for (let index = from + 1; index < recorded.weeks.length; index += 1) {
      state = engine.deserialize(engine.serialize(playWeek(state, index + 1).state)).value!;
      expect(engine.serialize(state)).toBe(recorded.weeks[index]!.save);
    }
  });
});

describe("second review: course weeks", () => {
  const COURSE = "course-bookkeeping";
  const long: Edit = (s) => {
    s.courses[0]!.durationWeeks = 2;
    s.courses[0]!.failureRules = { ...s.courses[0]!.failureRules, minimumStudyUnitsPerWeek: 0, maximumMissedSessions: 1, minimumAttendanceRatio: 50 };
  };
  const enrolled = (...edits: Edit[]) => {
    const game = play([long, ...edits]);
    expect(game.plan("enroll_course", { targetId: COURSE }).ok).toBe(true);
    return game;
  };
  const enrollment = (game: ReturnType<typeof play>, id = COURSE) => game.kind.player.education.enrollments.find((e) => e.courseId === id);

  it("gives no class, study, progress or miss in the week of enrolling", () => {
    const game = enrolled();
    expect(game.plan("attend_class", { targetId: COURSE }).errors[0]?.code).toBe("time_not_committed");
    expect(game.plan("study", { targetId: COURSE }).errors[0]?.code).toBe("time_not_committed");
    game.endWeek();
    expect(enrollment(game)).toMatchObject({ status: "active", weeksCompleted: 0, attendedUnits: 0, missedSessions: 0 });
    expect(game.kind.calendar.committedTimeUnits).toBe(2);
  });

  it("counts duration from the first committed week, then grants the skill and credential", () => {
    const game = enrolled();
    game.endWeek();
    for (const week of [1, 2]) {
      expect(game.plan("attend_class", { targetId: COURSE }).ok).toBe(true);
      expect(game.kind.player.education.credentials).toHaveLength(0);
      game.endWeek();
      expect(enrollment(game)!.weeksCompleted).toBe(week);
    }
    expect(enrollment(game)!.status).toBe("completed");
    expect(game.kind.player.skills["bookkeeping"]).toBe(50);
    expect(game.kind.player.education.credentials).toHaveLength(1);
  });

  it("makes a week whose hours did not fit a miss and no progress, so it earns nothing", () => {
    const busy: Edit = (s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 11 }]; };
    const game = enrolled(busy);
    game.endWeek();
    for (const missed of [1, 2, 3]) {
      expect(game.plan("attend_class", { targetId: COURSE }).errors[0]?.code).toBe("time_not_committed");
      game.endWeek();
      expect(enrollment(game)).toMatchObject({ status: "active", weeksCompleted: 0, attendedUnits: 0, missedSessions: missed });
    }
    expect(game.kind.player.education.credentials).toHaveLength(0);
  });

  it("starts over on withdrawing and re-enrolling, keeping the week's hours committed", () => {
    const game = enrolled();
    game.endWeek();
    game.plan("attend_class", { targetId: COURSE });
    game.plan("withdraw_course", { targetId: COURSE });
    game.plan("enroll_course", { targetId: COURSE });
    expect(game.plan("attend_class", { targetId: COURSE }).errors[0]?.code).toBe("time_not_committed");
    expect(game.kind.calendar.committedTimeUnits).toBe(2);
    game.endWeek();
    expect(game.kind.player.education.enrollments).toHaveLength(1);
    expect(enrollment(game)).toMatchObject({ weeksCompleted: 0, attendedUnits: 0, missedSessions: 0 });
  });

  it("commits concurrent courses in the order enrolled, each whole", () => {
    const second: Edit = (s) => {
      s.courses = [
        ...s.courses,
        { ...structuredClone(s.courses[0]!), id: "course-second", weeklyTimeCost: 5 },
        { ...structuredClone(s.courses[0]!), id: "course-third", weeklyTimeCost: 1 },
      ];
      s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 6 }];
    };
    const game = enrolled(second);
    for (const targetId of ["course-second", "course-third"]) game.plan("enroll_course", { targetId });
    game.endWeek();
    // 14 units, 3 kept free: 6 for the threshold and 2 for the first leave 3, too few for 5.
    expect(game.kind.calendar.committedTimeUnits).toBe(9);
    expect(game.plan("attend_class", { targetId: COURSE }).ok).toBe(true);
    expect(game.plan("attend_class", { targetId: "course-second" }).errors[0]?.code).toBe("time_not_committed");
    expect(game.plan("attend_class", { targetId: "course-third" }).ok).toBe(true);
  });

  it("without `corrections`, a class can still be attended in the week of enrolling", () => {
    const game = enrolled((s) => { delete s.corrections; });
    expect(game.plan("attend_class", { targetId: COURSE }).ok).toBe(true);
    game.endWeek();
    expect(enrollment(game)).toMatchObject({ weeksCompleted: 1, attendedUnits: 1 });
  });
});

describe("second review: the order commitments claim time", () => {
  // 14 units. Job 6; the course 2.
  const committed = (needs: number[], effects: Modifier[], floor: number | undefined, edits: Edit[] = []) => {
    const { registry } = setup((s) => {
      s.needThresholds = needs.map((committedTimeUnits) => ({ need: "energy", atOrBelow: 100, committedTimeUnits }));
      if (floor === undefined) delete s.minimumFreeTimeUnits; else s.minimumFreeTimeUnits = floor;
    }, ...edits);
    const content = registry.campaigns.get("s212")!.content as SimulationCampaign;
    const game = play().hire();
    const kind = game.kind;
    const enrollments = content.courses.map((c) => ({
      courseId: c.id, startedWeek: 1, weeksCompleted: 0, attendedUnits: 0, studyUnits: 0, missedSessions: 0,
      tuitionPaidCents: 0, tuitionOutstandingCents: 0, retainedProgress: 0, status: "active" as const,
    }));
    const started = runStartOfWeek({
      ...kind,
      player: { ...kind.player, education: { ...kind.player.education, enrollments } },
      activeEffects: effects.map((modifier, n) => ({
        id: `e${n}`, sourceId: "test", sourceKind: "system" as const, modifiers: [modifier], appliedWeek: 1, stacking: "stack" as const,
        descriptionKey: "simulation.reason.reward_granted", visible: true,
      })),
    }, { emit: () => {} }, content.courses, undefined, content);
    return {
      units: started.calendar.committedTimeUnits,
      left: Object.entries(started.player.flags).filter(([k, v]) => v && k.startsWith("uncommitted:")).map(([k]) => k.slice(12)),
    };
  };
  const effect = (value: number, operation: Modifier["operation"] = "add"): Modifier => ({ target: "calendar.committedTimeUnits", operation, value, sourceId: "test" });

  it.each<[string, number[], number[], number | undefined, number, string[]]>([
    ["everything fits", [], [], 3, 8, []],
    ["an effect claims time before the job", [], [9], 3, 11, ["job"]],
    ["overlapping thresholds add up before the job", [3, 3], [], 3, 8, ["job"]],
    ["exhaustion and an effect share the block", [3], [4], 3, 9, ["job"]],
    ["the block itself stops at the floor", [7], [9], 3, 11, ["job", "course:course-bookkeeping"]],
    ["the job fits and the course does not", [4], [], 3, 10, ["course:course-bookkeeping"]],
    ["a negative effect makes room", [7], [-4], 3, 11, []],
    ["a net negative block frees committed time", [], [-3], 3, 5, []],
    ["committed time never falls below zero", [], [-20], 3, 0, []],
    ["no floor without a passed threshold", [], [6], 3, 14, []],
    ["no floor declared", [6], [], undefined, 14, []],
  ])("%s", (_name, needs, effects, floor, units, left) => {
    expect(committed(needs, effects.map((v) => effect(v)), floor)).toEqual({ units, left });
  });

  it("without commitsTime or a floor, effects still apply to the whole sum", () => {
    const legacy: Edit = (s) => { delete s.employmentRules!.commitsTime; };
    expect(committed([4], [effect(10_000, "multiply")], undefined, [legacy])).toEqual({ units: 12, left: [] });
  });
});

describe("review: targets", () => {
  const gift: Edit = (s) => {
    s.opportunities = [{
      id: "gift", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.gift", text: "Gift" },
      description: { key: "s212.gift.d", text: "A gift." }, durationWeeks: 20, weight: 1, contested: false, tags: [],
      acceptRewards: [{ type: "item", target: "item-bike" }],
    }];
  };
  const wearing = bike({ maintenanceRules: [{ intervalWeeks: 4, costCents: 0, timeCost: 1, conditionLossIfSkipped: 10, breakageChanceAtZeroCondition: 0 }] });

  it("accepts an item an earlier planned reward creates, and nothing fabricated", () => {
    const game = play([wearing, gift]);
    game.endWeek();
    const offer = game.kind.activeOpportunities[0]!.id;
    expect(game.plan("accept_opportunity", { targetId: offer }).ok).toBe(true);
    const created = `reward-gift-${game.kind.calendar.currentWeek}-0`;
    expect(game.plan("maintain_item", { targetId: created }).ok).toBe(true);
    expect(game.plan("maintain_item", { targetId: "reward-gift-999-0" }).errors[0]?.code).toBe("unknown_target");
  });

  it("refuses the week, naming the entry, once the entry that created its target is removed", () => {
    const game = play([wearing, gift]);
    game.endWeek();
    game.plan("accept_opportunity", { targetId: game.kind.activeOpportunities[0]!.id });
    game.plan("maintain_item", { targetId: `reward-gift-${game.kind.calendar.currentWeek}-0` });
    game.act("plan.remove", { index: 0 });
    const before = game.state;
    const result = game.endWeek();
    expect(result.errors[0]?.details).toMatchObject({ planIndex: 0, actionType: "maintain_item" });
    expect(game.state).toBe(before);
  });
});

describe("review: rewards", () => {
  const bad: readonly (readonly [string, Record<string, unknown>])[] = [
    ["a fractional money amount", { type: "money", value: 1.5 }],
    ["a skill above 100", { type: "skill", target: "x", value: 101 }],
    ["a skill named by its path", { type: "skill", target: "player.skills.bookkeeping", value: 10 }],
    ["a reputation named by its path", { type: "reputation", target: "player.reputation.town", value: 10 }],
    ["an unknown attribute", { type: "attribute", target: "height", value: 1 }],
    ["a negative item quantity", { type: "item", target: "item-bike", value: -1 }],
    ["an unknown credential level", { type: "credential", target: "course-bookkeeping", value: "wizard" }],
    ["a relationship with no such person", { type: "relationship", target: "nobody", value: 1 }],
    ["a modifier on a read-only path", { type: "modifier", value: { target: "player.housing.quality", operation: "add", value: 1, sourceId: "x" } }],
    ["a non-boolean flag", { type: "flag", target: "x", value: "yes" }],
  ];
  const sources: readonly (readonly [string, (s: SimulationCampaignSource, reward: never) => void])[] = [
    ["a course", (s, r) => { s.courses[0]!.rewards = [r]; }],
    ["a goal", (s, r) => { s.goals[0]!.rewards = [r]; }],
    ["a project", (s, r) => {
      s.projects = [{
        id: "p", name: { key: "s212.p", text: "P" }, description: { key: "s212.p.d", text: "P." }, requirements: [],
        startCostCents: 0, requiredUnits: 1, weeklyTimeCost: 1, rewards: [r], tags: [],
      } as never];
    }],
  ];
  it.each(bad)("refuses %s from every source", (_name, reward) => {
    for (const [, place] of sources) {
      expect(() => setup(bike(), (s) => place(s, reward as never))).toThrow();
    }
  });

  it("holds a skill reward to the declared skills, where a campaign declares any", () => {
    const award = (target: string): Edit => (s) => {
      s.skills = [{ id: "bookkeeping", name: { key: "s212.skill", text: "Bookkeeping" }, category: "office", decayPerWeek: 0 }];
      s.goals[0]!.rewards = [{ type: "skill", target, value: 10 }];
    };
    expect(() => setup(award("bookkeeping"))).not.toThrow();
    expect(() => setup(award("bokkeeping"))).toThrow(/dangling_reference/);
  });

  it.each([["apply", "reward_deducted"], [undefined, "reward_granted"]] as const)("calls a loss a loss under corrections %s", (corrections, reason) => {
    const fine: Edit = (s) => {
      if (corrections === undefined) delete s.corrections;
      s.goals[0]!.conditions = { field: "player.needs.energy", operator: "greater_or_equal", value: 0 };
      s.goals[0]!.requiredDurationWeeks = 1;
      s.goals[0]!.rewards = [{ type: "money", value: -100 }, { type: "attribute", target: "luck", value: 1 }];
    };
    const game = play([fine]);
    game.endWeek();
    expect(game.week.find((c) => c.path === "player.finances.cashCents" && c.reason.startsWith("reward_"))?.reason).toBe(reason);
    expect(game.week.find((c) => c.path === "player.attributes.luck")?.reason).toBe("reward_granted");
  });

  it("gives two modifier rewards of one source distinct effects", () => {
    const boost = { type: "modifier" as const, value: { target: "player.needs.energy", operation: "add", value: 1, sourceId: "g" } };
    const game = play([(s) => {
      const goal = { ...s.goals[0]!, conditions: { field: "player.needs.energy", operator: "greater_or_equal" as const, value: 0 }, requiredDurationWeeks: 1, rewards: [boost, boost] };
      delete goal.failureConditions;
      s.goals = [goal];
    }]);
    game.endWeek();
    const ids = game.kind.activeEffects.map((e) => e.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("after the second review: outcomes that said nothing", () => {
  const promotes = (baseChance: number): Edit => (s) => {
    s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 1, minimumPerformance: 0, requirements: [], contested: false, baseChance }];
  };
  const serviced = (chance: number): Edit[] => [bike({
    maintenanceRules: [{ intervalWeeks: 4, costCents: 0, timeCost: 1, conditionLossIfSkipped: 10, breakageChanceAtZeroCondition: 0, skillCheck: { difficulty: 0, minimumChance: chance, maximumChance: chance } }],
  }), owns];
  const maintained = (chance: number) => {
    const game = play(serviced(chance));
    game.endWeek();
    game.plan("maintain_item", { targetId: game.kind.player.inventory[0]!.instanceId });
    game.endWeek();
    return game;
  };

  it("says a promotion was missed", () => {
    const game = play([promotes(0)]).hire();
    game.endWeek();
    expect(game.job).toBe("job-cashier");
    expect(game.week).toContainEqual(expect.objectContaining({ value: "passed_over", reason: "promotion_check_failed", visible: true }));
  });

  it("says a maintenance check failed, and restores nothing", () => {
    const failed = maintained(0);
    expect(failed.week).toContainEqual(expect.objectContaining({ value: "failure", reason: "check_failed", visible: true }));
    expect(failed.kind.player.inventory[0]!.weeksSinceMaintenance).toBe(2);
    const passed = maintained(100);
    expect(passed.week.some((c) => c.reason === "check_failed")).toBe(false);
    expect(passed.kind.player.inventory[0]!.weeksSinceMaintenance).toBe(1);
  });

  it("calls nothing uncertain that can go only one way", async () => {
    const certain = (chance: number): Edit => (s) => { s.jobs[0]!.hiringCheck = { difficulty: 0, minimumChance: chance, maximumChance: chance }; };
    const applied = [{ actionType: "search_for_work" }, { actionType: "apply_for_job", targetId: "job-cashier" }];
    for (const [chance, uncertain] of [[0, []], [100, []], [50, ["checks"]]] as const) {
      const game = play([certain(chance)]);
      for (const { actionType, targetId } of applied) game.plan(actionType, targetId === undefined ? {} : { targetId });
      game.endWeek();
      expect(planningFor(game.kind, "player", projection(game)).forecast!.uncertain, `chance ${chance}`).toEqual(uncertain);
      game.endWeek();
      if (chance !== 50) expect(game.job).toBe(chance === 100 ? "job-cashier" : undefined);
    }
    const passedOver = play([promotes(0)]).hire();
    expect(planningFor(passedOver.kind, "player", projection(passedOver)).forecast!.uncertain).toEqual([]);
  });
});

describe("after the second review: rewards", () => {
  const COURSE = "course-bookkeeping";
  const always = { field: "player.needs.energy", operator: "greater_or_equal" as const, value: 0 };
  const rewarding = (...rewards: unknown[]): Edit => (s) => {
    const goal = { ...s.goals[0]!, conditions: always, requiredDurationWeeks: 1, rewards };
    delete (goal as { failureConditions?: unknown }).failureConditions;
    s.goals = [goal as never];
  };

  it("awards two levels from one course in one week, and one level once", () => {
    const credential = (value: string) => ({ type: "credential", target: COURSE, value });
    const game = play([rewarding(credential("certificate"), credential("diploma"), credential("diploma"))]);
    game.endWeek();
    const { credentials } = game.kind.player.education;
    expect(credentials.map((c) => c.level)).toEqual(["certificate", "diploma"]);
    expect(new Set(credentials.map((c) => c.id)).size).toBe(2);
  });

  it.each([0, -3, 1.5, "2"])("refuses a modifier lasting %j weeks", (durationWeeks) => {
    const lasting = (weeks: unknown) => rewarding({ type: "modifier", value: { target: "player.needs.energy", operation: "add", value: 1, sourceId: "g", durationWeeks: weeks } });
    expect(() => setup(lasting(2))).not.toThrow();
    expect(() => setup(lasting(durationWeeks))).toThrow("rewards.modifier");
  });

  it("applies what an event's outcome grants and generates, once each", () => {
    const event = (id: string, automaticOutcome: Record<string, unknown>, first: boolean): Record<string, unknown> => ({
      id, category: "test", title: { key: `s212.${id}`, text: id }, description: { key: `s212.${id}.d`, text: id }, weight: 1, unique: true,
      conditions: { field: "calendar.currentWeek", operator: first ? "greater_or_equal" : "less_than", value: first ? 1 : 0 }, tags: [],
      automaticOutcome: { effects: [], messages: [], ...automaticOutcome },
    });
    const game = play([(s) => {
      s.eventEffects = "once";
      s.opportunities = [{
        id: "offer", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.offer", text: "Offer" }, description: { key: "s212.offer.d", text: "Offer." },
        durationWeeks: 4, weight: 0, contested: false, tags: [], conditions: { field: "calendar.currentWeek", operator: "less_than", value: 0 },
      } as never];
      s.events = [
        event("event-first", { rewards: [{ type: "counter", target: "luckyDays", value: 2 }], generatedEvents: ["event-next"], generatedOpportunities: ["offer"] }, true),
        event("event-next", { rewards: [{ type: "flag", target: "followed" }] }, false),
      ] as never;
    }]);
    for (let week = 0; week < 3; week += 1) game.endWeek();
    expect(game.kind.player.counters["luckyDays"]).toBe(2);
    expect(game.kind.activeOpportunities.map((o) => o.definitionId)).toEqual(["offer"]);
    expect(game.kind.player.flags["followed"]).toBe(true);
  });
});

describe("after the second review: hours, pay and the forecast", () => {
  const COURSE = "course-bookkeeping";

  it("refuses study and class for a course whose hours did not fit, spending nothing", () => {
    const game = play([(s) => { s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 11 }]; s.minimumFreeTimeUnits = 2; s.courses[0]!.weeklyTimeCost = 3; }]);
    game.plan("enroll_course", { targetId: COURSE });
    const { forecast } = planningFor(game.kind, "player", projection(game));
    expect(forecast!.nextUncommitted).toEqual([`course:${COURSE}`]);
    game.endWeek();
    const before = game.engine.serialize(game.state);
    for (const action of ["study", "attend_class"]) expect(game.plan(action, { targetId: COURSE }).errors[0]?.code).toBe("time_not_committed");
    expect(game.engine.serialize(game.state)).toBe(before);
  });

  it("pays nothing for a job that did not fit, whether or not pay asks for attendance", () => {
    const game = play([fullTime, exhausted, (s) => { s.employmentRules = { commitsTime: true }; }]).hire();
    expect(game.kind.player.flags["uncommitted:job"]).toBe(true);
    const { forecast } = planningFor(game.kind, "player", projection(game));
    game.endWeek();
    expect([game.wages(), forecast!.wageCents]).toEqual([[], 0]);
    expect(forecast!.nextUncommitted).toEqual(["job"]);
  });

  it("pays an unemployed player nothing in the week an offer is accepted, without employmentRules", () => {
    const game = play([bike(), (s) => {
      delete s.employmentRules;
      s.opportunities = [{
        id: "offer", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.offer", text: "Offer" }, description: { key: "s212.offer.d", text: "Offer." },
        durationWeeks: 4, weight: 1, contested: false, tags: [],
      } as never];
    }]);
    for (let week = 0; week < 10 && game.kind.activeOpportunities.length === 0; week += 1) game.endWeek();
    game.plan("accept_opportunity", { targetId: game.kind.activeOpportunities[0]!.id });
    game.endWeek();
    expect([game.job, game.wages()]).toEqual(["job-accountant", []]);
    game.endWeek();
    expect(game.wages()).toEqual([30000]);
  });

  it("refuses a second work entry in one week", () => {
    const game = play().hire();
    expect(game.plan("work").ok).toBe(true);
    expect(game.plan("work").errors[0]?.code).toBe("already_worked");
  });

  it("lists what the week wears and breaks, as it will then stand", () => {
    const game = play([bike({
      maintenanceRules: [{ intervalWeeks: 1, costCents: 0, timeCost: 1, conditionLossIfSkipped: 60, breakageChanceAtZeroCondition: 0 }],
    }), owns]);
    for (let week = 0; week < 3; week += 1) {
      const { wear } = planningFor(game.kind, "player", projection(game)).forecast!;
      const before = game.kind.player.inventory[0]!;
      game.endWeek();
      const { instanceId, condition } = game.kind.player.inventory[0]!;
      expect(wear).toEqual(condition === before.condition ? [] : [{ instanceId, condition, broken: condition <= 0 }]);
      if (week === 1) expect(condition).toBe(0);
    }
  });
});

describe("after the second review: homes the player can move to", () => {
  const unreachable = (...actionTypes: string[]): string[] => {
    const isolated: Edit = (s) => {
      s.housing = [...s.housing, { ...structuredClone(s.housing[0]!), id: "housing-other" }];
      for (const location of s.locations) location.actionTypes = location.actionTypes.filter((a) => a !== "move_housing");
      s.locations[0]!.actionTypes.push(...(actionTypes as never[]));
      s.locations = [...s.locations, { ...structuredClone(s.locations[0]!), id: "island", connections: [], actionTypes: ["move_housing"] }];
    };
    const result = buildValidatedContentRegistry([build("1.0.0", [base, isolated])], KINDS);
    expect(result.ok).toBe(true);
    return result.warnings.filter((w) => w.code === "unreachable_content").map((w) => w.path!);
  };

  it("are not called unreachable where a location the player can reach permits moving", () => {
    expect(unreachable("move_housing")).not.toContain("housing-other");
  });

  it("are still called unreachable where only an unconnected location does", () => {
    expect(unreachable()).toContain("housing-other");
  });
});

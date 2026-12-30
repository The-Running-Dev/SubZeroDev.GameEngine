/**
 * S216 — a rival that lives the week by the player's rules (10 §7.18), played through the
 * real engine over the Stable Life fixture.
 */
import { describe, it, expect } from "vitest";
import { createEngine } from "../../core/kernel/engine.js";
import type { GameState, KindRegistry } from "../../core/kernel/types.js";
import { buildCampaign } from "../../core/registry/build.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { AGENT_STRATEGIES } from "./agentStrategies.js";
import { simulationKind } from "./kind.js";
import { buildSimulationCampaign, type SimulationCampaignSource } from "./source.js";
import type { SimulationKindState, StatusEffect } from "./state.js";
import { validateSimulationState } from "./validateState.js";
import type { SimulationView } from "./view.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

let seed = "seed";

const rival: Edit = (source) => {
  source.scenarios[0]!.rivals = [{
    agentId: "rival",
    strategyId: "steady",
    displayNameKey: "s216.title",
    startingBackgroundId: source.backgrounds[0]!.id,
  }];
};
const fullRules: Edit = (source) => { source.rivalRules = "full"; };

/** A goal nobody reaches and nothing fails, so neither side ends the game early. */
const openEnded: Edit = (source) => {
  const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
  goal.conditions = { field: "player.finances.cashCents", operator: "greater_than", value: 1_000_000_000 };
  delete goal.failureConditions;
};

function play(...edits: Edit[]) {
  const source = structuredClone(stableLifeSource);
  openEnded(source);
  for (const edit of edits) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  const built = buildCampaign(
    { id: "s216", kindId: "simulation", version: "1.0.0", titleKey: "s216.title", content },
    [{ key: "s216.title", text: "S216" }, ...authoredText],
  );
  const registry = buildValidatedContentRegistry([built.value!], KINDS);
  if (!registry.ok) throw new Error(JSON.stringify(registry.errors));
  const engine = createEngine({ kinds: KINDS, registry: registry.value!, ids: { newGameId: () => "game", newSeed: () => seed } });
  let state: GameState = engine.createGame({ campaignId: "s216", seed }).value!;
  const game = {
    engine,
    get state() {
      return state;
    },
    load(saved: GameState) {
      state = saved;
      return game;
    },
    get kind() {
      return state.kindState as SimulationKindState;
    },
    get view() {
      return engine.view(state, "player").kindView as SimulationView;
    },
    act(actionId: string, params?: Record<string, string>) {
      const result = engine.submitAction(state, actionId, params);
      if (result.ok && result.value) state = result.value;
      return result;
    },
    /** Ends `count` weeks, answering whatever must be answered first. */
    weeks(count: number) {
      for (let week = 0; week < count && state.status === "active"; week++) {
        for (const pending of game.kind.pendingEventResponses) {
          game.act("plan.add", { actionType: "respond_to_event", targetId: pending.id, choiceId: pending.availableChoiceIds.at(-1)! });
        }
        const ended = game.act("end_week");
        if (!ended.ok) throw new Error(JSON.stringify(ended.errors));
      }
      return game;
    },
  };
  return game;
}

describe("S216 — opt-in", () => {
  it("without rivalRules a rival keeps the earlier behaviour and shape", () => {
    const game = play(rival).weeks(4);
    expect(game.kind.world.agents[0]!.life).toBeUndefined();
    expect(game.view.rivals).toBeUndefined();
    expect(play(rival, cashGoal(10_000)).weeks(1).view).not.toHaveProperty("resolution");
  });

  it("with it, the rival has a week of its own and the view shows only public progress", () => {
    const game = play(rival, fullRules).weeks(4);
    expect(game.kind.world.agents[0]!.life).toBeDefined();
    expect(Object.keys(game.view.rivals![0]!).sort()).toEqual(expect.arrayContaining(["id", "milestonesMet", "status"]));
    expect(JSON.stringify(game.view.rivals)).not.toMatch(/cashCents|needs|inventory/);
  });
});

describe("S216 — the rival and the player", () => {
  it("acts through the player's rules", () => {
    const game = play(rival, fullRules).weeks(6);
    expect(game.kind.world.agents[0]!.actor.career.currentEmployment).toBeDefined();
    expect(game.kind.player.career.currentEmployment).toBeUndefined();
  });

  it("leaves the player's week as it was where nothing is contested", () => {
    const solo = play(fullRules).weeks(10);
    const raced = play(rival, fullRules).weeks(10);
    expect(raced.kind.player).toEqual(solo.kind.player);
    expect(raced.kind.pendingEventResponses).toEqual(solo.kind.pendingEventResponses);
  });

  it("replays identically from the same seed and inputs", () => {
    expect(play(rival, fullRules).weeks(12).state).toEqual(play(rival, fullRules).weeks(12).state);
  });

  it("continues exactly from a saved game", () => {
    const straight = play(rival, fullRules).weeks(12);
    const half = play(rival, fullRules).weeks(5);
    const resumed = play(rival, fullRules).load(JSON.parse(JSON.stringify(half.state)) as GameState).weeks(7);
    expect(resumed.state).toEqual(straight.state);
  });

  it("refuses a position the rival holds", () => {
    const onePost: Edit = (source) => { source.jobs[0]!.positionsAvailable = 1; source.planValidation = "strict"; };
    const game = play(rival, fullRules, onePost).weeks(6);
    expect(game.kind.world.agents[0]!.actor.career.currentEmployment?.jobId).toBe("job-cashier");
    game.act("plan.add", { actionType: "search_for_work" });
    const applied = game.act("plan.add", { actionType: "apply_for_job", targetId: "job-cashier" });
    expect(applied.ok).toBe(false);
    expect(applied.errors).toContainEqual(expect.objectContaining({ code: "position_filled" }));
  });
});

/** The rival's actor, to put it in a place its strategy would take many weeks to reach. */
const rivalActor = (state: GameState) => (state.kindState as SimulationKindState).world.agents[0]!.actor;

const cashGoal = (cents: number): Edit => (source) => {
  const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
  goal.conditions = { field: "player.finances.cashCents", operator: "greater_than", value: cents };
  delete goal.requiredDurationWeeks;
};

const headStart: Edit = (source) => {
  source.difficulties = [{
    id: "difficulty-hard",
    label: { key: "s216.hard", text: "Hard" },
    economyModifiers: [],
    needDriftModifiers: [],
    checkDifficultyOffset: 0,
    rivalInformationAccess: "standard",
    rivalStartingAdvantages: [{ target: "player.skills.bookkeeping", operation: "add", value: 15, sourceId: "difficulty-hard" }],
  }];
  source.difficultyId = "difficulty-hard";
};

describe("S216 — winning", () => {
  it("ends a classic game when the rival meets its goals first", () => {
    const game = play(rival, fullRules, cashGoal(25_000)).weeks(20);
    expect(game.kind.resolution).toMatchObject({ resolution: "rival_won", winnerId: "rival" });
    expect(game.state.status).not.toBe("active");
    expect(game.view.rivals![0]!.status).toBe("won");
    expect(game.view.resolution).toEqual({ resolution: "rival_won", winnerId: "rival" });
  });

  it("gives a same-week finish to the player", () => {
    const game = play(rival, fullRules, cashGoal(10_000)).weeks(1);
    expect(game.view.rivals![0]!.status).toBe("won");
    expect(game.view.resolution).toEqual({ resolution: "goals_met" });
  });
});

describe("S216 — difficulty", () => {
  it("shows the player what the rival was given", () => {
    const game = play(rival, fullRules, headStart).weeks(1);
    expect(game.view.rivals![0]!.advantages).toEqual([{ target: "player.skills.bookkeeping", operation: "add", value: 15 }]);
    expect(play(rival, fullRules).weeks(1).view.rivals![0]!.advantages).toEqual([]);
  });

  it("gives the rival what the difficulty declares and the player nothing", () => {
    const plain = play(rival, fullRules);
    const hard = play(rival, fullRules, headStart);
    expect(rivalActor(hard.state).skills["bookkeeping"]).toBe((rivalActor(plain.state).skills["bookkeeping"] ?? 0) + 15);
    expect(hard.kind.player).toEqual(plain.kind.player);
  });
});

describe("S216 — what a rival can take", () => {
  it("fills a course seat", () => {
    const oneSeat: Edit = (source) => { source.courses[0]!.seatsAvailable = 1; source.planValidation = "strict"; };
    const game = play(rival, fullRules, oneSeat);
    const courseId = "course-bookkeeping";
    const saved = structuredClone(game.state);
    rivalActor(saved).education.enrollments.push({
      courseId, startedWeek: 1, weeksCompleted: 0, attendedUnits: 0, studyUnits: 0, missedSessions: 0,
      tuitionPaidCents: 0, tuitionOutstandingCents: 0, retainedProgress: 0, status: "active",
    });
    const refused = game.load(saved).act("plan.add", { actionType: "enroll_course", targetId: courseId });
    expect(refused.errors).toContainEqual(expect.objectContaining({ code: "position_filled" }));
  });

  it("fills a home", () => {
    const oneFlat: Edit = (source) => {
      (source.housing as unknown[]).push({ ...structuredClone(source.housing[0]!), id: "housing-flat", unitsAvailable: 1 });
      source.planValidation = "strict";
      (source.locations[0]!.actionTypes as string[]).push("move_housing");
    };
    const game = play(rival, fullRules, oneFlat);
    const saved = structuredClone(game.state);
    rivalActor(saved).housing.definitionId = "housing-flat";
    const refused = game.load(saved).act("plan.add", { actionType: "move_housing", targetId: "housing-flat" });
    expect(refused.errors).toContainEqual(expect.objectContaining({ code: "position_filled" }));
  });

  it("settles one post wanted by both in the same week by roll, not by name", () => {
    const onePost: Edit = (source) => { source.jobs.find((j) => j.id === "job-cashier")!.positionsAvailable = 1; };
    const winners = new Set<string>();
    for (let n = 0; n < 24; n++) {
      seed = `tie-${n}`;
      const game = play(rival, fullRules, onePost);
      game.act("plan.add", { actionType: "search_for_work" });
      game.act("plan.add", { actionType: "apply_for_job", targetId: "job-cashier" });
      game.weeks(2);
      const player = game.kind.player.career.currentEmployment?.jobId === "job-cashier";
      const other = rivalActor(game.state).career.currentEmployment?.jobId === "job-cashier";
      expect(player && other).toBe(false);
      if (player) winners.add("player");
      if (other) winners.add("rival");
    }
    seed = "seed";
    expect([...winners].sort()).toEqual(["player", "rival"]);
  });

  it("leaves a locked location closed to travel", () => {
    const locked: Edit = (source) => {
      source.locationUnlocks = "enforced";
      source.planValidation = "strict";
      const home = source.locations[0]!;
      (source.locations as unknown[]).push({
        ...structuredClone(home), id: "club", connections: ["home"], travelTimeUnits: 1,
        unlockedBy: { field: "player.finances.cashCents", operator: "greater_than", value: 1_000_000_000 },
      });
      (home.connections as string[]).push("club");
      (home.actionTypes as string[]).push("travel");
    };
    const refused = play(rival, fullRules, locked).act("plan.add", { actionType: "travel", targetId: "club" });
    expect(refused.errors).toContainEqual(expect.objectContaining({ code: "requirement_unmet" }));
  });
});

describe("S216 — milestones", () => {
  it("shows which the rival has achieved, and no value behind them", () => {
    const two: Edit = (source) => {
      const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
      goal.conditions = { all: [
        { field: "player.finances.cashCents", operator: "greater_than", value: 0 },
        { field: "player.finances.cashCents", operator: "greater_than", value: 1_000_000_000 },
      ] };
    };
    const [seen] = play(rival, fullRules, two).weeks(1).view.rivals!;
    expect(seen!.milestones).toEqual([
      { goalId: "goal-well-rested", index: 0, met: true },
      { goalId: "goal-well-rested", index: 1, met: false },
    ]);
    expect([seen!.milestonesMet, seen!.milestonesTotal]).toEqual([1, 2]);
  });

  it("moves a promotion's single place to one of the two who earn it", () => {
    const oneStep: Edit = (source) => {
      const cashier = source.jobs.find((j) => j.id === "job-cashier")!;
      (cashier as { promotionPaths: unknown }).promotionPaths = [{
        toJobId: "job-accountant", minimumWeeksInRole: 0, minimumPerformance: 0, requirements: [],
        baseChance: 100, contested: true,
      }];
      source.jobs.find((j) => j.id === "job-accountant")!.positionsAvailable = 1;
    };
    const winners = new Set<string>();
    for (let n = 0; n < 24; n++) {
      seed = `step-${n}`;
      const game = play(rival, fullRules, oneStep);
      const saved = structuredClone(game.weeks(2).state);
      const player = (saved.kindState as SimulationKindState).player;
      const employment = rivalActor(saved).career.currentEmployment!;
      player.career.currentEmployment = structuredClone(employment);
      game.load(saved).weeks(1);
      const mine = game.kind.player.career.currentEmployment?.jobId === "job-accountant";
      const theirs = rivalActor(game.state).career.currentEmployment?.jobId === "job-accountant";
      expect(mine && theirs).toBe(false);
      if (mine) winners.add("player");
      if (theirs) winners.add("rival");
    }
    seed = "seed";
    expect([...winners].sort()).toEqual(["player", "rival"]);
  });
});

describe("S216 — a rival moves up", () => {
  const unhappy: Edit = (source) => {
    const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
    goal.conditions = { all: [
      { field: "player.finances.cashCents", operator: "greater_or_equal", value: 1000 },
      { field: "player.needs.happiness", operator: "greater_or_equal", value: 101 },
    ] };
    (source.housing as unknown[]).push({ ...structuredClone(source.housing[0]!), id: "housing-flat", happinessModifier: 10, unitsAvailable: 1 });
    (source.locations[0]!.actionTypes as string[]).push("move_housing");
    source.scenarios[0]!.rivals![0]!.strategyId = "climber";
  };
  const afterAWeekWith = (cashCents: number) => {
    const game = play(rival, fullRules, unhappy).weeks(2);
    const saved = structuredClone(game.state);
    rivalActor(saved).finances.cashCents = cashCents;
    return rivalActor(game.load(saved).weeks(1).state).housing.definitionId;
  };

  it("to a home that lifts its happiness, once the goal's money survives the move", () => {
    expect(rivalActor(play(rival, fullRules, unhappy).weeks(2).state).career.currentEmployment).toBeDefined();
    expect(afterAWeekWith(100_000)).toBe("housing-flat");
    expect(afterAWeekWith(0)).toBe("housing-default");
  });
});

describe("S216 — numbers a rival's rules cannot use", () => {
  it("refuses a depth no save can hold and an advantage out of range", () => {
    const deep = (planningDepth: number): Edit => (source) => { source.scenarios[0]!.rivals![0]!.planningDepth = planningDepth; };
    const given = (value: number): Edit => (source) => {
      headStart(source);
      const [advantage] = source.difficulties[0]!.rivalStartingAdvantages;
      source.difficulties[0]!.rivalStartingAdvantages = [1, 2].map(() => ({ ...advantage!, operation: "multiply" as const, value }));
    };
    for (const edit of [deep(1e308), deep(0), given(1e308), given(-1e308)]) {
      expect(() => play(rival, fullRules, edit)).toThrow("invalid_tuning_value");
    }
    for (const edit of [deep(Number.MAX_SAFE_INTEGER), given(1_000_000)]) expect(() => play(rival, fullRules, edit)).not.toThrow();
  });
});

describe("S216 — a rival sets out for a home only when it can sign", () => {
  const MOVE = { actionType: "move_housing", targetId: "housing-flat", timeCost: 4 } as const;
  const AWAY = { ...MOVE, available: false, reasonCode: "wrong_location" };
  const HERE = { ...MOVE, available: true };
  const next = (location: string, remaining: number, takenHomes: string[], move: object, taken: string[] = ["work"], pay = 1_000_000, charge?: number) => {
    const game = play(rival, fullRules).weeks(1);
    const actor = structuredClone(rivalActor(game.state));
    const home = stableLifeSource.housing[0]!;
    const job = buildSimulationCampaign(structuredClone(stableLifeSource)).content.jobs[0]!;
    actor.currentLocationId = location;
    actor.career.currentEmployment = { ...actor.career.currentEmployment!, jobId: job.id, weeklyPayCents: pay };
    actor.finances.cashCents = 1_000_000;
    actor.needs.happiness = 10;
    actor.needs.satiety = 0;
    const turn = {
      actor,
      takenHomes,
      taken: taken.map((type) => ({ id: type, type, actorId: "rival", parameters: {} })),
      options: [move, { actionType: "travel", targetId: "home", available: true }, { actionType: "work", available: true }],
      currentWeek: 2,
      remainingTimeUnits: remaining,
      goals: [{ conditions: { field: "player.needs.happiness", operator: "greater_or_equal", value: 60 } }],
      content: {
        jobs: [{ ...job, compensation: { baseWeeklyPayCents: charge === undefined ? 1_000_000 : 50_000 }, schedule: { weeklyTimeCost: 6 } }],
        courses: [], items: [], events: [],
        locations: [
          { id: "work", actionTypes: ["work", "rest"], connections: ["home"], travelTimeUnits: 1 },
          { id: "home", actionTypes: ["move_housing"], connections: ["work"], travelTimeUnits: 1 },
        ],
        housing: [{ ...home, id: actor.housing.definitionId }, { ...home, id: "housing-flat", happinessModifier: home.happinessModifier + 10, ...(charge === undefined ? {} : { weeklyCostCents: charge, utilitiesCents: 0, transportCents: 0 }) }],
      },
      pendingEventResponses: [],
    };
    const [action] = AGENT_STRATEGIES["climber"]!.selectActions(undefined as never, undefined as never, turn as never);
    return action && [action.type, action.targetId];
  };

  it("goes home when the move fits after the journey", () => {
    expect(next("work", 5, [], AWAY)).toEqual(["travel", "home"]);
  });

  it("stays where it is when the move would not fit", () => {
    expect(next("work", 4, [], AWAY)).toBeUndefined();
  });

  it("stays where it is when the home is already taken", () => {
    expect(next("work", 20, ["housing-flat"], AWAY)).toBeUndefined();
  });

  it("signs before the shift when both fit", () => {
    expect(next("home", 10, [], HERE, [])).toEqual(["move_housing", "housing-flat"]);
  });

  it("can afford with a raise a home that the job's own wage does not carry", () => {
    // The job pays $500 to a new hire, and the home asks for 1.2 times its $450, which is $540.
    expect(next("home", 10, [], HERE, ["work"], 50_000, 45_000)).toBeUndefined();
    expect(next("home", 10, [], HERE, ["work"], 53_999, 45_000)).toBeUndefined();
    expect(next("home", 10, [], HERE, ["work"], 54_000, 45_000)).toEqual(["move_housing", "housing-flat"]);
  });
});

describe("S216 — a rival compares posts by what it is paid", () => {
  const applies = (pay: number) => {
    const game = play(rival, fullRules).weeks(1);
    const actor = structuredClone(rivalActor(game.state));
    const base = buildSimulationCampaign(structuredClone(stableLifeSource)).content.jobs[0]!;
    const job = (id: string, wage: number) => ({ ...base, id, requirements: [], compensation: { baseWeeklyPayCents: wage } });
    actor.career.pendingApplications = [];
    actor.career.currentEmployment = { ...actor.career.currentEmployment!, jobId: "held", weeklyPayCents: pay };
    const turn = {
      actor,
      takenHomes: [],
      taken: [{ id: "work", type: "work", actorId: "rival", parameters: {} }],
      options: [{ actionType: "apply_for_job", targetId: "other", available: true }],
      currentWeek: 2,
      remainingTimeUnits: 20,
      goals: [],
      content: {
        jobs: [job("held", 50_000), job("other", 52_000)], courses: [], items: [], events: [], housing: [],
        locations: [{ id: actor.currentLocationId, actionTypes: ["apply_for_job", "rest"], connections: [], travelTimeUnits: 1 }],
      },
      pendingEventResponses: [],
    };
    const [action] = AGENT_STRATEGIES["climber"]!.selectActions(undefined as never, undefined as never, turn as never);
    return action?.targetId;
  };

  it("leaves for better pay, but not for less than its raise already brings", () => {
    expect(applies(50_000)).toBe("other");
    expect(applies(52_500)).toBeUndefined();
  });
});

describe("S216 — a rival saves and asks for raises", () => {
  const next = (cashCents: number, savingsCents: number, offered: string, raises = true, goal = "player.finances.cashAndSavingsCents") => {
    const game = play(rival, fullRules).weeks(1);
    const actor = structuredClone(rivalActor(game.state));
    const job = buildSimulationCampaign(structuredClone(stableLifeSource)).content.jobs[0]!;
    actor.career.currentEmployment = { ...actor.career.currentEmployment!, jobId: job.id };
    actor.education.enrollments = [];
    actor.finances.cashCents = cashCents;
    actor.finances.savingsCents = savingsCents;
    const turn = {
      actor,
      takenHomes: [],
      taken: [{ id: "work", type: "work", actorId: "rival", parameters: {} }],
      options: [{ actionType: offered, available: true }],
      currentWeek: 2,
      remainingTimeUnits: 20,
      goals: [{ conditions: { all: [{ field: goal, operator: "greater_or_equal", value: 500_000 }] } }],
      content: {
        jobs: [job], courses: [], items: [], events: [], housing: [],
        locations: [{ id: actor.currentLocationId, actionTypes: [offered, "withdraw_savings", "rest"], connections: [], travelTimeUnits: 1 }],
        ...(raises ? { raises: {} } : {}),
      },
      pendingEventResponses: [],
    };
    const [action] = AGENT_STRATEGIES["climber"]!.selectActions(undefined as never, undefined as never, turn as never);
    return action && [action.type, action.parameters];
  };

  it("asks for a raise where the campaign has them", () => {
    expect(next(50_000, 0, "negotiate_job_terms")).toEqual(["negotiate_job_terms", {}]);
    expect(next(50_000, 0, "negotiate_job_terms", false)).toBeUndefined();
  });

  it("puts by what it does not need in hand", () => {
    expect(next(200_000, 0, "deposit_savings")).toEqual(["deposit_savings", { amountCents: 130_000 }]);
  });

  it("puts nothing by where a goal counts only the cash in hand", () => {
    expect(next(200_000, 0, "deposit_savings", true, "player.finances.cashCents")).toBeUndefined();
  });

  it("takes its savings out when cash runs short", () => {
    expect(next(10_000, 90_000, "withdraw_savings")).toEqual(["withdraw_savings", { amountCents: 90_000 }]);
  });
});

describe("S216 — a place the rival holds is said, not skipped", () => {
  const step: Edit = (source) => {
    const cashier = source.jobs.find((j) => j.id === "job-cashier")!;
    (cashier as { promotionPaths: unknown }).promotionPaths = [{
      toJobId: "job-accountant", minimumWeeksInRole: 0, minimumPerformance: 0, requirements: [],
      baseChance: 100, contested: true,
    }];
    source.jobs.find((j) => j.id === "job-accountant")!.positionsAvailable = 1;
  };
  const holding = (state: GameState, jobId: string | undefined): GameState => {
    const saved = structuredClone(state);
    const actor = rivalActor(saved);
    const { currentEmployment, ...career } = actor.career;
    actor.career = jobId === undefined ? career : { ...career, currentEmployment: { ...currentEmployment!, jobId } };
    return saved;
  };
  /** The player as a cashier, the rival in the post above. */
  const blocked = () => {
    const game = play(rival, fullRules, step).weeks(2);
    const saved = structuredClone(game.state);
    (saved.kindState as SimulationKindState).player.career.currentEmployment =
      structuredClone(rivalActor(saved).career.currentEmployment!);
    return game.load(holding(saved, "job-accountant"));
  };
  const week = (game: ReturnType<typeof play>) => {
    const ended = game.act("end_week");
    return ended.changes.filter((c) => c.reason === "position_filled").map((c) => c.path);
  };
  const told = "player.career.promotion.job-accountant.outcome";

  it("reports the promotion that did not happen, once while the post stays taken", () => {
    const game = blocked();
    expect(week(game)).toEqual([told]);
    expect(game.kind.player.career.currentEmployment!.jobId).toBe("job-cashier");
    expect(week(game)).toEqual([]);
  });

  it("reports it again when the post is freed and taken anew", () => {
    const game = blocked();
    week(game);
    const freed = holding(game.state, undefined);
    (freed.kindState as SimulationKindState).player.career.currentEmployment!.startedWeek = 1000;
    game.load(freed).weeks(1);
    const again = holding(game.state, "job-accountant");
    (again.kindState as SimulationKindState).player.career.currentEmployment!.startedWeek = 1;
    expect(week(game.load(again))).toEqual([told]);
  });

  it("shows the post as taken, and by whom, before anything is planned", () => {
    const game = blocked();
    const saved = structuredClone(game.state);
    (saved.kindState as SimulationKindState).world.jobMarket.openings = ["job-cashier", "job-accountant"]
      .map((jobId) => ({ jobId, contested: false, postedWeek: 1 }));
    const { planning } = game.load(saved).view;
    expect(planning.taken).toContainEqual({
      kind: "job", targetId: "job-accountant", by: ["rival"],
      reasonCode: "position_filled", messageKey: "simulation.reason.position_filled",
    });
    expect(planning.jobs.find((j) => j.jobId === "job-accountant")!.open).toBe(false);
    expect(planning.jobs.find((j) => j.jobId === "job-cashier")!.open).toBe(true);
  });

  it("shows a taken home and a full course from wherever the player is", () => {
    const limited: Edit = (source) => {
      (source.housing as unknown[]).push({ ...structuredClone(source.housing[0]!), id: "housing-flat", unitsAvailable: 1 });
      source.courses[0]!.seatsAvailable = 1;
    };
    const game = play(rival, fullRules, limited);
    expect(game.view.planning).not.toHaveProperty("taken");
    const saved = structuredClone(game.state);
    rivalActor(saved).housing.definitionId = "housing-flat";
    rivalActor(saved).education.enrollments.push({
      courseId: "course-bookkeeping", startedWeek: 1, weeksCompleted: 0, attendedUnits: 0, studyUnits: 0, missedSessions: 0,
      tuitionPaidCents: 0, tuitionOutstandingCents: 0, retainedProgress: 0, status: "active",
    });
    expect(game.load(saved).view.planning.taken!.map((t) => [t.kind, t.targetId, t.by])).toEqual([
      ["home", "housing-flat", ["rival"]],
      ["course", "course-bookkeeping", ["rival"]],
    ]);
  });

  it("says nothing of the kind without a rival", () => {
    expect(play(step).weeks(3).view.planning).not.toHaveProperty("taken");
  });
});


/* Outside review of PR 838, 2026-12-30: four findings, each reproduced here before its fix. */

type Path = { toJobId: string; minimumWeeksInRole: number; minimumPerformance: number; requirements: []; baseChance: number; contested: boolean };

const path = (toJobId: string): Path => ({ toJobId, minimumWeeksInRole: 0, minimumPerformance: 0, requirements: [], baseChance: 100, contested: true });

/** Feeder posts, each a cashier with its own promotion paths, and one-place posts above them. */
const ladder = (feeders: Record<string, string[]>, limited: Record<string, number>): Edit => (source) => {
  const jobs = source.jobs as unknown as { id: string; promotionPaths: Path[]; positionsAvailable?: number }[];
  const feeder = jobs.find((j) => j.id === "job-cashier")!;
  const above = jobs.find((j) => j.id === "job-accountant")!;
  for (const [id, to] of Object.entries(feeders)) jobs.push({ ...structuredClone(feeder), id, promotionPaths: to.map(path) });
  for (const [id, places] of Object.entries(limited)) jobs.push({ ...structuredClone(above), id, promotionPaths: [], positionsAvailable: places });
};

/** Rivals that do nothing once employed, so only the week's end moves them. */
const idleRivals = (...ids: string[]): Edit => (source) => {
  source.scenarios[0]!.rivals = ids.map((agentId) => ({
    agentId, strategyId: "aggressive", displayNameKey: "s216.title", startingBackgroundId: source.backgrounds[0]!.id,
  }));
};

const simulation = (state: GameState) => state.kindState as SimulationKindState;

/** The player and each rival, in that order, employed in the posts named. */
const employed = (state: GameState, ...jobIds: string[]): GameState => {
  const saved = structuredClone(state);
  const kind = simulation(saved);
  [kind.player, ...kind.world.agents.map((a) => a.actor)].forEach((actor, i) => {
    actor.career.currentEmployment = {
      jobId: jobIds[i]!, startedWeek: 1, weeklyPayCents: 20_000, performance: 60, weeksAtCurrentPay: 0, warnings: 0,
    } as NonNullable<typeof actor.career.currentEmployment>;
  });
  return saved;
};

const posts = (state: GameState): (string | undefined)[] => {
  const kind = simulation(state);
  return [kind.player, ...kind.world.agents.map((a) => a.actor)].map((a) => a.career.currentEmployment?.jobId);
};

describe("S216 review — a contested promotion never overfills a post", () => {
  // The loser of job-b falls back to job-a, which was judged first.
  const two = [idleRivals("rival", "rival2"), fullRules,
    ladder({ "feeder-a": ["job-a"], "feeder-b": ["job-b", "job-a"] }, { "job-a": 1, "job-b": 1 })] as const;
  const start = () => employed(play(...two).state, "feeder-a", "feeder-b", "feeder-b");
  const limited = (held: (string | undefined)[], jobId: string) => held.filter((j) => j === jobId).length;

  it("with a loser falling back to a post already judged", () => {
    for (let n = 0; n < 12; n++) {
      seed = `fallback-${n}`;
      const game = play(...two).load(start()).weeks(1);
      const held = posts(game.state);
      expect([limited(held, "job-a"), limited(held, "job-b"), held.filter((j) => j?.startsWith("feeder")).length]).toEqual([1, 1, 1]);
    }
    seed = "seed";
  });

  it("with several fallbacks in turn, and the same outcome every time and from a save", () => {
    const three = [idleRivals("rival", "rival2", "rival3"), fullRules,
      ladder({ "feeder-c": ["job-c", "job-b", "job-a"] }, { "job-a": 1, "job-b": 1, "job-c": 1 })] as const;
    const from = () => employed(play(...three).state, "feeder-c", "feeder-c", "feeder-c", "feeder-c");
    const once = play(...three).load(from()).weeks(1).state;
    expect(posts(once).filter((j) => j !== "feeder-c").sort()).toEqual(["job-a", "job-b", "job-c"]);
    expect(play(...three).load(from()).weeks(1).state).toEqual(once);
    expect(play(...three).load(JSON.parse(JSON.stringify(from())) as GameState).weeks(1).state).toEqual(once);
  });

  it("draws the loser's week as it would have been drawn had the post been full all along", () => {
    const events: Edit = (source) => {
      (source as unknown as { events: unknown[] }).events = Array.from({ length: 12 }, (_, i) => ({
        id: `event-${i}`, category: "s216", weight: 1,
        title: { key: `s216.event-${i}`, text: "E" }, description: { key: `s216.event-${i}.d`, text: "E" },
        conditions: { field: "player.needs.energy", operator: "greater_or_equal", value: 0 },
        cooldownWeeks: 50, automaticOutcome: { effects: [], messages: [] }, tags: [],
      }));
    };
    const one = [idleRivals("rival"), fullRules, ladder({ "feeder-a": ["job-a"] }, { "job-a": 1 }), events] as const;
    let lost = 0;
    for (let n = 0; n < 24; n++) {
      seed = `redraw-${n}`;
      const contested = play(...one).load(employed(play(...one).state, "feeder-a", "feeder-a")).weeks(1);
      if (posts(contested.state)[0] !== "feeder-a") continue;
      lost++;
      const full = play(...one).load(employed(play(...one).state, "feeder-a", "job-a")).weeks(1);
      expect(contested.kind.world.eventCooldowns).toEqual(full.kind.world.eventCooldowns);
    }
    seed = "seed";
    expect(lost).toBeGreaterThan(0);
  });
});

describe("S216 review — a rival's milestones are read from the rival", () => {
  const goals: Edit = (source) => {
    const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
    goal.conditions = { all: [
      { field: "calendar.spentTimeUnits", operator: "greater_or_equal", value: 3 },
      { field: "world.strangenessBase", operator: "greater_or_equal", value: 30 },
    ] };
    delete goal.failureConditions;
    delete goal.requiredDurationWeeks;
  };
  const met = (mine: [number, number], theirs: [number, number]) => {
    const game = play(rival, fullRules, goals);
    const saved = structuredClone(game.state);
    const kind = simulation(saved);
    [kind.calendar.spentTimeUnits, kind.world.strangenessBase] = mine;
    [kind.world.agents[0]!.life!.spentTimeUnits, kind.world.agents[0]!.life!.strangenessBase] = theirs;
    return game.load(saved).view.rivals![0]!.milestones.map((m) => m.met);
  };

  it("its time and its strangeness, not the player's", () => {
    expect(met([0, 0], [5, 60])).toEqual([true, true]);
    expect(met([5, 60], [0, 0])).toEqual([false, false]);
  });

  it("its own effects, as its goal is judged, and shows nothing but whether each is met", () => {
    const happy: Edit = (source) => {
      const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
      goal.conditions = { field: "player.needs.happiness", operator: "greater_or_equal", value: 90 };
      delete goal.failureConditions;
    };
    const game = play(rival, fullRules, happy);
    const saved = structuredClone(game.state);
    simulation(saved).world.agents[0]!.life!.activeEffects = [{
      id: "effect-glad", sourceId: "effect-glad", sourceKind: "system", appliedWeek: 1, stacking: "refresh",
      modifiers: [{ target: "player.needs.happiness", operation: "set", value: 95, sourceId: "effect-glad" }],
      descriptionKey: "s216.title", visible: true,
    }];
    game.load(saved);
    expect(game.view.rivals![0]!.milestones.map((m) => m.met)).toEqual([true]);
    game.weeks(1);
    const goal = game.kind.world.agents[0]!.goals[0]!;
    expect(game.view.rivals![0]!.milestones.map((m) => m.met)).toEqual([goal.status === "completed" || goal.satisfiedThisWeek]);
    expect(JSON.stringify(game.view.rivals)).not.toMatch(/effect-glad|cashCents|needs|attributes|currentValue/);
  });
});

const answerable: Edit = (source) => {
  (source as unknown as { events: unknown[] }).events = [{
    id: "event-ask", category: "s216", weight: 0,
    title: { key: "s216.ask", text: "Ask" }, description: { key: "s216.ask.d", text: "Ask" },
    conditions: { field: "player.needs.energy", operator: "greater_or_equal", value: 0 }, tags: [],
    choices: [
      { id: "pay", labelKey: "s216.title", moneyCostCents: 1_000, outcomes: [{ outcome: { effects: [], messages: [] } }] },
      { id: "dear", labelKey: "s216.title", moneyCostCents: 1_000_000_000, outcomes: [{ outcome: { effects: [], messages: [] } }] },
    ],
  }];
};

/** The rival with one action a week and the responses named waiting on it. */
const waiting = (strategyId: string, choiceIds: string[][]) => {
  const depth: Edit = (source) => { Object.assign(source.scenarios[0]!.rivals![0]!, { planningDepth: 1, strategyId }); };
  const game = play(rival, fullRules, answerable, depth);
  const saved = structuredClone(game.state);
  simulation(saved).world.agents[0]!.life!.pendingEventResponses = choiceIds.map((availableChoiceIds, i) => ({
    id: `pending-${i}`, eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds,
  }));
  return game.load(saved);
};

describe("S216 review — a rival answers what the player would have to", () => {
  const rivalOf = (game: ReturnType<typeof play>) => game.kind.world.agents[0]!;

  for (const strategyId of ["steady", "aggressive"]) {
    it(`both of two, past a planning depth of one, and pays for them (${strategyId})`, () => {
      const game = waiting(strategyId, [["pay", "dear"], ["pay"]]);
      const before = rivalOf(game).actor.finances.cashCents;
      game.weeks(1);
      expect(rivalOf(game).life!.pendingEventResponses).toEqual([]);
      expect(rivalOf(game).actor.finances.cashCents).toBeLessThanOrEqual(before - 2_000);
    });
  }

  it("with the same consequences as the player's own answer, time cost included", () => {
    const costly: Edit = (source) => {
      answerable(source);
      const event = (source.events as unknown as { choices: { timeCost?: number; outcomes: { outcome: { effects: unknown[] } }[] }[] }[])[0]!;
      event.choices[0]!.timeCost = 2;
      event.choices[0]!.outcomes[0]!.outcome.effects = [{ target: "player.skills.bookkeeping", operation: "add", value: 5, sourceId: "event-ask" }];
    };
    const game = play(rival, fullRules, costly);
    const saved = structuredClone(game.state);
    const kind = simulation(saved);
    const pending = [{ id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["pay"] }];
    kind.pendingEventResponses = structuredClone(pending);
    kind.world.agents[0]!.life!.pendingEventResponses = structuredClone(pending);
    game.load(saved);
    game.act("plan.add", { actionType: "respond_to_event", targetId: "pending-0", choiceId: "pay" });
    expect(game.act("end_week").ok).toBe(true);
    const given = (skills: Record<string, number>, effects: readonly StatusEffect[]) =>
      [skills["bookkeeping"] ?? 0, effects.flatMap((e) => e.modifiers).filter((m) => m.sourceId === "event-ask")];
    const mine = given(game.kind.player.skills, game.kind.activeEffects);
    expect(mine).not.toEqual([0, []]);
    expect(given(rivalOf(game).actor.skills, rivalOf(game).life!.activeEffects)).toEqual(mine);
    expect(rivalOf(game).life!.pendingEventResponses).toEqual(game.kind.pendingEventResponses);
  });

  it("and counts a time cost it cannot meet as no answer", () => {
    const long: Edit = (source) => {
      answerable(source);
      (source.events as unknown as { choices: { timeCost?: number }[] }[])[0]!.choices[0]!.timeCost = 10_000;
    };
    const game = play(rival, fullRules, long);
    const saved = structuredClone(game.state);
    simulation(saved).world.agents[0]!.life!.pendingEventResponses = [{ id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["pay"] }];
    game.load(saved).weeks(1);
    expect(rivalOf(game).life!.pendingEventResponses).toHaveLength(1);
    expect(game.kind.calendar.currentWeek).toBe(2);
  });

  it("and does nothing else while one has no answer it can give, without stopping the game", () => {
    const game = waiting("steady", [["dear"]]);
    game.weeks(2);
    expect(rivalOf(game).life!.pendingEventResponses.map((p) => p.id)).toEqual(["pending-0"]);
    expect(rivalOf(game).actor.career.pendingApplications).toEqual([]);
    expect(rivalOf(game).actor.career.currentEmployment).toBeUndefined();
    expect(game.kind.calendar.currentWeek).toBe(3);
  });

  it("the same from a save", () => {
    const straight = waiting("steady", [["dear"], ["pay"]]);
    const resumed = play(rival, fullRules, answerable).load(JSON.parse(JSON.stringify(straight.state)) as GameState);
    const again = waiting("steady", [["dear"], ["pay"]]).load(resumed.state);
    expect(again.weeks(2).state).toEqual(straight.weeks(2).state);
  });
});

describe("S216 review — a rival is given the campaign's starting effects", () => {
  it("as the player is", () => {
    const effects: Edit = (source) => {
      source.startingEffects = [{
        id: "effect-start", sourceId: "effect-start", sourceKind: "system", appliedWeek: 1, stacking: "refresh",
        modifiers: [], descriptionKey: "s216.title", visible: true,
      }];
    };
    const kind = play(rival, fullRules, effects).kind;
    expect(kind.world.agents[0]!.life!.activeEffects).toEqual(kind.activeEffects);
  });
});

describe("S216 review — a rival's saved week is checked like the player's", () => {
  const good = () => play(rival, fullRules).weeks(3).kind;
  const broken = (change: (life: Record<string, unknown>) => void): boolean => {
    const kind = JSON.parse(JSON.stringify(good())) as SimulationKindState;
    change(kind.world.agents[0]!.life as unknown as Record<string, unknown>);
    return validateSimulationState(kind);
  };

  it("accepts a real one, through JSON, and a save from before RivalLife", () => {
    expect(validateSimulationState(JSON.parse(JSON.stringify(good())))).toBe(true);
    const older = good();
    delete older.world.agents[0]!.life;
    expect(validateSimulationState(older)).toBe(true);
  });

  for (const field of ["activeEffects", "activeOpportunities", "scheduledEvents", "pendingEventResponses"]) {
    it(`refuses a null or empty entry in ${field}`, () => {
      expect(broken((life) => { life[field] = [null]; })).toBe(false);
      expect(broken((life) => { life[field] = [{}]; })).toBe(false);
    });
  }

  it("refuses a malformed save before anything reads it", () => {
    const game = play(rival, fullRules).weeks(1);
    expect(game.engine.deserialize(game.engine.serialize(game.state)).ok).toBe(true);
    const bad = structuredClone(game.state);
    (simulation(bad).world.agents[0]!.life as unknown as { activeEffects: unknown[] }).activeEffects = [null];
    expect(game.engine.deserialize(game.engine.serialize(bad)).ok).toBe(false);
  });

  it("refuses a resolution that is not one", () => {
    expect(broken((life) => { life["resolution"] = "banana"; })).toBe(false);
    expect(broken((life) => { life["resolution"] = { resolution: "banana", goalsMet: [], goalsFailed: [], resolvedAtWeek: 1 }; })).toBe(false);
    expect(broken((life) => { life["resolution"] = { resolution: "failed" }; })).toBe(false);
  });
});

describe("S216 review — a rival plans without knowing how this week's rolls fall", () => {
  const registry = AGENT_STRATEGIES as unknown as Record<string, (typeof AGENT_STRATEGIES)[string]>;
  const shown: number[] = [];
  /** Asks for more, then looks at what it is paid before deciding anything else. */
  registry["s216-probe"] = {
    id: "s216-probe",
    selectActions(_view, _agent, turn) {
      shown.push(turn!.actor.career.currentEmployment!.weeklyPayCents);
      return turn!.taken.length === 0 ? [{ id: "", type: "negotiate_job_terms", actorId: "rival", parameters: {} }] : [];
    },
  };

  it("is shown a raise it has asked for only once the week has ended", () => {
    const negotiable: Edit = (source) => {
      (source.locations[0]!.actionTypes as string[]).push("negotiate_job_terms");
      source.scenarios[0]!.rivals![0]!.strategyId = "s216-probe";
    };
    const game = play(rival, fullRules, negotiable);
    const saved = employed(game.state, "job-cashier", "job-cashier");
    simulation(saved).player.career = game.kind.player.career;
    rivalActor(saved).attributes.charisma = 100;
    shown.length = 0;
    game.load(saved).weeks(1);
    expect(rivalActor(game.state).career.currentEmployment!.weeklyPayCents).toBeGreaterThan(20_000);
    expect(shown).toEqual([20_000, 20_000]);
  });
});

describe("S216 review — a rival held by an answer it cannot give is awarded nothing", () => {
  const lasting: Edit = (source) => {
    answerable(source);
    const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
    goal.conditions = { field: "player.needs.health", operator: "greater_or_equal", value: 0 };
    goal.requiredDurationWeeks = 5;
    delete goal.failureConditions;
  };
  const ask = (id: string, choiceId: string) => ({ id, eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: [choiceId] });

  /** The rival one qualifying week from winning, with these answers waiting on it. */
  const nearly = (choices: string[], ...edits: Edit[]) => {
    const game = play(rival, fullRules, lasting, ...edits);
    const saved = structuredClone(game.state);
    const agent = simulation(saved).world.agents[0]!;
    agent.goals[0]!.consecutiveWeeksSatisfied = 4;
    agent.life!.pendingEventResponses = choices.map((c, i) => ask(`pending-${i}`, c));
    return game.load(saved);
  };
  const agentOf = (game: ReturnType<typeof play>) => game.kind.world.agents[0]!;
  const release = (game: ReturnType<typeof play>) => {
    const saved = structuredClone(game.state);
    for (const pending of simulation(saved).world.agents[0]!.life!.pendingEventResponses) pending.availableChoiceIds = ["pay"];
    return game.load(saved);
  };

  it("does not let it win, while the player's week goes on", () => {
    const game = nearly(["dear"]).weeks(3);
    expect(game.kind.calendar.currentWeek).toBe(4);
    expect(game.state.status).toBe("active");
    expect(game.kind.resolution).toBeNull();
    expect(game.view.rivals![0]!.status).toBe("playing");
  });

  it("pauses the run of weeks, neither counting nor resetting it", () => {
    expect(agentOf(nearly(["dear"]).weeks(2)).goals[0]).toMatchObject({ status: "active", consecutiveWeeksSatisfied: 4 });
  });

  it("still takes its rent and wears on its needs", () => {
    const game = nearly(["dear"]);
    const before = structuredClone(agentOf(game).actor);
    game.weeks(1);
    expect(agentOf(game).actor.finances.cashCents).toBeLessThan(before.finances.cashCents);
    expect(agentOf(game).actor.needs).not.toEqual(before.needs);
  });

  it("lets it carry on once the answer can be given", () => {
    const game = release(nearly(["dear"]).weeks(2)).weeks(1);
    expect(agentOf(game).goals[0]!.status).toBe("completed");
    expect(game.kind.resolution).toMatchObject({ resolution: "rival_won", winnerId: "rival" });
  });

  it("holds it while any one of several is unanswered, past its planning depth", () => {
    const shallow: Edit = (source) => { source.scenarios[0]!.rivals![0]!.planningDepth = 1; };
    const held = nearly(["pay", "pay", "dear"], shallow).weeks(1);
    expect(agentOf(held).life!.pendingEventResponses.map((p) => p.id)).toEqual(["pending-2"]);
    expect(held.kind.resolution).toBeNull();
    const freed = nearly(["pay", "pay", "pay"], shallow).weeks(1);
    expect(freed.kind.resolution).toMatchObject({ resolution: "rival_won" });
  });

  it("does the same from a save and on every replay", () => {
    const straight = nearly(["dear"]).weeks(4).state;
    expect(nearly(["dear"]).weeks(4).state).toEqual(straight);
    const half = nearly(["dear"]).weeks(2);
    const resumed = play(rival, fullRules, lasting).load(JSON.parse(JSON.stringify(half.state)) as GameState).weeks(2);
    expect(resumed.state).toEqual(straight);
  });

  it("is not held by what only arrives as the week ends", () => {
    const fires: Edit = (source) => { (source.events as unknown as { weight: number }[])[0]!.weight = 1; };
    const game = nearly([], fires).weeks(1);
    expect(agentOf(game).life!.pendingEventResponses).toHaveLength(1);
    expect(game.kind.resolution).toMatchObject({ resolution: "rival_won" });
  });

  it("holds back a promotion and a hire until it is free", () => {
    const up = ladder({ "feeder-a": ["job-a"] }, { "job-a": 1 });
    const run = (change: (agent: SimulationKindState["world"]["agents"][number]) => void, choice: string) => {
      const game = nearly([choice], up);
      const saved = employed(game.state, "job-cashier", "feeder-a");
      simulation(saved).player = game.kind.player;
      change(simulation(saved).world.agents[0]!);
      return { game: game.load(saved).weeks(1), saved };
    };
    const jobOf = (game: ReturnType<typeof play>) => agentOf(game).actor.career.currentEmployment?.jobId;
    expect(jobOf(run(() => {}, "dear").game)).toBe("feeder-a");
    expect(jobOf(run(() => {}, "pay").game)).toBe("job-a");

    const applying = (agent: SimulationKindState["world"]["agents"][number]) => {
      delete agent.actor.career.currentEmployment;
      agent.actor.career.pendingApplications = [{ jobId: "job-cashier", submittedWeek: 1, resolvesWeek: 1 } as never];
    };
    const held = run(applying, "dear").game;
    expect(jobOf(held)).toBeUndefined();
    expect(agentOf(held).actor.career.pendingApplications).toHaveLength(1);
    expect(jobOf(release(held).weeks(1))).toBe("job-cashier");
  });

  it("leaves the one place to the player, and pays the held rival no wage", () => {
    const up = ladder({ "feeder-a": ["job-a"] }, { "job-a": 1 });
    const game = nearly(["dear"], up);
    const saved = employed(game.state, "feeder-a", "feeder-a");
    const cash = simulation(saved).world.agents[0]!.actor.finances.cashCents;
    game.load(saved).weeks(1);
    expect(game.kind.player.career.currentEmployment!.jobId).toBe("job-a");
    expect(agentOf(game).actor.career.currentEmployment!.jobId).toBe("feeder-a");
    expect(agentOf(game).actor.finances.cashCents).toBeLessThan(cash);
  });

  it("holds back a course's completion and credential until it is free", () => {
    const game = nearly(["dear"]);
    const saved = structuredClone(game.state);
    const course = stableLifeSource.courses.find((c) => c.awardsCredential !== undefined && c.awardsCredential !== "none")!;
    simulation(saved).world.agents[0]!.actor.education.enrollments = [{
      courseId: course.id, startedWeek: 0, weeksCompleted: course.durationWeeks - 1, attendedUnits: 1_000, studyUnits: 1_000,
      missedSessions: 0, tuitionPaidCents: 0, tuitionOutstandingCents: 0, retainedProgress: 0, status: "active",
    }];
    game.load(saved).weeks(1);
    expect(agentOf(game).actor.education.enrollments[0]!.status).toBe("active");
    expect(agentOf(game).actor.education.credentials).toEqual([]);
    release(game).weeks(1);
    expect(agentOf(game).actor.education.completedCourseIds).toEqual([course.id]);
  });
});

describe("S216 review — a held week withholds gains and applies losses", () => {
  const rich: Edit = (source) => {
    answerable(source);
    const goal = source.goals.find((g) => g.id === source.scenarios[0]!.goalIds[0])!;
    goal.conditions = { field: "player.finances.debtCents", operator: "equals", value: 0 };
    goal.requiredDurationWeeks = 3;
    delete goal.failureConditions;
  };
  const held = (edit: (agent: SimulationKindState["world"]["agents"][number]) => void, ...edits: Edit[]) => {
    const game = play(rival, fullRules, rich, ...edits);
    const saved = structuredClone(game.state);
    const agent = simulation(saved).world.agents[0]!;
    agent.life!.pendingEventResponses = [{ id: "pending-0", eventId: "event-ask", rolledWeek: 0, presentWeek: 1, availableChoiceIds: ["dear"] }];
    edit(agent);
    // The goal is the player's too: a debt keeps the player from finishing first.
    simulation(saved).player.finances.debtCents = 100_000;
    return game.load(saved);
  };
  const agentOf = (game: ReturnType<typeof play>) => game.kind.world.agents[0]!;

  it("resets a goal's run where its condition is false at the week's end", () => {
    const game = held((agent) => { agent.goals[0]!.consecutiveWeeksSatisfied = 2; agent.actor.finances.debtCents = 1; }).weeks(1);
    expect(agentOf(game).goals[0]).toMatchObject({ status: "active", satisfiedThisWeek: false, consecutiveWeeksSatisfied: 0 });
  });

  it("builds no tenure, in the job or in all, and no performance", () => {
    const up: Edit = (source) => {
      ladder({ "feeder-a": ["job-a"] }, { "job-a": 1 })(source);
      const feeder = source.jobs.find((j) => j.id === "feeder-a") as unknown as { promotionPaths: Path[]; performance: { weeklyDriftToward: number } };
      feeder.promotionPaths[0]!.minimumWeeksInRole = 3;
      feeder.performance = { ...feeder.performance, weeklyDriftToward: 100 };
    };
    const game = held((agent) => {
      agent.actor.career.currentEmployment = {
        jobId: "feeder-a", startedWeek: 1, weeklyPayCents: 20_000, performance: 60, weeksAtCurrentPay: 0, warnings: 0,
      } as never;
      agent.actor.finances.debtCents = 1; // keeps the goal from ending the game first
    }, up);
    const total = agentOf(game).actor.career.totalWeeksEmployed;
    game.weeks(6);
    expect(agentOf(game).actor.career.totalWeeksEmployed).toBe(total);
    expect(agentOf(game).actor.career.currentEmployment!.performance).toBeLessThanOrEqual(60);
    const freed = structuredClone(game.state);
    simulation(freed).world.agents[0]!.life!.pendingEventResponses[0]!.availableChoiceIds = ["pay"];
    simulation(freed).world.agents[0]!.actor.finances.cashCents = 1_000_000;
    game.load(freed).weeks(1);
    expect(agentOf(game).actor.career.currentEmployment!.jobId).toBe("feeder-a");
    game.weeks(3);
    expect(agentOf(game).actor.career.currentEmployment!.jobId).toBe("job-a");
  });
});

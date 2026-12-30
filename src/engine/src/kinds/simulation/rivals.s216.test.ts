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
import type { SimulationKindState } from "./state.js";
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


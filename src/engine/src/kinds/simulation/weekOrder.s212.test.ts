/**
 * S212 — planning under chance (§7.16) and the employment week (§7.15), as the cases P1–P6
 * and W1–W9 of the game that asked for them.
 */
import { describe, it, expect } from "vitest";
import { createEngine } from "../../core/kernel/engine.js";
import type { ActionParams, GameState, KindRegistry } from "../../core/kernel/types.js";
import type { StateChange } from "../../core/kernel/reasons.js";
import { buildCampaign } from "../../core/registry/build.js";
import { createInMemorySessionStore } from "../../core/session/store.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { buildSaveEnvelope, resolveSaveEnvelope, serializeSaveEnvelope } from "../../core/persistence/envelope.js";
import { fromPortable, toPortable } from "../../portable/format.js";
import { TextClient } from "../../clients/text/client.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";
import { simulationKind } from "./kind.js";
import { buildSimulationCampaign, type SimulationCampaignSource } from "./source.js";
import type { SimulationPlanning } from "./planning.js";
import type { SimulationKindState } from "./state.js";
import type { Condition } from "../../core/condition/types.js";

const KINDS = { simulation: simulationKind } as unknown as KindRegistry;

type Edit = (source: SimulationCampaignSource) => void;

function build(version: string, ...edits: Edit[]) {
  const source = structuredClone(stableLifeSource);
  for (const edit of [base, ...edits]) edit(source);
  const { content, authoredText } = buildSimulationCampaign(source);
  return buildCampaign(
    { id: "s212", kindId: "simulation", version, titleKey: "s212.title", content },
    [{ key: "s212.title", text: "S212" }, ...authoredText],
  ).value!;
}

function setup(...edits: Edit[]) {
  const result = buildValidatedContentRegistry([build("1.0.0", ...edits)], KINDS);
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

const RAISE: Edit = (s) => { s.negotiateRaiseBasisPoints = 1000; s.locations[0]!.actionTypes.push("negotiate_job_terms"); };
/** An enrolment only a particular wage allows, so a negotiation's draw decides it. */
const needsPay = (operator: "less_or_equal" | "greater_than"): Edit => (s) => {
  const condition: Condition = { field: "player.career.currentEmployment.weeklyPayCents", operator, value: 20000 };
  s.courses[0]!.requirements = [{ type: "money", condition, failureCode: "requirement_unmet", messageKey: "core.reason.requirement_unmet" }];
};
const enroll = { targetId: "course-bookkeeping" };

/** Plays negotiate then enrol under the seed whose draw does, or does not, raise the pay. */
function negotiated(succeeds: boolean) {
  for (let i = 0; i < 100; i += 1) {
    const game = play([RAISE, needsPay("less_or_equal")], `n-${i}`).hire();
    if (game.job === undefined) continue;
    game.plan("negotiate_job_terms");
    game.plan("enroll_course", enroll);
    game.endWeek();
    if ((game.kind.player.career.currentEmployment!.weeklyPayCents > 20000) === succeeds) return game;
  }
  throw new Error("no such seed");
}

describe("S212 — planning and chance", () => {
  it("P1: an entry a lucky draw invalidates is skipped, free, and the week resolves", () => {
    const game = negotiated(true);
    expect(game.week).toContainEqual(expect.objectContaining({ path: "plan.actions.1", reason: "action_skipped", value: "requirement_unmet", visible: true }));
    expect(game.kind.player.education.enrollments).toEqual([]);
    expect(game.week.filter((c) => c.reason === "action_enroll_course")).toEqual([]);
  });

  it("P2: an entry only a lucky draw would allow is refused when planned", () => {
    const game = play([RAISE, needsPay("greater_than")]).hire();
    game.plan("negotiate_job_terms");
    expect(game.plan("enroll_course", enroll).errors[0]?.code).toBe("requirement_unmet");
    expect(game.kind.plan!.actions).toHaveLength(1);
  });

  it("P3: a plan broken by plan.remove is refused naming the entry, with no draw and no change", () => {
    const game = play().hire();
    game.plan("enroll_course", enroll);
    game.plan("attend_class", enroll);
    game.act("plan.remove", { index: 0 });
    const before = game.engine.serialize(game.state);
    const result = game.endWeek();
    expect(result.errors[0]).toMatchObject({ details: { planIndex: 0, actionType: "attend_class" } });
    expect(game.engine.serialize(game.state)).toBe(before);
  });

  it("P5: after a failed draw every entry runs and none is skipped", () => {
    const game = negotiated(false);
    expect(game.kind.player.education.enrollments).toHaveLength(1);
    expect(game.week.filter((c) => c.reason === "action_skipped")).toEqual([]);
  });

  it("P6: no seed refuses a week accepted entry by entry", () => {
    for (let i = 0; i < 100; i += 1) {
      const game = play([RAISE, needsPay("less_or_equal")], `p6-${i}`).hire();
      if (game.job === undefined) continue;
      game.plan("negotiate_job_terms");
      game.plan("enroll_course", enroll);
      expect(game.endWeek().ok).toBe(true);
    }
  });

  it("an entry that draws carries its chance in the preview", async () => {
    const { engine, registry } = setup(RAISE);
    const client = new TextClient(createInMemorySessionStore({ engine, registry }));
    const session = (await client.createSession({ campaignId: "s212", seed: "seed" })).value.sessionId;
    for (const params of [{ actionType: "search_for_work" }, { actionType: "apply_for_job", targetId: "job-cashier" }]) {
      await client.submitAction(session, "plan.add", params);
    }
    await client.submitAction(session, "end_week");
    await client.submitAction(session, "end_week");
    await client.submitAction(session, "plan.add", { actionType: "negotiate_job_terms" });
    const planning = ((await client.getScene(session)).value.view!.kindView as { planning: SimulationPlanning }).planning;
    expect(planning.entries).toMatchObject([{ actionType: "negotiate_job_terms", successChance: 49 }]);
  });
});

/** A job offer for B, made at the first week's end. */
const OFFER: Edit = (s) => {
  s.opportunities = [{
    id: "offer-b", kind: "job_offer", targetId: "job-accountant", name: { key: "s212.offer", text: "Offer" },
    description: { key: "s212.offer.d", text: "An offer." }, durationWeeks: 20, weight: 1, contested: false, tags: [],
  }];
  s.locations[0]!.actionTypes.push("accept_opportunity");
};
const offerId = (game: ReturnType<typeof play>): string => game.kind.activeOpportunities[0]!.id;
/** A rule that trips from `week` on. */
const dismissal = (week: number): Edit => (s) => {
  s.jobs[0]!.terminationRules = [{
    code: "job_terminated", messageKey: "core.reason.requirement_unmet", warningsBeforeTermination: 0, severanceWeeks: 2,
    condition: { field: "calendar.currentWeek", operator: "greater_or_equal", value: week },
  }];
};

describe("S212 — the employment week", () => {
  it("W1: a hire from unemployment pays nothing that week and commits its hours from the next", () => {
    const game = play();
    game.apply("job-accountant");
    game.endWeek();
    game.endWeek();
    expect(game.job).toBe("job-accountant");
    expect(game.wages()).toEqual([]);
    expect(game.kind.calendar.committedTimeUnits).toBe(8);
    game.plan("work");
    game.endWeek();
    expect(game.wages()).toEqual([30000]);
  });

  it("W2: a change by application pays the old job and does not judge the new one", () => {
    const game = play().hire();
    game.apply("job-accountant");
    game.endWeek();
    game.plan("work");
    game.endWeek();
    expect(game.wages()).toEqual([20000]);
    expect(game.kind.player.career.currentEmployment).toMatchObject({ jobId: "job-accountant", warnings: 0, attendanceRatio: 100 });
  });

  it("W3: a dismissal pays the week and its severance at the week's rate", () => {
    const game = play([dismissal(3)]).hire();
    game.plan("work");
    game.endWeek();
    expect(game.job).toBeUndefined();
    expect(game.wages()).toEqual([20000]);
    expect(game.severance()).toEqual([40000]);
  });

  it("W4: a dismissal and a change in the same week both happen", () => {
    const game = play([dismissal(4)]).hire();
    game.apply("job-accountant");
    game.plan("work");
    game.endWeek();
    game.plan("work");
    game.endWeek();
    expect(game.wages()).toEqual([20000]);
    expect(game.severance()).toEqual([40000]);
    expect(game.kind.player.career.currentEmployment).toMatchObject({ jobId: "job-accountant", warnings: 0 });
    expect(game.kind.player.career.history.at(-1)).toMatchObject({ jobId: "job-cashier", endReason: "job_terminated" });
  });

  it("W5: a promotion pays the old rate that week and records the tier at once", () => {
    const game = play([(s) => {
      s.corrections = "apply";
      s.jobs[1]!.tier = "skilled";
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 1, minimumPerformance: 0, requirements: [], contested: false, baseChance: 100 }];
    }]).hire();
    game.plan("work");
    game.endWeek();
    expect(game.job).toBe("job-accountant");
    expect(game.wages()).toEqual([20000]);
    expect(game.kind.player.career.highestTierAchieved).toBe("skilled");
    game.plan("work");
    game.endWeek();
    expect(game.wages()).toEqual([30000]);
  });

  it("W6: accepting an offer leaves this week's work, hours and pay with the old job", () => {
    const game = play([OFFER]).hire();
    expect(game.plan("accept_opportunity", { targetId: offerId(game) }).ok).toBe(true);
    expect(game.plan("work").ok).toBe(true);
    expect(game.kind.calendar.committedTimeUnits).toBe(6);
    game.endWeek();
    expect(game.wages()).toEqual([20000]);
    expect(game.job).toBe("job-accountant");
    expect(game.kind.calendar.committedTimeUnits).toBe(8);
  });

  it("W7: an unemployed player cannot work a job accepted this week", () => {
    const game = play([OFFER]);
    game.endWeek();
    expect(game.plan("accept_opportunity", { targetId: offerId(game) }).ok).toBe(true);
    expect(game.plan("work").errors[0]?.code).toBe("requirement_unmet");
    game.endWeek();
    expect(game.job).toBe("job-accountant");
    expect(game.wages()).toEqual([]);
  });

  it("W8: an accepted offer outranks an application, which lapses", () => {
    const third: Edit = (s) => {
      s.jobs = [...s.jobs, { ...s.jobs[1]!, id: "job-clerk" }];
      s.employers = [{ ...s.employers[0]!, jobIds: [...s.employers[0]!.jobIds, "job-clerk"] }];
    };
    const game = play([third, OFFER]).hire();
    expect(game.apply("job-clerk").ok).toBe(true);
    game.endWeek();
    game.plan("accept_opportunity", { targetId: offerId(game) });
    game.endWeek();
    expect(game.job).toBe("job-accountant");
    expect(game.week).toContainEqual(expect.objectContaining({ reason: "application_lapsed", visible: true }));
  });

  it("W9: a change pays nothing for a week not worked, and still happens", () => {
    const game = play().hire();
    game.apply("job-accountant");
    game.endWeek();
    game.endWeek();
    expect(game.wages()).toEqual([]);
    expect(game.job).toBe("job-accountant");
  });
});

describe("S212 — a migration with no steps", () => {
  it("loads the previous version's save, and marks it not replay-compatible", () => {
    const old = setup();
    const state = old.engine.createGame({ campaignId: "s212", seed: "seed" }).value!;
    const blob = serializeSaveEnvelope(buildSaveEnvelope({
      state, kind: KINDS["simulation"]!, campaign: old.registry.campaigns.get("s212")!, replayCompatible: true,
    }));
    const next = build("1.1.0");
    const portable = toPortable(next, { kind: "simulation" } as never, { fromVersion: "1.0.0", steps: [] });
    const result = buildValidatedContentRegistry([fromPortable(portable).built], KINDS);
    expect(result.ok).toBe(true);
    const loaded = resolveSaveEnvelope(blob, KINDS, result.value!);
    expect(loaded).toMatchObject({ ok: true, replayCompatible: false });
  });
});

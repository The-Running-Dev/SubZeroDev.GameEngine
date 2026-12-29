/** S219 — a week's work is scored by the job's own factors; a poor score warns, then dismisses. */
import { describe, expect, it } from "vitest";
import type { SimulationPlanning } from "./planning.js";
import { type Edit, play, setup } from "./review.s212.test-support.js";
import type { SimulationCampaignSource } from "./source.js";
import { stableLifeSource } from "../../campaigns/stable-life.js";

const SOURCE_GOAL = stableLifeSource.goals[0]!;

type Factors = SimulationCampaignSource["jobs"][number]["performance"]["factors"];
const ATTENDANCE: Factors[number] = { source: "attendance", key: "attendanceRatio", weight: 1 };
const factors = (list: Factors, minimumAcceptable = 0, extra: Edit = () => {}): Edit => (s) => {
  s.performanceRules = "factors";
  s.jobs[0]!.performance = { ...s.jobs[0]!.performance, factors: list, minimumAcceptable };
  s.jobs[0]!.terminationRules = [];
  s.jobs[0]!.promotionPaths = [];
  s.employmentRules = { allowJobChange: true, enforceTermination: true };
  s.events = [];
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.scenarios[0]!.weekLimit = 100;
  s.housing[0]!.weeklyCostCents = 0;
  s.needDriftPerWeek = { health: 0, energy: 0, happiness: 0, satiety: 0, stress: 0 };
  extra(s);
};
type Game = ReturnType<typeof play>;
const standing = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning.performance!;
const held = (game: Game) => game.kind.player.career.currentEmployment;
const week = (game: Game, worked: boolean) => {
  if (worked) expect(game.plan("work").ok).toBe(true);
  const shown = standing(game);
  const result = game.endWeek();
  expect(result.ok).toBe(true);
  // The view never says one thing and the week another.
  if (held(game)) {
    expect(held(game)).toMatchObject({ performance: shown.nextPerformance, warnings: shown.nextWarnings });
    expect(shown.dismissed).toBe(false);
  } else expect(shown.dismissed).toBe(true);
  return { shown, result };
};

describe("S219 — performance", () => {
  it("S219.1 each factor counts by its weight, and a negative one by how low it is", () => {
    const game = play([factors([
      { ...ATTENDANCE, weight: 4 }, { source: "skill", key: "none-yet", weight: 2 },
      { source: "need", key: "energy", weight: 2 }, { source: "need", key: "stress", weight: -2 },
    ], 0, (s) => { s.skills = []; })]).hire();
    game.plan("work");
    const { energy, stress } = game.kind.player.needs;
    const shown = standing(game);
    expect(shown.factors.map((f) => f.value)).toEqual([100, 0, energy, stress]);
    expect(shown.target).toBe(Math.round((400 + 2 * energy + 2 * (100 - stress)) / 10));
  });

  it("S219.2 work done tired and stressed is worth less than the same work done well", () => {
    const list: Factors = [ATTENDANCE, { source: "need", key: "energy", weight: 1 }, { source: "need", key: "stress", weight: -1 }];
    const after = (energy: number, stress: number) => {
      const game = play([factors(list, 0, (s) => { s.needDriftPerWeek = { health: 0, energy, happiness: 0, satiety: 0, stress }; })]).hire();
      for (let i = 0; i < 12; i++) week(game, true);
      return held(game)!.performance;
    };
    expect(after(-40, 40)).toBeLessThan(after(40, -40) - 40);
  });

  it("S219.3 a gap is always closed in the end", () => {
    const game = play([factors([ATTENDANCE])]).hire();
    for (let i = 0; i < 30; i++) week(game, true);
    expect(held(game)!.performance).toBe(100);
    for (let i = 0; i < 40; i++) week(game, false);
    expect(held(game)!.performance).toBe(0);
  });

  it("S219.4 a score below the minimum warns, says why, and ends in dismissal", () => {
    const game = play([factors([ATTENDANCE], 45)]).hire();
    // 50 falls to 40, then further: two warnings, then out.
    const first = week(game, false);
    expect(first.shown).toMatchObject({ nextWarnings: 1, causes: [{ code: "performance_too_low", messageKey: expect.stringContaining("performance_warning") }] });
    expect(first.result.messages.map((m) => m.key)).toContain("simulation.reason.performance_warning");
    expect(first.result.changes.map((c) => c.reason)).toEqual(expect.arrayContaining(["performance_changed", "termination_warning"]));
    expect(held(game)).toMatchObject({ warnings: 1, warningCauses: ["performance_too_low"] });
    expect(standing(game).warningCauses).toEqual(["performance_too_low"]);
    week(game, false);
    const last = week(game, false);
    expect(held(game)).toBeUndefined();
    expect(last.result.messages.map((m) => m.key)).toContain("simulation.reason.performance_too_low");
    expect(game.kind.player.career.history.at(-1)!.endReason).toBe("performance_too_low");
  });

  it("S219.5 improving stops the warnings at once and passing the minimum clears them", () => {
    const game = play([factors([ATTENDANCE], 45)]).hire();
    week(game, false);
    week(game, false);
    expect(held(game)).toMatchObject({ performance: 32, warnings: 2 });
    // A third bad week would end it. A good one does not, though 46 has to be reached for a clean slate.
    const { shown } = week(game, true);
    expect(shown).toMatchObject({ recovering: false, nextPerformance: 46, nextWarnings: 0, causes: [] });
    expect(held(game)).not.toHaveProperty("warningCauses");
  });

  it("S219.6 a week that improves but is still short keeps the warnings and adds none", () => {
    const game = play([factors([ATTENDANCE], 60, (s) => { s.jobs[0]!.performance.warningsBeforeTermination = 3; })]).hire();
    week(game, false);
    week(game, false);
    week(game, false);
    expect(held(game)).toMatchObject({ performance: 26, warnings: 3 });
    const { shown } = week(game, true);
    expect(shown).toMatchObject({ recovering: true, nextWarnings: 3, causes: [] });
    expect(held(game)).toMatchObject({ performance: 41, warnings: 3, warningCauses: ["performance_too_low"] });
    for (let i = 0; i < 2; i++) week(game, true);
    expect(held(game)!.warnings).toBe(0);
  });

  it("S219.7 a job's own rule warns in its own words", () => {
    const game = play([factors([ATTENDANCE], 0, (s) => {
      s.attendanceTracking = { windowWeeks: 2 };
      s.jobs[0]!.terminationRules = [{
        code: "attendance_too_low", warningsBeforeTermination: 1, messageKey: "s212.title", warningMessageKey: "s212.title",
        condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
      }];
    })]).hire();
    const { shown, result } = week(game, false);
    expect(shown.causes).toEqual([{ code: "attendance_too_low", messageKey: "s212.title" }]);
    expect(result.messages.map((m) => m.key)).toContain("s212.title");
    expect(held(game)!.warningCauses).toEqual(["attendance_too_low"]);
  });

  it("S219.8 a poor score holds back a promotion a good one earns", () => {
    const promoted = (worked: boolean) => {
      const game = play([factors([ATTENDANCE], 0, (s) => {
        s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 4, minimumPerformance: 60, requirements: [], contested: false, baseChance: 100 }];
      })]).hire();
      for (let i = 0; i < 8 && game.job === "job-cashier"; i++) week2(game, worked);
      return game.job;
    };
    const week2 = (game: Game, worked: boolean) => { if (worked) game.plan("work"); game.endWeek(); };
    expect(promoted(true)).toBe("job-accountant");
    expect(promoted(false)).toBe("job-cashier");
  });

  it("S219.9 a job without factors, and a campaign without the rule, move as they did", () => {
    for (const edit of [factors([]), factors([ATTENDANCE], 90, (s) => { delete s.performanceRules; })]) {
      const game = play([edit]).hire();
      expect(standing(game)).toBeUndefined();
      game.plan("work");
      const result = game.endWeek();
      expect(held(game)).toMatchObject({ performance: 58, warnings: 0 });
      expect(result.changes.map((c) => c.reason)).not.toContain("performance_changed");
    }
  });

  it("S219.10 refuses a factor it could not score, and accepts each one it can", () => {
    const loads = (factor: Record<string, unknown>) => {
      try { setup(factors([factor as never])); return "loads"; } catch (e) { return String(e); }
    };
    for (const factor of [
      { source: "attribute", key: "luck", weight: 1 }, { source: "attribute", key: "nerve", weight: 1 },
      { source: "housing", key: "quality", weight: 1 }, { source: "need", key: "sleep", weight: 1 },
      { source: "attendance", key: "other", weight: 1 }, { source: "need", key: "energy", weight: 0 }, { source: "need", key: "energy", weight: 0.5 },
    ]) expect(loads(factor)).toContain("invalid_tuning_value");
    expect(loads({ source: "item", key: "item-none", weight: 1 })).toContain("dangling_reference");
    for (const factor of [{ source: "attribute", key: "discipline", weight: 1 }, { source: "need", key: "stress", weight: -3 }]) {
      expect(loads(factor)).toBe("loads");
    }
  });

  it("S219.11 refuses factor weights too large to add up, and saves and loads at the most it takes", () => {
    const most = Math.floor(Number.MAX_SAFE_INTEGER / 100);
    const energy = (weight: number): Factors[number] => ({ source: "need", key: "energy", weight });
    for (const list of [[energy(1e308), energy(1e308)], [energy(1e307)], [energy(-1e307)], [energy(most), energy(-1)]]) {
      expect(() => setup(factors(list))).toThrow("invalid_tuning_value");
    }
    const game = play([factors([energy(most - 1), energy(-1)])]).hire();
    for (let i = 0; i < 3; i++) week(game, true);
    expect(Number.isInteger(held(game)!.performance)).toBe(true);
    expect(game.engine.deserialize(game.engine.serialize(game.state)).ok).toBe(true);
  });

  const move = (game: Game, jobId: string) => {
    game.apply(jobId);
    for (let i = 0; i < 6 && game.job !== jobId; i++) expect(game.endWeek().ok).toBe(true);
    expect(game.job).toBe(jobId);
  };

  it("S219.12 leaving a job and being hired back clears neither its warnings nor its score", () => {
    const game = play([factors([ATTENDANCE], 45, (s) => {
      s.attendanceTracking = { windowWeeks: 4 };
      s.jobs[0]!.performance.warningsBeforeTermination = 9;
    })]).hire();
    for (let i = 0; i < 12 && held(game)!.warnings === 0; i++) week(game, false);
    const before = { ...held(game)! };
    expect(before.warnings).toBe(1);
    move(game, "job-accountant");
    expect(held(game)).toMatchObject({ performance: 50, attendanceRatio: 100, warnings: 0 });
    const left = game.kind.player.career.formerStandings![0]!;
    expect(left.warnings).toBeGreaterThanOrEqual(1);
    move(game, "job-cashier");
    expect(held(game)).toMatchObject({ ...left, warningCauses: ["performance_too_low"] });
    expect(standing(game)).toMatchObject({ performance: left.performance, warnings: left.warnings });
    const saved = game.engine.deserialize(game.engine.serialize(game.state));
    expect(saved.ok && saved.value).toEqual(game.state);
  });

  it("S219.13 someone let go and hired back starts from the score they left with, and can work it off", () => {
    const game = play([factors([ATTENDANCE], 45, (s) => { s.attendanceTracking = { windowWeeks: 4 }; })]).hire();
    for (let i = 0; i < 20 && held(game); i++) week(game, false);
    const score = game.kind.player.career.history.at(-1)!.finalPerformance;
    expect(score).toBeLessThan(45);
    move(game, "job-cashier");
    expect(held(game)).toMatchObject({ performance: score, warnings: 0 });
    for (let i = 0; i < 12; i++) week(game, true);
    expect(held(game)).toMatchObject({ warnings: 0 });
    expect(held(game)!.performance).toBeGreaterThan(45);
  });

  it("S219.14 a promotion leaves the old job's standing behind, and a campaign without the rule keeps none", () => {
    const promote: Edit = (s) => {
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 1, minimumPerformance: 0, requirements: [], contested: false, baseChance: 100 }];
    };
    const ruled = play([factors([ATTENDANCE], 0, promote)]).hire();
    const plain = play([factors([ATTENDANCE], 0, promote), (s) => { delete s.performanceRules; }]).hire();
    for (const game of [ruled, plain]) for (let i = 0; i < 4; i++) game.endWeek();
    expect([ruled.job, plain.job]).toEqual(["job-accountant", "job-accountant"]);
    expect(ruled.kind.player.career.formerStandings).toMatchObject([{ jobId: "job-cashier" }]);
    expect(plain.kind.player.career).not.toHaveProperty("formerStandings");
  });

  it("S219.15 shows how near each dismissal is before the week that brings it, whatever the warnings were for", () => {
    const game = play([factors([ATTENDANCE], 45, (s) => {
      s.attendanceTracking = { windowWeeks: 4 };
      s.jobs[0]!.terminationRules = [{
        code: "attendance_too_low", warningsBeforeTermination: 5, messageKey: "s212.title", warningMessageKey: "s212.title",
        condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 80 },
      }];
    })]).hire();
    const near = (shown: SimulationPlanning["performance"]) => Object.fromEntries(shown!.limits.map((l) => [l.code, l.warningsLeft]));
    expect(near(standing(game))).toEqual({ attendance_too_low: 4, performance_too_low: 1 });
    const weeks: ReturnType<typeof week>[] = [];
    while (held(game)) weeks.push(week(game, false));
    // Missed work alone gave the first warnings; the first low score is then already one too many.
    const last = weeks.at(-1)!.shown;
    const before = weeks.at(-2)!.shown;
    expect(weeks.slice(0, -1).flatMap((w) => w.shown.causes.map((c) => c.code))).not.toContain("performance_too_low");
    expect(before).toMatchObject({ dismissed: false, nextWarnings: weeks.length - 1 });
    expect(near(before)["performance_too_low"]).toBe(0);
    expect(last).toMatchObject({ dismissed: true, warnings: weeks.length - 1 });
    expect(last.causes.map((c) => c.code)).toContain("performance_too_low");
    expect(game.kind.player.career.history.at(-1)!.endReason).toBe("performance_too_low");
  });

  const said = (result: ReturnType<Game["endWeek"]>) => result.messages.map((m) => m.key.replace("simulation.reason.", ""));
  const attended: Edit = (s) => {
    s.employmentRules = { allowJobChange: true, enforceTermination: true, payRequiresAttendance: true };
  };

  it("S219.16 every bad week names its causes, in a last week and beside a rival too", () => {
    const endings: Record<string, Edit> = {
      ordinary: () => {},
      "last week": (s) => { s.scenarios[0]!.weekLimit = 5; },
      rivals: (s) => { s.rivalRules = "full"; },
    };
    for (const [name, ending] of Object.entries(endings)) {
      const game = play([factors([ATTENDANCE], 45), attended, ending]).hire();
      expect(game.kind.calendar.currentWeek, name).toBe(3);
      expect(said(week(game, false).result), name).toEqual(expect.arrayContaining(["performance_warning", "wage_lost"]));
      expect(said(week(game, false).result), name).toEqual(expect.arrayContaining(["performance_warning", "wage_lost"]));
      const last = game.endWeek();
      expect(said(last), name).toEqual(expect.arrayContaining(["performance_too_low", "wage_lost"]));
      expect(game.state.status, name).toBe(name === "last week" ? "ended" : "active");
    }
  });

  it("S219.17 a game lost in the week of a warning still says why", () => {
    const game = play([factors([ATTENDANCE], 45), attended, (s) => {
      s.goals = [{ ...SOURCE_GOAL, conditions: { field: "player.finances.cashCents", operator: "greater_than", value: 1e12 },
        failureConditions: { field: "player.career.currentEmployment.warnings", operator: "greater_or_equal", value: 1 } }];
      s.scenarios[0]!.goalIds = [SOURCE_GOAL.id];
    }]).hire();
    const last = game.endWeek();
    expect(game.state.status).toBe("ended");
    expect(said(last)).toEqual(expect.arrayContaining(["performance_warning", "wage_lost"]));
  });

  it("S219.18 a week worked, or without pay due, does not say pay was lost", () => {
    const game = play([factors([ATTENDANCE], 45), attended]);
    expect(said(game.endWeek())).not.toContain("wage_lost");
    game.hire();
    expect(said(week(game, true).result)).not.toContain("wage_lost");
  });

  it("S219.19 a promotion a poor score holds back says so, once it is the only thing in the way", () => {
    const path = (minimumWeeksInRole: number, requirements: never[] = []): Edit => (s) => {
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole, minimumPerformance: 60, requirements, contested: false, baseChance: 100 }];
    };
    const early = play([factors([ATTENDANCE], 0, path(9))]).hire();
    expect(said(week(early, false).result)).not.toContain("promotion_held_back");
    const game = play([factors([ATTENDANCE], 0, path(1))]).hire();
    week(game, false);
    const { result } = week(game, false);
    expect(said(result)).toContain("promotion_held_back");
    expect(result.changes).toContainEqual(expect.objectContaining({ path: "player.career.promotion.job-accountant.outcome", reason: "promotion_held_back" }));
    expect(game.job).toBe("job-cashier");
  });

  it("S219.20 a promotion into a job left with warnings starts clean, with the score that earned it", () => {
    const list: Edit = (s) => {
      s.jobs[1]!.performance = { ...s.jobs[1]!.performance, factors: [ATTENDANCE], minimumAcceptable: 45, warningsBeforeTermination: 9 };
      s.jobs[1]!.terminationRules = [];
      s.jobs[1]!.promotionPaths = [];
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 3, minimumPerformance: 60, requirements: [], contested: false, baseChance: 100 }];
    };
    const game = play([factors([ATTENDANCE], 0, list)]);
    move(game, "job-accountant");
    for (let i = 0; i < 4; i++) game.endWeek();
    game.apply("job-cashier");
    for (let i = 0; i < 6 && game.job !== "job-cashier"; i++) game.endWeek();
    const { warnings } = game.kind.player.career.formerStandings!.find((s) => s.jobId === "job-accountant")!;
    expect(warnings).toBeGreaterThan(0);
    let last = game.endWeek();
    for (let i = 0; i < 12 && game.job === "job-cashier"; i++) { game.plan("work"); last = game.endWeek(); }
    expect(game.job).toBe("job-accountant");
    expect(held(game)).toMatchObject({ warnings: 0, attendanceRatio: 100 });
    expect(held(game)).not.toHaveProperty("warningCauses");
    expect(held(game)!.performance).toBeGreaterThanOrEqual(60);
    expect(said(last)).toContain("job_promoted");
    expect(said(last)).not.toContain("job_standing_kept");
  });

  it("S219.21 a warning rule without words of its own is refused, since the engine cannot name the cause", () => {
    expect(() => setup(factors([ATTENDANCE], 45, (s) => {
      s.jobs[0]!.terminationRules = [{
        code: "attendance_too_low", warningsBeforeTermination: 1, messageKey: "s212.title",
        condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
      }];
    }))).toThrow("terminationRules.0.warningMessageKey");
  });

  /** Left the upper post with warnings, earned the way back below, and is about to be judged there. */
  const promotedBack = (upper: Partial<{ limit: number; minimum: number }> = {}, extra: Edit = () => {}) => {
    const game = play([factors([ATTENDANCE], 0, (s) => {
      s.jobs[1]!.performance = {
        ...s.jobs[1]!.performance, factors: [{ source: "skill", key: "none-yet", weight: 1 }],
        minimumAcceptable: upper.minimum ?? 45, warningsBeforeTermination: upper.limit ?? 2,
      };
      s.skills = [];
      s.jobs[1]!.terminationRules = [];
      s.jobs[1]!.promotionPaths = [];
      s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 1, minimumPerformance: 0, requirements: [], contested: false, baseChance: 100 }];
      extra(s);
    })]).hire();
    const saved = structuredClone(game.state);
    const { career } = (saved.kindState as Game["kind"]).player;
    career.currentEmployment!.performance = 47;
    career.formerStandings = [{ jobId: "job-accountant", performance: 40, attendanceRatio: 60, warnings: upper.limit ?? 2, warningCauses: ["performance_too_low"] }];
    game.load(saved);
    game.endWeek();
    expect(game.job).toBe("job-accountant");
    return game;
  };

  it("S219.22 a promotion never leads to a dismissal in its first week, even where no warning is allowed", () => {
    for (const limit of [0, 2]) {
      const game = promotedBack({ limit });
      expect(held(game)).toMatchObject({ warnings: 0 });
      // `limits` is what is left once the week is over, so it needs nothing beside it to be true.
      expect(standing(game)).toMatchObject({ dismissed: false, nextWarnings: 1 });
      expect(standing(game).limits).toEqual([expect.objectContaining({ code: "performance_too_low", warningsLeft: Math.max(0, limit - 1) })]);
      expect(said(week(game, false).result)).toContain("performance_warning");
      const saved = game.engine.deserialize(game.engine.serialize(game.state));
      expect(saved.ok && saved.value).toEqual(game.state);
    }
  });

  /** Fails every week until dismissed: how many weeks the post lasted, checking the warnings shown. */
  const lasted = (game: Game, fail: (game: Game) => void) => {
    let left: number | undefined;
    for (let weeks = 1; weeks <= 30; weeks++) {
      fail(game);
      const shown = standing(game);
      if (left !== undefined) expect(shown.dismissed).toBe(left === 0);
      left = shown.limits[0]!.warningsLeft;
      game.endWeek();
      if (!held(game)) return weeks;
    }
    return Infinity;
  };
  /** Hired into the upper post by applying, with the same rules. */
  const applied = (limit: number) => {
    const game = promotedBack({ limit });
    const saved = structuredClone(game.state);
    Object.assign((saved.kindState as Game["kind"]).player.career.currentEmployment!, { performance: 50 });
    (saved.kindState as Game["kind"]).player.career.formerStandings = [];
    game.load(saved);
    return game;
  };

  it("S219.23 a promoted player who goes on failing is dismissed as soon as a newcomer, however hard they work", () => {
    const works = (game: Game) => { expect(game.plan("work").ok).toBe(true); };
    for (const [limit, weeks] of [[0, 2], [1, 2], [2, 3]] as const) {
      const newcomer = lasted(applied(limit), works);
      expect(lasted(promotedBack({ limit }), works)).toBe(newcomer);
      expect(newcomer).toBe(weeks);
    }
  });

  it("S219.24 hours that never fit the week do not hold a post for good", () => {
    const unfit = (game: Game) => {
      const saved = structuredClone(game.state);
      (saved.kindState as Game["kind"]).player.flags["uncommitted:job"] = true;
      game.load(saved);
    };
    expect(lasted(promotedBack(), unfit)).toBe(3);
    expect(lasted(applied(2), unfit)).toBe(3);
  });

  it("S219.25 a promotion with no chance is not one the score held back", () => {
    const told = (baseChance: number) => {
      const game = play([factors([ATTENDANCE], 0, (s) => {
        s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 0, minimumPerformance: 90, requirements: [], contested: false, baseChance }];
      })]).hire();
      return said(week(game, false).result).includes("promotion_held_back");
    };
    expect(told(0)).toBe(false);
    expect(told(1)).toBe(true);
  });

  it("S219.26 a low attendance that comes back without a warning is said too", () => {
    const game = play([factors([ATTENDANCE], 0, (s) => { s.attendanceTracking = { windowWeeks: 4 }; })]).hire();
    const saved = structuredClone(game.state);
    (saved.kindState as Game["kind"]).player.career.formerStandings = [{ jobId: "job-accountant", performance: 70, attendanceRatio: 75, warnings: 0 }];
    game.load(saved);
    game.apply("job-accountant");
    let last = game.endWeek();
    for (let i = 0; i < 5 && game.job !== "job-accountant"; i++) last = game.endWeek();
    expect(held(game)).toMatchObject({ attendanceRatio: 75, performance: 70 });
    expect(said(last)).toContain("job_standing_kept");
    expect(last.changes).toContainEqual(expect.objectContaining({ path: "player.career.currentEmployment.attendanceRatio", value: 75, reason: "job_standing_kept" }));
  });
});

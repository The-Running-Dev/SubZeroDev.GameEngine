/** S218 — a raise can be asked for every few weeks, up to a ceiling no change of job gets around. */
import { describe, expect, it } from "vitest";
import type { SimulationPlanning } from "./planning.js";
import { raiseStanding } from "./performance.js";
import { SIMULATION_REASON_MESSAGES } from "./reasons.js";
import { type Edit, play } from "./review.s212.test-support.js";
import type { SimulationCampaign } from "./campaign.js";

const RULES = { waitWeeks: 8, ceilingBasisPoints: 1500, charismaPercent: 50, performancePercent: 50 };
const BASE = 20000;
const office = (rules: Partial<typeof RULES> = {}, step = 500): Edit => (s) => {
  s.locations[0]!.actionTypes.push("negotiate_job_terms");
  s.raises = { ...RULES, ...rules };
  s.negotiateRaiseBasisPoints = step;
  s.events = [];
  s.goals = [];
  s.scenarios[0]!.goalIds = [];
  s.scenarios[0]!.weekLimit = 200;
  s.housing[0]!.weeklyCostCents = 0;
  s.employmentRules = { allowJobChange: true };
};
const sure: Partial<typeof RULES> = { charismaPercent: 10_000, performancePercent: 0 };
type Game = ReturnType<typeof play>;
const planningOf = (game: Game) => (game.engine.view(game.state, "player").kindView as { planning: SimulationPlanning }).planning;
const refusal = (result: ReturnType<Game["plan"]>) => (result.ok ? "accepted" : JSON.stringify(result.errors));
const ask = (game: Game) => refusal(game.plan("negotiate_job_terms"));
const pay = (game: Game) => game.kind.player.career.currentEmployment!.weeklyPayCents;
const wait = (game: Game, weeks: number) => { for (let i = 0; i < weeks; i++) expect(game.endWeek().ok).toBe(true); };

/** Asks every week it is allowed to, for `weeks` weeks; the weeks asked in. */
function press(game: Game, weeks: number): number[] {
  const asked: number[] = [];
  for (let i = 0; i < weeks; i++) {
    if (ask(game) === "accepted") asked.push(game.kind.calendar.currentWeek);
    wait(game, 1);
  }
  return asked;
}

describe("S218 — raises", () => {
  it("S218.1 one request is heard every eight weeks, won or lost", () => {
    for (const rules of [sure, { charismaPercent: 0, performancePercent: 0 }]) {
      const game = play([office({ ...rules, ceilingBasisPoints: 100_000 })]).hire();
      const asked = press(game, 25);
      expect(asked.length).toBe(4);
      expect(asked.slice(1).map((w, i) => w - asked[i]!)).toEqual([8, 8, 8]);
    }
  });

  it("S218.2 a second request in the same plan is refused before the week ends", () => {
    const game = play([office()]).hire();
    expect(ask(game)).toBe("accepted");
    expect(ask(game)).toContain("raise_too_soon");
    game.act("plan.remove", { index: 0 });
    expect(ask(game)).toBe("accepted");
  });

  it("S218.3 raises stop exactly at the ceiling, and then are refused", () => {
    const game = play([office({ ...sure, waitWeeks: 1 }, 700)], "s3").hire();
    press(game, 40);
    expect(pay(game)).toBe(BASE * 1.15);
    expect(ask(game)).toContain("raise_ceiling_reached");
    expect(planningOf(game).raise).toMatchObject({ weeklyPayCents: 23000, baseWeeklyPayCents: BASE, ceilingWeeklyPayCents: 23000, raiseCents: 0 });
  });

  it("S218.4 neither a new job nor being hired back clears the wait or lifts the ceiling", () => {
    const game = play([office({ ...sure, waitWeeks: 20 })]).hire();
    expect(ask(game)).toBe("accepted");
    const asked = game.kind.calendar.currentWeek;
    for (const job of ["job-accountant", "job-cashier"]) {
      for (let i = 0; i < 6 && game.job !== job; i++) { game.apply(job); wait(game, 1); }
      expect(game.job).toBe(job);
      expect(ask(game)).toContain("raise_too_soon");
      expect(planningOf(game).raise!.nextRequestWeek).toBe(asked + 20);
    }
    expect(pay(game)).toBe(BASE);
    press(game, 120);
    expect(pay(game)).toBeLessThanOrEqual(BASE * 1.15);
  });

  it("S218.5 the wait outlasts being out of work", () => {
    const game = play([office({ ...sure, waitWeeks: 30 }), (s) => {
      s.employmentRules = { allowJobChange: true, enforceTermination: true };
      s.jobs[0]!.terminationRules = [{
        code: "gone", warningsBeforeTermination: 0, messageKey: "s212.title",
        condition: { field: "player.career.currentEmployment.weeklyPayCents", operator: "greater_than", value: BASE },
      }];
    }]).hire();
    expect(ask(game)).toBe("accepted");
    wait(game, 1);
    const requested = game.kind.player.career.raiseRequestedWeek!;
    expect(game.job).toBeUndefined();
    game.hire();
    expect(game.job).toBe("job-cashier");
    expect(game.kind.player.career.raiseRequestedWeek).toBe(requested);
    expect(ask(game)).toContain("raise_too_soon");
  });

  it("S218.6 the chance shown is charisma and performance, weighed, and between 5 and 95", () => {
    const chance = (rules: Partial<typeof RULES>, charisma: number, performance: number) => {
      const game = play([office(rules)]).hire();
      const state = structuredClone(game.state);
      const player = (state.kindState as Game["kind"]).player;
      player.attributes.charisma = charisma;
      player.career.currentEmployment!.performance = performance;
      const { planning } = game.engine.view(state, "player").kindView as { planning: SimulationPlanning };
      return planning.options.find((o) => o.actionType === "negotiate_job_terms")!.successChance;
    };
    expect(chance({}, 40, 80)).toBe(60);
    expect(chance({}, 40, 20)).toBe(30);
    expect(chance({}, 80, 20)).toBe(50);
    expect(chance({}, 0, 0)).toBe(5);
    expect(chance({}, 100, 100)).toBe(95);
  });

  it("S218.7 the plan shows both ways it can go, and that the wait starts either way", () => {
    const game = play([office()]).hire();
    ask(game);
    const [entry] = planningOf(game).entries;
    expect(entry!.changes.map((c) => c.reason)).toContain("raise_requested");
    expect(entry!.outcomes!.map((o) => [o.result, o.changes.length])).toEqual([["success", 1], ["failure", 0]]);
    expect(entry!.outcomes![0]!.changes[0]).toMatchObject({ op: "increment", value: 1000 });
  });

  it("S218.8 replanning the request does not change how it comes out", () => {
    const results = new Set([0, 1, 2, 3].map((extra) => {
      const game = play([office({ charismaPercent: 0, performancePercent: 100 })], "s8").hire();
      for (let i = 0; i < extra; i++) { game.plan("rest"); game.act("plan.clear"); }
      ask(game);
      wait(game, 1);
      return pay(game);
    }));
    expect(results.size).toBe(1);
  });

  it("S218.9 the ceiling is exact for any wage a job can name", () => {
    const at = (base: number, held: number) => raiseStanding(
      { currentEmployment: { jobId: "j", weeklyPayCents: held }, history: [] } as never, 1,
      { raises: RULES, jobs: [{ id: "j", compensation: { baseWeeklyPayCents: base } }] } as unknown as SimulationCampaign,
    )!;
    expect(at(33, 33)).toMatchObject({ ceilingWeeklyPayCents: 37, raiseCents: 1 });
    expect(at(1, 1)).toMatchObject({ ceilingWeeklyPayCents: 1, raiseCents: 0 });
    const most = Number.MAX_SAFE_INTEGER;
    expect(at(most, most)).toMatchObject({ ceilingWeeklyPayCents: most, raiseCents: 0 });
    // Pay already past the ceiling is left where it is.
    expect(at(100, 200)).toMatchObject({ ceilingWeeklyPayCents: 115, raiseCents: 0 });
  });

  it("S218.10 without the rules nothing is recorded, shown or refused", () => {
    const game = play([office(), (s) => { delete s.raises; }]).hire();
    expect(ask(game)).toBe("accepted");
    expect(ask(game)).toBe("accepted");
    expect(planningOf(game)).not.toHaveProperty("raise");
    game.endWeek();
    expect(game.kind.player.career).not.toHaveProperty("raiseRequestedWeek");
  });

  it("S218.11 says a raise would come to nothing where it would, and names the ceiling only at the ceiling", () => {
    const wage = (cents: number): Edit => (s) => { s.jobs[0]!.compensation = { baseWeeklyPayCents: cents }; };
    expect(ask(play([office(sure), wage(19)]).hire())).toContain("raise_too_small");
    expect(ask(play([office(sure, 0)]).hire())).toContain("raise_too_small");
    expect(ask(play([office(sure), wage(20)]).hire())).toBe("accepted");
    expect(ask(play([office({ ...sure, ceilingBasisPoints: 0 })]).hire())).toContain("raise_ceiling_reached");
    expect(ask(play([office(sure), wage(0)]).hire())).toContain("raise_ceiling_reached");
  });

  it("S218.12 refuses a ceiling no wage record could hold", () => {
    const most = Number.MAX_SAFE_INTEGER;
    expect(() => play([office({ ceilingBasisPoints: most })])).toThrow("raises.ceilingBasisPoints");
    const game = play([office({ waitWeeks: most, ceilingBasisPoints: 100_000, charismaPercent: most, performancePercent: most }, most)]).hire();
    expect(ask(game)).toBe("accepted");
    wait(game, 3);
    expect(pay(game)).toBe(BASE * 11);
    expect(game.engine.deserialize(game.engine.serialize(game.state)).ok).toBe(true);
  });

  it("S218.13 a request turned down says so, and one that is won does not", () => {
    const never: Edit = (s) => { s.scenarios[0]!.weekLimit = 3; };
    const said = (rules: Partial<typeof RULES>, seed: string, ...edits: Edit[]) => {
      const game = play([office(rules), ...edits], seed).hire();
      expect(ask(game)).toBe("accepted");
      const before = pay(game);
      const messages = game.endWeek().messages.map((m) => m.key);
      return { won: pay(game) > before, told: messages.includes("simulation.reason.raise_refused") };
    };
    const results = [sure, { charismaPercent: 0, performancePercent: 0 }].flatMap((rules) =>
      ["a", "b", "c", "d"].flatMap((seed) => [said(rules, seed), said(rules, seed, never)]));
    for (const { won, told } of results) expect(told).toBe(!won);
    expect(new Set(results.map((r) => r.won)).size).toBe(2);
  });

  it("S218.14 a promotion that pays less than the raises had brought says so", () => {
    const promoted = (wage: number) => {
      const game = play([office({ ...sure, waitWeeks: 1 }), (s) => {
        s.jobs[1]!.compensation = { baseWeeklyPayCents: wage };
        s.jobs[0]!.promotionPaths = [{ toJobId: "job-accountant", minimumWeeksInRole: 6, minimumPerformance: 0, requirements: [], contested: false, baseChance: 100 }];
      }]).hire();
      for (let i = 0; i < 12; i++) {
        ask(game);
        const { messages } = game.endWeek();
        if (game.job === "job-accountant") return { pay: pay(game), told: messages.some((m) => m.key.endsWith("promotion_pay_lower")) };
      }
      throw new Error("never promoted");
    };
    expect(SIMULATION_REASON_MESSAGES.get("simulation.reason.promotion_pay_lower")).not.toContain("raise");
    expect(promoted(BASE + 100)).toEqual({ pay: BASE + 100, told: true });
    expect(promoted(BASE * 2)).toEqual({ pay: BASE * 2, told: false });
  });
});

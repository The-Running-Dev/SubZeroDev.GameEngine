/**
 * S213 — what the plan view says about the rest of the map, jobs and courses. Each claim is held to
 * what playing it does.
 */
import { describe, expect, it } from "vitest";
import type { Condition } from "../../core/condition/types.js";
import type { ActionType } from "./plan.js";
import { planningFor } from "./planning.js";
import { type Edit, base, play, projection } from "./review.s212.test-support.js";

const COURSE = "course-bookkeeping";
const planning = (game: ReturnType<typeof play>) => planningFor(game.kind, "player", projection(game));

/** home → park → office is 1 + 2; home → office direct is 5. The island has no way in, and the
 *  pit no `travel` out. */
const map: Edit = (s) => {
  const home = s.locations[0]!;
  const place = (id: string, connections: string[], travelTimeUnits: number, actionTypes: ActionType[]) => ({
    ...home, id, connections, travelTimeUnits, actionTypes,
    name: { key: `s213.${id}`, text: id }, description: { key: `s213.${id}.d`, text: id },
  });
  home.actionTypes = ["travel", "study", "work"];
  home.connections = ["office", "park", "pit"];
  s.locations = [
    home,
    place("park", ["home", "office"], 1, ["travel", "exercise"]),
    place("office", ["home", "park"], 2, ["travel", "search_for_work", "apply_for_job", "exercise"]),
    place("pit", ["cellar"], 1, ["exercise"]),
    place("cellar", ["home"], 1, ["travel", "exercise"]),
  ];
};
const longWay: Edit = (s) => { s.locations.find((l) => l.id === "park")!.connections = ["home"]; };

describe("S213 — destinations", () => {
  const at = (game: ReturnType<typeof play>, id: string) => planning(game).destinations.find((d) => d.locationId === id)!;

  it("S213.1 lists every other place, nearest first, then those no way leads to", () => {
    const { destinations } = planning(play([map, longWay]));
    expect(destinations.map((d) => [d.locationId, d.route, d.timeCost, d.available])).toEqual([
      ["park", ["park"], 1, true],
      ["pit", ["pit"], 1, true],
      ["office", ["office"], 2, true],
      ["cellar", [], undefined, false],
    ]);
    expect(at(play([map, longWay]), "cellar")).toMatchObject({ reasonCode: "wrong_location", moneyCostCents: 0 });
  });

  it("S213.1 takes the cheapest way, not the fewest stops, and planning the route costs what it says", () => {
    const far: Edit = (s) => {
      s.locations[0]!.connections = ["pit", "park"];
      s.locations.find((l) => l.id === "pit")!.connections = ["office"];
      s.locations.find((l) => l.id === "pit")!.actionTypes = ["travel"];
      s.locations.find((l) => l.id === "pit")!.travelTimeUnits = 4;
    };
    const game = play([map, far]);
    const office = at(game, "office");
    expect(office).toMatchObject({ route: ["park", "office"], timeCost: 3, available: true });
    for (const targetId of office.route) expect(game.plan("travel", { targetId }).ok).toBe(true);
    expect(planning(game)).toMatchObject({ locationId: "office", plannedTimeUnits: 3 });
  });

  it("S213.2 shows there exactly what arriving shows", () => {
    const game = play([map]);
    for (const { locationId, route, options } of planning(game).destinations.filter((d) => d.available)) {
      const there = play([map]);
      for (const targetId of route) there.plan("travel", { targetId });
      const listed = there.registry.campaigns.get("s212")!.content as { locations: { id: string; actionTypes: string[] }[] };
      const actions = listed.locations.find((l) => l.id === locationId)!.actionTypes.filter((a) => a !== "travel");
      expect(options).toEqual(planning(there).options.filter((o) => actions.includes(o.actionType)));
      expect(options.length).toBeGreaterThan(0);
    }
  });

  it("S213.3 names the shortfall where the week is too short, and offers nothing there", () => {
    const game = play([map, (s) => { s.locations.find((l) => l.id === "office")!.travelTimeUnits = 50; }]);
    const office = at(game, "office");
    const left = planning(game).remainingTimeUnits;
    expect(office).toMatchObject({ available: false, reasonCode: "insufficient_time", timeCost: 50, shortfallTimeUnits: 50 - left });
    expect(office.options.length).toBeGreaterThan(0);
    expect(office.options.every((o) => !o.available && o.reasonCode !== undefined)).toBe(true);
    // The last unit is enough.
    const exact = play([map, (s) => { s.locations.find((l) => l.id === "office")!.travelTimeUnits = left; }]);
    expect(at(exact, "office")).toMatchObject({ available: true });
    expect(at(exact, "office").shortfallTimeUnits).toBeUndefined();
  });

  it("S213.3 offers nothing in a place no way leads to, even what its resolver would allow", () => {
    const { available, options } = at(play([map]), "cellar");
    expect(available).toBe(false);
    expect(options.map((o) => [o.actionType, o.available, o.reasonCode])).toEqual([["exercise", false, "wrong_location"]]);
  });

  it("S213.2 leaves the time the way costs out of what can be done there", () => {
    const left = planning(play([map])).remainingTimeUnits;
    const game = play([map, (s) => { s.locations.find((l) => l.id === "park")!.travelTimeUnits = left; }]);
    expect(at(game, "park")).toMatchObject({ available: true, options: [{ actionType: "exercise", available: false, reasonCode: "insufficient_time" }] });
  });

  it("S213.4 says where an action is offered when this place does not list it", () => {
    const { options, destinations } = planning(play([map]));
    const option = (type: string) => options.find((o) => o.actionType === type)!;
    expect(option("exercise")).toMatchObject({ available: false, reasonCode: "wrong_location", offeredAt: ["park", "pit", "office"] });
    expect(option("search_for_work").offeredAt).toEqual(["office"]);
    expect(option("work").offeredAt).toBeUndefined();
    expect(option("eat").offeredAt).toBeUndefined();
    expect(options.filter((o) => o.reasonCode === "wrong_location").every((o) => o.offeredAt !== undefined)).toBe(true);
    expect(destinations.flatMap((d) => d.options).every((o) => o.offeredAt === undefined)).toBe(true);
  });
});

describe("S213 — planned entries", () => {
  it("S213.9 shows what each entry changes, and the time left after it", () => {
    const game = play([(s) => { s.locations[0]!.actionTypes.push("shop"); }]);
    game.plan("exercise");
    game.plan("search_for_work");
    const { entries, remainingTimeUnits } = planning(game);
    expect(entries.map((e) => e.ok)).toEqual([true, true]);
    expect(entries.map((e) => e.remainingTimeUnits)).toEqual([
      remainingTimeUnits + entries[1]!.timeCost, remainingTimeUnits,
    ]);
    for (const { changes } of entries) {
      expect(changes.length).toBeGreaterThan(0);
      expect(changes.every((c) => c.visible)).toBe(true);
    }
    // The week does the same, entry by entry, before anything else.
    game.endWeek();
    const shown = entries.flatMap((e) => e.changes);
    expect(game.week.filter((c) => c.visible).slice(0, shown.length)).toEqual(shown);
  });

  it("S213.9 gives a refused entry no changes", () => {
    const game = play([(s) => { delete s.planValidation; }]);
    game.plan("travel", { targetId: "home" });
    expect(planning(game).entries[0]).toMatchObject({ ok: false, changes: [], remainingTimeUnits: planning(game).remainingTimeUnits });
  });
});

describe("S213 — jobs", () => {
  const needs = (...conditions: Condition[]): Edit => (s) => {
    s.jobs[1]!.requirements = conditions.map((condition, i) => ({
      type: "skill", condition, failureCode: "requirement_unmet", message: { key: `s213.need.${i}`, text: "Need." },
    })) as never;
  };
  const accountant = (...conditions: Condition[]) => planning(play([needs(...conditions)])).jobs.find((j) => j.jobId === "job-accountant")!;

  it("S213.5 covers a job not posted yet, with what the player has and what it asks", () => {
    const skill = accountant({ field: "player.skills.bookkeeping", operator: "greater_or_equal", value: 25 });
    expect(skill).toMatchObject({ open: false, requirements: [{ met: false, operator: "greater_or_equal", currentValue: 0, targetValue: 25 }] });
    const never = accountant({ field: "player.skills.never-learned", operator: "greater_or_equal", value: 5 });
    expect(never.requirements[0]).toMatchObject({ met: false, currentValue: 0, targetValue: 5 });
    const game = play();
    game.plan("search_for_work");
    expect(planning(game).jobs.some((j) => j.open)).toBe(true);
    const hire = play().hire();
    expect(planning(hire).jobs.find((j) => j.jobId === hire.job)).toMatchObject({
      weeklyPayCents: hire.kind.player.career.currentEmployment!.weeklyPayCents, weeklyTimeUnits: hire.kind.calendar.committedTimeUnits,
    });
  });

  it("S213.6 reveals no withheld value, only whether the requirement is met", () => {
    const { requirements } = accountant(
      { field: "player.attributes.luck", operator: "greater_or_equal", value: 99 },
      { field: "player.counters.action_work", operator: "greater_or_equal", value: 1 },
      { field: "player.flags.secret", operator: "equals", value: true },
      { exists: { collection: "player.inventory", where: { field: "definitionId", operator: "equals", value: "x" } } },
      { field: "player.no.such", operator: "equals", value: 1 },
    );
    expect(requirements).toHaveLength(5);
    for (const r of requirements) expect(Object.keys(r).sort()).toEqual(["messageKey", "met", "type"]);
    expect(requirements.every((r) => !r.met)).toBe(true);
  });
});

describe("S213 — courses", () => {
  const lasting = (durationWeeks: number, rules: Record<string, number> = {}): Edit => (s) => {
    const course = s.courses[0]!;
    // Long enough to finish the course: neither ending can happen.
    s.goals[0]!.conditions = { field: "player.needs.energy", operator: "less_than", value: -1 };
    s.goals[0]!.failureConditions = { field: "player.needs.energy", operator: "less_than", value: -1 };
    course.durationWeeks = durationWeeks;
    course.failureRules = { ...course.failureRules, minimumAttendanceRatio: 50, maximumMissedSessions: 2, ...rules };
  };
  const enrolled = (edits: Edit[]) => {
    const game = play(edits);
    game.plan("enroll_course", { targetId: COURSE });
    game.endWeek();
    return game;
  };
  const standing = (game: ReturnType<typeof play>) => planning(game).courses[0]!;
  const week = (game: ReturnType<typeof play>, ...actions: string[]) => {
    for (const action of actions) expect(game.plan(action, { targetId: COURSE }).errors ?? []).toEqual([]);
    return game;
  };

  it("S213.7 counts this week among the weeks left, and follows the plan", () => {
    const game = enrolled([lasting(4)]);
    expect(standing(game)).toMatchObject({ weeksLeft: 4, risk: "at_risk", risks: ["attendance", "study"], requiredStudyUnits: 4 });
    week(game, "attend_class", "study");
    expect(standing(game)).toMatchObject({ weeksLeft: 4, risk: "none", risks: [], attendancePercent: 100, missedSessions: 0 });
    game.endWeek();
    expect(standing(game).weeksLeft).toBe(3);
  });

  it("S213.7 says what this week needs: the class, and enough study sessions to keep pace", () => {
    const game = enrolled([lasting(4, { minimumStudyUnitsPerWeek: 3 }), (s) => { s.studyUnitsPerSession = 2; }]);
    expect(standing(game)).toMatchObject({
      durationWeeks: 4, classThisWeek: "unplanned", studyUnitsPerWeek: 3, studyUnitsDue: 3, studySessionsNeeded: 2, requiredStudyUnits: 12,
    });
    week(game, "attend_class");
    for (let left = standing(game).studySessionsNeeded; left > 0; left -= 1) {
      expect(standing(game).risks).toEqual(["study"]);
      week(game, "study");
    }
    expect(standing(game)).toMatchObject({ classThisWeek: "planned", studyUnits: 4, studySessionsNeeded: 0, risk: "none" });
    game.endWeek();
    expect(standing(game)).toMatchObject({ classThisWeek: "unplanned", studyUnitsDue: 6, studySessionsNeeded: 1 });
  });

  it("S213.7 asks nothing in the week of enrolling", () => {
    const game = play([lasting(4)]);
    game.plan("enroll_course", { targetId: COURSE });
    expect(standing(game)).toMatchObject({ weeksLeft: 4, classThisWeek: "none", studySessionsNeeded: 0, risk: "none" });
  });

  it("S213.7 warns when no miss is left to spare, and has no course once none is active", () => {
    const game = enrolled([lasting(6, { minimumAttendanceRatio: 0, minimumStudyUnitsPerWeek: 0, maximumMissedSessions: 1 })]);
    expect(standing(game)).toMatchObject({ missedSessions: 1, risk: "at_risk", risks: ["missed_sessions"] });
    expect(planning(play()).courses).toEqual([]);
  });

  /** Every way to attend or skip each week, studying always: a course called certain to fail
   *  fails however it is finished, and one that is not can still be passed. */
  it("S213.8 calls a failure certain exactly when no way of finishing passes", () => {
    const WEEKS = 5;
    for (const [minimumAttendanceRatio, maximumMissedSessions] of [[50, 2], [80, 5], [0, 1], [70, 0]] as const) {
      const edits = [lasting(WEEKS, { minimumAttendanceRatio, maximumMissedSessions })];
      const outcome = new Map<string, boolean>();
      const risk = new Map<string, string>();
      for (let bits = 0; bits < 2 ** WEEKS; bits += 1) {
        const game = enrolled(edits);
        let path = "";
        for (let w = 0; w < WEEKS; w += 1) {
          risk.set(path, standing(game).risk);
          const attends = (bits >> w) & 1;
          week(game, "study", ...(attends ? ["attend_class"] : []));
          game.endWeek();
          path += attends;
        }
        outcome.set(path, game.kind.player.education.completedCourseIds.includes(COURSE));
      }
      const passable = (path: string) => [...outcome].some(([full, passed]) => passed && full.startsWith(path));
      for (const [path, said] of risk) expect([path, said === "certain"]).toEqual([path, !passable(path)]);
    }
  });

  it("S213.8 counts a week whose hours did not fit as a miss the player cannot avoid", () => {
    const game = enrolled([lasting(4, { maximumMissedSessions: 0 }), base, (s) => {
      s.needThresholds = [{ need: "energy", atOrBelow: 100, committedTimeUnits: 40 }];
      s.corrections = "apply";
    }]);
    expect(game.kind.player.flags[`uncommitted:course:${COURSE}`]).toBe(true);
    expect(standing(game)).toMatchObject({ weeksLeft: 4, classThisWeek: "none", missedSessions: 1, risk: "certain", risks: ["missed_sessions"] });
  });

  it("S213.7 warns of stress past the course's limit", () => {
    const game = week(enrolled([lasting(4, { maximumStress: 0 })]), "attend_class", "study");
    expect(game.kind.player.needs.stress).toBeGreaterThan(0);
    expect(standing(game)).toMatchObject({ risk: "at_risk", risks: ["stress"] });
  });
});

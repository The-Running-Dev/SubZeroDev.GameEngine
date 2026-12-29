/**
 * S213 — what the plan view says about the rest of the map, jobs and courses. Each claim is held to
 * what playing it does.
 */
import { describe, expect, it } from "vitest";
import type { Condition } from "../../core/condition/types.js";
import type { ActionType } from "./plan.js";
import { planningFor } from "./planning.js";
import { type Edit, base, bike, owns, play, projection } from "./review.s212.test-support.js";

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
    const open = (locationId: string) => ({ locationId, reachableNow: true });
    const option = (type: string) => options.find((o) => o.actionType === type)!;
    expect(option("exercise")).toMatchObject({ available: false, reasonCode: "wrong_location", offeredAt: [open("park"), open("pit"), open("office")] });
    expect(option("search_for_work").offeredAt).toEqual([open("office")]);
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
          const said = standing(game);
          game.endWeek();
          const held = game.kind.player.education.enrollments[0]!;
          expect([path, attends, said.weekOutcome]).toEqual([path, attends, { active: "continues", completed: "completes", failed: "fails" }[held.status as string]]);
          expect(said.missedSessions).toBe(held.missedSessions);
          if (said.weekOutcome === "completes") expect(said.risk).toBe("none");
          else if (said.weekOutcome === "fails" || said.missesLeft === 0) expect(said.risk).not.toBe("none");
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

  it("S213.13 says no miss is left to spare while classes remain, even where none was ever allowed", () => {
    const strict = lasting(3, { minimumAttendanceRatio: 0, minimumStudyUnitsPerWeek: 0, maximumMissedSessions: 0 });
    const game = play([strict]);
    game.plan("enroll_course", { targetId: COURSE });
    expect(standing(game)).toMatchObject({ classThisWeek: "none", missesLeft: 0, risk: "at_risk", risks: ["missed_sessions"], weekOutcome: "continues" });
    game.endWeek();
    // Not planned yet: this week's class would be the miss that fails it, and can still be planned.
    expect(standing(game)).toMatchObject({ missedSessions: 1, risk: "at_risk", risks: ["missed_sessions"] });
    for (const weekOutcome of ["continues", "continues", "completes"]) {
      week(game, "attend_class");
      expect(standing(game)).toMatchObject(weekOutcome === "completes"
        ? { missedSessions: 0, missesLeft: 0, risk: "none", risks: [], weekOutcome }
        : { missedSessions: 0, missesLeft: 0, risk: "at_risk", risks: ["missed_sessions"], weekOutcome });
      game.endWeek();
    }
    expect(game.kind.player.education.completedCourseIds).toContain(COURSE);
  });

  it("S213.13 does not call a course at risk in the week it completes with every miss used", () => {
    const game = enrolled([lasting(3, { minimumAttendanceRatio: 0, minimumStudyUnitsPerWeek: 0, maximumMissedSessions: 2 })]);
    game.endWeek();
    expect(standing(game)).toMatchObject({ missedSessions: 2, missesLeft: 0, risk: "at_risk", risks: ["missed_sessions"], weekOutcome: "continues" });
    game.endWeek();
    // Without the last class it fails; with it, it completes at exactly the limit.
    expect(standing(game)).toMatchObject({ missedSessions: 3, risk: "at_risk", risks: ["missed_sessions"], weekOutcome: "fails" });
    week(game, "attend_class");
    expect(standing(game)).toMatchObject({ missedSessions: 2, missesLeft: 0, risk: "none", risks: [], weekOutcome: "completes" });
    game.endWeek();
    expect(game.kind.player.education.completedCourseIds).toContain(COURSE);
  });

  it("S213.13 names only the rules a failing last week breaks, and catches up on study", () => {
    const game = enrolled([lasting(2, { minimumStudyUnitsPerWeek: 2 })]);
    week(game, "attend_class");
    expect(standing(game)).toMatchObject({ studySessionsNeeded: 2, risks: ["study"], weekOutcome: "continues" });
    game.endWeek();
    week(game, "attend_class", "study", "study", "study");
    expect(standing(game)).toMatchObject({ studySessionsNeeded: 1, risk: "at_risk", risks: ["study"], weekOutcome: "fails" });
    week(game, "study");
    expect(standing(game)).toMatchObject({ studySessionsNeeded: 0, risk: "none", risks: [], weekOutcome: "completes" });
    game.endWeek();
    expect(game.kind.player.education.completedCourseIds).toContain(COURSE);
  });

  it("S213.13 judges two courses apart", () => {
    const pair: Edit = (s) => { s.courses = [s.courses[0]!, { ...s.courses[0]!, id: "course-second", weeklyTimeCost: 1 }]; };
    const game = play([lasting(3), pair]);
    for (const targetId of [COURSE, "course-second"]) expect(game.plan("enroll_course", { targetId }).ok).toBe(true);
    game.endWeek();
    week(game, "attend_class", "study");
    expect(planning(game).courses.map((c) => [c.courseId, c.classThisWeek, c.risk])).toEqual([
      [COURSE, "planned", "none"], ["course-second", "unplanned", "at_risk"],
    ]);
  });

  it("S213.13 judges stress by the figure the week's end judges, at the limit and past it", () => {
    for (const over of [0, 1]) {
      const probe = week(enrolled([lasting(1)]), "attend_class", "study");
      const { stress } = probe.kind.player.needs;
      expect(stress).toBeGreaterThan(0);
      const game = week(enrolled([lasting(1, { maximumStress: stress - over })]), "attend_class", "study");
      const { weekOutcome, risks } = standing(game);
      game.endWeek();
      const passed = game.kind.player.education.completedCourseIds.includes(COURSE);
      expect([weekOutcome, risks, passed]).toEqual(over ? ["fails", ["stress"], false] : ["completes", [], true]);
    }
  });

  it("S213.7 warns of stress past the course's limit", () => {
    const game = week(enrolled([lasting(4, { maximumStress: 0 })]), "attend_class", "study");
    expect(game.kind.player.needs.stress).toBeGreaterThan(0);
    expect(standing(game)).toMatchObject({ risk: "at_risk", risks: ["stress"] });
  });
});

type Game = ReturnType<typeof play>;

/** Every way a review found the view could say something the game does not do. */
describe("S213 — planned entries that draw", () => {
  const serviced = (chance: number, copies = 1): Edit[] => [bike({
    maintenanceRules: [{
      intervalWeeks: 4, costCents: 700, timeCost: 0, conditionLossIfSkipped: 10, breakageChanceAtZeroCondition: 0,
      skillCheck: { difficulty: 0, minimumChance: chance, maximumChance: chance },
    }],
  }), owns, (s) => {
    s.scenarios[0]!.startingInventory = Array.from({ length: copies }, () => ({ definitionId: "item-bike", quantity: 1 }));
  }];
  const maintain = (game: Game, item = 0) => game.plan("maintain_item", { targetId: game.kind.player.inventory[item]!.instanceId });
  const told = (changes: readonly { path: string; value: unknown }[]) => changes.map((c) => [c.path.split(".").at(-1), c.value]);
  const shown = (game: Game) => game.week.filter((c) => c.visible);

  it("S213.10 states the charges of a 50% maintenance and neither result", () => {
    const game = play(serviced(50));
    maintain(game);
    const [entry] = planning(game).entries;
    expect(entry).toMatchObject({ ok: true, successChance: 50, certainty: "guaranteed", conditionalChanges: [] });
    expect(told(entry!.changes)).toEqual([["spentTimeUnits", 0], ["cashCents", 700]]);
    expect(entry!.outcomes!.map((o) => [o.result, o.changes.map((c) => c.reason)])).toEqual([
      ["success", ["action_maintain_item"]], ["failure", ["check_failed"]],
    ]);
  });

  it("S213.10 matches the week: the stated changes happen, with exactly one of the two results", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      const game = play(serviced(50), `draw-${i}`);
      maintain(game);
      const [entry] = planning(game).entries;
      game.endWeek();
      const result = shown(game).some((c) => c.reason === "check_failed") ? "failure" : "success";
      seen.add(result);
      const expected = [...entry!.changes, ...entry!.outcomes!.find((o) => o.result === result)!.changes];
      expect(shown(game).slice(0, expected.length)).toEqual(expected);
    }
    expect([...seen].sort()).toEqual(["failure", "success"]);
  });

  it("S213.10 states the result of a check that can go only one way", () => {
    for (const [chance, reason] of [[0, "check_failed"], [100, "action_maintain_item"]] as const) {
      const game = play(serviced(chance));
      maintain(game);
      const [entry] = planning(game).entries;
      expect(entry!.outcomes).toBeUndefined();
      expect(entry!.changes.at(-1)!.reason).toBe(reason);
      game.endWeek();
      expect(shown(game).slice(0, entry!.changes.length)).toEqual(entry!.changes);
    }
  });

  const negotiable: Edit = (s) => {
    s.negotiateRaiseBasisPoints = 1000;
    s.courses[0]!.requirements = [{
      type: "job", condition: { field: "player.career.currentEmployment.weeklyPayCents", operator: "less_or_equal", value: 20000 },
      failureCode: "requirement_unmet", messageKey: "core.reason.requirement_unmet",
    }] as never;
  };

  it("S213.11 keeps what follows a draw guaranteed unless it rests on the draw", () => {
    const seen = new Set<boolean>();
    for (let i = 0; i < 30; i += 1) {
      const game = play([negotiable], `raise-${i}`).hire();
      if (game.job === undefined) continue;
      game.plan("negotiate_job_terms");
      game.plan("enroll_course", { targetId: COURSE });
      game.plan("search_for_work");
      const [raise, enrol, search] = planning(game).entries;
      expect(raise!.changes.map((c) => c.path)).toEqual(["calendar.spentTimeUnits"]);
      expect(raise!.outcomes!.map((o) => told(o.changes))).toEqual([[["weeklyPayCents", 2000]], []]);
      // A raise puts the course out of reach, so nothing about enrolling is certain.
      expect(enrol).toMatchObject({ ok: true, certainty: "conditional", changes: [] });
      expect(enrol!.conditionalChanges.length).toBeGreaterThan(0);
      // Looking for work goes the same either way, though it comes after a draw.
      expect(search!.certainty).toBe("conditional");
      expect(search!.changes.length).toBeGreaterThan(0);
      expect(search!.conditionalChanges).toEqual([]);

      game.endWeek();
      const raised = shown(game).some((c) => c.path.endsWith("weeklyPayCents"));
      seen.add(raised);
      for (const change of [...raise!.changes, ...search!.changes]) expect(shown(game)).toContainEqual(change);
      for (const change of enrol!.conditionalChanges.filter((c) => c.reason === "action_enroll_course" && c.path !== "calendar.spentTimeUnits")) {
        if (raised) expect(shown(game)).not.toContainEqual(change);
        else expect(shown(game)).toContainEqual(change);
      }
    }
    expect(seen.size).toBe(2);
  });

  it("S213.10 leaves a result decided as the week ends out of the entry", () => {
    const game = play([(s) => { s.jobs[0]!.hiringCheck = { difficulty: 0, minimumChance: 50, maximumChance: 50 }; }]);
    game.apply("job-cashier");
    const entry = planning(game).entries[1]!;
    expect(entry).toMatchObject({ ok: true, successChance: 50, conditionalChanges: [] });
    expect(entry.outcomes).toBeUndefined();
    expect(entry.changes.every((c) => c.reason === "action_apply_for_job")).toBe(true);
  });

  it("S213.11 promises nothing once the draws are too many to follow", () => {
    const game = play([...serviced(50, 6), (s) => { s.locations[0]!.actionTypes = [...s.locations[0]!.actionTypes, "exercise"]; }]);
    game.endWeek(); // A clock already at zero is left there by either result.
    expect(new Set(game.kind.player.inventory.map((i) => i.instanceId)).size).toBe(6);
    for (let item = 0; item < 4; item += 1) maintain(game, item);
    game.plan("exercise");
    expect(planning(game).entries.at(-1)!.changes.length).toBeGreaterThan(0);
    game.act("plan.clear");
    for (let item = 0; item < 6; item += 1) maintain(game, item);
    game.plan("exercise");
    const last = planning(game).entries.at(-1)!;
    expect([last.ok, last.changes]).toEqual([true, []]);
    expect(last.conditionalChanges.length).toBeGreaterThan(0);
  });

  it("S213.12 can be asked any number of times without spending a roll or touching the game", () => {
    const played = (looks: number) => {
      const game = play(serviced(50), "look");
      maintain(game);
      const before = game.engine.serialize(game.state);
      const views = Array.from({ length: looks }, () => JSON.stringify(game.engine.view(game.state, "player")));
      expect(new Set(views).size).toBeLessThanOrEqual(1);
      expect(game.engine.serialize(game.state)).toBe(before);
      game.endWeek();
      return game.engine.serialize(game.state);
    };
    expect(played(5)).toBe(played(0));
  });
});

describe("S213 — a destination is the plan with its route added", () => {
  const needs = (...conditions: Condition[]): Edit => (s) => {
    s.courses = conditions.map((condition, i) => ({
      ...s.courses[0]!, id: `course-${i}`, tuitionCents: 0,
      requirements: [{ type: "location", condition, failureCode: "requirement_unmet", messageKey: "core.reason.requirement_unmet" }] as never,
    }));
    s.locations = s.locations.map((l) => ({ ...l, actionTypes: [...l.actionTypes, "enroll_course" as const] }));
  };
  const planned: Edit = needs(
    { field: "plan.actions.length", operator: "greater_or_equal", value: 1 },
    { field: "plan.actions.length", operator: "equals", value: 2 },
    { field: "plan.actions.0.targetId", operator: "equals", value: "park" },
    { field: "plan.actions.1.id", operator: "equals", value: "action-1" },
    { field: "player.currentLocationId", operator: "equals", value: "office" },
    { field: "calendar.spentTimeUnits", operator: "greater_or_equal", value: 3 },
  );
  const longRoute: Edit = (s) => { s.locations = s.locations.map((l) => (l.id === "home" ? { ...l, connections: ["park", "pit"] } : l)); };

  /** Holds every destination to what adding its route through `plan.add` then shows. */
  const compare = (edits: Edit[], before: [string, Record<string, string>?][] = []) => {
    const start = () => {
      const game = play(edits);
      for (const [type, extra] of before) expect(game.plan(type, extra).ok).toBe(true);
      return game;
    };
    const content = start().registry.campaigns.get("s212")!.content as { locations: { id: string; actionTypes: string[] }[] };
    const { destinations } = planning(start());
    for (const { locationId, route, available, options, timeCost, reasonCode } of destinations) {
      if (route.length === 0) continue;
      const there = start();
      const spent = planning(there).plannedTimeUnits;
      const refusals = route.map((targetId) => there.plan("travel", { targetId })).filter((r) => !r.ok);
      expect([locationId, available]).toEqual([locationId, refusals.length === 0]);
      if (!available) {
        expect(reasonCode).toBe(refusals[0]!.errors[0]!.code);
        continue;
      }
      const after = planning(there);
      const listed = content.locations.find((l) => l.id === locationId)!.actionTypes.filter((a) => a !== "travel");
      expect(after.locationId).toBe(locationId);
      expect(after.plannedTimeUnits - spent).toBe(timeCost);
      expect(options).toEqual(after.options.filter((o) => listed.includes(o.actionType)));
    }
    return destinations;
  };

  it("S213.2 holds where a condition reads the plan, the place or the time", () => {
    const [direct, far] = [compare([map, planned]), compare([map, longRoute, planned])];
    const open = (list: typeof far, id: string) => list.find((d) => d.locationId === id)!.options
      .filter((o) => o.actionType === "enroll_course" && o.available).map((o) => o.targetId);
    expect(open(direct, "park")).toEqual(["course-0", "course-2"]);
    expect(open(far, "office")).toEqual(["course-0", "course-1", "course-2", "course-3", "course-4", "course-5"]);
  });

  it("S213.2 holds after entries already planned, and where the route changes what one of them does", () => {
    compare([map, planned], [["travel", { targetId: "park" }], ["exercise"]]);
    const shy = needs({ field: "plan.actions.length", operator: "less_or_equal", value: 1 });
    const loose: Edit = (s) => { delete s.planValidation; };
    compare([map, longRoute, shy, loose], [["enroll_course", { targetId: "course-0" }]]);
  });

  it("S213.2 holds at the last unit of time, one short, one way and with no way on", () => {
    const left = planning(play([map])).remainingTimeUnits;
    for (const units of [left - 1, left, left + 1]) {
      const edge: Edit = (s) => { s.locations = s.locations.map((l) => (l.id === "park" ? { ...l, travelTimeUnits: units } : l)); };
      const park = compare([map, longRoute, planned, edge]).find((d) => d.locationId === "park")!;
      expect([park.available, park.shortfallTimeUnits]).toEqual(units > left ? [false, 1] : [true, undefined]);
    }
    const inPit = compare([map, planned], [["travel", { targetId: "pit" }]]);
    expect(inPit.every((d) => !d.available && d.route.length === 0)).toBe(true);
  });

  it("S213.1 breaks a tie by stops, then by the order the map lists", () => {
    const tie = (order: string[]): Edit => (s) => {
      s.locations = s.locations.map((l) => (l.id === "home" ? { ...l, connections: order } : { ...l, travelTimeUnits: 1, actionTypes: ["travel", "exercise"], connections: l.id === "cellar" ? [] : ["cellar", "home"] }));
    };
    for (const order of [["park", "office", "pit"], ["office", "pit", "park"]]) {
      const cellar = compare([map, tie(order)]).find((d) => d.locationId === "cellar")!;
      expect(cellar.route).toEqual([order[0], "cellar"]);
    }
  });
});

describe("S213 — where an action is offered, and whether it can be reached now", () => {
  const offered = (game: Game, type: string) => planning(game).options.find((o) => o.actionType === type)!.offeredAt!;
  const consistent = (game: Game) => {
    const { options, destinations } = planning(game);
    for (const place of options.flatMap((o) => o.offeredAt ?? [])) {
      const { available, route, reasonCode, messageKey } = destinations.find((d) => d.locationId === place.locationId)!;
      expect(route.length).toBeGreaterThan(0);
      expect(place).toEqual({ locationId: place.locationId, reachableNow: available, ...(available ? {} : { reasonCode, messageKey }) });
    }
  };

  it("S213.4 keeps a place there is no time for, and says so", () => {
    const game = play([map, (s) => { s.locations = s.locations.map((l) => (l.id === "office" ? { ...l, travelTimeUnits: 50 } : l)); }]);
    expect(offered(game, "exercise").map((p) => [p.locationId, p.reachableNow, p.reasonCode])).toEqual([
      ["park", true, undefined], ["pit", true, undefined], ["office", false, "insufficient_time"],
    ]);
    consistent(game);
  });

  it("S213.4 leaves out a place no route leads to, and is empty where that is all of them", () => {
    const game = play([map, (s) => { s.locations = s.locations.map((l) => ({ ...l, actionTypes: l.id === "cellar" ? ["travel", "exercise"] : l.actionTypes.filter((a) => a !== "exercise") })); }]);
    expect(offered(game, "exercise")).toEqual([]);
    expect(planning(game).destinations.find((d) => d.locationId === "cellar")!.options).toHaveLength(1);
  });

  it("S213.4 says an event must be answered first, and opens up once it is", () => {
    const game = play([map, (s) => {
      s.events = [{
        id: "event-visit", category: "s213", weight: 1, conditions: { field: "calendar.currentWeek", operator: "greater_or_equal", value: 0 },
        title: { key: "s213.visit", text: "Visit" }, description: { key: "s213.visit.d", text: "Visit." }, tags: [], unique: true,
        choices: [{ id: "answer", label: { key: "s213.answer", text: "Answer" }, outcomes: [{ outcome: { effects: [], messages: [] } }] }],
      }] as never;
    }]);
    game.endWeek();
    const [pending] = game.kind.pendingEventResponses;
    expect(pending).toBeDefined();
    expect(offered(game, "exercise").map((p) => [p.reachableNow, p.reasonCode])).toEqual(Array(3).fill([false, "event_response_pending"]));
    expect(planning(game).destinations.every((d) => !d.available && d.reasonCode === "event_response_pending")).toBe(true);
    consistent(game);
    expect(game.plan("respond_to_event", { targetId: pending!.id, choiceId: "answer" }).ok).toBe(true);
    expect(offered(game, "exercise").every((p) => p.reachableNow)).toBe(true);
    consistent(game);
  });
});

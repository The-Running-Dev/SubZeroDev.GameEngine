---
title: '7.15 Week Rules: Employment, Needs, Possessions and Rent (S212)'
sidebar_label: '7.15 Week Rules: Employment, Needs, Possessions and Rent (S212)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.15 Week Rules: Employment, Needs, Possessions and Rent (S212)

Optional fields that close gaps between what content declares and what a week does. **An absent
field is the behaviour before S212.** No saved state gains a field, so `kindVersion` does not
move. Every mutation a rule adds is a `StateChange` with a §10 reason.

```typescript
interface SimulationCampaign {
  employmentRules?: EmploymentRules;
  needThresholds?: readonly NeedThreshold[];
  eventEffects?: "once";                      // absent: event effects stay standing effects
  rentShortfall?: "overdraw" | "arrears";     // absent: "overdraw"
  corrections?: "apply";
  minimumFreeTimeUnits?: number;              // a non-negative integer
}
interface EmploymentRules {
  commitsTime?: boolean;              // the job's hours are committed each week; `work` costs none and happens once
  payRequiresAttendance?: boolean;    // a week without `work` pays no wage
  allowJobChange?: boolean;           // an employed actor may apply for, and be hired into, another job
  enforceTermination?: boolean;       // `terminationRules` warn at most once a week, then end the job with severance
}
interface NeedThreshold {             // exactly one of the two bounds
  need: NeedKey;
  atOrBelow?: number;
  atOrAbove?: number;
  needDeltas?: SimulationNeedDeltas;
  committedTimeUnits?: number;
}
interface ItemDefinition {
  consumable?: { group: string; needDeltas: SimulationNeedDeltas };
}
```

- **`consumable`**: at each week's end the oldest owned unit of every `group` is used up and its
  `needDeltas` apply once to base needs.
- **`eventEffects: "once"`**: an event's need effects, and its money, relationship and skill
  rewards, apply a single time.
- **`rentShortfall: "arrears"`**: the housing charge never takes cash below zero. The unpaid part,
  plus the late fee, becomes overdue.

**`corrections: "apply"`** fixes defects whose fix changes an outcome. A hire or promotion raises
`highestTierAchieved`, a promotion emits a change and a message, `finances.overdueBalanceCents`
equals overdue rent plus outstanding tuition (a save made before shows its stored figure until a
week ends), the view derives goal progress (§9), and an event that repeats within a week asks once
for each firing (§2.3). Absent, a campaign's outcomes are unchanged,
so its saves and logs replay as they did.

In every campaign, a skill or reputation never gained, and any figure of a job not held, reads as
`0` (`jobId` as `""`) in a condition. The condition is read strictly first and this reading is
used only where the strict one threw, so no condition that answered before answers differently.

**Commitments** are set only as a week starts. Where `commitsTime` or `minimumFreeTimeUnits` is
set, time is claimed in this order:

1. One block: the passed thresholds' units with every time-committing effect applied to them.
   While a threshold is passed, it stops at the week's total less `minimumFreeTimeUnits`.
2. The job.
3. Active courses, in enrollment order.

The job and each course are committed whole or not at all, against the same limit. A block that
nets negative frees time for the rest; committed time is never below `0`. Where neither field is
set, everything is summed and the effects apply to the sum, as before S212.

A job or course that did not fit sets `player.flags["uncommitted:job"]` or
`["uncommitted:course:<courseId>"]` for that week, with a `time_not_committed` change. `work`,
`work_overtime` and that course's `attend_class` and `study` are then refused with
`time_not_committed`. The job pays nothing that week, whether or not `payRequiresAttendance` is set.
The course's week is a missed session and does not count toward its
duration.

**Course weeks.** Under `corrections: "apply"` a course has no committed hours in the week of
enrolling, so `attend_class` and `study` for it are refused with `time_not_committed` and the week
is neither progress nor a miss. Duration counts from the first week that starts with the course
enrolled. Withdrawing keeps the week's hours committed; enrolling again is a new enrollment, with
the same first week. Without `corrections`, a class may be attended in the week of enrolling.

**Promotion** requirements read the career as the week was worked: `totalWeeksEmployed` does not yet
count the week that is ending. This holds in every campaign and predates S212.

**`rentShortfall: "arrears"`** also covers items: a week's running cost takes cash down to `0` and
the rest is added to `debtCents`, as a `running_cost_owed` change.

**The week under `employmentRules`.** A week is paid by the job held when it started, at that
job's rate then; unemployed at the start means no wage. At the week's end the held job is judged
(attendance, performance, warnings, termination; severance at that rate), then job changes take
effect: an accepted offer (§7.16), then applications, and only if neither changed the job, a
promotion. A dismissal and a change in one week both happen. The new job starts with no warnings
and full attendance and is not judged that week. No "worked this week" flag outlives its week.

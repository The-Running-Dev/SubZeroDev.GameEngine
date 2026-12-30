---
title: '7.20 Raises With a Wait and a Ceiling (S218)'
sidebar_label: '7.20 Raises With a Wait and a Ceiling (S218)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.20 Raises With a Wait and a Ceiling (S218)

```typescript
interface SimulationCampaign { raises?: RaiseRules }
interface RaiseRules {
  waitWeeks: number;            // a positive safe integer
  ceilingBasisPoints: number;   // these three, non-negative safe integers
  charismaPercent: number;
  performancePercent: number;
}
interface RaiseStanding {       // `planning.raise`
  weeklyPayCents: Cents; baseWeeklyPayCents: Cents; ceilingWeeklyPayCents: Cents;
  raiseCents: Cents;            // what a success adds
  nextRequestWeek: number;      // the first week a request is heard
}
```

Under the rule `negotiate_job_terms` can be asked once in `waitWeeks` weeks, won or lost, and no
raise lifts pay above the held job's `baseWeeklyPayCents` plus `ceilingBasisPoints` of it.

- **The wait belongs to the actor.** `career.raiseRequestedWeek` survives a new job, a promotion,
  dismissal and being hired back. Each of those sets pay to the new job's base, so the ceiling is
  always that job's own, and no route to a job starts above it.
- A success adds `negotiateRaiseBasisPoints` of the current pay, rounded down, or what is left under
  the ceiling. At the ceiling the request is `raise_ceiling_reached`; below it, where the raise
  rounds down to 0, it is `raise_too_small`. Neither costs anything. Pay already above the ceiling is
  left alone. The arithmetic is exact.
- A request turned down puts `raise_refused` among the week's messages, and a promotion whose pay is
  below what raises had brought puts `promotion_pay_lower`.
- The chance in a hundred is `charisma × charismaPercent + performance × performancePercent`, over
  100, rounded and held to 5–95. `successChance` is that number.
- The roll is named for the week, not the plan entry, so adding, removing or reordering entries does
  not change it. A rival's is its own (§7.18).
- Without the rule the action is as it was: any number of times, on charisma alone.

A campaign with the rule is refused where a job's `baseWeeklyPayCents`, or that wage at the ceiling,
is not a non-negative safe integer.

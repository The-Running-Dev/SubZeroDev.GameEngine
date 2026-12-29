---
title: '7.21 Work Scored by the Job (S219)'
sidebar_label: '7.21 Work Scored by the Job (S219)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.21 Work Scored by the Job (S219)

`SimulationCampaign.performanceRules?: "factors"`. For a job with `performance.factors`, each week
moves `Employment.performance` towards what they come to. A job with none keeps §7.14's movement.

- **Factors.** The target is their mean, weighted by the size of `weight`. Each is 0–100, and one
  with a negative weight counts as 100 less its value, so stress is written with one. `"attendance"`
  (key `attendanceRatio`) is the ratio §7.11 keeps, or 100 for a week worked and 0 for one not where
  the campaign keeps none. An `"item"` is 100 or 0. `"housing"` and `luck` are refused, as is a
  weight that is 0 or not whole, and a job whose weights' sizes times 100 add up past the largest
  safe integer.
- **Movement.** `performanceDriftRate` of the gap a week, rounded, and at least one point while any
  gap is left. `performanceWorkBonus` and `weeklyDriftToward` do not apply.
- **Warnings.** Under `employmentRules.enforceTermination`, a score below `minimumAcceptable` is a
  broken rule like those in `terminationRules`, with code `performance_too_low` and
  `warningsBeforeTermination`. All causes share `Employment.warnings`, one a week at most.
  A reason dismisses in a week it is broken and the count, that week's included, is past its own
  limit, whatever the earlier warnings were for. So two warnings for missed work leave none for a
  low score whose limit is 2. `limits` gives the warnings left for each reason once the week is over;
  at 0 the next one for it dismisses.
- **Coming back.** Leaving a job, or being promoted out of it, keeps its score, attendance, warnings
  and causes in `career.formerStandings`, and being hired back into it takes them up again. After a
  dismissal only the score is kept: the warnings are spent, and an attendance ratio already past its
  limit would dismiss again whatever the player did. A job never held starts at 50 and clean.
  A promotion into a job held before brings back its warnings and causes, but keeps the score that
  earned it and starts attendance at 100, since the player did not choose the move and one good week
  then clears them. What comes back is told as `job_standing_kept`.
- **Settling in.** Nobody chooses a promotion, so none leads to a dismissal the player could not
  prevent. From a promotion until the first week that breaks no rule, `Employment.settling` is set
  and a broken rule still warns, but does not dismiss in the first week, in a week worked, or in one
  whose job hours did not fit. A week that only improves on a low score leaves it set. Staying away
  after the first week dismisses as usual. Someone hired by applying is never settling.
- **Recovery.** A week that ends below the minimum but higher than it began adds no warning and
  clears none. A week with nothing broken clears them all.
- **Causes.** `Employment.warningCauses` holds the codes of the last warning. Each warning also puts
  its cause's `warningMessageKey` among the week's messages. Under both rules a `terminationRules`
  entry without one is refused, because the engine's own line cannot say what the warning is for.
- **Said in words.** The week's messages also name pay lost to hours not worked (`wage_lost`) and a
  promotion with a chance that only the score held back (`promotion_held_back`). Every system runs in the last week
  and in the week a game is lost, so those weeks say as much as any other.
- The stored score is what a promotion's `minimumPerformance`, a condition and a raise read.

```typescript
interface PerformanceStanding {   // `planning.performance`: this week as it will be judged on this plan
  jobId: string;
  performance: number; nextPerformance: number;
  target: number;                 // the score its factors draw it towards
  minimumAcceptable: number;
  factors: { source: string; key: string; weight: number; value: number }[];
  warnings: number; warningCauses: ReasonCode[];
  nextWarnings: number; causes: { code: ReasonCode; messageKey: LocKey }[];
  recovering: boolean; dismissed: boolean;
  limits: { code: ReasonCode; messageKey: LocKey; warningsLeft: number }[];   // after this week
  settling: boolean;              // promoted, no good week yet: a week worked does not dismiss
}
```

A save made before a campaign set either rule loads as it is: the new fields are optional, and no
`kindVersion` moves. The scene's template may also name `{location}`, the current location's name
(S220).

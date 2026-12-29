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
  weight that is 0 or not whole.
- **Movement.** `performanceDriftRate` of the gap a week, rounded, and at least one point while any
  gap is left. `performanceWorkBonus` and `weeklyDriftToward` do not apply.
- **Warnings.** Under `employmentRules.enforceTermination`, a score below `minimumAcceptable` is a
  broken rule like those in `terminationRules`, with code `performance_too_low` and
  `warningsBeforeTermination`. All causes share `Employment.warnings`, one a week at most.
- **Recovery.** A week that ends below the minimum but higher than it began adds no warning and
  clears none. A week with nothing broken clears them all.
- **Causes.** `Employment.warningCauses` holds the codes of the last warning. Each warning also puts
  its cause's `warningMessageKey`, or the engine's own line, among the week's messages.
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
}
```

A save made before a campaign set either rule loads as it is: the new fields are optional, and no
`kindVersion` moves. The scene's template may also name `{location}`, the current location's name
(S220).

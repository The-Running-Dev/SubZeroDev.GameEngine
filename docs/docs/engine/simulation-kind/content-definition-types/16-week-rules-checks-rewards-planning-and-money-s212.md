---
title: '7.16 Week Rules: Checks, Rewards, Planning and Money (S212)'
sidebar_label: '7.16 Week Rules: Checks, Rewards, Planning and Money (S212)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.16 Week Rules: Checks, Rewards, Planning and Money (S212)

```typescript
interface SimulationCampaign {
  checks?: "roll";
  rewards?: "all";
  planValidation?: "strict";
  housingEffects?: "weekly";
  debtInterestBasisPointsPerWeek?: number;    // a non-negative integer
  traitEffects?: "apply";
  locationGatedActions?: readonly ("eat" | "rest")[];
}
interface JobDefinition { hiringCheck?: CheckDefinition }
```

- **`checks: "roll"`** evaluates `EventChoice.check` (its degree selects `onDegree` outcomes),
  `MaintenanceRule.skillCheck` (failure spends the time and money and restores nothing),
  `JobDefinition.hiringCheck` as an application resolves, and `PromotionPath.baseChance` as a
  percentage. Chance is `clamp(50 + value − difficulty + Σ(weight × modifier value),
  minimumChance ?? 5, maximumChance ?? 95)`, `value` being the named skill or attribute. Each
  draw comes from a stream keyed by actor and subject, so one actor never shifts another's. A
  `baseChance` of 100 or 0, and a check whose chance is 100 or 0 with no margin to grade it, draw
  nothing. A missed promotion adds a `promotion_check_failed` change and message, and a failed
  maintenance check a `check_failed` change.
- **`rewards: "all"`** applies every `Reward` type wherever one is declared, honours an outcome's
  `generatedEvents` and `generatedOpportunities`, and makes accepting a `job_offer` or `promotion`
  change the job. A reward must be well formed or the campaign is refused (§14);
  a modifier's `durationWeeks`, if given, is a positive integer;
  a `skill` or `reputation` target is the bare key, and a skill must be one the campaign declares
  where it declares any. Two rewards from
  one source in one week make two effects, the second's id suffixed `:1`. A completed course and a
  `credential` reward award by one rule: a course's level is awarded once a week, whichever source
  comes first, and a second level that week has its id suffixed `-1`. The
  change of job takes effect at the week's end, after pay, so `work` and the week's committed hours
  stay the held job's. An offer accepted
  while unemployed pays nothing that week, with or without `employmentRules`. An accepted offer
  outranks an application resolving the same week, which lapses. A `flag` reward's value is boolean. `unlock_location` and `unlock_course` set
  `player.flags["unlocked:<id>"]`; nothing yet reads `unlockedBy`.
- **`planValidation: "strict"`** judges a plan on its preview, in which every draw made while the
  plan runs takes the worst roll (`maintain_item` with a `skillCheck` under `checks: "roll"`, and
  `negotiate_job_terms`). An entry with a check carries `successChance`, including one drawn only as
  a week ends (an application, an event answer), on which no later entry rests. `plan.add` refuses, with the
  resolver's own code, what that preview would refuse. `end_week` first refuses, naming the entry
  and drawing nothing, a plan with an entry that is `ok: false`. It then runs with real draws, and
  an entry that no longer validates is skipped: no time, no money, an `action_skipped` change and a
  message. So whether a week is refused never depends on a roll. An `ok` preview entry is
  `certainty: "guaranteed"`, or `"conditional"` where an earlier entry draws and so may change it.
  `plan.add` also accepts a `targetId` that the preview will have created (a reward item, say);
  any other id is still `unknown_target`.
- **`housingEffects: "weekly"`** applies the home's energy, happiness and health modifiers to base
  needs each week.
- **`debtInterestBasisPointsPerWeek`** adds weekly interest to `debtCents`.
- **`traitEffects: "apply"`** makes the player's trait effects standing effects from the start.
  Rivals' traits are not applied.
- **`locationGatedActions`**: a listed type is refused with `wrong_location` unless the current
  location's `actionTypes` has it.

---

---
title: '7.11 The Campaign Envelope and Weekly Tuning'
sidebar_label: '7.11 The Campaign Envelope and Weekly Tuning'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.11 The Campaign Envelope and Weekly Tuning

**`SimulationCampaign` is the campaign-root envelope** — `story-graph`'s `StoryGraphCampaign`
analogue — carrying every content collection §7.2–§7.10 declare plus the flat, per-campaign
fields (`scenarioId`, `goalFailurePrecedence`, `startingEffects`, …) this document had not yet
named. Declared in `src/engine/src/kinds/simulation/campaign.ts`; identity fields
(`id`/`version`/`titleKey`) stay on the core `Campaign` envelope, not here, the same
envelope-duplication rule `StoryGraphCampaign` already follows.

**This is the closed, validated home W100 needed** for the weekly tuning values §3's
end-of-week ordering names but never wires: the empty-plan policy, relationship drift, and
attendance tracking. All three are optional flat fields on `SimulationCampaign`, matching
`goalFailurePrecedence`'s own precedent rather than nesting under `ScenarioDefinition`
(§7.8) — a single campaign here plays exactly one scenario (`scenarioId`), so the two would
name the same value, and the flat placement is this file's own established convention. Every
field below is **absent by default**, and absence means exactly the behaviour every campaign
shipped before this section had — no 0.10 campaign, replay, or save fixture changes when
these fields are omitted.

```typescript
interface SimulationCampaign {
  // … §7.2–§7.10's collections, and campaign.ts's existing flat fields, unchanged …

  /** Whether `end_week` may resolve an empty plan. Absent, or `"permit"`, is every campaign's
   *  behaviour before this field existed: `end_week` always resolves, even with nothing
   *  planned. `"forbid"` rejects `end_week` with `plan_empty` (§10) whenever
   *  `plan.actions.length === 0`, leaving state and the plan unchanged. */
  emptyPlanPolicy?: "permit" | "forbid";

  /** Weekly relationship drift the `relationships` end-of-week system (§3, §6.11) applies.
   *  Absent leaves that system the no-op it has always been. */
  relationshipDrift?: readonly RelationshipDriftRule[];

  /** Rolling employment-attendance tracking (§6.8). Absent leaves `Employment.
   *  attendanceRatio` exactly as `resolveApplications` sets it at hire — unmaintained,
   *  the documented gap this field closes only when a campaign opts in. */
  attendanceTracking?: AttendanceTrackingConfig;
}

interface RelationshipDriftRule {
  /** Which `RelationshipState.category` (§6.11) values this rule applies to. Absent or
   *  empty applies to every category. */
  categories?: readonly RelationshipState["category"][];

  /** Per-week integer delta added to each named dimension before clamping to 0–100 (§6.2's
   *  declared integer range). Every field is optional; an omitted dimension does not drift. */
  affinityDelta?: number;
  trustDelta?: number;
  respectDelta?: number;
  resentmentDelta?: number;
}

interface AttendanceTrackingConfig {
  /** Weeks averaged into the rolling `attendanceRatio`. Must be a positive integer — Tier 1
   *  (§14) rejects zero or negative. */
  windowWeeks: number;
}
```

**`relationshipDrift` runs once per week, in array order, over every actor's relationships —
the player's and each `WorldState.agents[].actor`'s (§7.10) alike**, the same "one shape, one
code path" rule §6.2 states for every other actor-state system. For each `RelationshipState`
whose `category` a rule names (or every relationship, when `categories` is absent), the rule's
deltas apply and clamp to 0–100 before the next rule runs; a dimension left at the clamped
value it already held emits nothing, mirroring `needs`' own `if (after === before) continue`
(`endOfWeek.ts`). A changed dimension emits one `StateChange` per field, `reason:
"relationship_drift"` (§10), `visible: true` for `affinity`/`trust`/`respect` — `resentment`'s
change is emitted the same way `socialize` already emits it (`resolvers.ts`): `visible: false`
per §6.11's hidden-from-projection rule, never omitted from the audit trail entirely.
Applying to every actor rather than only the
player is forward compatible with rivals (§7.10) without changing shape once one exists;
today `WorldState.agents` is empty in every shipped scenario, so the rival half of this rule
is exercised by nothing yet, the same honest gap §7.10 already states for
`AgentStrategy.selectActions`.

**`attendanceTracking`, when present, updates `Employment.attendanceRatio` (§6.8) once per
week inside the `employment` system (§3) — the same system that already reads and resets
`player.flags.workedThisWeek`, so this cannot run twice for one `end_week`; the pipeline's own
fixed, tested end-of-week order (§3) guarantees `employment` fires exactly once.** The rule's
two inputs are the ones already on state: "planned" is having `currentEmployment` at all — an
employed actor is expected to work that week — and "worked" is `player.flags.workedThisWeek`,
already set by the `work`/`work_overtime` resolvers (§5) and already reset to `false` at the
end of `employment`'s own pass. The rolling update, evaluated before that reset:

```text
weeklyRatio    = workedThisWeek ? 100 : 0
attendanceRatio = clamp(
  round(((attendanceRatio × (windowWeeks − 1)) + weeklyRatio) / windowWeeks),
  0, 100
)
```

`round` is the same `Math.round` `education`'s own attendance ratio already uses (§6.8's
decision log, `endOfWeek.ts`'s course-side computation) — this is that same rounding rule
extended to the employment side it never reached, not a new one invented for it. A changed
`attendanceRatio` emits one visible `StateChange`, `reason: "attendance_updated"` (§10),
mirroring `need_drift`'s own emit-only-on-change rule; an unemployed actor, or one whose
ratio does not move after rounding, emits nothing. A future firing/probation/performance rule
that reads `attendanceRatio` is what "affects the existing attendance requirements" (W100.4)
refers to, and remains that rule's own unit to add, not this section's.

**Wisdom's consumer is the existing generic path, not a new mechanism.** `SimulationView.
attributes` (§9) already omits only `luck` — `wisdom` has always had a visible projection, the
"no consumer" gap was never about visibility. `Requirement.type: "attribute"` (§8.1) already
gates on any `AttributeState` key through a `Condition` (04 §18) over `player.attributes.
wisdom` (§6.1's own `DerivedPath`), exactly as it does for `intelligence`/`discipline`/every
other attribute. Content declaring an `EventChoice`/`OpportunityDefinition`/`JobDefinition`
`Requirement` against `player.attributes.wisdom` is wisdom's consumer — no new `Condition`
operator, `DerivedPath`, or content type is added for it, matching §8's stated bar against
adding either without a concrete need. Authoring that fixture content is a slice's work
(W100.5), not a contract addition.

---
title: '14. Validation'
sidebar_label: '14. Validation'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 14. Validation

`Kind.validateCampaign(campaign, strings)` (04 §11) is where this is implemented — pure,
total, run once at registry construction, before the registry is frozen. Tiered the way
03 §11 and 12 §15 already are.

**Tier 1 — load-time, hard fail:**

- **The shape rule, checked before every other rule here.** `Campaign.content` is a plain
  object, and each of the nineteen definition arrays named in the next rule, `jobs` through
  `businesses`, is an array. A content root that is not a plain object, or one carrying none of
  the nineteen, is one `invalid_simulation_content` at `content`; a missing or non-array field
  is one at `content.<field>`. No other check runs on content that fails it, and a check that
  would throw on a malformed entry inside an array reports the same code at `content` instead.
  `validateCampaign` refuses a campaign of another kind with `invalid_kind` at `kindId`. This is
  the boundary `campaign.content` crosses as `unknown`; past it, the kind reads content through
  one accessor rather than a cast at each site (S142).
- No two definitions of the same content type share an `id` (`JobDefinition`, `CourseDefinition`,
  `HousingDefinition`, `ItemDefinition`, `EventDefinition`, `NPCDefinition`, `GoalDefinition`,
  `ScenarioDefinition`, `DifficultyDefinition`, `OpportunityDefinition`,
  `AchievementDefinition`, `HeadlineDefinition`, `EmployerDefinition`, `LocationDefinition`,
  `BackgroundDefinition`, `TraitDefinition`, `SkillDefinition`, `ProjectDefinition`,
  `BusinessDefinition` — §7.2–§7.10, §7.12, each independently).
- Every reference to another definition's `id` resolves: `PromotionPath.toJobId` →
  `JobDefinition`; `ScenarioDefinition.startingBackgroundIds`/`startingHousingId`/
  `startingLocationId`/`goalIds`/`startingInventory[].definitionId` → their respective
  definitions; `EmployerDefinition.jobIds`/`npcIds` → `JobDefinition`/`NPCDefinition`;
  `LocationDefinition.connections` → `LocationDefinition` (the adjacency graph, §7.9);
  `OpportunityDefinition.targetId` → whichever definition type its own `kind` names
  (`job_offer` → `JobDefinition`, `course_place` → `CourseDefinition`, and so on);
  `RivalConfig.startingBackgroundId` (§7.8) → `BackgroundDefinition` (§7.9), the same reference
  `ScenarioDefinition.startingBackgroundIds` already checks for the player.
- `RivalConfig.strategyId` (§7.8) names a registered `AgentStrategy` (§7.10) —
  `unknown_rival_strategy` (§10) when it does not. Unlike every other reference above, the
  target is not campaign content but the engine's own fixed strategy registry, so this check
  runs against that registry rather than against the campaign's own definition set.
- `RivalConfig.agentId` (§7.8) is unique within its own `ScenarioDefinition.rivals` array —
  `duplicate_id`, the same code the bulleted rule above uses, scoped to one scenario's rival
  list rather than to the whole campaign, because `AgentState.id` (§7.10) only needs to be
  unique within the one `WorldState.agents` array it populates.
- No two `EventChainDefinition`s (§7.13) share an `id` — `duplicate_id` — and every
  `EventDefinition.chainId` (§7.6) resolves to one — `dangling_reference`. The second is what
  makes `ChainScope` reliably present for every chain that can fire, which §2.2's seeding rule
  depends on; without it a `"profile"`-scoped chain could advance in a game and be seeded into
  none.
- Every `SimulationMigrationStep.domain` (§16) is covered by the engine-owned reference-site
  table — `dangling_reference`. A `default` step's `id` resolves against its domain's collection
  in **this** campaign, the version being migrated *to* — `dangling_reference` — because a
  default that cannot resolve is a migration guaranteed to fail at load rather than at
  publication, which is the wrong end to find it.
- Every field typed `LocKey`, anywhere in a content definition — not an enumerated list of field
  *names*, which this section's own types alone already use eight of (`titleKey`,
  `descriptionKey`, `nameKey`, `labelKey`, `textKey`, `messageKey`, `displayNameKey`, `label`) —
  resolves in the registry's string table (04 §10.1).
- A `Modifier.target`/addressing path naming an array collection uses the collection's natural
  key, never a numeric index (§7.1) — a numeric path segment is rejected outright.
- Every `exists`/`count` `collection`, at any nesting depth, names one of §8.2's eight
  array-typed paths. Anything else fails with `unknown_collection`.
- Every `field` inside a `where`, at any depth, is a single-segment scalar property declared by
  its collection's item type (§8.2) — `unknown_collection_field` when it is not — and one that
  is declared optional appears only under `equals`, `not_equals`, `in` or `not_in` —
  `optional_field_operator` otherwise. The legal set is engine-owned: the validator's
  per-collection field table is keyed exhaustively by each item type's own properties, so a
  field added to, renamed in, or removed from a type fails typecheck until the table follows.
- A `Modifier` targeting one of §6.1's four **formula-only** paths — `player.housing.quality`,
  `player.career.effectivePerformance`, `calendar.energyRecoveryRate`, `world.strangeness` —
  fails with `read_only_field`. That is `isReadOnly`'s partition, not the whole `DerivedPath`
  union: `player.needs.*`, `player.attributes.*`, `player.skills.*` and `player.reputation.*`
  are derived *and* writable, and are the targets the layering in §6.1 exists to serve. Checked here because this
  is where a concrete `target` string first exists to check.
- `SimulationCampaign.attendanceTracking.windowWeeks` (§7.11), when present, is a positive
  integer — zero, negative, and non-integer values are rejected with
  `invalid_attendance_window`.
- Every supplied §7.14 campaign-physics field satisfies §7.14's numeric rules, and every record
  key is in that record's closed union. The ladder is a valid ordered subsequence. Failures use
  `invalid_tuning_value`, `unknown_tuning_key` and `invalid_eviction_stages` respectively, each
  with the path §7.14's table names. An omitted field is never an error: absence is the
  default (§7.14).
- Every supplied §7.15, §7.16 and §7.17 field holds a declared value: `invalid_tuning_value`, or
  `unknown_tuning_key` for an unknown need or employment rule. A `NeedThreshold` sets exactly one
  bound. Under `rewards: "all"` an `item`, `credential`, `unlock_course`, `unlock_location` or
  `opportunity` reward names existing content (`dangling_reference`).

**Tier 2 — load-time, warning:**

- Unreachable content: a `GoalDefinition` no `ScenarioDefinition.goalIds` ever names; a
  `JobDefinition`/`HousingDefinition`/`ItemDefinition` no scenario's starting state, no
  `EmployerDefinition`, and no `Reward`/opportunity ever references. Items and homes are all
  reachable where a location the player can travel to permits `shop` or `move_housing`: each
  location left on the way is connected onward and permits `travel`. Under `rewards: "all"` an
  item a reward grants is reachable too.
- An `AchievementDefinition.condition` (§7.9) referencing a counter or flag key nothing in the
  campaign's content ever writes — satisfiable only by chance, not by design.

**Concrete Tier 1/2 rules for `Requirement` (§8.1) and `GameAction`/`ActionType` (§4.2)
themselves are not enumerated here.** Both are now specified, closing the reason this list
used to defer them — what's left is writing the actual checks (a `Requirement.type` matching
what its `condition` targets; a `plan.add`'s declared `ActionType` resolving in the
`ResolverTable`, §5.1) against real `Kind.validateCampaign` code, which belongs to the build
phase this contract precedes, not to another doc-only pass.

---

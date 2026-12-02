---
title: '11. Reason Codes'
sidebar_label: '11. Reason Codes'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 11. Reason Codes

Codes this kind adds to the base set (`Kind.reasonCodes`, 04 §3, §12). Each needs a
localized message or registry validation fails. They divide by *when they are checked*, and
the division matters because the three groups reach different audiences — a player, a
campaign author, and a client rendering a history — the same split
[`03-story-graph-kind.md`](../03-story-graph-kind.md) §8.3 and 10 §10 make.

**Resolution codes — checked at action time, reported to the player.** These ride out on a
rejected `AdvanceResult.error` (and its accompanying `OutcomeMessage`, 04 §3).

| Code | When |
|---|---|
| `insufficient_funds` | Cost exceeds available cash |
| `placement_overlaps` | Footprint intersects an existing building or site |
| `placement_terrain_unsuitable` | Terrain does not satisfy the definition's requirement |
| `placement_out_of_bounds` | Footprint leaves the map |
| `placement_unreachable` | No walkable path from any spawn to any entrance |
| `building_locked` | The scenario has not unlocked this definition |
| `unknown_entity` | A `params` id names no building, staff member, zone or alert |
| `building_not_open` | The operation requires an open building |
| `price_out_of_range` | Outside the definition's permitted band |
| `staff_limit_reached` | The scenario caps this role |
| `building_limit_reached` | The scenario caps this definition — the building-side twin of `staff_limit_reached`, and what `blockedBy` (§10) reports for a definition at its cap |
| `ticks_not_positive` | `advance_ticks` with `ticks` less than 1 |
| `tick_limit_reached` | `ticks` exceeds the campaign's per-call cap (§6) |
| `unexpected_params` | A `params` key §6's table does not declare for that `actionId` (04 §3). Produced by code since S137 |

Reused from the base set: `unknown_action`, `requirement_unmet`, `session_ended`,
`action_not_available`.

**Validation codes — checked at registry build time, reported to the author.** These are
this kind's own `validateCampaign` findings (§15), and a player never sees one: a campaign
carrying any Tier-1 code among them never reaches a frozen registry at all (04 §11). They are
registered on `Kind.reasonCodes` alongside the resolution codes because the completeness rule
is the same one — every registered code owes a localized message (04 §12).

This kind's list is long because its content is: a map, a terrain graph, ten catalogues and a
scenario are all validated, and a single `invalid_definition` covering all of them would tell
an author nothing about which of twenty-odd shapes was wrong. That is a deliberate trade of
vocabulary size for author-facing precision, and it is the reason this half is enumerated
rather than summarized.

| Code | Tier | When |
|---|---|---|
| `invalid_world_graph_content` | 1 | `Campaign.content` is not shaped like world-graph content at all |
| `invalid_kind` | 1 | the campaign's declared kind is not `world-graph` |
| `invalid_id` | 1 | an id is missing, empty, or contains a `.` (§3.2's one shape constraint) |
| `duplicate_id` | 1 | the same id is used twice within one catalogue |
| `unknown_reference` | 1 | a reference names an id absent from its catalogue |
| `invalid_array` | 1 | a required catalogue array is missing |
| `invalid_definition` | 1 | a catalogue entry is not a valid definition |
| `invalid_definition_text` | 1 | a definition has no name or description key |
| `missing_string_key` | 1 | a referenced `LocKey` is not declared (reused from the base set's own meaning, 04 §12) |
| `invalid_integer` | 1 | a numeric field that must be a positive integer is not |
| `unsafe_integer` | 1 | a number falls outside the safe integer range |
| `invalid_cost` | 1 | a cost is negative |
| `invalid_condition` | 1 | a `Condition` is malformed |
| `condition_depth_exceeded` | 1 | a `Condition` nests deeper than the allowed limit |
| `invalid_effect` | 1 | an effect is malformed |
| `invalid_counter_increment` | 1 | a counter increment is not a non-negative integer |
| `position_out_of_bounds` | 1 | an authored position falls outside the map |
| `missing_spawn` | 1 | the map declares no guest spawn point (§3.2 requires at least one) |
| `missing_exit` | 1 | the map declares no exit (§3.2 requires at least one) |
| `spawn_not_traversable` | 1 | a spawn point sits on non-walkable terrain |
| `exit_not_traversable` | 1 | an exit sits on non-walkable terrain |
| `invalid_edge_cost` | 1 | an explicit `PathCell.edgeCost` is not positive |
| `invalid_footprint` | 1 | a building footprint is not a positive size |
| `invalid_building_geometry` | 1 | a building declares no entrances or no allowed rotations |
| `invalid_inventory` | 1 | inventory units or capacity are inconsistent |
| `invalid_work_rate` | 1 | a staff work rate is not positive effort per tick |
| `invalid_initial_wear` | 1 | a building's `initialWear` is not positive, so it could never reach the broken transition |
| `undeferrable_building_meter_effect` | 1 | a `wear` delta sits on an effect list owned by a system after 14 (§9.2) |
| `invalid_time_limit_pair` | 1 | a scenario declares a time limit without its failure, or the reverse |
| `disconnected_map` | 2 | the map has no traversable edges |
| `inert_scenario` | 2 | a scenario declares neither objectives nor failures |

`duplicate_id` and `missing_string_key` are the two names that also exist elsewhere —
`duplicate_id` in `story-graph` and `simulation`, `missing_string_key` in the base set. That
is deliberate reuse of a meaning, not a collision: `ReasonCode` is a flat string vocabulary
namespaced only by the *message* key (`world-graph.reason.duplicate_id`), so the same failure
reads the same way across kinds and a client switching on it needs no per-kind branch.

**Audit codes — `StateChange.reason` values (04 §12, §13 below).** All twelve ride on
`visible: true` records, so each owes a resolvable message exactly as a rejection does; there
is no audit namespace exempt from §12's completeness rule. They split by *how the reason
reaches the record*, which is not decoration — it is the distinction that let five of them go
unregistered through three units and one reconciliation pass. W83's `building_broken` was the
second occurrence, caught in review rather than by a gate, which is what the warning below
predicts and why the count above is stated rather than left to be inferred from the rows.
W84's `incident_raised` reaches a visible record the same indirect way and is the twelfth —
this table under-reported it by one until W95 reconciled the two, the same shape as
`building_broken`'s own miscount, and no gate would have caught it either.

| Code | Emitted by | Arrives as |
|---|---|---|
| `building_placed`, `construction_started` | the build actions | a literal at the `change()` call site |
| `staff_hired` | the staff actions | a literal at the `change()` call site |
| `price_set` | the building actions | a literal at the `change()` call site |
| `ticks_advanced` | `tick-finalize`, once per batch | a literal at the `record()` call site |
| `scenario_effect` | the `scenario` system's scheduled changes and active policies | `EffectContext.reason` |
| `guest_served` | the `guest-service` system | `EffectContext.reason` |
| `incident_resolved` | the `staff-work` and `incidents` systems | `EffectContext.reason` |
| `incident_raised` | the `incidents` system's roll, via a raised incident's own `onStart` effects (e.g. the MVP `storm` incident's `finance_delta`) | `EffectContext.reason` |
| `objective_met` | the `objectives` system | `EffectContext.reason` |
| `failure_triggered` | the `failure` system | `EffectContext.reason` |
| `building_broken` | the `cleanliness-wear` system, on the wear-hits-zero transition (§4.16) | a literal at the `record()` call site |

> **The indirect six are the ones to watch, and the reason this table exists.** A reason
> threaded through `EffectContext` is not visible at any call site that also names a
> `visible` flag: it becomes a visible record only where the effects module writes
> `finances.cashCents`. So the usual way of auditing this — scan for `reason:` beside
> `visible: true` — finds the direct five and none of the indirect ones. Adding an effect
> context with a new `reason` means registering it here in the same commit; nothing checks
> *emitted → registered*, and the omission is invisible to every gate. The same policy gap 10
> §10 records, with a second failure mode on top. Recorded in `90-decisions.md`.

Reasons recorded **only** with `visible: false` — `alert_dismissed`, `building_demolished`,
`staff_fired`, `staff_assigned`, `guest_spawned` — are deliberately unregistered: 04 §12 ties
the obligation to visibility, so an invisible record owes no message. Flipping one of those
flags to `true` re-arms the defect above with no gate to catch it, which is why the line is
recorded rather than merely observed. `incident_raised` and `incident_resolved` are *not*
among them despite each also appearing at a `visible: false` site (a `.exists` membership
record) — their `EffectContext` use above reaches a visible record too, which is why both are
registered rather than treated the same as the deliberately-invisible five.

`building_completed` is the one exception the other way: every site that records it — the
construction system's `map.revision` and the two `.exists` membership records — passes
`visible: false`, yet it is registered. It is kept registered ahead of need, so flipping one of
those flags to `true` is already safe; an invisible reason may be registered, a visible one must
be. Recorded in `90-decisions.md`.

The shipped set lives in `src/engine/src/kinds/world-graph/reasons.ts`. `validate.ts` is the
only producer of the validation half; the actions and the tick pipeline produce the audit
half.

---

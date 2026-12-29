---
title: '10. Reason Codes'
sidebar_label: '10. Reason Codes'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 10. Reason Codes

Codes this kind adds to the base set (`Kind.reasonCodes`, 04 §3, §12). Each needs a localized
message or registry validation fails. Split into three tables — resolution, campaign
validation, and audit — the same shape [`03-story-graph-kind.md`](../03-story-graph-kind.md)
§8.3 and 12 §11 already use, because the three serve different readers: a player, a campaign
author, and a client rendering a history.

**Resolution — rejections `advance` returns:**

| Code | When | Status |
|---|---|---|
| `action_not_planned` | `plan.remove` names an index the plan does not have | registered |
| `insufficient_time` | A planned action exceeds available time units | registered (W53) |
| `insufficient_funds` | A planned action's cost exceeds available money | registered (W54) |
| `credit_limit_reached` | `borrow_money` asks for more than recent pay supports (§7.17) | registered (S215) |
| `insufficient_savings` | `withdraw_savings` asks for more than is saved (§7.19) | registered (S217) |
| `raise_too_soon` | `negotiate_job_terms` before the wait is over (§7.20) | registered (S218) |
| `raise_ceiling_reached` | `negotiate_job_terms` where the job can pay no more (§7.20) | registered (S218) |
| `raise_too_small` | `negotiate_job_terms` below the ceiling where a raise rounds down to 0 (§7.20) | registered (S218) |
| `raise_refused` | A raise asked for and not won (§7.20) | registered (S218) |
| `promotion_pay_lower` | A promotion paying less than raises had brought (§7.20) | registered (S218) |
| `savings_not_used` | A bill cash could not cover while there were savings (§7.19) | registered (S217) |
| `wage_lost` | A held job that paid nothing for hours not worked (§7.21) | registered (S219) |
| `promotion_held_back` | A promotion only the score stood in the way of (§7.21) | registered (S219) |
| `job_standing_kept` | A job held before, with the score or warnings it was left with (§7.21) | registered (S219) |
| `wrong_location` | An action's type is not in the current location's `actionTypes` (§7.9), or a `travel` target is not in `connections` | registered (W53) |
| `plan_empty` | `end_week` with nothing planned, where the campaign forbids it (`SimulationCampaign.emptyPlanPolicy: "forbid"`, §7.11) | registered (W100) |
| `week_limit_reached` | The scenario's week cap is exhausted | specified, not yet dispatched |
| `event_response_pending` | `end_week`, or a `plan.add` for any `ActionType` other than `respond_to_event`, while a `PendingEventResponse` (§2.3) remains unaddressed by the current plan | registered (W94) |
| `unexpected_params` | A `params` key §4 does not declare for that `actionId` (for `plan.add`, for that `actionType`) — 04 §3 | registered (S136) |
| `unknown_target` | A `plan.add` whose `targetId` is not an id in its `actionType`'s domain, or whose `choiceId` is not in the named response's `availableChoiceIds` (§4). It is checked last, after `unexpected_params` and `event_response_pending`, so no input those already reject changes code | registered (S138) |

Reused from the base set: `unknown_action`, `requirement_unmet`, `session_ended`,
`action_not_available` (a `"custom"` `GameAction` reaching resolution, §4.2).

**A week refused over one planned action names it.** `end_week` resolves the plan in order, and the
first action that cannot execute refuses the whole week. That error, whatever its code, carries
`details: { planIndex, actionType }` (04 §11's `ValidationError.details`): `planIndex` is the
action's zero-based position in the pending plan, the same index `plan.remove` takes, and
`actionType` is its type. The code and message are the resolver's own. An `end_week` refusal that no
single action caused, `event_response_pending` or `plan_empty` or `unexpected_params`, carries no
`details`. `previewAction` returns the same error, so a client can find and remove the action
without submitting the week. Only the player's plan is covered: a rival's action that cannot execute
is skipped, not refused (§7.10).

**Campaign validation — what `validateCampaign` returns (§14):**

| Code | Tier | When |
|---|---|---|
| `invalid_simulation_content` | 1 | `Campaign.content` is not shaped like simulation content (§14, the shape rule) — at `content`, or at `content.<field>` for one definition array — S142 |
| `invalid_kind` | 1 | `validateCampaign` was handed a campaign whose `kindId` is not `simulation`, at `kindId` — S142 |
| `duplicate_id` | 1 | Two definitions of the same content type share an `id` |
| `dangling_reference` | 1 | A definition references an `id` that resolves to nothing |
| `numeric_natural_key` | 1 | An addressing path segment is all digits where a natural key is required (§7.1) |
| `unknown_rival_strategy` | 1 | `RivalConfig.strategyId` (§7.8) names no registered `AgentStrategy` (§7.10) — W101 |
| `unknown_collection` | 1 | An `exists`/`count` `collection` names a path outside §8.2's eight-entry table — W111 |
| `unknown_collection_field` | 1 | A `where` `field` is not a scalar property its collection's item type declares (§8.2) |
| `optional_field_operator` | 1 | A `where` `field` names an optional property under an operator other than `equals`/`not_equals`/`in`/`not_in` (§8.2) |
| `invalid_attendance_window` | 1 | `SimulationCampaign.attendanceTracking.windowWeeks` (§7.11) is not a positive integer — W100 |
| `invalid_tuning_value` | 1 | A §7.14 campaign-physics value is non-finite, breaks its integer rule, falls outside its range, or a record-typed field is not an object — W117–W119 |
| `unknown_tuning_key` | 1 | A §7.14 need-delta or `actionTimeCosts` record names a key outside its closed union — W117–W119 |
| `invalid_eviction_stages` | 1 | `SimulationCampaign.evictionStages` (§7.14) is not a valid ordered subsequence of the six `EvictionStage` members — W118 |
| `unreachable_content` | 2 | A definition nothing in the campaign ever references |
| `unsatisfiable_achievement` | 2 | An `AchievementDefinition.condition` reads a counter or flag nothing writes |

Reused from the base set: `read_only_field` (a `Modifier` targeting a formula-only
`DerivedPath`), `missing_string_key` — the same two `story-graph`'s own validator reuses.

**Audit — `StateChange.reason` values (04 §12).** All are emitted on `visible: true`
records, so each owes a resolvable message exactly as a rejection does; there is no audit
namespace exempt from §12's completeness rule.

| Code | Emitted by |
|---|---|
| `action_work`, `action_work_overtime`, `action_search_for_work`, `action_apply_for_job`, `action_negotiate_job_terms` | the employment resolvers (§5.1, W53) |
| `action_enroll_course`, `action_attend_class`, `action_study`, `action_withdraw_course` | the education resolvers (W54) |
| `action_eat`, `action_rest`, `action_move_housing` | the needs and housing resolvers |
| `action_pay_bills`, `action_borrow_money`, `action_repay_debt`, `action_deposit_savings`, `action_invest` | the finance resolvers (W55) |
| `action_withdraw_savings` | `withdraw_savings` (S217) |
| `raise_requested` | `negotiate_job_terms` under `raises`, won or lost (S218) |
| `performance_changed` | `employment` under `performanceRules` (S219). `performance_warning` and `performance_too_low` are its messages for a warning and a dismissal |
| `action_shop`, `action_maintain_item`, `action_repair_item`, `action_sell_item`, `action_travel`, `action_socialize`, `action_exercise` | the possessions, places and people resolvers (W56) |
| `action_respond_to_event`, `action_accept_opportunity`, `action_decline_opportunity` | the events and opportunities resolvers (W57) |
| `need_drift` | the `needs` end-of-week system (§3) |
| `wage_payment` | `finance_income` |
| `rent_charged` | `housing` |
| `rent_overdue`, `eviction_advanced` | `finance_reconcile` (W55) |
| `education_course_completed`, `education_course_failed`, `education_skill_awarded`, `education_credential_awarded` | the `education` system (W54) |
| `item_condition_decayed` | the `inventory` system (W56) |
| `item_cost_charged` | the `inventory` system (§7.5, W112) |
| `event_fired` | the `events` system (W57) |
| `opportunity_offered`, `opportunity_expired`, `opportunity_revoked` | the `opportunities` system (W57) |
| `headline_shown`, `world_strangeness_shifted` | the `headline` and `events` systems (W57) |
| `relationship_drift` | the `relationships` end-of-week system, only when `SimulationCampaign.relationshipDrift` (§7.11) is declared |
| `career_tier_reached`, `job_started`, `job_ended`, `job_promoted`, `termination_warning`, `job_terminated`, `severance_paid` | hiring, job changes, promotion and `enforceTermination` (§7.15) |
| `job_time_committed`, `already_worked` | `employmentRules.commitsTime`: the weekly commitment, and the refusal of a second `work` (§7.15) |
| `item_consumed`, `need_threshold`, `need_time_committed`, `event_effect`, `overdue_balance_updated` | consumables, need thresholds, one-time event effects and the overdue total (§7.15) |
| `reward_granted`, `hiring_check_failed`, `promotion_check_failed`, `housing_effect`, `debt_interest`, `trait_applied` | the §7.16 rules |
| `reward_deducted` | a reward that lowers a value, under `corrections: "apply"` (§7.15); `reward_granted` otherwise |
| `time_not_committed`, `running_cost_owed` | a commitment that did not fit, and a running cost added to debt (§7.15) |
| `action_skipped`, `application_lapsed` | the strict week's skip, and an application an accepted offer outranks (§7.15, §7.16) |
| `attendance_updated` | the `employment` end-of-week system, only when `SimulationCampaign.attendanceTracking` (§7.11) is declared |
| `action_start_project`, `action_work_on_project`, `action_start_business`, `action_operate_business` | the project/business resolvers (§5.1, W101) |
| `project_completed` | the `work_on_project` resolver, when `progressUnits` reaches `requiredUnits` (§6.12, W101) |
| `business_revenue`, `business_expense` | the `business` end-of-week system (§3, §7.12, W101) |
| `business_closed` | the `operate_business` resolver, voluntary close (§6.12, W101) |
| `business_insolvent` | the `business` end-of-week system, `cashOnHandCents` below `minimumCashCents` (§6.12, §7.12, W101) |
| `chain_advanced` | the `events` system, when a `"game"`-scoped chain's `currentStep` moves (§2.2, §7.13, W102) |
| `profile_chain_advanced` | the `events` system, when a `"profile"`-scoped chain's `currentStep` moves — the record `Kind.profileData.fold` reads (§2.2, 04 §7.1, W102) |

> **`profile_chain_advanced` is a separate code rather than a `path` prefix on
> `chain_advanced`, and the split is what keeps `fold` from string-matching.** 04 §12's own
> convention is that `path` names *what* changed and `reason` names *why*, with `reason` the
> field a consumer switches on; a fold that decided scope by inspecting the path would be
> parsing prose, and a fold that looked the scope up from `EventChainDefinition` would need
> content it is not given. Both codes carry the same `path` — `chain.<chainId>` — and both are
> `visible: true`, because a player who is told a thread moved forward is also owed the fact
> that this one carries into the next life.

> **This set grows as the dispatched systems land, and that is deliberate.** A code joins
> `Kind.reasonCodes` when the unit that actually produces it exists, not when this table
> first names it — the precedent `story-graph` set, whose own codes joined across W10, W11,
> W12 and W14 rather than being pre-declared. `week_limit_reached` is the one still
> outstanding. `plan_empty` was the other until W100: §7.11's `emptyPlanPolicy` field closed
> its additional gate, and `advance.ts`'s `end_week` now returns it whenever that field reads
> `"forbid"` and the plan is empty. The shipped set lives in
> `src/engine/src/kinds/simulation/reasons.ts`.
>
> **The policy has no gate, and that cost eighteen codes.** Registry validation checks
> *registered → has a message*; nothing checks *emitted → registered*, so W53 and W55
> emitted eighteen visible audit codes that no client could resolve, and every gate stayed
> green until a reconciliation compared the two sets by hand. Adding an audit `reason`
> means registering it in the same commit — the completeness check will not catch the
> omission. Recorded in `90-decisions.md`.
>
> **The second lapse was this table, not the code.** W56 and W57 registered their seventeen
> audit codes at the point of emission — exactly the discipline the paragraph above asks for
> — and neither added a row here, so the table under-reported the shipped set by seventeen
> until reconciliation compared the two again. That failure has the same shape and the
> opposite direction, and no gate covers it either: nothing checks *registered → tabulated*.
> The shipped set is `src/engine/src/kinds/simulation/reasons.ts`; when the two disagree,
> that file is right and this table is what moves.

Each code's `messageKey` lives under `simulation.reason.<code>` (04 §12), the
`<kindId>.reason.*` convention — not to be confused with 05 §9's `kind.<kindId>.*` *event*
namespace, §11 below.

---

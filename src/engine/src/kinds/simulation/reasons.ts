/**
 * Simulation kind — the reason codes this kind adds to the base set (10 §10).
 *
 * Contract: `10-simulation-kind.md` §10.
 *
 * Mirrors `kernel/reasons.ts`'s and `kinds/story-graph/reasons.ts`'s own pattern exactly —
 * a const array, a `Record<Code,string>` message table the compiler forces complete, and a
 * `ReadonlyMap<LocKey,string>` built from both. Messages live under `simulation.reason.*`
 * (10 §10's `<kindId>.reason.*` convention), not `core.reason.*`.
 *
 * Grows incrementally as each build unit introduces the code it actually produces — the
 * same precedent `story-graph/reasons.ts` set (its own header: codes joined across
 * W10/W11/W12/W14, not pre-declared from the contract on day one). §10 names five more
 * (`insufficient_time`, `insufficient_funds`, `plan_empty`, `week_limit_reached`,
 * `wrong_location`); each joins here once the unit that dispatches it exists, not before.
 *
 * W52 adds its own Tier 1/2 content-validation codes (§14) — `missing_string_key` and
 * `read_only_field` are reused from the base set (`core.reason.*`), the same choice
 * `story-graph/validate.ts` (W14) made for the identical failures.
 *
 * W53 dispatches two of the five §10 names "specified, not yet dispatched" —
 * `insufficient_time` (a plan exceeds available time units) and `wrong_location` (an
 * action's type isn't in the current location's `actionTypes`) — from the five real
 * employment resolvers (`resolvers.ts`). `insufficient_funds`, `plan_empty` and
 * `week_limit_reached` stayed undispatched there: none of the five employment actions
 * carried a money cost.
 *
 * W54 dispatches `insufficient_funds` — `enroll_course` is the first resolver with a real
 * money cost (`CourseDefinition.tuitionCents`). `plan_empty` and `week_limit_reached` stay
 * undispatched — unrelated to education.
 *
 * W54 also adds four action audit codes (`action_enroll_course`, `action_attend_class`,
 * `action_study`, `action_withdraw_course`) and four end-of-week education codes
 * (`education_course_completed`, `education_course_failed`, `education_skill_awarded`,
 * `education_credential_awarded`).
 *
 * **Reconciliation (2026-08-08) registers eighteen audit codes W39/W53/W55 emitted without
 * ever adding them here.** Every one rides on a `visible: true` `StateChange`, so each was
 * reaching a client with a `reason` the string table could not resolve — precisely the
 * defect 04 §12's callout describes and that `90-decisions.md`'s 2026-08-06 entry closed for
 * `story-graph`'s two. The reason it recurred at nine times the size is that
 * `buildValidatedContentRegistry` (`core/validation/tiered.ts`) only checks
 * *registered → has message*; nothing checks *emitted → registered*, so the completeness
 * gate stayed green throughout. W54 registered its own audit codes; W53 and W55 did not,
 * which is why the two blocks below look inconsistent in origin but not in kind.
 *
 * W56 registers its own eight at the point of emission, the discipline that reconciliation
 * established.
 *
 * W57 registers nine more the same way — three action codes for the events/opportunities
 * resolvers, and five end-of-week codes plus `world_strangeness_shifted` for the systems
 * `endOfWeek.ts` un-stubbed.
 *
 * **`plan_empty` and `week_limit_reached` are still the two §10 names not dispatched as
 * *reason codes*, and W57 does not change that.** §12's `week_limit_reached` is a
 * `SimulationResolution.resolution` value — a terminal identity `outcome()` reports, now
 * reachable — which is a different thing from §10's rejection code of the same name. A week
 * cap being reached ends the game rather than rejecting an action, so nothing yet returns it
 * as a `ValidationError`, and this file's own rule is that a code joins when the unit that
 * produces it exists. `plan_empty` keeps its separate gate: no `SimulationCampaign` field
 * exists for a campaign to forbid an empty plan with.
 *
 * W94 adds `event_response_pending` — §2.3's own callout that "the concrete reason code is
 * named once §10 has a real caller to attach it to." `advance.ts`'s `end_week` and `plan.add`
 * (for any `ActionType` other than `respond_to_event`) are that caller, rejecting while
 * `unaddressedPendingResponses` (`state.ts`) is non-empty.
 *
 * W111 adds `unknown_collection` — `validate.ts`'s Tier 1 rejection of an `exists`/`count`
 * naming a collection outside §8.2's closed seven-path table, registered in the same commit
 * that emits it (this file's own header discipline).
 *
 * W112 adds `item_cost_charged` — `endOfWeek.ts`'s `inventory` system levying the summed
 * `ItemDefinition.weeklyCostCents` of every owned, usable instance against `cashCents`
 * (§7.5, 90-decisions W105.2), the same single-total-charge shape as `rent_charged`.
 *
 * S136 adds `unexpected_params` — `advance.ts`'s refusal of a `params` key §4 does not
 * declare, the same code `story-graph` uses under its own namespace.
 *
 * S138 adds `unknown_target` — `advance.ts`'s refusal of a `plan.add` `targetId` or
 * `choiceId` outside the domain §4 gives its `actionType`.
 */

import type { LocKey } from "../../core/localization/types.js";

export const SIMULATION_REASON_CODES = [
  "action_not_planned",
  "duplicate_id",
  "dangling_reference",
  "numeric_natural_key",
  "unreachable_content",
  "unsatisfiable_achievement",
  "insufficient_time",
  "wrong_location",
  "insufficient_funds",
  // §7.17 — the lender refuses more debt than recent pay supports.
  "credit_limit_reached",
  "action_enroll_course",
  "action_attend_class",
  "action_study",
  "action_withdraw_course",
  "education_course_completed",
  "education_course_failed",
  "education_skill_awarded",
  "education_credential_awarded",
  // Action audit codes (W53/W55, registered by reconciliation) — `resolvers.ts` emits one
  // per resolved action, mirroring W54's own four above.
  "action_work",
  "action_work_overtime",
  "action_search_for_work",
  "action_apply_for_job",
  "action_negotiate_job_terms",
  "action_eat",
  "action_rest",
  "action_move_housing",
  "action_pay_bills",
  "action_borrow_money",
  "action_repay_debt",
  "action_deposit_savings",
  "action_withdraw_savings",
  "insufficient_savings",
  "raise_requested",
  "raise_too_soon",
  "raise_ceiling_reached",
  "raise_too_small",
  "raise_refused",
  "wage_lost",
  "savings_not_used",
  "promotion_held_back",
  "promotion_pay_lower",
  "job_standing_kept",
  "performance_changed",
  "performance_warning",
  "performance_too_low",
  "action_invest",
  // End-of-week audit codes (W39/W53/W55, registered by reconciliation) — `endOfWeek.ts`'s
  // `needs`, `financeIncome`, `housing` and `financeReconcile`.
  "need_drift",
  "wage_payment",
  "rent_charged",
  "rent_overdue",
  "eviction_advanced",
  // W56 — possessions, places and people. Seven action audit codes, one end-of-week code.
  "action_shop",
  "action_maintain_item",
  "action_repair_item",
  "action_sell_item",
  "action_travel",
  "action_socialize",
  "action_exercise",
  "item_condition_decayed",
  // W57 — events, opportunities, headlines. Three action audit codes and five end-of-week
  // codes, registered in the same commit that emits them (this file's own header).
  "action_respond_to_event",
  "action_accept_opportunity",
  "action_decline_opportunity",
  "event_fired",
  "opportunity_offered",
  "opportunity_expired",
  "opportunity_revoked",
  "headline_shown",
  "world_strangeness_shifted",
  // W94 — the mandatory-event gate (§2.3, §10).
  "event_response_pending",
  // W100 — campaign-tunable weekly rules (§7.11, §10). `plan_empty` dispatches from
  // `advance.ts`'s `end_week` when `SimulationCampaign.emptyPlanPolicy` is `"forbid"` and the
  // plan has no action;
  // `relationship_drift`/`attendance_updated` are the two new end-of-week audit codes;
  // `invalid_attendance_window` is `validate.ts`'s Tier 1 rejection of a non-positive-integer
  // `AttendanceTrackingConfig.windowWeeks` (§14) — §10's table states the rule but leaves the
  // exact code to the implementation, the same latitude §14's own closing paragraph grants
  // every other concrete Tier 1/2 check.
  "plan_empty",
  "relationship_drift",
  "attendance_updated",
  "invalid_attendance_window",
  // W101 — projects, businesses, and rival scarcity (§7.8, §7.12, §10, §14). Four action
  // audit codes, one project completion code, four business end-of-week codes, and the
  // Tier 1 rival-strategy validation code, registered in the same commit that emits them.
  "action_start_project",
  "action_work_on_project",
  "action_start_business",
  "action_operate_business",
  "project_completed",
  "business_revenue",
  "business_expense",
  "business_closed",
  "business_insolvent",
  "unknown_rival_strategy",
  // W102 — profile chains and simulation save migration (§2.2, §7.13, §10). Emitted by the
  // `events` system when a chain's `currentStep` moves; the two codes split by scope so
  // `Kind.profileData.fold` can switch on `reason` rather than parsing `path`.
  "chain_advanced",
  "profile_chain_advanced",
  // W111 — conditions over collections (§8.2, §14).
  "unknown_collection",
  // W116 — `where` fields an item type declares (§8.2, §14).
  "unknown_collection_field",
  "optional_field_operator",
  // W112 — a car that costs money to run (§7.5).
  "item_cost_charged",
  // W117/W118 — campaign physics (§7.14, §10, §14). The three rule families: a bad value, an
  // unknown key, and an invalid eviction ladder (registered with `evictionStages`, W118).
  "invalid_tuning_value",
  "unknown_tuning_key",
  "invalid_eviction_stages",
  // S136 — acceptance is declaration (§4, 04 §3). `advance.ts` rejects a `params` key §4
  // does not declare for the action, or for `plan.add`'s `actionType`.
  "unexpected_params",
  // S138 — `plan.add` names only what the game issued (§4). `advance.ts` rejects a `targetId`
  // outside its type's domain, or a `choiceId` the named pending response does not offer.
  "unknown_target",
  // S142 — the Tier 1 shape check (§14), run before every other validator
  "invalid_simulation_content",
  "invalid_kind",
  // §7.15–§7.16 — employment, consumption, need, reward, check and home rules.
  "career_tier_reached",
  "job_started",
  "job_ended",
  "job_promoted",
  "termination_warning",
  "job_terminated",
  "severance_paid",
  "job_time_committed",
  "already_worked",
  "item_consumed",
  "need_threshold",
  "need_time_committed",
  "event_effect",
  "reward_granted",
  "reward_deducted",
  "hiring_check_failed",
  "position_filled",
  "rival_job_changed",
  "rival_course_completed",
  "rival_won",
  "rival_out",
  "promotion_check_failed",
  "housing_effect",
  "debt_interest",
  "trait_applied",
  "action_skipped",
  "time_not_committed",
  "running_cost_owed",
  "application_lapsed",
  "overdue_balance_updated",
] as const;

export type SimulationReasonCode = (typeof SIMULATION_REASON_CODES)[number];

const SIMULATION_REASON_TEXT: Readonly<Record<SimulationReasonCode, string>> = {
  action_not_planned: "That plan entry no longer exists.",
  duplicate_id: "This campaign uses the same id twice where ids must be unique.",
  dangling_reference: "This campaign points to content that doesn't exist.",
  numeric_natural_key: "This campaign uses an all-digit id where the id addresses a collection member by natural key.",
  unreachable_content: "This campaign declares content nothing in it ever reaches.",
  unsatisfiable_achievement: "This achievement's condition references a counter or flag nothing in this campaign ever writes.",
  insufficient_time: "That plan needs more time than you have left this week.",
  wrong_location: "You can't do that here.",
  insufficient_funds: "You can't afford that right now.",
  credit_limit_reached: "Your recent pay doesn't support borrowing that much more.",
  action_enroll_course: "You enrolled in the course.",
  action_attend_class: "You attended class.",
  action_study: "You studied.",
  action_withdraw_course: "You withdrew from the course.",
  education_course_completed: "You completed the course.",
  education_course_failed: "You did not pass the course.",
  education_skill_awarded: "You gained a new skill.",
  education_credential_awarded: "You earned a credential.",
  action_work: "You worked this week.",
  action_work_overtime: "You worked overtime this week.",
  action_search_for_work: "You searched for work.",
  action_apply_for_job: "You applied for the job.",
  action_negotiate_job_terms: "You negotiated your terms.",
  action_eat: "You ate.",
  action_rest: "You rested.",
  action_move_housing: "You moved.",
  action_pay_bills: "You paid what you owed.",
  action_borrow_money: "You borrowed money.",
  action_repay_debt: "You repaid debt.",
  action_deposit_savings: "You moved money into savings.",
  action_withdraw_savings: "You took money out of savings.",
  insufficient_savings: "You don't have that much in savings.",
  raise_requested: "You asked for a raise.",
  raise_too_soon: "It's too soon to ask for another raise.",
  raise_ceiling_reached: "This job won't pay you any more than it does now.",
  raise_too_small: "A raise on this pay would come to nothing.",
  raise_refused: "Your employer turned down your request for a raise.",
  wage_lost: "Your job paid nothing this week, because you didn't work its hours.",
  savings_not_used: "Your cash didn't cover this week's bills. Bills are never paid from savings.",
  promotion_held_back: "You weren't promoted, because your work isn't good enough yet.",
  promotion_pay_lower: "Your new job pays less than your last one did with its raises.",
  job_standing_kept: "You have worked here before, and your record there still counts.",
  performance_changed: "How well you are doing at work changed.",
  performance_warning: "You were warned that your work isn't good enough.",
  performance_too_low: "You were let go because your work wasn't good enough.",
  action_invest: "You invested.",
  need_drift: "A week passed, and it took its toll.",
  wage_payment: "You were paid.",
  rent_charged: "Rent was charged.",
  rent_overdue: "Rent went unpaid, and a late fee was added.",
  eviction_advanced: "Your eviction moved one stage closer.",
  action_shop: "You bought it.",
  action_maintain_item: "You kept it in working order.",
  action_repair_item: "You had it repaired.",
  action_sell_item: "You sold it on.",
  action_travel: "You made the trip.",
  action_socialize: "You spent time with someone.",
  action_exercise: "You exercised.",
  item_condition_decayed: "Something you own is wearing out.",
  action_respond_to_event: "You dealt with it.",
  action_accept_opportunity: "You took the offer.",
  action_decline_opportunity: "You turned the offer down.",
  event_fired: "Something happened this week.",
  opportunity_offered: "An opportunity came up.",
  opportunity_expired: "An opportunity passed you by.",
  opportunity_revoked: "An opportunity was withdrawn.",
  headline_shown: "This week's news.",
  world_strangeness_shifted: "The world feels a little different.",
  event_response_pending: "You need to deal with this first.",
  plan_empty: "You haven't planned anything for this week yet.",
  relationship_drift: "A relationship shifted a little this week.",
  attendance_updated: "Your attendance record was updated.",
  invalid_attendance_window: "The attendance tracking window must be a positive number of weeks.",
  invalid_tuning_value: "A campaign setting has a value that isn't allowed.",
  unknown_tuning_key: "A campaign setting names something that doesn't exist.",
  invalid_eviction_stages: "The eviction stages must run in order from none to evicted, each at most once.",
  action_start_project: "You started the project.",
  action_work_on_project: "You worked on the project.",
  action_start_business: "You started the business.",
  action_operate_business: "You closed the business.",
  project_completed: "You completed the project.",
  business_revenue: "The business brought in money this week.",
  business_expense: "The business spent money this week.",
  business_closed: "The business closed.",
  business_insolvent: "The business ran out of cash and closed.",
  unknown_rival_strategy: "This campaign names a rival strategy the engine doesn't have.",
  chain_advanced: "A thread in this story moved forward.",
  profile_chain_advanced: "A thread in this story moved forward — it will carry into your next game.",
  unknown_collection: "This campaign names a collection the engine doesn't have.",
  unknown_collection_field: "This campaign asks about a property its collection's items don't have.",
  optional_field_operator: "This campaign compares an optional property in a way that can fail during play.",
  item_cost_charged: "You paid to keep your things running.",
  unexpected_params: "This action doesn't take that detail.",
  unknown_target: "That isn't one of the options on offer.",
  invalid_simulation_content: "This campaign's content isn't shaped like simulation content.",
  invalid_kind: "This campaign's kind doesn't match simulation.",
  career_tier_reached: "You reached a new career level.",
  job_started: "You started a new job.",
  job_ended: "You left your old job.",
  job_promoted: "You were promoted.",
  termination_warning: "Your employer gave you a warning.",
  job_terminated: "You were let go.",
  severance_paid: "You received severance pay.",
  job_time_committed: "Your job takes up part of your week.",
  already_worked: "You have already worked this week.",
  item_consumed: "You used something up.",
  need_threshold: "Neglecting yourself is catching up with you.",
  need_time_committed: "You lose time this week to the state you're in.",
  event_effect: "What happened took its effect on you.",
  reward_granted: "You gained something.",
  reward_deducted: "You lost something.",
  hiring_check_failed: "Your application was turned down.",
  position_filled: "Someone else has that place.",
  rival_job_changed: "Your rival has a new job.",
  rival_course_completed: "Your rival finished a course.",
  rival_won: "Your rival got there first.",
  rival_out: "Your rival is out of the running.",
  promotion_check_failed: "You were passed over for promotion.",
  housing_effect: "Your home made a difference to your week.",
  debt_interest: "Interest was added to your debt.",
  trait_applied: "Your character shaped where you start.",
  action_skipped: "A planned action was skipped.",
  time_not_committed: "There was no time to commit to that this week.",
  running_cost_owed: "A running cost you could not pay was added to your debt.",
  application_lapsed: "Your job application lapsed: you took another offer.",
  overdue_balance_updated: "Your overdue total changed.",
};

/** `simulation.reason.<code>` → its shipped default-English message, for every code. */
export const SIMULATION_REASON_MESSAGES: ReadonlyMap<LocKey, string> = new Map(
  SIMULATION_REASON_CODES.map((code) => [`simulation.reason.${code}`, SIMULATION_REASON_TEXT[code]] as const),
);

/**
 * Engine-owned `LocKey`s this kind emits that are not reason codes — `kind.ts` merges this
 * into `Kind.reasonMessages` anyway, since that field is the only channel a `Kind` has for
 * threading its own strings into `buildValidatedContentRegistry`'s merged registry (`core/
 * validation/tiered.ts`). `resolvers.ts`'s `invest` is the first to need one:
 * `FinancialAccount.label` (§6.4) is a `LocKey`, but the account itself is engine-created
 * (`INVESTMENT_ACCOUNT_ID` is a fixed constant, not campaign content), so no
 * `SimulationCampaign` collection exists for a campaign author to supply this string —
 * `validate.ts`'s `validateLocKeys` only checks campaign-authored fields, and rightly so.
 */
export const INVESTMENT_ACCOUNT_LABEL_KEY: LocKey = "simulation.finance.investment.label";

export const SIMULATION_ENGINE_MESSAGES: ReadonlyMap<LocKey, string> = new Map([
  [INVESTMENT_ACCOUNT_LABEL_KEY, "Investments"],
]);

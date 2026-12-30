---
title: '4. Actions — One Model, Richer Verbs'
sidebar_label: '4. Actions — One Model, Richer Verbs'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 4. Actions — One Model, Richer Verbs

04 §3 states the core's action is a string `actionId` plus optional `params`, and anticipates
this kind mapping "richer verbs" onto it. Here is that mapping, which did not previously
exist:

| `actionId` | `params` | Effect |
|---|---|---|
| `plan.add` | `{ actionType, targetId?, … }` | Append to the pending plan |
| `plan.remove` | `{ index }` | Remove one planned action |
| `plan.clear` | — | Empty the plan |
| `end_week` | — | Resolve the plan and advance (§3) |

**Every one is a `submitAction` and appends one `LoggedAction`** (04 §2). Assembling a plan
is therefore replayable at the same grain as playing it — which matters, because a plan the
player built and revised is part of how the week turned out.

**This kind declares `params`**, unlike `story-graph` which rejects any (03 §8.2). That makes
it the first kind for which `08-session-capture` §3.2's rule has teeth: a fixture carries only
*declared* parameters, because `advance` rejects any other key (04 §3).

`plan.add`'s keys depend on its `actionType`. Every type accepts `actionType`. A type that
targets something accepts an optional `targetId`, and a type that does not, does not. Four types
take one more key, and no other type takes any:

| `actionType` | `targetId` names | Additional key |
|---|---|---|
| `apply_for_job` | a job in the campaign | — |
| `enroll_course`, `attend_class`, `study`, `withdraw_course` | a course in the campaign | — |
| `move_housing` | a housing option in the campaign | — |
| `shop` | an item definition in the campaign | — |
| `maintain_item`, `repair_item`, `sell_item` | an inventory instance, or one a `shop` in the pending plan will create | — |
| `travel` | a location in the campaign | — |
| `socialize` | an NPC in the campaign | — |
| `accept_opportunity`, `decline_opportunity` | an opportunity in the state | — |
| `respond_to_event` | a pending response in the state | `choiceId` (string — one of that response's `availableChoiceIds`) |
| `start_project` | a project in the campaign | — |
| `work_on_project` | a project instance, or one a `start_project` in the pending plan will create | — |
| `start_business` | a business in the campaign | — |
| `operate_business` | a business instance, or one a `start_business` in the pending plan will create | `close` (boolean) |
| `borrow_money`, `repay_debt`, `deposit_savings`, `withdraw_savings`, `invest` | — | `amountCents` (integer) |
| `work`, `work_overtime`, `search_for_work`, `negotiate_job_terms`, `eat`, `rest`, `exercise`, `pay_bills`, `custom` | — | — |

`plan.remove` takes only `index`; `plan.clear` and `end_week` take none. A key outside this
table, including one valid for a different `actionType`, is `unexpected_params` (§10). That
includes `targetId` on a type with no target: its resolver never read it, so accepting it only
let a caller's text into the log.

**`targetId` and `choiceId` are checked when they are added, not when they resolve.** `plan.add`
refuses a `targetId` outside its type's domain above, or a `choiceId` outside the named response's
`availableChoiceIds`, with `unknown_target` (§10). Nothing is appended, so the value never reaches
the plan or the log. An instance "a pending action will create" is one whose id the kind derives
from that action (`inv-`, `project-` or `business-` followed by the action's own id). It must
belong to an entry of the minting type that is in the plan when `plan.add` runs. The check asks
only whether the id was *issued* — by the campaign, by the state, or by the plan. Everything else
is still `end_week`'s, and it rejects or resolves those cases exactly as before: affordability,
requirements, an active enrollment, an item that a `shop` later in the plan has not bought yet,
and a `targetId` that a targeting type needs but was not given. `amountCents` and `close` carry
no text and are outside the check; a `targetId` or `choiceId` that is not a string names nothing
and is `unknown_target`. Before this check, a caller's string could sit in the plan and the
log until `end_week`, which was what blocked capturing this kind (`08-session-capture.md` §3.2).
When `end_week` refuses the week over one planned action, the refusal names that action (§10).

**Plans are immutable.** Every edit produces a new plan; preview is free and never requires
re-validating from scratch.

### 4.1 The Weekly Action Plan

```typescript
interface WeeklyActionPlan {
  readonly week: number;
  readonly actions: readonly GameAction[];   // §4.2
}
```

Sized against upstream §9.1, minus the two fields §2's callout box already excludes —
`totalTimeCost`/`totalMoneyCostCents` are computed on read, never stored, for the same reason
every other derived value in this kind is (§2.5's `demandBand`, and §6.1's derived-value layer).

Upstream also carries a `finalized` flag with no setter and no defined effect — dropped here
entirely, not merely unstated. `plan.clear`/`plan.add`/`plan.remove` mutate nothing in place
(immutability, above); `end_week` consuming a plan already *is* the commit point, so a second
"are you sure" flag inside replayable state would duplicate a decision the action model already
makes. A client wanting a confirmation prompt owns that prompt as presentation, not state.

`GameAction`'s own shape (`ActionType`, `targetId`, `parameters`) is upstream §9, not §9.1 —
ported in §4.2, alongside action resolution.

### 4.2 Action Types

```typescript
type ActionType =
  | "work" | "work_overtime"
  | "search_for_work" | "apply_for_job" | "negotiate_job_terms"
  | "attend_class" | "study" | "enroll_course" | "withdraw_course"
  | "shop" | "eat" | "rest" | "exercise" | "socialize" | "travel"
  | "maintain_item" | "repair_item" | "sell_item"
  | "pay_bills" | "borrow_money" | "repay_debt" | "deposit_savings" | "withdraw_savings" | "invest"
  | "move_housing"
  | "start_project" | "work_on_project"
  | "start_business" | "operate_business"
  | "accept_opportunity" | "decline_opportunity"
  | "respond_to_event"
  | "custom";

interface GameAction {
  id: string;
  type: ActionType;
  actorId: string;               // §6.3 — "player" or a rival's agent id

  targetId?: string;
  parameters: Record<string, unknown>;
}
```

`ActionType` is a closed union, not `string` — the same reason `DerivedPath` (§6.1) is: an open
string type would make "is this action supported" a runtime question, and a `ResolverTable`
(§5.1) keyed by it could not be checked for completeness at compile time.

**`timeCost` and money cost are never fields here.** Both are always engine-derived (§5.2),
never client-supplied — trusting a client's own figure would mean a client (or a future natural-
language adapter translating intent into `"custom"`) chooses its own costs, which contradicts
the core principle that a client never manipulates authoritative state (04 §1). Fourteen
zero-cost job applications a week is exactly the failure mode a client-supplied cost would
allow.

**`"custom"` is the escape hatch for adapter-translated intent** (upstream §15.1, out of scope
for this contract) **and has no resolver** (§5.1) — a `GameAction` reaching resolution with
`type: "custom"` fails with `action_not_available`. An adapter must translate natural-language
intent into a concrete `ActionType` *before* submission; there is no route around the
`ResolverTable` for it to take, because there is no entry in the table to route to.

`plan.add`'s own `{ actionType, targetId?, … }` params (this section's table, above) map
directly onto `GameAction.type`/`targetId`/`parameters` — assembling a plan is choosing which
`GameAction`s it will hold, one `plan.add` at a time.

---

---
title: '3. The Turn Is a Week'
sidebar_label: '3. The Turn Is a Week'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 3. The Turn Is a Week

`story-graph` resolves one choice per action. This kind assembles a plan across several
actions and then resolves the whole week at once:

```text
plan.add / plan.remove / plan.clear     → mutate the pending plan, no week advance
end_week                                → resolve the plan, then run end-of-week systems,
                                          then start the next week
```

**Start-of-week ordering is normative and its two-phase time handling is load-bearing**
(upstream §12.1):

```text
time_advance   increment week, reset spent time units
effects        expire activeEffects past expiresAtWeek
time_commit    recompute committed time from job and course commitments
events         present responses deferred from last week
```

> **Why time is split across two phases.** The week must increment *before* expiry, because
> `expiresAtWeek` is compared against the new week number — but commitments must be
> recomputed *after* it, because an expiring "reduced hours" effect changes what those
> commitments are. Collapsing them forces one to be wrong, and the failure is silent: the
> player is quietly granted or robbed of time units with nothing to show it. This is the
> kind of rule the determinism harness cannot catch and the replay oracle (07) can.

**End-of-week ordering is equally normative** (upstream §12.2), run once `end_week` has
resolved every planned action (§5):

```text
employment          education          finance_income     business
inventory            housing            finance_reconcile   needs
relationships         opportunities      events              headline
goals                 failure            week_limit          achievements
history
```

Order is stable and covered by test, the same as start-of-week. `headline` runs after `events`
so a week's headline can reference the strangeness level that week's own events just moved.
`achievements` runs second-to-last because an achievement condition may depend on anything
earlier in the pass, including a counter a `goals`/`failure` system just incremented.

**`business` (§7.12, W101) sits immediately after `finance_income`, before `inventory`/
`housing` — the same reasoning `finance_income` itself already states for running before
`housing`.** Business revenue/expenses (§7.12) must post before `housing` charges rent, so a
business's own income is spendable against this week's rent the same way wages already are;
it must post after `finance_income` rather than being folded into it, because
`finance_income` is specified (upstream, and this contract) as wages-and-scheduled-expenses
only — widening its own meaning to include business cashflow would be the kind of silent scope
creep this document's "one system, one concern" pattern (`employment` vs. `education` vs.
`inventory`, none of which absorb an adjacent concern either) exists to prevent. `business`
runs before `inventory`/`housing` rather than after `finance_income` alone, because
`BusinessRecord.status` closing insolvent (§7.12) is itself a cashflow fact this week's
`housing`/`finance_reconcile` passes should already see, the same "downstream systems see this
week's own upstream changes" property every other ordering choice in this list already
protects.

> **Why finance runs twice.** `finance_income` (wages in, scheduled expenses out) must run
> *before* `housing`, so rent is payable from this week's own wages; `finance_reconcile`
> (overdue balances, late fees, eviction advancement) must run *after* `housing`, so it can see
> rent that just went unpaid. A single combined `finance` pass satisfies only one of the two —
> rent charged before wages arrive produces false overdrafts for a solvent player, while
> reconciling before housing means eviction escalation lags its own trigger by a full week.
> Splitting the pass is the only ordering that satisfies both.

**`history` appears in this list as a system name, not as adopted state.** §2 already declines
`history: HistoryEntry[]` as a `SimulationKindState` field — the position in this ordering is
upstream's own, restated for completeness of the list, not evidence the field is coming.

**`week_limit` is added here, absent from upstream, and closes what was §12's open item.**
Upstream's `END_WEEK_SYSTEM_ORDER` never schedules a check of a scenario's `weekLimit` against
the current week at all — this contract's own addition, not a gap in transcription. It sits
after `failure` and before `achievements`: both `goals` and `failure` have had their turn
(and, per `goalFailurePrecedence` below, so has whichever of the two wins a same-week tie) by
the time it runs, and `achievements` (§12) must still see the final `resolution` before it
evaluates. `week_limit` writes `state.resolution = "week_limit_reached"` only when
`state.resolution` is still `null` and `scenario.weekLimit` is defined with
`state.calendar.currentWeek >= scenario.weekLimit` — so a week that both exhausts the limit
and lands a goal or a failure keeps that result; `week_limit_reached` is exclusively what a
week reports when neither `goals` nor `failure` had anything to say. §12 states the reasoning.

**Goals run before failure — a per-scenario tie-break, not a fixed rule.**
`ScenarioDefinition.goalFailurePrecedence: GoalFailurePrecedence` (§7.8, declared there
alongside the type it's shaped by) defaults to `"goals_win"`. When a completion condition and a
failure condition are both satisfied at the end of the same week, the default exists because
the alternative produces the worst available ending — reaching every goal while also being
evicted, reported as a loss — and punishes a player for a race they could not see coming.
`"failure_wins"` exists for a scenario that wants survival to matter more than achievement, an
authored difficulty choice rather than a global rule.

**`initialState(campaign, ctx): InitialStateResult<KState>`** (04 §4) builds the calendar
at week one with a full time budget, the player and world state the campaign declares, and
an empty plan. `status` is always `"active"`: unlike `story-graph`, where an authored chain
can settle straight to an ending before the player ever acts, this kind has no path from
`initialState` to a terminal state — every `outcome()` value besides `null` (§12) requires
at least one `end_week`, and week one has not run yet. `InitialStateResult` exists so a kind
can report an immediate terminal state (04 §4: `KState` is opaque to the core, "so the kind
must *say so*"); this kind simply never needs to.

---

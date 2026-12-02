---
title: '5. Resolution and StateChange'
sidebar_label: '5. Resolution and StateChange'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 5. Resolution and `StateChange`

The pipeline dispatches per action type, validates, applies, and emits audit records
(upstream §10.0–§10.4). Two rules carry over unchanged because the core already adopted
them from here:

- **`StateChange` is an audit record emitted by typed reducers, never the mutation
  mechanism** (04 §12 — which cites this kind's §10.4 as its origin).
- **Immutability is unconditional**: every operation returns a new state.

A rejected action returns a `ValidationError` with its reason code, leaves state unchanged,
and does **not** advance the log (04 §4) — so `seq` repeats on the next attempt, with the
consequences 05 §5 and 07 §3.1 describe.

**What follows is internal to this kind's own `end_week` resolution — not part of the Kind
seam.** `Kind.advance` (04 §4) returns exactly one `AdvanceResult` per `submitAction` call; the
types below describe how *one* `end_week` call resolves the *several* `GameAction`s a plan can
hold before it produces that single result. `04-core.md`'s `StateChange`/`OutcomeMessage`
(§12) and `ValidationError`/`ValidationWarning` (§11) are reused throughout, unchanged — this
kind does not restate its own version of any of them, unlike upstream, whose own §10.2/§10.4
shapes predate and diverge from what the core later adopted (extra fields, extra `StateChange`
operations no reducer here uses). Porting upstream's versions verbatim would reintroduce
exactly the two-sources-of-truth problem the envelope-duplication rule exists to prevent, one
level down from state into result types.

### 5.1 Resolver Dispatch

```typescript
interface ActionResolver {
  readonly type: ActionType;                                          // §4.2

  canExecute(state: SimulationKindState, action: GameAction, ctx: KindContext): ActionValidation;
  calculate(state: SimulationKindState, action: GameAction, ctx: KindContext): ActionOutcome;
  apply(state: SimulationKindState, outcome: ActionOutcome): SimulationKindState;
}

type ResolverTable = Record<Exclude<ActionType, "custom">, ActionResolver>;
```

`Record` over the closed union means **a missing resolver is a compile error, not a runtime
surprise** — adding a member to `ActionType` without writing its resolver fails the build,
which is the behavior a union content files reference by name should have. `"custom"` is
excluded deliberately and has no resolver (§4.2).

Reconciled against 04 §3.1's `KindContext` rather than upstream's own bespoke
`ResolutionContext { registry, week, rng, derived }` — `KindContext` already carries
`registry`/`rng`/`derive` (`ctx.rng` *is* this action's substream); `week` is
`state.calendar.currentWeek` (§2.1), not a value the context needs to carry separately; and
`derived` is the `DerivedValueResolver` (§6.1), reachable the same way this kind reaches
anything else it defined rather than through a second, parallel context object upstream
invented before the real one existed.

### 5.2 The Resolution Pipeline

```text
receive action
→ validate action schema
→ validate actor, target, prerequisites, location
→ calculate time cost                          ← engine-derived, never client-supplied (§4.2)
→ validate available time
→ calculate money cost                         ← engine-derived, never client-supplied (§4.2)
→ validate money, inventory
→ calculate modifiers (§7.1)
→ perform a seeded random roll if required      (ctx.rng, §13)
→ produce an outcome
→ apply state changes via typed reducers
→ emit StateChange audit records
→ trigger dependent effects
```

One step from upstream's own pipeline is dropped rather than restated: **"record history"** —
consistent with `history` staying unadopted (§2) for the same reason it's absent from the
end-of-week order (§3).

### 5.3 Per-Action Outcome

```typescript
/** This kind's own runtime-validation result — distinct from 04-core's `ValidationResult`
 *  (04 §11), which is load-time *campaign* validation. Named differently on purpose: the two
 *  are not the same concept, and upstream's identical name for both was never disambiguated
 *  because upstream has no load-time campaign-validation concept of its own to collide with. */
interface ActionValidation {
  valid: boolean;
  errors: ValidationError[];      // 04 §11, reused
  warnings: ValidationWarning[];  // 04 §11, reused

  calculatedTimeCost?: number;
  calculatedMoneyCostCents?: Cents;
}

interface ActionOutcome {
  actionId: string;
  success: boolean;

  degree: "critical_failure" | "failure" | "partial" | "success" | "critical";

  reason: ReasonCode;

  changes: StateChange[];             // 04 §12, reused
  generatedEvents: string[];
  generatedOpportunities: string[];
  messages: OutcomeMessage[];         // 04 §12, reused
}
```

`degree` is why `ConditionalOutcome.onDegree` (§7.6) can branch an event's outcome on more than
pass/fail — a `"partial"` success and a `"critical"` one are different results content can
react to differently, not merely different flavors of the same success.

**`ResolutionDebugInfo` (upstream §3.3) is not ported.** It exists upstream to answer "why did
this action turn out this way," gated on a `metadata.transparency` field — but `metadata` lives
on the session-store record in this repository (§2, "outside replayable state"), not in
`SimulationKindState`, so there is no field here for it to gate on. This platform already has a
mechanism for exactly upstream's stated purpose — development, testing, balancing — that upstream
didn't have: a `trace`-severity event on the observability channel (05-observability.md), which
this kind already uses for `system.ran` (§11) for the identical reason (localizing a regression
to the phase that moved). Superseded, not merely absent.

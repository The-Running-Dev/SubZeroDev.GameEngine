---
title: '12. Terminal Identity'
sidebar_label: '12. Terminal Identity'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 12. Terminal Identity

`Kind.outcome` (04 §3) returns this kind's terminal identity for the replay oracle
(07 §3.3):

```typescript
interface SimulationResolution {
  resolution: "goals_met" | "failed" | "week_limit_reached";
  goalsMet: readonly string[];      // completed GoalDefinition ids, sorted
  goalsFailed: readonly string[];   // failed GoalDefinition ids, sorted
  resolvedAtWeek: number;
}

outcome(state: SimulationKindState): {
  terminal: boolean;                                                 // 04 §3.2
  terminalId: string | null;                                         // 04 §3.2 — the resolution token
  resolution: "goals_met" | "failed" | "week_limit_reached" | null;  // null while active
  goalsMet: readonly string[];      // completed GoalDefinition ids, sorted
  goalsFailed: readonly string[];   // failed GoalDefinition ids, sorted
} {
  const terminal = state.resolution;
  return {
    terminal: terminal !== null,
    terminalId: terminal?.resolution ?? null,
    resolution: terminal?.resolution ?? null,
    goalsMet: terminal?.goalsMet ?? [],
    goalsFailed: terminal?.goalsFailed ?? [],
  };
}
```

**`terminalId` is the `resolution` token**, satisfying the cross-kind floor
([`04-core.md`](../04-core.md) §3.2) without inventing a fourth vocabulary. `resolution` stays as
its own field: it is the typed union this kind's own readers already switch on, and narrowing it
to the base's `string | null` would cost every one of them exhaustiveness checking to buy
nothing. The duplication is a widening, which §3.2 is explicit about permitting — the base is a
floor, not a ceiling.

**This kind implements no `terminalCount`.** Its terminal set is the three tokens above, fixed by
this contract rather than declared by a scenario, so a count of them is a fact about the engine
and not about the campaign a player is looking at. "One of three resolutions reached" is not
progress; it is a category label with a denominator glued on. Per
[`04-core.md`](../04-core.md) §7.3 the omission means a simulation campaign carries no `progress`
object at all, which is the correct answer rather than a missing feature.

This kind has **no ending concept** — nothing upstream resembles `story-graph`'s `Ending`
type — so unlike that kind's `{ endingId: string | null }`, terminal identity here is
`resolution` plus which goals landed on which side. `resolution` carries three non-null
values, not two: `week_limit_reached` is a genuine third terminal path this kind already
names as a reason code (§10), distinct from tripping a failure condition. `goalsFailed`
exists because `goalFailurePrecedence` (upstream §12.3) can default a game to `goals_met`
*while* other goals failed — without it, that playthrough and a clean sweep would produce
identical outcomes. `failureId` is deliberately absent: unlike `world-graph`, whose failure
conditions are independent of its objectives, this kind's failures hang off goals, so the
failing goal is already in `goalsFailed` — naming *which one* ended the game when several
fail in the same week would expose iteration order, not a fact about the game.

`outcome()` does not compute any of this itself — it cannot. `Kind.outcome(state: KState)`
(04 §3) receives no campaign, so `ScenarioDefinition.weekLimit` (§7.8) is not reachable from
here. §2's `SimulationKindState.resolution: SimulationResolution | null` carries the already-
decided fact instead, exactly as `12-world-graph-kind.md` §8's `WorldGraphKindState
.resolution` does for the same structural reason. `outcome()` reads it back; it never
reconstructs a possibly different winner from `goals`/`world` state after the fact.

Published ids only — never money, needs, or week counts, all of which a balance pass changes
legitimately and none of which a regression oracle should treat as a defect (07 §3.4).

**`week_limit_reached`'s precedence against `goals_met`/`failed` is settled: goals and
failure always win.** Upstream never resolves this — §12.2's `END_WEEK_SYSTEM_ORDER` runs
`goals` before `failure` and names no week-limit check at all, and §12.3's
`goalFailurePrecedence` resolves only the goals-vs-failure tie, leaving the third axis
genuinely open in the source this section ports from. This contract settles it rather than
carrying the gap into an implementation that would have had to guess: the `week_limit` system
(§3) runs after `goals` and `failure` have applied `goalFailurePrecedence` between themselves,
and writes `state.resolution` only when it is still `null`. A week that simultaneously
exhausts `weekLimit` and lands every goal reports `goals_met`, not `week_limit_reached` — the
same reasoning §3 already gives for defaulting `goalFailurePrecedence` to `"goals_win"`: the
alternative reports the worst available ending for a player who did everything asked of them,
over a race against a clock they had no way to see the edge of. The same holds against
`failed`: a week that both fails a goal and exhausts the limit reports `failed`, the more
specific fact. `week_limit_reached` is therefore never a tie-break result — it is what a week
reports only when neither `goals` nor `failure` had anything to say, i.e. play simply ran out
of scenario before it resolved either way.

---

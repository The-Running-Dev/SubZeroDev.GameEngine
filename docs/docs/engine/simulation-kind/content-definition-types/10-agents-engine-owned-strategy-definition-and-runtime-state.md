---
title: '7.10 Agents — Engine-Owned Strategy, Definition, and Runtime State'
sidebar_label: '7.10 Agents — Engine-Owned Strategy, Definition, and Runtime State'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.10 Agents — Engine-Owned Strategy, Definition, and Runtime State

**A third category, not the same pairing as §7.7.** `AgentStrategy.selectActions` is a
function — it cannot be represented in campaign JSON/YAML at all, so despite upstream listing
it alongside the other content-definition types (§14.9), it is not campaign data and was never
going to become some. It is **engine-owned code**, the same category `Kind` itself is
(`06-extensibility.md` §7, "Kinds Stay Engine-Owned"): a fixed, in-repository registry of named
behaviors (`"aggressive"`, `"cautious"`, …), keyed by `id`.

**How a campaign actually selects a strategy was a real, open gap — closed by §7.8's
`ScenarioDefinition.rivals: RivalConfig[]` (W101), the exact field this section already named
as the natural home.** `AgentState.strategyId` stays *runtime* state, built at `initialState`
from `RivalConfig.strategyId` — a campaign author still never writes it directly, but now has
a real field to declare it through. `initialState` builds one `AgentState` per `RivalConfig`,
in `rivals` array order (deterministic — this is content, read once, not an iteration this
kind's own sorted-iteration rule governs), failing campaign validation rather than construction
when `strategyId` names no registered `AgentStrategy` (`unknown_rival_strategy`, §14).

```typescript
/** Engine-owned, never campaign content — the rival-behavior analogue of `KindRegistry`. */
interface AgentStrategy {
  id: string;
  selectActions(view: PublicWorldState, agent: AgentState): GameAction[];  // §4.2
}

interface AgentState {
  id: string;
  strategyId: string;
  displayNameKey: LocKey;

  actor: ActorState;              // §6.2 — identical shape to the player
  goals: GoalState[];             // §2.4

  planningDepth: number;
  strategy: Record<string, unknown>;   // hidden — never projected

  rngSeq: number;                  // §8's own `{ kind: "agent" }` StreamId draw counter (W101)
}
```

`WorldState.agents: AgentState[]` (§2.2) forward-referenced this shape; it lands here, closing
the last forward reference `plans/36`'s "actor state comes over whole" finding (§6.2) named. The
rival runs `ActorState` unmodified — the same code path the player's own actions resolve
through — so `strategy`/`planningDepth` are the *only* fields this type adds beyond an ordinary
actor, and both are hidden from every projection. `AgentStrategy.selectActions`'s own
`PublicWorldState` parameter is a projection type (§9, once fully specified) — an agent decides
from the same visible information a client would see, never from the hidden state a
`DerivedValueResolver` (§6.1) or a resolver itself can read.

**Rival resolution runs inside `end_week`, after the player's own plan resolves, in
`WorldState.agents` order.** For each `AgentState`, `selectActions(publicView, agent)` draws —
if it draws at all — from `deriveStream({ kind: "agent", agentId: agent.id, seq: agent.rngSeq })`
(§8), incrementing `rngSeq` once per draw; the resulting `GameAction[]` resolves through the
same `ResolverTable` (§5.1) the player's plan already used, actor-addressed by `agent.id`
rather than `"player"`. This is what makes W101.5 true structurally — a rival is not a second
code path that happens to produce similar results, it is the *same* `apply`/`calculate`
functions given a different `actorId` — and what makes W101.6 true: a rival's stream key names
only its own `agentId`, so nothing about registry construction order or another agent's action
count can perturb it. `WorldState.agents` order is itself the campaign's own `rivals` array
order (above), fixed at `initialState` and never re-sorted at runtime, so "in agent order" is
as reproducible as the campaign content is.

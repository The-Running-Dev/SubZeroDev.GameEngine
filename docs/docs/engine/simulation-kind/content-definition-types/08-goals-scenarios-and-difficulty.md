---
title: '7.8 Goals, Scenarios, and Difficulty'
sidebar_label: '7.8 Goals, Scenarios, and Difficulty'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.8 Goals, Scenarios, and Difficulty

```typescript
interface GoalDefinition {
  id: string;
  labelKey: LocKey;
  descriptionKey: LocKey;
  category: string;

  conditions: Condition;              // §8
  requiredDurationWeeks?: number;
  failureConditions?: Condition;      // §8

  rewards?: Reward[];                 // §7.1
}

interface ScenarioDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  startingBackgroundIds: string[];    // §7.9
  startingCashCents: Cents;
  startingHousingId: string;          // §7.4
  startingLocationId: string;         // §7.9
  startingInventory: Array<{ definitionId: string; quantity: number }>;

  goalIds: string[];
  weekLimit?: number;
  mode: GameMode;

  goalFailurePrecedence: GoalFailurePrecedence;   // default "goals_win"

  rivals?: readonly RivalConfig[];    // §7.10 (W101). Absent or empty = today's behaviour.
}

type GameMode = "classic" | "open_life" | "challenge";
type GoalFailurePrecedence = "goals_win" | "failure_wins";

/** §7.10's own open gap, closed: the natural home it named, "decided against a concrete
 *  need" (W101). One entry per rival this scenario starts with. */
interface RivalConfig {
  agentId: string;               // AgentState.id (§7.10) — must be unique within this scenario
  strategyId: string;             // AgentStrategy.id (§7.10) — Tier 1: unknown_rival_strategy
  displayNameKey: LocKey;

  startingBackgroundId: string;   // §7.9 — same BackgroundDefinition mechanism the player uses
  initialConditions?: Modifier[]; // §7.1 — applied once, at initialState, on top of the background
}

interface DifficultyDefinition {
  id: string;
  labelKey: LocKey;

  economyModifiers: Modifier[];        // §7.1
  needDriftModifiers: Modifier[];      // §7.1
  checkDifficultyOffset: number;

  rivalInformationAccess: "standard" | "enhanced";
  rivalStartingAdvantages: Modifier[];  // §7.1
}
```

`GoalFailurePrecedence` and its default are already load-bearing in §12 (Terminal Identity),
which now also states `week_limit_reached`'s precedence against the two — restating the type
here does not repeat that reasoning; §12 carries it. Every rival advantage is declared on
`DifficultyDefinition` and nowhere else, which is what makes an "any advantage must be explicit"
audit possible at all: a rival that is simply better at something the definition doesn't name
would be undetectable drift, the same class of risk §6.2 raised for actor-state parity.

**`RivalConfig` and `DifficultyDefinition.rivalStartingAdvantages` are two different axes, not
a duplication.** `rivalStartingAdvantages` is difficulty-wide — every rival in a scenario
played at that difficulty gets the same bonus, the mechanism an "any advantage must be
explicit" audit already covers. `RivalConfig.initialConditions` is per-rival and
scenario-authored — "this particular rival starts with a head start," the same relationship
`ScenarioDefinition.startingCashCents` has to the player. A rival's actual starting `ActorState`
is its `startingBackgroundId`'s `BackgroundDefinition` (§7.9), with `initialConditions` applied
on top the same way any other `Modifier[]` applies, then `rivalStartingAdvantages` on top of
that — difficulty is the outermost layer because it is the one axis a player, not a campaign
author, chooses.

**Zero rivals is the only value every 0.10 scenario has**, so `rivals` absent or `[]` must
build `WorldState.agents: []` exactly as `initialState` already does today (W101.4) — this
field adds a new source `initialState` reads, not a new default it can silently change.

---
title: '8. Status, Win, Loss, and Terminal Identity'
sidebar_label: '8. Status, Win, Loss, and Terminal Identity'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 8. Status, Win, Loss, and Terminal Identity

The draft's `"active" | "completed" | "failed" | "abandoned"` conflicts with the envelope's
`GameStatus = "active" | "ended" | "abandoned"` (04 §2). `completed` and `failed` do not
exist at the envelope level, and should not: **the core has no concept of winning.**

Both map to `ended`. The win/loss distinction is **terminal identity**, which is what
`Kind.outcome` is for ([`07-replay.md`](../07-replay.md) §3.3):

```typescript
interface WorldGraphOutcome extends KindOutcome {
  readonly resolution: "objectives_met" | "failed" | null;   // null while active
  readonly objectivesMet: readonly string[];                 // published objective ids
  readonly failureId: string | null;                         // published failure-condition id
}

outcome(state: WorldGraphKindState): WorldGraphOutcome {
  const terminal = state.resolution;
  return {
    terminal: terminal !== null,
    terminalId: terminal?.resolution ?? null,
    resolution: terminal?.resolution ?? null,
    objectivesMet: terminal?.objectiveIds ?? [],
    failureId: terminal?.failureId ?? null,
  };
}
```

**This is the one kind whose outcome type states the `extends` relationship in the tree**, for
the same reason it is the one kind whose outcome type has a name at all: `WorldGraphOutcome` is
exported from the package root, so the base it satisfies has to be visible on the declaration
rather than inferred from a literal. The other two kinds satisfy `KindOutcome`
([`04-core.md`](../04-core.md) §3.2) structurally, through the return type of `outcome` itself.

**`terminalId` is the `resolution` token, not `failureId`.** `failureId` is present only on the
losing branch, so using it would leave a won game with a null terminal id and make `terminal`
and `terminalId` disagree on exactly the games a host most wants to index. `resolution` is total
across both branches, which is what the floor requires.

**This kind implements no `terminalCount`,** for the reason
[`10-simulation-kind.md`](../10-simulation-kind.md) §12 gives for itself: the two resolution tokens
are fixed here rather than declared by a scenario, so counting them measures the contract and
not the content. A world-graph campaign therefore carries no `progress` object
([`04-core.md`](../04-core.md) §7.3).

`WorldGraphOutcome` is named here because it is **exported from the package root**, so the
name is public whether or not anything imports it yet — nothing does today. `story-graph`
and `simulation` state their outcome shapes inline and export no equivalent, which is why
this is the one kind whose outcome type needs a declaration rather than a literal. If this
one is ever un-exported, it goes back to a literal too.

**A win requires at least one objective and every one must be `"met"`.** A triggered
`FailureProgress` produces `"failed"` and its published id; a scenario that declares no
objectives has nothing to win. Vacuous truth is the wrong reading—it would end a sandbox
before the player saw one tick—so §15 warns instead. System 18 applies the scenario's
`resolutionPrecedence` when success and failure become true together and stores one
`WorldResolution`. `outcome()` reads that immutable fact; it never reconstructs a possibly
different winner from progress arrays after the fact.

Published ids only. **Cash, guest counts, satisfaction and the tick it ended on are
deliberately excluded** — every one changes legitimately under a balance pass, and a
regression oracle that treated a balance change as a defect would be abandoned within a
month (07 §3.4).

---

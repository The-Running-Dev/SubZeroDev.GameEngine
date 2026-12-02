---
title: '15. How the Story-Graph Kind Plugs In'
sidebar_label: '15. How the Story-Graph Kind Plugs In'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 15. How the Story-Graph Kind Plugs In

Concrete mapping — and the reconciliation this document forces on
[`03-story-graph-kind.md`](../03-story-graph-kind.md).

| Core concept | Story-graph realization |
|---|---|
| `GameState.kindState` | `StoryGraphKindState` — current node, variables, turn, visit counts, unlocked achievements, ending id |
| `Kind.advance(actionId)` | `submitChoice → settle` (03 §8.2); `actionId` is the choice id |
| `AvailableAction` | a node choice, gated by `showWhen` / `requirements` (03 §4) |
| `SceneBody` | the node's `textKey`, interpolated (03 §3.1) |
| `Kind.project` | `StoryGraphView` (03 §9) — turn, visible stats, unlocked achievements, ending; hides non-visible variables and visit counts. Scene text and choices are the generic `Scene`, not repeated here |
| `Kind.validateCampaign` | 03 §11 |
| `Kind.validateState` | 03 §8.1 — every field typed, `currentNodeId` an existing node, every declared variable present with its type |
| `Kind.outcome` | 03 §8.5 — `terminalId` is the `endingId`; `terminal` is "settled onto an `EndingNode`" (§3.2) |
| `Kind.terminalCount` | 03 §8.5 — distinct `endingId`s across the campaign's `EndingNode`s; the denominator in `CampaignProgress` (§7.3) |
| `RngHandle.weightedPick` | random-transition node resolution (03 §3) |
| `Kind.composeContent` | 03 §1.1 — prefixed module content, a synthesized entry and exits, appended attachment choices. The only kind that implements it |

> **Reconciliation (done in 03).** Writing this seam exposed that `03`'s state
> duplicated envelope-owned fields — `version`, `campaignId`, `campaignVersion`, `seed`,
> `status`, and the choice log. Those belong to the `GameState` envelope (§2),
> not the kind. `03` §8.1 now defines `StoryGraphKindState` as the kind-specific subset
> only:
>
> ```typescript
> interface StoryGraphKindState {
>   currentNodeId: string;
>   variables: Record<string, VarValue>;
>   turn: number;                        // kind-maintained (settle advances it)
>   visitedCounts: Record<string, number>;
>   unlockedAchievements: string[];
>   endingId?: string;
> }
> ```
>
> The choice log becomes the envelope's generic `actionLog`; `turn` stays on the kind
> because a "turn" is kind-specific (a node transition here, a week in the simulation
> kind).

---

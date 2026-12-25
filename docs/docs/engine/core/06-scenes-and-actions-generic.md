---
title: '6. Scenes and Actions (Generic)'
sidebar_label: '6. Scenes and Actions (Generic)'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 6. Scenes and Actions (Generic)

The unified surface every client renders. A kind projects its current situation into
this shape; a story graph and a simulation both produce a `Scene`.

```typescript
interface Scene {
  gameId: string;
  status: GameStatus;
  body: SceneBody;               // kind-rendered
  actions: AvailableAction[];
  view: PlayerView;              // the projection (§9), bundled for convenience
}

interface SceneBody {
  textKey: LocKey;
  text: string;                  // rendered, with visible-state params substituted
  bindings?: Record<string, string>;  // the values substituted, keyed by the template's own
                                 // placeholder names (scope removed), stringified as interpolated;
                                 // absent when nothing was substituted. Story-graph and simulation
}

interface AvailableAction {
  id: string;                    // the actionId to submit
  labelKey: LocKey;
  available: boolean;            // requirements met
  reasonKey?: LocKey;            // present iff not available — Transparent Consequences
}

type ActionParams = Readonly<Record<string, string | number | boolean>>;
```

**`AvailableAction` describes a *verb*, not its parameter space.** A kind uses it to expose
a gated choice list — one entry per thing the player may currently do, `available` and
`reasonKey` saying whether and why not. That is *a* pattern a kind may use, not the default
with exceptions: it is the right shape exactly when the set of distinct submissions is small
enough to enumerate, and the wrong one as soon as an action carries parameters, because
enumerating a verb × its parameter domain is combinatorial.

How each of the three kinds actually lands, since the spread is the point:

- **`story-graph`** uses it as a gated choice list — an `AvailableAction` *is* a node choice,
  `available`/`reasonKey` come straight from its requirement gate (03 §4), and it declares no
  params at all. This is the pattern at its cleanest, and it is why the type looks the way it
  does.
- **`simulation`** returns its four verbs (`plan.add`/`plan.remove`/`plan.clear`, `end_week`)
  and pushes the whole parameter domain — which `ActionType`s are offerable, and the plan
  itself, so a client can compute a valid `plan.remove` index — into `SimulationView.plan`
  (10 §9).
- **`world-graph`** does the same for spatial verbs, and is the kind that forced the rule to
  be stated: the build catalogue, staff roster and price bands are projection (12 §7, §10),
  because `build` × every definition × every cell × four rotations is not a list.

The invariant across all three is only this: whatever a client can submit, it can *discover*
— from `availableActions`, from the projection, or from both. `AvailableAction` is one of
the two places that discovery may live, not the place it must.

---

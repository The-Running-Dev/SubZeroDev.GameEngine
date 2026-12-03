---
title: '8. Randomness'
sidebar_label: '8. Randomness'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 8. Randomness

Fully specified and built. The core owns the seeded PCG32 generator
(`src/engine/src/core/determinism/pcg32.ts`, verified bit-identical
to reference vectors) and hands each resolution a **scoped handle** derived from
`(seed, streamId)` via `deriveStream`.

**Randomness is derived, never carried.** `deriveStream(seed, streamId)` is a pure
function: the same pair always yields the same generator, and different `streamId`s are
independent. So a resolution takes a fresh handle, draws from it, and drops it — there
is no generator state to thread through the envelope (§2), and replay needs only
`{ seed, actionLog }`.

```typescript
type StreamId =
  | { kind: "action"; seq: number }
  | { kind: "system"; system: string; seq: number }
  | { kind: "agent"; agentId: string; seq: number }
  | { kind: "tick"; tick: number; system: string };

interface RngHandle {
  nextInt(minInclusive: number, maxInclusive: number): number;
  nextPercent(): number;
  pick<T>(items: readonly T[]): T;
  weightedPick<T>(items: readonly { item: T; weight: number }[]): T;
}
```

`RngHandle` exposes no `toState()`: nothing reads it back. (`Pcg32.toState` remains on
the primitive, for tests and for reference-vector verification.)

**Stream-id encoding is part of the contract.** `deriveStream` hashes a *string*, so the
`StreamId` → string mapping is normative — change it and every seeded outcome changes.
It is exactly:

```text
{ kind:"action", seq }             → `action:${seq}`
{ kind:"system", system, seq }     → `system:${system}:${seq}`
{ kind:"agent",  agentId, seq }    → `agent:${agentId}:${seq}`
{ kind:"tick",   tick, system }    → `tick:${tick}:${system}`
```

Substreams (games/04-engine-specification.md §3.2) mean adding a draw in one place never renumbers another, and
a rival kind's draws never perturb the player's. The MVP uses the `action` stream for
play plus **two** `system` streams, and S184 adds a third; the machinery for more is already
there.

| Stream | Derived for | Why it is its own stream |
|---|---|---|
| `action:${seq}` | `submitAction` (§4) | The play spine — one stream per resolution |
| `system:start:0` | `createGame`'s initial `settle` (§4) | A start-of-game draw must not collide with the first action's, which shares `seq: 0` |
| `system:result:${seq}` | `reportResult` (§4, S184) | A host's result occupies a log position as an action does, but its draws must not be the ones a player action at that position would have rolled — a result arriving instead of a choice would otherwise replay the choice's dice |
| `system:view:${seq}` | the read-only calls — `scene`, `availableActions`, `view` (§6, §9) | A kind that ever drew randomness while *rendering* would otherwise share a stream with the next `submitAction` at the same `seq`, and rendering twice would then change the game |

> **The `view` stream is normative even though nothing draws on it today.** No shipped kind
> takes a random draw during projection, and none should — projection is a narrowing of
> state, not a resolution. But `KindContext` is one type and a read path must supply an `rng`
> handle from somewhere; supplying the action stream's would let an accidental draw during
> rendering silently perturb the next action, which is exactly the class of bug substreams
> exist to make impossible. Giving reads their own stream costs one `StreamId` encoding and
> removes the failure mode by construction. The consequence is that the encoding above is as
> normative as the other two: changing it changes nothing observable today, and would change
> every seeded outcome the day a kind does draw while rendering.

> **What goes in `agent.seq` is normative, and it is not the action seq.** It is the
> *agent's own* draw counter, stored on that agent in `kindState` and incremented per draw.
> Keying it to the action would make an agent's randomness depend on how many actions
> preceded it, which is precisely what a per-agent stream exists to avoid.

> **The `tick` variant is for world-level draws in a kind whose turn advances simulated
> time** — guest spawning, incident rolls, weather. Keying them by `tick` rather than by
> `seq` is what makes a batch of ticks produce the same result as the same ticks taken
> singly; `12-world-graph-kind.md` §5 states the property and why it is
> load-bearing. `system` here names the drawing system, not a `StreamId` variant, so two
> systems drawing on the same tick stay independent.

> **`weightedPick` constrains content.** The built implementation requires every weight
> to be a **positive integer** and throws otherwise. That makes it a load-time content
> rule, not a runtime surprise — Tier 1 validation enforces it (03 §11).

---

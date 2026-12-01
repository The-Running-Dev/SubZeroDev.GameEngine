---
title: '9. Projection'
sidebar_label: '9. Projection'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 9. Projection

Clients receive a **projection**, never raw state (architecture §7). The core runs
the mechanism; the kind supplies the narrowing.

```typescript
type ProjectionAudience = "player" | "ai";

interface PlayerView {
  gameId: string;
  status: GameStatus;
  kindView: unknown;             // kind-narrowed — e.g. StoryGraphView (03 §9)
}

// Engine.view(state, audience):
//   kind = kinds[state.kindId]
//   return { gameId, status, kindView: kind.project(state.kindState, audience, ctx) }
```

The core guarantees the envelope's own hidden fields (`seed`, `actionLog`,
`kindState` raw) never reach a client except through `kind.project`, which is
responsible for excluding the kind's hidden state (03 §9 lists the story-graph
exclusions). The `ai` audience is the rival/AI view; widening it is a difficulty
setting, declared and visible (games/04-engine-specification.md §6.1) — never granted by accident.

> **Why `ai` and not `agent`.** "Agent" was doing two incompatible jobs across these
> specs: an *AI player* here, and a *simulated entity* in `StreamId`
> (`{ kind: "agent"; agentId }`, §8) and throughout
> [`12-world-graph-kind.md`](../12-world-graph-kind.md), where guests and staff are agents. A
> spatial kind full of autonomous entities made the collision unavoidable, so the audience
> took the new name and `agent` now means exactly one thing: an entity the simulation
> owns. Renamed before any code existed, which is the only cheap time to do it.

### 9.1 The Copy Boundary — the Kernel Owns It

`project` may return values that alias `kindState`, and every shipped kind does. The core
neutralizes that at the boundary rather than asking each kind to avoid it: **every core surface
that carries a `kind.project` result to a caller returns a structural clone of it.** The rule is
the kernel's, applied in one place, and a kind neither implements nor can defeat it.

Two surfaces carry a projection, and the rule binds both:

- `Engine.view(state, audience)`.
- `Scene.view` (§6), built by `Engine.scene(state)`. §6 declares that field to *be* the §9
  projection, so this is the same obligation rather than a parallel one.

Both are declared in `src/engine/src/core/kernel/engine.ts`.

What a caller may rely on: mutating anything reachable from a returned view — nested records and
arrays, to any depth — leaves `GameState`, every later `view()` or `scene()`, `serialize()`
output, and the action log unchanged. What a caller may **not** rely on is object identity. Two
projections of one state are equal and are never the same object, so a client must not use a view
as a cache key or compare views by reference.

**Immutable primitives are not copied, and need not be.** Strings, numbers, booleans, `null` and
`undefined` are values; a copy of one is indistinguishable from it. The rule governs reachable
containers only. `readonly` in a view type is a compile-time annotation this rule does not depend
on and is not enforced by: `WorldGraphView` marks its arrays `readonly` and `StoryGraphView` does
not, and both are equally protected, because neither annotation is what protects them.

**The one obligation this places on a kind:** a `project` result must be plain, structurally
cloneable data — no functions, no class instance whose prototype the view depends on, nothing
that cannot survive the boundary. A kind that returns such a value fails at its first `view()`
rather than silently handing out a live reference, which is the failure mode worth having.

`Engine.availableActions` is outside this rule and needs nothing from it: `AvailableAction` (§6)
is a flat record of primitives and carries no projection.

> **Why the kernel and not the kind.** A kind is the wrong owner for an invariant no kind can be
> checked against. All three alias state while projecting today, and each is locally reasonable —
> a projection legitimately reuses the value it is narrowing. Placing the rule on kinds turns it
> into an instruction every future kind must re-obey with nothing to catch a lapse, and this
> repository has already recorded that exact shape failing twice (`90-decisions.md` — the
> *emitted → registered* gap, and the end-of-week stub register: "a rule with no gate, checked
> only when someone compares the two sets by hand"). At the kernel it holds by construction, for
> kinds that do not exist yet.
>
> The cost is one copy per read, and it is affordable precisely because a projection is narrow by
> construction — this section and each kind's own projection section exist to keep it so.

---

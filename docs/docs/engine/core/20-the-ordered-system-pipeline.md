---
title: '20. The Ordered System Pipeline'
sidebar_label: '20. The Ordered System Pipeline'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 20. The Ordered System Pipeline

Two kinds resolve a turn by running an ordered list of systems: `simulation`'s end-of-week pass
([`10-simulation-kind.md`](../10-simulation-kind.md) §3) and `world-graph`'s tick
([`12-world-graph-kind.md`](../12-world-graph-kind.md) §4.1). **Those orders are normative and are
owned there, not here.** This section owns only the *substrate* they run on: what applying an
ordered list means, and what doing so must never do.

The substrate is engine-internal. It is exported from neither the package root nor `/authoring`,
and no host supplies, replaces, wraps, or observes one — a pipeline sits inside the determinism
boundary, which by [`06-extensibility.md`](../06-extensibility.md) §2 is the same line as the trust
boundary.

**It is a fold over an explicit list, and nothing more.**

- **Order is the caller's, verbatim.** The substrate applies entries in exactly the order given.
  It never sorts, filters, deduplicates, reorders, or skips, and it holds no registry of systems
  and no opinion about which belong. A caller that supplies a list is the sole authority on its
  contents — which is what lets the two normative orders stay owned by their kinds while the
  mechanism is shared.
- **Every entry runs, every time.** There is no short-circuit and no early exit. A terminal or
  failed result is a value carried in the frame, never a control-flow signal; §4.1's rule that "a
  terminal result does not interrupt the tick" is a *consequence* of this, not an exception to
  it. Where a turn stops early it stops in the caller's own loop around the substrate, never
  inside it.
- **Each entry is a total function from frame to frame,** and the substrate threads each returned
  frame to the next entry. No entry observes a frame from anything but its immediate predecessor,
  and the substrate never inspects, merges, or reconstructs one. The frame type belongs to the
  caller; the substrate is generic over it and reads no field of it.
- **The substrate emits nothing.** It holds no `Emitter`, draws no randomness, and reads no
  clock. Every event a turn produces is emitted by a system — and per-system trace events are no
  exception. Where a kind wants one, the entry's own `run` closes over the system and the
  emission together, at the point the list is built. `simulation` does this for
  `kind.simulation.system.ran`, which its §11 keeps because a stream naming each system in order
  localizes an ordering regression to the phase that moved; `world-graph` declares no such event
  and wraps nothing. Both are the same substrate, with no flag distinguishing them.
- **It never catches.** A system that throws propagates to the caller, with no partial commit and
  no substitute frame. A throw is an engine defect rather than a game outcome — both existing
  pipelines already rely on this, in `world-graph`'s per-entry `processingTick` guard and its
  finalize-once assertion, and in the dangling-id lookups both kinds share — and catching one
  would convert a wrong state into a state that still serializes. No reason code covers it, and
  introducing one would be the mistake.

> **Why the substrate is emission-free rather than emitting per system.** The two callers
> disagree today, and both are right: `simulation`'s runner emits one trace event per system,
> `world-graph`'s loop emits none and lets each system speak for itself. A substrate that always
> emitted would add twenty events to every world-graph tick; one that never emitted would delete
> the `system.ran` stream its §11 relies on. Moving the emission into the list entry settles it
> without a flag — the substrate stays a pure fold, each kind's event stream stays byte-identical
> to what it produces now, and *which events a turn emits* remains a question about systems
> rather than about the machinery that runs them.

The substrate is declared in `src/engine/src/core/pipeline/systems.ts`: `SystemEntry<Frame>`, an
`id` the substrate never reads plus a frame-to-frame `run`, and `runSystems`, the fold itself.

**What this section does not settle.** Whether a given kind's systems are *shaped* to run on this
substrate is that kind's own internal matter, constrained by the rules above and by nothing else
here. Both shipped tick-driven kinds now are, by different routes. `world-graph` already had the
shape — one `(frame) => frame` type and a declared id list — and keeps its per-entry
`processingTick` guard by wrapping the list handed to it, since the substrate may read no field of
the frame. `simulation` had none of it — fifteen bespoke signatures, no frame type, and a
`missedCents` handoff from `housing` into `finance_reconcile` — and gained an `EndOfWeekFrame` that
carries that handoff explicitly, with each entry pre-wrapped to emit its own
`kind.simulation.system.ran`. Both reshapes were constrained to leave resolution behaviour,
ordering, and the event stream unchanged, which `src/engine/src/campaigns/pipeline-equivalence.test.ts`
holds against the committed replay corpus.

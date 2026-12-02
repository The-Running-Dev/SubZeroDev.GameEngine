---
title: '5. Batch Invariance — and the Two Seam Changes It Forced'
sidebar_label: '5. Batch Invariance — and the Two Seam Changes It Forced'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 5. Batch Invariance — and the Two Seam Changes It Forced

> **Batch invariance.** For any `a, b ≥ 0`, starting from identical kind state, campaign,
> and seed, `advance_ticks (a + b)` and `advance_ticks a` followed by `advance_ticks b`
> finish with deeply equal canonical `WorldGraphKindState`.

This is a kind-state property, not byte identity: the envelope action logs legitimately
differ. It is also stronger than `Outcome` equality—two worlds can share terminal ids while
cash, queues, paths, counters, or cleanup differ. W46 therefore compares the complete
canonical kind state after removing only the envelope action log; the replay oracle's
`Outcome` comparison remains an additional cross-version assertion.

Four rules make the property hold:

1. A batch is only the loop in §4.1; no system observes its requested length.
2. Cleanup occurs in `tick-finalize`, never after the outer loop.
3. This kind draws nothing from `ctx.rng` and never references `ctx.seq`.
4. World draws use `ctx.derive({ kind: "tick", tick: processingTick, system })`; agent
   draws use `ctx.derive({ kind: "agent", agentId, seq: drawCount })` and increment the
   stored counter immediately.

The last two rely on the already-built seam changes: `KindContext.derive` (04 §3.1) and
`StreamId`'s `tick` variant (04 §8). `derive` closes over the seed and persists nothing, so
`{ seed, actionLog }` remains the complete replay input.

Events are compared separately. Tick/entity events are identical across partitions;
`batch.started` and `batch.ended` legitimately differ because they diagnose API calls.
`StateChange[]` may also be partitioned differently because each call returns its own batch
audit. Neither difference may reach final kind state.

---

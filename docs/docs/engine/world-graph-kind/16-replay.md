---
title: '16. Replay'
sidebar_label: '16. Replay'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 16. Replay

A `ReplayFixture` (07 §2) records `submissions` including every `advance_ticks` with its
`ticks` parameter, so replay reproduces the exact batching and is exact.

Batch invariance (§5) is the **stronger** property, and it is what makes captured sessions
portable: a fixture recorded from a client running at 4× compares equal to the same play at
1× by deep canonical kind-state equality. `Outcome` equality is asserted as well, but cannot
substitute for the state comparison because it intentionally omits balance-sensitive facts.

---

---
title: '17. Content Adoption'
sidebar_label: '17. Content Adoption'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 17. Content Adoption

**`adoptContent` (04 §3) rewrites what the state copied from content.** *Designed, not built.*
The per-field rules are [`16-content-epochs.md`](../16-content-epochs.md) §5.8 and §5.9, and they
are normative. In signature terms the kind returns `{ adopt: true, state }` or
`{ adopt: false, reason: "content_incompatible" }`, and may rely on `kindState` having been
through the target campaign's `migrateState`. It must:

- return a state `validateState` accepts whose every content id `to` defines;
- take `to`'s value for a copy equal to `from`'s, keep one that differs, and clamp a kept
  value only to a bound `to` declares;
- leave money held or owed, history, counters and progress unchanged;
- refuse where a held id is undefined in `to`, a queued action names a dropped offer or
  removed choice, or `to`'s week limit is at or before the current week;
- be a pure function of `(state, from, to)`: the same three give the same answer, and
  adopting from a campaign to itself returns an equal state.

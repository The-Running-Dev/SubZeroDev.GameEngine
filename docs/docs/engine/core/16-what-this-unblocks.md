---
title: '16. What This Unblocks'
sidebar_label: '16. What This Unblocks'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 16. What This Unblocks

With the seam typed and every MVP-blocking gap decided
([`OPEN-QUESTIONS.md`](../OPEN-QUESTIONS.md) §1), the build runs against real contracts:

1. The pure `Engine` (§4) — `createGame`, `submitAction`, `scene`, `view`, serialize.
2. The `SessionStore` (§7) and the `ProfileStore` beside it (§7.1).
3. The registry and its authoring builder (§10.1).
4. The story-graph `Kind` implementation (§3, §15) against
   [`03-story-graph-kind.md`](../03-story-graph-kind.md).
5. The determinism harness (§14) — now that fixtures have a type.
6. The MCP server (§13) and text client — thin adapters over `SessionStore`.

Nothing above is speculative: every type here is exercised by the MVP
([`MVP.md`](../MVP.md)). [`TODO.md`](../TODO.md) sequences it as units of work W0–W19.

---

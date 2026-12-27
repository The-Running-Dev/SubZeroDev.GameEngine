---
title: '18. Content Adoption'
sidebar_label: '18. Content Adoption'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 18. Content Adoption

**`adoptContent` (04 §3) rewrites what the state copied from content.** *Designed, not built.*
The per-field rules are [`16-content-epochs.md`](../16-content-epochs.md) §5.8 and §5.10, and they
are normative. The kind returns `{ adopt: true, state }` or
`{ adopt: false, reason: "content_incompatible" }`. It must:

- return a state `validateState` accepts whose every content id `to` defines;
- rebuild the map and scenery from `to`, keeping the id of any scenery placement that matches;
- keep every building and construction site where it stands, and refuse unless each passes the
  placement check on the new map in entity-id order;
- leave no guest or staff member on an unwalkable cell or inside a footprint, and no cached
  path;
- draw no randomness, and leave `finances`, `counters`, `tick` and `nextEntityOrdinal`
  unchanged, except that the ordinal advances past each newly placed scenery id;
- refuse a changed `startScenarioId` or `mapId`, a changed operation kind, and a `to` time
  limit at or before the current tick;
- be a pure function of `(state, from, to)`, returning an equal state from a campaign to itself
  apart from `map.revision` and cleared paths and tasks.

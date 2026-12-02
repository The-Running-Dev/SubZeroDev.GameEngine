---
title: '14. Determinism Harness'
sidebar_label: '14. Determinism Harness'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 14. Determinism Harness

The acceptance test with teeth (MVP §5, games/04-engine-specification.md §18.4): a `{ config, actionLog }`
fixture replays to a **byte-identical** `serialize()`.

```typescript
interface PlaythroughFixture {
  name: string;
  config: NewGameConfig;         // includes a fixed seed
  actionLog: LoggedEntry[];      // §2 — content entries replay too (C21)
}

// runner: createGame(config, starting version) → for each entry: an action → submitAction,
//         a content entry → adoptContent(state, entry.to), which must adopt → serialize
```

The starting version is derived from the log exactly as §2 states, and a fixture whose log
crosses an epoch needs an engine whose archive resolves every epoch it names. A content entry
that refuses on replay fails the fixture, the same as an action that rejects, and so does a
content entry whose `from` is not the replay's current `campaignVersion`, checked before
adopting (`90-decisions.md`, 2026-10-09, S130). A migration entry
fails it outright: it is not a step replay can perform (§10.2).

- **Golden files** — committed fixtures with expected `serialize()` output; a one-byte
  diff catches an unintended behaviour change across the whole engine.
- **Property tests** — N random seeds, each run twice, outputs compared; catches
  non-determinism on paths no fixture touches.
- **Sink independence** — every fixture replays twice, once with `nullEmitter` and once
  with `createRecordingEmitter()`, and both `serialize()` outputs must be byte-identical. This is
  what makes observability ([`05-observability.md`](../05-observability.md) §2) safe to have
  inside a deterministic core: it catches a kind that branches on emission, which no
  state-only golden file would notice.
- **Stream reproducibility** — the same fixture under `createRecordingEmitter()` twice yields the
  identical event sequence, so the event stream is itself a golden-fileable artifact
  (05 §5).

Canonical serialization (§10, built) and seeded RNG (§8, built and reference-verified)
are the two properties that make byte-identical achievable at all.

> **This harness compares a build against itself.** It cannot answer *did this change alter
> a game that already exists* — a change that alters every game identically is perfectly
> deterministic and runs green here. That question needs a different comparison, against a
> *previous* build, and a projection that survives an intended serialization change.
> [`07-replay.md`](../07-replay.md) specifies it.

---

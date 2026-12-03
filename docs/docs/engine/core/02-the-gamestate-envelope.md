---
title: '2. The GameState Envelope'
sidebar_label: '2. The GameState Envelope'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 2. The `GameState` Envelope

The core owns a **kind-agnostic envelope** and treats each kind's own state as an
opaque payload inside it. This is the single most important type in the platform: it is
what `advance`, `serialize`, and the session store operate on.

```typescript
type KindId = "story-graph" | "simulation" | "world-graph";

interface GameState {
  formatVersion: number;         // the shape of THIS envelope — 1; 2 once the log carries an epoch entry (§10.2); 3 once it carries a result
  gameId: string;                // from the IdSource port (06 §5.1); opaque to the core

  kindId: KindId;
  campaignId: string;
  campaignVersion: string;       // the published version this game runs (§10)

  seed: string;                  // the only randomness state — streams derive from it (§8)

  status: GameStatus;            // active | ended | abandoned
  kindState: unknown;            // the kind's own state — opaque to the core

  actionLog: LoggedEntry[];      // ordered entries — the replay spine (§9)
}

type GameStatus = "active" | "ended" | "abandoned";

type LoggedEntry = LoggedAction | LoggedContent | LoggedMigration | LoggedResult;

interface LoggedAction {
  seq: number;                   // 0-based, monotonic across every entry type
  actionId: string;              // the action the player submitted
  params?: Readonly<Record<string, string | number | boolean>>;
}

interface LoggedContent {        // an adoption (16 §3.1)
  seq: number;                   // consumes a seq, exactly like an action
  system: "content";
  from: string;                  // the campaignVersion before adoption
  to: string;                    // the campaignVersion after — the last epoch entry's `to` IS campaignVersion
}

interface LoggedMigration {      // a migrated load that changed campaignVersion on a log already carrying an epoch entry (§10.2; 16 §3.5)
  seq: number;                   // consumes a seq, exactly like an action
  system: "migration";
  from: string;                  // the campaignVersion the save was made under
  to: string;                    // the campaignVersion the migration restamped
}

interface LoggedResult {         // a result the trusted host reported and the kind accepted (§4, S184)
  seq: number;                   // consumes a seq, exactly like an action
  system: "result";
  report: ResultReport;          // §4 — replayed through reportResult, exactly like an action
}
```

**The log records adoptions, and the starting epoch is derived from it.** A game that adopts new
content mid-play (§4, `adoptContent`; [`16-content-epochs.md`](../16-content-epochs.md)) appends a `LoggedContent` entry, so the replay input is
`{ seed, starting version, actionLog }`, where the starting version is the first epoch
entry's `from`, or `campaignVersion` when the log carries none. It is not stored: a
`startingCampaignVersion` field would duplicate what the log already says. **Once a log carries
an epoch entry, every change of `campaignVersion` is one** — an adoption a `LoggedContent`, a
migrated load a `LoggedMigration` (§10.2) — so the last epoch entry's `to` is always the current
version. A migrated log with no epoch entry stays without one; its record's
`replayCompatible: false` is what keeps it from being replayed. `formatVersion` is `2` exactly
on a state whose log carries an epoch entry, and `1` otherwise — a game that never adopts
serializes byte-identically to one written before content epochs existed, migrated or not (C26).

**A host's result is play, not an epoch move.** A `LoggedResult` is an accepted
`Engine.reportResult` (§4), replayed by calling it again, so `{ seed, starting version,
actionLog }` stays the whole replay input. It is never an epoch entry: it changes no
`campaignVersion`. `formatVersion` is `3` exactly on a state whose log carries a result,
whatever epoch entries it also carries, so an engine that predates results refuses such a state
as an unknown version rather than misreading its log. A log without one serializes
byte-identically to one written before S184.

**What lives here vs in `kindState`.** The envelope holds everything a game has
*regardless of kind*: identity, campaign reference, seed, status, and the action
log. A kind's own concepts — current node, variables, turn counter, week number,
needs — live in `kindState`, opaque to the core.

> **No persisted RNG state.** Randomness is *derived*, not carried: every stream is a
> pure function of `(seed, streamId)` (§8), so the envelope stores the seed and nothing
> else. A persisted generator state would be written every action and read by nothing —
> a serialized field free to drift from the derivable truth, taking byte-identical
> replay with it. `{ seed, actionLog }` is the complete replay input.

> **Why `kindState: unknown`.** The core must not depend on any kind. Typing the
> field as `unknown` (not a union of kind states) keeps the dependency arrow pointing
> the right way — kinds depend on the core, never the reverse. Each kind casts its
> own `kindState` internally, guarded by `kindId`. This is the platform equivalent of
> the simulation kind's "engine imports no client" rule (games/04-engine-specification.md §20.1).

> **Determinism note.** No wall-clock (`createdAt`/`updatedAt`) lives in `GameState` —
> that would make byte-identical replay impossible. Timestamps, if a host wants them,
> live in the session-store record (§7), outside the replayable state. The determinism
> guard in `src/engine/eslint.config.js` enforces no `Date.now`.

---

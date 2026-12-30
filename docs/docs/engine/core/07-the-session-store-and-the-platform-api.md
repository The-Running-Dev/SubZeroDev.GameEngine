---
title: '7. The Session Store and the Platform API'
sidebar_label: '7. The Session Store and the Platform API'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 7. The Session Store and the Platform API

The pure engine is stateless. The **session store** is the thin stateful layer clients
actually call. It maps the architecture's §10 API onto the pure engine, keyed by
`sessionId`.

The surface splits cleanly into **queries** (read-only, no persisted state change) and
**commands** (advance or persist). This is a documentation convention for clarity — not
CQRS the pattern: there is one state model, no separate read store, no event bus. Just a
useful line between "look" and "change."

```typescript
interface SessionStore {
  // ── Queries (read-only) ──────────────────────────────
  listCampaigns(profileId?: string): Promise<CampaignCatalog>;   // session-free — §7.3
  getScene(sessionId: string): Promise<Scene>;
  getView(sessionId: string): Promise<PlayerView>;
  getStrings(sessionId: string): Promise<StringTable>;   // resolve LocKeys — below
  listSaves(profileId: string): Promise<readonly SaveSummary[]>; // player-keyed, totally ordered — §7.4
  previewAction(sessionId: string, actionId: string, params?: ActionParams): Promise<SessionActionResult>; // resolves prospectively, then discards

  // ── Commands (advance or persist) ────────────────────
  createSession(config: CreateSessionConfig): Promise<SessionHandle>;   // profileId lives here
  resumeSession(sessionId: string): Promise<Scene>;
  submitAction(sessionId: string, actionId: string, params?: ActionParams): Promise<SessionActionResult>;
  saveGame(sessionId: string): Promise<SaveHandle>;                  // named/manual save
  loadGame(saveId: string): Promise<SessionHandle>;
  deleteSave(profileId: string, saveId: string, expectedSavedAt: string): Promise<void>;  // §7.4
  deleteSession(sessionId: string, profileId?: string): Promise<void>;                      // §7.4
  branchSession(sessionId: string, atActionCount: number): Promise<SessionHandle>;        // §7.4
}

interface SessionHandle { sessionId: string; scene: Scene; }
interface SaveHandle { saveId: string; savedAt: string; savedAtSeq: number; }

/** §7.4. Save-list metadata only — never a blob, never an envelope, never kind content. */
interface SaveSummary {
  saveId: string;
  campaignId: string;
  savedAt: string;               // Clock-stamped (06 §5.4); the primary sort key
  savedAtSeq: number;            // actions logged at the moment the save was taken
}
/** §7.3. `strings` resolves every `LocKey` the summaries carry, and nothing else. */
interface CampaignCatalog {
  readonly campaigns: readonly CampaignSummary[];
  readonly strings: StringTable;
}

interface CampaignSummary {
  campaignId: string;
  kindId: KindId;
  titleKey: LocKey;
  progress?: CampaignProgress;   // present iff `listCampaigns` was given a `profileId` — §7.3
}

interface CampaignProgress {
  discovered: number;            // distinct `terminalId`s this profile has reached here
  total: number;                 // what `Kind.terminalCount` reports for this campaign
}

interface CreateSessionConfig extends NewGameConfig {
  profileId?: string;            // omitted → anonymous session; see §7.1
}

/** What a client gets back from an action. Never the envelope. */
interface SessionActionResult {
  ok: boolean;
  scene?: Scene;                 // the new scene, on success — a projection (§9)
  errors: ValidationError[];
  warnings: ValidationWarning[];
  changes: StateChange[];        // audit records; the store returns only `visible: true` (§12)
  messages: OutcomeMessage[];    // likewise, only `visible: true`
}

type StringTable = Readonly<Record<LocKey, string>>;
```

> **`submitAction` returns `SessionActionResult`, not `ActionResult`.** `ActionResult`
> extends `CommandResult<GameState>` (§12) — its success value is **the envelope**, seed and
> action log and opaque `kindState` included. That type is correct for the *pure engine*
> (§4), whose caller is the store; handing it to a client would put raw state on the other
> side of the projection boundary and make §9 a convention rather than a guarantee. The
> store unwraps it and returns a `Scene`.

> **The store gates `visible`, for every audience.** `submitAction` and `previewAction` drop
> every `StateChange` and `OutcomeMessage` whose `visible` is `false`, on accept and reject
> alike and for `ai` as well as `player`: a gate left to the client hides nothing from the
> client. The engine's `ActionResult` stays complete. It is the audit surface the profile fold
> (§7.1), replay and observability read, and the store folds the profile from it before it
> projects the result.

> **`createSession` takes `CreateSessionConfig`.** It previously took `NewGameConfig`, which
> carries no `profileId` — leaving `CreateSessionConfig` defined and unreachable, and no way
> for a client to start the profiled session MVP §5 requires for cross-session achievements.
> `profileId` stays off `NewGameConfig` and out of `GameState` (§7.1); it is a *session*
> input, which is exactly what this type is for.

> **Why `getStrings` is a store operation.** Every client-facing type carries `LocKey`s —
> `Scene.actions[].labelKey`, `CampaignSummary.titleKey`, `OutcomeMessage.key`,
> `ValidationError` — and a client that may call nothing but this store (09 §2) otherwise has
> no way to render any of them. Resolving them *inside* the DTOs was the alternative and is
> worse: it would bake a locale into the projection and lose the property that clients never
> string-match English (§12). The table is keyed by the session's campaign, its live epochs
> (below, C27) and the locale the session was created with; a locale switch is a new session,
> which is all the MVP's single locale needs. Its engine-owned entries come from the running
> engine and its authored ones from the epochs, under the response aliases below.

**Dropping a session from memory is a host operation, not a store one.** `createSessionLayer`
returns `SessionLayer` (`10-design.md` 06 §4), which is this `SessionStore` plus
`forget(sessionId)`: it waits for any command holding the session and any persistence read in
flight, then drops the cached record without a write. A read that began before `forget` and
settles after it is returned to its caller but not cached. It never changes `serialize()`. It is
kept off `SessionStore` so the client surface and the coverage checklist (09 §4) stay one-to-one:
no client should be able to call it.

**Capturing a session as a fixture is a host operation for the same reason, and a stronger one.**
`SessionLayer.captureSession(sessionId, name)` returns the session as a `ReplayFixture`
(`10-design.md` 07 §2, 08 §2.1). It is read-only and shares `branchSession`'s refusals (§7.4,
*Capturing a session*). The fixture carries the seed, which never reaches a client (§6). If a
client could call capture, it could read every future draw in its own session.

**The store persists the envelope (§2) and nothing else about play.** Wall-clock
timestamps, owner ids, and other host metadata live on the store's record, outside the
replayable `GameState`. This is the boundary that keeps determinism intact while still
supporting "resume on another device" (architecture §2).

`createSession` generates and records a seed when the config omits one, so a resumed or
replayed session is always reproducible.

**Two independent lock domains, and they are part of this contract.** The store holds a
serialized blob per session and mutates it in place, so "read the blob, resolve, write it
back" is a read-modify-write and needs saying who may run concurrently with whom:

- **Per `sessionId`** — every operation that touches one session's blob queues behind its
  predecessor for that session. `deleteSession` (§7.4) is one of them, so a command queued
  behind a delete finds no record. Two submissions against the same session therefore resolve in
  the order they acquire the lock, never interleaved, so neither can read a blob the other is
  about to overwrite.
- **Per `profileId`** — the profile upsert (§7.1) is its own load-merge-save, and two
  *different* sessions may legitimately share one `profileId`; that is what a profile is for.
  Session locking alone does not serialize it, so profile upserts queue on a second,
  independent domain keyed by `profileId`.
- **Per `saveId`** — a save record is written by `saveGame` and removed by `deleteSave`
  (§7.4), and neither is reachable from the session lock: a save outlives the session that
  wrote it, and `deleteSave` is addressed by `saveId` alone. A third domain keyed by `saveId`
  is what makes §7.4's compare-and-delete a read-modify-write rather than a race.

**Different sessions interleave freely**, which is the property that matters for a host
serving many players: the domains are keyed, not global, and the two never couple. Nothing
here is visible in `serialize()` output — locking orders commands, it does not change what any
one command computes — so this is a store-layer concurrency contract, not a determinism one.

> **`previewAction` takes the session lock but is not a command.** It shares the per-session
> queue, so it cannot evaluate one version of a session while a neighbouring submission
> persists another. Everything else that makes an operation a command, it deliberately skips:
> it does not increment the attempt counter, does not write the blob, does not touch profile
> persistence, and emits no action lifecycle event (§4). That is the query/command split above
> taken literally — a preview is a read that happens to run the write path, so it must be
> ordered like a write and recorded like a read.

**New content reaches a running session at four adoption points, and nowhere else** (C25;
16 §5.3). A host offers content through an optional
`SessionHost.content: ContentChannel` (06 §4):

```typescript
interface ContentChannel {
  /** The campaignVersion a session in this scope should be on, or undefined for no offer.
   *  Called under the session lock. A throw is read as no offer. */
  current(scope: ContentScope): string | undefined;
}

interface ContentScope {
  campaignId: string;
  sessionId: string;
  profileId?: string;            // absent for an anonymous session
}
```

| Point | When | Persisted in |
|---|---|---|
| `submitAction` | After the action commits, before the scene is projected | The accepted action's write |
| `resumeSession` | Before the scene is returned | Its own write |
| `loadGame` | After the save resolves, before the scene is returned | The new session's first write |
| `branchSession` | After the retained prefix replays, before the scene is returned | The branch's first write |

At each, under the session lock, the store asks the channel; if it names a version other than
the state's, it calls `engine.adoptContent(state, version)` and persists and projects whichever
state results. A refusal leaves the session pinned and the command completes on the old epoch,
so **adoption never fails a command** — nor does a failed adoption-only write at
`resumeSession`: the store restores the unadopted state, returns its scene, and the next
adoption point offers again. Queries never adopt, a rejected action never adopts, and
`previewAction` never consults the channel. `createSession` asks the channel once for the version
to start on and passes it to `createGame(config, version)`; that is creation, not adoption, and
logs no content entry. It takes the kind and profile data from the offered epoch; an offer the
archive does not hold fails creation `unknown_campaign`, and an answer that is not a string is
no offer. At `submitAction`, the profile fold and the action's messages use the epoch the action
resolved on, not the one adopted after it (`90-decisions.md`, 2026-10-09, S133). With no channel, no session is ever offered content, and every operation
above behaves as it did before content epochs existed.

Every projection resolves through the session's *current* epoch. **`getStrings` returns the
union of the string tables of the session's live epochs** — its starting version, or the last
migration entry's `to` when the log carries one, and every content entry's `to` after it — each
key resolved from the most recent of those epochs that defines it. The current epoch wins every
key it has; a key it dropped still resolves through the epoch that last had it; a session that
never adopted gets exactly its one epoch's table. So the table only grows, and any key a result
for this session carried resolves in every later `getStrings` (C27) — including a `submitAction`
that adopts after commit, whose messages come from the old epoch and whose scene from the new.
A client whose cached table lacks a key fetches it again. A live epoch the archive no longer
resolves contributes nothing, and the union of the rest is returned (`90-decisions.md`,
2026-10-09, S133). What the union does not promise is a
key's *earlier wording*: a key both epochs define resolves to the newer text
([`16-content-epochs.md`](../16-content-epochs.md) §5.7).

**Engine-owned keys resolve from the running engine, not from an epoch** (C28). The epochs in the
union contribute only their authored strings; every engine-owned key a response can carry — the
core's `core.reason.*` set and each registered kind's `reasonMessages` — resolves to the running
catalog's text. Where an authored key equals an engine key, which only a restored epoch can hold
(§4, `historical_string_collision`), the two meanings travel under different keys:

- **A response alias.** `alias(k)` is `~k` if no authored key in scope (`ResolutionArchive.authoredKeys`,
  §4) equals it, else `~n~k` for the smallest positive `n` whose form is free. Engine keys contain
  no `~` (§12), so distinct engine keys never share an alias, and an authored entry is never
  renamed, dropped or overwritten to make room. The scope is archive-wide, so the map changes only
  when `restore` adds an epoch or a host archive retires one (16 §6). Where the archive offers no
  `authoredKeys`, the scope is the construction registry's authored keys: its `provenance` when
  every campaign records one, else every key of its `strings` the running catalog does not own.
  That fallback cannot see an authored key equal to an engine key, which only a restored epoch
  holds, and an unprovenanced registry cannot be published (§10.1), so it never hides a collision.
- **Which references take one.** In production, an engine key `k` is aliased only when some epoch
  in scope authors `k`; every other engine reference is emitted unchanged. Under
  `aliasEngineKeys: "all"` (06 §4), a test context, every engine-owned reference is aliased. The
  alias is applied where the engine-owned reference is produced — `ProjectionContext.engineRef`
  inside `availableActions`, `scene` and `project` (§3.1), and the store's response builder for
  `errors`, `warnings` and `messages` after the profile fold and logging consumed them unaliased
  — never by matching text. The ownership table below says which producer owns which key.
- **One map, every surface.** Scenes, views, available actions, previews, errors, warnings,
  messages, `getStrings`, `listCampaigns`' `strings` and an offline bundle use the same map. A
  table holds the authored strings of the live epochs behind the response, each unaliased engine
  key with the running text, and each alias with the running text — so for a colliding `k`, entry
  `k` is the authored text and entry `alias(k)` the engine's.
- **Aliases are presentation, not identity.** A client must not persist an alias apart from the
  table it arrived in. No alias reaches `GameState`, an action log, the profile fold or
  `serialize()` (C29).

| Producer | Key | Owner |
|---|---|---|
| Core rejections, `ValidationError`s and store warnings | `core.reason.${code}` | engine |
| A kind's `resolve` and validation, from `reasonMessages` | `${kindId}.reason.${code}` | engine |
| Story-graph scene `reasonKey`, and its requirement-failure error | `requirementFailKey` if the choice sets one, else `core.reason.requirement_unmet` | per value: authored, else engine |
| World-graph action labels and scene text | `world-graph.action.*`, `world-graph.scene.*` | engine |
| Simulation's fixed investment account | `simulation.finance.investment.*` | engine |
| Simulation's job warnings, dismissals and `planning.performance` limits | a termination rule's `messageKey` and `warningMessageKey` as authored; `performance_too_low`, `performance_warning` and a missing `warningMessageKey`'s `termination_warning` as `simulation.reason.*` | per value: authored, else engine |
| Simulation's `planning.taken`, and the `descriptionKey` of a `"modifier"` reward's effect | `simulation.reason.*` | engine |
| World-graph `building_broken` and `scenario_resolved` alerts' `titleKey` / `messageKey` | `world-graph.alert.*` | engine |
| Any `LocKey` read from content or `kindState` — `titleKey`, `nameKey`, an `incident_active` alert's `titleKey` / `messageKey`, `descriptionKey`, `displayNameKey` | as authored | authored |
| `OutcomeMessage.key` | per producer, by the rows above | per producer |

A mixed-origin field marks each value's owner on an internal carrier between the producer and
the response builder; it is not exported, not serialized, and never part of a public type.

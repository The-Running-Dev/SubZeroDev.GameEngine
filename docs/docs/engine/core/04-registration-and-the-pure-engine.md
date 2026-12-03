---
title: '4. Registration and the Pure Engine'
sidebar_label: '4. Registration and the Pure Engine'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 4. Registration and the Pure Engine

Kinds are registered at engine construction — a fixed, engine-owned set (architecture
§1). A missing kind is a construction error, not a runtime surprise.

```typescript
type KindRegistry = Readonly<Record<KindId, Kind<unknown>>>;

function createEngine(host: EngineHost): Engine;   // EngineHost — 06 §4
```

> **What this replaced, and why the shape changed.** A three-positional-argument form —
> `createEngine(registry, kinds, emitter?)` — stood here until the `IdSource` port
> ([`06-extensibility.md`](../06-extensibility.md) §5.1) closed a real gap it left open:
> `gameId` and `seed` were consumed by `createGame` below with no named source.
> `EngineHost { kinds, registry, ids?, emitter? }` (06 §4) supplies all four in one shape,
> and each optional port has a working default — `ids` a random source, `emitter` `nullEmitter`
> ([`05-observability.md`](../05-observability.md) §4). The older form is recorded rather than
> deleted, the same "provenance, not authority" relationship this document has with
> `games/04-engine-specification.md` above, just one level down.

The **pure engine** exposes kind-agnostic operations over the envelope. It resolves the
kind by `state.kindId`, derives the RNG handle, delegates, and reassembles the envelope:

```typescript
interface Engine {
  /** The same `KindRegistry` this engine resolves `state.kindId` against, exposed so a
   *  caller needing kind metadata outside gameplay — `SessionStore`'s `SaveEnvelope`
   *  stamping and migration dispatch (§10.2) — reads it off the one engine it already
   *  holds rather than taking a second, independently-suppliable registry that could
   *  silently disagree with what this engine actually plays against. */
  readonly kinds: KindRegistry;
  /** The archive this engine resolves every state's content through (06 §4,
   *  `EngineHost.archive`) — by default one holding only the construction-time registry.
   *  Exposed for the same reason as `kinds`: the session store and replay runner read the
   *  epoch the engine actually plays against, never a second copy. */
  readonly content: ResolutionArchive;
  /** `campaignVersion` absent → the construction-time registry's version for that campaign
   *  (the default epoch); present → that epoch, or `unknown_campaign`. `NewGameConfig` does
   *  not carry it: a version is not something a player chooses (07 §2). */
  createGame(config: NewGameConfig, campaignVersion?: string): CommandResult<GameState>;
  scene(state: GameState): Scene;                       // §6
  view(state: GameState, audience: ProjectionAudience): PlayerView;   // §9
  availableActions(state: GameState): AvailableAction[];
  submitAction(state: GameState, actionId: string, params?: ActionParams): ActionResult;
  previewAction(state: GameState, actionId: string, params?: ActionParams): ActionResult;
  serialize(state: GameState): string;                  // §10 (canonical)
  deserialize(data: string): CommandResult<GameState>;
  migrate(data: string): CommandResult<GameState>;      // §10
  /** Move a running state onto another published epoch of its campaign, or say why not
   *  (16 §5.4). Never a rejection: a refusal is a value, so the
   *  session store can complete the command it rides on. `campaignVersion` equal to the
   *  state's → `{ adopted: true, state }`, the same object: no entry, no event
   *  (`90-decisions.md`, 2026-10-09, S130). */
  adoptContent(state: GameState, campaignVersion: string): AdoptionResult;

  /** The result `state` waits on, or null — always null once the game is not active, and for
   *  a kind without `pendingResult` (S184). */
  pendingResult(state: GameState): PendingResult | null;
  /** A trusted host's report, accepted or refused exactly as `submitAction` does an action;
   *  an accepted one appends one `LoggedResult` (§2, S184). Reached only through
   *  `SessionLayer` (§7), never `SessionStore`. */
  reportResult(state: GameState, report: ResultReport): ActionResult;

  /** The same engine, with every event stamped for one command
   *  ([`05-observability.md`](05-observability.md) §6.1). The session store builds a
   *  short-lived decorator per command and swaps it in here, rather than the pure engine
   *  ever holding a clock or per-command context of its own. Listed here because this is
   *  the canonical `Engine` block; 05 §6.1 owns the reasoning. */
  withEmitter(emitter: Emitter): Engine;
}

interface ResolutionArchive {
  /** The registry the epoch `(campaignId, campaignVersion)` was published in, or undefined.
   *  One key names one content forever (C23). Pure from the engine's view: the same key
   *  answers the same registry, or `undefined` once the host has retired it under the
   *  retention rule (16 §6); a retired key never answers again. The engine caches no
   *  resolution, so retirement takes effect at the next call. */
  resolve(campaignId: string, campaignVersion: string): ContentRegistry | undefined;
  /** Every authored key held by any epoch in this archive — the scope response aliases are
   *  chosen against (§7). Optional: absent means the scope is the construction-time
   *  registry's authored keys. A host archive that `restore`s legacy epochs must supply it,
   *  or a restored collision is answered without an alias. */
  authoredKeys?(): ReadonlySet<LocKey>;
}

type AdoptionResult =
  | { adopted: true; state: GameState }
  | { adopted: false; reason: ReasonCode };

/** The reference archive (16 §4.3): both archive and channel, in memory, append-only. */
function createContentArchive(options: {
  kinds: KindRegistry;
  initial: ContentRegistry;      // the first publication — normally the engine's own registry
}): ContentArchive;

interface ContentArchive extends ResolutionArchive, ContentChannel {
  /** Refuse a registry without `provenance` (`content_provenance_missing`, §10.1) and any
   *  authored key the running engine reserves or that contains `~` (`protected_string_key`,
   *  §12). Validate every campaign against its authored strings united with the running
   *  engine's catalog (a campaign of an unregistered kind refuses `unknown_kind`), refuse a
   *  held key whose `epochDigest` differs (`content_version_conflict`), then store
   *  deep-frozen copies and make this the latest. Returns the epochs newly added; an
   *  identical republish adds none, still becomes the latest — a rollback — and never
   *  repoints a held key (`90-decisions.md`, 2026-10-09, S131). */
  publish(registry: ContentRegistry): CommandResult<readonly EpochRef[]>;
  /** Bring back an epoch a previous process published, from exactly what it persisted.
   *  Never recomposes. Three outcomes, kept apart (16 §5.1, *Restore*): the stored digest
   *  does not match `epochDigest(stored.form)`, or the form carries a key reserved when it
   *  was published (any `core.reason.*` key, or one in `reservedKeys`), or the key is already held with a different digest → `integrity_failure`;
   *  the running kind's `validateCampaign` rejects the verified form → `unsupported`, and
   *  nothing is entered; otherwise `restored`. `migrateState` is the campaign's own
   *  (§10.1), reattached by campaign id because a function is never part of the form.
   *  Moves neither `latest()` nor `current`. */
  restore(stored: StoredEpoch, options?: { migrateState?: Campaign["migrateState"] }): RestoreResult;
  /** The persistable form of a held epoch — what `restore` takes back. Undefined for a key
   *  this archive does not hold. */
  stored(campaignId: string, campaignVersion: string): StoredEpoch | undefined;
  /** The last publication that succeeded. Not the channel: `current` (below) is per campaign. */
  latest(): ContentRegistry;
  /** The channel member: the version of `scope.campaignId` in the last successful
   *  publication that held that campaign, or undefined if none did. */
  current(scope: ContentScope): string | undefined;
  authoredKeys(): ReadonlySet<LocKey>;
}

interface EpochRef {
  campaignId: string;
  campaignVersion: string;
}

/** An epoch's identity (C28): exactly what is hashed, and exactly what a host persists. */
interface EpochForm {
  /** The composed campaign: its `content` already composed, `includes` kept as
   *  provenance, and no `migrateState`. */
  campaign: Omit<Campaign, "migrateState">;
  /** The attachments applied to this campaign, in composition order (§10.4). */
  attachments: readonly CampaignAttachment[];
  /** Authored strings only — `ContentRegistry.provenance` for this campaign (§10.1). No
   *  engine-owned message, and no string of a campaign it does not compose. */
  strings: Readonly<Record<LocKey, string>>;
}

/** Recorded beside the form at publication; not hashed. */
interface EpochPublication {
  kindId: KindId;
  kindVersion: string;
  /** The explicit keys the running engine reserved when it accepted the form (§12), sorted.
   *  `restore` tolerates an authored key reserved now only if it is absent here. */
  reservedKeys: readonly LocKey[];
}

interface StoredEpoch {
  form: EpochForm;
  publication: EpochPublication;
  digest: string;                // epochDigest(form)
}

type RestoreResult =
  | { outcome: "restored"; ref: EpochRef; warnings: readonly ValidationWarning[] }
  | { outcome: "unsupported"; ref: EpochRef;
      rejectedBy: { kindId: KindId; kindVersion: string };
      publishedBy: { kindId: KindId; kindVersion: string };
      errors: readonly ValidationError[];
      warning: ValidationWarning }     // epoch_unsupported
  | { outcome: "integrity_failure"; ref: EpochRef; errors: readonly ValidationError[] };

/** `canonicalDigest` over the form. Exported so a host recomputes it without recomposing. */
function epochDigest(form: EpochForm): string;
/** `sha256Hex(canonicalize(value))` (§10) — the one digest helper a host uses for identities
 *  the engine states, such as an attached campaign's derived version (§10.4; 16 §10). */
function canonicalDigest(value: unknown): string;   // also an attached campaign's derived version (§10.4)
```

**An epoch is its authored form** (C28; 16 §3.4). `publish` builds each campaign's `EpochForm`
from the registry's `provenance`, never from the merged `strings`, so a registry that also holds
other campaigns, or an engine whose message wording changed, publishes the same digest for
unchanged content. Engine-owned messages come from the running catalog whenever a registry is
assembled, including one `restore` rebuilds: historical *authored* text is preserved, and
historical engine-error wording is not promised.

`restore`'s warnings are `historical_string_collision`, one per authored key the running engine
reserves that the form's `reservedKeys` did not, with
`details: { campaignId, campaignVersion, key }`. The authored text stays at its key; the engine's
text for the same key reaches clients through a response alias (§7). `unsupported` carries
`epoch_unsupported` with `details: { campaignId, campaignVersion, potentialRegression }`,
`potentialRegression` true when the epoch's kind is registered and `rejectedBy` equals
`publishedBy` — the same `kindId` and the same `kindVersion` — a rejection by the version that published the epoch is a regression to
investigate, not an accepted break. The classification is not persisted: the next process
validates again.

`createContentArchive` refuses an `initial` registry that fails validation the same way
`publish` does, by throwing — a construction error, like every other one this section names.

**Every state-taking operation resolves content by the state.** `scene`, `view`,
`availableActions`, `submitAction`, `previewAction`, `deserialize`, `migrate` and `adoptContent`
look up `content.resolve(state.campaignId, state.campaignVersion)` and hand that registry to the
kind as `KindContext.registry` and its campaign as `KindContext.campaign` (§3.1). The
construction-time `registry` is the default epoch — the one `createGame` starts on when no
version is asked for — not the only content. An `EngineHost.archive` that does not resolve every
campaign of `registry` at its registered version is a construction error, the treatment a
missing kind gets. With no archive supplied, every behaviour below is unchanged.

`createEngine` copies and freezes the default epoch's content once, by the path
`ContentArchive.publish` stores an epoch (16 §4.3): each campaign's data is structurally cloned
and deep-frozen, `migrateState` is kept by reference, and the campaign, strings and provenance
maps refuse mutation. The default archive and the version `createGame` starts on both come from
that copy, so a later write to the host's registry, its campaigns, their nested content or its
strings changes neither which content a key names nor how a running session plays, and a write
through `Engine.content` throws. The host's own objects are not frozen or otherwise changed
(S147). An archive answer that holds the campaign at a version other than the one asked for
counts as unresolved — `unknown_campaign` wherever a version is resolved, and a construction
error for the default epoch (`90-decisions.md`, 2026-10-09, S129).

`submitAction` is the whole loop, in the core:

```text
submitAction(state, actionId, params):
  1. kind = kinds[state.kindId];  seq = state.actionLog.length   // 0-based, monotonic; counts epoch entries too
     registry = content.resolve(state.campaignId, state.campaignVersion)   // by state, above
     campaign = registry.campaigns[state.campaignId]
  2. handle = rngHandleFor(state.seed, { kind:"action", seq })   // §8 — derived, not carried
  3. emit = resolutionEmitter(emitter, state.gameId, seq)        // 05 §4 — ordinal starts at 0
  4. result = kind.advance(state.kindState, actionId, params,
       { registry, campaign, rng: handle, derive, seq, emit })   // §3.1 — `derive` closes over the seed
  5. if result.error → return { ok:false, errors:[result.error] }, state unchanged  // ActionResult.errors is a list (§12)
  6. newState = {
       ...state,
       kindState: result.state,
       status: result.status,
       actionLog: [...state.actionLog, { seq, actionId, params }],
     }
  7. return { ok:true, value:newState, errors:[], warnings:[],
              changes:result.changes, messages:result.messages }
```

`previewAction` runs that same path against a null emitter. Its successful `value` is a
prospective state for rendering only: the caller must project it and discard it, never
persist it. The input state remains unchanged and preview emits no action lifecycle event,
so it cannot masquerade as a committed command.

> **A rejected action does not advance `seq`.** Step 5 returns without appending, so the
> next attempt computes the same `seq` from the same log length. That is deliberate — the
> log is the replay spine and a refused action is not part of it — but it means two rejected
> attempts emit events with identical `(gameId, seq, ordinal)`. Observability states that
> limit rather than papering over it, and disambiguates at the boundary
> ([`05-observability.md`](../05-observability.md) §5, §6).

Immutability is unconditional (games/04-engine-specification.md §11.3): every operation returns a new envelope.
Its converse holds too: **the engine owns what it logs.** `submitAction` and `previewAction`
copy `params` once on entry, and both step 4's `advance` and step 6's `LoggedAction` receive that
copy, so a caller mutating its own object afterwards cannot rewrite the replay spine.
`ActionParams` is a flat record of primitives, so a shallow copy is the whole value.

**`reportResult` is `submitAction` for a host (S184).** It runs the same loop with three
differences. Before anything else, a report that is not `{ resultId: string, ticket:
non-negative integer, values: flat record of primitives }` is `invalid_result`, and a kind
without `acceptResult` is `no_pending_result`. A game not `active` is still asked, with emitters
that record nothing, and its refusal stands; whatever the kind would accept there is
`no_pending_result` (S185), so a retry of the result that ended a game is told it was already
accepted rather than that nothing is awaited. Step 2 draws from `{
kind:"system", system:"result", seq }` — a host result rolls nothing the action stream would
have rolled. Step 4 calls `kind.acceptResult(kindState, report, ctx)` and step 6 appends `{
seq, system:"result", report }`, stamping `formatVersion: 3` (§2). A refusal emits nothing:
`core.action.rejected` would name an action no client submitted. The engine owns the report it
logs exactly as it owns `params`. `pendingResult` reads `kind.pendingResult` against the
state's own epoch and draws nothing.

**`deserialize` resolves a state against this host, or refuses it.** A shape-valid envelope
is rejected with `unknown_campaign` when its `campaignId` is not in the registry, with
`unknown_kind` when its `kindId` is not registered, and with `invalid_state` when both resolve
but `kindId` is not that campaign's own `kindId`. Last, the kind judges the payload:
`Kind.validateState(kindState, campaign)` (§3) returning `false`, or throwing, rejects with
`invalid_state` at `path: "kindState"`. Each rejection emits `core.deserialize.rejected`
([`05-observability.md`](../05-observability.md) §8), and `migrate` inherits all four. The kind
agreement check is the raw path's copy of a cross-check the save path already makes (§10.2).
Without it, a state could hand one kind's `advance` another kind's campaign; without the last,
a `kindState` of the wrong shape reaches `advance` and fails there, as a throw or a
`NaN`, rather than at the boundary.

**`campaignVersion` resolves through the archive, and a log's epoch entries must agree with
it.** `unknown_campaign` also covers a `campaignId` the archive holds at no epoch matching
`campaignVersion`: a state is played against the content it names or not at all, never silently
against whatever this host registered under the id (C22). Three `invalid_state` refusals guard
the log: a `formatVersion: 1` state whose log carries an epoch entry, a `formatVersion: 2` state
whose log carries none (`90-decisions.md`, 2026-10-09, S130), and a state whose last epoch
entry's `to` is not its `campaignVersion` (C26). A migration entry's `from` is not resolved: it
names an epoch this host could not run, which is why the migration happened. Since S184 the
stamp must also agree with results: a state whose log carries a `LoggedResult` must be
`formatVersion: 3`, and a `formatVersion: 3` state must carry one, or it is `invalid_state`. A
`formatVersion` above `3` refuses as every unknown version does. This closes the gap an earlier revision recorded here as known and
retained — a state serialized under one resolution and accepted under another
(`90-decisions.md`, 2026-10-08).

**`createGame`** assembles the envelope and delegates the start to the kind:

```text
createGame(config, campaignVersion?):
  0. gameId = ids.newGameId()                                // 06 §5.1 — the IdSource port
  1. version = campaignVersion ?? registry.campaigns[config.campaignId].version
     campaign = content.resolve(config.campaignId, version)?.campaigns[config.campaignId]
     // missing → unknown_campaign; kind = campaign.kindId
  2. seed = config.seed ?? ids.newSeed()                     // 06 §5.1 — recorded in the envelope
  3. startHandle = rngHandleFor(seed, { kind:"system", system:"start", seq:0 })   // §8
  4. startEmit = resolutionEmitter(emitter, gameId, 0)            // 05 §4 — seq 0, ordinal 0
  5. init = kind.initialState(campaign, { registry, campaign, rng: startHandle, derive, seq: 0, emit: startEmit })
     // a kind that settles at start (story-graph, 03 §8.2) draws its initial
     // random transitions from startHandle, and reports "ended" if it settled to one
  6. return the envelope { kindId: campaign.kindId, campaignId: campaign.id,
       campaignVersion: campaign.version, seed,
       status: init.status, kindState: init.state, actionLog: [] }
     // init.changes / init.messages ride out on the CommandResult
```

The start resolution uses `seq: 0` for both the RNG stream and the emitter, matching the
first action's numbering; the two never collide because the *stream* is `system:"start"`
rather than `action` (below), and because the emitter's ordinal restarts per resolution.

The **start** stream (`system:"start"`) is deliberately distinct from the per-action
streams `submitAction` uses (`{ kind:"action", seq }`), so a start-of-game random draw
can never collide with an action's — the initial `settle` is reproducible on its own stream.

---

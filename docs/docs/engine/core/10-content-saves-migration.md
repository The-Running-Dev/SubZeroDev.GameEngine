---
title: '10. Content, Saves, Migration'
sidebar_label: '10. Content, Saves, Migration'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 10. Content, Saves, Migration

### 10.1 Content Registry

```typescript
interface ContentRegistry {
  readonly campaigns: ReadonlyMap<string, Campaign>;
  readonly strings: ReadonlyMap<LocKey, string>;     // built form — see the authoring boundary below
  readonly resolution?: ResolutionId;                // the pack set this was folded from (11 §4, §6)
  /** Per campaign id, what that campaign authored — the input to its epoch identity (§4, C28).
   *  Set by every engine builder; `ContentArchive.publish` refuses a registry without it. */
  readonly provenance?: ReadonlyMap<string, CampaignProvenance>;
}

interface CampaignProvenance {
  /** The campaign's own strings plus those of every module it composes, transitively — never
   *  the core catalog or a kind's `reasonMessages`, even where an authored key equals one. */
  readonly strings: ReadonlyMap<LocKey, string>;
  /** The attachments applied to it, in application order (§10.4). */
  readonly attachments: readonly CampaignAttachment[];
}

interface Campaign {
  id: string;
  kindId: KindId;
  version: string;
  titleKey: LocKey;
  content: unknown;              // kind-specific — e.g. StoryGraphCampaign (03 §1)

  /** Modules this campaign composes in at registry build (§10.4). Absent means none. In the
   *  frozen registry the list stays as provenance only; `content` is already composed. */
  includes?: readonly CampaignInclude[];

  /**
   * Migrates a `kindState` forward when *this campaign's own* content ids or shape changed
   * between `fromVersion` and this `version` (§10.2) — a renamed node or achievement id.
   * Optional, for the same reason `Kind.migrateState` (§3) is: most version bumps rename
   * nothing a save references. Runs at the save-load boundary, after any
   * `Kind.migrateState`, and at adoption (`Engine.adoptContent`, §4) on the *target* epoch's
   * campaign before the kind judges — never during `advance`. The rule for what it may do is
   * the same at both (§10.2).
   */
  migrateState?(kindState: unknown, fromVersion: string): CommandResult<unknown>;
}
```

> **`resolution` is optional, and the optionality is the contract.** It is present only on a
> registry `resolvePacks` folded from an ordered pack set (11 §4) — `buildContentRegistry`
> knows no packs exist and has none to name. Making it required would mean inventing a digest
> over content that came from no pack, which under 11 §6 would change `campaignVersion` for
> every existing single-campaign registry and therefore the version every existing save
> records. The engine never reads it either way: it is inert identity, not an input.

> **`provenance` is ownership by origin, not by prefix.** The merged `strings` cannot say who
> wrote a key once an authored key equals an engine one, so the builders record it as they
> merge: `buildContentRegistry`, `buildValidatedContentRegistry` and `buildValidatedPackRegistry`
> all populate it. For a pack registry the per-campaign table is the whole fold minus engine
> messages, since a pack's strings are not attributed to one campaign. It is optional in the
> type only so that a hand-built registry — a test, a fixture — still type-checks; such a
> registry can be played but not published (`content_provenance_missing`, §12), because without
> it the archive could only hash the merged table, which is the full-table identity C28
> rejects.

> **Two `migrateState` functions, two axes.** `Kind.migrateState` (§3) is typed
> `CommandResult<KState>` because a kind knows its own state type; this one is typed
> `CommandResult<unknown>` because a campaign does not — it only remaps ids *inside* a
> state whose shape the kind already fixed. That is also why §10.2 runs them in that order.

> **Content excludes envelope identity.** A kind's `content` (e.g. `StoryGraphCampaign`,
> 03 §1) holds only kind-specific data — it does **not** repeat `id`, `kindId`, `version`,
> or `titleKey`, which live on `Campaign` here. Authored inline strings are lifted into
> `registry.strings` at build time (the authoring boundary below), so `content` carries no
> per-campaign string table at runtime. Same anti-drift rule as `kindState` (§15).

The registry is frozen and pre-validated (§11) before the engine sees it. The engine
performs no I/O; a loader package builds the registry from files (architecture §1).
"Frozen" here means its maps: the registry a builder returns still holds the host's own
`Campaign` objects and their `content`, unfrozen and by reference. The engine owns its content
by copying, not by the builder — `createEngine` copies and freezes the default epoch (§4), and
`ContentArchive.publish` every other (16 §4.3).

#### The Authoring → Registry Boundary

"Built from files" is a *typed* step, not a hand-wave. Authors write player-facing text
inline (03 §12); the runtime sees only `LocKey`s. Two types and one pure function make
that a contract:

```typescript
interface AuthoredText { key: LocKey; text: string; }

interface BuiltCampaign {
  campaign: Campaign;                          // runtime form — LocKeys only
  strings: ReadonlyMap<LocKey, string>;        // lifted out of the source
}
```

Each kind declares a **source type** paired with its runtime type — for the flagship,
`StoryGraphCampaignSource` mirrors `StoryGraphCampaign` (03 §1) with every player-facing
field typed `AuthoredText` instead of `LocKey`. A **pure builder** validates the source,
replaces each `AuthoredText` with its key, and returns `BuiltCampaign`. Repeated identical
key/text pairs deduplicate; the same key with *different* text is a hard error.

Registry assembly then validates every built campaign (§11), merges the protected core
strings (§12) with kind and campaign strings, and freezes both maps.

> **Parsing and files live outside the engine.** YAML/JSON decoding and filesystem access
> belong to an outer adapter that feeds `unknown` into source-schema validation. The engine
> package never reads a file — that is what makes "the engine performs no I/O" checkable.
> **The MVP ships one locale, English**; additional locales are post-MVP and need no type
> change, only more string tables.

### 10.2 Save Envelope and Migration

Carried from games/04-engine-specification.md §16. A save wraps the `GameState` envelope with the metadata needed
to load it safely.

```typescript
interface SaveEnvelope {
  saveFormatVersion: number;     // shape of THIS envelope
  serializationVersion: number;  // version of the canonical serializer that wrote `state`
  engineVersion: string;
  kindId: KindId;
  kindVersion: string;           // a kind's code can change independently of the engine
  campaignId: string;
  campaignVersion: string;       // the published version this save was made under
  replayCompatible: boolean;
  checksum: string;
  state: GameState;
}
```

The four version fields exist because the four things they track change independently:
the save wrapper's shape, the serializer, the engine, and a kind's code can each move
without the others. **Compression and host-side metadata (playtime, title, thumbnail) are
deliberately absent** — compression has no consumer yet, and host metadata belongs on the
session-store record (§7), outside the replayable `GameState`, so it can never perturb
byte-identical replay.

**Built during W31** (`SessionStore.saveGame`/`loadGame`, `core/persistence/envelope.ts`),
closing what had been a specified-but-unbuilt mechanism since W3. Not every field gates a
load the same way:

- **`saveFormatVersion` / `serializationVersion` mismatch** fails loudly
  (`save_requires_migration`, §12) — this unit introduces both, so neither has a real
  prior value to migrate from yet; a future unit earns that logic only once one of them
  actually moves.
- **`engineVersion` mismatch** never gates a load by itself — recorded for provenance
  only, per this section's own reasoning that it changes independently of the others.
- **`kindVersion` / `campaignVersion` mismatch** is the actual migration: `Kind.migrateState`
  (§3) runs first for a kind-state shape change, then `Campaign.migrateState` for a
  content-id rename — a shape change is a precondition for content remapping to address
  the right fields. Either axis missing its migration function when a mismatch is present
  fails loudly the same way; a registered migration that itself fails does too
  (`migration_failed`, §12).
- **`checksum` covers `{ state, replayCompatible }`, not the whole envelope.** The scope is
  narrow by design and the remaining fields are protected differently — by cross-checks that
  a checksum could not perform anyway: `campaign.kindId` against the outer `kindId`, and both
  outer ids and the outer `campaignVersion` against the embedded (and therefore checksummed)
  `GameState`'s own — a differing version is `invalid_state`, since the load resolves and
  migrates from it (`90-decisions.md`, 2026-10-09, S134). `state` is in
  scope because it is the thing being protected; `replayCompatible` is in scope because
  nothing else guards it, and flipping a migrated save's `false` back to `true` in the stored
  blob would otherwise silently defeat the sticky-forward rule below. `90-decisions.md`
  records why this is the accepted scope rather than a gap.
- **The kind judges the result.** After both migrations, `Kind.validateState` (§3) is asked
  about the `kindState` this version would run — a migrated one in its migrated shape. A
  refusal fails the load with `invalid_state` when nothing was migrated (the save itself is
  corrupt) and `migration_failed` when something was (the migration produced a state its own
  kind cannot run).
- **A save whose epoch the archive still holds loads without migration.** When
  `engine.content` resolves the save's `(campaignId, campaignVersion)` and its `kindVersion`
  equals the registered kind's, the save loads on that epoch exactly as it was made —
  `replayCompatible` kept — and moves forward at `loadGame`'s adoption point (§7) by a logged
  adoption instead. The campaign-version mismatch the bullet above migrates is then a mismatch
  with the *default* epoch only, and is not one. Migration remains the path for an epoch the
  archive no longer holds and for every kind-shape change (16 §7).
- **A successful migration** sets `replayCompatible: false`, sticky forward — once a
  lineage has passed through a migrated load, it never becomes replay-compatible again,
  even across further saves that need no further migration.
- **A migration that changes `campaignVersion` over an epoch-bearing log logs it.** When the
  log already carries an epoch entry, the step that restamps the version also appends
  `LoggedMigration { seq: actionLog.length, system: "migration", from, to }` — `from` the
  state's `campaignVersion`, `to` the registry campaign's, appended only after the kind accepts
  the migrated state (`90-decisions.md`, 2026-10-09, S134); the state is
  already `formatVersion: 2` and stays so (§2). Without the entry, such a save would migrate
  into a state C26 refuses — its last `to` naming the epoch it left
  ([`16-content-epochs.md`](../16-content-epochs.md) §3.5; red-team F1). A migration over a log
  with no epoch entry appends nothing and keeps `formatVersion: 1`, so a host that never adopts
  writes the saves it wrote before content epochs. A migration that changes only `kindVersion`
  restamps no version and appends nothing. A migration entry is never replayed:
  `branchSession` refuses a log carrying one (§7.4), capture records none, and §14's runner
  fails a fixture that carries one.
- **A migration is idempotent against its own output.** Migrating a save, saving it, and
  migrating again — which is what happens whenever a player loads, plays nothing, and saves,
  or whenever a fixture is regenerated — must reach a canonically identical `kindState`. The
  first pass restamps `campaignVersion` to the campaign's own (`resolveSaveEnvelope`), so the
  second pass finds no mismatch, runs no migration and appends no second migration entry; that
  is *why* it holds, and
  stating the property rather than the mechanism is what makes it testable against a
  migration that mutates in place, accumulates, or appends. `replayCompatible` stays `false`
  through both, which is the sticky-forward rule above doing its work.

**What each axis may do to state, stated as a rule rather than per kind.** `Kind.migrateState`
may change the *shape* of `kindState` — add a field with a default, drop one, retype one. A
campaign migration may only re-address *published content ids* the state references, and drop
or default the references that no longer resolve. Neither may invent play: a migration that
awarded money, advanced a week, or unlocked an achievement would make the same save load
differently depending on which version it passed through, which is the class of defect
`replayCompatible: false` exists to *record* and not to license. A campaign migration that
finds a reference it can neither remap nor drop fails with `migration_failed` rather than
guessing — this is architecture §8's "map old ids forward or fail loudly", said from the
implementation side.

**A campaign migration accepts every predecessor it can reach, not only those it
re-addresses.** Adoption runs the *target* epoch's migration from the session's own version
([`16-content-epochs.md`](../16-content-epochs.md) §5.4), and so does a load whose epoch is no
longer held. An extension that keeps its predecessor's migration is therefore called with
that predecessor's version, which has nothing to rename: for such a version the migration
returns the state with no id moved. It fails only for a version it cannot reach. A migration
written for the version before last would otherwise refuse `migration_failed` on every
adoption onto the extension, and every live session would stay pinned on the old epoch
(`90-decisions.md`, 2026-10-15).

Migration functions are engine-or-content-owned, never a host-supplied port: a port may
supply anything that cannot change `serialize()` output
([`06-extensibility.md`](../06-extensibility.md) §6), and remapping old ids is definitionally
a change to it. Proven in `core/persistence/envelope.test.ts` against a synthetic
kind/campaign (`plans/38-save-migration-programme.md`). The one real campaign migration is the
adventure campaigns' `1.0.0` → `2.0.0`, proven in `campaigns/adventure-builder.test.ts`.

> **`saveFormatVersion` vs `GameState.formatVersion` — different things.**
> `saveFormatVersion` versions *this wrapper*; `GameState.formatVersion` (§2) versions the
> **envelope inside it**. They are separate because `Engine.serialize` / `deserialize`
> round-trip a bare `GameState` with no wrapper at all (§4) — the determinism harness
> (§14) and the golden files compare exactly that string. Without its own stamp, a
> standalone serialized envelope would carry no version information. Both move
> independently; a loader reading a `SaveEnvelope` checks both.

**The migration hazard, made concrete (architecture §8).** A save records the
`campaignVersion` it ran. Loading it against a *different* published version runs
migration, which must map old ids forward (a story-graph node id that was renamed) or
**fail loudly** — never strand the player on content that no longer exists. A migrated
save is `replayCompatible: false`: its action log can no longer be guaranteed to
regenerate its history, because the rules changed.

### 10.3 Why Not Event Sourcing

The design carries an action log, deterministic replay, and byte-identical state — the
ingredients of event sourcing. It stops deliberately short of adopting it as the
**persistence model**.

Pure event sourcing makes current state a *derived projection*: `state = replay(log)`,
and you persist the log, not the state. That collides head-on with the migration rule
above. A migrated save is **not** replay-compatible — its log can no longer regenerate
its state across a rule change — so under pure event sourcing a migrated save would be
unloadable. Instead the core persists *current state* (the envelope) **and** keeps
the log: you get event sourcing's benefits where they pay off — the determinism harness
(§14) and bug reproduction replay from `{ seed, actionLog }` within one version — without
its cost, which is loads that break the moment the rules move. This hybrid is a choice,
not a gap.

### 10.4 Campaign Composition

Content crosses a campaign boundary **by composition at registry build, never by traversal**
(`90-decisions.md`, 2026-10-07, #293/#292). A host campaign *includes* another campaign as a
**module**; registry assembly merges the module's content into the host's before validation
runs, so at runtime there is one campaign, one session and one `GameState`. Nothing in the
envelope, the save format or any host changes.

```typescript
/** A pin on a campaign's *authored* version — never a resolution id (11 §6). */
interface CampaignRef { id: string; version: string; }

interface CampaignInclude {
  /** The prefix the module's ids take in the host (§17, *Composed ids*). An authored id:
   *  ASCII `[a-z0-9_-]`, no `:`, unique among the host's includes and attachments. */
  alias: string;
  ref: CampaignRef;
  /** Kind-specific — entry, exit and variable mappings (e.g. `StoryGraphIncludeBinding`,
   *  03 §1.1). Opaque to the core, like `Campaign.content`. */
  binding: unknown;
}

/** An include a content pack adds to a campaign it does not own (11 §3a). */
interface CampaignAttachment {
  hostCampaignId: string;
  include: CampaignInclude;
  /** Kind-specific — where in the host the module is reached from (e.g.
   *  `StoryGraphAttachment`, 03 §1.1). */
  payload: unknown;
}

/** What `Kind.composeContent` (§3) receives per module: the include as declared, and the
 *  module campaign already composed — its own includes and attachments merged in. */
interface ComposedModule {
  include: CampaignInclude;
  campaign: Campaign;
}

interface ComposedAttachment {
  payload: unknown;
  module: ComposedModule;
}
```

**The split.** The core owns the envelope; the kind owns the merge.

| Step | Owner | Fails with |
|---|---|---|
| The include's `ref.id` names a campaign in the same registry input | core | `include_missing` |
| `ref.version` equals that campaign's **authored** version | core | `include_version_mismatch` |
| The module's `kindId` equals the host's | core | `include_kind_mismatch` |
| No campaign includes itself, directly or transitively | core | `include_cycle` |
| `alias` is well-formed and unique among the host's includes and attachments | core | `invalid_identifier`, `include_alias_collision` |
| An attachment's `hostCampaignId` names a campaign in the registry input | core | `attachment_host_missing` |
| The host's kind implements `composeContent` | core | `compose_unsupported` |
| Bindings, entries, exits and attachment points are meaningful for this kind | kind | the kind's own codes (03 §8.3) |

**The order is fixed, and determinism depends on it.** Campaigns compose in registry-input
order; a host's includes in declared order, then its attachments in pack order and, within one
pack, declaration order. Composition is **depth-first**: a module is composed — its own
includes and its own attachments — before any host that includes it, and each campaign is
composed once and reused. A module is therefore always included in its composed form, so a
pack attachment on a module reaches every host that includes it. There is no depth limit; the
cycle check is the only bound.

**The pin is on the authored version.** `resolvePacks` stamps every folded campaign's `version`
with the resolution id (11 §4), so a pin checked against the stamped value could never match.
The fold keeps each campaign's authored version beside it (11 §3a), and the pin is checked
against that. In the unpacked path (`buildValidatedContentRegistry`) the two are the same value
unless an attachment reaches the campaign, which stamps it (below); the pin is checked against the
authored value there too.

**Attachments reach the unpacked path, and stamp what they reach** (design/30-slices.md, S141).
`buildValidatedContentRegistry` takes the attachments a publication carries — on a portable
manifest, `PortableManifest.attachments` (§19) — and composes them exactly as the pack path does:

```typescript
function buildValidatedContentRegistry(
  builtCampaigns: readonly BuiltCampaign[],
  kinds: KindRegistry,
  attachments?: readonly CampaignAttachment[],   // default []; application order as given
): CommandResult<ContentRegistry>;
```

Content-addressing (16 §3.4) refuses a campaign whose content changed under a version it already
published, and an applied attachment changes its host's content without the host's author
moving anything. So in this path every campaign an attachment **reaches** — its own attachments,
and those of every module it composes, transitively — freezes under a **derived version**:

- The suffix is `att.<h>`, where `<h>` is the first 12 hex digits of `canonicalDigest` (§4) over
  the attachments that reach the campaign, taken from the `attachments` argument in that
  argument's order.
- It is appended as semver build metadata: `<authored>+att.<h>`, or `<authored>.att.<h>` when
  the authored version already carries build metadata — never a second `+`.
- `att` is reserved. A campaign whose **authored** version has `att` as a dot-separated
  build-metadata identifier fails Tier 1 with `reserved_version_identifier`, in both validated
  entry points. A prerelease `att` (`1.0.0-att`) and an identifier merely starting with it
  (`+attic`) are not refused.
- A campaign no attachment reaches keeps its authored version, so every registry built without
  attachments is unchanged.

The pack path does not stamp again: its versions are already the resolution id (11 §6), which
moves whenever a pack does. A 12-hex collision between two attachment lists is not silent — the
two publications claim one version for two contents, and `ContentArchive.publish` refuses the
second (`content_version_conflict`, 16 §4.3).

**Composition precedes validation.** Every Tier 1 and Tier 2 check (§11) runs on the composed
campaign — the content play will actually see. A module stays an ordinary campaign: it is also
validated, and playable, standalone. The frozen registry holds the composed `content`; the host's
`includes` stay on it as provenance, and nothing reads them again.

**Composed ids are published ids.** A module node `x` included under alias `a` is `a::x` in
`kindState`, in saves and in replay fixtures. Renaming an alias is therefore a rename under C18 —
a `Campaign.migrateState`, never an edit — and so is re-pinning a module whose own ids moved.

> **Why not compose at runtime.** A target chosen at runtime needs call/return frames in
> `kindState`, which is a state-shape change and a save migration. The module interface fixed
> here — entry, exits, inputs, outputs — is exactly what a frame would call, so that remains the
> extension if it is ever needed (`90-decisions.md`, 2026-10-07).

---

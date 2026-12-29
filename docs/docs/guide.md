---
title: 'Developer Guide'
sidebar_position: 1
sidebar_label: Developer Guide
---

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

<!-- design-digest: 6b5b83c19e8b7cb45405ce49382a4667ddb6b339bc743ff4b80661e0ead49d0d -->

> Generated from `design/` by `/make-human-docs`. Do not edit by hand — edit the
> design docs and regenerate. `/reconcile` reports when this has gone stale.

The five agent-kit documents under `design/` are the canonical source. The detailed pages under
`docs/docs/engine/` are generated from marked blocks in those files and must not be edited
directly.

# Developer Guide

SubZeroDev.GameEngine is a deterministic narrative-game engine written in TypeScript. It
separates game-independent execution (the core) from game-category rules (a kind) and campaign
data, then exposes every game through one session API. Text, MCP, and browser clients are
siblings over that API; none owns rules or holds authoritative state. Its lead audience is AI agents
playing through MCP: a game they play is deterministic, refuses an illegal move with a typed
reason and replays byte for byte, and a human client plays the identical game.

Use this guide when integrating the package, implementing a client, authoring a campaign, or
extending an engine-owned kind. The exact public types, signatures, error tables, persisted
schemas, and assertable invariants live in [Core Specification](/docs/engine/core) and the kind
contracts it links to — this guide never repeats a signature that document already owns.

## What exists today

What exists, and on what evidence, is the [capability map](/docs/capabilities). Each row's status
is derived from the evidence it cites (planned, implemented, exercised by a consumer, or
externally playtested), and the documentation gate checks every citation, so the map cannot
claim more than the tree shows. This guide does not restate it.

The documentation front door that the map belongs to (the capability map, the author journey,
entry points by reader, bounded contract topics, size budgets and generated facts) is built.

## The mental model

```mermaid
flowchart TD
  Client["Text, MCP, web, or another client"] --> Store["Session-store API"]
  Store --> Engine["Pure core engine"]
  Engine --> Kind["Engine-owned kind"]
  Kind --> Campaign["Validated campaign data"]
  Engine --> State["GameState envelope"]
  Store --> Persistence["Session and profile adapters"]
  Engine -. discardable .-> Events["Operational events"]
```

The split is strict:

- The **core** owns the envelope, seeded RNG streams, canonical serialization, resolution
  orchestration, projection, saves, the validation vocabulary, and the shared scene/action shapes
  every client renders.
- A **kind** owns one category's turn model, its own state shape, what an action means, scene
  rendering, projection, campaign validation, event names, reason codes, migration, and terminal
  identity. A kind is engine code, reviewed and compiled in — v1 ships three.
- A **campaign** is validated data for exactly one kind, authored by anyone (including AI) and
  validated identically regardless of who produced it — the engine performs no recompile to load
  one.
- The **session store** owns persisted state and command ordering; the pure engine itself keeps
  no session and does no I/O.
- A **client** presents projected DTOs and submits declared inputs. The moment it needs to compute
  an outcome, read raw state, or emulate a store operation that does not exist, the boundary has
  broken — see [Clients](#clients). Only a trusted host, never a client, may report the result
  of gameplay the engine does not run, and only where a campaign declares it.

Whether something you're adding is a new kind or just a campaign has one test, stated in full in
[Architecture](/docs/engine/architecture): a kind exists only when its resolution logic cannot be
expressed as validated data over an *existing* kind's `advance`. A richer state shape, a bigger
turn quantum, or a new theme never qualifies on its own — story-graph's node graph, simulation's
weekly plan, and world-graph's tick pipeline all differ by more than that; each needed genuinely
new code inside `advance`, not just more data. A kind is expensive on purpose: it is a `KindId`
widening, a full `Kind` implementation, its own reason codes, event namespace, validator,
projection and `outcome`, and — because kinds are engine-owned — an engine release. A campaign is
none of that.

## Install and consume the package

The published package is `@the-running-dev/game-engine`. Its root export is deliberately narrow:
consumers get the supported engine, builder, session, observability, localization, and kind
surfaces — nothing lets a caller reach into internal modules.

Build one composition root per process:

1. Build and validate a content registry (directly, or by resolving an ordered set of content
   packs — see [Content packs](#content-packs-and-experiment-gates)).
2. Register the kinds the campaigns in that registry need.
3. Create the pure engine from the registry, the kinds, and any deterministic id/event ports the
   host wants (see [Extensibility](#extensibility-and-ports)).
4. Create the session service from the engine plus concrete session and profile persistence.
   With persistence, `sessionCacheLimit` caps how many sessions stay in memory. An evicted
   session is read back on its next use, and saves are always read from the adapter.
5. Give clients the session service and nothing else.

The engine performs no filesystem or network I/O while resolving play. Parsing JSON or YAML,
reading files, database access, clocks, hosting, and process lifetime all belong to outer
adapters — that boundary is what makes "the full suite passes with no DOM and no network adapter
installed" a structural property rather than a discipline.

### Published narrative content lives outside this repository

Narrative campaigns are authored and published by
[SubZeroDev.Adventures.Content](https://github.com/The-Running-Dev/SubZeroDev.Adventures.Content),
not by this repository. It builds portable JSON from TypeScript campaign sources and publishes
the manifest hosts fetch. This engine stays the authority for deterministic mechanics, kinds,
validation, portable hydration, and the author-time primitives exposed through `/authoring`.

The package root is the runtime contract; `@the-running-dev/game-engine/authoring` is the
separate author-time contract for a repository that owns campaign source. It exports the generic
campaign builder, the story-graph source builder, the simulation source builder with its
content-definition source types, the shared adventure builder with its source factory and its
migration helper, portable serialization and manifest-digest functions, and replay-runner types.
Import from `/authoring` only when writing or publishing campaign content — a runtime host must
never import authored campaign source merely to play already-published portable JSON.
`@the-running-dev/game-engine/conformance` is the third: a host that supplies its own `SessionPersistence`
calls `checkSessionPersistence` from its tests to learn which port rules its adapter breaks.
`toPortable` is `/authoring`-only; `fromPortable` is root-only; both digest functions are
exported from both, because both a runtime host verifying fetched content and a publishing
pipeline digesting source before it ships need them. The manifest-resolution digest covers each
entry's id, version and file digest, so it names a set of files a host has verified, and from
`0.12.0` it changes when any file's bytes change. Since S141 it also covers the manifest's
attachments, and is unchanged when there are none; either way it is `sha-256:`-prefixed, unlike a
pack `ResolutionId`, which is bare hex. Portable campaign documents stay at format version 2.

A kind's export split follows one rule regardless of which kind it is: the builder and its
source types are author-time and belong on `/authoring`; the campaign, state, view, and outcome
types are what a runtime host compiles against and belong at the root — `buildWorldGraphCampaign`
is a stated exception, kept at the root because it predates the `/authoring` subpath.

Replay follows the same rule. A host that captures sessions compiles against the root alone:
`ReplayFixture`, its `Submission` types, and the `EmittedRecord`/`EmittedRecordSink` pair its
record sink implements are all root exports. The runner stays on `/authoring`, because judging a
fixture is a corpus pipeline's job. Build its context with `createReplayContext(engine,
registry)`, and pass the host's *current* registry, not one resolved at the fixture's version.
A registry resolved at the fixture's version always holds the campaign, so the replay never
reports `campaign_withdrawn`.

Two further `/authoring` exports let an author check and play their own campaign from the
package alone. `checkCampaignReachability` is the Tier-3 search over a `story-graph` campaign;
it checks the campaign as given, so a host with `includes` is passed as a validated registry
holds it, composed. `createPlaytest` is an in-memory engine and session layer that records a played session as
a fixture and replays it. `createPlaytest` does not run the search.
[Your First Campaign](/docs/guide/first-campaign) walks the whole path with both. Its code is
inlined from `src/engine/examples/first-campaign/`, which `build/Test-EnginePackage.ps1` runs
against the built package and against the packed archive.

One further category is sanctioned at the root and is neither a runtime export nor a frozen
regression fixture: a kind's own **reference campaign** — engine-owned content that exists to
make a kind registrable and exercisable at all, never authored by Adventures.Content. The
instance is `buildWorldGraphMvpCampaign` / `WORLD_GRAPH_MVP_CAMPAIGN_ID`, the only content a host
can register the `world-graph` kind against today. The root still publishes no *narrative*
campaign, which the package's own test suite enforces in both directions. A frozen Bureaucracy
campaign may remain inside the engine as story-graph regression evidence only, never published
or listed in any manifest.

The engine also carries one **pilot**: `hollow-moon` (S181), Hollow Moon's whole journey — the
thirteen places of the March, the four secrets, the Hollow King, whose fall is an achievement that
opens the Wick Coast, and the coast's four places, whose beacon wins it (S189, S190) — as a
story-graph campaign, with the game's own ids and numbers. The
game's arena plays each wave and reports the health it ended with; the engine decides
everything else — a fall at zero health, the next wave, and the gold, experience, levels, reward,
relic and potion the last wave pays. A draught drunk mid-wave heals from the health the arena
reports with it, and the journey's place, equipment, items and cleared encounters are part of the
projection (S188). A player with a journey the game saved before the engine
owned it keeps it: the game reports the save's values once, at the start of a new session, the
engine refuses anything outside the journey, and the import is logged, so the session replays like
any other. The content checker, the replay corpus and the ownership
tests cover it. A host loads it like any published campaign: the package carries it as a portable
JSON file, `@the-running-dev/game-engine/campaigns/hollow-moon.campaign.json`, which `fromPortable`
hydrates (S183). It is hidden from public campaign lists, since a player cannot report a wave.

## Build content before creating the engine

Authors write player-facing text inline, as keyed authored text. The pure content builder:

1. validates the kind's source schema;
2. lifts inline text into the shared string table;
3. rejects one key paired with conflicting text;
4. converts source into runtime content carrying localization keys only;
5. runs kind validation;
6. merges protected core, kind, and campaign strings;
7. freezes the campaign and string maps.

Never hand the engine partially validated content. Registry construction is the failure
boundary: a Tier 1 error means there is no registry and therefore no playable engine.

The registry a builder returns still holds your own campaign objects, unfrozen. `createEngine`
copies and freezes what it is given — data cloned and deep-frozen, `migrateState` kept by
reference — so changing your campaigns, their content or the strings after construction cannot
change how a running session plays, and a write through `engine.content` throws. Your objects
are left as they were. Archived epochs are copied the same way when they are published.

### Validation tiers

- **Tier 1, hard failure** — duplicate or invalid ids, dangling references, undeclared variables,
  mistyped effects, missing strings, invalid weights, forbidden namespace writes, and other
  static contract violations. Every kind checks its content's top-level shape before any other
  rule, so content that is not shaped like that kind's content at all — corrupted, hand-edited,
  or fetched from somewhere untrusted — is a Tier 1 error with a path, never a crash.
- **Tier 2, warning** — unreachable content, suspicious cycles, non-interactive campaigns that
  settle straight to an ending, and similar structures that may be deliberate (a vignette, a
  test fixture).
- **Tier 3, simulation/replay** — unwinnable states, never-satisfiable choices, and anything that
  cannot be decided by reading definitions alone. Not part of load, and not proven by the
  determinism harness either — that harness compares a build against itself, which cannot say
  whether an ending is reachable. Tier 3 is an author-facing check run out of band: `npm run
  validate-campaign` in the engine package searches the actual state space using the kind's own
  settle, condition, and achievement logic, so its answers match real play — but nothing in the
  registry path imports it, so a campaign loads, plays, and serializes identically whether or not
  it has ever been checked. The search is bounded (an explored-state cap, a turn-depth cap, the
  same settle-step cap the engine itself enforces), and it reports `bounded` whenever any cap was
  hit anywhere. **A bounded result means "not proven," never "passed."** Treat the two as
  identical and you get a guarantee the checker never offered — it declines to credit an ending
  found exactly at a cap so it never claims to have explored more than it did.

Every registered code — Tier 1, Tier 2, and the codes a kind uses to reject a player action —
needs a localized message, or registry construction fails; a validation code never reaches a
player, because a campaign carrying a Tier 1 finding never produces a registry at all. How
specific those codes are is a per-kind choice — `story-graph` publishes about a dozen,
`world-graph` closer to thirty, because its content is a map, a terrain graph, ten catalogues and
a scenario, and one generic "invalid definition" would tell an author nothing about which shape
was wrong. The full per-kind lists live in
[Story-Graph Kind](/docs/engine/story-graph-kind), [Simulation Kind](/docs/engine/simulation-kind),
and [World-Graph Kind](/docs/engine/world-graph-kind).

AI-authored content takes this same path. AI may draft campaign data; it never authors or loads
executable kinds — that boundary is what "the engine always validates the final result" means
concretely.

A **campaign-shape builder** — a parameterized function that emits the repetitive graph topology
around authored prose, choices, and endings — takes the same path for the same reason: it runs
before the engine, produces an ordinary campaign source, is validated by the tiers above exactly
as hand-written content is, and leaves no trace in `serialize()`. A campaign is free not to use
one; that freedom is what keeps a shared shape a convenience rather than an undeclared fourth
content schema.

### Content packs and experiment gates

There are two ways to reach a registry, and they differ in what they can say about identity. The
direct builder folds already-built campaigns and knows nothing about packs. The pack resolver
folds an **ordered** array of content packs, and the order is significant: a later pack replaces
an earlier campaign wholesale by id, and replaces strings per key. That asymmetry is deliberate —
a culture pack must be able to restyle one line without restating a whole campaign, but a
campaign is a validated graph, and a field-level merge across packs could produce one no pack
author ever validated.

Pack resolution is pure and total: either every structural check passes and the call returns a
complete registry, or it returns every conflict at once and no registry. The checks: a pack's
`kindId` matches every campaign it carries; a `dependsOn` names a pack present in the set at
exactly that version; no two packs require different versions of the same pack; there is no
dependency cycle; no campaign id repeats within one pack; and no pack writes a `core.reason.*`
string. Overriding something no earlier pack supplied is a warning, not an error — legal, and
almost always a misspelled key that would otherwise fail invisibly at play.

Dependencies are exact `{id, version}` pairs; there is no range solving, deliberately — a
backtracking resolver would make *which content a game ran against* non-deterministic.

A pack's own `version` is not something its author hand-writes. It is a canonical digest over
the pack's campaigns and its sorted string table, prefixed `1.0.0+`, so the version moves
automatically whenever the pack's content moves rather than depending on an author remembering to
bump a constant. Treat it as generated identity, not a field to edit by hand — the type does not
enforce this today, so a new pack is only correct if its author follows the same convention as
the shipped ones.

The identity consequence is the part worth planning around. Pack resolution digests the ordered
`{id, version}` list into a `ResolutionId` and stamps it as the `version` of every campaign it
produces, so a game records the content it actually ran against rather than a campaign version
two different pack sets could share. **Reordering packs therefore changes every campaign
version**, and every existing save becomes a save of a different content version. That is
correct, but it means pack order is not a knob to adjust on a live deployment. Experiment gates
ride the same identity mechanism: two sessions resolving different variants resolve different
pack sets, hence different `ResolutionId` digests, hence different `campaignVersion`s, with no
additional machinery — a gate is simply one more reason a pack might not be in the resolved set.

The `ExperimentSource` port resolves a stable variant per `(experimentId, bucketKey)` at
session-creation time — `bucketKey` is `profileId` when the session is profiled, else the seed —
and `null` always means "not enrolled," never a value that could accidentally match a gate. That
resolution happens *before* the pack array reaches the resolver and stays host-side: build one
`Engine` and session layer per distinct assignment combination, keyed by the `ResolutionId` that
combination produces, and route each `createSession` call to the matching layer. If the caller
omits a seed, an experimenting host must generate it before bucketing and pass the same seed
into `createSession`; the ordinary no-experiment path can keep the engine's default generation.

Only the narrowed, non-null assignment map crosses the session seam as `SessionHost.experiments`;
the layer stamps it unchanged onto emitted records, for event attribution alone. Candidate packs
and the `ExperimentSource` itself never cross that boundary, and a kind can never see or branch
on a variant. See [Content Packs](/docs/engine/content-packs) §5a–§6 for the full mechanism.

### Content epochs: new content in a running host

*Built in S129–S135.* The registry is frozen when the engine is constructed, so before epochs
new content meant a new engine, a new session store, and a reload. Content epochs lift that
without unfreezing anything. An **epoch** is one resolution of one campaign, named by
`(campaignId, campaignVersion)`; a host publishes a whole new registry into an in-memory
**archive**, the archive validates every campaign in it before holding it, and the engine
resolves each state's content through the archive by that state's own version. One key names
exactly one content: republishing a version with different content is refused.

Publishing touches no session. A host-supplied **channel** answers "which epoch should this
session be on?", and the session store asks it at exactly four points — after an accepted
action commits, on resume, on load, and on branch. If the answer differs from the session's
epoch, the engine tries to **adopt** it: the target campaign's migration runs, then the kind
decides. Adoption happens after the action, not before, so a player's choice always resolves
against the content they were shown and the next scene is the first drawn from the new content.

Three rules are worth planning around:

- **Adoption is logged, so replay stays exact.** The action log records the move as a content
  entry at its position, and replay re-runs it. Unlike a migration, it does not cost
  `replayCompatible`. Once a log carries a content entry, a migrated load that changes the
  campaign version is logged too, as a migration entry, so the version in the log and the
  envelope never disagree; unlike a content entry, that one ends replay. A save only gains the
  new log format once it adopts, so a host that never adopts — even one that migrates — writes
  exactly the saves it writes today.
- **A session that cannot move stays pinned**, and keeps playing the content it started on. The
  archive therefore keeps old epochs. Adoption never fails a command: a refusal, or a channel
  that throws, leaves the session where it was and the command completes.
- **The kind judges compatibility.** A kind with no adoption rule never adopts. Story-graph
  adopts additive change — new nodes, new variables at their initial values — and refuses
  anything that could strand the player: removing the node they stand on, turning it into
  anything but a choice node with a choice they can take, silently dropping a variable the
  state carries, or narrowing a variable's declaration so the value it holds no longer fits.
  Simulation and world-graph have no rule built yet, so their sessions stay pinned. Their rule
  is designed: both kinds copy content into the save, so adoption rewrites copies that play has
  not moved (a rent, a price, a map), leaves money, history and progress alone, and refuses
  when something the save holds is gone or no longer fits. Because the
  target's migration runs first, a campaign migration must accept every earlier version it
  can reach, including ones it has nothing to move.

Adoption invents no play: it produces no state change, no outcome message, and nothing reaches
the profile. Telling the player new content arrived is the client's choice. A session's string
table spans every epoch it has run on since its last migration, newest wording winning, so a key
a client was handed never stops resolving; a client that misses a key fetches the table again.
Queries and rejected actions never adopt. With no channel supplied, behaviour is exactly what it was.

This is also the delivery half of a story extension. Authoring an extension is an
**attachment**: a module campaign plus one choice that leads into it from a campaign the author
does not own. A published extension reaches live sessions as a new epoch. See
[Content Epochs](/docs/engine/content-epochs) for the full design.

**Published attachments** (*built by S141, released in `0.15.0`*). An extension needs no packs and
no host code:

- The module publishes as an ordinary campaign file, usually marked `catalog.hidden`.
- The attachment rides the portable manifest's `attachments`, and a story-graph campaign's
  `includes` ride its portable body.
- A host passes `manifest.attachments` to `buildValidatedContentRegistry` as its third argument.
- Every campaign an attachment reaches gets an engine-derived version,
  `<authored>+att.<12 hex>`, so every host agrees on it.
- An authored version that already uses `att` as a build-metadata identifier is refused with
  `reserved_version_identifier`.
- A manifest without attachments keeps its exact `resolution`.

An attachment adds one choice into a prefixed module. Extensions a host accepts from its own
players or admins, which edit base nodes, add base achievements or override strings, stay on the
host's own merge path outside the engine contract.

**Durable epochs** (*built by plan 54, after the `0.12.0` release*) let a host keep its archive across
restarts. Three changes matter to a host author:

- **An epoch is what the campaign authored**, not the merged table it was played with: the
  composed campaign, its includes and attachments, and its own strings and those of the modules
  it composes. Engine messages are excluded, so an engine upgrade that rewords an error does not
  conflict with every held epoch. The registry builders record who authored each string
  (`provenance`), and `publish` refuses a registry without it.
- **A host persists each stored epoch and restores it at boot** without recomposing. A digest
  mismatch fails the boot; an epoch the running kind now rejects is *unsupported* — kept out,
  never offered, and reported — rather than taking the host down. The channel now answers per
  campaign, and a host can retire a version for good and drop cached sessions on it with
  `SessionLayer.forget`.
- **Engine keys are reserved, and `~` is the response-alias namespace.** `publish` refuses an
  authored key the engine owns. If a restored epoch already authors one, responses carry the
  engine's meaning under an alias such as `~core.reason.unknown_action` with its own table
  entry; clients just resolve keys through the table as before, and must not persist an alias
  apart from it.

## Use the session API, not raw engine state

The session service is the application boundary. It provides campaign listing, creation, resume,
scene/view queries, localization strings, action submission, preview, save, load, save listing,
branching, save deletion and session deletion — fourteen operations, one MCP tool each, so "no AI-specific path"
is checkable by counting. Exact operation signatures live in
[Core Specification](/docs/engine/core). Every operation is asynchronous; there is no synchronous
path into the store.

**A local MCP host ships in this package.** `game-engine mcp`, a `bin` in this package, serves those
fourteen tools over stdio to one local agent, with campaign files validated against
ServiceContract's pinned schema before any tool is served. Its data directory has a permanent
identity and one owning process: a second start on it, through any path, is refused while the
first lives and succeeds after it exits or crashes. A player's profile persists there under
any id a client chooses, and a damaged profile file is set aside, never deleted. Saves persist
too, together with the content epochs they were made under, so a save loads after a restart
against the exact content it was written for, and an input edited under an old version is
refused rather than substituted. It runs on Windows and Linux and refuses on every other
platform; release validation installs the packed archive and plays a save through a restart
with the SDK's own client. Its command, descriptors export, wire mapping and directory
format are contracted in [Core Specification](/docs/engine/core) §13; the design, including what
stays open, is [Local MCP Server](/docs/engine/local-mcp-server). The host's two runtime
dependencies, the MCP SDK and Ajv, are reachable only from the `bin`: nothing here changes the
root, `/authoring` or `/conformance` imports.

**Campaign checks report what is wrong with a portable campaign file without TypeScript.**
`game-engine check` does it from a shell, and `game-engine check-mcp` over MCP for an agent with
no shell. They are built and not yet in a published release. The design is
[Campaign Checks](/docs/engine/campaign-checks).

**Listing campaigns returns a catalog, and it is the one operation you call before a session
exists.** It hands back the campaign summaries together with a string table that resolves
exactly the localization keys those summaries carry — enough to render a campaign selector, and
nothing more. Titles arrive as keys, not resolved text, so a catalog bakes in no locale, and the
table is deliberately not the registry's own: that one holds every node's authored prose, and
shipping it to a visitor choosing a campaign would hand out the whole of every story before play
began. The catalog carries no campaign content of any kind — no nodes, no variable schema, no
choices. If you need those, start a session. Ordering is the registry's iteration order; apply
your own if you want a different one.

Pass a profile id to the listing and each summary may also carry progress — how many distinct
terminals that profile has reached in that campaign, out of how many the campaign declares. It
is counts only, never ids, so an unfinished ending is never named to a player who has not found
it. Omit the profile id and no summary carries progress at all. A kind that does not declare a
countable terminal set — `simulation` and `world-graph` both, whose resolutions are fixed by the
contract rather than by a campaign — yields no progress object even with a profile id supplied,
because a count with no meaningful denominator reads as progress toward an unknown target.

Starting a session takes a campaign id, an optional explicit seed, an optional audience, and an
optional profile id — there is no `locale` parameter. When no seed is supplied the session
boundary generates and persists one. The returned handle carries a `sessionId` and a scene, never
the envelope.

Submitting an action follows one atomic path:

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Session service
  participant E as Pure engine
  participant K as Kind
  participant P as Persistence

  C->>S: submit(sessionId, actionId, declared params)
  S->>P: load complete serialized state
  S->>E: submitAction(state, action)
  E->>K: advance(kindState, action, scoped context)
  K-->>E: new kind state, or a structured rejection
  alt accepted
    E-->>S: new envelope + changes/messages
    S->>P: atomically persist envelope
    S-->>C: projected scene/result
  else rejected
    E-->>S: unchanged state + error
    S-->>C: error; no log or state write
  end
```

The engine copies the params once on entry. The kind and the logged action both receive that
copy, so a caller that edits its own object afterwards cannot rewrite the action log. Every kind
rejects a param key its action table does not declare for that action, with its own
`unexpected_params`, so a logged action carries only declared keys. `simulation` goes one
step further when an action is planned: a `targetId` or `choiceId` must name something the game
issued, and a miss is `unknown_target`. Whether that thing is affordable is still decided when
the week resolves.

Different sessions resolve concurrently. Commands for the same `sessionId` are serialized by the
store, so the second command always reads the first command's committed state. A second lock
domain, keyed by `profileId`, serializes only the profile upsert, and a third, keyed by `saveId`,
covers save writes and deletions — a save outlives the session that wrote it, so the session lock
cannot reach it. The domains never couple, which is what lets many players' sessions interleave
freely. A query returns a projection of one complete stored revision, never a half-written one.

A stored session record carries more than the serialized envelope: an `audience`, an
`attemptCounter` only `submitAction` increments, an optional `profileId`, a `replayCompatible`
flag that turns false forever once a migrated load touches the lineage, and wall-clock
`createdAt`/`updatedAt` timestamps set through the `Clock` port — all of it outside the
replayable `GameState` and never read by `advance`.

It also carries a `revision`, and that, not the attempt counter, is what a host running several
store instances over one database compares. The revision starts at zero and rises by one only
on an accepted, persisted action. A rejected or previewed action never moves it. An adapter
accepts a write only when the stored revision is one below the incoming one, and otherwise
raises a branded conflict, which reaches the caller as `concurrent_modification`. The store then
drops its cached copy, so the player's retry reads the winning write instead of colliding with
it again. More generally, a failed write leaves nothing in the store's cache: a session or save
is cached only once its write has succeeded, so a save that failed to store is never listed or
loadable. A change to an existing session works the same way. The store builds the next record
separately and applies it only after the write resolves, so a read or a branch that runs while
the write is pending sees the last committed state, never one persistence might still refuse.

The record also carries an `initialization`: a copy of the profile data the session was created
with, or `{}` when there was none. Save and load carry it along, and a branch replays from it.
A record written before the field existed has no `initialization` at all, which is different
from `{}`. An adapter must store and return it unchanged, and must not turn a missing value
into an empty one.

### Listing, branching, and deleting saves and sessions

Four operations manage saves and sessions as records rather than as state. None of them resolves an action or
reaches a kind, and none appears in the replay input.

**Listing takes a required `profileId`** — unlike campaign listing, where it is optional. An
anonymous save is reachable only by the `saveId` whoever made it kept, so there is no anonymous
population to enumerate. You get back only that profile's saves, ordered newest first by a
`Clock`-stamped `savedAt`, with `saveId` breaking a tie. The order is total and deterministic,
which is what lets a host delete the private save index it had to invent while no such operation
existed. A summary is metadata — save id, campaign id, and the two timestamps — never a blob and
never campaign content; resolve the campaign's display title through campaign listing, which
already carries the key and the table for it.

**Deleting takes the `savedAt` you observed, as a precondition.** The record is removed only
while its stored stamp still matches; otherwise nothing is removed and you get
`concurrent_modification`, and the correct response is to re-list and re-confirm. Both save
creation and save listing hand you the stamp, so you always already have one. Deleting another
profile's save is reported identically to deleting one that does not exist — deliberately, so a
caller cannot use the operation to discover whether someone else's `saveId` is real.

**Deleting a session takes the session id and, for a profiled session, its `profileId`.** Pass
the profile the session was created with, or none for an anonymous session: anyone holding an
anonymous session's id may delete it, as they may play it. Any mismatch, in either direction, is
reported as `unknown_session`, exactly like a session that does not exist. You pass no revision;
the store reads the current record and deletes it only if no other host wrote it in between,
otherwise you get `concurrent_modification` and a retry decides again. Only the session goes:
its saves still load, its branches still play, and the profile keeps its achievements.

**Branching replays; it does not copy.** Give it a session and the number of logged actions to
retain — zero branches at creation, the log's full length branches at the present — and the store
creates a game from the source's identity and seed and resubmits that prefix through the ordinary
path. Copying and truncating the blob instead would leave the kind's state at the present while
the log claimed the fork point, which is a state no sequence of actions produces.

These things about a branch will bite you if you assume otherwise:

- **The new session keeps its source's `gameId`** and gets a new `sessionId` from the
  `RecordIdSource` port. That is what makes the branch serialize byte-identically to its source
  through the fork point, and it means `gameId` identifies a lineage rather than one playthrough:
  two live sessions can share one. Nothing in the engine cares — it never parses or compares the
  value — but a host indexing by `gameId` alone will collide.
- **A session that is not replay-compatible cannot be branched.** Once a migrated load has marked
  the lineage, its action log is no longer guaranteed to regenerate its state, which is exactly
  the mechanism a branch depends on. It fails rather than diverging quietly.
- **Nor can a prefix holding an action the kind now refuses.** A log from an older build may
  carry a param key the kind has since stopped accepting. Re-running that entry fails, so
  branching or capturing through it raises `history_not_replayable` and writes nothing; the
  session itself still loads and plays on, and a fork point before the entry still branches.
- **The source is read fresh.** If another host sharing your persistence has committed a newer
  turn than this one has cached, the branch starts from the stored record, so any action already
  committed is a valid fork point.
- **The source is untouched** — not re-stamped, not re-serialized. A branch is a new record. Its
  `profileId` and `initialization` are inherited, so an anonymous session branches to an
  anonymous one, and a profiled one replays from the profile data it started with, never the
  profile as it is now. A record from before `initialization` existed can still be branched if
  no profile could have seeded it. Otherwise branching fails with `invalid_state` and writes
  nothing.

If you are migrating from a hand-rolled fork that replayed to an `atSeq`, the count is one higher
than the sequence number for a dense log, which every log this engine writes is. The two
arguments have the same type, so the compiler will not catch it, and being one action short
replays cleanly.

### Durability is a host adapter, and the store is not

The session store itself is engine-owned. Its two lock domains, its trace-and-stamp decorator,
save-envelope assembly, and the idempotent profile upsert are behavior you get, not behavior you
supply. What you may supply is `SessionPersistence` — a pair of record stores that get, put and
conditionally delete a session record, and get, put, list by profile, and conditionally delete a
save record. Omit it
and the store's own in-memory maps are the whole implementation, which is the default and what
every test runs against.

Rules an adapter must not get wrong:

- **Address a save by its `saveId`.** `get` and `put` must reach the same record. An adapter
  keyed on anything else writes successfully, reads nothing, and fails no gate — the first
  shipped adapter did exactly that.
- **Store the bytes you were given.** The record holds a canonical serialization, not a live
  object graph, and nothing on it may be written into `GameState`.
- **Return whatever order you like from the profile listing.** The store sorts, so an adapter
  owes only completeness — every record it holds for that profile, and no other profile's.
- **Honor the delete precondition.** `delete` receives the `savedAt` the caller observed and must
  remove the record only while the stored value still matches. Express it as a conditional
  statement where your storage supports one; a single-writer adapter is covered by the store's
  own per-save lock either way. A delete whose compare fails throws the branded conflict; it never
  resolves quietly.
- **Delete sessions the same way.** Session `delete` is required, receives the `revision` the store
  read, removes only while it still matches, and throws the branded conflict otherwise. It removes
  the session record alone: saves and other sessions stay. If you detect concurrent writers, also
  refuse a `put` above revision `0` for a session you no longer hold, so a stale instance cannot
  bring a deleted session back.

Check your adapter against these rules rather than trusting a read of them.
`checkSessionPersistence(persistence)`, from `@the-running-dev/game-engine/conformance`, returns
the checks your adapter fails, or an empty list. It needs no test framework, so call it from your
own runner. It deletes the sessions and saves it writes through your adapter's own `delete`
methods, so run it against a store you can discard in case those fail.

Failures throw `SessionStoreError`, because none of the store's return shapes has a field an
error could travel in. It is not opaque: `operation` names the call and `code` is a registered
reason code with a shipped `core.reason.*` message, so a client renders it through the string
table like any other rejection and never reads `message`. Whatever exception an adapter raises is
caught and re-raised as `storage_failure` by default — a database timeout and a browser quota
error are deliberately indistinguishable to a client, since neither admits a different response.

One failure is classified rather than flattened: a **lost update**. The store's per-session lock
orders operations inside a single process; run several instances over one database and nothing
here serializes them, so an adapter is the only party that can tell another writer moved the
record first. Signal it by setting `name` on the thrown exception to the exported
`SESSION_PERSISTENCE_CONFLICT` string, and the store raises `concurrent_modification` instead — a
code the client can act on differently, by re-reading the session and retrying. The store matches
on `name` rather than `instanceof`, so the signal survives a duplicated copy of the package.
Brand nothing else with it: a timeout or a deadlock branded this way tells a player to refresh a
session that never changed, and left unbranded it arrives as `storage_failure`, which is correct
for it. A single-writer adapter — in-memory, `localStorage` — never raises it. A rejected write
must also never leave the store's own cache ahead of what it just failed to persist. The store applies a change to
the cached record only after its write resolves, and evicts the record on
`concurrent_modification`, so the retry that message asks for reads the winning write. An adapter
also stores a record's `initialization` exactly as given: a missing value and `{}` mean different
things.

### Previewing an action

Clients may call `previewAction(sessionId, actionId, params?)` before submitting. It runs the
same authoritative resolution path as submission, but projects the prospective result and
discards the state: it never writes a session or profile, consumes a command attempt, appends to
the action log, or emits an action-lifecycle event. It still shares the per-session command
queue, so it cannot present a result for a revision a neighboring submission has already
replaced. The text client and the MCP `preview_action` tool expose the same operation; neither
duplicates placement or other kind rules — `world-graph` is the kind that forced preview to exist
at all, because a spatial placement must be checkable before it commits and no client can call
the pure engine directly.

### Profiles are optional mirrors

Pass a `profileId` when achievements should survive a session. After a successful action, the
session service idempotently mirrors new achievements to the profile store; resolution itself
never reads the profile. On the same write, an action that ended the game mirrors that game's
terminal id, which is what campaign progress in the catalog counts. Nothing reads either mirror
back during resolution or projection, so neither can perturb determinism.

- No profile id means no profile read or write.
- A missing or corrupt profile behaves as empty and returns a warning.
- A failed profile write warns but never rolls back the completed game action.
- A profile store written by more than one session store — several host processes, or two
  session stores sharing one adapter — must merge each save. It unions achievement and terminal
  records and replaces kind data per kind. A whole-profile replace is safe only with one
  session store per profile, because each session store's profile lock is its own.
- Never put profile identity or profile contents into `GameState`.

The profile format is version 3, and both earlier versions read forward by a total migration
that cannot fail: a version-1 profile — achievements only — gains an empty terminal list and an
empty kind-data list, and a version-2 profile gains the kind-data list. Nothing is renamed or
re-typed at either step. Your profile adapter owns this migration, because it is what reads the
stored document; it needs no kind registry to do it. Games finished under version 1 are not
reconstructed, so those campaigns start at zero discovered and are re-counted as they are
finished again — recovering the number would mean deserializing every save a profile ever
touched.

### Kind-owned cross-game data

A kind may declare one opaque, versioned slice on the profile — the mechanism a
`"profile"`-scoped simulation event chain persists through. Everything about it is designed so
it cannot reach determinism:

- **The core never looks inside it.** It stores, sizes, versions and hands back a
  `{ kindId, dataVersion, data }` record; only the kind that declared it interprets `data`.
- **Writing is a fold over audit records**, run on the same profile-keyed write as the
  achievement and terminal mirrors. It must be pure and idempotent — folding the same changes
  twice must equal folding them once — and the store writes only when the folded value's
  canonical serialization actually differs. That is what makes a reloaded, branched, or
  re-submitted transition produce no duplicate.
- **Reading happens once, at session creation, and nowhere else.** The store resolves the slice,
  migrates it, and passes it in as part of the new-game config, so the value is captured by a
  replay fixture and reproduces. Resuming, loading a save, and branching deliberately do **not**
  re-seed: the kind already kept what it wanted in `kindState`, and re-reading a profile that has
  moved on would make a resumed session differ from the one that was saved. A branch replays the
  copy of the slice recorded on the session's `initialization` instead.
- **A slice is capped at 65,536 canonical bytes**, checked on the write. Over it, the write is
  refused, the previous value is kept, and you get a warning. A kind that approaches this has
  built an unbounded accumulator.
- **A version this build cannot read degrades, it does not fail.** The slice is dropped for that
  session with a warning and the record is left in the profile untouched, so a build that can
  read it still can.
- **A record for a kind this build does not have registered round-trips untouched.** Running a
  subset of kinds must not erase a player's progress in one you happen not to have.

## Projection is mandatory

Clients receive a generic `Scene` and `PlayerView` plus a kind-projected view. They never receive
the seed or action log, raw `kindState`, non-visible story variables or visit counts, hidden
choices, unrevealed simulation/world opportunities or entity internals, or achievement conditions
and other future-state hints.

**An action's result is projected too.** `submitAction` and `previewAction` return only the
`StateChange` and `OutcomeMessage` records marked `visible`, on accept and reject, for every
audience. The session store applies that filter, and nothing reaches a client before it. The
engine's own `ActionResult` stays complete, because the profile fold, replay and observability read
it. A hidden variable's new value therefore reaches the profile and never the caller.

**A projection must carry everything a client needs to render what it shows.** The rule has an
inverse that is easy to miss: a field the projection omits is a field every client then reaches
into campaign content to recover, and content is opaque above the kind. A visible story stat
therefore carries its declared floor and ceiling alongside its value, so "3 / 12" renders without
anyone touching `Campaign.content`. Both are optional and mirror the variable declaration
exactly: present when the declaration bounds the variable, absent when it does not. A visible
`enum` stat has no equivalent for its allowed-value set yet — no shipped campaign declares one,
and the day one does, that set belongs in the projection by this same argument.

Do not add a trusted-client escape hatch. The projection is what makes hidden information safe
across text, MCP, web, and AI audiences. If a new client needs more information, decide whether
it is genuinely player-visible and extend the relevant kind's projection deliberately.

**A view you receive is yours to mutate, because it is a copy.** Every core surface that hands
you a projection — `Engine.view`, and the `view` bundled on a `Scene` — returns a structural
clone, so mutating anything reachable from it, however deeply nested, cannot reach `GameState`, a
later read, `serialize()` output, or the action log. Two things follow. A view has no stable
object identity: two projections of one state are equal and are never the same object, so a view
is not a cache key and comparing two by reference is always false. And if you are implementing a
kind, `project` may freely return values that alias `kindState` — that is explicitly allowed,
since a projection legitimately reuses the value it narrows — but its result must be plain,
structurally cloneable data. Return a function, or an object whose prototype the view depends on,
and the first `view()` throws instead of quietly handing out a live reference into game state.

Client code switches on stable reason codes and renders localization keys — it never parses an
English error sentence, and a missing localization key is a registry-build defect, not a client
fallback opportunity. Two things follow that are easy to get wrong when implementing a client or
a kind:

- **A rejection gives you both an error and a message, and you may render either.** Every kind
  attaches one visible `OutcomeMessage` built from the same localization key its `ValidationError`
  carries, so a client that renders only `messages` still shows the player why an action failed.
  A kind's own rejection path owes that message too.
- **Audit records carry reason codes as well.** The `reason` on a `StateChange` is an ordinary
  registered code with a localized message, not a private label, so a visible change is
  renderable the same way a rejection is. `achievement_unlocked` is base vocabulary because the
  session store acts on it without knowing the kind; `consequence_applied` belongs to
  `story-graph`. A kind adding an audit reason registers it like any other code.

### Clients

The contract behind all of this is one testable rule: two different clients, given the same
campaign, seed, `IdSource`, and action sequence, must produce byte-identical `serialize()`
output. A client contributes nothing to a game but the order of the actions it submits. A client
may only call the `SessionStore` surface — it does not import the pure engine, a kind, the
registry, or the projection machinery. It may render what the store returns, format it for
locale, and cache the latest scene to redraw; it may never decide which actions are available,
evaluate a condition itself, compute a consequence, string-match English to infer meaning, or
retry a rejected action automatically. If removing the client and driving the store directly
would change the game, the client is doing something it should not.

A **host** is not a client. The brief ([Vision](/docs/engine/vision) §4) lets a campaign
declare that an encounter played outside the engine, such as a live arena fight in the host
application, ends in a bounded result that only the trusted host integration reports. That
result is a separate category of input, not a player choice, and no client can submit it. The
engine validates the report, accepts it once for the step waiting on it, rejects an invalid,
duplicate, stale, or conflicting one, and records it with the inputs so replay reproduces the
state. A human and an AI depend on the same host for it. No shipped campaign accepts a host
result yet, and the contract has no type for one.

### Browser portability

This repository no longer ships a browser client. Its own `/play/` route was removed from the
site build; the play surface is
[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures), a client
repository consuming this engine as a pinned submodule. If you are building a browser client,
build it the way Adventures does: a composition root separate from the client, assembling the
engine, the kind, validated campaigns, and the session store, and passing the browser adapter
nothing but a `SessionStore` and a frozen startup configuration carrying plain titles and campaign
ids — no registry access, no deep import.

The engine-side constraints still apply, because they are about the *engine's* browser boundary
rather than about a specific route:

- The same supported package entry point must bundle for Node.js and the browser, with no
  `node:` import and no unguarded Node global in its production graph.
- Save checksums remain SHA-256 over the same canonical bytes and stay synchronous, computed by a
  portable library rather than Web Crypto — `crypto.subtle.digest` is async, and adopting it
  would mean async-ifying the whole envelope path to obtain an identical digest.
- Browser hosts must define the `__GAME_ENGINE_PRODUCTION__` build-time flag themselves. Node
  callers fall back to `NODE_ENV`; a browser bundle that omits it silently gets dev-mode emitter
  behavior.
- Checkpoints work the same way anywhere: the UI layer holds a `SessionStore` and calls
  `saveGame`/`loadGame` — it never sees a blob, an envelope, or a storage key. A host composition
  root supplies a `SessionPersistence` adapter (over `localStorage`, for instance). Storage is
  best-effort: a quota error or disabled storage surfaces as `storage_failure` and the run
  continues in memory, and "saved" is claimed only after a write the adapter confirmed.
- Whatever route a client serves must be a real static document, never an SPA fallback.

**Nothing in this repository proves browser portability anymore, and that check is now yours if
you ship a bundle.** The scan for `node:` specifiers and unguarded Node globals used to run over
the emitted `/play/` bundle; with that route retired there is no engine code left in this
repository's own bundles for it to see. Adventures carries the assertion now, over a bundle it
can actually see — scan your own emitted bundle the same way.

## Determinism rules that will bite you

The replay input is campaign identity, seed, and successful submitted actions. Preserve that
model by following these rules in every resolution path:

- Use only the scoped RNG supplied by the kind context, or a stream derived from it.
- Never call ambient randomness, the wall clock, filesystem, network, or a banned non-bit-stable
  math function.
- Do not persist an RNG cursor — derive a fresh handle from seed and stable stream id every time.
- Do not let a client supply a time or money cost the engine can derive itself.
- Sort dictionary/record keys before any state-affecting traversal.
- Sort with a named comparator — the kind's canonical one, or `localeCompare` with an explicit
  locale. Argument-less `localeCompare` collates by the host's locale, and lint rejects it.
- Define explicit tie-breaks for every unordered candidate set.
- Keep money in integer cents and simulation/world rates in integer basis points; keep every
  other scored or accumulated value integer, with any fraction expressed as fixed-point.
- Keep wall-clock metadata outside the game envelope.
- Add a new action parameter to the kind's action table, and accept it in `advance`, before
  letting it affect behavior. The table is the declaration; any other key is `unexpected_params`.

The stream key matters as much as the generator — `deriveStream(seed, streamId)` is a pure
function of the pair, so which id you key by is the whole determinism story for that draw.
Per-action draws use the accepted action's sequence number; a start-of-game draw uses its own
`system:"start"` stream, distinct from the first action's, so the two can never collide even
though both use sequence zero. World-level autonomous draws (a spawn roll, an incident roll) key
by simulated tick and the drawing system's own stable id, never by how many API calls it took to
reach that tick — this is what makes a tick batch reproduce identically however a caller splits
it. Agent draws use the agent's own stored draw counter, never the number of client submissions
that happened first — keying an agent's randomness to the action sequence would make it depend on
how many actions preceded it, which is exactly what a per-agent stream exists to avoid.

The same-build determinism harness proves byte identity, property-seed reproducibility, and
emitter independence: every golden fixture replays under the discarding default emitter and under
a recording one with byte-identical `serialize()` output. It also proves event-stream
reproducibility directly — the same fixture, run twice under a recording emitter, is asserted to
yield the identical event sequence (names, order, data), with `gameId` normalized out because a
replay is a new game and legitimately carries a new one. None of this by itself detects a
deterministic *behavior* change; that is the cross-version replay oracle's job, in
[Replay](#replay-and-incident-diagnosis).

## Story-graph campaigns

Use `story-graph` for authored branching narrative whose unit of play is one choice.

A campaign declares bool, bounded-int, and enum variables (deliberately no free-string type —
narrative text is localization keys, not state); choice, automatic, random, and ending nodes;
choices with optional visibility and availability conditions; typed consequences over declared
variables; conditional achievements; and localization keys with authored text.

There are two different gates on a choice, and conflating them is the easiest mistake to make:

- `showWhen` removes a choice completely. Submitting its id returns exactly what submitting an
  unknown id returns, so a client — or an AI agent over MCP — cannot probe for secret paths by
  telling the two apart.
- `requirements` leaves the choice visible but unavailable and supplies a player-facing reason —
  the common case, and the Transparent Consequences principle in practice.

A choice may also declare **parameters** — values the player supplies with it, each a whole
number, a boolean or one of a fixed set of strings (S178). An integer's bounds are constants or
the current value of a declared *visible* integer variable, read when the choice is submitted,
so a bound moves with play. The values are checked before anything else happens: a key the
choice does not declare is `unexpected_params`, and a missing, mistyped or out-of-range value is
`invalid_param`, with nothing committed. A hidden choice declares nothing, so params cannot tell
a secret path from a missing one. The `set_param` consequence writes a supplied value into a
variable, clamped like any other write, and the view's `choiceParams` tells a client what each
shown choice takes, bounds already resolved. A choice without parameters takes none, exactly as
before.

Debugging *why* a requirement failed goes through the `kind.story-graph.requirement.evaluated`
event, not the rejection itself — `requirement_unmet` deliberately carries no detail, because the
player is not owed the campaign's internals. Two things about that event are easy to get wrong:

- **The walk short-circuits.** `all`/`any` stop exactly where the shared condition evaluator
  stops, so the event fires once per *evaluated* leaf, not once per leaf in the tree. This is
  deliberate, not an oversight: a comparison against a type-mismatched operand throws, so a
  guard-then-compare idiom (`all: [x is set, x > 3]`) only stays a clean rejection while the
  guard can stop the walk before the second clause runs. This is the opposite of `world-graph`'s
  own condition evaluator (see [World-graph campaigns](#world-graph-campaigns)), which does not
  short-circuit — deliberately, because those leaves are pure and an identical trace is the point
  there, while story-graph requirement leaves are not.
- **`satisfied` reports the parity of the enclosing `not`s, not the leaf's raw result.** A
  `not: { achieved.bribed == true }` requirement that fails because the player *does* hold the
  flag reports `satisfied: false` — the negated value, since that is the only signal that
  requirement ever produces and reporting the raw leaf would say the opposite of what happened.
  Only the reported value is negated; the tree itself still decides on raw results.

`kind.story-graph.choice.submitted` fires on submission, before the choice id is resolved, so it
carries whatever id the caller sent — including one naming no choice or one hidden by
`showWhen`. That is deliberate: an unknown or hidden id then shows as a submitted/rejected pair
in the stream rather than as silence. It is an intentional exception to the core's own rule of
omitting an unresolved action id from `core.action.rejected` — this event is namespaced to one
kind and emitted at `debug`, invisible under the default `nullEmitter`.

After every transition the kind enters the destination node, increments its visit count and
turn, and settles through automatic, branch and random nodes until it reaches another choice or an ending; a
"turn" in this kind is just this transition count, kept as an ordinary kind-owned field rather
than a core concept, because what a turn means differs by kind. Random settlement draws from the
scoped seeded stream, and a bounded settle guard turns a pass-through cycle into a defect rather
than an infinite loop. Achievements are evaluated after every turn, as conditions over state —
there is no `unlock` consequence, so a campaign fires one at a narrative moment by setting a
variable there and letting the achievement condition read it.

A **branch node** lets the state decide where play goes, with no player choice and no roll. It
lists arms in order, each a condition with optional consequences and a destination, plus a
required `otherwise`; settle takes the first arm whose condition holds, applies its consequences
and moves on. A campaign uses one to ask "was that the last wave?" or "has the player levelled
up?" right after a choice. Because it draws no random numbers, adding one never shifts another
node's roll. Load-time reachability follows every arm, since it cannot know the state; the
authoring reachability check follows only the arm each state it explores would take.

A choice node may also **await a result only the host application can report** (S184) — the
outcome of an encounter it ran itself, such as an arena wave. The node's `awaits` names the
result and declares the values the host reports, written exactly as choice parameters are, with
optional consequences (which may `set_param` from those values) and a destination. The player's
choices stay offered while it waits. The host asks `SessionLayer.pendingResult` what is awaited,
and gets the result id, a ticket and the declarations with their bounds resolved; it answers
with `SessionLayer.reportResult`. A report for anything else is refused with nothing committed:
`no_pending_result` when the node awaits nothing or another result, `stale_result` when its
ticket is not the current one, and `invalid_result` when a value is missing, undeclared or out
of bounds. The ticket goes up on every entry onto an awaiting node, so a late report for a wait
the game has moved past is always `stale_result`. An accepted result is logged as its own entry
type, with its own random stream, and replays like an action; a log that carries one is
`formatVersion: 3`, so an older engine refuses it rather than misreading it. A client — browser,
text or MCP, human or AI — sees only which result is awaited (`awaitedResult` in the view) and
has no way to send one: the session store and its MCP tools do not carry the operation, and the
result id submitted as an action is refused like any action the scene does not offer. The
authoring reachability check follows a result's destination once for every value set the host
could report, and takes a parameterized choice once for every assignment the runtime accepts;
a domain too large to search leaves the report bounded, so what it did not reach is unknown.

A host may send the same report twice — a retry after a timeout, or a reload mid-request — so
the engine keeps a receipt of the last result it accepted, which survives a save and reload
(S185). A report naming that result's ticket is answered from the receipt before anything else
is checked, even once the result has ended the game: `already_accepted` when its values are the
same, which is safe to ignore, and `conflicting_result` when they differ, which means the host
disagrees with itself. Neither changes anything or is logged, so the reward is applied once and
a session whose host retried replays exactly like one that did not.

Only variables declared visible appear in the player view or in text interpolation.
Relationships, money, and campaign-specific clocks are all ordinary typed variables — the kind
imposes no relationship or currency model of its own; a campaign that wants a mechanical clock
declares an int and advances it itself, since the built-in turn counter is deliberately just a
transition count.

**Campaign composition is built (W120).** Content never crosses a campaign
boundary at runtime: the session's `campaignId` is singular and the save format has no frames.
Instead, a host campaign *includes* another story-graph campaign as a module, pinned by its
authored `{id, version}`. Registry build then merges the module into the host before validation
runs, so play still sees one campaign in one session.

- **Opting in.** A module opts in with a `module` block: an optional entry node, plus the
  variables a host may write (`inputs`) and read (`outputs`).
- **Ids.** Module ids are prefixed `alias::id` in state and saves, and prefixes chain through
  nested includes. They are published ids, so renaming an alias is a migration.
- **Wiring.** Every module ending is an exit that the include maps to a host node. Bound
  variables cross on the entry and exit edges through the `copy` consequence.
- **Strings.** Localization keys stay shared and unprefixed.

A content pack can also attach a module to a campaign it does not own, by appending one choice to
a host choice node. See [Core](/docs/engine/core) §10.4 and
[Story-graph kind](/docs/engine/story-graph-kind) §1.1.

The MVP's worked example — the Bulgaria Bureaucracy arc — exercises every part of this at once:
typed variables and clamping, a requirement-gated retry with a real reason, a self-referential
loop gated on a visit count, a seeded random transition, and a single achievement that fires
exactly once. The full authored form is in
[Story-Graph Kind](/docs/engine/story-graph-kind).

## Simulation campaigns

Use `simulation` for a weekly life simulation whose unit of play is a complete week. The player
builds an immutable plan with logged `plan.add`, `plan.remove`, and `plan.clear` actions, then
submits `end_week` to resolve it — assembling a plan is therefore replayable at the same grain as
playing it, because every one of those calls is its own logged action.

The first planned action that cannot execute refuses the whole week. The refusal's `details` names
it as `planIndex`, the index `plan.remove` takes, and `actionType`; previewing `end_week` returns the
same error without submitting the week.

The week pipeline is contract behavior, not an implementation detail. Start-of-week processing
runs in a fixed order — advance the week and reset spent time, expire effects past their week,
recompute committed time, then present any event response deferred from the week before. Time
handling splits around effect expiry deliberately: the week must increment before checking which
effects have expired, because expiry compares against the new week number, but commitments must
be recomputed after, because an expiring effect changes what those commitments are. End-of-week
systems then run once in a fixed, tested order: income and expenses run before housing so current
wages can fund rent, business revenue/expenses post right after income for the same reason, while
finance reconciliation runs after housing so arrears and eviction see that week's actual rent
decision; a week-limit check runs after goals and failure have already applied the scenario's own
tie-break between them, and before achievements, which need to see the final resolution.

**State stores base values; modifiers never write to state.** A derived value is computed on
every read by layering active modifiers over the base, in a fixed order: sum the adds and
subtracts, multiply the multiplies as one product rounded once, then let the highest-priority
`set` win with ties broken by earliest applied week, then clamp. Because nothing was overwritten,
an expiring effect has nothing to undo — the value simply recomputes against a shorter list.
Every reader must resolve through that layer, not just the projection, or a goal condition
reading a raw stored need would disagree with what the same field shows in the view.

**Being derived does not make a path read-only; having no stored counterpart does.**
`player.needs.*`, `player.attributes.*`, `player.skills.*`, and `player.reputation.*` are
derived *and* writable — a modifier setting a need for three weeks is the motivating case, and
an item modifier is how content gives a player, say, more employability (`player.reputation.
employability`). Four paths — housing quality, effective job performance, the calendar's
energy-recovery rate, and world strangeness — are formula-only with no stored field at all, and
a modifier targeting one of them is a Tier 1 `read_only_field` error. `calendar.
committedTimeUnits` is a third case: a genuinely stored field, writable, but not derived — it is
recomputed once a week by its own system rather than layered on every read.

Important constraints:

- Plan time and money totals derive from the planned actions; they are never serialized fields.
- Action costs always come from content/engine rules, never caller input — fourteen zero-cost job
  applications a week is exactly the failure mode this closes off.
- The `custom` action is an adapter-translation placeholder with no resolver — translate it to a
  concrete supported action before submission; there is no route around the resolver table for it
  to take.
- Opportunities distinguish acceptance, decline, expiry, and revocation explicitly, because
  turning an offer down and letting it lapse are different acts once NPCs remember things.
- Scheduled events fire once committed, unconditionally, even if their triggering condition has
  since drifted; cancellation requires an explicit shared chain id rather than re-checking
  eligibility at fire time, which would let a multi-week chain break silently in the middle.
- **Declare every chain, and declare its scope.** A campaign lists its event chains as `id` plus
  scope and nothing else — membership and order already come from the events that name the
  chain, and a second copy would be free to disagree. A `"game"`-scoped chain dies with the
  character; a `"profile"`-scoped one records how far it got on the player's profile and resumes
  there in the next game under that profile, through the kind-owned cross-game data mechanism
  described above. Validation rejects an event naming a chain the campaign never declared, which
  is what stops a chain from quietly never persisting. What a profile chain carries forward is
  its furthest step, not elapsed play — pacing a chain on cumulative weeks across games is not
  supported. Author declarations on
  `SimulationCampaignSource.eventChains`, using the public `/authoring` type
  `EventChainDefinitionSource`. An optional inline label is lifted into the string table by
  `buildSimulationCampaign`; omission of the collection leaves existing output unchanged. No
  post-build addition of runtime declarations is needed. See
  [Simulation Kind](/docs/engine/simulation-kind/content-definition-types/event-chains-w102#713-event-chains-w102) for the contract.
- **The remaining weekly physics are optional flat fields on `SimulationCampaign`.** Weekly time
  budget, need drift, late fees, the eviction ladder, performance drift, per-action time costs,
  eat/rest/exercise need deltas and the socialize, negotiate, study and project gains each default
  to today's exact value when omitted, resolved per key at the point of use — an explicit zero is a
  supplied value, and a saved state gains no field. Tier 1 rejects non-finite or non-integer
  values, unknown action or need keys, and an invalid eviction-stage sequence with a path naming
  the field. The contract owns the exact defaults and validation rules:
  [Simulation Kind](/docs/engine/simulation-kind).
- **An event needing a decision defers to the following week, and blocks the plan until it is
  answered.** An event that fires at the end of week N and carries choices queues as a pending
  response rather than resolving immediately; it is presented at the start of week N+1, where its
  time cost competes against that week's fresh budget. While one is outstanding, `end_week` and
  every `plan.add` other than `respond_to_event` are rejected with `event_response_pending` — a
  player cannot plan or close out a week around an event they have not actually addressed.
- Hidden exact economy values project as bands (`cold`/`steady`/`hot`), not raw optimization
  inputs a player could game the job-availability formula with.
- **An item's `weeklyCostCents` is a running cost, charged per owned instance.** The inventory
  system sums it across every usable owned item and charges the total unconditionally,
  alongside condition decay, in the same pass and by the same "wages before costs" rule rent
  already follows — there is no arrears or repossession mechanism for an unpaid item cost.
- **Housing's weekly charge can carry three components, not just rent.** `weeklyCostCents`,
  `utilitiesCents`, and `transportCents` post as one combined levy, and any shortfall feeds the
  same arrears/eviction pipeline rent alone used to drive. Transport is waived for a week the
  player owns a usable item tagged the reserved literal `"vehicle"` — the one tag value this
  kind's engine code itself reads, everywhere else `tags` is free-text content metadata. **The
  waiver is invisible in the projection.** It only changes the amount charged; the player view's
  `HousingState` fields still show the stamped, non-zero `transportCents` regardless of whether
  the week's charge actually included it, and there is no `effectiveTransportCents` field. A
  client that wants to display the discounted bill has to re-run the same `"vehicle"`-tag test
  against `player.inventory` itself.
- An NPC definition may declare `startingMemories`, so a scenario can open with an NPC who
  already remembers something. A new game creates one `NPCState` per NPC definition, in content
  order and keyed by the definition's id, with `memories` copied from `startingMemories`,
  `currentRole` from `defaultRole`, and a copy of the authored availability rules. The NPC's
  `initialRelationship` is not stored on it; that seeds an actor's relationship instead.
  `world.locations` starts with exactly one entry, the scenario's starting location, both
  `discovered` and `accessible`; nothing adds another. `world.jobMarket` starts empty, since only
  `search_for_work` posts openings.
- `exists`/`count` conditions can test a closed set of state collections (owned items,
  relationships, pending job applications, course enrollments, earned credentials, projects,
  businesses, world NPCs) — each resolves only its own stored fields, never a joined content
  definition, so "any item tagged X" needs an explicit id list rather than a category test. A
  `where` field must be a single-segment scalar field the item type declares, and an optional
  field may appear only under `equals`, `not_equals`, `in` or `not_in` — campaign load will reject
  anything else with `unknown_collection_field` or `optional_field_operator`. The optional-field
  rule exists because an absent optional field resolves to `undefined` at evaluation:
  `equals`/`in` never match it, `not_equals`/`not_in` always do, and every other operator throws
  mid-play. A typo'd field name can no longer reach the evaluator, so it cannot pass as an empty
  result.

The player view carries the calendar, identity, finances, needs, attributes, education, career,
housing, inventory, and relationships — with the hidden `luck` attribute and relationship
`resentment` stripped, internal flags and counters withheld entirely, status effects reduced to
their visible fields, and opportunities limited to what is currently offered and unexpired. It
also carries the pending plan itself and everything a client needs to build one: every currently
offerable action type, and the plan's own action list so a client can compute a valid
`plan.remove` index — `AvailableAction` itself carries no parameter schema for this kind, exactly
as it does not for `world-graph`.

Terminal identity is a record on state, not a computation. The `goals`, `failure`, and
`week_limit` end-of-week systems write the resolution once, while campaign data is still in
scope, and `Kind.outcome` simply reads it back — it cannot derive one itself, since it receives no
campaign and a scenario's week limit is campaign data. **Precedence is settled: goals and failure
always win over the week limit.** A week that both lands every goal and exhausts the limit
reports goals met; a week that both fails a goal and exhausts the limit reports failure, the more
specific fact; the week-limit result is what a week reports only when neither goals nor failure
had anything to say. The default tie-break between simultaneous goal completion and failure
itself favors goals, because the alternative — reporting a loss on a player who reached every
goal but was also evicted in a race they could not see coming — is the worst available ending; a
scenario may opt into the opposite for a difficulty that prizes survival over achievement.

**Weekly rules are campaign-tunable, and every one defaults to a no-op.** Three optional, flat
fields on the campaign — an empty-plan policy, a relationship-drift rule set, and
employment-attendance tracking — let a scenario opt into behavior no campaign had before,
without changing anything for a campaign that omits them:

- `emptyPlanPolicy: "forbid"` rejects `end_week` with `plan_empty` when nothing was planned;
  omitted (or `"permit"`) always resolves the week, even empty.
- `relationshipDrift` applies ordered, per-category, per-dimension deltas to every actor's
  relationships once a week, clamped to 0–100 — including a declared rival's, not only the
  player's; omitted, the weekly relationship system stays a no-op and only `socialize` moves a
  relationship.
- `attendanceTracking` turns on a rolling average for employment `attendanceRatio`, computed
  from whether the actor worked that week; omitted, it stays fixed at its hire-time value.

Wisdom needs no new mechanism to matter: it already has a visible projection, and a `Requirement`
can gate on it exactly like any other attribute — an event choice, opportunity, or job can
require a minimum wisdom the same way one requires a minimum discipline.

**Projects and businesses are durable, per-actor instances, not one-shot rewards.**
`start_project`/`start_business` mint a fresh runtime instance (a `ProjectRuntimeState` or
`BusinessRecord`, each with its own `instanceId` — an actor may run more than one of the same
definition at once); `work_on_project`/`operate_business` then target that instance, never the
definition, by id. A project completes once, when its accumulated progress reaches the
definition's required total, and pays its rewards then; a business posts weekly revenue and
expenses through a dedicated `business` end-of-week system, and closes itself, involuntarily, the
week its cash on hand drops below the definition's declared floor. Neither completing twice nor
closing twice is possible; both transitions are one-way.

**A scenario can declare rivals, and a rival runs through the exact same code the player does.**
`ScenarioDefinition.rivals` lists zero or more agents, each naming a strategy, a starting
background, and any one-time starting conditions; omitting it (every campaign shipped before
this) leaves the world exactly as agent-free as it always was. Each declared rival resolves its
actions after the player's own plan, in the campaign's own declared order, through the identical
action resolvers the player uses — there is no second, rival-only code path to drift out of sync
— and draws from its own private, per-agent random stream, so neither construction order nor
another rival's actions can perturb its choices. When a rival and the player (or two rivals)
contest the same scarce opening — a job, a promotion, a limited opportunity — the engine breaks
the tie by score, then by actor id, deterministically; the losing side is revoked, never left
holding a duplicate reward.

The full state, content-definition, and reason-code catalogue is in
[Simulation Kind](/docs/engine/simulation-kind).

**A campaign can make a rival live the whole week.** With `rivalRules: "full"` each rival has its
own time, events and goals, takes its actions one at a time under the player's rules, competes for
jobs, course seats and homes, and can win a classic scenario. The player sees only its public
progress. See [week rules](/docs/engine/simulation-kind/content-definition-types).

### Week rules a campaign opts into

Jobs that commit hours, pay only for attendance and can end; food that is used up; thresholds on
needs; rent arrears; rolled checks; applied rewards; strict planning; housing effects; debt
interest; trait effects; and location-gated `eat` and `rest` are each one optional
`SimulationCampaign` field. A campaign without a field behaves as it did before that field
existed. The view's `planning` reports what the pending plan will do, so a client never computes
it. See [week rules](/docs/engine/simulation-kind/content-definition-types).

## World-graph campaigns

Use `world-graph` for a navigable world with autonomous inhabitants, where the unit of play is a
batch of simulated ticks rather than a single choice or a week. This is the third engine-owned
kind, registered exactly as the other two are, and distinct from `story-graph` despite the
naming — a story graph is authored, its edges written by hand; a world graph is navigated, its
edges walked by pathfinding entities the player never commands.

Its load-bearing property is **batch invariance**: for any two non-negative tick counts, starting
from identical kind state, campaign, and seed, advancing by their sum and advancing by each in
sequence must finish in deeply equal canonical kind state (envelope action logs legitimately
differ; this is a kind-state property, not byte identity). Four rules make it hold: no system
observes a batch's requested length; cleanup runs only in a dedicated finalize system, never
after the outer loop; this kind draws nothing from the per-action RNG stream and never
references the action sequence number; and world draws key off simulated tick plus the drawing
system's own stable id, while agent draws key off that agent's own stored counter — never off how
a client happened to batch its requests.

One atomic tick runs a fixed, twenty-system pipeline, always in this order:

```mermaid
flowchart LR
  S1["1 scenario"] --> S2["2 guest-spawn"] --> S3["3 guest-needs"] --> S4["4 guest-service"]
  S4 --> S5["5 queues"] --> S6["6 guest-intent"] --> S7["7 guest-path"] --> S8["8 guest-move"]
  S8 --> S9["9 task-generate"] --> S10["10 task-assign"] --> S11["11 staff-work"]
  S11 --> S12["12 construction"] --> S13["13 buildings"] --> S14["14 cleanliness-wear"]
  S14 --> S15["15 finance"] --> S16["16 incidents"] --> S17["17 objectives"]
  S17 --> S18["18 failure"] --> S19["19 alerts"] --> S20["20 tick-finalize"]
```

Systems 1–19 all read the same immutable `processingTick`; only system 20 performs cleanup and
increments the tick, exactly once, whether or not a terminal result was reached earlier in the
same tick. A scenario selects a map from the campaign-owned catalog, and a pure builder validates
and materializes typed definitions — terrain, zones, buildings, guest archetypes, staff roles,
incidents, objectives, failures, policies, achievements, scenarios — before play begins.

System 19 (`alerts`) is also where achievements unlock and player-facing alerts are derived: it
evaluates still-locked achievements against the post-resolution state, then raises, clears, or
leaves alone one alert per distinct active condition — an open incident, a broken building, a
scenario resolution — keyed by an engine-derived semantic key that carries no player-authored
text, so dismissing and re-triggering the same underlying condition never duplicates an alert.

`AvailableAction` carries no parameter schema, and for this kind that matters most of the three:
enumerating `build` against every definition, every map cell, and every rotation is
combinatorial. So the seam splits — `availableActions` returns the spatial verbs themselves
(`build`, `demolish`, `hire_staff`, `fire_staff`, `assign_staff`, `set_price`,
`open_building`/`close_building`, `dismiss_alert`, `advance_ticks`) with an availability flag and
reason, while the parameter domain — the build catalogue with costs and unlock state, the staff
roster, the price ranges — lives entirely in the projection. This kind is also why
`previewAction` exists at all: a spatial placement has to be checkable before it commits, and
nothing else in the seam could do that without risking a second, drifting copy of the placement
rules.

Treat `WorldGraphView` as the client's complete spatial read model. It carries the scenario clock
and map identity; terrain, paths, zones, and placed scenery; the safe labels and ranges needed to
render catalogues; build and staff options with placement-independent blockers; and current
building, construction, guest, staff, incident, objective, and alert data. Entity positions,
queues, prices, inventory, condition meters, tasks, intents, and patience are inspector-ready.
Collections are canonically ordered except queue membership, which retains authoritative FIFO
order. Active incidents and alerts are current state, not history. Do not infer hidden placement
rules, future triggers, guest utility, or pathfinding from the view: ask `previewAction` where the
contract requires it. Historical per-building sales or guest thoughts require an explicit
state-and-save extension before a projector can expose them truthfully.

Because a 360-tick batch with hundreds of guests can emit on the order of 10⁵ operational events,
`StateChange` here carries **batch-grain** audit only — money aggregated by category, building
status transitions, objective progress, scenario resolution — never a record per guest
transaction. Per-guest and per-tick detail is an event instead, which is safe precisely because
dropping every event is guaranteed to change nothing. The nine actions that mutate without
advancing time are the exception: each is a single player-initiated command with no volume
problem, and each returns its own ordinary `StateChange`.

This kind's own condition evaluator (`WorldCondition`, distinct from the shared `Condition` tree
story-graph uses) walks `all`/`any` children in authored order **without** short-circuiting, even
though its leaves are pure — the point is an identical decision trace every time, the opposite
trade story-graph's `requirement.evaluated` makes (see
[Story-graph campaigns](#story-graph-campaigns)) and deliberately so: the two kinds' leaves have
different purity, so the same short-circuit choice would be wrong for at least one of them.

Win and loss are read through `Kind.outcome`, not through `GameStatus` — the same
terminal-identity mechanism every kind uses, not a status field specific to this one. A win
requires at least one declared objective, with every one met; a scenario declaring none has
nothing to win, which is why validation warns rather than silently granting a win by vacuous
truth. Cash, guest counts, satisfaction, and the tick a game ended on are deliberately excluded
from terminal identity — every one of them changes legitimately under a balance pass, and a
regression oracle that treated a balance change as a defect would be worthless within a month.

The full system-by-system pipeline, content model, and reason-code table are in
[World-Graph Kind](/docs/engine/world-graph-kind). The flagship game built on this kind — Sun
Trap — and its concrete content, balance, and client live in a separate repository; this contract
owns the shapes and mechanics, not the numbers.

## Turn pipelines inside a kind

Two kinds resolve a turn by running an ordered list of systems: simulation's end-of-week pass and
world-graph's tick. Both orders are normative and covered by tests, and both obey the same rules.
Both now run on one shared substrate — a fold over an explicit list of frame-to-frame entries.
World-graph was already shaped for it, one frame type and a declared id list; simulation's
fifteen systems, once fifteen bespoke calls threading a local variable, now share a frame that
carries the rent shortfall from housing to finance_reconcile explicitly.

If you add, move, or reshape a system, these are the constraints that will bite you:

- **The list you supply is the order that runs.** Nothing sorts, filters, deduplicates, or skips
  it, and there is no system registry to register with. The caller's list is the whole truth.
- **Every entry runs on every turn.** There is no short-circuit and no early exit. A terminal or
  failed result is a value carried in the frame, not a control-flow signal — world-graph's rule
  that a terminal result still runs systems 19 and 20 *is* this rule, not an exception to it.
  Where a turn stops early, it stops in the loop around the pipeline, never inside it.
- **A system is a total function from frame to frame,** and it sees only its immediate
  predecessor's frame. Nothing merges or reconstructs a frame behind you.
- **The pipeline itself emits nothing, draws no randomness, and reads no clock.** Every event a
  turn produces comes from a system. Where a kind wants a per-system trace event — simulation
  emits `kind.simulation.system.ran`, which is how an ordering regression gets localized to the
  phase that moved — the list entry wraps the system and the emission together, where the list is
  built. World-graph declares no such event and wraps nothing.
- **Nothing catches.** A system that throws propagates, with no partial commit and no substitute
  frame. That is deliberate: a throwing system is an engine defect rather than a game outcome,
  and converting one into a rejected action would produce a wrong state that still serializes. Do
  not add a reason code for it.

The pipeline machinery is engine-internal. It is exported from neither the package root nor
`/authoring`, and a host cannot supply, replace, or observe one.

## Saves and migrations

A save wraps canonical serialized `GameState` with independently versioned save, serialization,
engine, kind, and campaign metadata plus a checksum and a replay-compatibility flag. The stored
record around it also carries a `Clock`-stamped `savedAt` — outside the replayable state, and the
key save listings sort by.

Loading follows this order:

1. Validate the wrapper, checksum, serialization version, and state shape.
2. If the kind version changed, run the engine-owned kind-state migration.
3. If the campaign version changed, run the campaign migration against the migrated shape.
4. Validate the result.
5. Replace the session only after every step succeeds.

Missing or failed migration is loud and leaves the old record intact. An engine-version mismatch
by itself is provenance, not by itself a reason to reject a load. Any successful migration
permanently marks the save lineage not replay-compatible, because the old action log may no
longer regenerate its current state.
`loadGame` records each migrator that ran as one `core.migration.applied` record, kind before
campaign, ahead of the load's `session.load.completed`, which reports how many there were.

A bare serialized `GameState` has no wrapper and no migration. `deserialize` still refuses one
whose campaign or kind this host lacks, or whose kind is not its campaign's own. The content
epochs design closes the version gap: `campaignVersion` must resolve to an epoch the host still
holds, and a log's content entries must agree with it. Until that slice lands, the version is not
compared.

On both paths the kind has the last word. Every kind implements `validateState`, and a game
state whose data it cannot run is refused when it is loaded, not on the first move. A save is
judged after migration, so a migration that produces a state its own kind refuses fails as
`migration_failed`. Story-graph checks its state against the campaign. World-graph and
simulation check every record under their state: each field by type, each literal union by
membership, and a number's bounds only where their code relies on them — in simulation, money
and rates are integers and every week, count, step and index a non-negative integer. A
simulation save from before W57 may lack `resolution` and still loads. Neither kind checks that
an id resolves against the campaign.

**Migrating twice is a no-op.** The first pass restamps the campaign version, so a save that is
loaded, saved, and loaded again finds no mismatch and reaches a canonically identical state.
Write your migration so that property holds even if the mechanism did not give it to you — one
that mutates in place, accumulates, or appends will fail this and nothing else will catch it.

**A migration may not invent play.** The kind axis may change the *shape* of kind state — add a
field with a default, drop one, retype one. The campaign axis may only re-address published
content ids the state references, and drop or default the references that no longer resolve.
Neither may award money, advance a turn, or unlock anything: the not-replay-compatible flag
exists to *record* that the rules moved, not to license changing the save while you are there.

Published ids are stable. Renaming a node, definition, reason, or other persisted id is
migration, not cleanup.

### Migrations in published campaigns

A campaign migration is a function, and a published portable campaign is JSON, which carries no
functions. Both kinds that can be published solve this the same way — the per-campaign part
travels as data and the walk over it is engine code, reattached when the document is hydrated.

- **Story-graph** documents carry a node-id map and an ending-id map.
- **Simulation** documents carry a `fromVersion` plus an ordered list of steps: `remap` an id,
  `remove` one, `default` a single-valued reference site the earlier steps emptied, and `require`
  that every surviving reference in a domain still resolves. Steps apply in array order, and that
  order is the author's.
- **World-graph** has no such document today — nothing in its content requires a migration table
  yet, so `toPortable` refuses one for it.

`toPortable` also refuses a migration of the wrong shape for the kind: a `steps` member on a
story-graph campaign, or a simulation migration without a `steps` array or carrying a `nodeMap` or
`endingMap`. The error names the campaign. Without the check, such an export succeeded and failed
only when a player's save loaded.

A step names a *domain* — a content collection whose ids the kind's state references — never a
path into state. There is no host callback anywhere on this path and there cannot be: a
migration changes serialized output by definition, and that is precisely the line a host port may
not cross. Publication-time validation rejects a step naming a domain the engine does not cover,
and a `default` whose id does not resolve in the version being migrated *to* — both are failures
better found when you publish than when a player loads.

The portable document format stays at version 2. An older reader ignores a migration it does not
know about, which matters only when the campaign version actually moved, and that is exactly when
it rejects the load anyway.

## Replay and incident diagnosis

Use two complementary checks:

- The **determinism harness** reruns one build and compares canonical bytes and events — it
  answers *is the engine deterministic*, comparing a build against itself.
- The **replay oracle** runs committed inputs across engine versions and compares only stable
  outcomes — submission decisions and reasons, achievements, and kind terminal identity. It
  answers *did this change alter a game that already exists*, which the determinism harness is
  blind to by design: a change that alters every game identically is still perfectly deterministic
  and runs green there.

Fixtures record every submitted action and its declared params, not internal action-log entries
or raw state — a rejected submission never advances the engine's own sequence number, so a
fixture cannot reuse the action log as its submission history. Results are indexed by submission
position for the same reason, not by that sequence number.

**Every kind's terminal identity has a readable floor.** `Kind.outcome` returns at least two
fields a host can read without knowing which kind produced them: whether the game has ended, and
the published id naming how it ended — the ending id for `story-graph`, the resolution token for
`simulation` and `world-graph`. Kinds widen that with their own fields and none lost anything
they carried before, but a widened field still requires knowing the kind, exactly as `kindState`
does.

The floor is narrower than it looks, and the narrowness is the point. The ids are not one
vocabulary across kinds — an authored ending id and a declared resolution token are different
sorts of thing — so do not switch on the value expecting a shared set. What you may rely on is
that the id is stable across engine versions, unique within its campaign, and safe to persist and
compare. That is enough to index a finished session, count distinct terminals reached, and detect
a replay divergence, none of which need the id to mean anything to you. There is deliberately no
win/loss field on the shared floor: `Kind.outcome` receives kind state and no campaign, and
story-graph's win/loss lives on the ending node in content it cannot reach. Read
`StoryGraphView.ending.outcome` for that instead.

Do not add prose, timestamps, balance values, or serialization bytes to a cross-version outcome —
those legitimately change without changing what happened to the player, and including them would
make the oracle cry wolf on every content edit. A kind's own terminal-identity function is held to
the identical rule: published ids only, never values a balance pass would legitimately move.

**A release publishes only what replays like the last one.** The release workflow's Replay stage
runs before the package is packed, in validation runs as well as on a tag push. It compares the
candidate against the corpus of the newest `v*` tag at or below it whose version the package
registry reports as published, so a tag whose release failed is never a baseline. It fails when
the registry cannot be asked, when that baseline is missing or holds no pairs, when a suite compares fewer pairs than the baseline holds,
or when the candidate changed or dropped a baseline pair. An intended change passes only when it
is named, with a reason, in `src/engine/fixtures/replay-acknowledgements.json` against that same
baseline. An entry for a pair that did not change fails the stage, and nothing skips the stage.
After it, and before publication, the consumer matrix runs each required consumer named in
`release/consumer-matrix.json` against the candidate, in jobs that hold no publish credential;
the publish job needs its verdict. The workflow, what the matrix does and does not prove, and
the recovery steps for a failed tag are in the [Engine Package](/docs/guide/engine-package) guide.

A production incident should become a minimal replay fixture when privacy permits. The specified
capture flow excludes identity, timing, and raw state. It copies logged params verbatim: an
undeclared key, or an id the game never issued, never reaches the log, because the kind rejects
it at submission, and filtering one at capture would change what the fixture replays. The host
calls `SessionLayer.captureSession(sessionId, name)`. It is not an MCP tool, because the fixture
carries the seed. It holds the session like a command, replays the whole log through
`branchSession`'s checks, and writes nothing. With persistence it reads the stored record under
that hold and takes it when it is newer than the cached one, so a capture never misses history
another host has committed. The `name` is the host's and must not identify
anyone. A capture triggered by a fault takes the logged history, not the call that faulted.
The session record keeps a checkpoint for every entry it commits live — digests of the state and
the engine events that entry produced, under the engine version that produced them — and a
capture copies them rather than taking its own, since its replay could only agree with itself.
`compareCheckpoints` on `/authoring` replays such a fixture and names the first entry whose
digest no longer matches; it is a diagnostic beside the verdict, which never reads checkpoints,
and it skips any taken under another engine version.
Capture happens only
for an explicit report or an error-severity event, never as background collection. A session that
is not replay-compatible is refused, because its log no longer regenerates its state — every
`replayCompatible: false` session, including one migrated before it adopted and so carrying no
migration entry, the same refusal `branchSession` makes. Promotion into
the committed corpus is a reviewed, one-way step — a capture is personal data until a human
confirms identity is absent and no declared param carries free text, and once committed to git it
cannot be deleted
the way a retention window can delete an unpromoted capture. That hosting integration is not
implemented yet; the mechanics apply the moment it is, unchanged.

## Observability without behavioral influence

The engine has two distinct outputs, and conflating them is the mistake this section exists to
prevent:

- `StateChange` is a localized domain audit record the player may see, returned in the action
  result.
- `EngineEvent` is operational telemetry for developers and content authors, emitted to a sink and
  never returned, localized, or guaranteed delivered.

The one invariant everything else follows from: **removing every event must leave replay
byte-identical.** `emit` returns `void`, so a kind cannot branch on whether a sink is attached or
what it did; the core never stamps a timestamp or draws a trace id inside resolution, leaving that
to the session-store boundary, which is the only layer that legitimately owns a clock. The
determinism harness enforces this directly — every golden fixture replays under a discarding
emitter and a recording one with byte-identical output.

Kinds may emit only names they declare under `kind.<kindId>.*`; the core's own `core.*` namespace
is reserved. Emitting an undeclared name, or a name outside that namespace, is a coding defect
that the engine construction step and the runtime path both reject in non-production builds. A
sink must not throw, and the core additionally isolates every `emit` call as defence in depth, so
a faulty sink cannot abort a resolution or change a game's outcome — attaching a sink is not
allowed to be able to do that.

Never include unresolved caller action ids, player-authored or campaign-narrative text, or
undeclared params in event data — an id that resolved to nothing is ordinary play, not a debugging
fact worth a stream a hosted operator might read without a redaction pass.

The session store adds its own `session.*` records for the work it does above the engine — a
branch's replay and its duration, a refused replay with its reason, a save's size, a load's
replay compatibility, and what a capture took — so an operator can see what a durable host costs
without reading game state. They are system-scoped, carry no seed or profile id, and never enter a
save or a fixture; a capture still replays silently and records only its own completion.

## Extensibility and ports

The practical test for a host port is exactly [Extensibility](/docs/engine/extensibility)'s rule:
**a host may supply anything that cannot change `serialize()` output.** If an implementation
could change what a fixture replays to, it does not belong as a host-supplied port at all — it is
inside the determinism boundary, and the determinism boundary is the trust boundary. Every port
below is an interface, supplied by value at one composition root, with a default that works, so
an embedder supplying nothing still gets a functioning engine.

- **`IdSource`** supplies `gameId` and `seed` — the two non-deterministic values that *are*
  written into the envelope. Its default is deliberately random; it is the one place in the
  platform where that is correct.
- **`RecordIdSource`** supplies session and save ids, which never enter `GameState` at all — they
  key host records, not replay state. It is a separate port from `IdSource` for exactly that
  reason, supplied on the session host rather than the engine host.
- **`SessionPersistence`** and **`ProfileStore`** cover durability, as already described in
  [Durability is a host adapter](#durability-is-a-host-adapter-and-the-store-is-not) — note that
  `SessionStore` itself is *not* a port; what a host replaces sits underneath it.
- **`Emitter`** is write-only and returns nothing, covered above.
- **`Clock`** is boundary-only — used for session-record timestamps and event stamping — and is
  deliberately absent from the engine host, so the pure engine has no route to the wall clock even
  through a supplied port.
- **`ExperimentSource`** resolves a variant above the session layer at creation time, described
  above under [Content packs](#content-packs-and-experiment-gates); only its narrowed assignment
  map crosses `SessionHost`, and a kind can never see or branch on one.
- **`__GAME_ENGINE_PRODUCTION__`** is not a port at all — it is a build-time flag a bundler
  substitutes, because a value supplied at construction cannot be tree-shaken. Node hosts define
  nothing and get the right answer from `NODE_ENV`; browser hosts must define it themselves or
  silently ship dev-mode emitter behavior.

Kinds and the closed `Condition` operator set are **not** open seams — a third-party kind would
put unreviewed code inside the determinism boundary, and both are named in
[Extensibility](/docs/engine/extensibility) as deliberately not a plugin system: no manifest, no
loader, no dynamic discovery. Adding a kind is engine work, reviewed like any other code, not a
runtime extension point. A new theme, scenario, or body of content is a campaign, not a new kind —
apply the "is it a kind?" test in [Architecture](/docs/engine/architecture) before proposing one.

## Failure handling checklist

- Return stable structured errors, never string-matchable exceptions.
- Reject content before freezing the registry; never expose a partial registry.
- On a rejected game action, persist nothing and append no action-log entry.
- On session write failure, never acknowledge success; retry only after store recovery.
- On host storage failure, surface `storage_failure` through the string table and keep playing —
  never leak an adapter's own exception type across the store boundary. Brand only a lost update
  as the classified conflict; it arrives as `concurrent_modification`, and the caller re-reads and
  retries rather than continuing blindly.
- On profile failure, preserve the successful game result and return a warning.
- On migration failure, retain the previous session/save untouched.
- On sink failure, preserve both the returned and the serialized game results.
- On an unknown or hidden action, reveal no information beyond `unknown_action`.
- On unsupported deferred behavior, reject or exclude it rather than selecting plausible semantics
  on its behalf.

## Verification before handing off a change

Run the checks appropriate to what changed:

```powershell
./build/Test-Documentation.ps1
Set-Location src/engine
npm run typecheck
npm run lint
npm test
Set-Location ../..
git diff --check
git status --short --branch
```

For documentation routes and heading anchors, also run the production Docusaurus build when
Docker and the generated `docs.ps1` are available. The development server is not the route/link
gate.

For engine behavior, add or update the narrow unit test, a same-build deterministic fixture when
serialization should remain stable, and a release replay fixture when the behavior is part of a
published campaign's stable outcome.

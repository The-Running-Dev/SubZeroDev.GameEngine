# Design

> Canonical agent-kit design for SubZeroDev.GameEngine. The marked blocks below are the single
> source for the generated design-oriented pages under `docs/docs/engine/`.

## Data model

Owned by [Architecture](#architecture), with detailed cross-cutting models in
[Observability](#observability--logging-and-tracing), [Replay](#replay--the-regression-oracle),
[Session Capture](#session-capture--turning-a-played-session-into-a-fixture),
[Content Packs](#content-packs--resolution-and-identity),
[Content Epochs](#content-epochs--live-content-without-a-reload),
[Documentation Front Door](#documentation-front-door--map-journey-and-bounded-topics) (the capability
file and partitioned pages), and
[Local MCP Server](#local-mcp-server--stdio-host-and-local-directory) (the data directory).

## Module boundaries

Owned by [Architecture](#architecture), [Extensibility](#extensibility--ports-and-seams),
[Clients](#clients--the-contract),
[Playable Web Demo](#playable-web-demo--browser-client-and-static-delivery),
[Game Interface](#game-interface--absurd-adventure-stage-and-dashboard),
[Platform Static Host](#platform-static-host--container-delivery-without-a-hosted-engine),
[Content Epochs](#content-epochs--live-content-without-a-reload),
[Documentation Front Door](#documentation-front-door--map-journey-and-bounded-topics), and
[Local MCP Server](#local-mcp-server--stdio-host-and-local-directory).

## Control flow

Owned by [Architecture](#architecture), with operational paths specified by the linked
cross-cutting design blocks below; the stdio host's startup sequence is in
[Local MCP Server](#local-mcp-server--stdio-host-and-local-directory).

## Distribution

The engine is an in-process library. Delivery of the built artifact is owned by
[Platform Static Host](#platform-static-host--container-delivery-without-a-hosted-engine); what a
multi-instance host must guarantee about content is owned by
[Content Epochs](#content-epochs--live-content-without-a-reload). The one executable the package
ships, `game-engine mcp`, and the Node-only graph behind it are owned by
[Local MCP Server](#local-mcp-server--stdio-host-and-local-directory).

## Failure modes

Owned by the boundary-specific sections in Observability, Extensibility, Replay, Session
Capture, Clients, Playable Web Demo, Game Interface, Platform Static Host, Content Packs,
Content Epochs, Documentation Front Door, and Local MCP Server.
Exact error vocabulary belongs to `20-contract.md`.

## Concurrency and ordering

Owned by Architecture and the relevant cross-cutting design blocks; adoption's ordering against
commands and publication is in [Content Epochs](#content-epochs--live-content-without-a-reload);
one writer per local data directory is in
[Local MCP Server](#local-mcp-server--stdio-host-and-local-directory).
Kind-specific ordering belongs to `20-contract.md`.

## Alternatives considered

Recorded in the decision callouts throughout Architecture and the cross-cutting design blocks.

## Open questions

The canonical decision and open-item register is `90-decisions.md`; unresolved behavior is not
filled in here.

<!-- human-doc:start path="engine/02-architecture.md" -->
---
---

# Architecture

**Document status:** Revision 1 — architecture settled; content model written (§4 →
[`03-story-graph-kind.md`](03-story-graph-kind.md))

**Project stage:** Design

> **Scope of this document**
>
> Every settled architectural decision, with the reasoning. This is the contract the
> content model and the API are built against.
>
> - Why the platform exists: [`01-vision.md`](01-vision.md)
> - **These decisions turned into buildable types:** [`04-core.md`](04-core.md)
>   (the Kind interface, the `GameState` envelope, the API, session store, projection,
>   validation, MCP schemas)
> - The flagship kind's content types: [`03-story-graph-kind.md`](03-story-graph-kind.md)
> - The engine specification this one was **derived from**:
>   `games/04-engine-specification.md` — provenance rather than authority; see
>   [`04-core.md`](04-core.md), *Reused, not re-derived*

This document reuses, by design, large parts of the Life in the Fast Lane engine
specification. Where it says "carried over from the simulation kind," the mechanism is
already specified there and is not re-derived here — it is core every kind shares.

---

## 1. The Three Layers

```text
          ┌─────────────────────────────────────────────┐
Clients   │ web · mobile · CLI · Discord · chat · MCP    │  presentation only
          └───────────────────────┬─────────────────────┘
                                  │  one API, one MCP surface
          ┌───────────────────────▼─────────────────────┐
Kinds     │ story-graph  │  simulation   │  world-graph   │  engine-owned logic
          │ (nodes,      │  (weekly tick,│  (space, ticks,│
          │  choices)    │   needs)      │   agents)      │
          └───────────────────────┬─────────────────────┘
                                  │
          ┌───────────────────────▼─────────────────────┐
Core      │ session state · seeded RNG · projection ·    │  game-agnostic core
          │ conditions · save/migration · registry · API │
          └─────────────────────────────────────────────┘
```

- **Clients** present state and submit choices. No game logic, ever.
- **Kinds** are game-logic modules written as reviewed engine code. Each defines how
  one category of game plays: what a "turn" is, what state it needs, how it advances.
- **The core** is everything neither client-specific nor kind-specific.

A **campaign** is a *kind identifier plus data conforming to that kind's schema.*
Publishing a new campaign of an existing kind requires no engine change and is what AI
authoring produces. A new *kind* is an engine feature, added deliberately.

> **Decision (N2, campaign-definition, kind-boundary).** The source specification's
> "engine = story engine, campaign = story nodes" could not host a simulation. Making
> the engine a *core* and a game a *kind + data* is what lets one platform run
> both a branching story and a weekly-tick life sim behind one API. The alternative —
> a single universal rules DSL expressive enough for both — means building a
> programming language, which is where narrative engines die. The other alternative —
> downloadable code kinds — puts arbitrary code inside a hosted deterministic engine,
> a security and reproducibility hazard. Engine-owned kinds draw the clean line:
> **kind = code (engine-owned), campaign = data (author-owned).**

---

## 1a. Is It a Kind? The Test

§1 says a new kind is "an engine feature, added deliberately" but does not say how to tell
one from a campaign. That question has now been asked three times — for `simulation`, for
`world-graph`, and implicitly every time a plugin mechanism is proposed — and
answered each time from memory. It is the **first** question any new game raises, so it is
written down here as a procedure.

**The test:**

> A kind exists only when its `advance` **cannot be expressed as validated data over an
> existing kind.**

Ask in order; stop at the first yes:

1. **Can an existing kind's `advance` run it with different campaign data?** → It is a
   **campaign**. This is the common case and the one §4a calls the volume play.
2. **Can it run with different data plus content types that kind already interprets?** →
   Still a **campaign**, possibly one that extends that kind's content schema.
3. **Does it need new code inside `advance`, such that putting that code behind a
   data-driven switch would amount to building a programming language?** → It is a **kind**.

### Three things that never qualify

| Not a reason | Why |
|---|---|
| **Richer or larger state** | `kindState` is `unknown` to the core ([`04-core.md`](04-core.md) §2). The core does not read it, so its size and shape cost the core nothing. If state richness qualified, any campaign with more variables would be a new kind |
| **A different turn *quantum*** | `end_week` and `advance_ticks n` differ by a parameter, not a model. Both are *mutate pending configuration, then resolve a block of simulated time* |
| **A different setting, theme, or locale** | That is precisely what a campaign and a culture pack are for (§4a) |

### What it costs, so the test is worth applying

A kind is a `KindId` widening, a full `Kind` implementation (04 §3), its own reason codes,
event namespace, validator, projection and `outcome` — and because kinds are engine-owned
(N2), **every new kind is an engine release.** A campaign is none of that.

### Worked applications

| Candidate | Verdict | By which step |
|---|---|---|
| Bulgaria adventure | Campaign | 1 — story-graph's `advance` runs it as data |
| Life in the Fast Lane | Kind (`simulation`) | 3 — a weekly resolution pipeline over needs, jobs and events is not expressible as story-graph data |
| Bulgaria culture pack | Campaign | 1 — same kind, replaced strings and campaigns (§4a) |
| Resort management | Kind (`world-graph`) | 3 — A\* pathfinding and guest utility scoring are code; a data-driven switch over them is the DSL N2 rejected ([`12-world-graph-kind.md`](12-world-graph-kind.md) §2) |
| Mountain hotel, theme park, festival ground | **Campaign** | 1 — `world-graph`'s `advance` runs all of them as data. This is the row that pays for the test |
| Hollow Moon's journey (`hollow-moon`, S181–S182, S189–S190) | Campaign | 2 — travel, equipment, items and gold are variables and choices; the three things story-graph lacked became content types it interprets: declared choice parameters (S178), branch nodes (S179) and host results (S184). A save made before the engine owned the journey imports as one more host result (S182) |

> **Why the last row matters most.** The resort draft proposed a kind by listing spatial
> maps, hundreds of agents, queues and pathfinding — all *state*, which step 1's table
> disqualifies. It reached the right answer for a reason that would also have licensed a
> kind per resort theme. The test separates the two: one new kind, then every hotel, park
> and nightclub after it is data.

---

## 2. Session Model

The engine core is a **pure function**, identical in discipline to the simulation
kind's §11.3:

```text
advance(state, action) → new state
```

It never mutates caller state and holds no session itself. **Sessions live in a thin
store above the engine**, keyed by id: the store holds the serialized state blob, hands
it to the engine on each call, and persists what comes back.

```text
client ──{ sessionId, choice }──▶ session store ──{ state, action }──▶ engine (pure)
client ◀──── scene + visible state ──── session store ◀──── new state ─────┘
```

> **Decision (N3).** The source specification's "Create/Resume Session" language
> implies server-held sessions; the simulation kind's engine is a pure function. Both
> are satisfied by keeping the **core pure** and making sessions a **store concern**.
> The client never holds authoritative state (it holds a `sessionId`), which preserves
> "the engine owns the truth." A stateless variant — the client carries the state blob
> and passes it back each call — was rejected: it hands authoritative state to the
> client and makes resume-on-another-device and AI clients awkward. A stateful engine
> object was rejected for the reasons already litigated in the simulation kind's §11.3
> (loses replay, comparison, testability).

**Consequence for the API.** Every operation takes a `sessionId`. The engine's purity
means a session is fully reconstructable from `{ campaignId, campaignVersion, seed,
action log }` — the determinism harness (§8) depends on this.

---

## 3. State and Variables

### 3.1 Two State Shapes, by Kind

- The **simulation kind** carries structured, fully-typed state (`ActorState`,
  `WorldState`, …) — already specified.
- The **story-graph kind** carries a **typed variable schema declared by the
  campaign**, plus the shared subsystems in §6.

### 3.2 Story-Graph Variables Are Fully Typed

Every variable a story-graph campaign uses is declared up front with a name, a type,
and an initial value. A consequence that writes an undeclared or mistyped variable is
a **load-time error**. Reading an undeclared variable is a load-time error.

> **Decision (N6).** A loose variable bag (the Twine/Ink default) reintroduces exactly
> the bug the simulation kind removed in its §10.4: a typo creates a silent ghost
> variable, and nothing can check that a consequence references a real one. A
> middle option — declared-but-untyped variables, catching typos without type
> checking — was on the table and rejected in favour of **full typing**. The value is
> load-time rejection of an entire class of content bug, at the cost of authors
> declaring variables before use.

```typescript
// illustrative — full types land in 03-story-graph-kind.md
interface VariableSchema {
  [name: string]: {
    type: "bool" | "int" | "enum";   // `string` was dropped — 03 §2
    initial: boolean | number | string;
    values?: string[];        // for enum
    visible?: boolean;        // surfaced as a player stat — see §6.2
  };
}
```

Consequences mutate variables through **typed operations** (`set`, `increment`,
`decrement` on ints; `set` on bool/enum), never through arbitrary string paths. This
is the audit-record discipline from the simulation kind's §10.4, carried over.

---

## 4. The Story-Graph Kind: One Content Type

The story-graph kind has a **single content type — the node.** A node is a scene:
display text plus a set of choices. A choice may be gated by requirements and carries
consequences, one of which is the transition to the next node.

> **Decision (N7).** The source specification listed *story nodes*, *events*, and
> *random events* as three separate kinds of content and never distinguished them.
> They collapse into one:
> - A **random event** is a node whose transition is a **seeded random pick** from a
>   weighted set — the only place randomness enters the story-graph kind.
> - An **event** not reached by a player choice is a node entered by a consequence's
>   `goto`.
>
> Condition-triggered *interrupt* events (the simulation kind's model, where something
> fires regardless of the current node) were deliberately **not** included in v1. They
> drag in the deferred-response / pending-interrupt machinery the simulation kind
> needed, which is heavy for a flagship. The door is left open to add them as a later
> kind feature if a campaign proves it needs them.

The full node / choice / requirement / consequence / ending types are specified in
[`03-story-graph-kind.md`](03-story-graph-kind.md). They reuse the simulation kind's
`Condition` tree (§13.1 there) for requirements verbatim.

---

## 4a. Content Packs and Culture Packs

A campaign is data within a kind (§1). Some of that data is the game's *setting* — its
jobs, places, events, characters, prices, and the language and voice it speaks in. A
**content pack** is a bundle of that setting data. A **culture pack** is a content pack
that reskins and relocalizes a campaign wholesale: same mechanics, different world.

This is the customization the project set out to support — *expand or reskin the
environment without touching the engine* — and the machinery already exists in the
simulation kind:

- **Content registry + pack manifest** (`games/04-engine-specification.md` §4.1–4.2) — a game loads a resolved set of content packs; the engine never reads files or recompiles.
- **Localization as string tables** (`games/04-engine-specification.md` §2.4) — every player-facing string is a key; a language is a string-table swap.
- **Swappable narrator voice** (`games/02-narrative-voice.md`) — the voice lives entirely in the string table, so a culture pack changes tone by changing content, not code.

So **Jones-in-Bulgaria is a simulation-kind culture pack**: Life in the Fast Lane's
mechanics unchanged, with Bulgarian jobs, bureaucratic events, inheritance disputes,
prices, and a Bulgarian-inflected narrator swapped in. No engine change, no new kind —
exactly the "culture pack for the game" the project envisioned.

> **Why this matters to the platform.** Culture packs are the volume play: one kind,
> many settings. The simulation kind can host Jones-in-Bulgaria, Jones-in-Corporate,
> Jones-in-Startup — each a content pack, none an engine change. This is also what a
> hosted service ([`neaas-platform-vision.md`](https://github.com/The-Running-Dev/SubZeroDev.Platform)) would sell:
> creators author packs, the engine runs them.
>
> A culture pack is distinct from a **new kind** (engine code, §1) and from a
> **story-graph campaign** (different kind, different game). The two games in
> `games/` show the split: the Bulgaria culture pack
> belongs to Life in the Fast Lane (simulation), the
> Bulgaria adventure is a separate story-graph game.
> They share only the source scenes (`bulgaria.md`).

Content and culture packs are validated identically to any other content (§9): the
engine does not care whether a pack was hand-authored, AI-authored, or community-
submitted — it validates the data against the kind's schema either way.

---

## 5. Determinism and Randomness

Each kind **declares its own determinism contract**; the core provides the
machinery.

- The **story-graph kind** is trivially deterministic — a choice leads to a fixed node
  — *except* at random-transition nodes, which draw from the core's **seeded
  PRNG** (PCG32 with named substreams, carried over from the simulation kind's §3).
- The **simulation kind** uses the full seeded apparatus already specified.

> **Decision (N5).** The source specification listed "deterministic engine" and
> "random events" together without reconciling them. The reconciliation: randomness is
> *core-provided and seeded*, and *each kind decides how much of it to use.* A
> story graph with no random-transition nodes needs no RNG at all and replays
> identically from its choice log; one with random transitions replays identically
> from seed + choice log. Either way, determinism is a testable property, not a claim.

`Math.random` and non-bit-stable transcendental math are banned in all resolution
paths, per the simulation kind's §2.1. This is core law, not per-kind.

---

## 6. Shared Subsystems in the Story-Graph Kind

The source specification listed achievements, statistics, relationships and time in
its engine responsibilities, save format, or API, but modeled none of them. All four
are **in scope for the story-graph kind v1** (N12), specified as follows.

### 6.1 Achievements

Ported from the simulation kind's achievement model. A campaign declares achievements
as **conditions over its variables**; the core evaluates them and unlocks each
exactly once. The Bulgarian ending "It Builds Character" is one such achievement.

Whether achievements are game-scoped or persist across a player profile follows the
simulation kind's resolution (profile-scoped, written outside authoritative game
state so they never affect determinism).

### 6.2 Player Statistics

**Not a separate system.** A statistic is a campaign variable marked `visible: true`
in the schema (§3.2). The v1 UI's "Player Stats" panel renders exactly those. This is
the cheapest possible way to honour the requirement — one flag on the variable
schema, no new machinery.

### 6.3 Relationships

A story-graph campaign that wants relationships declares them as **typed variables**
(e.g. an int per NPC), the same as any other state. The engine does not impose the
simulation kind's four-dimensional relationship model on story-graph campaigns —
that model is available in the simulation kind for games that need it, but for a
branching narrative a single tracked number per character is usually enough, and the
typed-variable mechanism already covers it. No dedicated relationship type is added to
the story-graph kind.

> **⚑ Judgement call.** N12 put relationships in scope, but the source content uses
> them only as flavour, never mechanically. Rather than port the simulation kind's
> heavy `RelationshipState`, relationships are expressed through the variable schema
> that already exists. If a story-graph campaign later needs affinity/trust/respect
> as distinct axes, that is a handful of declared int variables, not an engine change.

### 6.4 Time

Story-graph time is a **turn counter**, not a clock. The kind increments a
built-in `turn` value on each node transition, readable in requirements and
consequences like any variable. (It is kind-owned rather than core-owned because a
"turn" means something different per kind — a node transition here, a week in the
simulation kind — and because it lives inside the opaque `kindState`;
[`03-story-graph-kind.md`](03-story-graph-kind.md) §8.1.) The clock references in the Bulgarian content
("08:03", "opened at 08:00") are **scene text, not mechanics** — a campaign that wants
a mechanical clock declares an int variable and advances it in consequences.

> **⚑ Judgement call.** N12 put time in scope. The lightest honest model is a monotonic
> turn counter the core maintains; anything richer (an in-fiction clock, a
> calendar) is campaign-authored on top of a variable. The simulation kind's weekly
> calendar is a *kind* feature and does not belong in the story-graph core.

---

## 7. Projection and Hidden State

Carried over wholesale from the simulation kind's §6. Clients receive a **projection**
of state, not the state itself — variables marked hidden (event cooldowns, unrevealed
flags, achievement progress, the seed) never appear in what a client or AI agent can
read. The visible-stat marker (§6.2) is the story-graph kind's use of this boundary:
`visible: true` variables are in the projection, everything else is not.

> **Decision (N11).** The source specification stored "flags" and "variables" but never
> said which are visible. Without an enforced projection, hidden narrative state (a
> secret the player hasn't uncovered, a flag tracking a future twist) leaks to any
> client that renders what it's given. The simulation kind already solved this with a
> typed projection; the story-graph kind uses the same machinery.

---

## 8. Save, Versioning, and Migration

Carried over from the simulation kind's §16, with one story-graph-specific hazard made
explicit.

A save contains everything needed to reproduce the session: campaign id, **campaign
version**, seed, variable state, the shared subsystems, the visible/hidden split, and
the action log.

> **Decision (N9).** The source specification stored "campaign version" in the save but
> never noticed the problem it implies: **a republished campaign can orphan existing
> saves.** If a node a save is sitting on is deleted or renamed in a new campaign
> version, the save points at nothing. This is the simulation kind's migration problem
> in narrative clothing, and it gets the same answer: a save records the campaign
> version it was made under; loading it against a *different* version runs migration,
> which must map old node ids forward or fail loudly rather than silently stranding the
> player. A migrated save is marked not-replay-compatible, exactly as in the simulation
> kind's §16.2.

**Determinism harness.** A story-graph campaign plus a seed plus a choice log
reproduces a session byte-for-byte — the golden-master + property-test harness from the
simulation kind's §18.4 applies unchanged. This is the concrete meaning of
"deterministic" for this kind.

---

## 9. AI Authoring Boundary

The source specification's AI-authoring section said "the engine always validates the
final result" without saying what that means. The kind-boundary decision makes it
precise:

**AI authors campaigns (data), never kinds (code).** An AI expands scenes, generates
choices, drafts NPCs and dialogue, rewrites tone, translates — all producing content
that conforms to a kind's schema. The engine then **validates that content against the
schema** exactly as it validates hand-authored content: tiered validation, carried
over from the simulation kind's §4.3.

- **Tier 1 (load-time, hard fail):** every node id referenced by a choice or `goto`
  exists; every variable read or written is declared; every requirement and consequence
  path resolves; no duplicate ids; string/localization keys present.
- **Tier 2 (load-time, warning):** unreachable nodes ("dead branches" — the source
  specification's "detect dead branches" is exactly this), cycles where a cycle is
  unexpected.
- **Tier 3 (simulation-time):** unwinnable campaigns, choices no reachable state can
  satisfy — found by running the campaign, not by reading it.

> **Decision (N10).** "The engine validates" is not a safety property until you say
> what validation *is*. It is schema conformance plus reachability, tiered by what is
> statically decidable — the same discipline the simulation kind arrived at. AI never
> routes around it, because AI output is data and all data is validated identically,
> whatever produced it.

### 9.1 Campaign-Shape Builders Are Tooling, Not a Fourth Layer

The same reasoning covers a second producer of content, and the layer model reads as though it
does not exist: a **campaign-shape builder** — a parameterized function that takes a
campaign's authored prose, choices and endings and emits the repetitive graph topology around
them. `adventure-builder.ts` is the built one, and eight of the nine shipped story-graph
campaigns are constructed through it. `what-would-lucifer-do-engineers-cut` is not — it is
written out longhand, as is the Tier 3 reachability fixture (§9.2). That is the third bullet
below happening in fact rather than in principle, and it is why the bullet is worth keeping.

It is not a layer between kinds and campaigns:

- **It runs before the engine does.** Its output is an ordinary campaign source, built and
  validated through the same registry path as a hand-written one. The engine has no idea one
  was involved, and nothing in `serialize()` records it.
- **It is data-producing, so N10 already governs it.** A builder that emits an unreachable
  node fails Tier 2 exactly as a human who wrote one would. It buys no exemption, which is
  the same argument that lets AI author content at all.
- **A campaign is free not to use one.** This matters more than it sounds: the moment a
  shared shape becomes the only way a campaign is expressed, the shape is a content schema
  and belongs in the kind contract instead. The test is whether a campaign needing a
  different topology can simply be written out longhand. It can, and one that needs to,
  should.

The cost of *not* saying this is a reader inferring from a shelf of identically-shaped
campaigns that the shape is required. It is a convenience, and the day it stops being
convenient is the day to stop using it, not to generalize it.

### 9.2 Authoring-Time Checks Are Tooling Too

The same reasoning covers a second kind of tool, one that consumes content rather than
producing it: the **Tier 3 reachability check** ([`04-core.md`](04-core.md) §11), shipped as
`npm run validate-campaign` in the engine package. It answers what Tier 1 and Tier 2 cannot
— can any sequence of choices reach this ending, and can any reachable state satisfy this
choice's requirements — by searching the state space rather than reading the definitions.

It is tooling by the same three tests §9.1 applies:

- **It runs outside the engine, not before it.** It imports the kind's own settle, condition
  and achievement logic so its answers match real play, but nothing in the registry path
  imports *it*. A campaign loads, plays and serializes identically whether or not it has ever
  been checked.
- **It is a check, so it changes nothing.** It emits a report, not content. There is no
  output for validation to police and no trace in `serialize()`.
- **It lives outside `src/`**, alongside the demo CLI, which is what puts it outside the
  determinism guard's scope — deliberately, because a state-space search is free to use
  ordinary collections and iteration that shipped engine code is not.

Why say so rather than leave it as a script: a checker that reports "no unreachable endings"
is easy to read as a *property of the campaign*, and it is not. It is a property of what the
search explored. The check is bounded, it says so when a bound was hit, and
[`04-core.md`](04-core.md) §11 makes "bounded means not proven" the contractual half. Naming
it here is what keeps the boundary visible — an authoring aid, not a fourth validation tier
that content must pass.

---

## 10. The API and MCP Surface

One API serves every client and every kind. The source specification's operation list,
made concrete and session-keyed (§2):

| Operation | Notes |
|---|---|
| `listCampaigns` | Available campaigns, each tagged with its kind |
| `createSession` | `{ campaignId, seed? }` → `sessionId` |
| `resumeSession` | `{ sessionId }` → current scene + visible state |
| `getScene` | Current node's text and available (requirement-filtered) choices |
| `getView` | The **projection** (§7), never raw state |
| `submitAction` | `{ sessionId, actionId }` → new scene + visible state; for this kind an `actionId` *is* a choice id |
| `saveGame` / `loadGame` | Serialize / restore, version-stamped (§8) |

The names are the `SessionStore` surface as typed in [`04-core.md`](04-core.md) §7 —
kind-agnostic on purpose, since the same operations serve the simulation kind.

The **MCP server exposes these same operations as tools** (`start_game`,
`continue_game`, `choose`, `get_scene`, `get_state`, `save_game`, `load_game`,
`list_campaigns`). There is no AI-specific game path: an MCP agent and a browser both
call `submitAction`, both receive a projection, both play the identical game.

> **Decision.** The source specification already had this right — MCP as a first-class
> client, no special AI version. Making it *literally the same operations* rather than
> a parallel tool set is what guarantees it stays true. The kind is invisible at this
> surface: a client calls `getScene` whether the underlying campaign is a story graph
> or a simulation; each kind renders its current situation into the same scene shape.

---

## 11. What Is Settled, What Is Next

**Settled (this document):** the three-layer model; kinds as engine code; campaigns as
data; the pure-core / server-session split; typed variables; the single-node-type
story-graph model; determinism and seeded RNG; the four shared subsystems; projection;
save/versioning/migration; the AI-authoring boundary; the unified API/MCP surface.

**Delivered — [`03-story-graph-kind.md`](03-story-graph-kind.md)** (the concrete content
types: Node, Choice, Requirement reusing the simulation kind's `Condition` tree,
Consequence, Ending, VariableSchema, AchievementDefinition, and the seeded
random-transition node) **and [`04-core.md`](04-core.md)** (those decisions as platform
types). With both, the Bulgaria make-your-own-adventure can be authored as real,
validated content rather than mood text — a minimal slice of it is the MVP
([`MVP.md`](MVP.md)). The separate Bulgaria culture pack, which belongs to
Life in the Fast Lane, needs no new deliverable — it
is a content pack over the existing simulation kind (§4a).

**Next — build it.** The ordered task list is [`TODO.md`](TODO.md); what is still
unsettled is [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md).

**Deferred — [`neaas-platform-vision.md`](https://github.com/The-Running-Dev/SubZeroDev.Platform):** hosting,
accounts, billing, cloud sync, analytics, multiplayer, white-label.

---

## 12. Relationship to Life in the Fast Lane

Life in the Fast Lane, specified in full under `games/`, is
**the flagship campaign of the `simulation` kind.** Its engine specification (`games/
04-engine-specification.md`) is, in this platform's terms, *the simulation kind plus
its core contributions.* Much of what this document calls "the core" was
first designed there: the projection boundary, the condition DSL, seeded RNG
substreams, tiered content validation, the determinism harness, reason codes,
localization, save/migration.

> **Project split.** This repo (**SubZeroDev.GameEngine**) is the **Game Engine** —
> both its **source** (`src/engine/`, described at
> [Engine Package](/docs/guide/engine-package)) and its **specs** (a Docusaurus site under
> `docs/docs/engine/`). The **games** (Life in the Fast Lane, the Bulgaria adventure) live
> in [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife), and
> Sun Trap — the `world-graph` game — in
> [SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap); the
> **hosting / NEaaS** layer in
> [SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform). References
> to `games/…` throughout these docs point to SubZeroDev.GameOfLife specifically.
## 13. Published Narrative Content Ownership

Published narrative content has one canonical owner:
[SubZeroDev.Adventures.Content](https://github.com/The-Running-Dev/SubZeroDev.Adventures.Content).
It authors TypeScript campaign sources, builds portable JSON, and publishes the manifest that
hosts fetch. The engine remains the authority for deterministic mechanics, kinds, validation,
portable hydration, and the author-time primitives exposed through
`@the-running-dev/game-engine/authoring`.

The package root is for runtime hosts. The `/authoring` subpath is explicitly for a content
repository and includes source builders, portable export/digest APIs, and replay helpers.
A host that captures sessions needs no subpath: `ReplayFixture`, its submission types, and the
record-sink types are root exports too (20-contract §19, S140). Published campaign builders are not package-root API. The one data subpath, `/campaigns/hollow-moon.campaign.json`, is the Hollow Moon pilot's portable file, not code (S183). A frozen Bureaucracy campaign may remain
inside the engine as story-graph regression evidence only; it is not a publication source.

The former in-repository `/play/` route and its campaign artifact directory are superseded:
Adventures is the browser host now, consuming the deployed Content feed rather than
Engine-generated campaign files. `/play/` and its campaign artifact directory were removed from
the repository by the breaking ownership release, 0.9.0 (design/30-slices.md, W74c); the package
is at 0.10.0 and neither remains.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/05-observability.md" -->
---
sidebar_label: Observability
---

# Observability — Logging and Tracing

**Document status:** Revision 1 — new contract, MVP scope

**Reading order:** after [`04-core.md`](04-core.md), which owns the types this extends.
The `GameState` envelope (04 §2), `KindContext` (04 §3.1), the session store (04 §7) and
the determinism harness (04 §14) are all assumed.

> **Scope of this document**
>
> How the engine reports **what it is doing** — the operational event channel, the rules
> that keep it from breaking determinism, the sinks it writes to, and where tracing
> attaches.
>
> It does **not** cover `StateChange` or `OutcomeMessage` ([`04-core.md`](04-core.md)
> §12). Those are domain records shown to players and authors; §1 below draws the line
> and explains why it matters.

---

## 1. Two Channels, Deliberately Separate

The engine already had a way of saying what happened before this document existed. Adding
a second one is only safe if the split is stated outright, because the two look alike and
the cost of conflating them is a core that quietly depends on its own logs.

| | Domain records | Operational events |
|---|---|---|
| Types | `StateChange`, `OutcomeMessage` (04 §12) | `EngineEvent` (§3) |
| Audience | Players and content authors | Developers and operators |
| Delivery | Returned in `AdvanceResult` | Emitted to a sink (§4) |
| Localized | Yes — `LocKey` into the string tables | **Never** — keys and ids only (§3.2) |
| Part of the result | Yes | **No** — see §2 |
| May be dropped | No | **Yes, always, with no behavioural difference** |

> **Why not extend `StateChange` instead.** It is the obvious move and it is wrong.
> `StateChange` is an audit record emitted by typed reducers (04 §12) — it carries a
> `visible` flag because a client may show it, and a `reason: ReasonCode` because the
> player is owed an explanation. Operational events answer a different question, for a
> different reader, at a volume no player should ever see. Merging them would put
> debug-level detail behind a `visible: false` flag inside the returned result, which
> means it is inside the value the session store persists and the projection filters —
> exactly the coupling §2 exists to prevent.

**The duplication rule.** An operational event must not carry information the envelope,
`AdvanceResult`, or the action log already own. It may carry *references* to them —
`gameId`, `seq`, a `ReasonCode`, a node id — but a log record is never the place a fact
first appears. If something matters to the game, it belongs in state or in the result; if
it only matters to whoever is debugging, it belongs here.

---

## 2. The Determinism Rule

There is exactly one invariant, and everything else in this document follows from it:

> **Removing every event changes nothing.** For any game, replaying `{seed, actionLog}`
> with a sink that records and with a sink that discards must produce byte-identical
> `serialize()` output, an identical `AdvanceResult`, and an identical action log.

This is the property that lets the core log at all. It is enforced three ways.

**`emit` returns `void`.** There is no channel back. A kind cannot branch on whether a
sink is attached, what it did with an event, or whether it succeeded, because none of
those facts are expressible in the type. This is deliberate and load-bearing — a return
value here would make logging an input to the simulation.

**No clock, no randomness, no allocation of identity.** The core never stamps a
timestamp, never draws a trace id, never calls `Date.now`. The determinism guard in
`src/engine/eslint.config.js` ([Engine Package](/docs/guide/engine-package)) already bans
the first and third; this document adds no
exception, and every field that conventionally needs a clock or an RNG is supplied at the
boundary instead (§6). This follows the line 04 §2 already drew for the envelope and 04
§7 drew for the session record — observability does not get a special case.

**The harness asserts it.** The determinism harness (04 §14) gains a sink-independence
check: every golden fixture runs twice, once with `nullEmitter` and once with
`recordingEmitter`, and the two `serialize()` outputs must be identical bytes (§12).

> **On `advance` being "pure".** 04 §3 documents `advance` as pure — *same
> `(state, action, params, ctx)` → same result*. Emitting is a side effect, and pretending
> otherwise would be dishonest. The precise claim is narrower and still strong: `advance`
> is pure **with respect to its return value and to state**. It has one write-only side
> channel whose observable effect on the game is nil by construction (`void` return) and
> by test (§12). That is the same bargain the RNG handle strikes in 04 §3.1 — a handle is
> supplied, used, and discarded, and the state carries nothing of it.

---

## 3. The Event

```typescript
type Severity = "trace" | "debug" | "info" | "warn" | "error";

type EventName = string;         // dotted, namespaced, stable; additive, never renamed

type EventScope = "game" | "system";

interface EngineEventBase {
  readonly name: EventName;      // "core.action.rejected" — §3.1
  readonly severity: Severity;   // fixed per name, not per call site — §7
  readonly ordinal: number;      // 0-based, monotonic within this resolution — §5
  readonly reason?: ReasonCode;  // when the event corresponds to a rejection or outcome
  readonly data?: EventData;     // structured detail — §3.2
}

/** Emitted while resolving a specific game. */
interface GameEvent extends EngineEventBase {
  readonly scope: "game";
  readonly gameId: string;       // from the envelope (04 §2)
  readonly seq: number;          // the action sequence this resolution belongs to
  readonly kindId?: KindId;      // set on kind-emitted events (§9)
}

/** Emitted where no game exists, or where the input claiming to be one is untrusted. */
interface SystemEvent extends EngineEventBase {
  readonly scope: "system";
}

type EngineEvent = GameEvent | SystemEvent;

type EventData = Readonly<Record<string, string | number | boolean>>;
```

Every field is derivable from state and the resolution in progress. Nothing here requires
a clock, an RNG draw, or ambient process state, which is what makes the whole record
reproducible (§5).

> **Why the scope split rather than optional `gameId`.** Two of the core events in §8
> genuinely have no game to name. `core.validation.completed` runs at registry
> construction, before any game exists; `core.deserialize.rejected` fires on an envelope
> the engine has just refused to trust, so reading a `gameId` out of it would be
> propagating exactly the field it declined to accept. Making `gameId` merely optional
> would leave both cases legal *and* undistinguished, so a consumer could not tell "no
> game" from "forgot to set it". A discriminated union makes each case say which it is,
> and makes `event.scope === "game"` the guard that gives a consumer `gameId` and `seq`.

### 3.1 Naming and Namespaces

Event names are dotted, lowercase, and namespaced by owner. The namespace rule mirrors the
reserved `core.reason.*` discipline in 04 §12, and exists for the same reason — so a name
cannot collide and a reader always knows who emitted it.

| Prefix | Owner | Example |
|---|---|---|
| `core.*` | The core. **Reserved** — a kind may not emit into it | `core.action.rejected` |
| `kind.<kindId>.*` | That kind, and only that kind | `kind.story-graph.settle.step` |
| `session.*` | The session store, above the pure engine (04 §7); the records are in §8.1 | `session.save.written` |
| `client.*` | Clients and the MCP adapter (04 §13) | `client.mcp.tool.called` |

Names are **additive and never renamed**, on the same reasoning as reason codes (04 §12):
dashboards, alerts, and saved queries reference them, and a rename silently breaks every
consumer. A name that turns out wrong is superseded by a new one and the old one retired
in a documented step, never repointed.

### 3.2 What `data` May Carry

`data` values are primitives — `string | number | boolean`. Three rules govern content:

- **Ids and keys, never rendered prose.** An event referencing a message carries its
  `LocKey`, not the resolved string. Logs stay locale-independent and a log line cannot
  drift from what the player actually saw.
- **No player-authored text.** Nothing typed by a player and nothing interpolated from
  campaign narrative. This keeps the stream safe to ship to a hosted operator without a
  redaction pass — a property that is far cheaper to preserve than to retrofit.
- **No secrets from the projection boundary.** Hidden variables (04 §9) may appear in
  `trace`/`debug` events, which is the point of them, but a sink carrying those must never
  be wired to a client-visible surface. §10 makes that a sink-selection rule rather than a
  per-event judgement call.

---

## 4. The Emitter

```typescript
interface Emitter {
  /** Record one event. Never throws. Returns nothing, by design (§2). */
  emit(event: EngineEvent): void;
}

/** The default. Discards everything; the engine behaves identically with it. */
declare const nullEmitter: Emitter;
```

**Where it comes from.** The engine is constructed with one. It is supplied on the
composition root — `createEngine(host: EngineHost): Engine`, declared in
[`06-extensibility.md`](06-extensibility.md) §4 — and defaults to `nullEmitter`, so
observability is opt-in and an embedder that wants none pays nothing:

```typescript
interface EngineHost {
  // …existing members (06 §4)…
  readonly emitter?: Emitter;   // defaults to nullEmitter
}
```

**How a kind reaches it.** `KindContext` (04 §3.1) gains one field:

```typescript
interface KindContext {
  // …existing members (04 §3.1)…
  readonly emit: ResolutionEmitter;     // this document — per-resolution, discarded after
}

interface ResolutionEmitter {
  /** `gameId`, `seq` and `ordinal` are supplied by the core; the caller gives the rest. */
  emit(
    name: EventName,
    severity: Severity,
    detail?: { reason?: ReasonCode; data?: EventData },
  ): void;
}
```

> **Why a per-resolution handle rather than the raw `Emitter`.** It is the same shape as
> `ctx.rng`, and for the same reasons. The core derives a handle for *this* resolution,
> the kind uses it, and it is discarded when `advance` returns — nothing is written back.
> The handle owns the `ordinal` counter (§5), which is what keeps ordinals per-resolution
> and therefore reproducible; a shared counter would number events by how many games
> happened to run before this one, which is exactly the kind of ambient state that makes a
> stream non-reproducible. It also means a kind cannot forge `gameId` or `seq`, so
> correlation cannot be corrupted by a kind's bug.

---

## 5. Correlation Without a Clock

Tracing conventionally identifies work with random ids and orders it with timestamps. The
core can do neither. It does not need to: the envelope already carries a unique
deterministic key.

**`(gameId, seq, ordinal)` orders every event of an *accepted* resolution.** `gameId` is
unique per game (04 §2), `seq` is the action sequence, and `ordinal` is monotonic within one
resolution (§4).

Two limits on that, both real, both consequences of things 04 already decided:

- **A rejected action does not advance `seq`.** 04 §3 is explicit that a rejected action
  leaves state unchanged and appends nothing to the action log, so `seq` — which is the
  log's length — is the same on the next attempt. Two rejected submissions at the same
  position therefore produce the *same* triple. The core cannot fix this without a counter
  that is not derivable from `{seed, actionLog}`, which would be ambient state of exactly
  the kind §2 forbids. The boundary disambiguates instead, with `attempt` (§6).
- **`gameId` is runtime identity, not replay input.** `NewGameConfig` carries a seed, not a
  game id, so a replay of the same fixture is a *different game* and its events carry a
  different `gameId`. That is correct behaviour, not a defect — but it means `gameId` must
  be normalized out of any stream comparison (§12).

With those two stated, the property that remains is still the valuable one:

> **The replayable event stream is deterministic.** The same `{seed, actionLog}` produces
> the same sequence of `EngineEvent`s — same names, same order, same ordinals, same data —
> modulo `gameId`. Rejected attempts are not part of it, because they are not in the action
> log and so are not replayed at all.

Which makes the log a first-class debugging instrument rather than a best-effort one:

- A divergence between two runs can be found by **diffing their event streams**, which
  points at the resolution and the emission site, instead of bisecting `serialize()` output
  that only says *that* the bytes differ.
- An event stream can be **golden-filed** alongside the state golden files (04 §14, §12
  below), so an unintended behavioural change is caught at the step that caused it.
- Support can ask for a stream and reason about it without needing the player's machine.

---

## 6. The Boundary — Stamping and Tracing

Everything a real operator needs and the core cannot produce is added exactly once, at the
session store (04 §7), which is already the layer that does I/O and already owns wall-clock
timestamps for its records (04 §7, §2).

```typescript
interface EmittedRecord {
  readonly event: EngineEvent;   // verbatim, unmodified
  readonly emittedAt: string;    // ISO-8601, from the host clock — never from the core
  readonly traceId: string;      // per session-store command
  readonly spanId: string;       // per unit of work within it
  readonly attempt: number;      // per-session submission counter — disambiguates §5
  readonly sessionId?: string;   // the store's key; absent for pure-engine-only use
  readonly experiments?: Readonly<Record<string, string>>;  // resolved once per session
}
```

`attempt` is what closes the rejected-action collision in §5. The store counts submissions
per session, including rejected ones, so `(gameId, attempt, ordinal)` is unique on a live
stream even where `(gameId, seq, ordinal)` repeats. It lives here rather than on
`EngineEvent` precisely because it is *not* derivable from `{seed, actionLog}` — putting it
in the core would be the ambient state §2 forbids, and would make the replayable stream
depend on how many invalid submissions a player happened to make.

`experiments` lives here for the identical reason, one layer further out. It is the same
assignment map `applyExperimentGates` resolved for this session
([`11-content-packs.md`](11-content-packs.md) §5a), narrowed to the entries with a real
assignment — `null` ("not enrolled," 06 §5.5) never reaches this map, so its presence here
already means something — attached here so an event can be attributed to a variant without
the core ever knowing one exists. Unlike `traceId`/`spanId`/`attempt`, which are
per-*command*, this is per-*session*: resolved once at session creation and stamped
unchanged onto every event that session emits, the same lifetime `sessionId` already has.

### 6.1 How Per-Command Context Reaches an Event

`createEngine` takes one long-lived `Emitter` (§4), but every record above needs values
that change per command — and two commands may be in flight at once. Ambient
"current span" state would misattribute events between concurrent sessions, so the
contract does not use any.

**The store decorates, per command.** For each command it wraps its base emitter in a
short-lived one that closes over that command's `traceId`, `spanId`, `attempt` and
`sessionId`, and hands *that* to the engine call:

```typescript
interface Engine {
  // …existing members (04 §4)…
  /** The same engine, with every event stamped for one command. */
  withEmitter(emitter: Emitter): Engine;
}
```

The decorator is created and discarded inside one command, so nothing is shared between
concurrent commands and no mutable context outlives the call. This is the same
per-resolution-handle discipline `ctx.rng` and `ctx.emit` already follow (§4), applied one
layer out — the engine itself stays free of ambient state, and correctness does not depend
on an async-context mechanism the runtime may or may not provide.

The store opens one span per command (`submitAction`, `createSession`, `resumeSession`,
`saveGame`, `loadGame`), and core events emitted during that command become events within
that span. The mapping is mechanical:

| Engine concept | Tracing concept |
|---|---|
| One session-store command | One span |
| `gameId` | Span attribute |
| `seq` | Span attribute |
| `(gameId, seq, ordinal)` | Ordering key within the span |
| `EngineEvent.name` | Event name |
| `severity` | Log severity |
| `ReasonCode` | Status / error attribute on rejection |

**In the MVP:** the boundary stamps records, opens spans as a plain nesting of ids, and
writes through a sink (§10). **Deferred** (§13): an OpenTelemetry exporter, sampling, and
propagation of an inbound trace context from a hosted caller. The shape above is chosen so
that adding an exporter is an adapter, not a redesign.

---

## 7. Severity and Volume

Severity is fixed per event **name**, not chosen per call site, so a given name always
means the same thing to an alert.

| Level | For | Expected volume |
|---|---|---|
| `trace` | Step-by-step interior: each settle step, each requirement evaluated | Very high — off outside development |
| `debug` | One record per meaningful decision: a transition taken, a consequence applied | High |
| `info` | Lifecycle: game created, action accepted, game ended, save written | One or a few per action |
| `warn` | Recoverable and worth noticing: Tier 2 validation warning at load, profile read degraded to "no achievements" (04 §7.1) | Rare |
| `error` | The engine could not do what was asked: settle guard tripped, deserialize rejected an envelope | Should be zero |

> **A rejected player action is not an `error`.** Submitting an unavailable choice is
> ordinary play, answered by a `ReasonCode` (04 §12) and surfaced to the player. It emits
> `core.action.rejected` at `info`. Reserving `error` for engine faults is what keeps
> "errors should be zero" a usable operational statement.

---

## 8. Core Events

The normative starter set. Additive: more may be added, none renamed (§3.1).

| Name | Severity | When | Key `data` |
|---|---|---|---|
| `core.game.created` | `info` | `createGame` returns | `campaignId`, `campaignVersion`, `kindId` |
| `core.action.accepted` | `info` | An action advanced the game | `actionId` |
| `core.action.rejected` | `info` | An action was refused; state unchanged | `actionId` **only if it resolved** (below); `reason` set |
| `core.game.ended` | `info` | `status` became `"ended"` | — |
| `core.rng.stream.derived` | `trace` | A stream was derived from `(seed, streamId)` (04 §8) | `streamId` |
| `core.serialize.completed` | `debug` | Canonical serialization ran | `bytes` |
| `core.deserialize.rejected` | `error` | A malformed envelope, one that does not resolve against this host, or one whose `kindState` its kind refuses, was refused (04 §4, §10.2) | `reason` set |
| `core.validation.completed` | `info` | Tiered validation ran (04 §11) | `tier`, `errors`, `warnings` |
| `core.migration.applied` | `warn` | `loadGame` migrated a save, once per migrator that ran, kind before campaign; `replayCompatible: false` (04 §10.2) | `migrator` (`"kind"` or `"campaign"`), `fromVersion`, `toVersion` |
| `core.content.adopted` | `info` | `adoptContent` moved a session to another epoch (16 §5.4) | `fromVersion`, `toVersion` |
| `core.content.pinned` | `info` | `adoptContent` refused; the session stays on its epoch (16 §5.4) | `fromVersion`, `toVersion`; `reason` set |

> **An unresolved `actionId` is never logged.** `submitAction` takes an arbitrary string
> (04 §7), and an id matching nothing is ordinary play rather than an error — a hidden
> choice returns `unknown_action` deliberately (03 §8.3). So the rejected-action event
> carries `actionId` **only when it resolved to an action the campaign declares**; when it
> did not, the field is omitted and `reason` alone carries the meaning.
>
> Without that rule the no-player-text guarantee in §3.2 is not a guarantee: any caller
> could write arbitrary text into a hosted operator's logs by submitting it as an action id,
> and the claim that the stream ships without a redaction pass would be false. Omitting the
> field costs nothing diagnostically — `unknown_action` plus the resolution's `seq` already
> says what happened and where.

Note `core.game.created` and `core.action.accepted` carry no seed. A seed makes a game
reproducible by anyone holding the log, and the stream is not the place that decision gets
made — forensics attaches it deliberately instead (§11).

`core.validation.completed` and `core.deserialize.rejected` are `scope: "system"` (§3) —
the first runs before any game exists, the second on an envelope the engine has just
refused to trust. Every other event in the table is `scope: "game"`.

### 8.1 Session Events

What the session store does above the pure engine — replay, persistence and capture — so an
operator can see what a durable host's logs cost without reading game state (S174). Each is
`scope: "system"`, leaves the store only through its boundary sink stamped like any other record
(§6), and enters no `GameState`, save or fixture. None carries a seed, a profile id or player text
(§3.2). Additive, like §8.

| Name | Severity | When | Key `data` |
|---|---|---|---|
| `session.replay.completed` | `info` | `branchSession` replayed the retained prefix | `operation`, `entries`, `durationMs` |
| `session.replay.refused` | `warn` | `branchSession` or `captureSession` refused before creating anything | `operation`; `reason` set |
| `session.save.written` | `info` | `saveGame` published a save | `bytes` (UTF-8 length of the stored blob), `actionCount` |
| `session.load.completed` | `info` | `loadGame` opened a session from a save | `replayCompatible`, `migrations` (how many `core.migration.applied` the load emitted) |
| `session.capture.completed` | `info` | `captureSession` returned a fixture | `revision`, `entries`, `storedNewerThanCached` |

`durationMs` is the difference between two readings of the store's `Clock` (06 §5.4), never
`Date.now`, and is omitted when either reading is not ISO-8601 or the second is earlier than the
first — a malformed or adjusted host clock yields no duration rather than a wrong one. `storedNewerThanCached` is `true` only when a cached session
existed and the durable record taken under the lock was newer (S169); with nothing cached it is
`false`.

A branch's replay records are attributed to the **source** session and attempt — the history being
replayed is the source's — and share the branch command's one span, so the branch's own engine
records sit under the same trace. `session.replay.completed` records the replay, not the branch:
it is emitted before the branch row is written, so a branch whose write then fails with
`storage_failure` has a completed replay and no session. A capture replays on a silent emitter
(S139): the replay's own engine events are not emitted, and neither is `session.replay.completed`;
a capture emits `session.capture.completed`, or `session.replay.refused` when it refuses.

---

## 9. Kind Events

A kind emits under `kind.<kindId>.*` and nowhere else (§3.1). It declares its event names
the way it declares reason codes (04 §3, `Kind.reasonCodes`):

```typescript
interface Kind<KState> {
  // …existing members (04 §3)…
  readonly eventNames: readonly EventName[];   // names this kind may emit
}
```

**Engine construction** rejects a kind declaring a name outside its own namespace — the
same point at which kinds are registered and a missing kind is a construction error rather
than a runtime surprise (04 §4). Emitting an undeclared name fails in development builds.

Note the check lives at *engine* construction, not *registry* construction (04 §10.1),
which is where reason-code strings are validated. The two are different moments and the
difference is not cosmetic: reason codes need the content registry because they are
validated against the string tables a campaign supplies, whereas event names are validated
against the kind alone and need no content at all. Unlike reason codes, event names need
**no localized message** — they are never player-facing (§1), so the "validation fails if a
code has no string" rule in 04 §12 does not extend here.

The `story-graph` kind's set — settle steps, requirement evaluation, random transitions,
achievement unlocks — is specified in
[`03-story-graph-kind.md`](03-story-graph-kind.md) §8.4, beside the turn semantics it
describes. That placement is deliberate: the events are only meaningful next to the loop
that emits them, and splitting them from it is precisely the 03 ↔ 04 drift this project
keeps catching.

---

## 10. Sinks

**A sink is one of two things, and which one is decided by where it runs.** Inside the
core, no `EmittedRecord` exists yet — only the bare `EngineEvent` (§3) — so a core-layer
sink is an `Emitter` (§4). At the boundary, the per-command decorator has already built the
record (§6), so a boundary sink takes that instead:

```typescript
interface EmittedRecordSink {
  /** Write one stamped record. Never throws — the same conformance rule as `Emitter`. */
  write(record: EmittedRecord): void;
}
```

It is supplied as `SessionHost.recordSink` ([`06-extensibility.md`](06-extensibility.md)
§4); omitted, records are discarded. The distinction is not cosmetic — a boundary sink is
the only kind that can see `emittedAt`, `traceId`, `spanId` and `attempt`, and a core-layer
sink must not, because none of them is derivable from `{seed, actionLog}` (§5).

Three sinks ship with the MVP:

| Sink | Type | Purpose | Notes |
|---|---|---|---|
| `nullEmitter` | `Emitter` | The default | Discards. The engine must behave identically with it — §2 |
| `createRecordingEmitter()` | `Emitter` | Tests and the harness | Keeps events in memory in emission order; a factory, because it holds state |
| `jsonlEmitter(write)` | `EmittedRecordSink` | Development, and the text client | One JSON object per line, at the boundary, stamped per §6 |

**The sink contract**, which holds for both types:

- **It must not throw — and the core defends anyway.** A conforming sink catches its own
  errors. The core additionally isolates every `emit` call, so a sink that throws is
  swallowed and the game continues unaffected.

  > **Both halves are required, and an earlier draft of this document had only the first.**
  > It said implementations catch their own errors and the core deliberately does *not*
  > wrap `emit`, on the reasoning that wrapping would imply throwing is expected. That is
  > a tidy principle and it is wrong here, because it contradicts §2. If a faulty sink can
  > abort a resolution, then attaching a sink can change the outcome of a game — which is
  > precisely what "removing every event changes nothing" denies. The invariant is worth
  > more than the principle, so the core catches. "Must not throw" remains a conformance
  > requirement on sinks; the core's `try` is defence in depth, not permission.

  What the core does with a swallowed error is deliberately narrow: it is discarded. It
  cannot be logged through the emitter that just failed, and routing it anywhere else would
  reintroduce the coupling this whole section avoids.
- **It must not call back into the engine.** No sink may invoke a store command or read
  game state; that is a re-entrancy hazard and, in a hosted context, a loop.
- **It must not be assumed synchronous or ordered across resolutions.** Within a
  resolution, ordinals order events (§5). Across them, a buffering sink may reorder.
- **Choosing a sink is a privacy decision.** Any sink at `trace` or `debug` may see hidden
  state (§3.2), so a sink wired to a client-visible or third-party surface must filter to
  `info` and above. This is a wiring rule, checked where the sink is constructed, rather
  than a judgement made per event.

---

## 11. Incident Forensics — A Bug Report Is a Fixture

The engine already has the property most systems build an incident pipeline to
approximate: `{seed, actionLog}` is the complete replay input (04 §2). So reproducing a
reported session needs no new machinery, and the report format is one the test suite
already runs:

```typescript
// 04 §14 — unchanged, and this is the point
interface PlaythroughFixture { name: string; config: NewGameConfig; actionLog: LoggedAction[]; }
```

**An incident report is a `PlaythroughFixture` plus the event stream that came with it.**
Attach the fixture and the run reproduces exactly; attach the stream and the emission site
is visible without rerunning anything. A confirmed bug is then committed as a golden
fixture (04 §14) with no translation step — the report *is* the regression test.

> **Why the seed is attached deliberately rather than logged.** §8 keeps the seed out of
> routine events. Anyone holding a seed and a log can replay a player's exact session, so
> the decision to capture it belongs to an explicit forensics path with its own handling,
> not to every `info` line in an operator's stream.

---

## 12. Validation and Tests

What the suite must show, beyond the per-unit criteria in [`TODO.md`](TODO.md):

- **Sink independence** — every golden fixture (04 §14) replays under `nullEmitter` and
  under `recordingEmitter`; `serialize()` output is byte-identical. This is §2 made
  executable, and it is the check that would catch a kind branching on emission.
- **Stream reproducibility** — the same fixture replayed twice under `recordingEmitter`
  produces the identical event sequence: same names, same order, same `data`, same
  ordinals. **`gameId` is normalized out of the comparison**, because a replay is a new
  game and legitimately carries a new id (§5); a golden stream that pinned it would fail on
  every run and teach the suite to be ignored.
- **Uniqueness holds where it is claimed** — across the events of one accepted resolution,
  and across accepted resolutions, `(gameId, seq, ordinal)` does not repeat. A test submits
  the *same invalid action twice* and asserts the triple **does** repeat, and that
  `attempt` (§6) is what distinguishes them — pinning the limitation rather than leaving it
  to be rediscovered as a deduplication bug.
- **System-scope events carry no game identity** — `core.validation.completed` and
  `core.deserialize.rejected` are `scope: "system"` and have no `gameId` or `seq` to
  fabricate (§3).
- **Namespace enforcement** — a kind emitting outside `kind.<kindId>.*`, or emitting a
  name absent from its `eventNames`, fails.
- **No clock, no randomness** — the determinism guard already bans `Date.now` and
  `Math.random` under `src/`; a test asserts no `EngineEvent` field is populated from
  either, by constructing events under a frozen environment.
- **A throwing sink does not break a game** — an emitter that throws on every call is
  installed, and a fixture still completes with byte-identical output. This test is only
  meaningful because the core isolates `emit` (§10); it is the executable form of that
  decision.
- **An unresolved action id never reaches the stream** — submitting an action id that
  matches nothing produces `core.action.rejected` with no `actionId` in `data` (§8).

---

## 13. What Is Deferred

Named here so the omissions are decisions rather than gaps:

- **OpenTelemetry export, sampling, and inbound trace-context propagation.** §6 fixes the
  shape so these arrive as an adapter. They belong with the hosting layer
  ([SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform)), which is
  itself deferred (MVP §4).
- **Metrics as a separate channel.** Counters and histograms are derivable from the event
  stream for now. A dedicated metrics API is worth adding when there is an operator asking
  for one, not before.
- **Per-campaign or per-kind log-level configuration.** One global level, set at
  construction, until a second one is genuinely needed.
- **Author-facing presentation of `kind.story-graph.*` events.** The events exist in the
  MVP and the diagnostic value is real, but surfacing them in an authoring tool is content
  tooling ([`TODO.md`](TODO.md), *Content Tooling*), not engine work.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/06-extensibility.md" -->
---
sidebar_label: Extensibility
---

# Extensibility — Ports and Seams

**Document status:** Revision 1 — new contract, MVP scope

**Reading order:** after [`04-core.md`](04-core.md), whose types this organises, and
alongside [`05-observability.md`](05-observability.md), whose `Emitter` is the worked
example every port here follows.

> **Scope of this document**
>
> Where the engine can be extended, by whom, and the single rule that decides. It names
> the **ports** a host may supply, the one place they are supplied, and what is
> deliberately not open.
>
> It does **not** reopen [`02-architecture.md`](02-architecture.md) §1 decision **N2**.
> Kinds remain engine-owned code; §7 says what that does and does not permit.

---

## 1. What This Is, and What It Is Not

**This is not a plugin system.** There is no manifest, no loader, no dynamic discovery, no
marketplace. Adding an extension means writing an implementation and passing it in at
construction — a compile-time decision, reviewed like any other code.

That is the honest scope, and it is chosen rather than settled for. A general plugin
system solves a problem this platform does not yet have, and the shape it tends to grow
into — a rules language expressive enough for arbitrary third-party behaviour — is the one
architecture §1 explicitly identifies as "where narrative engines die."

**What it is:** a stated set of **ports** — interfaces the engine depends on and a host
supplies — so that swapping persistence, observability, or identity is a documented
one-line change rather than an archaeology exercise.

> **Why this document exists at all, given nothing is currently blocked.** Three seams
> already existed before it, and they were supplied three different ways: a registry
> (`KindRegistry`, `ContentRegistry`), a constructor parameter (`Emitter`, 05 §4), and
> "implement the interface and wire it yourself" (`SessionStore`, `ProfileStore`, 04 §7).
> Adding a fourth meant picking one of three conventions arbitrarily. That inconsistency
> is what makes an engine feel closed — not the absence of a loader.

---

## 2. The Rule

One rule decides every question in this document:

> **A host may supply anything that cannot change `serialize()` output.**

Everything else follows. The rule is not a guideline: it is checkable by the determinism
harness already specified in 04 §14 and 05 §12, because "cannot change `serialize()`
output" is exactly what those fixtures assert.

Its consequence is the useful part:

**The determinism boundary is the trust boundary.** They are the same line. Code that
cannot affect replay also cannot affect the outcome of a game, so it needs no sandbox, no
capability system, and no review beyond ordinary engineering. Code that *can* affect replay
needs all three — which is why it is not open (§7).

That equivalence is what makes this document short. There is no risk gradient to manage,
no partial trust to model. A seam is on one side of the line or the other.

---

## 3. The Seam Map

| Seam | Side | Open to a host? | Contract |
|---|---|---|---|
| `Kind` | **Inside** — is the game logic | **No** — engine-owned (§7) | 04 §3 |
| `Condition` operators | **Inside** — evaluated during resolution | **No** — frozen set | 04 §18 |
| `IdSource` | Outside — values enter state but are opaque to it | **Yes** | §5.1 |
| `RecordIdSource` | Outside — session and save ids, which never enter state at all | **Yes** | §5.7 |
| `SessionStore` | Outside, but **core-owned** — locking, stamping and upsert live in it | **No** — supply `SessionPersistence` instead | §5.2 |
| `SessionPersistence` | Outside — reads and writes the store's records | **Yes** | §5.2 |
| `ProfileStore` | Outside — durable, beside the session store | **Yes** | §5.2 |
| `Emitter` | Outside — write-only, returns `void` | **Yes** | 05 §4 |
| `Clock` | Outside — boundary only, never reaches the core | **Yes** | §5.4 |
| `ExperimentSource` | Above the session seam — resolves variants used to select packs; its narrowed result tags events | **Yes** | §5.5 |
| Clients | Above everything — presentation only | **Yes**, no registration needed | 02 §1 |
| Campaigns, content packs | Data, validated in tiers | **Yes**, already the content path | 04 §10.1 |

Two entries are worth reading twice.

**`IdSource` is inside-looking but outside the line.** A `gameId` is written into the
envelope and therefore into `serialize()` output, which looks like a violation. It is not:
the engine never *interprets* the value, never branches on it, and never derives anything
from it. Replay determinism is a property of a fixture holding its inputs fixed, and
`gameId` is an input like `seed`. §5.1 makes that explicit rather than leaving it to be
inferred.

**`Clock` never crosses into the core at all.** The core has no clock and the eslint guard
enforces it (04 §2). The port exists so the *boundary* — the session store, stamping
records (05 §6) — has a seam a test can freeze, not so the engine gains a way to ask the
time.

---

## 4. The Composition Root

Every port is supplied in exactly one place, in exactly one shape.

```typescript
interface EngineHost {
  readonly kinds: KindRegistry;          // 04 §4 — engine-owned, not host-extensible (§7)
  readonly registry: ContentRegistry;    // 04 §10.1
  readonly ids?: IdSource;               // §5.1 — defaults to a random source
  readonly emitter?: Emitter;            // 05 §4 — defaults to nullEmitter
  readonly archive?: ResolutionArchive;  // 16 §4.1 — defaults to one holding only `registry`
  readonly aliasEngineKeys?: "colliding" | "all"; // 16 §5.7 — omitted → "colliding"; "all" is for tests
}

function createEngine(host: EngineHost): Engine;
```

> **`aliasEngineKeys` exists so the alias path is exercised before it is needed.** In
> production an engine key is aliased only when an authored key in the archive collides with it
> (04 §7, response aliases), which no current campaign does — so the path would otherwise run
> for the first time on a restored legacy epoch. `"all"` aliases every engine-owned reference,
> and a suite run under it proves every producer goes through the map. It cannot change
> `serialize()`, because no alias reaches state (04 C29), so it passes the §2 rule. The session
> layer composed around this engine uses the engine's own map through an internal link, not a
> second option, so the two can never disagree. `createSessionLayer` and
> `createInMemorySessionStore` both throw at construction when the engine carries no such link —
> an `Engine` that `createEngine` (or `withEmitter`) did not return, such as a host's wrapper —
> rather than composing a layer that silently answers without aliases.

Stores are composed one layer out, because they sit above the pure engine (04 §1):

```typescript
interface SessionHost {
  readonly engine: Engine;
  readonly registry: ContentRegistry;        // 04 §10.1 — listCampaigns and getStrings read it
  readonly persistence?: SessionPersistence; // §5.2 — omitted → in-memory only (04 §7.2)
  readonly profiles?: ProfileStore;          // §5.2 — omitted → anonymous-only (04 §7.1)
  readonly clock?: Clock;                    // §5.4 — defaults to the system clock
  readonly recordSink?: EmittedRecordSink;   // 05 §6 — omitted → records are discarded
  readonly experiments?: Readonly<Record<string, string>>; // §5.5 — resolved, enrolled assignments only
  readonly recordIds?: RecordIdSource;       // §5.7 — omitted → the layer mints its own
  readonly sessionCacheLimit?: number;       // §5.2 — with persistence only; omitted → unbounded
  readonly content?: ContentChannel;         // 16 §4.2 — omitted → no session is offered new content
}

interface SessionLayer extends SessionStore {
  /** Drops `sessionId` from the in-memory cache without a write (§5.2). */
  forget(sessionId: string): Promise<void>;
  /** Replays `sessionId`'s log and returns it as a `ReplayFixture` (08 §2.1); writes nothing. */
  captureSession(sessionId: string, name: string): Promise<ReplayFixture>;
  /** The encounter result `sessionId`'s game waits on, or null (04 §4, S184). Reads only. */
  pendingResult(sessionId: string): Promise<PendingResult | null>;
  /** Commits a trusted host's report as `submitAction` commits an action, or refuses it and
   *  writes nothing (04 §4, S184). */
  reportResult(sessionId: string, report: ResultReport): Promise<SessionActionResult>;
}

function createSessionLayer(host: SessionHost): SessionLayer;
```

> **`forget` is on the layer, not the store.** `SessionStore` is what a client drives, and the
> coverage checklist (09 §4) keeps it one-to-one with the MCP tools. Dropping a cached session
> is something only the host that owns persistence should do — when it deletes a row, or retires
> an epoch (16 §6) — so it is typed where only that host holds it. A host that hands clients
> the store passes it as `SessionStore`, and `forget` is out of reach.
>
> **`captureSession` is on the layer for a stronger reason: its result carries the seed.** The
> seed never crosses the projection (04 §6), and a fixture is one. A client that could capture
> could read every future draw in its own session. Consent, the trigger, storage, retention and the
> capture-to-account mapping are the host's (08 §8). The layer only makes the fixture.
>
> **`reportResult` is on the layer because only the host ran the encounter (S184).** A result
> is something no player chose: an arena wave the host application played out itself. If the
> store carried it, every client could claim any outcome, and an AI client could win by
> reporting. On the layer, the coverage checklist (09 §4) is unchanged and no MCP tool reaches
> it. Which host is trusted stays the deployment's decision. `reportResult` shares
> `submitAction`'s commit — the lock, the attempt counter, checkpoints, adoption at the
> command, the write and the profile folds — so a result is one more command, not a second
> commit path. `pendingResult` is beside it because a host has no other way to learn the
> ticket.
>
> **Hollow Moon is the first host that reports (S181).** Its arena plays each wave outside
> the engine. The `hollow-moon` campaign waits on result `wave` with one value, `hp`, an
> integer from 0 to the player's current maximum health, and the host reports the health the
> wave ended with. The engine owns everything that follows: zero health ends the journey at
> `fallen`; otherwise the next wave is owed under a new ticket, and the last wave's report pays
> gold, experience, levels, the reward, the relic and a potion in the commit that accepts it.
> Abandoning a wave is a player choice that re-enters the wait, so the wave is owed again under
> a new ticket and a report for the old one is `stale_result`. The route draws nothing from
> the random stream.
>
> **Mid-wave, only the arena knows the knight's health (S188).** The engine's `hp` stays at its
> value before the wave until the wave is reported, so a wave's draught takes the arena's
> current health as the parameter `hp` and heals from it. At the maximum the action is accepted,
> drinks nothing and keeps the draught; a requirement cannot read a parameter, so the host greys
> out its own button rather than the engine refusing. The journey's place, equipment, items and
> cleared encounters are visible stats, so a host draws them from the projection.
>
> **A save made before the engine owned the journey imports the same way (S182).** A new
> session's start node waits on result `import`. Its values are the journey's variables, which
> since S189 and S190 cover the whole journey through the Wick Coast: location, visited flags,
> the pending encounter and wave, health, level, experience, gold, item counts, equipment, the
> cleared places, the won secrets, the King's fall, the discoveries and the journey turn. Each is
> bounded to the journey's ids, and counts with no maximum are capped at 9,999, so a save naming
> anything outside the journey is `invalid_result`. Maximum health is not reported: the engine
> derives it from the imported level and caps imported health at it. The import is the
> session's baseline. It is logged like any result, so an imported session replays from its
> seed and log exactly as one that never imported does. The game's own `rngSeed` is not
> imported; the engine's stream starts from the session seed, which changes nothing on a route
> that draws nothing. The first player action leaves the start node and ends the wait, so a
> later import is `no_pending_result`. A session that never imports plays the same steps, but
> its first wave's ticket is 2, not 1.
>
> **A host loads it from the package, as a portable file (S183).** The package carries
> `campaigns/hollow-moon.campaign.json`, the campaign's portable form, so Hollow Moon reads,
> verifies and hydrates it exactly as a host does a campaign Content publishes. No builder is
> exported, so the root still publishes no narrative campaign.

> **`sessions: SessionStore` is what this field used to be, and the change is the point.**
> Handing the root a finished `SessionStore` and asking it to return one only made sense if
> the field meant a lower-level, storage-only port — which nothing named. It does now:
> `SessionPersistence` (04 §7.2) is that port, and `createSessionLayer` composes the real
> store around it.

> **`experiments` is the resolved assignment map, not the source that produced it.** W59's
> `ExperimentSource`, `resolveBucketKey`, `resolveExperimentAssignments` and
> `applyExperimentGates` remain host-side composition *above* this seam. The host filters the
> candidate packs, resolves the registry, builds the matching `Engine`, removes `null`
> (not-enrolled) entries from the assignment map, and supplies the remaining assignments here.
> The session layer stamps that map unchanged onto every `EmittedRecord` (05 §6). Candidate packs
> never cross this boundary: accepting them here would make the store responsible for content
> resolution even though both its `Engine` and `ContentRegistry` are already fixed. Omission means
> no experiment attribution, and the core still never sees an assignment. The map applies to every
> session created through this layer, so a host running more than one assignment combination builds
> and routes to one session layer per matching `{Engine, ContentRegistry, experiments}` tuple.

**Three rules make this uniform, and they are the whole convention:**

- **Every port is an interface, supplied by value.** Never a subclass, never a mutated
  global, never a module the engine imports by name. The dependency arrow keeps pointing
  inward (04 §1.1).
- **Every optional port has a default that works.** An embedder who supplies nothing gets a
  functioning engine. Optionality is what keeps the surface honest: a port nobody can
  usefully default is probably not a port.
- **A port is supplied once, at construction, and never swapped afterwards.** Replacing a
  store mid-session is not a supported operation, and permitting it would make every
  invariant in 04 conditional on when it was asked. Content epochs (16) do not bend this: the
  archive and the channel are supplied once, and what changes is what they *hold* — through a
  validated publication, with every session's move recorded in its own log.

> **Why two roots rather than one.** The split mirrors 04 §1's two layers exactly. The pure
> engine must be constructible with no I/O at all — that is what makes the determinism
> harness able to run it (04 §14) — so anything doing I/O has to be composable *around* it
> rather than *into* it. One combined root would let a store be handed to the pure engine,
> which is the coupling the two-layer split exists to prevent.

---

## 5. The Port Catalogue

### 5.1 `IdSource` — the one that was missing

```typescript
interface IdSource {
  /** A new game id. Opaque to the engine: never parsed, compared, or derived from. */
  newGameId(): string;
  /** A new seed, when NewGameConfig omits one (04 §7). */
  newSeed(): string;
}
```

**This port closes a real gap rather than anticipating one.** `gameId` was declared on the
envelope (04 §2) and consumed by `createGame` (04 §4), but no document said where the value
came from; `seed` was only "store-generated", with no named mechanism. Those are the
**only two non-deterministic value sources in the engine**, and neither was a seam.

Three things follow from naming it:

- **`createGame` becomes testable.** With a counting `IdSource`, a fixture produces the
  same envelope every run — including `gameId` — which is what lets a golden file cover
  game creation instead of starting one action later.
- **The observability stream comparison gets simpler.** 05 §5 has to normalize `gameId`
  out of a golden event stream precisely because it is unpredictable. Under a fixed
  `IdSource` it is predictable, and the normalization becomes a convenience rather than a
  requirement.
- **A host that needs ids to mean something can have that.** ULIDs for sortability, a
  namespaced id for a multi-tenant deployment. The engine does not care, and the rule in §2
  is why it can afford not to.

The default is a random source. **It is the one place in the platform where randomness is
correct** — a fresh game genuinely should not be predictable — and it lives outside the
pure engine, so the determinism guard's ban on `Math.random` under `src/core/` stands
unqualified.

### 5.2 `SessionPersistence` and `ProfileStore`

**`SessionStore` is not the port; what sits under it is.** The store's own job — the two lock
domains (04 §7), the trace-and-stamp decorator (05 §6.1), save-envelope assembly (04 §10.2),
and the idempotent profile upsert (04 §7.1) — is behaviour every host needs and no host should
reimplement. A `SessionStore` supplied wholesale by a host is four invariants nobody checks.

So the seam is drawn one level down. `SessionPersistence` (04 §7.2) is a pair of record
stores — get and put a `StoredSessionRecord`, get, put and delete a `StoredSaveRecord` — and
`createSessionLayer` composes the real store around whichever one it is given. Omit it and the
store's own maps are the whole implementation, which is the MVP default and what every test
runs against.

A host may supply Postgres, Redis, SQLite, a file, or `localStorage`. The obligations:

- **Persist the canonical serialization, not live objects** (04 §7). A store that keeps
  object graphs will drift from what `deserialize` accepts.
- **Address a save by its `saveId`** (04 §7.2). An adapter keyed on anything else writes
  successfully and reads nothing, and no gate catches it.
- **Never write host metadata into `GameState`.** Timestamps, owner ids, and tenancy live
  on the record, which is exactly what `StoredSessionRecord` is (04 §2, §7.2).
- **Throwing is allowed and is not a game failure.** The store converts any adapter exception
  into `storage_failure` (04 §7.2) rather than letting a host's own exception type cross the
  boundary.
- **Brand a lost-update conflict, and nothing else, as `SessionPersistenceConflict`.** It is
  the one adapter failure the store classifies rather than flattening (04 §7.2), so it is
  reserved for the case it names: a session write this adapter rejected because another writer
  changed the same record after this request read it. Set `name` to the exported
  `SESSION_PERSISTENCE_CONFLICT` string — the store matches on that, not on `instanceof`, so
  the signal survives a duplicated copy of this package. A host that brands a timeout, a
  deadlock, or a retryable transport error with it is telling a player to refresh a session
  that never changed; leave those unbranded and they arrive as `storage_failure`, which is
  correct for them. Hosts with a single writer — every in-process and `localStorage`
  adapter — never raise it, and need do nothing.

**A host with persistence bounds the store's memory; a host without it cannot.** With
`persistence`, the store's session map is a cache. `sessionCacheLimit` caps it, evicting the
least recently used session, and an evicted session is read back from the adapter on its next
use and continues identically. Omitted, the cache is unbounded, as it always was. The store
holds no saves at all once `persistence` is supplied, so a save list or load always reflects
the adapter. Without `persistence` the maps are the only copy, so a limit would discard
sessions. `createSessionLayer` throws a `RangeError` for a limit without `persistence`, and for
one that is not a positive integer.

Two rules keep eviction from changing play:

- **A session a command is using is never evicted.** It is held from the command's first read
  to its settling, so the cache can briefly exceed its limit. Evicting it would let the next
  command re-read the row into a second record, and the two would overwrite each other. A
  single-writer adapter raises no conflict to catch that.
- **Concurrent reads of an uncached session share one adapter call**, for the same reason.

**`forget(sessionId)` is the host's eviction.** A host that deletes a session's row by its own
means, or retires the epoch it ran on, must also drop it from the cache, or the cache would keep
serving it. `deleteSession` (04 §7.4) does both itself, so a host that deletes through it needs no
`forget`. `forget` waits for any command holding the session and any adapter read in flight for it,
then drops the cached record without writing it. A read that began before `forget` and settles
after it is returned to its caller but not cached, so the next use reads the adapter again. It
works with or without `persistence` — without it, the session is simply gone — and it never
changes `serialize()`.

**`captureSession(sessionId, name)` holds the session like a command and writes like none.** It
waits on the session's queue, as `branchSession` does for its source, so it reads a committed
state and never a write in flight. It replays the log through the engine the layer was built
on, so an adoption resolves through the same archive the session did; it never asks the channel
for an offer. It writes no
row and no cache entry, emits no `StateChange`, and does not hold the session after it returns.
Two captures of an unchanged session return equal fixtures, given the same `name`. Its refusals
are `branchSession`'s (04 §7.4), with `operation: "captureSession"`.

`ProfileStore` (04 §7.1) is unchanged and remains a port in the original sense — a host
supplies the whole thing. Its obligations:

- **A failed profile write must not roll back a game action** (04 §7.1). The game is the
  system of record; the profile is a projection of it.
- **A missing or corrupt profile degrades to "no achievements"**, never to a broken game
  (04 §7.1, 03 §7).

### 5.3 `Emitter`

Specified in full at [`05-observability.md`](05-observability.md) §4 and §10. It is listed
here because it is the **precedent** every other port follows: an interface, supplied at
construction, defaulted to a no-op, returning `void` so nothing about the host can reach
the game.

An OpenTelemetry exporter is an `Emitter` at the boundary — which is why 05 §13 can defer
it as an adapter rather than a redesign.

### 5.4 `Clock`

```typescript
interface Clock {
  /** ISO-8601 now. Boundary only — the core never receives this port. */
  now(): string;
}
```

Used by the session store for record timestamps and by the observability boundary for
`emittedAt` (05 §6). It exists so those can be frozen in a test, and so the single place
the platform reads a clock is a named one.

**It is deliberately absent from `EngineHost`.** Handing a clock to the pure engine would
make `Date.now` reachable from inside the determinism boundary through a supported API —
undoing by convenience what the eslint guard enforces by rule.

### 5.5 `ExperimentSource` {#experimentsource}

```typescript
interface ExperimentSource {
  /** A stable variant for one experiment, or `null` if `bucketKey` is not enrolled.
   *  Boundary only — the core never receives this port, and its result never enters
   *  `GameState`. */
  resolve(experimentId: string, bucketKey: string): string | null;
}
```

Resolves an A/B or feature-flag assignment, at session-creation time, for content-pack selection
(11 §5a). It is a host-side, optional port **above** `SessionHost`: the host uses it while it
still has the candidate packs, then passes only the resolved, non-null assignment map into
`SessionHost.experiments` for event attribution (05 §6). A variant that could reach the pure
engine and be branched on inside `advance` would reopen the universal-DSL pressure architecture
N2 already rejected once (§7).

**Nothing about a kind's behaviour is gated through this port.** A kind cannot see which
variant a game is in, cannot ask, and has no field to ask through. What varies is *which
content the kind is handed* — §2's line, unmoved: a host may supply anything that cannot
change `serialize()` output, and a resolved variant only ever changes which packs get
selected before `resolvePacks` runs, at a stage the pure engine never observes.

**`bucketKey` is `profileId` when the session is profiled, else the session's `seed`.** The
host computes this once — the fallback rule the design calls for — before calling
`resolve`, rather than handing every `ExperimentSource` a raw `profileId | null` and asking
each implementation to reimplement the same fallback; that would be exactly the kind of
incidental divergence §2's boundary rule exists to prevent. It is also what keeps anonymous
sessions from collapsing onto one shared assignment: each has its own `seed` (04 §7),
generated before pack selection runs, so each anonymous session still buckets
deterministically — just not *stably across* sessions the way a `profileId` does.
`profileId` itself is the same value `CreateSessionConfig` already carries (04 §7.1) and
that `GameState` is barred from ever holding — folding it into `bucketKey` crosses no new
line, because only the *result* of `resolve` continues past the call, exactly as
`IdSource`'s randomness never crosses in, only its output does (§3).

An experimenting host must materialize an omitted seed **before** choosing the assignment and
pass that same seed into `createSession`; otherwise it would bucket on one value and persist
another. It may use the same `IdSource` instance it supplies to `createEngine`, or an equivalent
host-owned source. The ordinary no-experiment path keeps the existing default in which the engine
generates an omitted seed — only a host that needs the seed for routing has to move that generation
one step outward.

**`null` means "not enrolled," and it is a different value from any legal variant.**
`ExperimentGate.variant` (11 §2) is an unconstrained string, so a *fixed-string* default —
always returning `"control"`, say — risks colliding with whatever string a gate happens to
use, silently enabling a pack no experiment actually assigned. Returning `null` instead is
structurally incapable of that: `assignments[gate.experimentId] === gate.variant` (11 §5a)
can never be true when the left side is `null`, so "no experiments running" — the default,
when `experiments` is omitted — is a guarantee, not a coincidence of which string was
picked.

**Where the registry a variant selects actually lands.** `createEngine` binds one
`ContentRegistry` at construction and never swaps it (§4), so a host running experiments
does not resolve packs once, globally — it resolves once **per distinct assignment
combination**, via `applyExperimentGates` + `resolvePacks` (11 §5a), and builds one `Engine`
and one `SessionStore` per resulting registry and narrowed assignment map, keyed by the
`ResolutionId` that resolution already produces (11 §6). Routing a given `createSession` call
to the right pre-built session layer, having already resolved that session's assignments, is
host-side composition above this seam — the same way wiring a request to `createSession` at all
is — and this document does not constrain it further.

**A real implementation's only obligation:** be a pure function of its two arguments. Two
calls with the same `(experimentId, bucketKey)` must return the same variant, or pack
selection stops being reproducible from the assignment alone — the property 11 §6's
identity mechanism depends on. The bucketing algorithm itself — hash choice, rollout
percentage, sticky-session semantics beyond what `bucketKey` already gives for free — is a
host decision this document does not constrain, the same way `SessionStore`'s storage
backend is not constrained (§5.2).

### 5.6 The One Build-Time Flag — `__GAME_ENGINE_PRODUCTION__`

Not a port, and listed here so it is not mistaken for a missing one. The observability
emitter needs to know whether it is running in a shipped build, so that dev-only work can be
compiled out rather than branched around at runtime. A port cannot do that: a value supplied
at construction is still there for a bundler to keep.

```text
__GAME_ENGINE_PRODUCTION__: boolean     // replaced at build time; declared, never imported
```

- **Node hosts define nothing.** When the global is absent the engine falls back to
  `process.env.NODE_ENV === "production"`, which is what every Node caller already sets.
- **Browser hosts must define it.** A bundler substitutes a literal — `define` in Vite, and
  the equivalent elsewhere. A browser bundle that omits it gets the fallback, and the
  `typeof process` guard means that resolves to *not* production: dev-mode emitter behaviour,
  shipped, silently.
- **It cannot change `serialize()` output**, which is why it is allowed to exist at all
  (§2). It gates emission work, and 05 §2 already guarantees dropping every event changes
  nothing.

The asymmetry — Node defaults correctly, browsers must act — is the whole reason this is
written down rather than left to the bundler config that happens to set it today.

### 5.7 `RecordIdSource` — session and save ids {#recordidsource}

```typescript
interface RecordIdSource {
  /** A new session id. Store metadata: never enters `GameState`. */
  newSessionId(): string;
  /** A new save id, minted per `saveGame`. Same category. */
  newSaveId(): string;
}
```

**A second port beside `IdSource`, not a widening of it**, and the distinction is the reason it
exists. `IdSource` supplies `gameId` and `seed`, which are written *into* the envelope and are
replay inputs — §3 spends a paragraph explaining why that is still outside §2's line. A session
id and a save id are never in the envelope at all: they key `StoredSessionRecord` and
`StoredSaveRecord` (04 §7.2), which is host metadata by construction. Folding them into
`IdSource` would collapse "an opaque input the engine records" and "a key the engine never sees"
into one port, and a host wanting deterministic save ids would then also be redefining the
game's seed.

Supplied on `SessionHost` rather than `EngineHost` for that same reason — the pure engine has no
session and no save.

**The default is random** (`crypto.randomUUID()`, matching `IdSource`'s own choice), and it is
byte-for-byte what the session layer already minted before the port existed, so supplying the
default changes nothing. Omit it and the behaviour is identical to omitting it having never been
declared.

The implementer's obligations:

- **Return a value unique within the store.** A repeated session id overwrites a live session's
  record; a repeated save id overwrites a checkpoint. Nothing downstream checks — the store
  treats a returned id as authoritative.
- **Do not derive it from game state.** It is not a replay input and must not become one; a
  session id computed from the seed would make two runs of the same fixture collide.
- **`traceId`/`spanId` are not covered.** Those stay minted internally (05 §6.1) — they are
  per-command correlation, not records a host addresses.

Its determinism assertion is the ordinary §6 step 6: a fixture replays byte-identically under
the random default and under a counting implementation, because neither id reaches
`serialize()`.

---

## 6. Adding a Port

The checklist, so a future seam does not invent a fourth convention:

1. **Establish which side of §2's line it is on.** If a host implementation could change
   `serialize()` output, it is not a port. Stop.
2. **Define it as an interface** in the `composition` module (04 §1.1), not beside its
   first consumer.
3. **Give it a default that works**, and make the field optional.
4. **Add it to the relevant root** — `EngineHost` if the pure engine needs it,
   `SessionHost` if only the boundary does.
5. **State the implementer's obligations**, as §5.2 does. An interface without them is a
   shape, not a contract.
6. **Add a determinism assertion**: a fixture replays byte-identically under the default
   implementation and under a deliberately different one. This is the executable form of
   step 1, and it is what catches a port that turned out to be inside the line.

---

## 7. Kinds Stay Engine-Owned

A new **kind** — a new category of game — is an engine feature. It is written in this
repository, under `kinds/`, reviewed and compiled in, exactly as `simulation` will be
alongside `story-graph`. That is not a restriction on what the platform can host; it is a
statement about who writes it.

Architecture §1 decision **N2** settled this, and nothing here disturbs it:

> downloadable code kinds put arbitrary code inside a hosted deterministic engine, a
> security and reproducibility hazard. Engine-owned kinds draw the clean line: **kind =
> code (engine-owned), campaign = data (author-owned).**

The reasoning is §2's rule read from the other end. A kind's `advance` *is* the game
logic — it is as far inside the determinism boundary as code can be. Third-party code
there could call a clock, draw unseeded randomness, or diverge across engine versions, and
byte-identical replay would stop being a property the platform can assert.

**What this permits, and what it does not:**

| Want | Path | Needs |
|---|---|---|
| A new game of an existing kind | A campaign — data | Nothing new |
| A new *type* of game | A kind, in-tree | Ordinary engine work |
| Different storage, logging, ids | A port (§5) | Nothing new |
| A stranger's kind, unreviewed | — | Reopening N2 (§9) |

Only the last is blocked, and it is blocked deliberately.

---

## 8. Keeping the Door Open, Cheaply

Third-party extension is **not** decided against forever — N2 rejected one *mechanism*
(downloadable code kinds) for stated reasons, and a different mechanism with a real sandbox
is a decision that can be revisited. The conventions above are chosen so that revisiting it
later costs no rework:

- **Interfaces, not inheritance**, so an implementation can be replaced by one that
  forwards across a sandbox boundary without changing a caller.
- **All host code outside the determinism boundary**, so the trust boundary is already
  drawn in the right place. Opening up later means sandboxing exactly *one* seam — kinds —
  rather than auditing every seam at once.
- **Ports are versioned with the contracts that own them** (04 §10.2's `formatVersion`
  discipline), so an out-of-tree implementation can state what it was built against.

That is the whole insurance policy, and it is close to free. What is deliberately *not*
being built now is the sandbox, the manifest, the loader, and the capability model — none
of which has a consumer, and all of which are cheaper to design against a real requirement
than against an imagined one.

---

## 9. What Is Deferred

Named so the omissions are decisions rather than gaps:

- **Third-party kinds, and the sandbox they require.** A WASM host with a deterministic
  ABI — no clock, no ambient float nondeterminism, fuel-metered — is the shape that could
  satisfy §2's rule. It reopens N2 and changes the platform's security model, so it belongs
  in [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md) with its cost stated, not in a spec.
- **Dynamic loading and manifests.** Compile-time composition is sufficient for
  first-party extension and has no discovery problem to solve.
- **A localization source port.** String tables come from the content registry (04 §10.1)
  today. Worth a port when a host needs strings from somewhere else; not before.
- **Capability declaration and per-port permissions.** Meaningful only once code is
  supplied by someone who is not trusted, which is the first item.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/07-replay.md" -->
---
sidebar_label: Replay
---

# Replay — The Regression Oracle

**Document status:** Revision 1 — new contract, post-MVP

**Reading order:** after [`04-core.md`](04-core.md) §14, which this extends. The
determinism harness answers *is the engine deterministic*; this answers *did a change alter
a game that already exists*.

> **Scope of this document**
>
> Replaying committed game data across **engine versions**, and comparing what came out.
> It defines the `Outcome` — what "the same game" means when the bytes are allowed to
> differ — the corpus, the runner, and how an intended change is distinguished from a
> regression.
>
> It does **not** cover capturing sessions from a running deployment. That is the second
> half of the idea and is deferred to §9, because it shares the runner and almost nothing
> else.

---

## 1. Why the Existing Harness Is Not This

The determinism harness ([`04-core.md`](04-core.md) §14) already replays
`{config, actionLog}` and asserts a byte-identical `serialize()`. It is the right tool for
the question it answers:

| Question | Tool | Compares |
|---|---|---|
| Is the engine deterministic? | Determinism harness (04 §14) | This build against **itself** |
| Did this change alter an existing game? | **This document** | This build against a **previous** build |

The distinction matters because the harness is *blind by design* to the thing a regression
oracle must catch. A change that alters every game identically — a new consequence
ordering, a corrected requirement evaluation — is perfectly deterministic. The harness
runs green. Every existing game now plays differently, and nothing said so.

Golden files narrow that gap and do not close it: a golden `serialize()` blob fails on any
change to the *serialization*, which is frequently intended, and so it cannot distinguish
"the format moved" from "the game changed."

---

## 2. Fixtures Are Inputs, Not State

The load-bearing property, and the reason this is tractable at all:

```typescript
interface ReplayFixture {
  readonly name: string;
  readonly config: NewGameConfig;         // campaignId, seed (04 §5)
  readonly campaignVersion: string;       // the STARTING epoch, not in NewGameConfig — below
  readonly capturedUnder: string;         // the engine version that recorded the outcome
  readonly submissions: readonly Submission[];   // every attempt, accepted or not — §2.1
  readonly checkpoints?: readonly SessionCheckpoint[]; // a capture's live fingerprints — below, and §6
}

type Submission = ActionSubmission | AdoptionSubmission | ResultSubmission;

interface ActionSubmission {
  readonly actionId: string;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
}

/** A recorded content adoption (16 §5.6) — only adoptions that happened are recorded. */
interface AdoptionSubmission {
  readonly adopt: string;                 // the campaignVersion adopted
}

/** A trusted host's report (04 §4, S184), replayed through `reportResult`, never as an action. */
interface ResultSubmission {
  readonly result: ResultReport;
}
```

Every value is an **id or a primitive**, and ids are *stable once published* — a rename is a
migration ([`04-core.md`](04-core.md) §17). Nothing here is engine internals.

> **`campaignVersion` is where the game starts, not where it ends.** A session that adopted
> new content (16) carries content entries in its log; the fixture records each as an
> `AdoptionSubmission` at its position, and `campaignVersion` is the epoch before the first.
> A fixture with no adoption — every fixture written before content epochs — reads exactly as
> it always did, because `ActionSubmission` is the old `Submission` unchanged.

> **`checkpoints` is the one field that is not input, and the verdict never reads it.** A
> session records, as each log entry commits, a digest of the state that entry produced and of
> the engine events it emitted (04 §7.2). `captureSession` copies them into the fixture (08 §2);
> no other source writes the field, and a hand-written or regenerated fixture omits it. They are
> evidence of what was played, kept so §6's comparison can name the first entry a replay stopped
> matching. They are not part of "the same outcome" (§3), and §3.4 keeps them out of `Outcome`.

> **Why this is not `PlaythroughFixture` (04 §14).** Two fields that document needs and the
> determinism harness does not.
>
> `NewGameConfig` carries `campaignId`, `seed` and `audience` — **no `campaignVersion`**. The
> determinism harness does not need one: it runs against whatever the registry currently
> holds, and compares a build against itself in the same process. A cross-version oracle
> does need one, because "the same game" is only meaningful against a pinned content
> version, and because `unrunnable` (§6) has to be able to say *which* version went missing.
>
> `capturedUnder` exists for the same reason: a divergence report is not actionable without
> naming both engine versions that disagree. Neither field belongs on `NewGameConfig`, which
> is a *runtime* input — pinning them on the fixture keeps the core contract unchanged.
>
> **`capturedUnder` is `src/engine/package.json`'s own version** (W20 — Engine Versioning and
> Release Tags), read at the point a fixture is captured or regenerated. A fixture is always
> written with the version that recorded its outcome, never left blank or backfilled later.

### 2.1 Submissions, Not the Action Log

**A fixture records every submitted action, including rejected ones. The action log does
not.**

04 §4 is explicit that a rejected action leaves state unchanged and appends nothing to
`actionLog` — `seq` is the log's length, so the next attempt reuses it. That rule is correct
for replay determinism and it makes `actionLog` **unusable as a submission history**: the
rejections are simply not in it.

Reusing it here would have been self-defeating. §3 promises one `Decision` per submitted
action and §6 continues past a rejection specifically to see whether a later action
recovered — neither of which is possible from data that excludes rejections. So the fixture
carries its own `submissions` list, and `Decision[]` is exactly parallel to it.

The relationship to 04 §14 is then clean: filtering `submissions` to the accepted ones —
accepted actions and the adoptions, which are recorded only when they happened —
reconstructs an `actionLog`, so a `ReplayFixture` can always produce a `PlaythroughFixture`,
but not the reverse.

Contrast the save path, which carries state and therefore carries the whole versioning
problem — `saveFormatVersion`, `serializationVersion`, `replayCompatible` (04 §10.2). A
migrated save is explicitly **not** replay-compatible, because its action log can no longer
be guaranteed to regenerate it.

> **So cross-version replay largely sidesteps migration.** A fixture from an older engine
> is still a valid *input* to a newer one, because the newer engine still knows what a
> campaign id and an action id are. This is the opposite of the save story and it is worth
> stating plainly, since the two are easily conflated: **replay old inputs, never old
> state.**
>
> The exception is real but narrow: a fixture whose campaign no longer exists, or whose
> starting or adopted version has been withdrawn, cannot run at all. §6 treats that as a
> distinct result rather than a failure.

---

## 3. What "The Same Outcome" Means

Bytes cannot be the comparison, since serialization is allowed to change. So the oracle
compares an **`Outcome`** — a deliberately small projection built only from vocabulary the
platform has already promised to keep stable.

```typescript
interface Outcome {
  readonly finalStatus: GameStatus;          // active | ended | abandoned (04 §2)
  readonly acceptedActions: number;          // how far the log got before diverging
  readonly decisions: readonly Decision[];   // one per SUBMISSION, in order — §2.1
  readonly achievements: readonly string[];  // unlocked ids, sorted — §3.2
  readonly terminal?: unknown;               // the kind's terminal identity — §3.3
}

type Decision = ActionDecision | AdoptionDecision | ResultDecision;

interface ActionDecision {
  readonly index: number;                    // 0-based position in submissions — §3.1
  readonly seq: number | null;               // the accepted log position, null if rejected
  readonly actionId: string;
  readonly accepted: boolean;
  readonly reason?: ReasonCode;              // set iff rejected (04 §12)
}

interface AdoptionDecision {
  readonly index: number;
  readonly seq: number | null;               // the content entry's position, null if pinned
  readonly adopt: string;
  readonly accepted: boolean;                // false: the kind now refuses — a divergence (16 §5.6)
  readonly reason?: ReasonCode;              // set iff refused
}

interface ResultDecision {                   // S184
  readonly index: number;
  readonly seq: number | null;               // the result entry's position, null if refused
  readonly resultId: string;
  readonly accepted: boolean;
  readonly reason?: ReasonCode;              // set iff refused
}
```

**Every field is stable across versions by an existing decree, not by hope:**

- `GameStatus` is a closed three-value union (04 §2).
- **`ReasonCode`s are additive and never renamed** (04 §12) — saves and replay logs
  reference them, so a rename already breaks old data and is already forbidden. That makes
  them the ideal cross-version vocabulary: the platform guarantees their meaning survives
  exactly as long as this oracle needs it to.
- Achievement ids are stable published ids (04 §17), read as §3.2 describes.
- `acceptedActions` is a count of accepted *actions*; an adoption or a host's result is a log
  entry but not an action, and appears only in `decisions`.

### 3.1 `index`, Because `seq` Is Not Unique

A rejected action does not advance `seq` (04 §4), so two rejected submissions at the same
position share one. `seq` therefore cannot identify a submission, and a divergence reported
at a `seq` would be ambiguous exactly where rejections cluster — which is where this oracle
is most useful.

`index` is the 0-based position in `submissions` and is unique by construction. `seq` is
retained as `number | null` because it is still the useful cross-reference into the action
log and into the observability stream (05 §5), and `null` states outright that a rejected
submission has no log position rather than leaving a repeated number to be misread.

### 3.2 Where Achievements Come From

`unlockedAchievements` lives in `kindState`, which is `unknown` to the core (04 §2), so a
pure-engine runner **cannot read it**. The profile store can — it is keyed
`campaignId + achievementId` (04 §7.1) and is kind-agnostic — but only if there is a profile
at all, and an anonymous session has none.

**So the runner needs a `ProfileStore` alongside the engine — but not the full `SessionStore`
a real client uses.** `finalStatus` and `terminal` (§3.3) both need the raw `GameState` itself
(`state.status`, `state.kindState`), and `SessionStore`'s client-facing surface
(`createInMemorySessionStore`, `src/engine/src/core/session/store.ts`) never returns one — a
client holds a `sessionId` and receives only a `Scene`/`PlayerView` projection (04 §7, 09 §1),
by design. The runner is not a client, so it is built the same way
`core/determinism/harness.ts`'s `runFixture` is: directly against `Engine`, driving
`createGame`/`submitAction` itself and reading `GameState` off the result.

Achievements still go through the exact tested path `createInMemorySessionStore` uses
internally, not a second reimplementation: `session/store.ts` exports `upsertAchievements`
for this reason, and the runner calls it with a fixed `profileId` after every accepted
submission, then reads the unlocked set from the `ProfileStore` once, after the last one.

> **Not `createSessionLayer`/`SessionHost` (06 §4) either — and no longer because it is
> unbuilt.** That composition root now ships (`src/engine/src/core/session/store.ts`,
> exported from the package root); `createInMemorySessionStore` remains beside it as the
> convenience wrapper for the default in-memory host. The runner still does not use either,
> for the reason above rather than for availability: it needs the raw `GameState` that no
> `SessionStore` returns, so it drives `Engine` directly the way
> `core/determinism/harness.ts` does.

### 3.3 `terminal` — Terminal Identity, and Only That

`finalStatus` records *that* a game ended. It cannot record *which* ending, because
`endingId` lives in `kindState`. Without it, a change that routes the last action to a
different ending — same decisions, same counts, same status — compares **equal**, and the
oracle reports `match` on exactly the kind of regression it exists to catch.

So, to solve *this* problem, `Kind` gains one member, mirroring `project` (04 §9) — `version`
and `migrateState` are a separate, later addition (W31, save migration), unrelated to the
replay oracle this section is about. **Built** — `04-core.md` §3 already carries it, and
every real kind assembly implements it:

```typescript
interface Kind<KState> {
  // …existing members (04 §3)…
  /** A minimal, cross-version-stable terminal identity. Ids only — never values. */
  outcome(state: KState): unknown;
}
```

**The constraint is what keeps it from becoming a false-positive generator.** A kind returns
*published ids* — `story-graph` returns `{ endingId }` (03 §8.5) — and never variable values, counts,
or anything a content rebalance legitimately changes. §3.4 stays the rule; `outcome` is the
narrow exception for terminal identity, not a door back to state comparison.

This was deferred in the first draft and the deferral was wrong: it traded a real, silent
miss for the avoidance of a hypothetical one.

**Nothing here is kind-specific**, which is the point — the oracle works for `story-graph`
and `simulation` alike with no *additional* `Kind` member beyond `outcome` and no per-kind
maintenance.

> **What `decisions` catches, and why it is the valuable field.** It records, for every
> action a player actually submitted, whether the engine took it and why not if it did
> not. That is the direct expression of *does this game still play the same way*: a choice
> that used to be available and is now gated flips one `accepted` from true to false, and
> names the `ReasonCode` that did it. A final-state comparison would report only that the
> game ended somewhere different, several turns later, with no indication of where it
> diverged.

### 3.4 What Is Deliberately Not in `Outcome`

- **Variable values.** Kind-specific, and they change for legitimate reasons — a rebalance
  is not a regression. Including them would make the oracle cry wolf on every content edit.
  This is the rule `terminal` (§3.3) is the single narrow exception to.
- **The event stream** ([`05-observability.md`](05-observability.md) §5). It is
  golden-fileable and it is a fine debugging aid, but event names are explicitly additive
  and retirable (05 §3.1), so the stream is *designed* to change. Comparing it would report
  intended additions as regressions.
- **`serialize()` bytes.** The whole reason this document exists (§1).
- **Checkpoint digests.** A fixture's `checkpoints` (§2) are digests of state and of the event
  stream, so they inherit both objections above, and a digest from one engine version says
  nothing about another. They are compared only by §6's diagnostic, only under the engine version
  that took them, and never by the verdict.

---

## 4. The Corpus

A committed set of fixtures, each with its recorded `Outcome`:

```text
fixtures/replay/
  bureaucracy-happy-path.fixture.json
  bureaucracy-happy-path.outcome.json     ← the oracle, reviewed like code
  bureaucracy-gate-blocked.fixture.json
  bureaucracy-gate-blocked.outcome.json
```

The outcome file is the artifact under review. A change to it is a **statement that the
game changed**, and it should read that way in a diff.

**Where fixtures come from**, in priority order:

1. **Confirmed bugs.** 05 §11 already establishes that a bug report *is* a
   `PlaythroughFixture`. Every fixed bug should leave one behind — the case that broke is
   the case most worth watching.
2. **Definition-of-Done paths.** Each MVP §5 playable box is a fixture: the arc completed,
   the loop traversed, the gate reached, the achievement unlocked.
3. **Deliberate edge cases.** A rejected action, an unknown action, a start that settles
   straight to an ending (04 §11, Tier 2 `no_reachable_choice`).

**A fixture records `capturedUnder` and `campaignVersion` (§2).** Not to migrate anything —
§2 explains why that is unnecessary — but so a divergence report can name which engine
versions disagree, and so `unrunnable` can distinguish a withdrawn campaign from a missing
version of one.

> **Plain JSON files, not vitest snapshots — a deliberate divergence from `04-core.md` §14.**
> The determinism harness's golden files are `toMatchSnapshot()`, and that choice was right
> there: a golden `serialize()` blob has no reviewable content of its own, so letting the
> tooling manage it costs nothing. An `Outcome` diff is the opposite — it is the artifact a
> human reads to decide *intended change* versus *regression* (§7), and `vitest -u` rewrites
> every snapshot in the suite in one keystroke. That is exactly the rubber-stamp failure mode
> §7 exists to prevent: regenerating must be a deliberate, reviewed, **single-fixture**
> operation, never a sweep. Plain committed JSON, regenerated one file at a time by a named
> script or manual edit, keeps that true structurally rather than by discipline.

---

## 5. Prerequisite: A Controllable `IdSource` {#prerequisite-a-controllable-idsource}

Cross-version replay requires `createGame` to be reproducible, and until
[`06-extensibility.md`](06-extensibility.md) §5.1 named the `IdSource` port it was not:
`gameId` came from nowhere specified and `seed` was "store-generated".

The runner supplies a **counting `IdSource`**, so `gameId` is fixed and any seed the
fixture omits is derived rather than random. Without it the oracle would have to exclude
game identity from comparison and could not replay creation at all — it would have to start
one action in, which is exactly where several interesting divergences live.

**Already built, as a test-local helper.** `createCountingIds()` exists in
`src/engine/src/mcp/server.test.ts`, with independent counters for `newGameId`/`newSeed` (fixed
in PR #72, addressing a review finding on PR #71). It is promoted to shared test support — so
the runner and every corpus test import one definition rather than each defining its own — as
part of building the corpus (§4).

---

## 6. The Runner and Its Verdicts

```typescript
type ReplayVerdict =
  | { kind: "match" }
  | { kind: "diverged"; at: number; capturedUnder: string;
      expected: Outcome; actual: Outcome }
  | { kind: "unrunnable"; reason: "campaign_withdrawn" | "campaign_version_missing" };
```

The runner resolves the fixture's `campaignVersion` and every adopted version through the
archive it is given (16 §4.1; with none, the registry alone), runs against the `Engine` and
`ProfileStore` its context carries (§3.2; `createReplayContext`, below), creates a game with
`createGame(config, fixture.campaignVersion)`, submits each `Submission` in order — an action
through `submitAction`, an adoption through `adoptContent` — builds an `Outcome`, and compares.

> **`campaign_version_missing` widened rather than renamed.** It now means *any* version the
> fixture names — the start or an adoption — does not resolve. The verdict type is public and
> three suites switch on it, and widening a trigger costs nothing a rename would not.

**Withdrawal is read from the registry; every named version from the archive.** The pre-check,
before `createGame`, reports `campaign_withdrawn` when the runner's registry lacks the campaign
id — an archive resolves pairs and cannot enumerate ids, so it cannot say one is gone. Otherwise
every named version must resolve through `engine.content.resolve` to a campaign carrying that
exact version, or the verdict is `campaign_version_missing`. An adoption submission naming the
version the game is already on is a malformed fixture, not a divergence: adopting it appends no
entry and so has no `seq`, capture never records one, and the runner throws, as it does on a
missing seed (`90-decisions.md`, 2026-10-09, S135).

**A host builds the runner's context with `createReplayContext(engine, registry)`**
(20-contract §19, S140). `registry` is the host's current publication, because that is where
withdrawal is read. A registry resolved at the fixture's own version always holds the
campaign, so it can never report `campaign_withdrawn`.

`at` is the **`index`** of the first differing `Decision`, not a `seq` — §3.1 explains why
`seq` cannot serve. `capturedUnder` comes from the fixture, so a divergence report names both
engine versions that disagree rather than only the one running.

**Three verdicts, deliberately, rather than pass/fail:**

- `match` — the game plays as recorded.
- `diverged` — it does not, and `at` is the `index` of the first differing `Decision` (§3.1),
  so the report points at the submission that changed rather than at the end of the game.
- `unrunnable` — the fixture's content is gone (§2). **Not a failure**, because a withdrawn
  campaign is a legitimate content decision, and reporting it as a regression would train
  the team to ignore the suite. It is reported and counted separately.

**A rejected action does not stop the replay.** The runner submits every logged action and
records each `Decision`, because the interesting signal is often that a *later* action
recovered or did not. Stopping at the first rejection would discard it.

### 6.1 Where a Captured Session Stopped Matching

The verdict says whether a fixture still plays the same. It cannot say where a replay first
departed from what was played. A changed random draw can alter state many entries before any
`Decision` differs, and a change to an event's data alters no `Decision` at all. A captured
fixture carries the checkpoints its session recorded live (§2), and `/authoring`'s
`compareCheckpoints(ctx, fixture)` (20-contract §19) replays the fixture and checks them, entry
by entry:

- `equal` — every checkpoint taken under this engine version matched; `compared` counts them,
  and `skipped` counts those from other versions.
- `differs` — the first entry, in log order, whose replayed digest is not the recorded one:
  `seq`, the submission `index` that committed it, and which digest (`state` is checked before
  `events`) with both values. `actual: null` means the replay never committed that entry.
  Start reading at `index`: the cause is in that entry's resolution, not later.
- `not_comparable` — no checkpoint was taken under this engine version, so nothing was
  replayed. Re-capture under this build to compare.
- `unrunnable` — the runner's own gates refused, as the verdict would.

**It is a diagnostic beside the verdict, not a second oracle.** Run it on the same build that
captured the session, after the verdict, to locate a divergence or to explain a `match` whose
events moved. It never changes a `ReplayVerdict`. The committed corpus (§4) carries no checkpoints
today, and a promoted capture's would be skipped by every later engine version rather than
compared, so §3.4 holds across versions.

---

## 7. Intended Change Versus Regression

The oracle cannot tell them apart, and should not try. It reports a divergence; a human
decides which it is.

The workflow makes the decision explicit and reviewable:

1. The suite reports a divergence with its `at` and both outcomes.
2. Either the change was unintended — fix the engine — or it was intended, and the
   committed `.outcome.json` is regenerated **in the same commit as the change that caused
   it**.
3. That regeneration is never automatic. A command that silently rewrites every outcome
   file turns the oracle into a rubber stamp, which is the failure mode this whole document
   exists to avoid.
4. At release time the same decision is made once more, against the newest published release
   rather than the previous commit. `src/engine/fixtures/replay-acknowledgements.json` is
   `{ "baseline": "<tag>", "fixtures": { "<fixture name>": "<reason>" } }`: each entry names a
   pair whose bytes the candidate changed or dropped since that baseline, with the reason. Its
   entries count only against the baseline they name, and an entry for a pair that did not
   change fails the release, so an approval never outlives its change (§8, S143).

> **The diff is the deliverable.** An outcome file changing from `accepted: true` to
> `accepted: false, reason: "requirement_unmet"` at `seq: 4` is a reviewable sentence: *the
> fourth choice in this arc is now gated.* That is the artifact worth having, and it is why
> `Outcome` is small — a large one produces diffs nobody reads.

---

## 8. Where This Runs

Not on every commit. The corpus grows without bound and most changes cannot affect it.

- **On changes to `src/engine/src/core/` or `src/engine/src/kinds/`** — the code that can
  alter a game ([Engine Package](/docs/guide/engine-package)).
- **On every release tag**, against the newest published release's corpus, which is the
  comparison the oracle is actually for. It **gates publication**: the `Replay` stage of
  `build/Invoke-EngineRelease.ps1` runs before Pack in `release-engine-package.yml`, in publish
  and validate mode alike, so a candidate that does not replay the newest `v*` tag at or below
  it whose version the registry reports as published never reaches Publish. A tag that was
  never published is never a baseline, since its outcomes were never released. A registry
  that cannot be asked, a missing baseline, a baseline with no pairs, a pair no suite
  compared, and an unacknowledged change each fail it; nothing skips it (S143). The **consumer
  matrix** runs after this comparison and before publication: each required entry of
  `release/consumer-matrix.json` runs in its own job holding `contents: read` and no secret, and
  the publish job — the only one holding `packages: write` — needs its verdict (S153, S154).
  The engine's own `consumer-smoke` entry binds by digest like every other archive entry: the
  release job's Consumer stage records the SHA-256 of the exact file it installs, and the
  verdict credits the entry only when that is the record's `archiveSha256`. A publish run that
  installed any other archive fails it; a validation run between releases, which packs a later
  `src/engine`, reports it as one a publish would refuse and passes, as the matrix guard does
  (S175).
- **Never as a merge gate on documentation-only changes**, which is most of this
  repository's traffic today.

**`.github/workflows/ci.yml` has no path filters** — it runs the full `engine` job (typecheck,
lint, test) on every `pull_request` and every `push` to `main`, documentation-only changes
included. Its tag-triggered `replay` job ran beside publication rather than before it, and was
removed when the release workflow took the comparison over (S143). The path-filtered core/kinds
trigger above is still unbuilt: the `engine` job compares each build against its own corpus,
and only a release, or a validation run of one, compares against the last published one.

---

## 9. Deferred

- **Session capture from a deployment** — the second half of the original idea, now
  specified separately in [`08-session-capture.md`](08-session-capture.md). It produces
  exactly the `ReplayFixture` above and needs no new format; what it needed was a privacy
  contract, which is why it is its own document and is gated on the hosting layer rather
  than on anything here.
- **Widening `Kind.outcome` beyond terminal identity** — the member exists (§3.3) and is
  deliberately confined to published ids. Letting a kind contribute counts or values would
  make the oracle sensitive to content rebalancing, which §3.4 exists to prevent. Revisit
  only against a divergence that terminal identity provably missed.
- **Bisecting a divergence across versions** — given a `diverged` verdict, finding the
  commit that caused it. Ordinary `git bisect` over the replay command covers this without
  new engine work.
- **Cross-*kind* replay** — meaningless: a fixture names a campaign, and a campaign names
  exactly one kind (02 §1).
<!-- human-doc:end -->

<!-- human-doc:start path="engine/08-session-capture.md" -->
---
sidebar_label: Session Capture
---

# Session Capture — Turning a Played Session Into a Fixture

**Document status:** Revision 2 — the capture operation (§2.1) and the fault-trigger bound (§5)
are settled, and so is `simulation`'s value review (§3.2). The capture operation ships
(`SessionLayer.captureSession`, S139); the host's part (§8) stays post-MVP, gated on the hosting
layer.
Revision 1 specified what a fixture may hold.

**Reading order:** after [`07-replay.md`](07-replay.md), which defines the fixture this
produces and the oracle that consumes it. [`05-observability.md`](05-observability.md) §3.2
sets the privacy rule this extends.

> **Scope of this document**
>
> How a session played on a real deployment becomes a `ReplayFixture` — what is taken, what
> is refused, when it may be taken at all, and how long it lives.
>
> It is **mostly a privacy contract**, not a mechanical one. The mechanics are already
> settled by 07; nothing new is needed to *replay* a captured session. What needs deciding
> is what may be captured from a person and kept.

---

## 1. Why This Is Separate From Replay

07 §9 deferred this deliberately, and the reason holds: the two share a runner and almost
nothing else.

| | Replay oracle (07) | Session capture (here) |
|---|---|---|
| Input | Fixtures **you wrote** | Sessions **someone played** |
| Risk | A false positive wastes an afternoon | A mistake exposes a person's behaviour |
| Blocked by | Nothing — it is engineering | Consent, retention, jurisdiction |
| Needed when | The second engine version exists | A deployment has real players |

**It is gated on the hosting layer, which MVP §4 defers entirely.** There is nothing to
capture from a local text client that the developer did not type themselves. Specifying it
now is worth doing because the *shape* of what may be taken constrains the session store and
the observability boundary, and both are being built — but nothing here is MVP work.

---

## 2. What Is Captured

**A `ReplayFixture` (07 §2), and nothing else.** Capture invents no format:

```typescript
interface ReplayFixture {          // 07 §2, unchanged
  readonly name: string;
  readonly config: NewGameConfig;         // campaignId, seed, kindProfileData — nothing else
  readonly campaignVersion: string;       // the starting epoch (16 §5.6)
  readonly capturedUnder: string;         // engine version
  readonly submissions: readonly Submission[];
  readonly checkpoints?: readonly SessionCheckpoint[]; // as the session recorded them — below
}
```

That it needs no new type is the strongest argument for this design. A captured session is
byte-for-byte the same artefact the test suite already runs, so a support case reproduces
with no translation step and can be promoted into the corpus without conversion (§7).

A session that adopted new content (16) is captured with an `AdoptionSubmission` (07 §2) at
each content entry's position. That is not a new format — the union is 07's — and an adoption
carries no caller input to filter: its only value is a version the store chose from the host's
channel, never one a client sent.

**A session that is not replay-compatible is not captured.** A `StoredSessionRecord` with
`replayCompatible: false` has passed through a migrated load (04 §10.2), and its log no longer
regenerates its state, so a fixture made from it would replay actions on content it does not
name. Capture reads the flag from the session record and refuses, as `branchSession` does
(04 §7.4). A session whose log carries a migration entry (16 §3.5) is the case readable from the
log — the entry implies the flag, and a migration is not a step replay can perform. The flag also
covers the case the log cannot show: a session migrated before it ever adopted, or in kind shape
only, carries no entry.

**A profiled session is captured with the input it was created from.** The fixture's
`config.kindProfileData` comes from the session record's `initialization` (04 §7.2), never from
the profile as it is now. A record that predates that field is refused where `branchSession`
refuses it (04 §7.4), because the creation input is lost.

**A captured session carries the checkpoints it recorded while it was played.** Each is an
entry's `seq`, the engine version that committed it, and two digests: one of the state that entry
produced and one of the engine events it emitted (04 §7.2). Capture copies the record's
checkpoints for the entries it retains and takes none of its own, since its replay could only
agree with itself. A session with none — loaded from a save, or recorded before the field existed
— is captured without them. Capture never refuses for a missing checkpoint. They are what lets
07 §6.1 name the first entry a replay stopped matching.

### 2.1 The capture operation

**Capture is one engine operation, `SessionLayer.captureSession(sessionId, name)`, and it returns
the fixture and nothing else.** It sits beside `forget` on the host-only layer
([`06-extensibility.md`](06-extensibility.md) §4), not on `SessionStore`, for the reason in §4: the
fixture carries the seed, and the seed never crosses the projection. A client that could call
capture could read the seed, and with it every future draw in the session. So capture is not an
MCP tool, and the client contract's one-to-one coverage (09) is unchanged.

| Step | What happens | Refused with |
|---|---|---|
| 1. Hold | The session is read on its own queue, after every queued command settles, exactly as `branchSession` reads its source | `unknown_session` |
| 2. Admit | The same gates as branching: `replayCompatible`, no migration entry, an `initialization` where the kind has profile data, every epoch the log names still held | `invalid_state`, `unknown_campaign` |
| 3. Replay | The whole log is replayed from `{campaignId, seed, kindProfileData}` at the starting epoch, every action and adoption in order | `history_not_replayable` — an action the kind now refuses; `invalid_state` — a content entry that no longer adopts |
| 4. Build | `config`, `campaignVersion`, `capturedUnder` (the running `ENGINE_VERSION`), one submission per log entry, and the retained entries' recorded `checkpoints` when there are any, with the caller's `name` | — |

**Steps 1–3 are `branchSession`'s, shared rather than copied.** The two operations make the same
claim — *this log reproduces this session* — and two copies of the refusals would drift, which is
how this project's defects usually start. Branching replays a prefix and writes a new session from
it. Capture replays all of it and writes nothing. Step 3 is not optional for capture: a fixture whose
log the current engine refuses would come back from 07's runner as a rejected submission rather
than the session, which is a false bug report.

**Capture does not compare the replayed state with the stored one.** A difference would be a
determinism defect, which 04 §14's harness owns. Branching does not compare either. The fixture
reproduces the log, and the log is the session's identity (04 §4).

**The operation writes nothing.** Storing a fixture, keeping it for the §6 window, and mapping it to
an account are the host's (§8). The engine has no capture store, so it has no retention to
enforce.

**`name` is the caller's, and it must not identify anyone.** It must not be derived from the session
id, the profile, or the account: that would put §3.1's identity back in through the label. The host
picks an opaque name, and promotion (§7) renames it after the bug.

**The outcome baseline is not part of capture.** 07's golden `Outcome` is produced at promotion,
by replaying the fixture under `capturedUnder`. That is deterministic, so a baseline taken at
capture would carry nothing extra. Producing the baseline at promotion also keeps capture's
return value to a fixture that holds nothing but replay input.

---

## 3. What Is Refused

Three rules, and the second is the one that makes the first honest.

**3.1 No identity.** `profileId`, `sessionId`, account identifiers, addresses, and host
metadata are never written into a fixture. They live on the session store's own record
(04 §7) and stay there. A fixture names a *campaign* and a *seed*, never a person. A
checkpoint adds none: its digests are taken with `gameId` normalized away, and it carries only
`seq` and an engine version besides.

**3.2 Only declared params.** `ActionParams` is
`Readonly<Record<string, string | number | boolean>>` (04 §7) — **arbitrary caller-supplied
keys and values.** Capturing them verbatim would put whatever a client chose to send into a
stored artefact, which is exactly the hole
[`05-observability.md`](05-observability.md) §8 closed for `actionId`.

> **So a fixture carries only the parameters the kind declares, and the kind enforces it at
> submission, not capture.** Every kind rejects a param key its contract does not declare for
> that action, with its own `unexpected_params` (04 §3). A rejected action appends nothing to
> the log (04 §4), and capture reads the log, so every logged action's params are declared by
> construction. Capture copies them verbatim and filters nothing. For a `story-graph` choice
> that declares none (03 §4), this reduces to *no params are captured*.
>
> **Capture does not filter, because a filter breaks replay.** Dropping a key the kind read
> changes the outcome, so the fixture would no longer reproduce the session it came from. A key
> the kind silently ignored could be dropped safely, but 04 §3 forbids ignoring one. The rule
> can therefore only hold where the parameters are judged, which is `advance`. A
> declared-parameter member on `Kind` would be a second copy of each kind's validator, the
> same objection 12 §7 makes to `validateCommand`.
>
> The same holds for an `actionId` that resolves to no declared action. It is rejected
> (`unknown_action`), never logged, and so never captured, for the reason 05 §8 drops it
> from events: an unmatched id is caller-supplied text.
>
> **Values are each kind's own review, and every kind has done it.** A declared string key could
> still carry free text if a kind accepted the value without checking it. Each kind therefore
> checks every string it logs against an id the campaign or the session minted:
>
> | Kind | How a logged string value is bounded |
> |---|---|
> | `story-graph` | A string param is an `enum`, checked against its declared `values` before anything is applied (03 §4, §8.2 step 0) |
> | `world-graph` | Every id is checked against content or state before anything is applied (12 §6) |
> | `simulation` | `plan.add` checks `targetId` against its `actionType`'s domain and `choiceId` against the pending response, and refuses a miss with `unknown_target` (10 §4). It used to defer that check to `end_week`, which let a caller's text sit in the plan and the log |
>
> The bound is *issued*, not *valid*. A target that is a real id but cannot be afforded, or whose
> requirements are not met, is still `end_week`'s to resolve or reject. Being a real id is enough
> to keep caller text out of the log. Numbers and booleans carry no free text and are outside the
> review.

**3.3 No timing.** No wall-clock, no durations, no inter-action intervals. They are not
replay inputs (04 §2 keeps clocks out of `GameState` entirely), and timing is behavioural
data with no compensating value here. Checkpoints are no exception. Their `events` digest covers
engine events, not the stamped records a host sink receives (05 §6), so no timestamp, span or
attempt counter enters it.

---

## 4. The Seed Is the Sharp Edge

A fixture must carry its seed — `{seed, submissions}` is the whole replay input, and without
it nothing reproduces. But a seed plus a submission list reproduces **one specific person's
session exactly**, which is precisely what makes it useful and precisely what makes it
sensitive.

There is no clever way out of this, and the document does not pretend otherwise:

- A fixture is **personal data** while it is a capture, and must be handled as such —
  access-controlled, retained under §6, deleted on request.
- It stops being personal data only when it is **de-identified by review** at promotion
  (§7), which for a story-graph fixture is usually automatic: campaign id, seed, and a list
  of choice ids carry nothing about who made them once identity (§3.1) is absent.
- A fixture is never attached to a public issue, a shared log stream, or anything an
  operator can read casually. That is a wiring rule, like the sink-selection rule in
  05 §10.

**A checkpoint discloses nothing the fixture does not already reveal.** Each digest is of state
and events that the fixture's own seed and submissions reproduce exactly, so anyone holding the
fixture can compute every checkpoint in it. Holding the checkpoints without the fixture reveals
less, since a digest cannot be reversed. They change none of the rules above: a fixture that
carries them is personal data until promotion, like one that does not.

**A per-session overlay's version is as sensitive as the seed.** A host that serves one player
a private resolution (16 §4.2) makes that `ResolutionId` an identifier of the player's content,
and a fixture naming it is personal data on the same terms. It also cannot be promoted (§7)
until the overlay's content is itself reviewed and committed where the corpus can resolve it:
a promoted fixture that names a resolution only one host's archive holds is permanently
`unrunnable` everywhere else.

---

## 5. When a Capture May Be Taken

Two triggers, both narrow:

| Trigger | Who | Bound |
|---|---|---|
| **On an engine fault** | Automatic | Only on `error`-severity events (05 §7) — a settle guard trip, a rejected envelope. Not on ordinary rejected actions, which are normal play |
| **On explicit report** | The player, or an operator acting on their report | One session, named |

**Never as background collection.** Capturing every session because it might be useful is
what turns a debugging tool into surveillance, and the oracle does not need volume — 07 §4
wants a small corpus of *meaningful* fixtures, not a large one.

**A fault capture takes the logged history, not the faulting submission.** A submission that
faulted appended nothing to the log, and capture reads the log (§3.2: acceptance is declaration).
So the fixture reproduces the session up to the state the fault happened in, and stops there.
Whoever investigates replays it and then makes the faulting call, which the host's fault event
records. Two consequences, stated so neither is mistaken for a gap:

- **The faulting call's params are not in the fixture.** They were never accepted. If a fixture
  carried them, a value the kind never judged would be stored — the leak §3.2 closes.
- **A rejected save blob (`core.deserialize.rejected`) is not reproduced.** No submission produces
  that blob, so a capture of that session covers the play, not the bad blob. Handling the blob is
  the host's business under §8.

A fixture that ended *on* the faulting submission, with the fault as its expected outcome, would
need a fault entry in 07's `Outcome`. `runReplayFixture` has no such entry, and a thrown guard
would crash it rather than be recorded. That is deferred under §9.

---

## 6. Retention

- **Bounded by default.** A capture that has not been promoted (§7) within its retention
  window is deleted, and the window is short — measured in days, not indefinitely "until
  someone looks."
- **Deletion on request removes captures too.** A capture is derived from a person's play,
  so a deletion request must reach it. Because captures carry no `profileId` (§3.1), the
  *store* must maintain the capture-to-account mapping outside the fixture — which is the
  hosting layer's job and is named as such in §8.
- **Deleting a capture never deletes a promoted fixture** — see §7 for why that asymmetry is
  deliberate and what it costs.

---

## 7. Promotion Is a One-Way Door

07 §4 says a confirmed bug becomes a committed golden fixture. **Committing to git is
permanent**, and this is the moment that matters most:

> **Promotion is a reviewed, human step. A capture is never promoted automatically.**

At promotion the reviewer confirms identity is absent (§3.1), including from the `name` the host
gave it (§2.1). Replaying the fixture already proves no undeclared key and no unissued id
survives (§3.2), since the kind rejects both. The reviewer renames the fixture to describe the
*bug* rather than the session, and records the golden `Outcome` by replaying it under
`capturedUnder` (07 §4). What is committed is then a test artefact, not a record of a person.

The asymmetry with §6 is deliberate and worth stating: retention deletion cannot reach a
promoted fixture, because it is in the history of a public repository. That is exactly why
promotion is gated on review rather than convenience — the moment before commit is the last
one at which the decision is reversible.

---

## 8. What the Hosting Layer Owns

Named so the boundary is not assumed:

- **Lawful basis and consent** for capturing play, and how it is presented.
- **The capture-to-account mapping** that makes §6 deletion possible without putting
  identity in the fixture.
- **Jurisdictional retention limits**, where they are shorter than the default.
- **Access control** on stored captures.

None of that is engine work. The engine's obligation is to make a fixture that is *safe to
keep* — which is what §3 is for — and to make sure nothing in the replay path needs anything
more.

---

## 9. Deferred

- **A fixture that ends on its fault.** §5 takes the history before a fault and leaves out the
  faulting call. To carry that call, with the fault as its expected result, 07's `Outcome` needs
  a fault entry, and `runReplayFixture` has to record a thrown guard instead of crashing. Reopen
  this when such an entry is proposed for 07.
- **Automatic de-identification checks at promotion.** §7 is a human step. Replay now rejects an
  undeclared key and an unissued id (§3.2), so neither needs a lint. What remains is
  the fixture's `name`, the one field no kind judges. A check on it is worth adding once there
  is a corpus to run it against.
- **Capture from clients other than the hosted one.** A self-hosting operator running their
  own deployment has their own obligations; this document does not attempt to specify them.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/09-clients.md" -->
---
sidebar_label: Clients
---

# Clients — The Contract

**Document status:** Revision 2 — browser-demo obligations added after the MVP

**Reading order:** after [`04-core.md`](04-core.md) §7 (the session store, which is the only
surface a client touches) and §13 (the MCP tools). This makes operational a rule the other
documents assert four times and never define.

> **Scope of this document**
>
> What a client may do, what it must not, and how that is *verified* rather than asserted.
> Defines the **API coverage checklist** that `MVP.md` §5 and `TODO.md` W16 both require and
> neither specifies.
>
> It covers the text client and the MCP server, which are the MVP's two, and the public
> browser demo specified in [`13-playable-web-demo.md`](13-playable-web-demo.md). Mobile and
> Discord remain deferred and inherit this contract unchanged when they arrive.

---

## 1. The Rule, Made Testable

*"Clients present state and submit choices. No game logic, ever"* (architecture §1) is
repeated in `01-vision`, `04-core` §1 and §13 — and nowhere is it said what counts as game
logic. Stated as a testable invariant:

> **Two different clients, given the same campaign, seed, `IdSource` and action sequence,
> must produce byte-identical `serialize()` output.** A client contributes nothing to the
> game but the order of the actions it submits.

> **The `IdSource` belongs in that list, and leaving it out made the test impossible.**
> `gameId` is a serialized envelope field (04 §2) drawn from the `IdSource` port, whose
> default is deliberately random (06 §5.1) — so two independently created sessions differ in
> their first field no matter how identically they play. The test fixes a **counting
> `IdSource`** for both runs, the same way the replay oracle does (07 §5). Normalizing
> `gameId` out afterwards would work too and is worse: it weakens the assertion to hide a
> setup detail.

That is not a new test. `MVP.md` §5 already requires the identical arc to complete through
the text client and through MCP; this states *why* that box is the load-bearing one — it is
the client contract's proof, not a convenience check.

The corollary is the useful working rule: **a client is a projection of the session store,
never a participant.** If removing the client and driving the store directly would change
the game, the client is doing something it should not.

---

## 2. The Only Surface

A client calls `SessionStore` ([`04-core.md`](04-core.md) §7) and nothing else. It does not
import the pure engine, a kind, the registry, or the projection machinery — the dependency
arrow in 04 §1.1 points downward and clients are above everything.

| Operation | Kind | Returns |
|---|---|---|
| `listCampaigns(profileId?)` | Query | `Promise<CampaignCatalog>` (04 §7.3) |
| `getScene(sessionId)` | Query | `Scene` |
| `getView(sessionId)` | Query | `PlayerView` |
| `getStrings(sessionId)` | Query | `StringTable` |
| `createSession(config)` | Command | `SessionHandle` |
| `resumeSession(sessionId)` | Command | `Scene` |
| `submitAction(sessionId, actionId, params?)` | Command | `SessionActionResult` |
| `previewAction(sessionId, actionId, params?)` | Query | `SessionActionResult` |
| `saveGame(sessionId)` | Command | `SaveHandle` |
| `loadGame(saveId)` | Command | `SessionHandle` |

Three of those are recent corrections that this contract forced, and each was a hole a
client would have fallen into:

- **`getStrings` exists because every client-facing type carries `LocKey`s.** A client
  restricted to this surface had no way to resolve `labelKey`, `titleKey` or an
  `OutcomeMessage` — the contract as first written could not be implemented (04 §7). The
  catalog carries its own table for the same reason one layer earlier: `titleKey` has no
  session to resolve against (04 §7.3). Under content epochs the table spans every epoch the
  session has run on and only grows (16 §5.7), so a key a client already holds never stops
  resolving, and a key its cached table lacks means *fetch the table again*.
- **`submitAction` returns `SessionActionResult`, not `ActionResult`.** The latter's success
  value is the *envelope* — seed, action log, opaque `kindState` — so returning it would put
  raw state past the projection boundary and make §6 a convention rather than a guarantee.
- **`createSession` takes `CreateSessionConfig`.** It previously took `NewGameConfig`, which
  has no `profileId`, so no client could start the profiled session MVP §5 requires.

---

## 3. What a Client May and May Not Do

| May | May not |
|---|---|
| Render `Scene` text and the action list the engine returned | **Decide which actions are available** — `availableActions` already did |
| Show a disabled action with the reason the engine supplied | **Evaluate a `Condition`**, or any requirement, itself |
| Resolve a `LocKey` against the string table for display | **String-match English** to infer meaning (04 §12) |
| Format numbers and dates for the player's locale | **Compute a consequence**, clamp a variable, or advance a turn |
| Keep the latest `Scene`/`PlayerView` to render | **Reason over accumulated state** to predict or pre-empt the engine |
| Show an error's localized message | **Retry a rejected action automatically**, or reinterpret a `ReasonCode` |
| Offer save/load through the store | **Persist game state itself**, in any form |

> **The sharpest line is the second row.** A client that hides an action because it believes
> the requirement is unmet has reimplemented the requirement — and will disagree with the
> engine the moment either changes. `availableActions` returns what is available *and* what
> is shown-but-disabled with its `requirementFailKey` (03 §4, §9); rendering that faithfully
> is the whole job.
>
> Note this also means a client never sees a `showWhen`-hidden choice at all, and must not
> try to discover one: submitting an unknown id returns `unknown_action`, deliberately
> indistinguishable from a hidden one (03 §8.3).

**On caching.** Holding the last `Scene` to redraw is presentation. Accumulating state to
decide anything is logic. The test is §1's: if the cache changed what got submitted, it was
logic.

---

## 4. The API Coverage Checklist

`MVP.md` §5 requires *"No game logic lives in either client — verified by the API coverage
checklist."* This is that checklist.

**Every public `SessionStore` operation must be exercised by an automated test driving the
real client**, not by inspection and not by a unit test of the store. One row per operation,
one column per MVP client:

| # | Operation | Text client (W16) | MCP tool (W17) | Simulation kind (W50) | Browser client (Adventures) | Hosted transport (Platform G1/S5) |
|---|---|---|---|---|---|---|
| 1 | `listCampaigns` | ☑ | `list_campaigns` ☑ | ☑ | ☑ | ☑ |
| 2 | `createSession` | ☑ | `start_game` ☑ | ☑ | ☑ | ☑ |
| 3 | `resumeSession` | ☑ | `continue_game` ☑ | ☑ | ☑ | ☑ |
| 4 | `getScene` | ☑ | `get_scene` ☑ | ☑ | ☑ | ☑ |
| 5 | `getView` | ☑ | `get_state` ☑ | ☑ | ☑ | ☑ |
| 6 | `getStrings` | ☑ | `get_strings` ☑ | ☑ | ☑ | ☑ |
| 7 | `submitAction` | ☑ | `choose` ☑ | ☑ | ☑ | ☑ |
| 8 | `previewAction` | ☑ | `preview_action` ☑ | ☑ | ☑ | ☑ |
| 9 | `saveGame` | ☑ | `save_game` ☑ | ☑ | ☑ | ☑ |
| 10 | `loadGame` | ☑ | `load_game` ☑ | ☑ | ☑ | ☑ |
| 11 | `listSaves` | ☑ | `list_saves` ☑ | — | — | ☑ |
| 12 | `branchSession` | ☑ | `branch_session` ☑ | — | — | ☑ |
| 13 | `deleteSave` | ☑ | `delete_save` ☑ | — | — | ☑ |
| 14 | `deleteSession` | ☑ | `delete_session` ☑ | — | — | ☑ |

**Rows 11–13 are 04 §7.4's session lifecycle operations (W99)**, added after the ten the MVP
shipped with. The Simulation-kind and Browser client columns are unticked for them, honestly
rather than by omission: neither companion had this lifecycle surface to exercise as of that
unit, and its own reconciliation is the one that ticks these boxes when it happens — the same
treatment the Browser client column already gets below. The Hosted transport column is ticked:
Platform's replay fixture drives all three.

**Row 14 is 04 §7.4's `deleteSession` (S202).** Its two unticked columns are unticked for the
reason above, and Platform's replay fixture drives it too.

**The "Hosted transport" column is `SubZeroDev.Platform`'s G1**, the fifth column S5 adds — every
row driven over the network through the hosted JSON wire and compared byte for byte against the
same operation played in-process (`SubZeroDev.Platform`'s `design/20-contract.md` and
`design/30-slices.md` S5). Evidence lives in that repository — `workloads/game-service/tests/`,
`runInProcess`/`runHosted` and the committed golden transcript — not in this one; the column here
records only the fact that every operation this engine exports was exercised through it.

**The "Simulation kind" column is not a third client** — it is the same two clients
(text, MCP), driven a second time against a kind whose actions carry declared `params`
(`plan.add`'s `actionType`), the first kind for which that distinction is real
(`story-graph` took no `params` until S178 — 03 §4). It exists to prove the checklist generalizes
past the one kind (`story-graph`) every other row above was proven against, not to add an
eleventh operation.

**Evidence**, one test per box, both driving the real client rather than the store directly:

| # | Text client (`clients/text/client.test.ts`) | MCP tool (`mcp/server.test.ts`) |
|---|---|---|
| 1 | `"1. listCampaigns — returns the real campaign, title resolved through the catalog's own strings (no session yet)"` | `"list_campaigns — returns the real campaign summary"` |
| 2 | `"2. createSession — starts the Bureaucracy arc; text renders the real Municipality scene"` | `"start_game — args { campaignId, seed?, profileId? }, returns { sessionId, scene }"` |
| 3 | `"3. resumeSession — returns the current scene unchanged, no side effect"` | `"continue_game — returns the current scene unchanged, no side effect"` |
| 4 | `"4. getScene — matches what createSession returned for the same session"` | `"get_scene — matches what start_game returned for the same session"` |
| 5 | `"5. getView — value carries the real StoryGraphView; text is the opaque JSON rendering"` | `"get_state — returns the real StoryGraphView through PlayerView"` |
| 6 | `"6. getStrings — resolves the same table the store returns; a known key is present"` | `"get_strings — resolves LocKeys through the registry"` |
| 7 | `"7. submitAction — success renders the new material route and its projected choices"` | `"choose — submitAction under the MCP name; carries the new Scene, never the envelope"` |
| 8 | `"8. previewAction — renders the prospective scene without changing the session"` | `"preview_action — returns the prospective scene without committing it"` |
| 9 | `"9. saveGame — produces a save id; text confirms it"` | `"save_game — narrows the store's SaveHandle to { saveId } only"` |
| 10 | `"10. loadGame — a fresh session from the save renders the same scene the save point was at"` | `"load_game — a fresh session from the save renders the same scene the save point was at"` |
| 11 | `"11. listSaves — a player-keyed, deterministically ordered save list; text renders it (04 §7.4, W99)"` | `"list_saves — a player-keyed save list, args { profileId }"` |
| 12 | `"12. branchSession — retains the source's gameId and replays byte-identically through the fork point (04 §7.4, W99)"` | `"branch_session — args { sessionId, atActionCount }, returns { sessionId, scene } for a session identical to the source"` |
| 13 | `"13. deleteSave — removes exactly the addressed record; a stale expectedSavedAt is refused (04 §7.4, W99)"` | `"delete_save — args { profileId, saveId, expectedSavedAt }, removes exactly the addressed save"` |
| 14 | `"14. deleteSession — removes the addressed session (04 §7.4, S202)"` | `"delete_session — args { sessionId, profileId? }, removes the session under its own profile only"` |

The text-client suite numbers its `it` blocks 1–14 to match this table's rows directly; the MCP
suite's own top-level `describe` names itself after this section (`"McpTools — the API coverage
checklist (09-clients.md §4)"`). Neither test drives `SessionStore` directly — both go through
the real client, which is what this checklist requires.

**Simulation-kind evidence** (W50), same ten rows, `"sim.N."`-numbered `it` blocks in the same
two files, under `describe("… simulation kind (09-clients.md §4, W50)")`:

| # | Text client | MCP tool |
|---|---|---|
| 1 | `"sim.1. listCampaigns — includes the Stable Life campaign"` | `"sim.1. list_campaigns — includes the Stable Life campaign summary"` |
| 2 | `"sim.2. createSession — starts Stable Life; text renders the real status scene"` | `"sim.2. start_game — returns { sessionId, scene } for Stable Life"` |
| 3 | `"sim.3. resumeSession — returns the current scene unchanged, no side effect"` | `"sim.3. continue_game — returns the current scene unchanged, no side effect"` |
| 4 | `"sim.4. getScene — matches what createSession returned"` | `"sim.4. get_scene — matches what start_game returned for the same session"` |
| 5 | `"sim.5. getView — carries the real SimulationView; a declared field renders in the opaque JSON"` | `"sim.5. get_state — returns the real SimulationView through PlayerView"` |
| 6 | `"sim.6. getStrings — resolves the same table the store returns; the scene template key is present"` | `"sim.6. get_strings — resolves LocKeys through the registry"` |
| 7 | `"sim.7. submitAction — plan.add carries its declared actionType param through to the new scene"` | `"sim.7. choose — plan.add's declared actionType param reaches the kind through the MCP name"` |
| 8 | `"sim.8. previewAction — renders the prospective result without changing the session"` | `"sim.8. preview_action — returns the prospective result without committing it"` |
| 9 | `"sim.9. saveGame — produces a save id"` | `"sim.9. save_game — narrows the store's SaveHandle to { saveId } only"` |
| 10 | `"sim.10. loadGame — a fresh session from the save renders the same scene the save point was at"` | `"sim.10. load_game — a fresh session from the save renders the same scene the save point was at"` |

`campaigns/stable-life.client-parity.test.ts` additionally exercises 09 §1's own invariant —
same seed, same counting `IdSource`, played to the committed win through the text client and
through MCP independently — asserting identical `Scene`/`PlayerView` at every step, plus a
client-free replay of the identical action log reaching the identical, golden-filed
`serialize()` output on repeat.

**The "Browser client" column is `SubZeroDev.Adventures`', and its evidence lives there** — the
same arrangement as the Hosted transport column below, and for the same reason: this repository
ships no browser client. W61 proved the column here, in `site/src/play/browser-client.test.ts` —
ten numbered `it` blocks driving the real browser adapter against Bureaucracy one per operation,
then the full committed path through that adapter and the text client with the same seed and
counting `IdSource`, asserting identical `Scene`/`PlayerView` steps and byte-identical final
`serialize()` output. W74b deleted that file with the rest of `site/src/play/`
(`13-playable-web-demo.md`, *Succeeded by SubZeroDev.Adventures*), so **the ticks in this column
record what W61 demonstrated and what Adventures is obliged to keep demonstrating; no gate in this
repository re-runs them.** That is the honest cost of the extraction, stated rather than left to
be discovered — the same treatment §4's browser-portability gate already took.

**The mapping is one-to-one, and that is the point.** Every store operation has exactly one
MCP tool, and there is no tool that is not an operation. That is what *"no AI-specific path"*
(04 §13) means concretely — checkable by counting, not by reading intent.

> **An earlier draft of this section said "eight operations, and there is no ninth", and
> called a ninth row a defect. That was wrong**, and the localization hole proved it: a
> client had no way to resolve a `LocKey`, and the only correct fix was a ninth operation.
>
> The rule it was reaching for survives, restated properly: **a client never works around a
> missing operation.** If a client needs something the store does not offer, the answer is a
> new operation in 04 §7 *and* a new row here — never client-side logic. A row added here
> without one there is the signal that logic has leaked upward. It is the asymmetry that is
> the defect, not the count.

The checklist is satisfied when every box is ticked **and** §1's invariant test passes: the
same arc, same seed, same choices, through both clients, serializing identically.

---

## 5. Reason Codes and Messages

Clients never interpret a `ReasonCode`; they look up its string. The core ships default
English for every base code under the reserved `core.reason.*` namespace, and registry
construction rejects any attempt to override it (04 §12), so a client can rely on a message
existing for every code it may receive.

- **Display** the resolved `OutcomeMessage`/`ValidationError` message, looked up in the
  `StringTable` from `getStrings` (§2).
- **Do not branch** on a code to change game behaviour. Branching on it to choose an *icon*
  or a *colour* is presentation and is fine; branching on it to decide whether to resubmit is
  logic and is not.
- **An unknown code must render, not crash.** Codes are additive (04 §12), so a client will
  eventually meet one it was not built against. Fall back to the raw code — visibly ugly,
  never fatal.

---

## 6. Projection Is Not Optional

A client receives `PlayerView` (04 §9) and never `GameState`. It has no route to hidden
variables, `visitedCounts`, or the action log — the projection exists precisely so that
"the client cannot leak what the player should not see" is structural rather than a matter
of client discipline.

This is why §2's surface has no operation returning raw state — deliberately, and why
`submitAction` returns `SessionActionResult` rather than the engine's `ActionResult`, whose
success value *is* the envelope. A client that finds it needs raw state is asking the wrong
question.

---

## 7. MCP Is a Sibling, Not a Special Case

The full statement of this — the tool table and the "agent is a player" guarantee —
moved to
[`SubZeroDev.ServiceContract`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract)'s
[`mcp-tool-contract.md`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/main/mcp-tool-contract.md),
alongside `04-core.md` §13. Everything else in this document applies to the MCP server
unchanged: it is a client like the text client, a thin adapter over the same store,
holding no game logic (architecture §10).

---

## 8. The Text Client's Additional Job

The text client is the MVP's **proving instrument** (MVP §3), which gives it one obligation
no other client has: it must drive **every** operation in §4, because it is the thing that
demonstrates the API is complete.

A web client may reasonably use eight of the ten — one that autosaves on every action need
never call `saveGame` or `loadGame` explicitly. The text client using eight would mean two
operations ship unproven.

---

## 9. Deferred

- **Mobile and Discord clients** (MVP §4). They inherit this contract unchanged; the
  checklist gains a column each. The first web client is no longer deferred: its deliberately
  narrow public-demo shape is [`13-playable-web-demo.md`](13-playable-web-demo.md).
- **Client-side localization beyond string lookup.** The MVP ships English only (04 §10.1);
  pluralization and locale-aware formatting are a client concern to specify when a second
  locale exists.
- **Streaming or partial scene delivery.** The store returns whole `Scene`s. Worth revisiting
  only if a client proves a whole scene is too much, which no MVP client does.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/13-playable-web-demo.md" -->
---
sidebar_label: Playable Web Demo
---

# Playable Web Demo — Browser Client and Static Delivery

**Document status:** Revision 4 — **the route this document specifies has been retired.**
W69 dropped `/play/` from the site build: `site/landing.config.ts` declares `/` and
`/roadmap/` only, the landing page's Play links now point at
[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures), and the
static host requires three documents rather than four. Revision 3 anticipated this in the
future tense throughout; every such sentence is now past tense. Revision 4 also removes §4's
gate — see that section — while keeping every claim §4 makes about the package. Revision 3
recorded the extraction into Adventures; Revision 2 restated §4's checksum mechanism and
bundle gate and §5's checkpoint lifetime against what W61 built, and §1's opening path,
§10's non-goals and §11's first row against the multi-campaign shelf W63 and W64 shipped.
§§2–3 and §§6–9 are unchanged except where they cited §5's same-page limit.

> **`site/src/play/` is gone, and Revision 4 said otherwise for four days.** This blockquote
> read "still in the tree, and still runs" — true when Revision 4 was written, and false from
> W74b (`cf2d9eb`, 2026-08-19), which deleted the directory, the browser adapter, its
> ten-operation coverage suite and its parity proof together. Corrected rather than removed,
> because the claim was load-bearing: [`09-clients.md`](09-clients.md) §4's browser column cited
> `site/src/play/browser-client.test.ts` as its evidence, and that column is now Adventures' to
> prove (§4). The engine keeps its landing page and roadmap at `site/`; nothing else of the play
> surface remains here.

**Reading order:** after [`09-clients.md`](09-clients.md). That document owns what every
client may do; this one owns the first public browser client's product boundary, composition,
and delivery.

### Succeeded by SubZeroDev.Adventures

`/play/` proved what this document set out to prove, and the client then outgrew the engine
repository. It now lives in
[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures) — a client
repository with no `design/` of its own, consuming this engine as a pinned git submodule.
Revision 3 described the engine's own route as existing for a transitional period; W69 ended
it, and Adventures is now the only play surface either repository ships.

**What survives the move, and what does not:**

- **§4 survives, and is the reason to read this document — but its gate does not.** *Browser
  portability is an engine property* is a claim about `src/engine/`, not about a route, and
  every constraint §4 places on the package still binds. What went with `/play/` is this
  repository's ability to *assert* it over an emitted bundle: nothing here now bundles the
  engine for a browser, so the check runs over bundles that cannot contain it. Adventures
  carries the assertion, over a bundle it can see. §4 states the rule; the repository that
  ships a browser build proves the bytes comply.
- **§3's dependency direction survives.** A client composes the engine; the engine never learns
  the client exists. Adventures is the proof — it added a hosted API, durable persistence and
  accounts without a single reciprocal engine change.
- **§§1–2, §§6–9 are historical.** They describe a route, its states, its delivery and its
  failure behaviour, and the route is gone. They are retained as the record of what the first
  public browser client was, not as a target to build against. Two consequences of the removal
  are worth naming rather than leaving to be discovered: §6's same-origin `campaigns/` fetch has
  no caller, and W74b deleted `site/public/campaigns/` along with it, so the nine campaign JSON
  files and their manifest no longer ship — `site/public/` now holds icons only; and §7's
  acceptance that "a
  direct static request to `/play/` succeeds" is not something any gate now checks, because
  there is no such route to request.
- **§5's checkpoint lifetime is superseded by a stronger implementation.** Adventures has
  durable server-side saves, so the same-page limit this section negotiates no longer binds
  the product. The engine-side gaps §5 exposed are real and outlive the route — they are in
  [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md)'s open register, not here.

The engine keeps its landing page and roadmap at `site/`. Those are not part of this document
and are unaffected.

> **Scope of this document**
>
> A publicly shareable, browser-playable proof at `/play/`. It turns the already-complete
> Bureaucracy MVP into something a visitor can play without cloning the repository, while
> preserving the rule that clients present state and never calculate game results.
>
> This is an **engine demo**, not the claim that Life in the Fast Lane or Sun Trap is a
> finished game. The distinction remains visible in the page copy.

---

## 1. Outcome and Boundary

The public demo is one complete vertical path:

> A visitor opens `/play/`, picks a `story-graph` campaign from the shelf, sees the current
> scene and every shown choice, reaches an ending, sees the achievement and final state, and
> can start again — with no install, account, backend, or game logic in React.

**Bureaucracy is the proof fixture, and that is separate from what the shelf offers.** It is
the MVP campaign, already proves gated choices, a loop, seeded randomness, an achievement,
save/load, and an ending, and carries the strongest replay and client-parity evidence in the
repository — so it is the arc §7's tests drive whatever else ships beside it. W61 shipped it
alone for exactly that reason; W64 expanded the story campaigns and W63's shelf
([`14-game-interface.md`](14-game-interface.md) §4) presents them, without weakening a single
proof, because a shelf adds a route into the same client rather than a second client.

What has *not* moved is the boundary: one kind at `/play/` (§10). A world-graph inspector or a
Stable Life dashboard would widen presentation into a second kind's surface without proving
another engine boundary, and remains a different unit's work.

The page demonstrates the engine's existing capabilities. It does not add mechanics, change
campaign outcomes, rewrite authored strings, or introduce a web-specific game path.

## 2. Player Flow

The route has five visible states:

1. **Ready** — campaign title, a short accurate explanation, and one `Start` action.
2. **Playing** — scene body, actions, visible state, achievements, and checkpoint controls.
3. **Previewing** — an explicitly labelled prospective result from `previewAction`; nothing
   is committed until the visitor chooses the original action.
4. **Ended** — ending text, outcome messages, achievements, and `Play again`.
5. **Failed** — a recoverable message and retry/restart where possible; an unsupported-browser
   failure is named before a session starts.

Shown-but-unavailable choices remain visible and disabled with their engine-supplied reason.
A `showWhen`-hidden choice is absent and the page never tries to discover it. Once a session
exists, all campaign, scene, action, reason, achievement, and outcome text resolves through its
string table. Before `Start`, the site composition root resolves the one configured campaign's
title from its validated registry into the demo's frozen startup configuration; it passes a
plain string, never a `LocKey`, to the page. `Start` remains the only operation that creates a
session. A raw `LocKey` is a visible defect, not a fallback presentation.

The state panel is a projection, not a debug dump. It may render fields already present in
`PlayerView` with human labels, but it never requests or displays `GameState`, the seed,
action log, hidden variables, or opaque kind state.

## 3. Composition and Dependency Direction

The browser demo has two layers with different permissions:

```mermaid
flowchart TD
    Page["React page at /play/"] --> Adapter["Browser client adapter"]
    Adapter --> Store["SessionStore interface"]
    Root["Site composition root"] --> Store
    Root --> Registry["Validated Bureaucracy registry"]
    Root --> Engine["Engine + story-graph kind"]
    Store --> Engine
    Engine --> Registry
```

- **The site composition root** may assemble the engine, kind, validated campaign registry,
  host defaults, and session store. It also creates one frozen `BrowserDemoConfig` containing
  the selected public `campaignId` and its already-resolved ready title. It imports supported
  engine entry-point symbols rather than private modules.
- **The browser client adapter and React components** receive `SessionStore` as their only
  game-facing dependency, plus that declarative startup configuration. They do not import the
  engine, a kind, a campaign, validation, projection, or persistence helpers. The adapter uses
  the configured id only to form `CreateSessionConfig` when the visitor selects `Start`; it
  never reads or resolves registry content itself.
- **Components render adapter DTOs.** They do not grow a parallel interpretation of
  `ReasonCode`, `Condition`, or action parameters.

The committed campaign builders become supported package exports because the composition root
needs content to construct the demo without a deep import. That exposes existing content; it
does not move content into the client. As the shelf grew past Bureaucracy the export set grew
with it, and the rule that keeps it principled is **a builder, never its internals**: the
package root exports `build<Campaign>Campaign` and its id constant, and nothing that would let
a caller assemble or mutate a campaign's nodes.

`TextClient` is exported for the same composition reason and one further one: 09 §1 makes the
client rule testable as *two clients, same inputs, byte-identical `serialize()`*, and the
browser parity test cannot instantiate the other client without it. A client in the engine's
public surface is a mild oddity — it is presentation, and 02 §1 puts presentation above
everything — but the alternative is a parity proof that reaches into `src/clients/` by path,
which is the deep import this section exists to forbid.

## 4. Browser Portability Is an Engine Property

The package describes itself as platform-independent, but its current public runtime graph
contains Node-only boundaries: package-version discovery reads `node:fs`, save checksums use
`node:crypto`, and the observability guard reads an unprotected `process.env`. The CLI hides
that mismatch because it runs in Node.js; a real browser bundle exposes it.

W61 closes the mismatch at the shared implementation rather than creating a reduced browser
fork:

- The **same public entry point** used by Node.js is bundleable for a standards-based browser.
- Its production runtime graph contains no `node:` import and no unguarded Node.js global.
- `ENGINE_VERSION` remains owned by package metadata and is made available without runtime
  filesystem I/O; it is not duplicated by hand in site code.
- Save-envelope checksums remain SHA-256 over the exact canonical bytes §10.2 specifies. The
  envelope, hex digest, `Engine.serialize`, and pure `advance` path are unchanged.
- Do not add a second checksum algorithm or a browser-only save format.

**`computeChecksum` stays synchronous, over a portable SHA-256 dependency.** Web Crypto was
the obvious candidate and was not taken: `crypto.subtle.digest` is async, and making it reach
`saveGame`/`loadGame` means async-ifying `computeChecksum`, `buildSaveEnvelope`, and every
caller and test between them — a refactor of the envelope path to obtain a hash the engine can
already compute. A small, audited, dependency-free SHA-256 library (`@noble/hashes`) produces
the identical digest over the identical bytes and runs unchanged in both runtimes.

The cost is real and is the reason this is recorded rather than assumed: **the engine package
now has a runtime dependency**, where it previously had none, and it hashes with library code
rather than the platform primitive. Both are reversible — the digest is the contract, not how
it is produced — and the trigger for reversing them is a synchronous checksum becoming
unnecessary, not a preference for the standard.

**The dependency is now `subzerodev-data-json`, not `@noble/hashes`.**
[#528](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/528) moved canonical
JSON and SHA-256 onto that package, which is the engine's one portable runtime dependency
(`src/engine/package.json`; the other two, added by S193, are reachable only from the
`game-engine` `bin`); `@noble/hashes` is no longer installed. The reasoning above is
unchanged: the checksum is still synchronous and still SHA-256 over the same canonical
bytes.

Support is capability-based: ES2022 modules, `crypto.randomUUID`, and `TextEncoder`. The
static page detects a missing required capability before composition and renders an actionable
unsupported-browser message instead of failing during play.

**Revision 4 removes this section's gate, and keeps the property.** Every bullet above is a
statement about what the *package* must contain, and each remains binding. What no longer
appears here is the requirement that this repository assert it over an emitted bundle.

Revision 2 made that assertion the gate, on the reasoning that the site depended on the engine
by path and an engine change could reintroduce a Node-only import with nothing else watching.
W69 retired `/play/` from the build, and `/play/` was the only route that imported the engine —
so the scan this repository runs now passes over bundles containing no engine code at all. A
gate whose subject has been deleted is not a weaker gate; it is a green check that means
nothing, which is a worse position than having none, because it reads as coverage.

The property is asserted where a browser bundle containing the engine is actually emitted,
which is
[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures) — it carries
its own `scripts/verify-build.mjs` with the same scan, over a bundle the scan can see. This
document states what the package must not contain; the repository that ships a browser build
of it states that the shipped bytes comply.

## 5. Checkpoints and Lifetime

W61 exposes the existing `saveGame` and `loadGame` operations as **checkpoints**. They
demonstrate the save envelope and let a visitor explore a branch and return without restarting.

**Revision 2.** Revision 1 made them same-page only, and gave three reasons: the session store
was in-memory, the client contract forbids a client persisting authoritative state, and no
browser storage port existed. The third is no longer true — 06 §5.2 draws the seam at
`SessionPersistence` (04 §7.2) — and the first two never argued against durability, only
against React reaching for `localStorage` behind the store's back.

So the line moves, and it moves without weakening either rule that produced it:

- **The client still persists nothing.** React holds a `SessionStore` and calls
  `saveGame`/`loadGame`. It does not see a blob, a save envelope, or a storage key.
- **The site composition root supplies a `SessionPersistence` adapter over `localStorage`.**
  That is host composition, above the client boundary and squarely inside 06 §2's rule: an
  adapter that stores and returns the exact bytes the store gave it cannot change
  `serialize()` output.
- **A save is addressed by its `saveId`** (04 §7.2). An adapter keyed on anything else — the
  campaign id, say — writes successfully and reads nothing back.
- **Storage is best-effort and the page says so honestly.** A quota error, a disabled store, or
  a private-browsing restriction surfaces as `storage_failure` (04 §7.2), rendered through the
  string table, and the run continues in memory. "Saved" is claimed only after a write the
  adapter confirmed.
- **What durability means here is one local checkpoint per campaign, in one browser.** Reopening
  `/play/` offers to resume it. Nothing syncs, nothing is shared between devices, and clearing
  site data clears it.

Accounts, cloud sync, cross-device resume, and server-held sessions remain in the deferred
hosting layer, unchanged.

## 6. Route, Visual System, and Delivery

`/play/` is a real static route with its own `play/index.html`, entry module, title,
description, canonical URL, and social metadata. GitHub Pages has no SPA fallback; a route
that works only after visiting `/` is not shipped.

The page joins the existing standalone site rather than Docusaurus:

- reuse the shared `SiteHeader`, `SiteFooter`, colors, type, focus treatment, and content
  measure;
- add `Play` to the public-site header and a clear landing-page call to action;
- keep the game surface quieter than the narrative landing page — one scene, one action list,
  one optional state panel;
- use CSS decoration only. Campaign art, animation, audio, and a new design system are not
  prerequisites for proving play;
- extend the existing multi-page build and protected merge so `/`, `/roadmap/`, `/play/`,
  and `/docs/` coexist in one artifact.

**Engine code is bundled; campaign content is fetched.** Revision 1 said the deployment
performed no runtime network request and that content was bundled at build time. The engine
half is still true and is the load-bearing half. The content half is not: campaigns ship as
JSON under `campaigns/` in the same static artifact, and the page fetches `manifest.json` and
each listed campaign file at startup, before the shelf renders. That is a same-origin request
for a file the deployment already contains — a build-time decision about *packaging*, not the
introduction of a backend.

What that costs, stated rather than implied: `/play/` needs a network round-trip to *start*,
where before it needed none, and a failure to fetch is a start-up failure the error boundary
in §9 must own. What it does not cost is any of the properties the original sentence existed
to protect, each of which still holds:

- **No backend, no engine API, no server-held session.** Nothing the page fetches is computed;
  every file is a static byte-identical asset of the deployment.
- **A network outage after the page loads cannot change an outcome.** Resolution is entirely
  local once the registry is built, which is before the first action.
- **No third-party request, no analytics, no runtime font or content service.** Every fetch is
  same-origin and enumerable from `manifest.json`.

The gate is the part that is missing rather than the mechanism: nothing today asserts that the
emitted bundle's startup path issues no request other than same-origin `campaigns/`, which is
the same class of unasserted claim §4 already rejected for `node:` specifiers. It is sliced,
not assumed.

## 7. Client Proof and Tests

The browser column added to `09-clients.md` §4 is complete only when all ten operations,
including `previewAction`, are driven through the real browser adapter in automated tests. The
visible `previewAction` control is optional engine-demonstration UI; its adapter coverage is
not optional. `saveGame`/`loadGame` power the checkpoint §5 specifies, and their adapter
coverage is asserted against the store, not against whether a given browser's storage is
writable — a run with `SessionPersistence` omitted must satisfy the same ten rows.

The load-bearing parity test uses the Bureaucracy campaign, the same seed, the same counting
`IdSource`, and the same committed choices through the browser adapter and text client. At
each step their `Scene` and `PlayerView` agree, and the final `serialize()` output is
byte-identical. Normalizing away `gameId` or hidden fields is not permitted.

Additional acceptance:

- a production browser bundle contains no Node.js built-in or unresolved Node global;
- a direct static request to `/play/` succeeds and the combined deployment artifact retains
  `/docs/` unchanged;
- the full Bureaucracy loop, gated choice, random transition, ending, achievement, preview,
  checkpoint and restore each have a named test;
- no player-facing raw localization key renders in ready, playing, rejected, or ended states;
- the existing text client, MCP, replay corpus, save-envelope fixtures, and canonical
  serialization remain byte-identical.

## 8. Accessibility and Responsive Behaviour

- One H1; scene titles and panels follow a coherent heading hierarchy.
- Every action is a native button. Disabled choices remain keyboard-discoverable through
  adjacent reason text rather than relying on a tooltip.
- Submission results and scene changes are announced through a restrained live region;
  focus moves to the new scene heading after a committed action and nowhere after a preview.
- Status, availability, success, and failure never rely on colour alone.
- The action list and state panel have no horizontal overflow at 320 px, 390 px, 768 px, and
  1280 px. Long authored text and localization keys wrap safely.
- Loading and submission prevent duplicate input without automatically retrying an action.
- Reduced motion is complete and immediate; no animation is required to understand a state
  change.

## 9. Failure Behaviour

- Registry or campaign build failure prevents the demo from starting and renders one
  non-player-data error boundary. It does not silently remove invalid content.
- A rejected action displays the localized engine message and leaves the current scene
  authoritative.
- A sink failure remains invisible to play, exactly as the engine contract requires.
- An unexpected adapter exception preserves a restart path and may log technical detail to
  the browser console; it never renders raw save data or hidden state.
- Deployment failure leaves the existing landing page, roadmap, and documentation artifact
  unchanged; the protected merge remains the release boundary.

## 10. Explicit Non-Goals

- **Stable Life or the world-graph MVP** at `/play/`. Both remain out: this route proves the
  `story-graph` kind, and adding a second kind's surface is a different unit's work.
  Revision 1 also listed the four other Bulgaria arcs here — see §11.
- Durable browser storage, accounts, profiles across reloads, cloud sync, or a backend.
- New mechanics, campaign rewrites, balance changes, or a connected five-arc metagame.
- Visual-novel art, bespoke illustration, audio, animation, or controller support.
- Analytics, telemetry, session capture, cookies, or user identity.
- Offline installation, a service worker, or a progressive web app.
- A generic embeddable web-client package. W61 builds one honest client against the existing
  contract; reuse is earned only after a second consumer exists.

## 11. Decision Summary

**Revision 2 corrects the first row.** Revision 1 read *Bulgaria Bureaucracy only*, and §10
made the other Bulgaria arcs a non-goal. Both were true of W61 and neither survived W64,
which expanded the story campaigns, or W63, whose story shelf
([`14-game-interface.md`](14-game-interface.md) §4) is a multi-campaign surface by
construction. §3 was updated for the six sanctioned builder exports and these two were not,
which left one document arguing both sides. The rule that produced the original row is
unchanged and is what still bounds the route: **one kind, `story-graph`** — that is what §10
now says, and it is the line adding Stable Life or the world-graph MVP would cross.

Bureaucracy keeps a distinct standing that is not "first": it is the MVP fixture and carries
the client-parity and replay evidence §7 depends on, so it is the campaign the proofs run
against whatever else is on the shelf.

| Decision | Choice |
|---|---|
| Public campaigns | The six shipped `story-graph` campaigns, presented as a shelf ([`14`](14-game-interface.md) §4); Lucifer Chronicles is featured, Bureaucracy remains the proof fixture (Rev. 2) |
| Route | Real static `/play/` entry in the existing React site |
| Authority | `SessionStore`; React receives projections only |
| Runtime | Engine executes locally in the browser; no backend |
| Browser compatibility | One shared public engine surface, no Node.js fork |
| Saves | One local checkpoint per campaign, via a host `SessionPersistence` adapter (Rev. 2) |
| Storage failure | Best-effort: `storage_failure` surfaces, the run continues in memory |
| Checksums | Synchronous SHA-256 over a portable library, not async Web Crypto |
| Demonstration feature | Explicit non-committing action preview |
| Styling | Existing site system, responsive and keyboard-first |
| Delivery | Existing GitHub Pages artifact beside `/`, `/roadmap/`, and `/docs/` |
| Expansion | Cloud sync, accounts, and cross-device resume require later slices |
<!-- human-doc:end -->

<!-- human-doc:start path="engine/14-game-interface.md" -->
---
sidebar_label: Game Interface
---

# Game Interface — Absurd Adventure Stage and Dashboard

**Document status:** Revision 4 — **historical.** This document specifies the appearance of
the `/play/` route, and that route has been retired in favour of
[SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures)
([`13-playable-web-demo.md`](13-playable-web-demo.md), *Succeeded by SubZeroDev.Adventures*).
Adventures has since taken the play surface in a different visual direction — a selectable
retro-terminal identity rather than this document's adventure cabinet — and it owns that
choice, having no `design/` here to answer to. Revision 3 said "nothing in §§1–8 binds the
engine repository any longer" and stopped at §8, which left §9's delivery claim reading as
live; **nothing in §§1–12 binds it** — W69 removed the route from the build entirely, so §9's
"the production build still emits a direct static `/play/` route" describes something that has
not been true since ([`13-playable-web-demo.md`](13-playable-web-demo.md), Revision 4).
Revision 2 restated §8 as the W66 mobile-first target, proven by the browser test harness W65
stands up, and left §§1–7 unchanged.

**Reading order:** after [`13-playable-web-demo.md`](13-playable-web-demo.md). That document
owns the browser boundary and delivery model; this one owns how the established multi-campaign
play surface should look, move, and communicate.

> **Scope of this document**
>
> Turn `/play/` from a well-styled form into an unmistakable game interface. The visual target
> combines the theatrical scene framing and tactile choice language of a 1990s graphic
> adventure with the busy, satirical status-board energy of a life-simulation board game.
> The result is original work: no copied art, logos, fonts, interface layouts, characters,
> screenshots, sounds, or trade dress from the reference games.

---

## 1. Outcome and Boundary

The finished page should read in this order, before the visitor has read a word:

1. **This is a game.** A framed scene, physical-looking controls, and a visible player status
   area replace the current document-and-buttons silhouette.
2. **This game is knowingly ridiculous.** Bureaucratic stamps, celestial filing tabs,
   suspicious meters, over-labelled panels, and small reactive jokes make the interface part
   of the comic voice.
3. **The story is still the authority.** Decoration frames the authored scene and choices; it
   never rewrites them, changes availability, predicts results, or calculates state.

W63 is a presentation slice over the existing `BrowserClient` and `SessionStore`. It changes
no campaign outcome, action id, projection, persistence format, replay fixture, engine type, or
client-parity rule. React may derive presentation state from the DTO it already receives — for
example, whether a scene ended or whether a visible stat increased — but it may not infer a
game rule or expose hidden state.

W66 extends the same boundary to the device most visitors arrive on. It adds a fourth thing
the page must say before a word is read: **this is comfortable to play on a phone.** The
cabinet, its jokes, and its palette survive intact; what changes is that the phone stops being
the shrunken case and becomes the composed one. Nothing in §8 may relax any sentence above.

## 2. The Two Reference Qualities

The references contribute qualities, not assets or a layout to clone.

| Reference quality | Translation for this project |
|---|---|
| Graphic-adventure stage | One dominant illustrated scene frame, a strong lower action deck, chapter-card transitions, and controls that feel handled rather than submitted |
| Life-simulation board | Chunky status modules, playful meters, visible progress, comic labels, and the sense that several improbable systems are being tracked at once |
| Shared 1990s tactility | Painted texture, bevels, shadows, imperfect edges, saturated accents, and immediate button feedback |
| SubZeroDev voice | Deadpan microcopy, administrative absurdity, cosmic escalation, and jokes delivered as evidence rather than decoration pasted everywhere |

The page must not become pixel-art cosplay. It should feel like a modern browser game that
remembers when interfaces had props, scenery, and nerve.

## 3. Visual Grammar

### 3.1 The stage

The active game sits inside a responsive **cabinet** with four layers:

- a top marquee for campaign title, chapter/scene status, save condition, and the route back
  to the story shelf;
- a dominant scene viewport containing the authored text over an original atmospheric
  backdrop or campaign-colour field;
- a lower action deck containing the available choices as large verb-like controls;
- a side or bottom status console containing only the current `PlayerView` projection.

The cabinet is asymmetric and slightly over-engineered on purpose. Panels may overlap by a
few pixels, labels may resemble stamped metal or paper tabs, and one or two decorative gauges
may be comically specific. The reading order and click targets remain conventional.

### 3.2 Colour and material

The base palette is midnight blue-black, aged parchment, oxidized brass, dusty teal, warning
red, and one campaign accent. Materials are suggested with CSS gradients, restrained noise,
borders, and original raster art; they are never photo-realistic. Text always sits on a
controlled solid or near-solid surface rather than directly on a noisy image.

Campaign theming is presentation metadata owned by the site composition root: an accent,
backdrop id, emblem id, and optional short eyebrow. It is not campaign data and cannot affect
resolution. An unknown campaign receives the complete default cabinet, never an unstyled page.

### 3.3 Type and iconography

- Display type may be condensed, hand-painted, or poster-like, but body and choice text use a
  highly readable face.
- Uppercase is reserved for small labels, stamps, and marquee text; authored prose is never
  transformed to uppercase.
- Icons are original, decorative, and paired with text. No essential action is icon-only.
- Numbers in meters use tabular figures so the console does not jump as state changes.

### 3.4 Absurdity budget

The joke density is controlled. Each visible state gets one **hero absurdity** and at most two
minor ones:

- shelf: a filing-cabinet catalogue with an implausibly official featured-story seal;
- playing: a reactive status prop such as an “Administrative Threat Level” lamp;
- saving: a stamp or pneumatic-tube flourish whose honest status text still says what happened;
- ended: a wildly over-formal outcome placard and a clear next action.

Jokes never replace campaign text, error text, disabled reasons, button labels, or accessible
names. If every surface shouts, the interface has failed.

## 4. Story Shelf

The catalogue becomes a **case-board / archive shelf**, not a grid of generic cards.

- Each campaign is a dossier with original emblem, duration, short description, and status.
- The featured campaign receives scale and position, not a flashing badge or forced modal.
- Selecting a dossier opens a compact briefing panel before `Start`; keyboard focus follows
  the same order as the visual shelf.
- Content notices are integrated into the briefing as plainly worded information. They are
  never dressed as a joke and never concealed behind hover.
- Returning from play restores the visitor's shelf position and selected dossier.

The shelf remains data-driven from the existing browser catalogue. Visual metadata is a
closed site-owned mapping keyed by campaign id; adding a campaign without a mapping is safe.

## 5. Playing Layout

### 5.1 Scene viewport

The scene text is the focal point. It occupies a broad, quiet plate inside the more exuberant
cabinet, supports long prose without internal scrolling at ordinary desktop sizes, and grows
naturally on small screens. Decorative background art is dimmed or masked behind it.

The viewport may display presentation-only context already known to the client — campaign
title, current turn, and ended state — but never raw node ids, localization keys, seed,
action log, or opaque kind state.

### 5.2 Action deck

Choices become large physical-looking controls arranged as a deliberate deck, not HTML form
rows. Their full authored labels remain visible. Hover, focus, pressed, busy, unavailable,
and rejected states are visually distinct:

- hover lifts or illuminates;
- keyboard focus uses a high-contrast outline outside the control;
- pressed visibly depresses before the committed transition;
- busy locks the whole deck against double submission and announces the operation;
- unavailable remains legible with its adjacent reason;
- rejected returns to rest without pretending the scene advanced.

The action deck may use numbered keyboard hints when they are real shortcuts. It must not
reorder actions for visual balance.

### 5.3 Status console

Visible stats become gauges, counters, inventory-like chips, or labelled readouts selected by
value type. The console is a rendering of `PlayerView`, not a second state model. Every gauge
also prints its value; every change is understandable without colour or animation.

Empty state is intentional: campaigns with no visible stats get a campaign-flavoured prop and
a short truthful label, not a fabricated score. The console collapses below the action deck on
narrow screens and never precedes the scene in reading order.

## 6. Transitions, Motion, and Sound

Motion makes state changes feel theatrical while remaining brief:

- starting a campaign closes the briefing like a dossier and reveals the cabinet;
- a committed action uses one 180–300 ms scene transition, then focuses the new scene heading;
- changed visible stats receive one restrained pulse or mechanical tick;
- saving uses one stamp/tube flourish only after success;
- an ending receives a chapter-card reveal without delaying access to its actions.

Reduced motion removes transforms, parallax, wipes, flicker, and staged delays completely.
No interaction waits for an animation to finish before the authoritative state is usable.

Audio is not required by W63. If added later, it is opt-in, muted by default until the visitor
interacts, independently controllable, and never the only signal for feedback.

## 7. Original Asset System

All campaign art is either original project art or CSS-native decoration. Raster assets are
PNG or JPG, with explicit dimensions and responsive crops. Every meaningful image has useful
alternative text; atmospheric backdrops use empty alternative text.

The first asset set is deliberately small:

- one default cabinet backdrop;
- one emblem and one backdrop treatment per campaign shown on the shelf;
- a reusable family of stamps, tabs, gauges, lamps, and frames;
- one ending placard treatment.

Assets load locally from the static build. The page makes no runtime image, font, analytics,
or content request. A failed decorative image load leaves a complete, readable CSS cabinet.

## 8. Responsive and Accessible Behaviour

**Revision 2.** Revision 1 asked the desktop hierarchy to adapt rather than shrink, and the
shipped cabinet does adapt — but it was measured on a desktop. Its authored prose, choice
labels, and controls all resolve below 14 px on a phone, its controls fall short of a
comfortable touch target, and every turn asks the player to scroll past the scene to reach the
choices and then be scrolled back when the scene changes. A retro interface may be cramped on
purpose; it may not be uncomfortable by accident.

The palette, the terminal voice, the stamped labels, the scan-line and offset-shadow
treatments, and the campaign accents are **not** what changes. Retro is the look, not the
size — nothing in this section is served by making the interface look modern.

### 8.1 Type and target floors

One fluid scale governs every width. These are **floors measured at 320 px**, not desktop
values scaled down, and they apply to the desktop compositions too:

| Role | Floor | Notes |
|---|---|---|
| Authored scene prose | 1.125 rem, line-height at least 1.6 | the largest text on the page after the campaign title |
| Choice label | 1.0625 rem | wraps to as many lines as it needs; never truncated, ellipsised, or scaled to fit |
| Cabinet control and shelf dossier title | 1 rem | |
| Visible stat label and value | 0.9375 rem | tabular figures retained |
| Reason, arrival receipt, journey entry, save state | 0.875 rem | player-facing text has no smaller tier |
| Stamped marquee, eyebrow, and disk labels | 0.75 rem | the only permitted small type: decorative, or duplicated by a larger label nearby |

Every interactive control presents a hit area of at least 44 × 44 px at every width, produced
by real padding rather than a transparent overlay, and adjacent choice controls are separated
by at least 8 px of non-actionable space so a mis-tap cannot commit a different turn. Uppercase
transformation is confined to the stamped-label row above; authored prose, choice labels,
reasons, and error text are never uppercased.

### 8.2 The phone reading model

Below 768 px a turn is **two snapped pages**, not one scrolling document:

1. **Scene page** — the authored text fills the viewport. The marquee condenses to a single
   line, and a footer cue names what waits below (“3 choices ⌄”).
2. **Choice page** — the action deck fills the viewport as full-width cards. A condensed
   one-line echo of the scene stays pinned above them so the player never chooses blind, and
   activating that echo returns to the scene page.

The paging is a reading aid, and the rules that keep it one are load-bearing:

- The two pages are one ordinary, continuously scrollable column with
  `scroll-snap-type: y proximity`. Snapping assists; it never traps, never blocks a scroll
  between the pages, and never prevents a tall device from showing both at once.
- Both pages are present in the DOM at all times, in reading order — scene, then actions, then
  status. No choice is conditionally unmounted, hidden behind a gesture, or reachable only
  after an animation.
- The cue is a real button that moves to the choice page. It is never the only route there.
- Committing an action lands the player on the **new** turn's scene page, with focus moving to
  the scene as §6 requires. It never leaves them on a stale choice page.
- No gesture is introduced: no swipe, horizontal paging, drag, long-press, edge gesture, or
  pull-to-refresh interception. Vertical scrolling behaves exactly as the browser's default.
- Reduced motion makes the cue jump and the post-commit return instant. Snapping stays;
  smooth scrolling does not.

The status console follows the choice page in the same column, reached by scrolling on. It is
never a modal sheet and is never required in order to play. At 768 px and above the pages
dissolve into the compositions below and no snapping is applied.

### 8.3 Breakpoint composition

| Width | Composition |
|---|---|
| 1280 px and above | Scene and status console side by side; action deck spans beneath the scene |
| 768–1279 px | Narrower console beside the scene or directly below when prose needs the width |
| 390–767 px | Snapped scene page, then choice page, then status; full-bleed cabinet, simplified trim |
| 320–389 px | Same order and the same §8.1 floors; trim reduces further; no clipped label and no horizontal scrolling |

The two desktop rows are unchanged from Revision 1. Only §8.1's floors reach them.

### 8.4 Viewport, safe areas, and trim

- Full-height panels are measured in dynamic viewport units (`dvh`/`svh`), never `vh`, so a
  collapsing mobile toolbar cannot clip the last choice.
- Every edge that can meet a device inset — pinned echo, cue footer, final choice card, ending
  controls — adds `env(safe-area-inset-*)` padding. No control sits under a notch or home
  indicator.
- Below 768 px the cabinet is full-bleed: page padding goes to zero and the offset drop-shadow
  and double border collapse to a single edge treatment, because an offset shadow outside a
  full-width element is a horizontal-overflow defect at 320 px, not decoration.
- The document never scrolls horizontally at 320, 360, 390, 414, or 768 px in either
  orientation, and a landscape phone under 480 px tall keeps the same order and remains
  scrollable.
- Tap-highlight colour and text-size adjustment on rotation are set deliberately rather than
  left to the platform default. Pinch zoom is never disabled and the viewport is never scaled
  to a fixed width.

### 8.5 Keyboard and assistive behaviour

Everything Revision 1 required still binds: the route is keyboard-complete, native buttons stay
native, focus is never trapped outside the notice dialog, that dialog keeps its labelling,
initial focus, escape behaviour and focus restoration, contrast meets WCAG AA for text and
essential controls in every campaign theme, forced-colours mode retains borders, labels and
focus, and the game stays playable at 200% zoom without two-dimensional scrolling.

Revision 2 adds three:

- **The authored scene is a region, not a heading.** Marking a paragraph of prose as a heading
  makes the phone screen-reader's primary navigation mechanism — the heading rotor — useless,
  because every heading is a wall of story. The scene becomes a labelled region with a short
  real heading, and the post-commit focus target moves with it. This changes markup and the
  focus target; it changes no rendered authored text.
- The choice count named by the cue is derived from the same action list the deck renders, so
  it cannot disagree with what is below it, and it counts shown choices exactly as the deck
  shows them — unavailable ones included, hidden ones absent.
- At 200% zoom on a 390 px phone the layout stays in the narrow composition and still does not
  scroll in two dimensions.

## 9. Performance and Failure Behaviour

- The initial `/play/` route remains useful before decorative art finishes loading.
- Responsive images avoid downloading desktop backdrops at phone sizes.
- No single decorative asset exceeds 500 KB and the initial W63 art budget is 1.5 MB compressed.
- Animation uses opacity and transform where practical; no permanent timer runs while idle.
- A rendering failure preserves `Restart` and `Return to stories` without exposing technical
  state. Persistence warnings remain visible and playable exactly as the browser contract says.
- The production build still emits a direct static `/play/` route, and issues no runtime request
  beyond the same-origin `campaigns/` files `13-playable-web-demo.md` §6 specifies — no engine
  API, no third-party host, no analytics.

## 10. Proof

W63 is accepted by behavior and rendered evidence, not a subjective “looks game-like” claim:

- component tests cover shelf selection, briefing/content notice, every action-control state,
  empty and populated consoles, save feedback, ending actions, and focus restoration;
- browser tests complete one Bureaucracy run and both Lucifer roles through the redesigned UI;
- visual snapshots cover ready, playing, unavailable choice, saving warning, and ended states
  at 320 px, 390 px, 768 px, and 1280 px;
- automated accessibility checks plus a keyboard-only pass cover shelf, play, and ending;
- reduced motion, forced colours, 200% zoom, long authored text, and missing decorative assets
  each have a named check;
- browser/text-client parity and serialized outcomes remain byte-identical, demonstrating that
  the cabinet changed presentation only.

Revision 1 accepted that list on manual inspection, because `site/` had no browser test
harness — its tests run in jsdom, which performs no layout at all. W65 stands one up and
captures the shipped rendering as a baseline **before** anything moves. W66 then adds evidence
that is measured rather than eyeballed, because “feels fine on my phone” is the claim that
produced the sizes it replaces:

- computed type size and hit-area assertions for each §8.1 role, run at 320 px, not asserted
  against the stylesheet's source text;
- a full committed turn driven at 320 px, 390 px, and 768 px portrait plus one landscape
  phone, reaching a choice, committing it, and arriving on the next scene page;
- a horizontal-overflow assertion at every one of those widths, and at 200% zoom;
- a scroll-snap-disabled and a JavaScript-scroll-disabled pass proving both pages and every
  choice remain reachable by ordinary scrolling alone;
- screen-reader-shaped assertions that the scene is a region with a short heading, that the
  authored prose is not a heading, and that focus lands on the scene after a commit.

## 11. Explicit Non-Goals

- New campaigns, story nodes, endings, mechanics, projections, reason codes, or engine APIs.
- A separate visual language per kind; W63 designs the current story shelf and story-graph play
  surface, while leaving extension seams for later simulation and world-graph interfaces.
- Copying or tracing any reference-game asset, screen, character, logo, font, music, or sound.
- A canvas/WebGL rewrite, drag-and-drop verb parser, inventory puzzle system, or point-and-click
  navigation model.
- Mandatory audio, voice acting, cut-scenes, procedural art, or a downloadable asset pack.
- Sacrificing authored prose, mobile layout, accessibility, or load time for ornament.
- Modernising the palette, type family, or terminal voice in the name of a mobile refresh. §8
  changes size, spacing, and reading order only.
- A native shell, app-store wrapper, service worker, PWA install prompt, or offline mode.
- Gesture navigation, a bottom-sheet modal for choices, horizontal paging, a carousel, or any
  control whose only affordance is a swipe.
- Disabling pinch zoom, pinning a fixed viewport width, or a separate mobile route, bundle,
  component tree, or user-agent branch.

## 12. Decision Summary

| Decision | Choice |
|---|---|
| Core metaphor | Absurd adventure cabinet: scene stage + action deck + status console |
| Reference use | Qualities and era, never copied assets or trade dress |
| Authority | Existing `BrowserClient` DTOs and `SessionStore`; presentation only |
| Humour | One hero absurdity plus at most two minor jokes per visible state |
| Campaign themes | Closed, site-owned presentation metadata with a complete default |
| Assets | Original local PNG/JPG plus CSS-native frames and controls |
| Motion | Brief state punctuation; immediate and complete reduced-motion mode |
| Responsive order | Scene before actions before projected status at narrow widths |
| Primary device | Phone-first; the desktop compositions are the wider case, not the reference |
| Type and targets | Prose 1.125 rem, choices 1.0625 rem, 44 px minimum hit area, at every width |
| Phone turn shape | Two scroll-snapped pages — scene, then choices — in one ordinary scrolling column |
| Input | Vertical scroll and taps only; snapping is `proximity`, and no gesture is invented |
| Retro | Palette, type family, and voice are held fixed; only size, spacing, and order move |
| Proof | Interaction, accessibility, visual snapshots, and unchanged parity bytes |

<!-- human-doc:end -->

<!-- human-doc:start path="engine/15-platform-static-host.md" -->
---
sidebar_label: Platform Static Host
---

# Platform Static Host — Container Delivery without a Hosted Engine

**Document status:** Revision 2 — **historical.** Revision 1 was the agreed W62 build target
and shipped; this block is no longer a target the repository builds against. Two things
outdated it. W69 removed `/play/` from the site build, so the four-route artifact §4 and §6
describe is a three-route artifact
([`13-playable-web-demo.md`](13-playable-web-demo.md), Revision 4). And the hosted direction
moved out of this repository along with the play surface. The route lists below are corrected
rather than left false — a retired document that is also wrong about what it retired teaches
a reader two things instead of one — but nothing here is a specification to build to.

> **The image workflow is still live, and that is the sharp edge of retiring this block.**
> `.github/workflows/host-image.yml` still builds, smokes and publishes on every merge, and
> `src/host/` is still in the tree. It is not one of the three required checks
> (`CLAUDE.md`, *Git and Pull Requests*) and W62 deliberately deploys nothing, so nothing is
> gated on a contract that no longer binds — but a future change to that workflow or that host
> now has no document to check itself against. Whether the host follows the play surface out
> of this repository is a decision this reconciliation did not make; it is recorded in
> `90-decisions.md`.

**Reading order:** after [`14-game-interface.md`](14-game-interface.md). That document owns
the presentation layer over the browser client; this one owns an additional container delivery
surround for the same combined static artifact.

> **Scope of this document**
>
> Package the completed public site, roadmap, playable demo, and documentation behind a
> product-owned ASP.NET Core host composed with `SubZeroDev.Platform.Hosting`. Build and smoke
> the image in pull requests, publish a new immutable GHCR image from `main` when its inputs
> change, and leave it undeployed. GitHub Pages remains the public host.

---

## 1. Outcome and Boundary

W62 proves that SubZeroDev.Platform can host this product without pretending the browser demo
has become a hosted game engine:

> The same verified static artifact served by GitHub Pages is baked into a container, served
> through Platform's supported web-host composition, health-checked in CI, and published as an
> immutable image. Opening `/play/` still downloads the application and runs the engine in the
> browser with no engine API or runtime content request.

The host is a **delivery surround**, not another client and not a game service. It must not
receive actions, own sessions, calculate results, persist saves, or expose the engine package
over HTTP. W61's browser-client boundary and byte-level engine evidence remain unchanged.

## 2. Ownership and Dependency Direction

The composition root belongs in this repository because it is product policy: which routes to
serve, which artifact to embed, and which Platform capabilities to enable. Platform remains a
reusable hosting framework and must not reference GameEngine.

```mermaid
flowchart LR
    Browser["Browser"] --> Host["GameEngine ASP.NET static host"]
    Host --> Files["Verified combined static artifact"]
    Browser --> Local["Engine + Bureaucracy session in browser"]
    Host -. "composed with" .-> Platform["SubZeroDev.Platform.Hosting"]
    Host -. "never calls" .-> Node["Node engine workload (later slice)"]
```

The product host lives under `src/host/`. It calls `AddPlatformWebHost()` and maps Platform's
probe endpoints, but does not add the Platform worker host, persistence, migrations, outbox, or
account facilities. The dependency direction is always:

> GameEngine host → released Platform package; Platform → no GameEngine dependency.

## 3. Platform Package Gate

Implementation may begin against a temporary sibling project reference to
`../SubZeroDev.Platform/src/SubZeroDev.Platform.Hosting/SubZeroDev.Platform.Hosting.csproj`.
That is a local-development scaffold only. It must not be the merged or published dependency:

- W62 cannot merge until Platform's S9 package publication is complete;
- the final project pins one exact `SubZeroDev.Platform.Hosting` NuGet version, with no floating
  range and no sibling checkout required by CI;
- a clean clone restores the package from GitHub Packages using the workflow's short-lived
  credential;
- no registry token is committed, copied into an image, passed as a Docker build argument, or
  retained in a build layer. Container restore uses a secret mount or an equivalently
  non-persistent mechanism.

This gate makes the first real Platform consumer evidence about the package that will ship,
not evidence about source-tree adjacency.

## 4. Artifact Assembly and Routes

One multi-stage image build owns the production assembly from a single GameEngine commit:

1. install pinned JavaScript dependencies and build the standalone site;
2. build the Docusaurus documentation through the repository's supported template path;
3. run the protected merge and prove the documentation subtree byte-identical before and
   after the overlay;
4. publish the ASP.NET product host;
5. copy only the verified combined artifact into the runtime image's `wwwroot`.

The container serves real files at `/`, `/roadmap/`, and `/docs/`. There is no SPA
fallback: an unknown route returns `404`, and a direct request to every supported route works
without first requesting `/`. Static bytes are not rewritten by the host.

> **Revision 1 listed `/play/` as a fourth route.** W69 removed it from the site build, and
> the host followed in the same branch: `StaticArtifact.RequiredRelativePaths` is
> `index.html`, `roadmap/index.html`, `docs/index.html`, and the missing-artifact fixture that
> proves the startup guard fails red now deletes `roadmap/index.html` instead of
> `play/index.html`. The no-fallback property is unaffected and still asserted.

Platform's liveness and readiness endpoints are also mapped. They are operational endpoints,
not part of the static artifact and not routed through a catch-all. Successful startup means
the baked artifact and required configuration were already validated; the host must fail the
build or startup rather than serve a partial site.

## 5. Runtime Contract

- The runtime image contains the published host and combined static artifact, not Node.js,
  npm caches, source trees, registry credentials, or build tooling.
- It runs as a non-root user, supports a read-only root filesystem, writes no product data, and
  listens on the ASP.NET port supplied by its environment.
- Normal static serving performs no outbound network request. Once the page and assets load,
  losing the network cannot change a game outcome.
- `SIGTERM` follows Platform's graceful-shutdown behavior. Liveness and readiness remain
  suitable for a future container orchestrator even though W62 does not deploy one.
- Logs and error envelopes inherit Platform's correlation and redaction boundary. Static-route
  failures must not add request bodies, cookies, tokens, or player data to logs.

The image is intentionally stateless. Restarting the container loses nothing because the only
game session is W61's in-browser memory, and refreshing the page already starts a new demo.

## 6. CI, Publication, and Deployment Boundary

Pull requests build the image, start it, and smoke-test:

- `200` responses for `/`, `/roadmap/`, `/docs/`, liveness, and readiness;
- `404` for a named unknown route, proving there is no fallback;
- the expected route metadata and protected documentation-subtree digest; and
- an orderly container stop.

> **Revision 1 required a sixth check and a browser production smoke, and both went with the
> route.** The smoke existed to prove `/play/` made no engine API request and no request
> outside the same-origin `campaigns/` files; with no `/play/` in the artifact it has nothing
> left to assert, so the step and its playwright project were removed in W69's follow-up
> rather than left green over an absent route.
>
> **Retired, not reassigned — [issue #273](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/issues/273).**
> §4's Node-only-import property moved to a named replacement (Adventures' own
> `scripts/verify-build.mjs`) because that property is still true of the package Adventures
> bundles. This one is not: it asserted *no backend, no engine API, same-origin files only*,
> and [SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures) is
> deliberately the opposite — a hosted Fastify API with Postgres persistence and accounts,
> reached over the network on every save, load, and catalog call. There is no host left that
> the property is still true of, so there is no bundle for a replacement check to assert it
> over. It ends here rather than moving.

The workflow must contain a negative fixture or test mode that deliberately omits or corrupts a
required artifact and proves the build or startup goes red. A smoke test that has never been
seen fail is not evidence of the boundary.

After merge, a path-filtered workflow publishes to GHCR only when the host, site, documentation
build, protected merge, container definition, or their locked dependencies change. Each
publication receives an immutable full-commit tag and digest; W62 creates no `latest` tag and
no deployment. Unrelated engine-only changes do not republish identical hosting inputs unless
they alter the browser bundle included by the site build.

GitHub Pages and its exact-merge deployment workflow remain active and authoritative for the
public URL. Publishing the image is an artifact event, not a production cutover. DNS, TLS,
runtime environment, rollback policy, and digest-pinned deployment require a later slice.

## 7. Failure Behaviour

- A missing site route, missing docs artifact, failed protected merge, stale generated page,
  or unavailable exact Platform package fails CI before an image is published.
- A malformed runtime configuration or missing baked artifact prevents readiness and exits
  rather than serving whichever files happen to exist.
- Unknown routes return `404`; they never return the landing page with `200`.
- A Platform operational concern may affect health or request delivery but cannot change an
  engine state, replay input, save envelope, or rendered action result.
- A GHCR publication failure leaves the existing GitHub Pages site and previously published
  immutable images unchanged.

## 8. Explicit Non-Goals

- Public deployment, DNS, TLS, a custom domain, traffic cutover, or removal of GitHub Pages.
- A Node.js engine process, JSON/HTTP engine API, MCP transport, remote session, or server-side
  action execution. Those form a later hosted-engine-edge slice's `.NET Platform edge → Node
  engine workload` boundary.
- Durable sessions, browser persistence, accounts, authentication, profiles, cloud sync,
  databases, migrations, outbox processing, or a worker process.
- A generic static-site feature added to Platform. This is a product-owned consumer of the
  existing Platform web-host contract.
- Changes to campaign content, gameplay, browser UI, engine serialization, or W61's client
  contract.

## 9. Decision Summary

| Decision | Choice |
|---|---|
| First Platform use | Static product host; hosted engine follows separately |
| Composition owner | GameEngine repository under `src/host/` |
| Platform capability | Web host and probes only |
| Engine execution | Still local in the browser |
| Artifact | Same protected combined site/docs output built from one commit |
| Development dependency | Temporary sibling project reference permitted |
| Merge dependency | Exact released NuGet package required after Platform S9 |
| PR behavior | Build, run, positive/negative smoke; no publish |
| Main behavior | Path-filtered immutable GHCR publish when hosting inputs change |
| Public hosting | GitHub Pages remains authoritative; image is undeployed |
<!-- human-doc:end -->

<!-- human-doc:start path="engine/11-content-packs.md" -->
---
sidebar_label: Content Packs
---

# Content Packs — Resolution and Identity

**Document status:** Revision 1 — new contract, post-MVP

**Reading order:** after [`04-core.md`](04-core.md) §10.1, whose `ContentRegistry` this
extends, and [`02-architecture.md`](02-architecture.md) §4a, which promises the capability
this specifies.

> **Scope of this document**
>
> How a set of content packs resolves into the single frozen `ContentRegistry` the engine
> runs against — merge, override, dependency — and the identity that keeps a game
> reproducible when its content came from several packs.
>
> It does **not** specify authoring. `04-core` §10.1 already does: `AuthoredText`,
> per-kind source types, the pure builder, and the rule that parsing and files live outside
> the engine.

---

## 1. The Gap This Closes

`02-architecture` §4a states that content packs are the platform's customization story and
"the volume play": one kind, many settings, no engine change. It is the capability the
project set out to support.

**`04-core` §10.1 does not model it.** The registry is `campaigns` and `strings` — no pack,
no manifest, no ordering, no dependency. The mechanism §4a points to lives in
`games/04-engine-specification.md` §4.1–4.2, one of the genuinely-still-upstream references
(04, *Reused, not re-derived*).

So the architecture promises something the contract cannot express. This document is the
contract, and it changes `ContentRegistry` in exactly one way — §4.

---

## 2. What a Pack Is

```typescript
interface ContentPack {
  readonly id: string;                       // stable published id (04 §17)
  readonly version: string;                  // a content digest, not hand-written — §6
  readonly kindId: KindId;                   // a pack targets exactly one kind
  readonly dependsOn: readonly PackRef[];    // §5
  readonly experimentGate?: ExperimentGate;  // §5a — absent means always included
  readonly campaigns: readonly BuiltCampaign[];   // 04 §10.1 — already the built form
  readonly strings: ReadonlyMap<LocKey, string>;
  readonly attachments?: readonly CampaignAttachment[];   // §3a — absent means none
}

interface PackRef { readonly id: string; readonly version: string; }
interface ExperimentGate { readonly experimentId: string; readonly variant: string; }
```

A pack carries **built** campaigns, not source. Authoring happens first and produces
`BuiltCampaign` (04 §10.1); a pack is a distribution unit of the result. That keeps the
authoring boundary exactly where it is and means pack resolution never parses anything.

**A culture pack is not a distinct type.** 02 §4a calls out culture packs — a wholesale
reskin and relocalization — as the motivating case, but structurally it is a content pack
whose contribution is mostly `strings`. Giving it its own type would add a concept the
resolver would then have to special-case for no gain.

---

## 3. Resolution

Packs resolve to a registry by a **pure, ordered fold**:

```typescript
function resolvePacks(packs: readonly ContentPack[]): ResolvedRegistry;
```

The order is the caller's, and it is significant — later packs override earlier ones. Three
rules govern what "override" means, and they are deliberately different per collection:

| Collection | Rule on collision |
|---|---|
| `campaigns` | **Whole-campaign replace**, keyed by `campaign.id`. Never a field-level merge |
| `strings` | **Per-key replace.** This is what makes a culture pack work |
| `dependsOn` | Not merged — resolved before the fold (§5) |

> **Why campaigns replace wholesale and strings replace per key.** They are the two halves
> of §4a's promise and they need opposite rules. A culture pack must be able to restyle
> *one line* without restating a campaign, so strings merge finely. But a campaign is a
> validated graph — nodes referencing nodes, requirements referencing variables (03 §11) —
> and a field-level merge across packs can produce a campaign neither pack validated, whose
> dangling reference appears only at play. Wholesale replacement means what runs is always
> something a pack author validated as a unit.

**Resolution is pure and total.** It performs no I/O, and it either produces a registry or
fails with a list of conflicts — never a partial one. The result is validated (04 §11) and
frozen exactly as a single-campaign registry is today; the engine cannot tell how many packs
it came from, which is the point.

---

## 3a. Attachments — Reaching Into a Campaign a Pack Does Not Own

Whole-campaign replacement (§3) is the right rule for a campaign a pack *owns*. It cannot
express the third-party case: a pack that adds a side quest to someone else's campaign without
restating it. That is an **attachment** — a `CampaignAttachment` (04 §10.4) naming a host
campaign by id, an include of the module to compose in, and a kind-owned payload saying where
the host reaches it. For `story-graph` the payload appends one choice to one host choice node
(03 §1.1), and that is all an attachment can do: add a path, never edit, remove or reorder one.

The fold does not apply attachments; it cannot, because it holds no kinds. It collects them, in
pack order and then declaration order, and hands them on with the campaign map:

```typescript
interface ResolvedRegistry extends ContentRegistry {
  /** Each folded campaign's version *before* §6 stamped it — what an include pins (04 §10.4). */
  readonly authoredVersions: ReadonlyMap<string, string>;
  readonly attachments: readonly CampaignAttachment[];
}
```

`buildValidatedPackRegistry` (04 §11) composes from these, validates, and freezes a plain
`ContentRegistry`; neither field survives into it. An attachment applies to whichever campaign
holds its `hostCampaignId` **after** the fold — a later pack that replaces the host wholesale
still receives the earlier pack's attachment, and the composed result is validated as a unit,
so an attachment that no longer fits the replacement fails loudly rather than vanishing.

**Attachments reach the unpacked path too** (design/30-slices.md, S141). A publication with no
packs carries its attachments on the portable manifest (04 §19), and
`buildValidatedContentRegistry` takes them as an optional third argument, composed by the same
rules. Without the §6 resolution stamp to change a host's version, that path stamps each
campaign an attachment reaches itself (04 §10.4), so changed content never sits under an
unchanged version.

---

## 4. The One Change to `ContentRegistry`

```typescript
interface ContentRegistry {
  readonly campaigns: ReadonlyMap<string, Campaign>;
  readonly strings: ReadonlyMap<LocKey, string>;
  readonly resolution?: ResolutionId;         // NEW — §6
}

type ResolutionId = string;
```

Nothing else. The engine still sees campaigns and strings; `resolution` exists so a game can
say what content it ran against (§6), and is otherwise inert.

**It is optional because the other entry point has nothing to put there.** `resolvePacks` always
sets it; `buildContentRegistry` (04 §10.1) builds a registry from already-built campaigns and
knows no packs exist, so requiring the field would mean manufacturing a digest over a pack set
that is not one. That is not a hole in §6's identity story — a registry with no packs has
exactly one resolution of its content, which `campaignVersion` already names on its own.

---

## 5. Dependencies

`dependsOn` names packs a pack requires, by id **and version**. Resolution:

1. **Topologically sorts** the requested set with its transitive dependencies.
2. **Fails on a cycle** — packs are content, and a content cycle has no meaningful fold.
3. **Fails on a version conflict** — two packs requiring incompatible versions of a third is
   an error, not something to resolve by picking one.

> **No version-range solving.** `PackRef` is an exact `{id, version}`. Ranges invite a
> solver, a solver invites backtracking, and a backtracking resolver is a source of
> non-determinism in the one place this platform can least afford it: which content a game
> ran against. If two packs genuinely need different versions of a third, that is a content
> decision for a human, made once, not an algorithm's job to paper over at load.

---

## 5a. Experiment Gates

A/B testing and feature flags are **not** a new mechanism — they are one more reason a pack
might not be in the set `resolvePacks` sees. §4a's promise was "one kind, many settings, no
engine change"; a flag is a setting like any other, resolved by the same pipeline.

```typescript
function applyExperimentGates(
  packs: readonly ContentPack[],
  assignments: Readonly<Record<string, string | null>>,
): readonly ContentPack[];
```

A pack whose `experimentGate` is absent is always included. A pack whose gate is present is
included only when `assignments[gate.experimentId] === gate.variant` — never true when the
assignment is `null` ("not enrolled") or the key is simply missing, which is what makes "no
`ExperimentSource` supplied" (06 §5.5) safe by construction rather than by luck of which
default string was picked. `assignments` is resolved once per session, before this call,
from [`ExperimentSource.resolve`](06-extensibility.md#experimentsource) — one call per
distinct `experimentId` referenced across the candidate packs, keyed by the session's
`bucketKey` (`profileId`, else `seed` — 06 §5.5).

**This runs *before* `resolvePacks`, not inside it.** `resolvePacks` stays exactly as pure
and total as §3 already states — it never learns that gates exist, because the pack array it
receives has already had the excluded packs removed. Nothing about its signature, its fold,
or its purity changes.

**Gate filtering happens before dependency resolution (§5), not after.** A pack excluded by
its gate is simply absent from the set §5's checks run against. The consequence is a rule
that falls out of the *existing* Tier 1 check rather than adding a new one, and it is not
limited to the ungated case: **a pack's `dependsOn` may only name a pack that is present in
every variant assignment where the pack itself is** — in practice, an ungated pack (always
present) or a pack gated on the exact same `{experimentId, variant}` (co-selected by
construction, since one lookup decides both together). Depending on a pack gated by a
*different* experiment, or a different variant of the same one, is legal to author but not
safe: some assignment can select the dependent while excluding the dependency, and "a
`dependsOn` names a pack present in the set" (§7) then fails at session creation rather than
at authoring time. A pack meant to be available in every variant of an experiment cannot
depend on a pack that is not.

**What this does not specify.** Rollout percentages, sticky-session semantics beyond what
`bucketKey` already gives, statistical validity, and measuring an experiment's outcome are
none of them here — they are `ExperimentSource`'s implementation (06 §5.5) or a hosting
concern (§8), the same way *which* packs exist at all is never this document's business.

---

## 6. Identity, and Why Determinism Needs It

This is the part that is not obvious, and it is the reason this document is a contract
rather than a convention.

`GameState` records `campaignId` and `campaignVersion` (04 §2). Under packs, **that is no
longer enough to identify what was played.** A culture pack can replace a string a node
displays, or replace a whole campaign, while `campaignId` and `campaignVersion` stay
identical. Two players on the same campaign version, with different packs resolved, are
playing different games — and a replay of one against the other's registry would diverge
with nothing in the envelope to explain it.

**Two options, and only one of them is workable.**

Adding a pack list to `GameState` fails immediately: it is unbounded, it is host
configuration rather than game state, and it breaks the envelope's rule that identity fields
live in exactly one place (04 §2).

**So `campaignVersion` identifies the resolution, not the pack.** `resolvePacks` computes a
`ResolutionId` — a canonical digest over the ordered `{id, version}` list — and stamps the
`Campaign.version` of every campaign it produces with it. A game therefore records a version
that is unique to the *content it actually ran against*, and:

- **The envelope is unchanged.** No new field, no new rule.
- **Replay is honest.** Loading a fixture whose `campaignVersion` no longer resolves is
  `unrunnable: campaign_version_missing` — the verdict 07 §6 already defines, now reachable
  for the reason it was written for. Under content epochs (16) the same digest names an epoch,
  and a live session can move between epochs by a logged adoption instead of a migration.
- **A migrated save stays `replayCompatible: false`** (04 §10.2) on exactly the same
  grounds.

> **The cost, stated plainly:** re-ordering packs changes every campaign version, so every
> existing save becomes a different version of the content. That is correct — the content
> genuinely did change — but it means pack order is not a knob to fiddle with on a live
> deployment, and a host that reorders should expect saves to require migration.

> **This is also the entire identity story for experiment gates (§5a), unchanged.** Two
> sessions in different variants resolve different pack sets, hence different `ResolutionId`
> digests, hence different `campaignVersion`s — the same distinction §5a's filtering already
> produces, with no further mechanism. A player's variant is legible from their save the same
> way any other content difference is: it is not, directly, but *what they actually ran
> against* is, which is the property that matters.

**The resolution digest is only honest if a pack's own `version` moves when the pack's
content does.** §3's `{id, version}` list is `ResolutionId`'s entire input; a pack whose
`version` a shipped campaign changed underneath without bumping makes `ResolutionId` describe
content that no longer exists. So `version` is not a published number an author picks — it is
`1.0.0+<digest-12>`, a canonical digest (04 §10.1's `canonicalStringify`, then the first 12
hex characters of its SHA-256) over the pack's `campaigns` (each `BuiltCampaign`'s `id`,
`kindId`, `version`, `titleKey` and `content` — never `migrateState`, which is a function and
`canonicalStringify` rejects those outright) and its `strings`, sorted by key rather than left
in the map's insertion order, since the digest names what the pack ships and reordering an
authoring file must not change it. A campaign's `includes` and the pack's `attachments` (§3a)
are digest input too, each **only when present and non-empty** — they change what plays, so a
pack that changes one must move its version, and omitting them when empty leaves every
existing pack's version exactly where it was. `1.0.0` stays as a literal prefix — semver build metadata
for a human skimming a version string, never compared as a range (`PackRef` compares exactly).

There is no engine-supplied function that computes this; each shipped pack (`stable-life-
packs.ts`) calls its own local `packVersion` helper at the `ContentPack` literal. The type
does not enforce it — `version` is a plain `string` — so the guarantee is a convention every
pack author must follow, not a rule the compiler holds them to. `90-decisions.md`'s open
register carries whether that helper should move into the engine as a shared, exported
function.

---

## 7. Validation

Pack resolution adds four checks to the tiered validator (04 §11), and attachments (§3a) add a
fifth that composition runs:

| Tier | Check |
|---|---|
| 1 | A pack's `kindId` matches every campaign it carries; a `dependsOn` names a pack present in the set; two packs requiring different versions of the same id is a conflict; no cycle |
| 1 | No campaign id collides *within* one pack — across packs is an override, within one is an authoring error |
| 1 | No pack writes a `core.reason.*` string key |
| 2 | A pack overrides a campaign or string that no earlier pack supplied — legal, and almost always a typo |
| 1 | An attachment names a host campaign present after the fold (`attachment_host_missing`), and passes every include check 04 §10.4 lists — run at composition, after the fold, not inside it |

The third row is the protected-namespace rule 04 §12 already applies at registry assembly,
restated because a pack is a second way into the same string table. Without it, packs would be
the one path by which a campaign *could* restyle an engine-level error — which is exactly the
thing "clients and tooling depend on those meanings being stable" forbids, and the reason the
rule cannot be assembly's alone.

The last one earns its place: a culture pack whose key is misspelled silently contributes
nothing, and the failure is invisible at play — the original string simply renders.

---

## 8. What Is Deferred

- **Pack discovery and distribution.** How a host finds packs is its business; resolution
  takes an ordered array and does not care where it came from.
- **Partial or lazy loading.** The registry is frozen and pre-validated before the engine
  sees it (04 §10.1), which a lazily-loaded pack would break. Publishing a *whole new
  resolution* into a running host is not this, and is designed in
  [`16-content-epochs.md`](16-content-epochs.md): each epoch is still frozen and validated
  before anything plays it.
- **Community submission and trust.** A pack is data and is validated like any other content
  (02 §4a), so it needs no sandbox — but *who may publish one* is a hosting question, and
  sits with the third-party discussion in [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md).
- **Per-locale pack splitting.** The MVP ships one locale (04 §10.1). A locale-only pack is
  already expressible as a pack contributing nothing but `strings`.
- **Experiment bucketing algorithms, rollout percentages, and outcome measurement.** §5a
  fixes only that a gate is a pure filter over an already-resolved assignment. How that
  assignment is computed is `ExperimentSource`'s business (06 §5.5); analyzing what happened
  under each variant is analytics, out of MVP scope by name
  ([`MVP.md`](MVP.md) §4).
<!-- human-doc:end -->

<!-- human-doc:start path="engine/16-content-epochs.md" -->
---
sidebar_label: Content Epochs
---

# Content Epochs — Live Content Without a Reload

**Document status:** Revision 2 — red-team findings F1–F3 resolved (`90-decisions.md`, 2026-10-08), post-MVP

**Reading order:** after [`11-content-packs.md`](11-content-packs.md), whose `ResolutionId`
this treats as an epoch, [`04-core.md`](04-core.md) §2, §4 and §7, which it amends, and
[`07-replay.md`](07-replay.md) §2, whose fixture it extends.

> **Scope of this document**
>
> How new content reaches a host that is already running — a side quest published into a live
> campaign — without rebuilding the engine, and what that means for each session already
> playing it: when it may move to the new content, who decides whether it can, how the move is
> recorded so replay stays exact, and what happens to a session that cannot move.
>
> It does **not** specify how a host stores, distributes or authorizes publications. It owns
> the in-process seam a host publishes through and the rules every session obeys at it.

---

## 1. The Gap This Closes

The registry is frozen at construction (04 §10.1) and every port is supplied once and never
swapped (06 §4). New content therefore means a new `Engine`, a new `SessionStore`, and a
reload. 11 §8 deferred lazy loading for the same reason: a registry that changes under a
running engine is a registry nothing has validated.

The envelope already had the identity it needed. Since 11 §6, `campaignVersion` is the
resolution digest, and since W120 an attachment is part of that digest — so injecting a side
quest changes the version of every live session on that campaign. What was missing is the rule
for what a running session does when that happens. `deserialize` did not compare the version
at all, which was recorded as a known gap until this design (`90-decisions.md`, *Found by the
2026-10-03 repository review*); rejecting the mismatch would have ended exactly the sessions
injection exists for.

Three directions were settled before this design began, and everything below follows from
them:

- **Replay stays exact.** Moving a session to new content is a logged entry, not a migration,
  so it does not cost `replayCompatible`.
- **A session that cannot move stays pinned** to the content it is playing, which therefore
  has to remain resolvable.
- **The kind judges whether a move is safe.** The core cannot read `kindState` (04 §2), so it
  cannot know whether a removed node is one the player is standing on.

---

## 2. Terms

| Term | Meaning |
|---|---|
| **Epoch** | One resolution of one campaign, named by `(campaignId, campaignVersion)`. Under packs the version is a `ResolutionId` (11 §6); without packs it is the campaign's authored version. |
| **Archive** | Every epoch a host can still run. The engine resolves a state's content through it. |
| **Channel** | The host's answer to "which epoch should this session be on?" |
| **Adoption** | Moving one session from its epoch to another, recorded at one log position. |
| **Pinned** | A session that stays on its epoch, because adoption was refused or never offered. |
| **Adoption point** | One of the four places the session store asks the channel and may adopt (§5.3). |
| **Epoch entry** | A log entry that changes `campaignVersion`: a content entry (an adoption) or a migration entry (a migrated load over a log that already carries an epoch entry, §3.5). |

---

## 3. Data Model

### 3.1 The log carries epoch entries

The envelope gains no field. The element type of `actionLog` widens from `LoggedAction` to a
union. One new member records an adoption; the other records a migrated load (§3.5):

```typescript
type LoggedEntry = LoggedAction | LoggedContent | LoggedMigration;

interface LoggedContent {
  seq: number;          // consumes a seq, exactly like an action
  system: "content";
  from: string;         // the campaignVersion before adoption
  to: string;           // the campaignVersion after; equals GameState.campaignVersion until the next epoch entry
}

interface LoggedMigration {
  seq: number;          // consumes a seq, exactly like an action
  system: "migration";
  from: string;         // the campaignVersion the save was made under
  to: string;           // the campaignVersion the migration restamped
}
```

`GameState.campaignVersion` remains the one place a state's current epoch lives. An epoch
entry records the transition, not the state, so the two never disagree: the last epoch entry's
`to` *is* `campaignVersion`, and an engine check enforces it on `deserialize`. **Once a log
carries an epoch entry, every change of `campaignVersion` leaves one** — an adoption always
appends a content entry, and a migrated load over such a log appends a migration entry (§3.5).
A log with none has never adopted; if it was migrated, `replayCompatible: false` on its record
says so, and nothing replays it.

**The replay input becomes `{ seed, starting version, actionLog }`, and the starting version
is derived, not stored.** It is the first epoch entry's `from`, or `campaignVersion` when the
log has none. A stored `startingCampaignVersion` field would have duplicated what the log
already says — the sixth entry in the envelope-duplication ledger, avoided rather than
recorded.

### 3.2 Sequence numbers and randomness

A content entry takes the seq it would have had as an action, and the next action takes the
one after. Randomness is unaffected in kind: `submitAction` derives its stream from
`action:${seq}` with `seq` the log length (04 §8), so an action after an adoption draws a
stream no other action in that game draws. **Adoption itself draws nothing** — there is no
`content` stream — because nothing about content selection may be random; if it were, the
recorded `to` would be the only thing replay could trust and the kind's judgement would be
unreproducible.

### 3.3 Format version

`GameState.formatVersion` moves from `1` to `2` **only on a state whose log carries an epoch
entry.** `adoptContent` writes `2` when it appends a content entry; a migrated load appends a
migration entry only to a state that is already `2`, and never changes the stamp. A game that
never adopts keeps `1` — through a migrated load too — and serializes byte-identically to today. The reader accepts both, and holds the stamp to the log both ways: a version-`2`
state whose log carries no epoch entry is refused `invalid_state`, so an unepoched game has one
encoding, not two (`90-decisions.md`, 2026-10-09, S130). An engine predating this design
rejects a version-`2` state with `invalid_state`, which is the correct answer — it would read
an epoch entry as an action with no `actionId` — and still reads every state that carries none,
which contains nothing it cannot understand.

> **Why not bump unconditionally.** Every golden file and every stored session would change
> for a feature none of them use, and an older engine would refuse states it reads perfectly
> well. A version stamp names the shape the bytes actually use; a state with no content entry
> uses the old one.

### 3.4 The archive

An archive maps `(campaignId, campaignVersion)` to the `ContentRegistry` that epoch was
published in. It is **content-addressed**: one key names one content, permanently. The
in-memory archive (§4.3) refuses a second publication of the same key with different content,
and accepts an identical one as a no-op.

What "the same content" means is fixed so two archives agree on it, and it is **what the
campaign authored, not the merged table it was played with** (04 C28). An epoch's identity is
the canonical digest (`epochDigest`, 04 §4) of its `EpochForm`, three parts:

- **The composed campaign** — `id`, `kindId`, `version`, `titleKey`, `content`, and `includes`
  when present and non-empty, exactly as 11 §6 has it.
- **Its composition inputs** — the `includes` above, and the attachments applied to it in
  application order (04 §10.4).
- **Its authored strings** — its own and those of every module it composes, transitively, from
  the registry's `provenance` (04 §10.1). For a pack registry, the fold minus engine messages.

Strings are part of an epoch because a session renders through the string table it resolved;
a publication that changes an authored string without changing a version is the silent drift
content-addressing exists to refuse. **Engine messages are not part of it.** The core catalog
and each kind's `reasonMessages` are the running engine's, so an engine upgrade that rewords
an error does not turn every held epoch into a conflict; engine keys resolve from the running
catalog (§5.7), and historical engine wording is not promised. **Ownership is by provenance,
never by prefix**: an authored key that equals an engine key stays authored, and §5.7 says how
both reach a response.

**What is hashed is exactly what is stored.** A durable archive persists the `EpochForm`, the
`EpochPublication` beside it (unhashed: the publishing kind and the reserved keys at that
time), and the digest. Restoring recomputes the digest from the stored form without
recomposing anything, so a module or attachment that has since changed cannot change an epoch
that was published before it did (§5.1a).

**A key resolves to the registry it was first published in**, never repointed to a later
publication's identical copy: what `resolve` answers for a key never changes
(`90-decisions.md`, 2026-10-09, S131).

### 3.5 A migrated load leaves a migration entry

04 §10.2's migration path restamps `campaignVersion` to the loading campaign's own. Before this
revision it left the log untouched, and on a log that already carried a content entry that broke
C26: a save at `e2` whose last content entry ends at `e2`, migrated onto `e3`, would be a state
whose `campaignVersion` and last `to` disagree — refused `invalid_state` by the next `deserialize`
of the session it had just loaded into (red-team F1).

So **a migration that changes `campaignVersion` on a log that already carries an epoch entry
appends a `LoggedMigration { from, to }`**, in the same step that restamps it and sets
`replayCompatible: false`. `from` is the state's `campaignVersion` — which the save's wrapper
must match, or the load is `invalid_state` — and `to` the registry campaign's; the entry is
appended only after the kind accepts the migrated state, so a refused migration appends nothing
(`90-decisions.md`, 2026-10-09, S134). The state is already `formatVersion: 2`, and stays so. A migration
over a log with no epoch entry appends nothing: C26 holds there without one, and the state keeps
`formatVersion: 1`, so a host that migrates but never adopts writes exactly the saves it writes
today, and an engine predating epochs still reads them. Such a log's derived starting version
names the epoch it migrated onto rather than the one its actions were taken on — but the log is
never replayed (`replayCompatible: false`), and the strings and retention rules read that epoch
correctly. A migration that changes only `kindVersion` restamps no version and appends nothing.

**A migration entry is not replayable, and the log says so.** A migration is not a step replay
can perform — the epoch it left is, by construction, one this host could not resolve — so:

- **The entry implies the record.** A state whose log carries a migration entry passed through
  a migrated load, so its save and session record are `replayCompatible: false`. The converse
  does not hold — a migrated log with no epoch entry carries no migration entry — so the
  record stays the authority, and the entry makes the refusal readable from the state where one
  exists.
- **`branchSession` refuses** such a session, as it already refuses `replayCompatible: false`.
- **Capture has no submission for one** (08 §2), so no fixture carries one.
- **Only the epochs after the last migration entry are live.** Retention (§6) and the
  session's string table (§5.7) count the log from there: what came before is history the
  session can no longer replay, and nothing resolves through it.

A migration remains idempotent against its own output (04 §10.2): the second load finds no
version mismatch, runs no migration, and appends no second entry.

---

## 4. Module Boundaries

| Who | Owns | Never |
|---|---|---|
| **Pure engine** | Resolving a state's content by `(state.campaignId, state.campaignVersion)`; `adoptContent`; the content entry | Deciding *when* to adopt or *to what*; publishing |
| **Kind** | `adoptContent?` — whether this state can move from one campaign to another, and what it becomes | Reading the archive, the channel, or the log |
| **Campaign** | `migrateState?` — re-addressing ids the new content renamed, run before the kind judges | Deciding adoptability |
| **Session store** | The four adoption points, consulting the channel, persisting the adopted state in the same write; aliasing engine keys in errors, warnings and messages (§5.7); `forget` on the layer (06 §5.2) | Validating content; choosing a version itself |
| **Host** | Publishing; restoring stored epochs at boot (§5.1a); the channel's policy (one version for everyone, per-profile overlays, staged rollout); durable storage, retention and retirement | Writing a content entry by hand; recomposing a stored epoch |

### 4.1 The engine resolves by state

Every operation that takes a state — `scene`, `view`, `availableActions`, `submitAction`,
`previewAction`, `deserialize`, `migrate`, `adoptContent` — resolves its campaign and string
table through the archive by the state's own `(campaignId, campaignVersion)`, and hands that
registry to the kind as `KindContext.registry` (04 §3.1). The engine's construction-time
`registry` stops being *the* content and becomes *the default epoch*: the one `createGame`
starts on when no version is asked for.

`createGame` takes an optional version. Absent, it starts on the registry's; present, on that
epoch, or fails `unknown_campaign`. **`NewGameConfig` does not change.** 07 §2 records why a
fixture's config carries no version — config is what a player chose, and a version is not
something a player chooses — and that reasoning still holds. The version is the caller's
second argument: the session store passes the channel's answer, the replay runner passes the
fixture's starting version.

The archive is an engine port because content resolution happens inside the pure engine and
the default works: with no archive, the engine builds one holding only its `registry`, and
every behaviour is today's. An archive that does not contain every campaign of `registry` at
its registered version is a construction error, the same treatment a missing kind gets (04 §4)
— the default epoch has to be resolvable.

**The engine reads its registry's campaign map once, at construction.** The default archive and
the version `createGame` starts on both come from that copy, so a host mutating the registry
afterwards changes neither which content a key names nor where a new game starts. **An epoch
resolves only when the archive's answer holds the campaign at that exact version.** A registry
that holds it at another version counts as unresolved — `unknown_campaign` from `createGame`,
`deserialize` and `migrate`, and a construction error for the default epoch — because trusting
it would play a state against content it does not name (`90-decisions.md`, 2026-10-09, S129).

### 4.2 The channel is a session-layer port

The channel answers one question per adoption point: given this campaign, this session and
this profile, which version should it be on? It is a session-layer port, not an engine port,
because *when* is a session-layer concern — the engine is stateless and has no notion of a
session to be offered anything.

A host serving one version to everyone returns its latest publication. A host running
per-profile overlays (a private side quest, an experiment variant) returns a different version
per scope. Omitting the channel is today's behaviour exactly: no session is ever offered a
version, so none adopts.

> **Experiments compose without a new mechanism.** 06 §4 has a host running more than one
> assignment combination build one session layer per `{Engine, ContentRegistry, experiments}`
> tuple. Under epochs that remains correct and is no longer the only option: a channel that
> answers per profile can route each variant to its own resolution inside one layer, and the
> identity story is unchanged — two variants are two `ResolutionId`s, which is what 11 §5a
> already relies on.

### 4.3 The in-memory archive

The engine ships one reference implementation that is both archive and channel. `publish`
takes a built registry, re-runs every campaign's `validateCampaign` against it, refuses a
content conflict, and stores deep-frozen copies — data copied and frozen, functions
(`migrateState`) kept by reference, since they cannot be copied and are code, not content. Its
channel answers **per campaign**: the version of `scope.campaignId` in the last successful
publication that held that campaign. Publication is still whole — a refused publication changes
nothing — but a later publication that omits a campaign no longer withdraws it from the
channel. `latest()` is unchanged: the last registry published whole.

It also exposes what a durable host needs around it: `stored(campaignId, campaignVersion)`
returns the `StoredEpoch` to persist; `restore(stored)` re-enters one at boot (§5.1a), moving
neither `latest()` nor the channel; and `authoredKeys()` answers the alias scope (§5.7).

**Copying at publish answers the by-reference hazard for archived content.** The registry a
host builds still holds its campaigns by reference (`90-decisions.md`), but nothing the archive
serves can be mutated after it validated it. The default epoch has the same guarantee without
publishing: `createEngine` copies and freezes the registry it is given by this same path
(04 §4, S147).

The in-memory archive is append-only and never evicts. A host that needs eviction or
durability supplies its own (§6).

---

## 5. Control Flow

### 5.1 Publishing

```text
host builds a registry (resolvePacks + buildValidatedContentRegistry, or by hand)
archive.publish(registry):
  no registry.provenance → content_provenance_missing
  any authored key reserved, or containing `~` → protected_string_key
  for each campaign: form = (composed campaign, attachments, provenance strings); digest = epochDigest(form)
  for each campaign: kind.validateCampaign(campaign, form.strings ∪ running engine catalog) — any error → refuse
  for each campaign: key = (id, version); if held with a different digest → content_version_conflict
  store frozen copies and each StoredEpoch; latest = this registry; current[id] = version
  → the epochs newly added (an identical republish adds none)
```

The in-memory archive never retires. A host archive that does (§6) also refuses to publish a
retired key, even with an identical digest: retired means `resolve` answers `undefined` for it
forever, and republishing would make it answer again.

### 5.1a Restoring at boot

A durable host re-enters its stored epochs before it serves anything:

```text
for each stored epoch:
  archive.restore(stored):
    epochDigest(stored.form) ≠ stored.digest              → integrity_failure
    an authored key is in stored.publication.reservedKeys  → integrity_failure
    key held with a different digest                      → integrity_failure
    running kind's validateCampaign(form, form.strings ∪ running engine catalog) errors
                                                          → unsupported (not entered)
    otherwise enter it                                    → restored
  integrity_failure → the boot fails
  unsupported       → record it; never offer that version
```

**Restore never recomposes.** The stored form is the composed campaign, so a module that has
changed since, or a pack that no longer resolves, cannot change it — and the digest check proves
the stored bytes are the bytes that were published.

**It always validates, and an unsupported epoch fails soft.** A kind upgrade can make an old
epoch invalid under the running kind; failing the boot for that would let one stale campaign take
the whole host down. So an epoch the running kind rejects is `unsupported`: not entered, never
offered by the channel, and recorded with both kind identities and the validation errors. A
request naming it is the host's `campaign_version_unsupported` (409), distinct from its own
`campaign_version_unavailable`, which means a version it does not offer at all. The warning
`epoch_unsupported` is recomputed on every boot, never persisted, and sets
`potentialRegression: true` when the rejecting and publishing `kindVersion`s are equal — the
same kind rejecting what it accepted is a regression, not an upgrade.

**A key that was not reserved when it was published is tolerated.** An authored key the running
engine now reserves — an engine release added a kind message under that name — restores with a
`historical_string_collision` warning `{campaignId, campaignVersion, key}`, and §5.7's aliases
keep both meanings reachable. A key that was already reserved at publication could only be in
the form if the store was tampered with, so it is an integrity failure. An authored `~` key in a
legacy epoch is tolerated the same way.

`restore` moves neither `latest()` nor the channel: which version a new session starts on is the
host's publication, not the order it reloaded its history in.

No session is touched. Publication only changes what the channel will answer at the next
adoption point. A campaign whose `kindId` names no registered kind has no `validateCampaign` to
run and refuses the publication `unknown_kind`, as `buildValidatedContentRegistry` would; the
core-owned Tier 1 checks are not re-run, since nothing between building a registry and
publishing it can change them (`90-decisions.md`, 2026-10-09, S131).

### 5.2 Creating a session

`createSession` asks the channel for the campaign's version and calls `createGame(config,
version)`. No channel, or a channel with no answer, starts on the registry's version; an answer
that is not a string is read as no answer. Creation is not an adoption: the game starts on that
epoch, with no content entry, exactly as if it had been the registry's. The store takes the
campaign's kind and profile data from the offered epoch, through `engine.content.resolve`, and
an offer naming a version the archive does not hold fails creation `unknown_campaign`, as
`createGame` does — creation is not covered by "adoption never fails a command", and a silent
fallback would start the player on content the host did not choose (`90-decisions.md`,
2026-10-09, S133).

### 5.3 The adoption points

| Point | When | In the same write as |
|---|---|---|
| `submitAction` | After the action commits, before the scene is projected | The accepted action |
| `resumeSession` | Before the scene is returned | Its own write, revision + 1 |
| `loadGame` | After the save resolves, before the scene is returned | The new session's first write |
| `branchSession` | After the retained prefix replays, before the scene is returned | The branch's first write |

At each, under the session lock: ask the channel; if it names a version other than the
state's, call `engine.adoptContent(state, version)`; persist the result with whatever else that
command writes; project the scene from the adopted state. At `submitAction`, what the action
produced stays on the epoch it resolved on: the profile fold receives that epoch's campaign and
the messages come from it, because the changes being folded were made against it
(`90-decisions.md`, 2026-10-09, S133).

**Queries never adopt and a rejected action never adopts.** A query writes nothing, and making
one write would break 04 §7's line between look and change. A rejected action leaves the state
unchanged by contract (04 §4 step 5); adopting on rejection would make the refusal a write.

**Adoption never fails a command.** A refusal leaves the session pinned and the command
completes on the old epoch. So does a channel that throws — it is read as no offer, the
reading `validateState` gives a throw (04 §3) — because a host defect in a policy hook must not
stop a player mid-turn. The engine never sees the channel, so it cannot report one failing; the
host observes its own. The engine emits `core.content.pinned` for every refusal it judges.

> **Why after the action and not before.** Adopting before dispatch would resolve the
> player's chosen action against content they had not seen: the scene offered choice `c` under
> the old epoch, and the new epoch might have moved it. After commit, the player always
> resolves what they were shown, and the next scene is the first one drawn from the new
> content.

### 5.4 `adoptContent`, step by step

```text
adoptContent(state, to):
  0. to == state.campaignVersion → return adopted, same state           // idempotent: no entry, no event
  1. state.status != "active"    → pinned session_ended
  2. from = archive.resolve(campaignId, state.campaignVersion)          // always resolves: deserialize checked
     target = archive.resolve(campaignId, to); missing → pinned unknown_campaign
  3. target campaign's kindId != state.kindId → pinned content_kind_changed
  4. kind.adoptContent absent → pinned content_not_adoptable
  5. kindState' = target.migrateState?(kindState, from.version)         // failure or throw → pinned migration_failed
  6. decision = kind.adoptContent(kindState', fromCampaign, targetCampaign)  // throw → pinned content_incompatible
     refused → pinned decision.reason
  7. kind.validateState(decision.state, targetCampaign) false → pinned invalid_state
  8. return adopted: { ...state, formatVersion: 2, campaignVersion: to, kindState: decision.state,
       actionLog: [...log, { seq: log.length, system: "content", from: state.campaignVersion, to }] }
```

Every pinned outcome returns the reason and no state, emits `core.content.pinned`, and leaves
the input untouched. An adoption emits `core.content.adopted`; step 0's no-op emits nothing,
so a channel that offers the current version on every command floods no event stream
(`90-decisions.md`, 2026-10-09, S130). Neither produces a `StateChange`
or an `OutcomeMessage`: adoption is not play, so nothing reaches the profile fold (04 §7.1) and
nothing claims a turn happened. Telling the player that new content arrived is a client's
choice, made from the scene it already re-renders.

`Campaign.migrateState` runs on adoption under the same rule 04 §10.2 states for loads: it may
re-address published ids and drop or default references that no longer resolve, and it may
never invent play. It runs on the *target* campaign because the target is the content that
knows what it renamed. Adoption does not run `Kind.migrateState`: a kind-shape change is a
kind-version change, which is a save-load concern, and a running engine has one kind version.

Because it runs from the session's own version, a campaign migration must accept a predecessor
it has nothing to re-address, returning the state with no id moved (04 §10.2). An extension
that keeps its predecessor's migration is called with exactly that version. A migration that
refused it would pin every live session on the extension's first adoption
(`90-decisions.md`, 2026-10-15).

### 5.5 The story-graph rule

The story-graph kind adopts additive change and refuses anything that could strand the
player. After any campaign migration, it adopts iff:

- `currentNodeId` names a node the target has, **that node is a `ChoiceNode`, and at least
  one of its choices is available** — `showWhen` true and requirements met — against the
  adopted state, after the insertion below;
- every `visitedCounts` key and every `unlockedAchievements` id exists in the target;
- every variable the state carries that the target declares holds a value the target's
  declaration admits: its `VarType`, and for an `enum` one of its `values`, for an `int` within
  its `min`/`max`;
- no variable the source declared and the state carries is missing from the target.

Variables the target declares and the state lacks are inserted at their declared initial value.
Everything else passes through unchanged — including a variable neither campaign declares, which
load already tolerates as unread. A refusal reasons `content_incompatible`.

The variable condition judges the carried value, not only its type. A target that narrows an
`enum` or an `int` range past a value the session holds is refused: an `enum` holding a dropped
member would read normally but fail a later `copy` into another `enum`, so the adoption would
look additive and still break a move. The narrowed `int` is refused with it so that one rule
covers both (`90-decisions.md`, 2026-10-15, replacing the type-only rule of 2026-10-09, S132).
An author who narrows a declaration writes a `migrateState` that moves the excluded values.

**The node the player stands on must still be a place to act.** An active story-graph session
always rests on a choice node, because `submitChoice` and `createGame` both settle until they
reach one (`20-contract.md`, story-graph §8.2). Adoption runs no settle — settling would draw
randomness and walk nodes, which is play, and C24 forbids it — so a target that turned the
current node into an ending, an auto or a random node, or gated away every choice it offers,
would leave an active scene with nothing to submit: every choice rejects `not_a_choice_node` or
its gate, and an ending the target means is never recorded (red-team F2). Such a target is
refused and the session stays pinned on content where it can still play. An author who means to
end a session in place does so through content the player reaches, not by rewriting the node
under them.

That last condition settles what `validateState` deferred (`20-contract.md`, story-graph §8.1):
a save whose campaign later dropped a variable is still tolerated *at load*, because the save is
the record and refusing it strands the player; *adoption* refuses the same silent drop, because
there the old epoch is still playable and staying pinned costs nothing. An author who means to
drop a variable writes a `migrateState` that drops it.

### 5.6 Replay and branching

Replay re-runs a log from its starting version. For each entry: an action goes through
`submitAction`; a content entry goes through `adoptContent(state, entry.to)` and must adopt; a
migration entry is never reached, because no replayable log carries one (§3.5). A
content entry that now refuses is a divergence — the kind's compatibility rule changed, which is
precisely what a cross-version oracle exists to catch (07 §6). The C1 harness (04 §14) treats
both entry types the same way: byte-identical serialization after every entry. `adoptContent`
takes only the target, so the harness first checks a content entry's `from` against the
replay's current `campaignVersion` and fails the fixture, naming both, when they differ
(`90-decisions.md`, 2026-10-09, S130).

`branchSession` replays the retained prefix the same way, then reaches its own adoption point.
`atActionCount` counts log entries of every type, so a fork may fall either side of an adoption;
a branch taken before one starts on the old epoch and is offered the new one on return.

### 5.7 Strings across an adoption

A client renders keys from one call with a table from another: `getScene`, then `getStrings`.
Between the two, another client's `resumeSession` may adopt, and if the new epoch renamed a key
the scene carries, a table drawn from the new epoch alone cannot resolve it. Reading the table
first permits the inverse. Every call respects the session lock; the race is between completed
calls, so the lock cannot close it (red-team F3).

**So a session's string table spans every epoch the session has run on, and only grows.**
`getStrings(sessionId)` returns the union of the string tables of the session's live epochs —
its starting version, or the last migration entry's `to` when the log carries one (§3.5), and
every content entry's `to` after it — each key resolved from the most recent of those epochs
that defines it. The current epoch therefore wins every key it has, and a key it dropped still
resolves through the epoch that last had it. A session that never adopted gets exactly the table
it always did.

That makes one property hold, and gives a client one rule:

- **Any key in any result the store returned for a session resolves in every later
  `getStrings` of that session.** Every such key came from an epoch the log named when the
  result was built, and within one session id the log only grows (C27).
- **A client that meets a key its cached table lacks fetches the table again**, and the key is
  then present. The mismatch the red team found is therefore detectable, and recoverable with
  the surface a client already has.

It also covers the case the race only illustrates: a `submitAction` that adopts after commit
returns messages built on the old epoch beside a scene projected from the new one (§5.3), and
one table resolves both.

**What it does not promise** is the wording a key had when the result was built. A key both
epochs define resolves to the newer text, so an older scene can show newer wording for a key the
new epoch reworded. That is accepted rather than designed away: the new wording is the content
the host published, and a client that needs the exact old text is asking for the old epoch,
which `getStrings` is not the API for.

The union adds nothing to retention (§6): every epoch it spans is already named by the session's
log, so retention already keeps it. A host archive that drops one anyway costs only that
epoch's contribution: `getStrings` is a query, so an epoch that no longer resolves is skipped
and the union of the rest returned (`90-decisions.md`, 2026-10-09, S133).

**The union carries only authored strings; engine keys come from the running engine.** Since an
epoch's identity excludes engine messages (§3.4), the table resolves every engine-owned key —
`core.reason.*`, a kind's `reasonMessages` — from the running catalog. Historical engine wording
is not promised, for the same reason a newer epoch's wording wins above.

**Response aliases keep a colliding key's two meanings apart.** A restored epoch may author a key
the running engine now owns (§5.1a). Without help, one table entry would have to answer for two
texts. So an engine-owned reference to such a key travels under an alias, `~k`, or `~n~k` with
the smallest free `n` when an authored key already takes `~k` — and only the alias's table entry
carries the engine text, while `k` keeps the authored one. 04 §7 contracts the full rule; the
design choices behind it are these:

- **Aliases are applied where the reference is produced, never by matching text.** A kind's
  projection calls `ProjectionContext.engineRef` (04 §3.1) on each engine-owned key it emits; the
  store aliases `errors`, `warnings` and `messages` after the profile fold and logging have
  consumed them unaliased. A value whose owner varies — a story-graph `reasonKey` that is
  `requirementFailKey` when the choice sets one — carries its owner on an internal carrier to the
  point that aliases it. Matching text could not tell an authored `k` from an engine `k`, which is
  the whole problem.
- **Only colliding keys are aliased in production**, so today's responses are byte-identical and
  goldens and replay fixtures do not change. A test context (`aliasEngineKeys: "all"`, 06 §4)
  aliases every engine-owned reference, so the path is exercised continuously rather than first
  on a legacy restore.
- **The scope is the archive's authored keys, not the session's.** One map then serves every
  session and every surface — scenes, views, actions, previews, errors, messages, `getStrings`,
  `listCampaigns`, offline bundles — and it changes only when `restore` adds an epoch or a host
  archive retires one (§6), never on `publish`, which refuses the collision outright (04 §12).
- **An alias is presentation.** It never reaches `GameState`, the log or `serialize()` (04 C29),
  and a client must not persist one apart from the table it came with: the same key may alias
  differently after the host restores or retires an epoch, which is why 04 C27 excludes aliases.

### 5.8 Simulation and world-graph: rewrite what was copied

Story-graph state holds ids and play. Simulation and world-graph state also holds **copies of
content**: the rent stamped at move-in, a price set from a product's default, the whole map.
Adding only what is new would leave every retuned copy at its old value, so for these two kinds
an adoption rewrites the copies (`90-decisions.md`, 2026-12-27). Neither rule is built.

Each rule compares three things: the value in the state, the value `from` authored and the
value `to` authored. `adoptContent` already receives both campaigns, so no state field, port or
core signature changes.

| The value is | Recognised by | On adoption |
|---|---|---|
| A **copy** play has not moved | equal to what `from` authored | takes `to`'s value |
| A copy play **has** moved | different from what `from` authored | kept, except where `to` bounds it (a price band, a capacity, a meter range), when it is clamped |
| **Play**: money held or owed, history, counters, progress, draws already taken | named below per kind | never rewritten |
| A value the kind **reads from content live** | not stored in state | nothing to do; the new value applies from the next command |

Four consequences hold for both kinds.

- **Adoption never charges, refunds, completes or resolves anything.** It restates the terms a
  game is played on. A course, project or objective that the new terms already satisfy
  completes at the next tick or action that would have judged it (C24).
- **An id the state holds and the target does not define refuses the adoption**, after the
  target's `migrateState` has had its chance to remap it. The exceptions are the entries the
  tables below say are **dropped**: offers not yet accepted, seeded records, and copies that
  exist only because the content listed them.
- **A change that would end the game on the spot refuses**: a week or tick limit the target
  sets at or before the game's current week or tick.
- **An id a migration renamed has no `from` value under its new name**, so nothing can show it
  is an unmoved copy. It is kept, and only the bounds apply.

A play-moved value that happens to equal `from`'s is indistinguishable from a copy and follows
the content. A price a player deliberately set back to the default is the ordinary case, and
following the new default is accepted rather than tracked with a flag in state.

### 5.9 The simulation rule

Actor rules apply identically to the player and every rival (10 §6.2).

| State | Rule |
|---|---|
| `housing.weeklyCostCents`, `utilitiesCents`, `transportCents` | Copies of the held `HousingDefinition`. A new rent applies from the next charge |
| `housing.depositPaidCents`, `overdueRentCents`, `evictionStage`, `rentDueWeek` | Play |
| `currentEmployment.weeklyPayCents` | Copy of the job's base pay. A negotiated raise differs from it, so it is kept |
| `currentEmployment.employerId` | Copy of the job's |
| Finances, needs, attributes, skills, counters, flags, history records, `purchasePriceCents`, tuition paid and outstanding | Play |
| Starting cash, background, inventory and location | The opening of the game, never granted again |
| `calendar.totalTimeUnits` | Left alone: `start_of_week` already rereads the campaign, so the new budget starts next week and a plan already queued stays payable |
| `activeEffects` seeded from `startingEffects` | Copy, matched by effect id. Effects granted in play are kept, and item effects are already rebuilt from content every week |
| `world.npcs` | `currentRole` and `availability` are copies. A new NPC is seeded as at creation. A removed NPC is dropped only if it has no relationship and no memory beyond its starting ones |
| `goals`, the player's and each rival's | The set follows the scenario's `goalIds`: a new goal starts fresh, a removed `active` goal is dropped, a removed `completed` or `failed` goal refuses |
| Rivals | The set is unchanged. `strategyId` and `displayNameKey` are copies |
| `jobMarket.openings` | `contested` and `positionsAvailable` are copies. An opening for a removed job is an offer, and is dropped |
| `activeOpportunities` | `kind`, `targetId` and `terms` are copies; `expiresAtWeek` was shown to the player and is kept. A removed opportunity is dropped |
| `pendingEventResponses.availableChoiceIds` | Copy of the event's choices. A removed event refuses |
| `headlinePool` | A removed headline leaves the pool; a new one enters at the next refill |
| `chainStates.scope` | Copy. A removed chain refuses |
| The queued `plan` | An action naming a dropped offer or a removed choice refuses the adoption: the plan is the player's, and adoption does not edit it |

A removed job, course, housing, item, event, location, project, business, trait or goal
definition that history still names refuses too. A campaign retiring a job, course, housing,
item or event can remove or remap the reference in its migration (10 §16). The published
migration has no domain for the others, so removing one of those pins any game that names it.

### 5.10 The world-graph rule

| State | Rule |
|---|---|
| Map terrain, paths, zones, spawn points, exits, size | Rebuilt from the target's map definition. Play cannot edit them. `map.revision` rises by one |
| Scenery | Rebuilt from the scenario's placements, since no action creates or moves it. A placement that matches keeps its id |
| Buildings and construction sites | Keep id and position. `width` and `height` are copies of the footprint. Each must still pass the placement check, in entity-id order, on the new map |
| Scenario building placements added by the target | Not built: they are the opening of the game |
| `pricesCents` | A price equal to the old default takes the new one; any other is clamped into the new band. A product added to a service building enters at its default price and `initialUnits` |
| A product the target no longer lists for a building | Its price and stock entries are dropped |
| `inventory` | Stock is play. It is clamped to a lower capacity; a product that becomes unlimited holds `null`, and one that becomes finite holds `initialUnits` |
| `workRemaining` | Work done is kept: the new remainder is the new total less it, not below zero |
| `unlockedContent`, `activePolicyIds` | What the target's scenario adds is added and what it removes is removed. Changes made in play stand |
| `objectives`, `failures` | The sets follow the scenario as goals do (§5.9). `target` is a copy. A `met` objective stays met |
| Guests and staff | Position kept. Every path is cleared so it is found again on the new map. A staff member's task is dropped as `assign_staff` drops it; the site or incident still holds its remaining work |
| A guest's intent | Reset to wait when its building, product or exit is gone |
| A guest's `needs`, `conditions`, `opinions`, `preferences` | Clamped to the new range. A meter the archetype gains starts at the midpoint of its initial range, rounded down, because adoption draws nothing. A meter it loses is removed |
| Guest cash, satisfaction, patience and stay; finances; wear, cleanliness; incidents; counters | Play |

The rule refuses when `startScenarioId` or the scenario's `mapId` changes, a building changes
operation kind, any placement check fails, a guest or staff member would stand on a cell that
is no longer walkable or is now inside a footprint, a referenced zone is gone, or an id held in
state is undefined in the target. World-graph has no published migration, so a removed id there
always pins unless the host's campaign supplies `migrateState` in code.

---

## 6. Distribution

The engine is an in-process library; moving content between machines is the host's. What the
engine requires of a multi-instance host is narrow:

- **Every instance resolves every epoch any session names.** A session written on instance A
  after adopting epoch `e2` and resumed on instance B fails `unknown_campaign` if B has not
  received `e2`. Content-addressing makes the obligation safe to meet lazily: an epoch fetched
  late is the same epoch.
- **Channel answers may disagree across instances for a while.** Instance A may offer `e2`
  while B still offers `e1`. That is harmless: adoption is recorded in the session's own log,
  the store's revision check (04 §7.2) refuses a stale concurrent write, and a session offered
  `e1` while on `e2` is offered a rollback the kind judges like any other move.
- **The durable form is the stored epoch, not the inputs that built it.** A host persists each
  `StoredEpoch` (04 §4) and restores it at boot (§5.1a) without recomposing. Storing ordered
  pack references instead would be smaller, but a rebuild re-runs composition and attachment
  against whatever modules the host holds *now*, so an epoch's content would depend on code
  and packs published after it. The stored form is what the digest covers, and the digest is
  what proves the restore.

**Retention.** An epoch may be dropped only when no live session, no save and no retained
fixture names it — as a starting version or as any content entry's `from` or `to`, counting, in a
log that carries a migration entry, only from the last one's `to` (§3.5). Dropping one
earlier turns those into `unknown_campaign` at the next load and `campaign_version_missing` at
the next replay. The engine cannot see saves or fixtures, so it cannot enforce this; the
in-memory archive sidesteps it by never evicting.

**Retirement is how a host archive drops one.** A retired key answers `undefined` from
`ResolutionArchive.resolve` forever (04 §4), and the host's `publish` refuses it from then on, so
the key can never name different content later. The engine caches no resolution, so retirement
takes effect on the next call. A session cached in memory on a retired epoch is dropped with
`SessionLayer.forget` (06 §5.2). Replay engines are built over the same host archive, so a
fixture naming a retired epoch is `unrunnable: campaign_version_missing`, not a silent pass
against something else.

---

## 7. Failure Modes

| Where | Condition | Result |
|---|---|---|
| `publish` | A campaign fails `validateCampaign` | Refused with its validation errors; nothing stored, `latest` unchanged |
| `publish` | A key is held with a different digest | Refused `content_version_conflict`; nothing stored |
| `publish` | The registry has no `provenance` | Refused `content_provenance_missing`; nothing stored |
| `publish` | An authored key is engine-reserved or contains `~` | Refused `protected_string_key` (`details.reason`: `engine_reserved` or `response_alias_namespace`); nothing stored |
| `publish` (host archive) | The key was retired | Refused `content_version_conflict`, even with an identical digest |
| `restore` | The stored form's digest ≠ the stored digest; an authored key was reserved at publication; or the key is held with a different digest | `integrity_failure` — the host's boot fails |
| `restore` | The running kind rejects the stored form | `unsupported`: not entered, never offered; `epoch_unsupported` warning, recomputed each boot, `potentialRegression` when the same registered kind id and version that published it rejects it |
| `restore` | An authored key the running engine now reserves | Restored with `historical_string_collision`; responses alias the engine key (§5.7) |
| `restore` | A legacy authored key containing `~`, from before `publish` refused one | Restored with no warning: no engine key contains `~`, so nothing collides, and an alias takes the next free `~n~k` (§5.7) |
| Host request | Names a version whose restore was `unsupported` | `campaign_version_unsupported` (409) — distinct from the host's `campaign_version_unavailable` |
| `createEngine` | `archive` lacks a registry campaign at its registered version | Throws — a construction error |
| `createGame` | The requested version does not resolve | `unknown_campaign` |
| `deserialize` / `migrate` | `(campaignId, campaignVersion)` does not resolve | `unknown_campaign`, emitting `core.deserialize.rejected` — closes the retained gap |
| `deserialize` | Last epoch entry's `to` ≠ `campaignVersion`, an epoch entry in a version-`1` state, or a version-`2` state with no epoch entry | `invalid_state` |
| Adoption | Target missing; kind changed; seam absent; migration failed; kind refused; result invalid; session ended | Pinned, with the §5.4 reason; the command completes |
| Adoption point | Channel throws | No offer; the command completes |
| Adoption point | The adoption-only write at `resumeSession` fails (`storage_failure`, `concurrent_modification`) | The store restores the cached record — and evicts it on a conflict; `resumeSession` returns the unadopted scene, and the next adoption point retries. `core.content.adopted` was already emitted, so the event stream can show an adoption that did not persist |
| `createSession` | The channel offers a version the archive does not hold | `unknown_campaign`; nothing created |
| `loadGame` | The save's wrapper `campaignVersion` ≠ its state's | `invalid_state`, like the wrapper's other identity fields (`90-decisions.md`, 2026-10-09, S134) |
| `loadGame` | The save's epoch is archived and its `kindVersion` matches | Loads on that epoch with no migration — `replayCompatible` kept — then adopts |
| `loadGame` | Otherwise | 04 §10.2's migration path; one that changes `campaignVersion` on a log carrying an epoch entry appends a migration entry (§3.5) |
| `branchSession` | A version the retained prefix names does not resolve | `unknown_campaign` (the existing row, widened) — every version checked through `engine.content.resolve`, exact version match, before anything is created (`90-decisions.md`, 2026-10-09, S134) |
| `branchSession` | A recorded content entry now refuses | `invalid_state`; nothing written |
| `branchSession` | The log carries a migration entry | `invalid_state` — the existing `replayCompatible: false` refusal, readable from the log where the entry exists |
| Adoption, story-graph | The target's node at `currentNodeId` is not a choice node, or offers no available choice | Pinned `content_incompatible` (§5.5) |
| Adoption, simulation or world-graph | A held id is undefined in the target, a queued or placed thing no longer fits, or a new limit would end the game | Pinned `content_incompatible` (§5.9, §5.10) |
| `getStrings` | A key an earlier result carried is absent from the current epoch | Resolved through the most recent live epoch that defines it (§5.7) |
| `getStrings` | A live epoch no longer resolves | Skipped; the union of the rest is returned (§5.7) |
| Replay | The campaign id is gone from the runner's registry | `unrunnable: campaign_withdrawn` |
| Replay | The starting or any recorded version does not resolve through the archive | `unrunnable: campaign_version_missing` |
| Replay | An adoption submission names the version the game is already on | The runner throws — a malformed fixture, not a divergence (`90-decisions.md`, 2026-10-09, S135) |
| Replay | A recorded adoption now refuses | `diverged` at that index |

> **The load-path refinement is the quiet win.** Before epochs, a save made under any older
> version migrated — and a migrated save is `replayCompatible: false` forever. With an archive
> holding the save's epoch, the save loads exactly as it was made and moves forward by logged
> adoption instead. Migration remains the path for content the archive no longer holds and for
> kind-shape changes, which is the job it was designed for.

---

## 8. Concurrency and Ordering

- **Adoption is ordered with the session's own commands by the session lock** (04 §7, lock
  domains). It is part of a command, never a separate operation racing one.
- **Publication is not ordered with sessions at all.** A session sees a new epoch at its next
  adoption point, never before, and never because something was pushed to it. There is no
  broadcast.
- **The archive serializes publications.** `latest` is the last publication that succeeded;
  a refused one changes nothing. An identical republish of an older registry succeeds, adds no
  epochs and becomes `latest` — that is how a host rolls the channel back. Nothing already
  adopted is undone: a session on a newer epoch is offered the older one at its next adoption
  point, and the kind judges that move like any other (`90-decisions.md`, 2026-10-09, S131).
  The channel answers per campaign (§4.3), so the rollback moves only the campaigns that
  registry holds; `restore` moves neither `latest` nor the channel.
- **Versions carry no order.** The channel may name an older epoch — a rollback — and the kind
  judges that move like any other. Requiring monotonic versions would need a total order over
  `ResolutionId`s, which are digests and have none.
- **`revision` rises on an adoption write** (04 §7.2). An adoption at `submitAction` rides the
  action's increment; one at `resumeSession` is its own.

---

## 9. Alternatives Considered

| Rejected | Why |
|---|---|
| **Additive adoption only for simulation and world-graph** | Keeps every value a save copied, so a retuned rent, price or map never reaches a running game, which is the point of adopting (`90-decisions.md`, 2026-12-27). |
| **Stop copying content into simulation and world-graph state** | Retunes would apply by themselves, but both state shapes change, every save migrates and both kinds' golden files are re-recorded. |
| **A flag in state marking each player-moved value** | Exact, but changes both state shapes to tell apart a case the content comparison gets right except when a player restores a default. |
| **Adopt before the command runs** | The player's action would resolve against content they were not shown (§5.3). |
| **A version field on `NewGameConfig`** | Config is what a player chose; 07 §2's reasoning that a version is not one of those still holds. The caller's second argument carries it instead. |
| **An `Engine.withContent(registry)` decorator** | A per-command engine over one registry cannot replay a log that crosses an epoch boundary: replay needs every epoch the log names, which is an archive by definition. |
| **A chain of log segments, one per epoch** | Splits the replay spine into pieces whose boundaries live outside the log. One log with content entries keeps `{ seed, actionLog }` the whole input. |
| **Adopt by default when the kind has no seam** | The core cannot tell additive from breaking without reading `kindState`. Defaulting to adopt is defaulting to stranding; pinned costs nothing. |
| **Host-wide publication only, no per-session channel** | The settled scope is both. A host-wide archive with no per-scope answer would make overlays a second design later, against a contract that had already assumed one answer per host. |
| **Route adoption through save migration** | Migration costs `replayCompatible`, which is the opposite of the first settled direction. |
| **Reject a version mismatch on `deserialize`** | Turned down in plan 53 (D3): it ends exactly the sessions injection exists for. Resolving the version through the archive replaces the gap rather than closing it by refusal. |
| **Bump `formatVersion` unconditionally** | §3.3. |
| **Rename `campaign_version_missing` to a new verdict** | The type is public and three suites switch on it; widening what triggers it costs nothing. |
| **Exempt migrated states from C26** (F1) | `replayCompatible` lives on the save and the session record, not on `GameState`, so `deserialize` cannot see an exemption; and an unchecked last `to` is the integrity check removed rather than satisfied. |
| **Log every migration that changes `campaignVersion`** (F1) | One unconditional rule, and the log would name every epoch a game ran on — but every migrated save of a host that never adopts would become `formatVersion: 2`, breaking the byte-identical promise of §3.3 and stranding those saves on an engine rollback. What it buys is a truthful starting version on logs that are never replayed. |
| **Reuse `LoggedContent` for a migration** (F1) | Replay would read it as an adoption and try to repeat it; a migration's source epoch is one the host could not resolve, so the attempt fails as a divergence that is really a category error. |
| **Settle the story-graph state at adoption** (F2) | Settle walks nodes and may draw randomness — play, which C24 forbids adoption to invent. |
| **Require only that the node's type is unchanged** (F2) | Misses a choice node whose every choice the target gated away — the same stranding by a different edit. |
| **Stamp each `Scene` with its epoch and let `getStrings` take one** (F3) | Exact, but a new field on `Scene`, a new parameter on a store operation and its MCP tool, and still two epochs in one `SessionActionResult` when `submitAction` adopts after commit. The union answers both with no surface change. |
| **Digest the registry's full string table** (plan 54) | What §3.4 used to say. An engine release that rewords one error changes every held epoch's digest, so every republish after an upgrade is a `content_version_conflict` and every durable restore an integrity failure. |
| **Decide ownership by key prefix** (plan 54) | `core.reason.*` covers the core but not a kind's `reasonMessages`, and an authored key may legitimately equal an engine key a later release added. Only the builder knows who wrote a key, so it records it (`provenance`). |
| **Fail the boot on an epoch the running kind rejects** (plan 54) | One stale campaign would take the whole host down after a kind upgrade. Integrity failures still fail it; a validation failure is `unsupported`. |
| **Skip validation on restore** (plan 54) | The epoch was valid under the kind that published it, not necessarily the one running. Entering it unvalidated would let the first command find out. |
| **Rename the authored key instead of aliasing the engine one** (plan 54) | Authored keys are inside saves, logs and fixtures; renaming them changes state. An engine key on a response is presentation, so the alias costs nothing outside it. |
| **A structured `LocRef { key, owner }` on every response** (plan 54) | Exact without aliases, but a type change on every surface that carries a key, for a collision no current campaign has. Left in the open register. |
| **`forget` on `SessionStore`** (plan 54) | `SessionStore` is the client surface, one-to-one with the MCP tools (09 §4). Eviction belongs to the host that owns persistence, so it is on `SessionLayer` (06 §4). |

---

## 10. Story Extension Is Subsumed

The 2026-10-03 review asked for a story-extension contract: Adventures merges extension JSON
into a base campaign by reading the portable story shape directly, which breaks silently on a
submodule bump (`90-decisions.md`). Epochs answer it in two halves, and neither is a new merge
framework:

- **Delivery is an epoch.** A published extension is a new resolution, validated at publish,
  reaching live sessions through adoption.
- **Authoring is an attachment.** 11 §3a and 04 §10.4 already contract how one pack adds to
  another campaign, validated after the fold. That is the stable, engine-owned extension shape
  the review asked for.

Adventures' merge does more than an attachment: each attachment adds one choice and one include
into an alias-prefixed module, while the merge can add choices to many base nodes, unprefixed
nodes and base achievements, and string overrides. Those are recorded as gaps in the attachment
model (`90-decisions.md`) rather than as a reason for a second extension contract.

**Attachments are published, so published content leaves the downstream merge**
(design/30-slices.md, S141). A module publishes as an ordinary, usually hidden, campaign file.
Its attachment rides the manifest (04 §19), and a host passes the manifest's attachments to
`buildValidatedContentRegistry`. No source checkout and no host build is involved, which is
what the extension needed. An engine change to the portable story shape is then an ordinary
contract change, not a silent break of a downstream reader.

**Host-accepted extensions keep the merge, and that path is the host's** (decision log,
2026-11-29). Adventures' player-submitted and admin-source extensions do what an attachment
cannot: add unprefixed nodes that `goto` base nodes directly, add choices to any number of base
nodes, add achievements to the base campaign, and override base strings. Adventures therefore
keeps its merge and its `+ext` stamp for them. The engine contracts neither, so an engine change
to the portable story shape can still break that reader without a type error; its tests are the
guard. The four differences are registered as attachment gaps (`90-decisions.md`).

**An attached campaign's derived version is the engine's.** Content-addressing refuses a
campaign whose content changed under its authored version, and an attachment changes it. So the
unpacked registry stamps every campaign an attachment reaches as
`<authored>+att.<12 hex>`, over the attachments that reach it in application order (04 §10.4),
and refuses an authored version that already uses the `att` identifier. Owning it in the engine
means every host derives the same version for the same publication, which is what makes the
archive's content addressing hold across hosts. For published content it replaces Adventures'
`+ext` convention (plan 54, D2), the host-side form of the same rule; host-accepted extensions
keep `+ext` (above).

**Sessions already on a `+ext` epoch stay pinned.** Moving published content to `+att` changes
the version a republished campaign carries, and the module's node and achievement ids now carry an
alias (`alias::x`) that the merge did not add. To the adoption rule (§5.5) that is a removed
node, so a session that entered the extension cannot adopt, and stays on its archived epoch
until it ends. No migration is offered, since the extension was optional content. The accepted
cost is that a hidden achievement awarded under the old id and again under the composed one
appears twice in a profile that holds both.

---

## 11. Open Questions

- **Catalog refresh.** `listCampaigns` reads the session layer's construction-time registry,
  so a campaign that first appears in a publication is playable through the channel but not
  listed. Adventures answers it host-side with no engine change: it serves its own catalog from
  its current publication and admits every session creation through its own channel (plan 54,
  D4). The engine signature waits for a second host.
- **Simulation and world-graph adoption.** Neither declares `adoptContent`, so every session of
  theirs stays pinned. Each kind's rule is its own design, and neither has a host asking yet.
- **The durable archive.** What it stores and restores is now contracted (§5.1a, 04 §4), and so
  is retirement (§6). How it proves an epoch is unreferenced before retiring it is host-owned
  and unspecified, since it needs saves and fixtures the engine cannot see.
- **Overlay privacy beyond capture.** 08 §4 treats an overlay's resolution as personal data in
  a fixture. Whether an overlay's existence leaks through anything else a host exposes is not
  designed.
- **A shared `packVersion` helper.** Already in the register; epochs make the convention more
  load-bearing, since a pack that changed without moving its version now publishes a conflict.

- **A published migration accepts one predecessor.** A portable `migration` block names a
  single `fromVersion`, so a session two publications behind is pinned `migration_failed`
  even where the kind would adopt it. This reaches story-graph too. It needs either a list of
  accepted versions in the portable format or a rule for skipping the migration, and neither
  is chosen.
- **A migration-renamed copy keeps its old value** (§5.8). Carrying the rename to the
  comparison would mean passing the migration's map to the kind.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/17-documentation-front-door.md" -->
---
sidebar_label: Documentation Front Door
---

# Documentation Front Door — Map, Journey, and Bounded Topics

**Document status:** Revision 1 — designed 2026-12-01 as D10 of the 2026-11-09 engine audit, and
built by S161–S168. The two package exports it needs are contracted in
[`04-core.md`](04-core.md) §19.

**Reading order:** after [`01-vision.md`](01-vision.md) and
[`02-architecture.md`](02-architecture.md). It changes how every other page is reached, not what
any of them says.

> **Scope of this document**
> The six items of the register entry *The documentation front door is too expensive*
> (`design/90-decisions.md`, §2): a capability map, a first author journey, entry points per
> audience, contracts partitioned into bounded topics through the generator, short active
> instructions, and generated volatile facts. It changes the documentation generator, the
> documentation gate, the sidebar, the working-instruction files, and two `/authoring` exports.
> It changes no runtime behaviour, no kind, no persisted format, and no existing export.

---

## 1. The Gap This Closes

The canonical design is about 2.9 MB. Four generated contract pages are over 170 KB, and
`04-core` alone is 209 KB. A reader who wants one answer — *is session capture built?*, *what
does `toPortable` refuse?* — has to find the right page and then read most of it, and the
1,327 `§N.M` citations across the corpus all point into those pages.

Three things are missing outright:

- **What exists, and on what evidence.** The guide's *What exists today* section is prose, and
  it has already rotted: it lists session capture as unimplemented, while the decision log
  records it as built. "Specified", "tested", "used by a real consumer" and "played by someone
  outside the project" are four different claims, and no page separates them.
- **A route for an outside author.** The Tier-3 reachability checker is
  `src/engine/scripts/validate-campaign.ts`: a repository script that knows two committed
  campaigns and is not in the published package. The demo CLI plays only committed campaigns. An
  author holding only `@the-running-dev/game-engine` cannot check or play their own campaign
  without reading the session API and the replay runner end to end.
- **A way in per reader.** The sidebar is ordered for an implementer. A player, an author and
  someone researching a past decision all land on the same list.

The volatile facts that do exist — package version, slice counts, which consumers passed — are
hand-copied into prose and drift whenever a release lands.

## 2. Premises

Settled with the owner before design, 2026-12-01:

| | Premise |
|---|---|
| P1 | D10 covers all six register items, not only the map and the journey. |
| P2 | *Exercised by a consumer* means a named repository builds against a **released** version and a recorded run passed. Today that is Adventures, on `story-graph` only. *Externally playtested* needs a recorded outside source. Nothing qualifies yet, so that column ships empty. |
| P3 | The map is data. It is generated from a checked file, every row cites evidence a gate can check, and the documentation gate fails when cited evidence is missing. |
| P4 | The journey's reader is an outside author using only the published package. Closing the gap that stops that author checking and playing their own campaign file is in scope. |

## 3. Data Model

### 3.1 The capability file

`.config/Capabilities.psd1` sits beside `.config/DocumentationRules.psd1`. It is a PowerShell
data file, so the gate reads it natively and it carries comments. It holds two tables.

**`Audiences`** — one entry per entry page: `player`, `author`, `implementer`, `history`. Each has
a `Title`, a one-paragraph `Summary`, and an ordered `Start` list of links: the pages that reader
should open first.

**`Capabilities`** — one row per capability:

```powershell
@{
    Id         = 'session-capture'
    Title      = 'Capture a played session as a replay fixture'
    Audience   = @('author', 'implementer')
    Area       = 'core'
    Contract   = 'design/20-contract.md#74-session-lifecycle--listing-branching-deleting'
    Implemented = @(
        @{ Path = 'src/engine/src/campaigns/capture-session.test.ts'
           Name = 'a captured session replays to the committed Outcome' }
    )
    Consumer   = @(
        @{ Results = 'release/results/consumer-matrix-0.15.0.json'; Entry = 'service-contract' }
    )
    Playtested = @()
    Planned    = $null
}
```

| Field | Rule the gate enforces |
|---|---|
| `Id` | Unique, kebab-case. It is the row's anchor on the map. |
| `Audience` | One or more of `player`, `author`, `implementer`. History has no capabilities. |
| `Area` | One of `core`, `story-graph`, `simulation`, `world-graph`, `authoring`, `hosting`, `tooling`. |
| `Contract` | A canonical `design/` path with an anchor. The anchor must resolve in that file. |
| `Implemented` | Each `Path` must exist. A `Name`, when given, must occur literally in that file, so a deleted test fails the row rather than leaving it claiming coverage. |
| `Consumer` | Each `Results` file must parse as a consumer-matrix record, contain an entry with that `Entry` id, and that entry's `status` must be `passed`. The map prints the record's `version` and the entry's `repository` and `commit`. |
| `Playtested` | Each `Record` must exist and carry a `Source:` line naming the outside source. The record format beyond that line is an open question (§10). |
| `Planned` | A `design/30-slices.md` or `design/90-decisions.md` anchor that must resolve. |

**Status is derived, never written.** The evidence ladder is *planned* → *implemented* →
*exercised by a consumer* → *externally playtested*. A row's status is the highest rung with at
least one citation. A row with no citation in any column fails the gate, because a capability
nobody planned, built or used is not one.

The consumer citation names a specific results file rather than "the latest" on purpose. A
release that does not rerun a consumer leaves that row citing the older version, and the map
shows the version. That makes staleness visible instead of letting a row claim the current
release.

### 3.2 Partitioned blocks

A human-doc block opts in with an attribute:

```html
<!-- human-doc:start path="engine/04-core.md" partition="h2" -->
```

The generator then writes, instead of one page:

- **Topic pages**, one per `##` section, at `docs/docs/engine/<name>/<NN>-<slug>.md`. `<name>`
  is the page's id without its numeric prefix (`core`), so the folder needs no prefix-stripping.
  `<NN>` is the section's own number where the heading has one, and its ordinal otherwise.
  `<slug>` is the heading slug with the number removed. `## 7. The Session Store and the Platform
  API` becomes `engine/core/07-the-session-store-and-the-platform-api.md`, served at
  `/docs/engine/core/the-session-store-and-the-platform-api`.
- **An index page** at the original path, `engine/04-core.md`, so `/docs/engine/core` keeps
  resolving. It holds the block's preamble (everything before the first `##`), a generated topic
  table, and one line per heading of every level in the block. Each line carries an inline
  `<a id="…">` with the heading's original anchor and a link to that heading on its topic page.
  The precedent is the `<a id="w<n>">` rows that kept every retired W anchor alive in `TODO`.

**Recursive split.** A topic page over the page budget (§3.5) is split again at its next
heading level, and so on. A topic that is still over budget with no deeper heading fails the
gate. Measured on 2026-12-01, `04-core` §7 is 75 KB and splits once, at `###`; its largest
subsection, §7.4, is 25 KB. Every `##` section of `10-simulation-kind` and `12-world-graph-kind`
is under budget (largest: 58.6 KB and 37.2 KB).

**Section numbers survive.** Topic headings keep their `§N.M` numbering, so every prose citation
still names a real heading. The canonical text is not changed by partitioning. A topic page's own
heading is its title, so the page sets `hide_title`. A heading in a partitioned block that carries
any of `_ ~ [ ] < > { }`, which the generator's slugger does not model, fails the generator,
naming the page and the heading (`90-decisions.md`, S161).

**Links are rewritten in generated output only.** When a link in any generated engine page
targets an anchor that now lives on a topic page — intra-page `#x`, a relative `04-core.md#x`, or
a site-absolute `/docs/engine/core#x` — the generator rewrites it to the topic page. Without
this, Docusaurus's anchor check would throw on every such link. Links in authored pages (the
guide, `README.md`) are not rewritten: they still resolve, to the index page's `<a id>`, and the
gate reports each as a **Warning** so it can be updated without blocking a merge.

v1 partitions `04-core`, `10-simulation-kind` and `12-world-graph-kind`. `03-story-graph-kind`
(51 KB) is under budget and stays whole. `TODO` and `OPEN-QUESTIONS` are registers whose natural
unit is the entry, not the heading. They are budget exemptions with that reason, and
partitioning them by entry is deferred (§10).

### 3.3 Generated outputs

| Output | Path | Content |
|---|---|---|
| Capability map | `docs/docs/capabilities.md` → `/docs/capabilities` | One `##` section per `Area`, one `###` heading per capability with an explicit `{#id}`: the derived status, then lines for the contract link and the four evidence rungs with their citations. A target the site does not build is a GitHub link (`90-decisions.md`, S164). |
| Audience pages | `docs/docs/start/<audience>.md` → `/docs/start/<audience>` | The audience's `Summary` and `Start` links, then that audience's capability rows. `history` instead lists the decision log, the landed ledger, the changelog and `plans/`. |
| Topic index | `docs/docs/engine/topics.md` → `/docs/engine/topics` | Every topic page: section number, title, size in KB, and its canonical source file **with the line range** the topic came from. That range is the agent-facing half: an agent reads one slice of `20-contract.md` by range instead of the whole file. |
| Sidebar topics | `docs/sidebar.topics.json` | Topic ids per partitioned page, imported by `docs/sidebar.ts`. Each partitioned page becomes a category whose link is its index page and whose items are its topics. |

All four are generated and drift-checked like the engine pages. The topic index's line ranges
move with every canonical edit. That diff churn is the cost of a range an agent can trust in a
committed tree.

### 3.4 Spans: facts and examples

Two kinds of marked span may appear in any authored Markdown file the gate scans, including the
canonical `design/` files, `README.md`, `CLAUDE.md`, `agent.md` and the guide. The generated engine
pages and the registered generated files are not scanned, and a marker inside a fenced block or
inline code is not a span (`90-decisions.md`, S163):

```markdown
The current package is <!-- fact:package-version -->0.15.0<!-- /fact -->.

<!-- example:first-campaign/campaign.ts#define -->
…code inlined from the region `#region define` of the example file…
<!-- /example -->
```

A **fact** names an entry in the generator's fact table. v1 holds only facts computable from the
tree by PowerShell alone:

| Fact | Computed from |
|---|---|
| `package-version` | `src/engine/package.json` `version` |
| `kinds` | the directories under `src/engine/src/kinds/` |
| `landed-count` | the rows under `## Landed` in `design/30-slices.md` |
| `live-slices` | the `## S<n>` headings above `## Landed` |
| `consumers` | the passed entries of the newest consumer-matrix record |

A fact span opens and closes on one line; a marker with no partner there fails.

An **example** inlines a named region of a file under `src/engine/examples/`, fenced with that
file's language. Each of its two markers is a whole line at column 0, and one anywhere else outside
code fails. Only `.ts`, `.js` and `.mjs` files are inlined, and region markers nested inside the
named region are dropped (`90-decisions.md`, S167).

The generator's default run rewrites every span's content in place. `-Check` fails on any span
whose content differs from what it would write, or whose name the table does not hold. Facts
that need the network or a test run, such as required checks or test counts, are excluded:
`-Check` must stay offline and fast.

### 3.5 Budgets

`.config/DocumentationRules.psd1` gains `SizeBudgets`, at severity Error:

| Path | Budget | Why |
|---|---|---|
| `CLAUDE.md` | 16 KB | Loaded into every session; it is a cost on every task. |
| `agent.md` | 8 KB | Read before every change. |
| `docs/docs/engine/**/*.md` | 64 KB | About 16K tokens — one read for a reviewer or an agent. |

The engine-page budget lists `TODO.md`, `CHANGELOG.md` and `OPEN-QUESTIONS.md` as exemptions, each
with its reason in the rules file. A new exemption needs a reason there, which a reviewer sees; one
without a reason is itself an Error and exempts nothing (`90-decisions.md`, S162).

### 3.6 The `/authoring` exports

`checkCampaignReachability` and `createPlaytest`, contracted in [`04-core.md`](04-core.md) §19.
The checker's report types move unchanged from the script into the package. The playtest wraps
the existing session layer, capture and replay runner; it adds no state of its own.

## 4. Module Boundaries

| Module | Owns | Does not |
|---|---|---|
| `.config/Capabilities.psd1` | Capability rows, audiences | Compute status; that is derived |
| `build/ConvertTo-HumanDocumentation.ps1` | Spans, block extraction, partitioning, link rewriting, the four generated outputs of §3.3, `-Check` | Judge evidence; it renders what the file cites |
| `build/Test-Documentation.ps1` | The Docs-Template gate, kept byte-identical to the template: links, anchors, terminology and size budgets from `.config/DocumentationRules.psd1`, then its `Extensions` | Hold repository-specific checks; Write files |
| `build/Test-GameEngineDocumentation.ps1` | The repository-specific checks the gate runs as an extension: capability evidence, moved-anchor warnings, then `-Check` | Replace the gate; Write files |
| `docs/sidebar.ts` | Section order and categories | List topics by hand; it imports `sidebar.topics.json` |
| `src/engine/src/authoring/reachability.ts` | The Tier-3 search, moved from the script | Registry load; Tier 3 stays author-time |
| `src/engine/src/authoring/playtest.ts` | Composing engine, session layer, capture and replay for one author | Persist anything; it is in-memory |
| `src/engine/scripts/validate-campaign.ts` | A thin CLI over `checkCampaignReachability` for this repository's committed campaigns | Hold the search |
| `src/engine/examples/first-campaign/` | The journey's code: a small campaign, the check, a play, a record and a replay | Use anything outside the two public entry points |
| `docs/docs/guide/first-campaign.md` | The journey page: authored prose around example spans | Hold code that is not generated from the example |

**The reachability code moves into `src/`, under the determinism guard.** It is pure, so the guard
costs nothing and now protects it. It keeps importing the story-graph kind's internals
(`variables`, `state`, `nodes`, `conditions`, `achievements`, `SETTLE_STEPS`); that is an
engine-internal import, the same as any kind module's.

**The example imports by package name.** `first-campaign` imports from
`@the-running-dev/game-engine` and `@the-running-dev/game-engine/authoring`, never from a
relative `src/` path, so it proves the published surface. It runs in two places: in the engine
CI job after the build, through the package's self-reference, and against the packed archive in
the consumer smoke that `build/Test-EnginePackage.ps1` already runs.

## 5. Control Flow

**Documentation, on every canonical or capability edit:**

1. The generator rewrites fact and example spans in every registered file. This runs first,
   because canonical blocks may contain spans.
2. It extracts each human-doc block. A partitioned block is split into topics, split again where
   over budget, and given its index page.
3. It rewrites links in generated output whose anchors moved.
4. It renders the capability map, audience pages, topic index and `sidebar.topics.json`.
5. `Test-Documentation.ps1` checks links, anchors, terminology and every budget, then runs
   `Test-GameEngineDocumentation.ps1` as an extension: every capability citation, moved-anchor links
   from authored pages as warnings, then `-Check`.
6. The production Docusaurus build resolves every route and anchor, including the index pages'
   inline anchors.

**The author journey, in the order the page teaches it:**

```ts
import { buildCampaign, buildStoryGraphCampaign, checkCampaignReachability, createPlaytest,
  reportHasFailures } from "@the-running-dev/game-engine/authoring";

const { content, authoredText } = buildStoryGraphCampaign(source);       // 1. author
const built = buildCampaign({ id, kindId: "story-graph", version, titleKey, content },
  authoredText);                                                            // 2. build
if (!built.ok || !built.value) throw new Error(built.errors[0]?.message);

const report = checkCampaignReachability(built.value);                      // 3. check
if (reportHasFailures(report)) throw new Error("unreachable ending");

const playtest = createPlaytest([built.value]);                             // 4. play
if (!playtest.ok || !playtest.value) throw new Error(playtest.errors[0]?.message);
const { client } = playtest.value;
const session = await client.createSession({ campaignId: id, seed: "1" });
// …submitAction until an ending…

const record = await playtest.value.record(sessionId, "first-run");         // 5. record
const verdict = await playtest.value.replay(record);                        // 6. replay
```

The page's code blocks are example spans, so this sketch is illustrative and the page shows the
example's exact code. Step 6 is the one an author keeps: a replay that passes today and fails
after a content edit is their own regression test, with no engine checkout.

## 6. Distribution

The site is static on GitHub Pages, so there are no server redirects. Old URLs survive because
the index pages stay at them. The two exports are additive and ship in the next minor version.
Nothing else in the package changes.

## 7. Failure Modes

| Failure | Detected by | Effect |
|---|---|---|
| A cited test file, test name, results entry, record or anchor is missing | Gate, capability rule | Error |
| A cited consumer entry did not pass | Gate, capability rule | Error |
| A row has no evidence at all | Gate, capability rule | Error |
| Two topics in one page slug the same | Generator | Fails; the heading must change |
| A partitioned heading carries a character the slugger does not model (§3.2) | Generator | Fails; the heading must change |
| A page or instruction file exceeds its budget and is not exempt | Gate, budget rule | Error |
| A topic stays over budget with no deeper heading | Generator | Fails |
| An authored page links an anchor that moved to a topic | Gate | Warning; the link still resolves |
| A fact or example span is stale, names nothing, or has a marker out of place | `-Check` | Error |
| A canonical heading is renamed | Production build | Throws on every inbound link, as today |
| The example stops working against the package | Engine CI, consumer smoke | Job fails |
| `checkCampaignReachability` is given a non-story-graph campaign | The function | Throws `Error`, message starts `checkCampaignReachability:` and names the `kindId` |
| The reachability search hits a cap | The report | `bounded: true`; affected verdicts are `unknown`, which `reportHasFailures` does not count |
| `createPlaytest` is given an invalid campaign set | The function | Returns the registry build's errors; nothing is constructed |

## 8. Concurrency and Ordering

The generator is the single writer of generated output. Its order is fixed: spans, then
extraction and partition, then link rewriting, then the derived outputs. Running it twice writes
the same bytes.

A `Playtest` is one in-process session layer. `record` awaits `captureSession`, so it records
the session as of its last settled action; `replay` builds a fresh replay context for each call
and shares no state with the playtest's own sessions.

## 9. Alternatives Considered

- **A Docusaurus redirects plugin for moved anchors.** It is a new dependency. It also cannot do
  the job: a fragment never reaches a redirect, so `/docs/engine/core#71-…` would land on the
  index either way. Rejected.
- **Splitting the canonical files into per-topic files.** It would break the kit's five-file
  `design/` layout, which every `/agentkit:*` command reads, and need a manifest to reassemble
  them. The topic index's line ranges give agents the same bounded read without moving the
  source. Rejected.
- **Hand-written topic or landing pages.** A second copy of the contract, and item 4 asks for
  partitioning *through the generator*. Rejected.
- **A prose capability list in the guide.** It exists, and it has rotted. Rejected; P3.
- **The capability data in `design/` or in JSON.** `design/` is the kit's layout, not a data
  directory. JSON carries no comments, and the gate's other rules are already a PowerShell data
  file. Rejected for a `.psd1` beside the rules.
- **A `bin` command — `game-engine check campaign.ts`.** Loading an author's TypeScript needs a
  loader, which is a dependency, and a CLI composes worse with an author's own test runner than
  two functions do. Rejected for v1.
- **The exports at the package root.** §19's rule puts author-time code on `/authoring`.
  Rejected.
- **Partitioning `TODO` and `OPEN-QUESTIONS` now.** Their unit is the entry, which needs a
  different splitter; deferred, with both pages exempt from the budget meanwhile.

## 10. Open Questions

- **Export-list facts.** The root and `/authoring` export lists rot the same way the version
  does, but listing them correctly needs TypeScript-aware extraction that a PowerShell gate
  cannot do offline. Deferred until a slice proposes an extractor.
- **The playtest record.** What a record holds beyond `Source:`, and who counts as an outside
  source, is designed when the first one exists.
- **Register partitioning.** `TODO` and `OPEN-QUESTIONS` by entry.
- **JSON in `sidebar.ts`.** Docusaurus loads `sidebar.ts` through its own module loader; the
  first slice verifies a JSON import there in the production build, with a generated `.ts`
  module as the fallback. **Settled by S161: the JSON import held.** The production build
  loads `docs/sidebar.topics.json` from `docs/sidebar.ts`, so no `.ts` module is generated.
- **Reachability coverage.** The checker judges choice requirements only for choices visible in
  some reached state, and covers only `story-graph`. Neither changes here.
<!-- human-doc:end -->

<!-- human-doc:start path="engine/18-local-mcp-server.md" -->
---
sidebar_label: Local MCP Server
---

# Local MCP Server — Stdio Host and Local Directory

**Document status:** Revision 1 — designed 2026-12-11. S193 built the command, its input checks,
the descriptors export and the wire, with profiles and saves held in memory. S194 built the
directory's identity and lock (§5 steps 4–5, §9), S195 its profiles (§8) and the `tmp/` sweep
(§5 step 8), S196 its saves and epochs (§5 steps 6–8, §8), and S197 the packed distribution
(§10); every section is built. Its premises were red-teamed
first (`design/redteam/2026-12-11-local-mcp-premises.md`, F1–F9, every finding resolved), then amended by the owner's handoff of the same day. The public
surface it adds is contracted in [`04-core.md`](04-core.md) §13; the decisions are in
`design/90-decisions.md` under 2026-12-11.

**Reading order:** after [`09-clients.md`](09-clients.md) and
[`16-content-epochs.md`](16-content-epochs.md). It is a host, so it composes ports those two
pages define; it adds no engine behaviour.

> **Scope of this document**
> One executable, `game-engine mcp`, in the published `@the-running-dev/game-engine` package:
> an MCP server over stdio that an agent's client launches as a child process, playing campaign
> files the user names on the command line, with saves, profiles and content epochs kept in one
> local directory. It changes the package (a `bin`, two runtime dependencies, two shipped data
> files, one JSON export), adds one base reason code, and contracts a directory format. It
> changes no kind, no core rule, no `SessionStore` signature, and nothing a browser consumer
> imports.

---

## 1. The Gap This Closes

`McpTools` (`src/engine/src/mcp/server.ts`) is the thirteen session-store operations as typed
tool functions, with no transport and no runtime dependency (W17). S192 proved an agent can play
every kind to an ending through those thirteen alone — in process, from a test. Nothing lets an
agent do that from outside: an MCP client such as a desktop assistant launches a *process* and
talks JSON-RPC to it over stdio, and the package ships no process.

The brief's thesis is MCP first (`00-brief.md`, *Positioning*). Today that thesis is provable
only by someone who writes their own host. This page is the host the package itself should
ship, so the first thing a new author does with a campaign file is let an agent play it.

What it is **not**: a hosted service. It serves one local user, over one pipe, from one
directory, with no network listener, no accounts and no multi-tenancy — so the brief's non-goal
(*the hosted service … is deferred*) is untouched. The hosted MCP surface remains Platform's
`game-service` and the hosting contract remains `SubZeroDev.ServiceContract`'s.

## 2. Premises

Settled with the owner on 2026-12-11, after the red-team review and the handoff:

| | Premise |
|---|---|
| M1 | **In the engine package.** `game-engine mcp` is a `bin` of `@the-running-dev/game-engine`, released with it on GitHub Packages. No new repository, publishing step or Platform runtime. |
| M2 | **Profiles are caller-selected, in one local namespace.** `start_game` and `list_campaigns` take an optional `profileId`; omitted, the stdio adapter supplies the default from `--profile`, else the built-in `local`. An explicit string is used as given, `""` included. `list_saves` and `delete_save` keep `profileId` required. `delete_session` takes it optionally and is defaulted the same way, since every session `start_game` makes here is profiled (04 §13.3). The default lives in the adapter only — the engine's and every hosted default are unchanged. |
| M3 | **Profiles, saves and epochs persist in the directory; sessions do not.** Sessions are a fresh in-memory `SessionRecordStore` per process, so an unsaved session dies on exit while its explicit save survives. |
| M4 | **Campaign files are validated against a pinned copy of ServiceContract's schema.** The exact bytes of SC `schemas/content-contract/v2/campaign.json` at the commit §7 names, validated fully with Ajv before `fromPortable`, then the combined registry build. No dependency on SC. |
| M5 | **Two runtime dependencies, both CLI-only:** `@modelcontextprotocol/server` 2.5.0 (the v2 SDK line) and `ajv` 8 (`Ajv2020`). Neither is reachable from the root, `/authoring` or `/conformance` entry. |
| M6 | **The engine owns its tool descriptors.** Thirteen inline, object-rooted input schemas, `start_game` closed to exactly `{campaignId, seed?, profileId?}`, shipped as a supported JSON export. SC keeps its root-`$ref` request schemas, which Platform's `createSession` binding depends on; parity is a test in SC, not a shared file. |
| M7 | **Errors keep three channels apart.** Protocol faults are JSON-RPC errors; a schema-invalid call and a `SessionStoreError` are tool execution errors (`isError: true`) with a structured code; a gameplay refusal is a normal result carrying the full `SessionActionResult`. |
| M8 | **Two protocol revisions,** `2025-11-25` (preferred) and `2025-06-18`, and no others. |
| M9 | **An archived campaign stays loadable.** A campaign played before but not named at this start is not listed and cannot be started, but its saves load and branch. Its identity is `epochDigest` (04 C28). |
| M10 | **One live process per directory, enforced by the kernel.** A live owner blocks every other start, with no override. Recovery from anything uncertain is offline and by hand. |

## 3. Shape

```text
game-engine mcp --data <dir> --campaign <file> [--campaign <file> ...] [--profile <id>]
```

An MCP client configures it as a stdio server. The process reads JSON-RPC frames on stdin,
writes them on stdout, and writes every human-readable diagnostic to stderr. It serves until
stdin closes or it is signalled, then releases the directory and exits.

- `--data` names the data directory. It is required, never defaulted to the working directory:
  a client launches servers from wherever it likes, and saves landing in a different folder
  depending on that would look exactly like lost saves.
- `--campaign` names a portable campaign file (`04-core.md` §19). Repeatable; at least one.
  These are the **named inputs**: the only campaigns `list_campaigns` shows and `start_game`
  accepts in this run.
- `--profile` sets the default profile id (M2). Absent, the default is `local`.

There is no `--break-lock`, no network option and no flag that weakens validation. The exact
flag grammar and exit codes are contracted (04 §13.1).

## 4. Module Boundaries

```text
src/engine/
  mcp/tools.json                    the 13 descriptors — data only, exported (04 §13.2)
  schemas/content-contract/v2/
    campaign.json                   pinned SC bytes, LF, `$comment` included
    campaign.pin.json               commit, path, $id, versions, sha256 (§7)
  src/mcp/server.ts                 McpTools — unchanged, still no runtime dependency
  src/cli/                          Node-only; reached from the `bin` and nothing else
    main.ts                         argv → command; `#!/usr/bin/env node`
    mcp/startup.ts                  §5's sequence
    mcp/wire.ts                     the SDK `Server`, tools/list, tools/call (§6)
    mcp/arguments.ts                Ajv validators compiled from tools.json
    mcp/campaign-schema.ts          Ajv validator for the pinned schema
    local/directory.ts              layout, ids → filenames, link checks, atomic writes (§8)
    local/lock.ts                   the kernel-held endpoint (§9)
    local/saves.ts                  a file `SaveRecordStore` with epoch references
    local/profiles.ts               a file `ProfileStore`
    local/epochs.ts                 `StoredEpoch` files, restore and verification
```

Three boundaries, each a test rather than a convention:

- **The root, `/authoring` and `/conformance` graphs reach none of it.** A test walks the import
  graph of `dist/index.js`, `dist/authoring.js` and `dist/conformance.js` and fails if it reaches `dist/cli/`, the SDK, Ajv, or
  any `node:` module the root does not already import. The playable web demo and every browser
  consumer bundle from the root, so this is what keeps them unchanged.
- **The host is internal.** No `./server` or `./cli` subpath is exported. Constructing the
  stdio host is not a public API; the only new public surface is the command, the descriptors
  file and the directory format (04 §13). If a subpath is ever added, importing it must not
  start stdio or touch the file system.
- **`McpTools` stays transport-free.** The wire layer validates, dispatches to `McpTools`, and
  maps results; it holds no game logic, exactly as architecture §10 requires. The descriptor
  names are tested equal to `McpTools`' keys, so the façade and the wire cannot drift apart.

**The profile decoder is extracted, not rewritten.** `profile-store.ts` already holds the
format-3 shape check and the total v1 → 3 and v2 → 3 migrations (04 §7.1). The file adapter
needs exactly those, so they move into one pure function, `decodePlayerProfile(value,
profileId)`, used by both the in-memory store and the file store. It is internal; 04 §7.1's
rule that *the adapter owns the `formatVersion` migration* is met by reusing it.

## 5. Control Flow — Startup

Nothing is served until every check that can refuse has run, and a refused start changes
nothing that was already in the directory. Each step's failure exits nonzero with a stderr
diagnostic (04 §13.1's exit codes).

**What a refused start may write is a closed list.** Until step 7, the last check that can
refuse, has passed, the directory sees exactly three writes: creating it when absent (step 3), `layout.json`
in an empty directory (step 4), and `holder.json` (step 5), which a refusing process removes if
its `ownerToken` is still its own. `layout.json` is published through `tmp/` (§8), so a refused
first start may leave that directory behind, empty; it is the means of the step-4 write, not a
fourth one, and it is not a data entry. Every file that existed before a refused start — other than a
stale `holder.json` that step 5 replaced — is byte-identical after it. The `tmp/` sweep waits for
step 8 so that this holds.

1. **Parse the command line.** An unknown flag, a missing `--data`, or no `--campaign` is a usage
   error.
2. **Validate the named inputs** — touching no directory. Read each `--campaign` file and parse
   it; validate the *original parsed document* against the pinned schema (§7); convert each valid
   one with `fromPortable`; then build the combined registry over every converted campaign with
   `buildValidatedContentRegistry`. A duplicate campaign id is reported against every file that
   contributed it. Every error is reported per file; one error of any kind, or zero inputs,
   refuses.
3. **Canonicalize the directory.** Resolve `--data` against the working directory, create it if
   absent, and take its real path. Everything below addresses files relative to that root.
4. **Establish the directory's identity.** Read `layout.json`. An unknown `layoutVersion`, or an
   unreadable file, refuses. If it is absent:
   - and the directory holds none of `holder.json`, `epochs/`, `saves/` or `profiles/`, create it
     write-once (§8) with `layoutVersion: 1` and a random `directoryId`. Creation needs no lock:
     two first starts race on a no-clobber link, and the loser reads the winner's file.
   - otherwise **refuse** (exit 3): the directory has data but has lost its identity. Minting a
     new one would key a different lock endpoint, so a live owner under the old identity could
     not block this process (§9). Recovery is offline: with every process stopped, restore
     `layout.json`, or move the data out.
5. **Acquire the lock** (§9). A live owner refuses, and so does a `holder.json` this process
   cannot prove stale. From here on this process is the directory's only writer.
6. **Restore every persisted epoch** — no writes. Build the archive in memory,
   `createContentArchive({ kinds, initial: active })`, where `active` is step 2's registry and
   holds the named inputs only. Then, for each file under `epochs/`, check its outer shape and
   call `archive.restore(stored, { migrateState })`, where `migrateState` is the same-id named
   input's migrator if there is one (§5.1). Every outcome is collected before acting on any:
   - `integrity_failure` because the file's digest does not match its form → refuse: the
     evidence is corrupt.
   - `integrity_failure` because the form reserves a key its own strings author
     (`protected_string_key`, 04 §4) → refuse: the evidence is corrupt, though its digest
     matches.
   - `integrity_failure` because the key is already held with a different digest → refuse: a
     named input reuses a published `(campaignId, campaignVersion)` for different content, which
     04 C23 forbids. The diagnostic names the input file, the key and both digests. The epoch file
     is left untouched.
   - `integrity_failure` for any reason not listed here → refuse as corrupt evidence, naming the
     reason. The table is closed: no restore outcome falls through.
   - `unsupported` → continue. The epoch is not entered; its saves will refuse to load, and the
     diagnostic says *unsupported by this build*, which is distinct from corrupt.
   - `restored` → continue.
7. **Verify every save's epoch references** — no writes. Each save file is read as §8's read
   check says: its `epochs` must equal the set derived from its own log, and its outer
   `campaignId` the one its envelope embeds; a save failing either is corrupt — marked
   unloadable for this run, left out of `list_saves`, with a diagnostic. For each reference of
   a save that passes:
   - the archive holds the key with the same digest → verified;
   - the archive holds the key with a **different** digest → refuse startup, for the same reason
     as step 6's conflict. This is the case where an epoch file was removed and a named input
     was edited under the same version; without the reference it would be silently substituted.
   - the archive does not hold the key → that save is marked unloadable for this run, with a
     diagnostic. Startup continues; loading it refuses with `storage_failure` (04 §13.4).
8. **Sweep and publish.** Remove the leftover `tmp/` of an interrupted predecessor, then write a
   `StoredEpoch` file (write-once) for every epoch of the active registry that has none. These
   are the first writes after the lock. A sweep that fails is a stderr diagnostic, not a
   refusal: nothing reads `tmp/`, and every write makes a fresh name there.
9. **Compose and serve.** `createEngine({ kinds, registry: active, archive })`, then
    `createSessionLayer` with `registry: active`, `persistence: { sessions: <in-memory>, saves:
    <file> }`, `profiles: <file>`, and **no `content` channel** — setting one would enable
    automatic adoption, and this host never offers a session new content. Connect the stdio
    transport.

**A missing epoch file whose key and digest an input still matches is re-published, not
refused.** If step 7 finds a reference the archive holds only because a named input supplied it,
with an equal digest, the content is byte-for-byte the content the save was made under — that is
what C28 makes a digest mean — so step 8 writes the file back, and stderr says it did. Nothing is
reconstructed from a *different* form under a reused version; that is step 7's refusal.

### 5.1 Migration and archived campaigns

A `StoredEpoch` holds no migrator (04 §4): a function is never part of a form. `restore`
reattaches `migrateState` from the same campaign id's named input when there is one.

The engine's load path decides what an archived campaign can do, and this host adds nothing to
it. A save whose kind version equals the running kind's resolves its own held epoch and loads
there, unmigrated. A save whose kind version differs is resolved against the *active* registry
instead, so a campaign held only in the archive refuses with **`unknown_campaign`** — the same
code as an absent one; a save- or serialization-format mismatch refuses with
`save_requires_migration` before either. This host promises that an archived campaign's saves
**load and branch at their own version**; it does not promise that one can be migrated, or
branched across a migration, and the contract says so (04 §13.4). A distinct code for *held but
not loadable* is an open question (§12), because it changes the load path for every host.

### 5.2 A call, end to end

`tools/call` → look up the tool (unknown → protocol error) → treat omitted `arguments` as `{}` →
validate against the tool's own input schema (failure → `invalid_arguments`, with zero store
calls) → apply the adapter's profile default where M2 allows → dispatch to `McpTools` → map the
result or the thrown `SessionStoreError` (§6). Saving writes the save file through §8's atomic
publish after every epoch it references is on disk, and only then answers.

## 6. The Wire

The server is the SDK's low-level `Server` with `StdioServerTransport`, registering
`tools/list` and `tools/call`, constructed with
`supportedProtocolVersions: ["2025-11-25", "2025-06-18"]`. A client that offers another version
is answered with the preferred one, `2025-11-25`, and may disconnect. The requests it answers
are exactly `initialize`, `ping` (an empty result, as the protocol requires of every peer),
`tools/list` and `tools/call`; it accepts the `notifications/initialized` and
`notifications/cancelled` notifications; any other method is method-not-found. The SDK answers
`ping` itself, and a wire test pins the whole set so a later SDK cannot widen it unseen.

> **Decision: not the high-level `McpServer`.** Its tool registration validates input itself and
> routes a failure through its own error handler, which can turn it into a text-only result with
> no structured code. M7 needs `invalid_arguments` as data an agent can branch on, so this host
> validates explicitly with the same validators it publishes as descriptors and owns the mapping.
> The in-process factory has the mirror problem — it drops unknown properties silently — which is
> why validation is explicit there too.

**Stdout carries protocol frames and nothing else.** The engine writes nothing to the console,
and every diagnostic of this host goes to stderr. A test runs a full session and parses every
stdout line as a JSON-RPC message.

| Case | Answer |
|---|---|
| Malformed envelope, unknown tool, unexpected internal fault | JSON-RPC error, sanitized: no argument values and no exception text. The detail goes to stderr. |
| Arguments that fail the tool's input schema | `isError: true`, `{ code: "invalid_arguments", paths }`. No store call is made. |
| A thrown `SessionStoreError` | `isError: true`, `{ code, operation }` — the error's own code and operation (04 §7). |
| A gameplay refusal (`ok: false`) | A normal result carrying the full `SessionActionResult`. A refusal is a game outcome, not a tool failure. |
| `list_saves` | `{ saves: [...] }` |
| `delete_save` | `{}` |
| Any other success | The `McpTools` return value as is. |

Every result's `structuredContent` is a JSON object — which is why `list_saves` is wrapped and
`delete_save` answers `{}` — and is mirrored by one text content block holding the same JSON, for
clients that read only text. `paths` are RFC 6901 JSON Pointers into the arguments, escaped,
sorted and de-duplicated; a missing required property and an unexpected one are both reported at
the property's own pointer. Codes render through the string table like every other reason code
(`core.reason.invalid_arguments`, 04 §12).

## 7. Campaign Validation and the Pinned Schema

The schema is SC's, pinned:

| | |
|---|---|
| Source | `The-Running-Dev/SubZeroDev.ServiceContract`, `schemas/content-contract/v2/campaign.json`, commit `bde6304e00d383a285f09cb2146de53303284528` |
| `$id` | `https://contracts.subzerodev.dev/content-contract/v2/campaign.json` |
| Versions | portable format 2 · content contract 0.5.0 · engine 0.22.0-dev.a4a503b |
| SHA-256 | `291971c6e56790bd3301fe861c839fadcff72b1382697598508f7ef44fb8e8bc` |

The engine vendors those exact LF bytes, `$comment` included, and records the same five facts in
`campaign.pin.json`. Engine CI recomputes the hash of the vendored file and of the copy inside
the packed tarball, and fails on any difference. SC has no tags and its own standalone-schema
test cannot see this copy, so the hash in the pin record is the only thing that detects drift;
updating it is a deliberate procedure — obtain the file at a named SC commit, compare it to the
hash that commit's file has, replace the bytes and the record together — and nothing at build,
test or run time touches the network.

SC generates the schema from an engine archive, so a new campaign field takes two commits here: one
that adds the field, whose archive SC generates from, and one that pins the result. SC reads the
archive's type declarations and never this copy, so the two do not depend on each other. The engine
version in the record is therefore always an earlier build than the one that carries it.

The validator is `Ajv2020` from `ajv/dist/2020.js`, compiled once at startup with
`allErrors: true`, no type coercion, no inserted defaults, no property removal, no remote schema
loading. It validates the document exactly as parsed. Only documents that pass are converted;
the combined registry build then catches what one file's schema cannot see, such as a duplicate
id across files. The existing validation tiers (04 §11) run unchanged after that.

## 8. The Data Directory

```text
<data>/
  layout.json                          { layoutVersion: 1, directoryId } — write-once
  holder.json                          the lock's diagnostic record (§9)
  epochs/<h(campaignId, version)>.json StoredEpoch — write-once
  saves/<h(saveId)>.json               LocalSaveFile: the record and its epoch references
  profiles/<h(profileId)>.json         PlayerProfile, any formatVersion this build decodes
  profiles/<h(profileId)>.corrupt-<n>.json   a corrupt profile, set aside, never deleted
  tmp/                                 same-directory temp files; swept at startup under the lock
```

**Filenames carry no identity; the file does.** Every id-derived filename is the lowercase hex
SHA-256 of the id's UTF-8 bytes (an epoch's is over `campaignId`, a NUL, and `campaignVersion`),
and every file embeds the identity it was written for. A read checks the embedded identity equals
the one asked for, and treats a mismatch as corrupt. That makes every profile id safe however
opaque — `""`, slashes, reserved Windows names — keeps names a fixed length under `MAX_PATH`, and
leaves no case-folding alias on a case-insensitive file system.

**Every hashed id is well-formed UTF-16.** UTF-8 encoding is injective only over well-formed
strings: a lone surrogate (`"\ud800"`, `"\ud801"`) encodes as U+FFFD, the same bytes as
`"�"`, so three distinct ids would share one file. A JSON string can carry one, and a JSON
Schema `type: "string"` cannot exclude it. So the adapter checks every id it would hash — a
`profileId`, `saveId`, `campaignId` or `campaignVersion` — with `String.prototype.isWellFormed`:
in a call's arguments a failure is `invalid_arguments` at that property's pointer, with zero
store calls; in a file's embedded identity it makes the file corrupt.

**Nothing escapes the root.** Before opening any file, every path component below the canonical
root is checked not to be a symbolic link, junction or other reparse point, and the opened file's
real path must lie under the root. A link inside the directory is refused, not followed; one
inside `epochs/` or `saves/` refuses startup as a link below the root (exit 3), not as corrupt
evidence, since the file it points at is never opened. A file there whose name is not 64
lowercase hex digits and `.json` is never read, refused or removed; stderr names it once per
start.

**A write is atomic against process interruption.** Write the whole file under `tmp/`, flush it,
then publish:

- a replaceable file (a save, a profile, `holder.json`) by rename over the target;
- a write-once file (`layout.json`, an epoch) by hard-link no-clobber, so an existing file is
  never replaced; if the target exists with equal bytes the write is a no-op, with different
  bytes it is a conflict.

On failure the existing good file is untouched. Every epoch a save references is published before
the save itself, so an acknowledged save never names an epoch the directory lacks.

> **Process interruption versus power loss.** A kill or crash at any point leaves each file as
> its old complete version or its new complete version, never a mix, and leaves at most stray
> temp files. Power loss is weaker: Linux also flushes the directory after a rename, but Windows
> offers no directory flush, so a save acknowledged just before power was cut can be missing
> afterwards. Nothing here journals. That is the stated guarantee, not an oversight.

**A save file is the store's record plus its evidence** (04 §13.4 has the exact shape): the
`StoredSaveRecord`, and the sorted `(campaignId, campaignVersion, epochDigest)` of every epoch its
log depends on — the starting version, and each content or migration entry's `to`. At the read
boundary a record with no `profileId`, or whose audience is not `player`, is refused rather than
reassigned to the default profile. Changing `--profile` therefore never relabels an old save.

**The references are checked against the log, not just resolved.** Resolving only the entries
present would accept an empty array, or a genuine reference to an unrelated campaign, and let an
input edited under the same version replay a different history. So the read check parses the
record's `SaveEnvelope` and derives the required set itself: the embedded `campaignId`, with the
starting version (the first epoch entry's `from`, else `campaignVersion`) and every
`LoggedContent` or `LoggedMigration` entry's `to`. The file's `epochs` keys must equal that set
exactly — no entry missing, none extra — and only then is each digest resolved. The same parse
binds the record's outer `campaignId`, which the engine treats as routing only, to the envelope's;
a mismatch would let `list_saves` advertise one campaign while `load_game` restores another. A
save failing either check is corrupt: `load_game` refuses it with `storage_failure` and a stderr
diagnostic, and `list_saves` leaves it out with one. The stored array still earns its place —
the log names which keys, and only the file can say which digests.

**`delete_save` is conditional.** `delete(saveId, expectedSavedAt)` deletes only when the file's
`savedAt` equals the expected value, serialized per save inside the process, so of two racing
deletes at most one succeeds. The lock makes the process the only writer, which is what makes
that sufficient.

**Profiles degrade as 04 §7.1 says they must.** A missing profile loads as an empty format-3
profile with `profile_missing`; an unreadable or mismatched one with `profile_corrupt`, a stderr
diagnostic, and the file set aside under `.corrupt-<n>` before anything is written in its place.
A failed write is `profile_write_failed` and does not undo the action. Because one process owns
the directory, one session store writes each profile, so a whole-document `save` is conforming
(04 §7.1, *more than one writer*).

## 9. One Process per Directory

The lock is an endpoint the kernel owns, so it cannot outlive its holder:

- **Windows:** a named pipe, `\\.\pipe\subzerodev-game-engine-<k>`.
- **Linux:** an abstract-namespace Unix socket, `\0subzerodev-game-engine-<k>`.

`<k>` is the first 32 hex digits of SHA-256 over `directoryId`, not over the path. Every alias of
one directory — another drive letter, a short 8.3 name, a different case, a junction, a
`\\?\` prefix — reads the same `layout.json` and so contends for the same endpoint. That makes the
lock exactly as strong as the identity, which is why §5 step 4 refuses rather than mints a new
`directoryId` for a directory that already holds data: a second identity would key a second
endpoint, and a live owner on the first could not block it.

Acquiring is listening. If the name is taken, a live process holds it: the starter connects,
reads the holder's one-line `{ pid, host, startedAt, engineVersion }` for the diagnostic, and
exits nonzero. There is no override, because the only owner that can block a start is a live
one, and a live owner must not be displaced.

`holder.json` covers what the endpoint cannot: a directory shared between machines or network
namespaces, where each kernel, or each namespace of one kernel, grants its own endpoint. The
record's `host` is therefore the scope one endpoint name covers, not just a machine: the OS host
name, and on Linux also the network namespace (the inode of `/proc/self/ns/net`), since abstract
socket names are per namespace. The record also carries the `directoryId` it was written for.
After acquiring, the process reads `holder.json`:

- absent → publish its own record, with a random `ownerToken`, **no-clobber** (§8's hard link).
  If the link finds a file already there, another owner published between the read and the
  write: **refuse**. Of two processes that both read *absent* from different scopes, exactly one
  publishes.
- present with this scope's identity and this `directoryId` → its writer is dead (the kernel just
  granted the endpoint in this scope), so replace it;
- present with another scope's identity, another `directoryId`, or unreadable → **refuse**. The
  process cannot know whether that owner is alive. Recovery is offline: with every process
  stopped, delete `holder.json` by hand.

A namespace identity does not survive a reboot, so a container whose owner died with the machine
finds a foreign record and refuses until it is deleted by hand. That is the fail-closed direction,
and the rare one. **The support boundary for sharing:** a directory shared between scopes is
protected only on a file system that honours a no-clobber hard link; on one that does not, sharing
across machines or namespaces is unsupported (04 C31).

A PID is never evidence of anything; it is in the record only to make the refusal message
useful. On a clean exit the process removes `holder.json` only if its `ownerToken` is still its
own, so a late release can never remove a successor's record.

macOS has no abstract namespace, and a socket file there has the stale-file problem this design
exists to avoid. The command serves on Windows and Linux only and refuses to start on every other
platform, macOS included, in this revision — it fails closed, before `--data` is touched — and
the macOS alternative is an open question (§12).

## 10. Distribution

- `package.json` gains `"bin": { "game-engine": "./dist/cli/main.js" }`, the descriptors export
  `"./mcp/tools.json"`, and `files` entries for `mcp/` and `schemas/`. The entry keeps its
  `#!/usr/bin/env node` line through the build.
- `@modelcontextprotocol/server` and `ajv` are pinned to exact versions and locked. The documents
  that count the engine's runtime dependencies, and `consumer-smoke/install-engine.mjs`, are
  updated with them.
- The packed tarball is checked by `verify-release.mjs surface` for the executable, its shebang,
  the schema bytes against the pin, and the descriptors export, and for root and `/authoring`
  import graphs that reach no CLI module, SDK or Ajv.
- A clean consumer on Node 24 installs the tarball and runs the command from an unrelated working
  directory on Windows and on Linux, through initialize → list 13 tools → play → save → exit →
  restart → load → branch → delete: `consumer-smoke`'s `npm run mcp`, through the SDK's own
  client. `build/Test-EnginePackage.ps1` runs both checks in CI on both systems; release
  validation runs them on Linux.
- Release validation runs without publishing. Publishing remains the existing release workflow.

A client configures it like any stdio server — the command, then `mcp`, `--data` and one or more
`--campaign`. GitHub Packages needs the user's own registry authentication to install the
package; the command needs none at run time.

## 11. Alternatives Considered

| Alternative | Why not |
|---|---|
| A separate `game-engine-mcp` package or repository | A second release train for an adapter whose whole value is being exactly this engine's version. The owner chose the engine package (M1). |
| Run Platform's `game-service` locally | Platform's runtime is the hosted service the brief defers, and it brings accounts and tenancy a local user does not have. |
| The SDK's high-level `McpServer` | Its error handler can reduce input failures to text, losing `invalid_arguments` (§6). |
| A PID lock file with a `--break-lock` flag | A PID can be reused, and a break flag can displace a live owner. Rejected in the handoff: a live owner must block even an override. |
| A heartbeat lease file | Needs a timer, a clock and a takeover rule, and still guesses whether a slow owner is dead. The kernel already knows. |
| Re-publish the named inputs into a fresh in-memory archive each start | The missing-epoch gap: an edited input under an old version would be substituted silently for the content a save was made under (§5, step 7). |
| Depend on SC for the schema | A runtime dependency on a contract repository for one file, and SC has no tags to pin to. A pinned copy and a hash are cheaper and offline (M4). |
| Persist sessions to disk | A session is scratch until saved; on disk it would need revisions, conflict handling and cleanup for nothing a player asked to keep (M3). |

## 12. Open Questions

Each is recorded in `90-decisions.md`'s open register:

- **macOS.** The kernel-held endpoint has no direct equivalent. Candidates are a socket file with
  a serialized takeover, or an OS advisory lock through a native module (a dependency). Until one
  is chosen the command fails closed there.
- **Output schemas.** No descriptor declares an `outputSchema`; agents get structured content
  without a schema for it. Declaring them would freeze every result shape on the wire.
- **The brief's *Portable* evidence line** — resolved by S193. The package has three runtime
  dependencies, two of them Node-only and reachable only from the `bin`; the criterion itself — no
  hidden client or provider dependency in the platform — holds for the root and `/authoring`
  graphs, which §4's import-graph test proves, and the brief's evidence sentence now says so.
- **A code for *held but not loadable*.** A save whose campaign the archive holds, but whose kind
  version differs, refuses with `unknown_campaign`, indistinguishable from an absent campaign
  (§5.1). A distinct code would let a client tell a recoverable upgrade from missing content, but
  it changes the engine's load path for every host, so it is a slice of its own.

## 13. Acceptance

Written as checks for `/agentkit:plan` to slice; none is built.

- **Profiles.** The default and an explicit profile both survive a restart; deleting a save
  through the wrong profile refuses; a missing and a malformed profile each load empty with
  their warning and leave the bad file preserved; a file whose embedded id differs is corrupt;
  a failed write warns and the action stands; changing `--profile` leaves old saves listed under
  their own profile. `profileId` values `"\ud800"`, `"\ud801"` and `"\ufffd"` reach the wire:
  the first two are `invalid_arguments` at `/profileId` with zero store calls, the third
  round-trips its own profile, and a profile file whose embedded id is ill-formed is corrupt.
- **Schema.** In one run: Hollow Moon passes; a document with format 999, one with a missing start
  node, two files sharing an id, and a malformed file each fail with per-file stderr diagnostics
  and a nonzero exit, and no tool is ever served. The vendored hash and the packed hash both
  match the pin.
- **Descriptors.** Thirteen tools, object-rooted, names equal to `McpTools`' keys, `start_game`
  accepting exactly its three keys; the descriptors file in the package equals the one in the
  repository.
- **Wire.** A real handshake on each supported version; offers of `2025-03-26` and `2024-11-05`
  are each answered with `2025-11-25`, and the server's supported set is asserted equal to
  exactly the two specified revisions, so a third cannot pass unseen; `ping` gets an empty
  result, and a request for any method outside §6's four is method-not-found; the §6 matrix holds
  on both versions; invalid input makes zero store calls; `branch_session` with `atActionCount`
  `-1` and `0.5` reaches the store and refuses with `invalid_fork_point`, as on Platform; stdout
  carries frames only.
- **Epochs.** Hollow Moon 1.3.0, choose `travel-road`, save; then change
  `campaign.content.nodes.start.choices[0].effects[2].by` from 1 to 7 and restart.
  With the epoch file present, startup refuses with a conflict. With it removed, startup refuses
  before any substitution. As a positive control, restart naming only another campaign: the old
  id is absent from the catalog and refuses `start_game`, but loads by save id and branches at
  action count 1 byte-identically. With the epoch file removed and the edited input named, replace
  the save's `epochs` with an empty array, then with a genuine reference to another campaign's
  epoch: each is corrupt, absent from `list_saves`, and refused by `load_game` with
  `storage_failure`, and no branch reaches journey_turn 7. Edit only the save's outer
  `campaignId`: the same. As the archived control for §5.1, a save of an archived campaign whose
  kind version differs refuses with `unknown_campaign`.
- **Storage.** Two processes racing for a dead owner's directory, and a live owner against a
  second start, each leave exactly one writer; with a live owner, moving `layout.json` aside makes
  a second start refuse with exit 3 instead of minting an identity, and a directory with data but
  no `layout.json` refuses the same way; two contenders that both read `holder.json` as absent
  publish it no-clobber and exactly one proceeds; a record naming another network namespace, or
  another `directoryId`, refuses; a start refused at each of steps 2, 4, 5, 6 and 7, over a
  directory with a stale holder and leftover `tmp/` files, leaves every pre-existing file but that
  holder byte-identical, `tmp/` included; a stale release after reacquisition removes
  nothing; Windows path aliases of one directory contend for one lock; an interrupted write
  leaves the old file; an unknown layout version refuses; at most one of two conditional deletes
  succeeds; an unsaved session id is gone after a restart while its explicit save loads.
- **Distribution.** §10's tarball and clean-consumer checks pass on Windows and Linux, and the
  root and `/authoring` import graphs reach no CLI module, SDK or Ajv.

## 14. Follow-Ups in Other Repositories

Dependencies of parity, not deliverables of this design. Opened on 2026-12-12, after `0.19.0` shipped
the descriptors export, as [SubZeroDev.ServiceContract#27](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/issues/27) and [SubZeroDev.Platform#480](https://github.com/The-Running-Dev/SubZeroDev.Platform/issues/480):

- **ServiceContract.** Narrow `kindProfileData` alongside `audience` in `src/rows.ts`, keeping
  the `createSession` root `$ref`. Add a semantic parity corpus over all thirteen tools —
  missing and extra fields, wrong types, optional fields, nested action parameters, explicit
  profile ids, and `start_game`'s exact allowed keys — run against both SC's schemas and this
  package's descriptors export.
- **Platform.** Update the vendored contract and lock pins, then test MCP and HTTP through the
  real dispatcher with and without the start gate: `audience`, `kindProfileData` and unknown
  fields are rejected, positional binding holds, and the hosted error envelope is unchanged.

<!-- human-doc:end -->

<!-- human-doc:start path="engine/19-campaign-checks.md" -->
---
sidebar_label: Campaign Checks
---

# Campaign Checks — A Command and an Authoring Server

**Document status:** Revision 1 — designed and built 2026-12-26, not yet in a published release.
The public surface it adds is contracted in [`04-core.md`](04-core.md) §13.5–§13.7; the decisions are in
`design/90-decisions.md` under 2026-12-26.

## 1. The Gap This Closes

An author holding a portable campaign file can already have an agent play it, through
`game-engine mcp` ([`18-local-mcp-server.md`](18-local-mcp-server.md)). Finding out what is wrong
with it takes more. That server refuses a bad file at startup and says why on stderr, which an
agent cannot call as a tool or read as data. The unreachable-ending search
(`checkCampaignReachability`, 04 §19) is a library function on `/authoring`, so using it means
writing TypeScript.

This adds two ways to ask the same question of a file: **`game-engine check`**, for an agent or
pipeline with a shell, and **`game-engine check-mcp`**, a stdio MCP server for an agent without
one.

## 2. Premises

| | Premise |
|---|---|
| K1 | The input is a portable campaign document (04 §19), not authored TypeScript source. |
| K2 | It checks only. Playing stays `game-engine mcp`'s. Recording and replaying a regression test stays on `/authoring` (`createPlaytest`). |
| K3 | Reachability runs for `story-graph` only, the one kind with a Tier 3 search. `simulation` and `world-graph` campaigns get every load-time check and no search, and the report says so. |

## 3. Module Boundaries

```text
src/engine/src/cli/
  check/checker      documents in, one report out; no I/O, no transport
  check/command      reads the named files, prints the report, sets the exit code
  check/server       the authoring MCP server over the same checker
  mcp/startup        `mcp`'s named-input check, now the checker's error half
```

The checker is the one implementation. It takes parsed documents, each with a label, and runs
what `game-engine mcp` runs at startup: the pinned schema, `fromPortable`, the duplicate-id
rule and one combined registry build. Then it runs the reachability search on each
story-graph campaign **as the built registry holds it**, so composed `includes` are searched
composed. `mcp`'s startup check moves onto it, so both apply one set of file checks.

**Registry errors are the combined build's, and each carries its origin from where it was
raised.** No file is built alone to attribute anything. The registry build records internally,
beside every error and warning, which campaigns it was working on; the public
`buildValidatedContentRegistry` returns what it returns today.

| Raised by | `inputs` | `campaignId` |
|---|---|---|
| A campaign's own checks, errors and warnings, over its composed content | The campaign's file and every module composed into it, transitively | The campaign |
| A `composeContent` rejection | The host's file and the modules being composed | The host |
| An include or compose-support check | The host's file, and the target's when it is present | The host |
| An include cycle | Every file on the cycle | Absent |
| A string conflict | Every file whose own strings hold the key | Absent |
| Anything the build cannot tie to particular campaigns | Every file | Absent |

`inputs` is the set the finding arose from. It does not say which file in it holds the mistake:
composed content is validated as one, so a finding on a host may come from a module.

`mcp`'s startup check today builds each file alone and prints those errors whenever there are
any, which drops an include cycle and can blame only one of two files sharing a fault. Moving
onto the checker changes what `mcp` prints, not what it accepts or refuses.

**The data folder checks are `mcp`'s, run read-only.** `check --data <dir>` runs the platform,
layout, link, epoch and save checks of 18 §5 against an existing directory. It does not create
the directory, mint its identity, take its lock, sweep `tmp/` or write an epoch, so it needs a
read-only form of the identity step.

**One work budget bounds a request's search.** All the campaigns of one run or call draw on one
fixed budget of work units (04 §13.5), in campaign id order. Units are charged for what the
search attempts, so a choice that is hidden or unsatisfiable, or an assignment that leads to a
state already seen, costs as much to evaluate as one that leads somewhere new. Counting is
deterministic, so the same input gives the same report. The library's
`checkCampaignReachability` (04 §19) is unchanged.

The budget bounds search work only. It does not bound reading, the schema check, conversion,
composition or validation, and it is no guarantee of time or memory. The figure is chosen when
this is built, from measurement, and set so that it never stops a search that the library's own
caps would let finish for a campaign in this repository. Some searches those caps already stop:
`hollow-moon` is `bounded` today, so it reports `complete: false`.

Everything here sits under `src/cli/`, so C30 holds as written: nothing on the root,
`/authoring` or `/conformance` entry reaches the SDK or Ajv. No new dependency.

## 4. Control Flow

**`check`.** Parse the command line, read each file, run the checker, run the data folder checks
when `--data` is given, write the report as one JSON document to stdout, exit. A file that cannot
be read or parsed is a finding in the report, not an early stop, so one run names every bad file.

**`check-mcp`.** Speaks the protocol `mcp` speaks (04 §13.3) with two tools. `check_campaign`
takes campaign documents inline, any JSON value each, and returns the report. It reads no data
folder. `get_campaign_schema` returns the pinned
schema, so an agent with no file access can learn the format it is writing.

Neither writes a file, holds a data directory or takes a lock, so both run on every platform,
macOS included.

## 5. Distribution

Both are commands of the existing `game-engine` `bin`, released with the package. Nothing new to
publish. An MCP client configures `game-engine check-mcp` as a second stdio server.

## 6. Failure Modes

| Failure | Result |
|---|---|
| Unreadable or unparseable file | A finding naming that file; exit 5 |
| Schema, conversion, duplicate-id or registry error | A finding per error; exit 5; reachability is not run for any file |
| Unsupported platform, or refused directory or evidence, under `--data` | A finding; exit 7, 3 or 6, as `mcp` |
| Unreachable ending or unsatisfiable requirement | Listed in the campaign's reachability report; exit 8 |
| Search cap or work budget reached | `bounded: true` and `complete: false`, with `unknown` for what is unproven; a failure only under `--require-complete`, exit 9 |
| Unexpected fault | stderr; exit 1, or a JSON-RPC error on the server |

Reachability is skipped for the whole run when any file has a load-time error, because the search
needs a validated registry and a partial one would answer about a set the author did not name.

## 7. Concurrency

None. The command runs once. The server holds no state between calls, so calls do not interact.
A search runs on the event loop, its work bounded by the budget (§3); a `ping` or a
cancellation sent during one waits for it. The schema check, composition and validation run
outside the budget and their cost grows with the size of the request.

`check --data` takes no lock, so a server running on the same directory may write while it
reads. Each file is replaced atomically (04 §13.4), and the answer is for the time of the run.

## 8. Alternatives Considered

| Chosen | Rejected | Why |
|---|---|---|
| A command **and** a separate authoring server | A command only | It leaves out an agent with no shell. The owner chose both. |
| A separate server | A tool on `game-engine mcp` | That server's list is exactly the `McpTools` operations, mirrored by ServiceContract's parity corpus, and it starts only when every named file is valid, which is the opposite of what a check is for. |
| `check_campaign` takes documents inline | It takes file paths | Paths would give the server filesystem reads, with rules about which. Inline costs the agent the document's tokens on every call. |
| `--data` checks the folder's contents read-only | It also checks the lock and `holder.json` | Both describe which process holds the folder now, not whether its contents load, and testing the lock means taking it. |
| Attribution recorded where each error is raised | Matching the combined errors against each file built alone, by code and path | A file that includes another fails differently alone, so a shared fault gets pinned on one file only. |
| One work budget per request | A worker thread with a time limit | A time limit gives different verdicts on different machines. The cost is a server that waits on the search. |
| `complete` and `--require-complete` | `unknown` failing by default | `reportHasFailures` already treats `unknown` as no failure, and a strict pipeline can ask. |
| JSON output only | A human-readable format as well | The audience is agents and pipelines; a second format is a second thing to keep stable. |
| One registry over all named files | Each file checked alone | Includes and duplicate ids are only visible across the set, and it is what `mcp` loads. |

## 9. Acceptance Criteria

What the build of this design has to prove.

**Exit codes.**

- A report with `complete: false` and nothing else wrong exits `0` without `--require-complete`,
  and `9` with it.
- Each refusal and failure row of 04 §13.6 keeps its code and its place above `9` and `0`.

**Completeness.**

- A `bounded` search whose reported endings are all reachable, with no `unknown` verdict, gives
  `complete: false`.
- A spent work budget gives `complete: false`.
- `ok` and `complete` each take both values independently of the other.

**Attribution.**

- A includes a valid module B, and A and an unrelated C use the same missing string key: A's
  finding names A and B with `campaignId` A, and C's names C.
- A missing include target, and an include cycle, are each reported for the set.
- Warnings carry `inputs` and `campaignId` by the same rules as errors.
- `mcp` accepts and refuses the same sets of files as before.

**Work budget.**

- One budget is shared by every campaign of a request, and the same request twice gives the same
  report.
- A campaign of hidden or unsatisfiable choices spends the budget.
- A spent budget gives `bounded: true` and `complete: false`.
- `checkCampaignReachability` returns what it returns today.

## 10. Open Questions

- Whether `get_campaign_schema` should serve one kind at a time. The pinned schema is about
  166 KB, which an agent pays for in full.

<!-- human-doc:end -->

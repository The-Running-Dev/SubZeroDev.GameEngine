---
---

# Vision

<!-- Generated from design/00-brief.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 2 — three kinds delivered; public package release in progress

**Project stage:** Stabilization

> **Scope of this document**
>
> Why this platform exists and what it is. No types, no API shapes — those are in
> [`02-architecture.md`](02-architecture.md).
>
> - The architecture and every settled decision: [`02-architecture.md`](02-architecture.md)
> - The platform core as types (the Kind seam, the API): [`04-core.md`](04-core.md)
> - The games built on it: `games/life-in-the-fast-lane.md` · `games/bulgaria-adventure.md`
> - What to build first, and when it's done: [`MVP.md`](MVP.md) · [`TODO.md`](TODO.md)
> - The flagship kind's content model: [`03-story-graph-kind.md`](03-story-graph-kind.md)
> - Shared Bulgarian source material: `games/bulgaria.md`
> - Deferred hosting/business layer: [`neaas-platform-vision.md`](https://github.com/The-Running-Dev/SubZeroDev.Platform)
> - The engine specification these docs were **derived from**:
>   `games/04-engine-specification.md`. Superseded here for everything the core owns; still
>   the only place the `simulation` kind's own rules are written ([`04-core.md`](04-core.md),
>   *Reused, not re-derived*)
>
> The `games/…` docs above — the two games, the simulation kind, and the shared source —
> live in the **companion game project**,
> [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife). A
> second game, Sun Trap, sits on the `world-graph` kind in
> [SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap); the
> hosting/NEaaS layer is [SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform).
> **This repo is the engine — its source (`src/engine/`) and its specs (these docs).**
> The source is not part of this site; [Engine Package](/docs/guide/engine-package)
> is the route to it.

---

## 1. What This Is

Game engines solved rendering, physics, animation, audio, and networking, once each.
Every new game still rewrites gameplay from scratch. This platform exists to ask
whether gameplay itself can be reusable — and answers it as a **deterministic engine
with interchangeable clients**. One engine powers many games; one API serves every
client — web, mobile, CLI, Discord, chat, and MCP-compatible AI agents. The UI is a
replaceable client that holds no game logic.

**Positioning: agent-playable environments, MCP first.** The engine's lead audience is AI
agents that need a game they can play, measure and replay. A game played through MCP is
deterministic from its seed and inputs, refuses an illegal move with a typed reason, and
replays byte for byte, so an agent's run is evidence rather than an anecdote. Human clients
play the identical game through the same API, and nothing is built for agents that a human
client does not also get. What a new game reuses is that plumbing — determinism, saves,
replay, the projection and the MCP surface — not its mechanics: a kind writes its own rules
once, and never writes saves, replay or an AI interface.

The central principle, unchanged from the source specification:

> The engine owns the truth. The UI is disposable. Campaigns are content. Build once,
> reuse everywhere.

---

## 2. The One Idea That Shapes Everything: Kinds

The source specification treated "the engine" as a single branching-story engine and
"a campaign" as story nodes plus choices. That model cannot host every game it wants
to — a weekly-budget life simulation is not a story graph, and forcing one into the
other explodes combinatorially.

So the platform is built in two layers:

- **The core** — the game-agnostic deterministic core: session state, seeded
  randomness, the visible-state projection, save and migration, the condition
  language, the content registry, and the single client/MCP API.
- **A kind** — a game-logic module, written as reviewed engine code, that sits on the
  core and defines how one *category* of game actually plays.

A **campaign** is a *kind plus its data*. Three kinds ship in v1:

| Kind | What it is | Flagship campaign |
|---|---|---|
| `simulation` | Weekly-tick life simulation: time budget, needs, economy, systems | Life in the Fast Lane |
| `story-graph` | Branching narrative: nodes, choices, typed variables, requirements, consequences | Bulgaria: Make-Your-Own-Adventure |
| `world-graph` | Navigable, tick-driven simulation: space, autonomous inhabitants, and deterministic batches | Sun Trap |

v1 may also have a fourth kind, for a deterministic market simulation (the owner's decision
of 2026-12-30). It is not designed or built. Its design must still pass the kind test in
[`02-architecture.md`](02-architecture.md) §1a.

The Game Engine is the platform; **Life in the Fast Lane is a campaign on it** —
specifically, the flagship campaign of the `simulation` kind, already specified in
full under `games/`.

**Three game directions target this engine.** All three kinds are implemented and
replay-tested here; they differ in how far a real game has exercised them:

1. **Life in the Fast Lane** — the `simulation` kind.
   The Jones clone. Its Bulgarian culture pack is the customization example. The deep
   game; the depth milestone. **Kind implemented; the game is design and specification**
   in its companion repository, with no executable game yet.
2. **Bulgaria: Make-Your-Own-Adventure** — the
   `story-graph` kind. A branching game. The simplest to build, and therefore the MVP.
   **The one direction with a real application on it**:
   [SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures) hosts,
   authors and plays story campaigns against a pinned engine.
3. **Sun Trap** — the `world-graph` kind. A spatial, tick-driven resort simulation.
   **Kind implemented and replay-guarded; the game is design only** in its companion
   repository.

They share only the engine boundary — not a forced common mechanic. Shipping all three
games is the proof that the engine/kind/campaign separation works: distinct games, one
engine. Today the story route carries that proof through Adventures; the other two carry
it as implemented kinds with fixtures, not as games anyone has played.

The full reasoning behind this two-layer split, and every other architectural
decision, is in [`02-architecture.md`](02-architecture.md).

---

## 3. Goals

- Deterministic game logic (each kind declares its own determinism contract).
- Branching narrative as the flagship kind.
- Persistent sessions with save and resume.
- Platform-independent: one API, many clients.
- AI-friendly and human-friendly through the *same* game — no special AI version.
- MCP first: agents are the lead audience, and they play through the API every client uses.
- Extensible through content (new campaigns) without touching the engine.

---

## 4. What a Client Does

The engine owns the game: its state, its rules, and every consequence.

Every client — browser, text, or MCP, human or AI — does exactly three things: request
the current scene and state, present it, and submit the player's choice. A choice may
carry values, but only values the campaign declares for it. A client never computes an
outcome, never holds authoritative state, and never contains game rules. An AI agent
playing through MCP plays the identical game a human plays through a browser, because
both go through the same API to the same engine.

**Host-reported results.** Some gameplay runs outside the engine, inside the application
that hosts it — a live arena fight, for example. A campaign may explicitly declare that
such an encounter ends in a bounded result, such as the health a player has left after a
wave. Only the trusted host integration reports that result; it is a separate category
of input, not a player choice, and no client can submit one.

- The host reports what happened. The engine validates the report and decides what it
  means and what happens next.
- The engine accepts one result for the step currently waiting on it. A report that is
  invalid, a duplicate, for a step that has moved on, or in conflict with one already
  accepted is rejected and changes nothing.
- Humans and AI agents stay on equal terms: the same ordered inputs produce the same
  engine decisions for either. Where a live encounter needs a host result, both depend
  on that same host. An AI has no path of its own to supply a result.
- An accepted result and its values are recorded engine inputs, like choices. Replay
  uses that record to reproduce the engine's state.

---

## 5. Non-Goals for V1

- The hosted service, accounts, billing, cloud sync, analytics, multiplayer, and
  white-labelling. All of that is real long-term intent and is recorded in
  [`neaas-platform-vision.md`](https://github.com/The-Running-Dev/SubZeroDev.Platform) — but it is **deferred**. The
  engine is a pure library first. (This is the source specification's own §33.1
  scope-creep risk, applied to itself.)
- New game *kinds* authored by third parties. A kind is engine code; v1 ships three and may add a fourth (§2).
  Adding a kind is a deliberate engine feature, not a content upload.
- Graphics. Text first, exactly as the source specification insists.

---

## 6. The Bet

Prove the core and all three kinds through automated tests, replay fixtures, and clients
that remain presentation-only. Once that works, every client is presentation and every
new game is content.

The engine is the product, agents playing it through MCP are its lead audience, and campaigns
are the catalogue.

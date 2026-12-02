---
title: 'Repository Notes'
sidebar_label: Repository Notes
---

# Repository Notes

Sections moved out of `CLAUDE.md` and `agent.md`, which are read on every task. Some hold rules
as well as reference: read a section before the work its pointer there names.

## Companions

- **Game** — [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife):
  Life in the Fast Lane, the flagship `simulation`-kind game. Its docs are where much of
  this engine's core was first designed. `CLAUDE.md` states what the `games/…` citations in
  these specs are worth. The ancestor engine spec is no longer authoritative for anything.
  It was, for one thing: the `simulation` **kind's** own content and resolution model (its §5, §7–§10, §12,
  §14), held upstream until a contract existed *here* against the Kind seam. That contract
  exists — `10-simulation-kind.md`, whole as of its Revision 2, expressed against the seam the
  way `03-story-graph-kind` is. What remains upstream is *provisional balance*, not contract:
  drift rates, scenario economics, `demandBand` thresholds, the housing-quality formula. Stated
  in `04-core`, *Reused, not re-derived*.
- **Game** — [SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap):
  Sun Trap, the flagship `world-graph`-kind game — a satirical resort-management sim. Design
  only, no code. Its kind contract is `12-world-graph-kind.md` here; the game's maps,
  scenarios, balance and client live there. Nothing in these specs depends on it.
- **Client** — [SubZeroDev.Adventures](https://github.com/The-Running-Dev/SubZeroDev.Adventures):
  the browser play surface, extracted from this repository's `/play/` route and **the one going
  forward** — the in-repository `site/src/play/` route has been retired (`10-design.md`,
  *Succeeded by SubZeroDev.Adventures*). It is a **client repository**: no `design/`, no
  pipeline, no contract of its own. It consumes this engine as a pinned git submodule and adds
  a hosted Fastify API, Postgres persistence and accounts — all without a reciprocal engine
  change, which is the dependency direction working.
  **It is the first host to implement the ports outside a browser tab**, and that turned up
  eight contract findings, indexed together in `90-decisions.md` §2, *Found by the first
  downstream host*. Two things to know before touching it: it depends on `fromPortable` and
  the `Portable*` types, which graduated from the spike and are contracted package-root exports
  (`20-contract.md` §19; `90-decisions.md`, 2026-08-11), so a submodule bump that breaks them is
  a contract break rather than a legitimate one; and its visual identity diverged from
  `14-game-interface.md` deliberately — do not port it back.
- **Hosting / NEaaS** — [SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform):
  the deferred hosting / SaaS layer.

## Generated pages

Read in order. These files are scoped deliberately and cross-reference by section number, but
they are outputs, not editing surfaces.

| File | Holds |
|---|---|
| `01-vision.md` | Why the platform exists; the core/kind/campaign model |
| `02-architecture.md` | Every settled architecture decision with rationale. **The contract (decisions)** |
| `04-core.md` | The core as **types**: the Kind interface (the seam), `GameState` envelope, engine API, session store, projection, validation, reason codes, MCP schemas, determinism harness. **The contract (types)** |
| `03-story-graph-kind.md` | The flagship kind's content types: nodes, choices, typed variables, consequences, endings, achievements, turn/settle semantics + worked Bureaucracy-arc example. `kindState` plugs into 04's envelope |
| `11-content-packs.md` | Post-MVP: resolving an ordered pack set into the frozen registry. Campaigns replace wholesale, strings replace per key. The load-bearing part is **identity** — `campaignVersion` becomes a digest of the resolution, because two players on the same campaign version with different packs are playing different games and the envelope had no way to say so |
| `16-content-epochs.md` | Post-MVP: new content reaching a running session without a reload. An adoption is a **logged entry** (`LoggedContent`), so replay stays exact; content resolves by the state's own version through a content-addressed archive; a session adopts at four points or stays **pinned**; the kind judges through `Kind.adoptContent?`. Subsumes the story-extension contract: delivery is an epoch, authoring is an attachment |
| `10-simulation-kind.md` | The second kind against the Kind seam — **the seam only**, not a port. Reconciles the upstream model with the envelope (seven fields it must not duplicate, and no persisted `RngState`), maps its richer verbs onto the one-action model (`plan.add`/`remove`/`clear`, `end_week`), and fixes projection, reason codes, events and terminal identity. §14 states what is still upstream and why |
| `12-world-graph-kind.md` | The third kind: a navigable world with autonomous inhabitants. A tick batch is the turn, and **batch invariance** — `advance_ticks n` reaches the same `kindState` as any split of it — is the load-bearing property, the one that forced `KindContext.derive` and the `tick` stream into 04. Win/loss is `Kind.outcome`, not a `GameStatus`. Not related to `story-graph` despite the suffix: a story graph is *authored*, a world graph is *navigated* |
| `09-clients.md` | The **client contract**, MVP scope: a client is a projection of the session store, never a participant — made testable as *two clients, same inputs, byte-identical `serialize()`*. Defines the **API coverage checklist** that `MVP.md` §5 and W16 both required and neither specified: ten store operations, ten MCP tools, one-to-one |
| `13-playable-web-demo.md` | The first public browser client: a static `/play/` route over the Bureaucracy MVP, the browser-portability boundary, same-page checkpoint lifetime, client-parity proof, responsive/accessibility rules, and the explicit line between an engine demo and a finished game |
| `14-game-interface.md` | The presentation redesign for `/play/`: an original absurd adventure cabinet with a scene stage, tactile action deck, projected status console, controlled joke density, original-asset rules, and responsive/accessibility proof |
| `15-platform-static-host.md` | The first Platform consumer: a product-owned ASP.NET static host and immutable container image for the existing combined artifact, with the package-release gate, CI smoke contract, GHCR publication boundary, and the explicit line before a hosted engine |
| `08-session-capture.md` | Turning a played session into a `ReplayFixture` — post-MVP, gated on hosting. Mostly a **privacy contract**: no identity, only kind-declared params (`ActionParams` is arbitrary caller input), no timing; the seed is the sharp edge; promotion to the committed corpus is a reviewed one-way door |
| `07-replay.md` | The **regression oracle**, post-MVP: replaying `{config, actionLog}` fixtures across *engine versions* and comparing an `Outcome` built only from cross-version-stable vocabulary (`GameStatus`, `ReasonCode`, achievement ids). Distinct from 04 §14, which compares a build against itself. Fixtures are inputs, not state, so this sidesteps save migration |
| `06-extensibility.md` | Where the engine can be extended: the **ports** a host supplies (`IdSource`, stores, `Emitter`, `Clock`, `ExperimentSource`), the two composition roots, and the rule that decides — *a host may supply anything that cannot change `serialize()` output*, which makes the determinism boundary the trust boundary. Kinds stay engine-owned per architecture N2 |
| `05-observability.md` | Logging and tracing as a **separate channel** from `StateChange`: the clock-free `EngineEvent`, the per-resolution emitter handle, sinks, and the boundary that stamps time and trace ids. The invariant is that dropping every event changes nothing |
| `MVP.md` | The smallest slice that proves the platform, + Definition of Done (finalized) |
| `TODO.md` | The delivery ledger: open items carried forward, and one Landed row per retired W unit with its pull requests and criteria range |
| `OPEN-QUESTIONS.md` | Living register of unknowns, gaps, deferred decisions. §1 is now a **decision log** — the eight MVP-blocking gaps are all resolved; start here for the reasoning behind a contract |

## The engine package

The engine npm package (`package.json`, `tsconfig.json` strict, `eslint.config.js` with
the determinism guard, `README.md`). Phase 1 core under `src/engine/src/core/`:
`determinism/pcg32.ts` (seeded PCG32, verified bit-identical to reference vectors),
`persistence/canonical.ts` (canonical serialization), each with a `.test.ts` alongside. The
contracts it builds against are the canonical core and kind documents; current work is
stabilization and release hardening, not Phase 1 bootstrap.

## Graphify

Personal skill at `~/.claude/skills/graphify/`. Turns the folder into a knowledge graph
with community detection. There is **no current graph** in this repo — run `/graphify` to
build one.

- **On the code (`src/engine/`)** it is nearly **free** — TypeScript is extracted
  structurally via AST, no LLM. Worth it as the code grows.
- **On the prose specs** it is **expensive** (~200K tokens for a full rebuild) and its
  value is marginal on this small a corpus — reading the docs directly finds more. Don't
  full-rebuild the specs casually; use `--cluster-only` (free) or `query`.
- **TRAP — `--update` destroys cross-file edges.** `build_merge` drops every edge a
  re-extracted file owns, and chunked LLM extraction only recreates an edge when both
  endpoints are in the same chunk. When running `--update`, extract the changed files
  **together with everything they cross-reference**; verify cross-file edge counts against
  the backup afterward.

## Claude-Mem

Plugin at `~/.claude/plugins/cache/thedotmack/claude-mem/`. **`/claude-mem:learn-codebase`**
reads every file in full — run it after a long session of many small edits; editing from
diffs accumulates drift only a full read catches. **`/claude-mem:cloud-sync`** uploads to
cmem.ai Pro and needs a token the **user** places themselves (Claude never handles
credentials). Troubleshoot with `npx claude-mem doctor`.

## Two memory systems

Do not confuse them.

- **claude-mem** — background worker on `localhost:37777`, captures observations passively.
- **Claude's file memory** — plain markdown under
  `~/.claude/projects/D--Dropbox-Projects-SubZeroDev-GameEngine/memory/`, written
  deliberately, loaded each session via `MEMORY.md`.

Independent. Neither affects the other.

## Effort and model selection

Match capability and reasoning effort to the **task**, not to the tool that reached it. Use
the smallest model and lowest effort that still produces production-quality output; reserve
the strongest model and highest effort for genuinely ambiguous or architectural work. Budget
scales with **complexity, not size** — a one-line change to the determinism guard is
architectural; a 500-line spec transcription against a settled seam is not.

| Tier | Work | Model here |
|---|---|---|
| **Deep reasoning** | Architecture, specs, API/seam design, root-cause analysis, multi-step planning, comparing implementation approaches, security and performance strategy | **Opus**, high effort |
| **Implementation** | Code against settled contracts, tests, refactors, bug fixes, CI/infra, docs tightly coupled to implementation | **Sonnet** — or Opus at standard effort for significant features, large PRs, or hard bugs |
| **High volume** | Summaries, changelogs, commit messages, PR descriptions, formatting, triage, log and tool-output summarization | **Haiku**, default effort |

Worked examples from this repository: the W20–W26 programme split and the
`10-simulation-kind` `outcome()` reconciliation were deep-reasoning; W24's execution — eight
enumerated edits against an approved plan — was implementation tier and did not need Opus.

**Command routing here.** The kit's *Models* table is canonical. This repository adds:

| Command | Here |
|---|---|
| `/agentkit:next` | `high` for a large work unit as well as a difficult one |
| `/agentkit:fix` | Escalate to deep reasoning only to diagnose |
| `/agentkit:align` | Opus, high, to decide which side of a drift is correct; Sonnet, medium, to apply the edits |
| `/agentkit:install`, `/agentkit:install-all`, `/agentkit:install-review`, `/agentkit:sync` | Escalate only to judge whether a hard stop is safe to resolve |

**Division of control.** The *user* sets the session model with `/model`; *Claude* sets
subagent models via the Agent tool's `model` parameter and scales its own reasoning depth.
Claude cannot switch its own session model — if a task warrants a different tier, say so
rather than silently over- or under-spending.

**Never use `max` effort unless the user asks for it by name.** **`xhigh` is for one
question, not one phase** — running a whole design pass at `xhigh` is not rigour, it is a
substitute for asking a precise question. If the session is *stronger* than the task needs,
just proceed; do not interrupt to say so.

**Budget discipline.**

- Do not spend reasoning to manufacture findings, alternatives, or open questions. "None at
  this level" is a valid result; a padded answer is worse than a short one.
- Once a decision is signed off and recorded, do not relitigate it without new evidence.
  Name the evidence if you think there is some.
- Spend frontier-model reasoning on decisions that are expensive to reverse, not on
  producing more prose.
- Never recommend re-running a phase gate. The user decides when a phase repeats;
  `/agentkit:redteam` carries its own stopping rule.

**What should stop being model work.** The tiers above decide *which* model does a job. This
decides whether a model should be doing it at all.

| | Work | Where it belongs |
|---|---|---|
| 🟢 **Necessary** | Architecture, contracts, root-cause analysis, design tradeoffs, adjudicating findings | A model, at the tier above |
| 🟡 **Maybe avoidable** | Regenerating context already established, duplicate repository scans, rewriting boilerplate | A model, but the repetition is a signal — say so |
| 🔴 **Definitely avoidable** | Formatting, mechanical text transformation, arithmetic over files, counting, collecting metrics | Code. It should leave the model entirely |

A red item is a defect in the tooling, not in the run. Noticing one is worth a line; performing it
repeatedly and never saying so is the failure. When a red item recurs, add it to the open register
in `design/90-decisions.md` so it is picked up as an issue — that is the existing path, and
there is no separate mechanism for this. This repository has already taken that route once:
`build/ConvertTo-HumanDocumentation.ps1` exists because regenerating human pages by hand was red.

Two distinctions that are easy to get wrong:

- **The mechanical half of a task is red; the judgement half is not.** Opening an issue is an API
  call, but deciding what warrants one is not. Writing a PR description is a template, but which
  merge convention governs is not. Do not classify a whole command by its cheapest step.
- **Do not report a cost you did not measure.** A model is not given its own token counts or
  elapsed time, so any figure it states about its own run is an estimate presented as a
  measurement. the kit's `measure-session.ts` reads the real per-call usage from the session
  transcript, and runs as a `SessionEnd` hook. It measures **Claude Code sessions only** —
  Codex writes a different schema this has no reader for, and Copilot records no token usage
  at all. Use it, or say nothing — under either of those, *say nothing* is the whole
  instruction.

## The design freeze

The kit no longer ships `/agentkit:hold`, `/agentkit:resume`, `/agentkit:track` or the gated
authoring commands, so a freeze is now a **manual convention** with no command enforcing it.
The reasoning is unchanged: keeping `design/` live while implementation is the bottleneck has
no fixed point, because each reconciliation pass rewrites the next unit's specification.

The marker's format:

```markdown
# design/ is frozen

Frozen at: <sha>, <YYYY-MM-DD>
Frozen because: <what the freeze is escaping>
Lifts when: <the checkable condition — "tier one is code-complete", not "when we are ready">

To lift: delete this file and run `/agentkit:align`.
```

## The agent kit

The [agent kit](https://github.com/The-Running-Dev/SubZeroDev.AgentKit)'s commands load
machine-wide as the `agentkit` plugin — `/agentkit:<name>`, each read live from the kit
checkout — so this repository holds no copies of them and no per-repository companions. Bare
`/plan` and `/design` are Claude Code's own; the namespace is not optional. `/agentkit:sync`
advances the kit; `/agentkit:install` reconciles this repository's own files.

The kit's pipeline is `interview` → `design` → `plan` → `next`, with `fix`, `align` and
`redteam` alongside, and `install`, `install-all`, `install-review` and `sync` for setup.
`/agentkit:next` builds the plan slice by slice through merge, in one session. There is no
separate `slice`, `check`, `pr`, `resolve`, `track`, `docs`, `hold` or `resume`.

## Staging by named path

**Stage explicitly, by named path.** Never `git add -A`, `git add .`, or a bare directory —
a broad add silently sweeps up unrelated working-tree state. Not a borrowed rule:
`.gitignore`'s own comment records a near-miss where a `build/` pattern would have made
installer-added scripts invisible to `git add -A` — present locally, green locally, missing
in CI, with nothing saying why.

## Session boundaries

A boundary exists wherever carrying context would corrupt the next
step's judgement. The artifact is the handoff, not the conversation.

| Boundary | Rule | Why |
|---|---|---|
| `/agentkit:design` → `/agentkit:redteam` | **Fresh session, and a different vendor.** | A model recognises its own output distribution and defends it. |
| Any stage that writes a canonical `design/` file → the next | Fresh. | The next stage's input is the committed file, not the arguments behind it. |
| `/agentkit:plan` → `/agentkit:next` | Fresh. | `/agentkit:next` reads the plan from `origin/<default branch>`, not from memory. |
| `/agentkit:next` (within one run) | **Same session.** | It carries a slice from code to merged PR, and the PR's *Verified* section must state what did not run. |
| implementation → `/agentkit:align` | Fresh. | It compares the tree against the canonical documents; the session that wrote the code carries what it *intended*. |

## The engine suite and its CI

The engine suite runs under vitest — `npm test` from `src/engine/` is the count; a number
written here goes stale, as "15 tests" did for a suite that long outgrew it. CI runs it:
`.github/workflows/ci.yml` (`engine`, a caller of the shared `node-ci.yml`; the package
and consumer-smoke half is `build/Test-EnginePackage.ps1`), plus `docs.yml`, the caller of
the shared reusable docs workflow. The pull-request checks (`engine / Result` and
`docs / Build`) are required on `main`;
`docs / Deploy` is not, since it runs only on push to `main` (`TODO.md` W0, closed).

## Roadmap page maintenance

`/roadmap/` is the standalone Vite page under `site/`, not a Docusaurus document. Its public
status is intentionally curated in `site/src/roadmap/roadmapData.ts`; do not infer it from the
README, whose status is deliberately coarse.

- **After a work-unit PR merges or the changelog gains an entry:** update the delivered count,
  completed chapter grouping, current checkpoint, and evidence URL in `roadmapData.ts`. Count
  Landed rows in `design/30-slices.md` that are not cancelled, plus `Status: done` S slices, then explicitly account for any merged
  units that the ledger has not yet recorded in the `completedBeyondTodo` exception list. Update
  the page before describing the new unit as delivered anywhere public. Reconcile `README.md`'s
  coarse status at the same time if it has become misleading, then regenerate
  `docs/src/pages/index.md` with `build/ConvertTo-DocumentationHomepage.ps1`; never edit that
  generated file by hand.
- **For every roadmap change:** check `git log --first-parent` for the representative immutable
  commit URLs, `TODO.md` for the actual unit state, and the relevant programme plan for the next
  checkpoint. Do not mark a proposed or branch-only unit as done.
- **Run locally:** `npm --prefix site run dev -- --host 127.0.0.1 --port 5173`, then visit
  `http://127.0.0.1:5173/roadmap/`. It is a real multi-page route, emitted as
  `site/dist/roadmap/index.html`, because GitHub Pages has no SPA fallback.
- **Verify:** `npm --prefix site run check` and `git diff --check`. The site build test verifies
  both static HTML entries and the route metadata; `site/scripts/verify-merge.mjs` additionally
  asserts that the merged documentation artifact contains `/roadmap/` without changing
  `docs/`.

## Pull the real image

- **Pull the real image before reasoning about it.** Merging the landing page (`site/`, a Vite
  build) onto the docs build (`docs/`, Docusaurus) meant one real question: do their `assets/`
  folders collide? Guessing wrong would have silently overwritten one build's JS with the
  other's. `docker pull ghcr.io/the-running-dev/docs-template` and running the actual build
  answered it in two commands: Docusaurus nests under `assets/css/` and `assets/js/`; Vite
  writes flat hashed files straight into `assets/`. Never touch. `build/Merge-LandingPage.ps1`
  ships on that verified fact, not an assumption about how either bundler works.

The merge script named there has since been replaced by the site package's `merge` command.

## Removing a build input

- **Removing a build input can leave its gate passing over nothing.** W69 dropped `/play/`
  from the site build, and `/play/` was the only route importing the engine — so
  `site/scripts/verify-build.mjs`'s scan for `node:` specifiers has been green and
  meaningless ever since, because it reads bundles that can no longer contain engine code.
  A scan finding zero hits looks exactly like a scan with nothing to find, so nothing
  reported it; it took tracing every route's imports by hand to notice. A gate documented as
  coverage it does not provide is worse than no gate.

## A gap list is a ledger

- **A known-and-retained gap list is a ledger, and this one has gone stale twice.**
  `90-decisions.md`'s simulation end-of-week stub list was re-derived from source on
  2026-08-08 after three slices silently invalidated it, and the amendment wrote the
  obligation into the entry: *a slice that turns a stub into real logic edits this entry in
  the same PR.* Two slices later (W56, W57) it was wrong again — four of five named stubs
  had become real. The lesson is not "write a stronger sentence": it is that a rule with no
  gate gets checked only when someone compares the two sets by hand, the same shape as the
  *emitted → registered* reason-code gap `20-contract.md` §10 already records. Treat a
  hand-maintained list against code as a drift surface, and count it from source every time.

## Orientation in one paragraph

This repo = the **Game Engine**: source (`src/engine/`, three shipped kinds) + canonical specs
(`design/`), with generated human docs under `docs/docs/engine/`. A game-agnostic **core** + **kinds** (engine-owned code) +
**campaigns** (data); v1 ships `story-graph`, `simulation`, and `world-graph`. A "campaign" is a kind + its data; a "culture pack" reskins a simulation
campaign. The flagship game (Life in the Fast Lane) is the companion
[SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife); a second,
Sun Trap, sits on the `world-graph` kind in
[SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap); hosting
is [SubZeroDev.Platform](https://github.com/The-Running-Dev/SubZeroDev.Platform). Build
order: core → story-graph kind → minimal Bulgaria adventure → text client + MCP = MVP.
Then depth (the simulation kind / Jones), then breadth (`world-graph` / Sun Trap).
Contracts: `design/20-contract.md` (types), `design/10-design.md` (decisions).

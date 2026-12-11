# Project Instructions

**Read `AGENTS.shared.md` completely before this file.** It holds the rules every repository using the kit shares, resolved from the `AGENTKIT_HOME` environment variable if set, else `.agent-kit` in the home directory.

## What This Project Is

**SubZeroDev.GameEngine — the Game Engine.** A deterministic, game-agnostic
narrative-game platform: its **source** (`src/engine/`) and its **specs**
(`design/`) in one repo. Human-facing documentation under `docs/docs/` is generated from
that canonical design.

The model is **core → kinds → campaigns**: one shared deterministic core, game-*type*
logic (`kinds`, engine-owned code), and content (`campaigns`, data). v1 ships three kinds:
`story-graph`, `simulation`, and `world-graph`.

Companion repositories: [Repository Notes](docs/docs/guide/repository-notes.md#companions). Read
it before changing `fromPortable`, a `Portable*` type or the game interface.

`games/…` references throughout these specs point to [SubZeroDev.GameOfLife](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife).
**`games/04-engine-specification.md` is the ancestor, not a second authority.** It is a
104 KB *engine* spec that `02-architecture` and `04-core` were derived from, and it is
cited ~21 times across these docs — every citation is provenance. For anything the core
owns, the docs here supersede it. **It is no longer authoritative for anything.**

The build strategy is **engine-first**: prove the deterministic engine with automated
tests and a plain text client before any UI.

## The Specs — `design/`

The agent-kit files are canonical. Edit these, never their generated copies under
`docs/docs/engine/`:

| File | Owns |
|---|---|
| `design/00-brief.md` | Product vision, scope, non-goals, MVP, and definition of done |
| `design/10-design.md` | Architecture plus observability, extensibility, replay, capture, client, and content-pack design |
| `design/20-contract.md` | Core and all kind contracts, including exact types and invariants |
| `design/30-slices.md` | The vertical delivery ledger in the kit's format: live `## S<n>` slices above `## Landed`, where all 125 W-numbered units are retired to one row each |
| `design/90-decisions.md` | Decision history, deferred items, and judgement calls to revisit |

Each file contains marked human-document blocks. `build/ConvertTo-HumanDocumentation.ps1`
extracts them deterministically into `docs/docs/engine/`; `build/Test-Documentation.ps1`
fails when a generated page differs or the generated developer guide is stale.

### Generated human documentation — `docs/docs/engine/`

These pages are outputs, not editing surfaces. What each holds, in reading order:
[Repository Notes](docs/docs/guide/repository-notes.md#generated-pages).

## The Code — `src/engine/`

What is in the package: [Repository Notes](docs/docs/guide/repository-notes.md#the-engine-package).

**Numbering is positional.** Inserting a doc between existing ones means renumbering
everything after it and rewriting every cross-link. Prefer appending. *Reordering* is now
free — reorder the list in `docs/sidebar.ts` — but *inserting* still is not.

### Where Drift Happens

**`03-story-graph-kind` ↔ `04-core`** drift: `04` implements `03` as types. An edit to one
not mirrored in the other is this project's most common defect. When a type changes, update
the prose description, any example, the projection, and the validation/test list too.

**Envelope-duplication recurs — five times now.** A kind must not duplicate what the
`GameState` envelope, `Campaign`, or registry already own. The full ledger, in order:

1. `StoryGraphKindState` duplicated envelope fields (03 §8.1)
2. `StoryGraphCampaign` duplicated `id`/`version`/`titleKey`/`strings` belonging to
   `Campaign` / the registry (04-core §10.1)
3. `StoryGraphView` duplicated scene and status fields (03 §9 vs 04-core §6/§9)
4. `SimulationKindState` carried seven envelope fields plus a persisted `RngState` (10 §2)
5. `ResortGameState` carried six plus a persisted `RngState` (12 §3)

**This ledger itself drifted** — four documents carried four different counts, none of them
complete, because each was written from memory rather than from the list. When updating it,
add to the list and re-count; do not increment a number.

**It recurs on the *view* side too**, not just state and content (entry 3). Whenever a kind
mirrors a core concept, check the identity fields live in exactly one place — the envelope,
not the kind.

**Determinism is enforced, not hoped for.** The eslint guard bans `Math.random`, the
non-bit-stable `Math.*` functions, and `Date.now` in `src/`. The core must replay
byte-for-byte from a seed and inputs; the determinism harness (04-core §14) is the
acceptance test with teeth.

---

## Tooling

- **The docs site** (`docs/`, Docusaurus, `docs.ps1`): [The Documentation Site](docs/docs/guide/documentation-site.md).
  Read it before adding a page, which must be listed in `docs/sidebar.ts`, or naming engine
  code from a spec.
- **Graphify, Claude-Mem and the two memory systems**:
  [Repository Notes](docs/docs/guide/repository-notes.md#graphify). Read it before running `/graphify --update`, which
  destroys cross-file edges.

---

## Working Conventions

Findings and review items are presented **one at a time for sign-off**, not applied in
bulk. When a suggestion is declined, record it in the affected document (or
`OPEN-QUESTIONS.md`) as a known-and-retained issue rather than dropping it silently.

**A reconciliation ends in a decision, not a report.** Any time you compare two things and
find they disagree — `/agentkit:align`, `/agentkit:install`, a spec checked against the
code, or any time the user says "reconcile" — the work is not finished at the findings.
Close by asking, one divergence at a time, each with a recommendation and what the
alternatives cost. **A report the user has to turn into questions is half the job.**
Recommend the *resolution*: what changes, in which file, and what reversing it costs. If
nothing diverged, say so plainly rather than manufacturing a fork.

`/agentkit:redteam` is the one exception, and only partly: it must not propose fixes, since naming a
fix frames the problem. It still recommends a **classification** — defect, accepted risk,
brief conflict, or not sustained.

Lessons learned the hard way live in [`agent.md`](agent.md).

### Safe Start

Before editing: `git status --short --branch`, `git remote -v`, and enough of a file listing
to know what is actually here. Read this file and the relevant sources **completely** — this
project's recurring defect is editing from memory rather than from the artifact. Preserve
unrelated work; never commit secrets, caches, or build output (`artifacts/`, `dist/`,
`node_modules/`). Work on a focused branch.

### Effort and Model Selection

Tiers and command routing: the kit's `AGENTS.shared.md`, *Models*. **Read
[this repository's additions](docs/docs/guide/repository-notes.md#effort-and-model-selection)
before choosing a model, effort or subagent, running an `/agentkit:*` command, reporting a run's
cost, or repeating mechanical work by hand.**

**Escalate rather than guess.** A high-volume task that raises an architectural question
becomes implementation tier; an implementation task that raises architectural uncertainty
becomes deep-reasoning tier. **Do not continue implementing while that uncertainty is
unresolved** — this repo's contracts are the thing most expensive to get wrong.

### Hard Rules

- **Non-goals are binding.** Anything listed as a non-goal in `01-vision.md` §5 is out of
  scope even if it looks trivial, even if you are already touching that file.
- **One unit at a time.** Do not start S<n+1> because you noticed something while doing
  S<n>. Write it to `90-decisions.md`'s open register instead.
- **No new dependencies** without a decision-log entry naming the alternatives rejected and
  why.
- **No new public interfaces** that are not in `20-contract.md`. If you need one, stop and
  ask for a contract amendment. **Exception:** host ports and observability types
  (`SessionHost`, `ExperimentSource`, `EmittedRecord`, `RecordIdSource`, and their siblings) are
  contracted in `10-design.md`'s 05/06 blocks, which count as contract for this rule.
- **Ask instead of assuming.** If two readings of a spec are both defensible, stop and
  present both. Do not pick one and proceed.
- **Every unit ends runnable.** No half-wired states committed.

### The Design Freeze

**`design/FROZEN.md` is the freeze marker, and its existence is the whole mechanism.** It is
tracked, not ignored — a freeze is a statement to everyone working in the repository. While it
exists, nobody runs `/agentkit:align`, `/agentkit:design` or `/agentkit:plan`, and units
implement against `20-contract.md` as a fixed artifact at the SHA the marker names. A
contradiction found while implementing is stated in that unit's pull request and left in the
document; the staleness is what makes the eventual reconciliation cheap.

The marker is written and lifted **by hand**. Lifting is deleting the file, then running
`/agentkit:align` in the same session. Why it is manual, and the format of `design/FROZEN.md`:
[Repository Notes](docs/docs/guide/repository-notes.md#the-design-freeze).

Anything that refuses on the marker reports `Frozen because` and `Lifts when` **verbatim**.
Recorded in `design/90-decisions.md`, 2026-10-07.

### The Agent Kit — Canonical Workflow

How its commands load, and the pipeline they form: [Repository Notes](docs/docs/guide/repository-notes.md#the-agent-kit).

`design/00-brief.md`, `10-design.md`, `20-contract.md`, `30-slices.md`, and `90-decisions.md`
are the canonical inputs. This repository extends the generic kit in two deliberate ways:

- W identifiers are history. Every W unit is retired to a row under `## Landed` with an
  `<a id="w<n>">` anchor, so existing links still resolve; plans, tests, issues, changelog
  entries and merged history keep citing them unchanged. New slices are `## S<n>`, numbered from
  S121 so no S id is ever mistaken for a W id.
- The design and contract files contain marked, independently generated human pages. Commands
  must read the complete canonical file, including every marked block relevant to the task.

`plans/` remains implementation history and handoff material. It may explain how one slice was
executed, but it never overrides the five canonical design files.

**Generation workflow.** After a canonical edit:

1. Run `./build/ConvertTo-HumanDocumentation.ps1` to regenerate detailed engine pages.
2. Regenerate `docs/docs/guide.md` by hand when the brief, design, or contract changed
   semantically — `/agentkit:docs` no longer exists.
3. Run `./build/ConvertTo-HumanDocumentation.ps1 -StampGuide` after regenerating the guide.
4. Run `./build/Test-Documentation.ps1`; it checks both exact generated pages and guide digest.

**Tracking work.** The kit does not open issues from `design/30-slices.md`. Opening, labelling,
closing, commenting on and editing an issue — including one opened by someone else — needs no
per-instance approval in a repository the user owns, and neither does creating a milestone or a
project; deleting either does. Writing to a repository the user does not own is never carved out.
Review threads are covered under **Git and Pull Requests** below.

**Read the [session boundaries](docs/docs/guide/repository-notes.md#session-boundaries) before
moving from one kit stage to the next.**

**Compaction is a boundary you did not choose.** If a session compacts mid-slice, report it —
the slice was mis-sized, and the work after it was done against a summary of the contract.

### Single Ownership

- **Reference, never restate.** A rule that lives in another document is linked, not copied.
  Two copies of a rule is a promise they will diverge and a guarantee nobody notices which is
  stale. `AGENTS.md` is a pointer for exactly this reason.
- **Move, never copy.** A rule has exactly one home. When it belongs somewhere else, move it
  and leave a reference behind.
- If a document genuinely must repeat something to stand on its own, name the canonical copy
  in the text and change both in the same commit.

### House Conventions

Units, raster formats and no AI attribution: the kit's `AGENTS.shared.md`, *House
conventions* and *Git and delivery*.

### Git and Pull Requests

**Commit messages follow this repository's existing descriptive style, not Conventional
Commits** — `W20-W23 — Replay Regression Oracle`, `Fix release-tag-replay: checkout never
fetched sibling tags`. Deliberate: 75 merged PRs set that precedent, and a `feat:`/`docs:`
prefix would buy nothing this project reads. Keep them **concise** — state what changed and
why it was not the obvious alternative; the long-form reasoning belongs in `plans/`.

Staging by named path, branch housekeeping (`tools/invoke-done-housekeeping.ts`, which
`tools/invoke-housekeeping.ts` wraps; `/agentkit:next` runs the wrapper, which never stashes) and
non-draft pull requests: the kit's `AGENTS.shared.md`, *Git and delivery*. The near-miss behind the first:
[Repository Notes](docs/docs/guide/repository-notes.md#staging-by-named-path).

**Never force-push or rewrite published history.** `main` blocks it (`non_fast_forward`);
feature branches do not, so it is discipline rather than enforcement. If a pushed commit
needs changing, add a follow-up commit.

**Merging.** Only through the kit's `tools/merge-pull-request.ts`, as part of an assigned plan
(`/agentkit:next`); never auto-merge, which is never enabled here.

> **Push every commit before announcing a PR is ready.** Announcing invites an immediate
> merge, and a commit pushed after that lands on a branch nobody merges — PR #77's second
> commit was squashed out exactly this way and needed recovering as PR #78. The merge
> script checks the head SHA it is given, so push first.

**Two required checks** on `main`, branch protection strict — `engine / Result` (the aggregate job of the shared
`node-ci.yml`, called by `ci.yml`) and `docs / Build`. The deploy job is *not* required (it runs only on `main`, so
requiring it would leave every PR pending).

**`required_review_thread_resolution` is on.** Automated PR review runs via the
`anthropics/claude-code-action` GitHub Action (Qodo is retired and no longer in use).
Automated review comments can leave conversation threads that do **not** appear in
`gh pr view --json reviewRequests,latestReviews`; query threads directly via the GraphQL
`reviewThreads` field. Resolving a thread that a validated fix satisfies is
delegated; ambiguous findings stay open and are reported. Posting a reply still needs authorization.

### Validation

Run what applies, and do not claim a gate passed that did not run:

```powershell
./build/Test-Documentation.ps1                                  # links, terminology, generated-doc drift
cd src/engine; npm run typecheck; npm run lint; npm test        # the `engine` job's own three
git diff --check
git status --short --branch
```

`./docs.ps1 -BuildOnly` is the production Docusaurus build (`onBrokenLinks: 'throw'`, the only
gate that resolves *routes* and heading anchors). It needs Docker **and** an installed
`docs.ps1`. When either is missing, say so plainly and verify the *Verify Documentation Build*
check on the PR instead — never report it as locally passing.

**Never state or imply a published URL until the deploy workflow for that exact merge commit
reports success.** A merged PR is not a deployed site; poll the run rather than estimating.

**A regression test is verified by reverting the fix** and confirming it fails. A test that
passes with and without the fix guards nothing.

**A schema or validator change is not done until it has rejected something.** Positive and
negative cases both, with the counts stated. A validator that has never failed is not known
to constrain anything.

### Imported From the Blog Repository

Two of that repository's rules are inverted here and must not be adopted. They, and the rules
that do not apply, are in [`design/decisions/2026-12-11-2.md`](design/decisions/2026-12-11-2.md#2026-12-02--s168-the-working-instructions-are-cut-to-their-budgets-by-moving-and-the-imported-rules-record-lives-here),
the S168 entry.

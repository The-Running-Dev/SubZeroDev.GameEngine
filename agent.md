# Agent — Lessons Learned

Retrospective notes for whoever (human or agent) works this **engine** repo next. Standing
*instructions* live in [`CLAUDE.md`](CLAUDE.md); durable *facts/preferences* live in the
memory dir. This file is what we learned the hard way.

Keep this file short — it loads into context, so length is a recurring cost. Add a lesson
only when it would have changed a decision.

---

## Token Economy

1. **graphify** — nearly free on the code (AST), expensive on prose (~200K/rebuild) and
   marginal on this small a corpus. Don't full-rebuild the specs casually; use
   `--cluster-only` / `query`. ([The `--update` edge-loss trap](docs/docs/guide/repository-notes.md#graphify).)
2. **Skill prompts inject their whole instruction file** on invocation. Only invoke a skill
   you will actually use.
3. **Start a fresh session at phase boundaries.** `CLAUDE.md` + memory + the specs re-prime
   a new session cheaply — that's why they're kept tight.
4. **One slice per session, not one programme.** Running S136 → S139 plus two aligns in one
   session (2026-11-01) compacted seven or more times. Each compaction meant the later slices
   were built from a summary of the contract, not the contract. `/agentkit:next` carries
   *a* slice through merge; start the next slice in a fresh session.

## What Worked (Keep Doing)

- **Decide via questions, then batch-write.** Surface real forks one/few at a time with
  `AskUserQuestion` (recommended option first), get sign-off, *then* edit. Never bulk-apply
  findings unreviewed. The user routinely picks the non-recommended (more rigorous) option
  — so ask, don't assume.
- **Verify, don't assert.** Running the PCG32 code in Node caught a golden-test vector
  written from memory (`5cae1c8b` → actually `cbed606e`). Assert only what you have checked;
  report failures plainly. **A *negative* result needs a second method before it becomes a
  finding** — `gh api "…/contents/design/30-slices.md?ref=main"` returned `Not Found` for
  three files that exist (the query string does not survive PowerShell's argument handling),
  and a 404 is indistinguishable from a real one. `git ls-tree origin/main` settled it. Same
  shape as the grep lesson below: absence is silent, so confirm it twice.
- **Search the concept, not the phrasing you just edited.** Striking a requirement from seven
  places, `grep 'without client-side'` returned clean — it cannot match *"or client-side
  JavaScript"*, and six stale statements survived a check reported as thorough (PR #23; review
  caught two, a concept-level re-sweep for `javascript|prerender|hydrat|SSR` caught the rest).
  A pattern built from the text you changed confirms your edits instead of finding your misses.
  **Removals are where this bites**: a bad edit contradicts something visibly, a missed removal
  is silent.
- **Pull the real image before reasoning about it.** [Account](docs/docs/guide/repository-notes.md#pull-the-real-image).
- **Spec before code.** Building ahead of spec is where drift starts. Asked to "keep going"
  into code, we stopped and wrote the core spec (`04-core`) first — which immediately
  exposed that `03`'s kind-state duplicated envelope fields. That reconciliation would have
  been a bug in the implementation otherwise.
- **Full read after many small edits.** Editing a spec from diffs accumulates drift that
  only a full read catches (`learn-codebase` once found twelve here, incl. a functional bug
  where `DerivedPath` omitted `world.strangeness`).
- **A fix that only changed the odds is not a fix.** An intermittent test failure went away
  when parallelism was disabled — three consecutive clean runs — and came back on the fourth.
  The real cause was connection pooling handing out a stale schema snapshot, found by a tight
  single-threaded loop that reproduced it on iteration zero. When a fix is "it stopped
  failing," suspect the odds moved rather than the cause, and say over how many runs. Applies
  to `src/engine`'s vitest suite same as anywhere else.

## Roadmap Page Maintenance

Before changing `/roadmap/`, or after a work-unit PR merges or the changelog gains an entry:
[Repository Notes](docs/docs/guide/repository-notes.md#roadmap-page-maintenance).

---

## Drift Hazards Specific to This Repo

- **`03-story-graph-kind` ↔ `04-core`** drift most: `04` implements `03` as types. When a
  type changes, update the prose, the examples, the projection, and the validation/test
  list too.
- **Envelope duplication recurs, on the view side too.** The canonical ledger is in
  [`CLAUDE.md`, *Where Drift Happens*](CLAUDE.md#where-drift-happens). `StoryGraphView` carried `status` three times, scene text
  twice and the choice list twice under two identical types.
- **Positional numbering** — inserting a doc means renumbering + rewriting every link.
  Prefer appending. Sidebar *order and sections* live in `docs/sidebar.ts`, decoupled from
  filenames — and a new page must be added there or it never appears.
- **A diff cannot show a rendering bug.** Every spec doc shipped for months with its
  metadata fields merged into one run-on paragraph, because markdown joins consecutive
  lines — correct markdown, wrong intent. A metadata field or blockquote label needs a
  **blank line** after it (never trailing double-spaces: `git diff --check` rejects those).
  Render before merging a doc change; `./docs.ps1` alone is not enough, since the dev
  server does not check links — only a production build does.
- **Encoding** — some imported source docs arrived CP1252, not UTF-8 (mojibake em-dashes /
  arrows). Rewrite to UTF-8 when importing.
- **Removing a build input can leave its gate passing over nothing.** When one goes away, name
  every assertion whose **subject** it was, not just its callers. [Account](docs/docs/guide/repository-notes.md#removing-a-build-input).
- **The site root, `docs/src/pages/index.md`, is generated.** Edit `README.md`, never it.
  ([The Documentation Site](docs/docs/guide/documentation-site.md#what-is-canonical-authored-and-generated).)
- **A known-and-retained gap list is a ledger, and this one has gone stale twice.** Count it from
  source every time. [Account](docs/docs/guide/repository-notes.md#a-gap-list-is-a-ledger).
- **"Generated guide is stale" can mean only the stamp.** The generator fails on the guide's
  design digest, so it fires after any canonical edit, even one the guide never described. Its
  message still says to run `/agentkit:docs`, which no longer exists. Grep the guide for what
  changed: if it already says it, `-StampGuide` alone is the fix; if not, edit the guide first.
- **Housekeeping's `TipAheadOfMergedPr` is not proof of unmerged work.** On 2026-11-01 it flagged
  six local branches; all six were ancestors of, or patch-equivalent to, their merged PR heads.
  Before deleting or keeping such a branch, check `git merge-base --is-ancestor` against the PR's
  head and `git cherry` for patches. The script's verdict is where the inspection starts.

## Open Concerns & Assumptions

- **Spec-level unknowns** live in [`design/90-decisions.md`](design/90-decisions.md).
  Its §1 is now a **decision log** — all eight MVP-blocking gaps (including `PlayerProfile`,
  long the sharpest) are resolved and written into the contracts. Nothing MVP-blocking is
  open; add new gaps there as full entries.
- **Engine suite runs under vitest** — `npm test` from `src/engine/` is the count. Its CI and
  the required checks: [Repository Notes](docs/docs/guide/repository-notes.md#the-engine-suite-and-its-ci).
- **Link checks, the base image and the generated site root**:
  [The Documentation Site](docs/docs/guide/documentation-site.md#two-link-checks-overlapping-in-the-middle).

## Orientation in One Paragraph

[Repository Notes](docs/docs/guide/repository-notes.md#orientation-in-one-paragraph).

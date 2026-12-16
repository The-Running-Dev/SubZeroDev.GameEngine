---
sidebar_label: Documentation Front Door
---

# Documentation Front Door — Map, Journey, and Bounded Topics

<!-- Generated from design/10-design.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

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

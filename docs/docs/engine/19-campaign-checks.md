---
sidebar_label: Campaign Checks
---

# Campaign Checks — A Command and an Authoring Server

<!-- Generated from design/10-design.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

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

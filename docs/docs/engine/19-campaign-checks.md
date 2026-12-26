---
sidebar_label: Campaign Checks
---

# Campaign Checks — A Command and an Authoring Server

<!-- Generated from design/10-design.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 1 — designed 2026-12-26. Not built. The public surface it adds is
contracted in [`04-core.md`](04-core.md) §13.5–§13.7; the decisions are in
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

**Registry errors are the combined build's.** Each is attributed to the inputs whose build alone
reports the same code and path, and to every input when none does. Warnings follow the same rule.
`mcp`'s startup check today prints the single-file errors instead whenever there are any, which
loses an include cycle: the set reports `include_cycle`, each file alone `include_missing`.
Moving onto the checker changes what `mcp` prints for such a set, not what it refuses.

**The data folder checks are `mcp`'s, run read-only.** `check --data <dir>` runs the platform,
layout, link, epoch and save checks of 18 §5 against an existing directory. It does not create
the directory, mint its identity, take its lock, sweep `tmp/` or write an epoch, so it needs a
read-only form of the identity step.

**One work budget bounds a request.** Every successor state the search generates, across all the
campaigns of one run or call, draws on one fixed budget. Campaigns are searched in id order.
When it runs out, the search stops, the report is `bounded` and what is unproven is `unknown`.
The count is deterministic, so the same input gives the same report. The library's
`checkCampaignReachability` (04 §19) is unchanged. The figure is chosen when this is built, from
measurement, and every campaign in this repository must complete inside it.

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
| Search cap or work budget reached | `bounded: true`, `unknown` verdicts and `complete: false`; a failure only under `--require-complete`, exit 9 |
| Unexpected fault | stderr; exit 1, or a JSON-RPC error on the server |

Reachability is skipped for the whole run when any file has a load-time error, because the search
needs a validated registry and a partial one would answer about a set the author did not name.

## 7. Concurrency

None. The command runs once. The server holds no state between calls, so calls do not interact.
A search runs on the event loop and is bounded by the work budget (§3); a `ping` or a
cancellation sent during one waits for it. The budget covers the search only: the cost of the
schema check and composition grows with the size of the request.

`check --data` takes no lock, so a server running on the same directory may write while it
reads. Each file is replaced atomically (04 §13.4), and the answer is for the time of the run.

## 8. Alternatives Considered

| Chosen | Rejected | Why |
|---|---|---|
| A command **and** a separate authoring server | A command only | It leaves out an agent with no shell. The owner chose both. |
| A separate server | A tool on `game-engine mcp` | That server's list is exactly the `McpTools` operations, mirrored by ServiceContract's parity corpus, and it starts only when every named file is valid, which is the opposite of what a check is for. |
| `check_campaign` takes documents inline | It takes file paths | Paths would give the server filesystem reads, with rules about which. Inline costs the agent the document's tokens on every call. |
| `--data` checks the folder's contents read-only | It also checks the lock and `holder.json` | Both describe which process holds the folder now, not whether its contents load, and testing the lock means taking it. |
| One work budget per request | A worker thread with a time limit | A time limit gives different verdicts on different machines. The cost is a server that waits on the search. |
| `complete` and `--require-complete` | `unknown` failing by default | `reportHasFailures` already treats `unknown` as no failure, and a strict pipeline can ask. |
| JSON output only | A human-readable format as well | The audience is agents and pipelines; a second format is a second thing to keep stable. |
| One registry over all named files | Each file checked alone | Includes and duplicate ids are only visible across the set, and it is what `mcp` loads. |

## 9. Open Questions

- Whether `get_campaign_schema` should serve one kind at a time. The pinned schema is about
  166 KB, which an agent pays for in full.

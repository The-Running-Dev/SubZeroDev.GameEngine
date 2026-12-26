---
title: '13. The MCP Surface'
sidebar_label: '13. The MCP Surface'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 13. The MCP Surface

The tool table itself — args, returns, one tool per session-store operation — moved to
[`SubZeroDev.ServiceContract`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract)'s
[`mcp-tool-contract.md`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/main/mcp-tool-contract.md):
it's a hosting-facing contract, not core engine material, even though `McpTools` (implemented
in `src/engine/src/mcp/server.ts`; see [Engine Package](/docs/guide/engine-package)) wraps this
repo's own session store (§7) with no runtime
dependency, tested end to end against it (`TODO.md` W17). Architecture §10 still holds:
no game logic in the adapter, no AI-specific path.

**The package also ships one local host of that façade**, `game-engine mcp`: a stdio MCP server
for one local user and one data directory, designed in
[`18-local-mcp-server.md`](../18-local-mcp-server.md). §13.1–§13.4 are its whole public surface —
the command, the descriptors export, the wire mapping and the directory format. Constructing the
host is not public: no subpath exports it, and nothing under the root, `/authoring` or `/conformance`
entry reaches it (C30). Designed 2026-12-11. S193 built §13.1–§13.3 with profiles and saves held in
memory. S194 built §13.4's identity and lock, `layout.json` and `holder.json`, S195 its profile
files, S196 its save and epoch files, and S197 checks the packed command from a clean install.

### 13.1 The command

```text
game-engine mcp --data <dir> --campaign <file> [--campaign <file> ...] [--profile <id>]
```

| Flag | Rule |
|---|---|
| `--data <dir>` | Required, once. Resolved against the working directory, created if absent, then canonicalized. Never defaulted. |
| `--campaign <file>` | Required, repeatable. A portable campaign document (§19). The set is this run's *named inputs*: the only campaigns listed or startable. |
| `--profile <id>` | Optional, once. The adapter's default profile id (§13.3); absent, `"local"`. Any string, `""` included. |

Any other argument, a repeated `--data` or `--profile`, or a missing value is a usage error.

| Exit | Meaning |
|---|---|
| `0` | Served, then stdin closed or the process was asked to stop; the lock was released. |
| `1` | An unexpected fault. |
| `2` | Usage error. |
| `3` | The directory was refused: an unknown `layoutVersion`, a link or junction below the root, an unreadable `layout.json`, a missing `layout.json` in a directory that holds data, or a `holder.json` this process cannot prove stale or could not publish no-clobber. |
| `4` | A live process holds the directory. There is no override. |
| `5` | A named input was refused: unreadable, unparseable, schema-invalid, rejected by `fromPortable`, or rejected by the combined registry build. |
| `6` | Persisted evidence was refused: an epoch file failed its integrity check, conflicts with a named input, or a save references a key whose held digest differs. |
| `7` | Unsupported platform. This revision serves on Windows and Linux only, and refuses on every other platform, macOS included. |

Every refusal writes a diagnostic per offending file to stderr before exiting, and none serves a
tool. The named inputs are validated before the directory is touched. A refused start writes at
most: the directory itself when absent, `layout.json` in a directory holding none of
`holder.json`, `epochs/`, `saves/` or `profiles/` (with the `tmp/` it is published through), and
`holder.json`, which it removes on exit if
its `ownerToken` is still its own. Every other pre-existing file — `tmp/` included, whose sweep
follows the last refusal check — is byte-identical after it (18 §5).

### 13.2 The descriptors export

```typescript
// "@the-running-dev/game-engine/mcp/tools.json" — a JSON file, no code
interface McpToolDescriptorFile {
  descriptorVersion: 1;
  tools: readonly McpToolDescriptor[];    // exactly 14, sorted by name
}

interface McpToolDescriptor {
  name: keyof McpTools;                   // equal, as a set, to McpTools' keys
  description: string;                    // English, informative only
  /** JSON Schema 2020-12. `type: "object"`, `additionalProperties: false`, every property
   *  inline — no `$ref`, no `$id`. */
  inputSchema: Readonly<Record<string, unknown>>;
}
```

| Tool | Required | Optional |
|---|---|---|
| `list_campaigns` | — | `profileId: string` |
| `start_game` | `campaignId: string` | `seed: string`, `profileId: string` |
| `continue_game`, `get_scene`, `get_state`, `get_strings`, `save_game` | `sessionId: string` | — |
| `choose`, `preview_action` | `sessionId: string`, `actionId: string` | `params: object` whose values are `string`, `number` or `boolean` (`ActionParams`, §7) |
| `load_game` | `saveId: string` | — |
| `list_saves` | `profileId: string` | — |
| `branch_session` | `sessionId: string`, `atActionCount: number` | — |
| `delete_save` | `profileId: string`, `saveId: string`, `expectedSavedAt: string` | — |
| `delete_session` | `sessionId: string` | `profileId: string` |

`start_game` accepts exactly those three keys: `audience`, `kindProfileData` and every other key
are `invalid_arguments`. `atActionCount` is `number`, as Platform's schema has it, so an
out-of-range or fractional point reaches the store and refuses with `invalid_fork_point` on both
hosts. Every `profileId`, `saveId` and `campaignId` argument must also be well-formed UTF-16
(`String.prototype.isWellFormed`); JSON Schema cannot say so, so the adapter checks it after the
schema, and a failure is `invalid_arguments` at that property's pointer. No descriptor declares an `outputSchema` (18 §12). The file is additive:
a new optional property is a minor change, and removing or narrowing one is breaking. It is
ServiceContract's parity input, never its replacement — SC keeps its own request schemas.

### 13.3 The wire mapping

Protocol revisions exactly `2025-11-25` (preferred) and `2025-06-18`; any other offer is answered
with `2025-11-25`. Requests `initialize`, `ping` (an empty result), `tools/list` and `tools/call`;
notifications `notifications/initialized` and `notifications/cancelled`; any other method is
method-not-found. Stdout carries JSON-RPC frames only.

```typescript
/** structuredContent of an isError result. Text block: the same object as JSON. */
type LocalToolError =
  | { code: "invalid_arguments"; paths: readonly string[] }          // RFC 6901, sorted, unique
  | { code: SessionStoreErrorCode; operation: string };              // §7.2
```

| Call outcome | Result |
|---|---|
| Malformed request, unknown tool, unexpected fault | JSON-RPC error. Its message names neither an argument value nor an exception's text. |
| Arguments fail the tool's `inputSchema` | `isError: true`, `{ code: "invalid_arguments", paths }`; no store method is called. |
| A store method throws `SessionStoreError` | `isError: true`, `{ code, operation }`. |
| `choose` or `preview_action` returns `ok: false` | Not an error: the whole `SessionActionResult` (§7). |
| `list_saves` | `{ saves: SaveSummary[] }` |
| `delete_save`, `delete_session` | `{}` |
| Any other tool | Its `McpTools` return value, unchanged. |

Omitted `arguments` are `{}`. `structuredContent` is always an object and is mirrored by one
text block holding the same JSON. Validation runs before the profile default: `start_game`,
`list_campaigns` and `delete_session` with no `profileId` property use the `--profile` default, an
explicit one is used as given, and no other tool is defaulted. `delete_session` is defaulted
because `start_game` is: every session the local server starts has a profile, so an undefaulted
`delete_session` without one could only ever answer `unknown_session` (§7.4). `invalid_arguments` is a base reason code (§12)
because a client renders it like any other; it is not a `SessionStoreErrorCode`, since the store
never sees the call.

### 13.4 The data directory

```typescript
interface LocalLayout {                    // layout.json — write-once
  layoutVersion: 1;
  directoryId: string;                     // 32 random lowercase hex digits
}

interface LocalHolder {                    // holder.json — diagnostics, never authority alone
  pid: number;
  host: string;                            // the endpoint scope the lock compares: host name, and on Linux the network namespace (18 §9)
  directoryId: string;                     // the LocalLayout it was written for; a mismatch refuses
  startedAt: string;                       // ISO 8601, wall clock; diagnostics only
  engineVersion: string;
  ownerToken: string;                      // random; release removes only its own
}
// holder.json is published no-clobber when absent, and replaced only when its host and
// directoryId are this process's own (18 §9).

interface LocalEpochRef {
  campaignId: string;
  campaignVersion: string;
  epochDigest: string;
}

interface LocalSaveFile {                  // saves/<h(saveId)>.json
  localFormat: 1;
  record: StoredSaveRecord;                // §7.2, unchanged
  /** Every epoch the record's log depends on: its starting version and each LoggedContent
   *  or LoggedMigration entry's `to` (§2). Sorted by campaignId, then campaignVersion;
   *  no duplicates. */
  epochs: readonly LocalEpochRef[];
}
// epochs/<h(campaignId, campaignVersion)>.json is a StoredEpoch (§4), unchanged.
// profiles/<h(profileId)>.json is a PlayerProfile (§7.1), any formatVersion 1–3.
```

`h(x)` is the lowercase hex SHA-256 of `x`'s UTF-8 bytes; an epoch's is over `campaignId`, one
NUL, then `campaignVersion`. A file whose embedded identity (`record.saveId`, a profile's
`profileId`, a stored epoch's form's campaign id and version) differs from the one its name was
derived from is corrupt, and so is one whose embedded identity is not well-formed UTF-16 — UTF-8
is injective only over well-formed strings. An unknown `layoutVersion` or `localFormat` refuses —
never reinterpret. A missing `layout.json` is created only in a directory holding none of
`holder.json`, `epochs/`, `saves/` or `profiles/`; otherwise startup refuses, and the identity
is never re-minted over existing data.

- **Reading a save.** A record with no `profileId`, or `audience` other than `"player"`, is
  refused at the read boundary (`storage_failure`); it is never assigned the default profile.
  The adapter parses `record.blob`'s `SaveEnvelope` and derives the required keys: the embedded
  `campaignId` with the starting version (the first epoch entry's `from`, else
  `campaignVersion`) and every `LoggedContent` or `LoggedMigration` entry's `to` (§2). The
  `epochs` keys must equal that set exactly, and `record.campaignId` must equal the embedded
  `campaignId`; otherwise the save is corrupt. Then every entry must resolve in the archive to
  the same digest. A failure of any of these refuses the load (`storage_failure`, and a stderr
  diagnostic naming the cause) before a session exists, and leaves the save out of `list_saves`.
- **Writing a save.** Every referenced epoch file is on disk before the save file is published,
  and the save is acknowledged only after it is.
- **Deleting a save.** Succeeds only when the file's `record.savedAt` equals `expectedSavedAt`;
  otherwise `concurrent_modification`. Two racing deletes of one save succeed at most once.
- **Archived content.** A `StoredEpoch` carries no migrator; `migrateState` is reattached from
  the same-id named input when one exists. The engine's load path is unchanged: a save resolves
  its held epoch only when its kind version equals the running kind's; otherwise it resolves
  against the active registry, so a campaign held only in the archive refuses with
  `unknown_campaign`, and a save- or serialization-format mismatch with
  `save_requires_migration`. Loading and branching at a save's own version is promised;
  migrating into, or branching across a migration of, archived content is not.
- **Durability.** Every replacement is write-to-temp, flush, rename; every write-once file is
  published no-clobber. Against process interruption each file is old-complete or new-complete.
  Against power loss nothing is promised on Windows, which offers no directory flush.

---

### 13.5 The checker's report

`game-engine check` and `check-mcp` answer with the same shape, designed in
[`19-campaign-checks.md`](../19-campaign-checks.md). Designed 2026-12-26, not built.

```typescript
interface CheckReport {
  reportVersion: 1;
  /** No error, and `reportHasFailures` false for every reachability report. Warnings and
   *  `unknown` verdicts do not clear it. */
  ok: boolean;
  /** No file has an error, no reachability report is `bounded`, and none holds an `unknown`
   *  verdict. A campaign of a kind with no search has no report and does not clear it.
   *  Independent of `ok`. */
  complete: boolean;
  errors: readonly CheckFinding[];
  warnings: readonly CheckFinding[];
  /** One per campaign, sorted by id. Empty when any file has an error; `--data` errors do not
   *  empty it. */
  campaigns: readonly CheckedCampaign[];
}

interface CheckFinding {
  stage: "read" | "json" | "schema" | "convert" | "duplicate_id" | "registry"
    | "platform" | "directory" | "evidence";
  /** The inputs it arose from: paths as given to `check`; `campaigns[<i>]` on the server. The
   *  last three stages name the `--data` directory. In input order, and no one of them is
   *  singled out as at fault. */
  inputs: readonly string[];
  /** `registry` findings only: the campaign being checked or composed, when there is one. */
  campaignId?: string;
  /** English, informative only. */
  message: string;
  /** `registry`: the `ValidationError` or `ValidationWarning` fields. `schema`: the failing
   *  keyword and the JSON pointer of the value it failed on, `""` for the document. */
  code?: string;
  path?: string;
  /** `registry` findings only. */
  details?: Readonly<Record<string, string | number | boolean>>;
}

interface CheckedCampaign {
  campaignId: string;
  kindId: string;
  version: string;
  input: string;
  /** `CampaignCheckReport` (§19) over the campaign as the built registry holds it; `null` for a
   *  kind with no search. */
  reachability: CampaignCheckReport | null;
}
```

**Registry findings are the combined build's errors and warnings, one for one.** `inputs` comes
from provenance the build records where each is raised, never from building a file alone:

- a campaign's own checks: that campaign and every module composed into it, transitively;
- a `composeContent` rejection: the host and the modules being composed;
- an include or compose-support check: the host, and the target when it is present;
- an include cycle: every campaign on it;
- a string conflict: every campaign whose own strings hold the key;
- anything else the build cannot tie to particular campaigns: every input.

The provenance is internal. No registry function's signature or result changes, and `mcp` accepts
and refuses the same sets as before.

A field may be added in a minor version; removing or retyping one raises `reportVersion`. Schema
findings are capped per input, the last one, with no `code` or `path`, saying how many more there
were.

**One work budget covers the search of a request**: a `check` run or a `check_campaign` call.
Campaigns are searched in id order and all draw on it. A unit is charged, before the operation,
for each:

- state taken from the queue;
- node of a condition tree evaluated: `showWhen`, `requirements`, a branch arm's `when`, an
  achievement's condition;
- declared parameter resolved, and each parameter assignment generated;
- transition attempted, and each consequence it applies, whether or not the resulting state is
  new or is queued.

When the next unit is not there, the search stops. That campaign's report and every later one's
is `bounded`, and so `complete` is false; what was not proven is `unknown`. A later campaign's
report lists its declared endings as `unknown` and no choice requirement. The same request gives
the same report. The figure is not exported, is chosen by measurement when this is built, and may
rise in a minor version.

The budget bounds search work. It does not bound reading, the schema check, conversion,
composition or validation, and it promises nothing about time or memory.
`checkCampaignReachability` (§19) takes no budget and behaves as it does today.

### 13.6 `game-engine check`

```text
game-engine check --campaign <file> [--campaign <file> ...] [--data <dir>] [--require-complete]
```

`--campaign` is required and repeatable. `--data`, at most once, and `--require-complete` are
optional. Any other argument, a repeated `--data` or a missing value is a usage error. Stdout
carries one `CheckReport` as JSON and nothing else, on every exit but `1` and `2`.

`--data` runs, read-only, the refusals `mcp` makes of a platform and a data directory (§13.1):
an unsupported platform, an unknown `layoutVersion`, an unreadable or missing `layout.json` over
data, a link or junction below the root, and refused epoch or save evidence. A directory that
does not exist passes. It does not test the lock or `holder.json`. The epoch and save checks need
a built registry, so they run only when no file has an error.

| Exit | Meaning |
|---|---|
| `1` | An unexpected fault. |
| `2` | Usage error. |
| `5` | A file has an error; the same refusal `mcp` makes of a named input (§13.1). |
| `7` | `--data` on a platform `mcp` does not serve. |
| `3` | `--data`: the directory was refused. |
| `6` | `--data`: persisted evidence was refused. |
| `8` | A reachability report has failures. |
| `9` | `--require-complete`, and `complete` is false. |
| `0` | None of the above. Without `--require-complete`, `complete: false` exits `0`. |

The exit is the first row of this table that applies, so `0` is reached only when no other does.
It writes no file, and without `--data` it runs on every platform.

### 13.7 `game-engine check-mcp`

```text
game-engine check-mcp
```

It takes no argument. Protocol revisions, requests, notifications, argument validation and the
`invalid_arguments` and JSON-RPC error channels are §13.3's. Exit codes are `0`, `1` and `2`
above. It reads no campaign from disk, writes nothing and keeps nothing between calls.

| Tool | Arguments | `structuredContent` |
|---|---|---|
| `check_campaign` | `campaigns: unknown[]`, any JSON values, required, at least one | `CheckReport` |
| `get_campaign_schema` | none | `{ schema: object }`, the pinned `content-contract/v2/campaign.json` |

A campaign with errors, a `null` or a string included, is a normal result, not `isError`. These two tools are not `McpTools`
members and are absent from the descriptors export (§13.2).

---

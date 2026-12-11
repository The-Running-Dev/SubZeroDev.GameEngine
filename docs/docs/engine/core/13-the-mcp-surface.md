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
host is not public: no subpath exports it, and nothing under the root or `/authoring` entry
reaches it (C30). Designed 2026-12-11; not built.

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
| `3` | The directory was refused: an unknown `layoutVersion`, a link or junction below the root, an unreadable `layout.json`, or a `holder.json` this process cannot prove stale. |
| `4` | A live process holds the directory. There is no override. |
| `5` | A named input was refused: unreadable, unparseable, schema-invalid, rejected by `fromPortable`, or rejected by the combined registry build. |
| `6` | Persisted evidence was refused: an epoch file failed its integrity check, conflicts with a named input, or a save references a key whose held digest differs. |
| `7` | Unsupported platform. This revision refuses on macOS. |

Every refusal writes a diagnostic per offending file to stderr before exiting; no refusal writes
to the directory beyond step 3 of the startup sequence (18 §5), and none serves a tool.

### 13.2 The descriptors export

```typescript
// "@the-running-dev/game-engine/mcp/tools.json" — a JSON file, no code
interface McpToolDescriptorFile {
  descriptorVersion: 1;
  tools: readonly McpToolDescriptor[];    // exactly 13, sorted by name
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
| `branch_session` | `sessionId: string`, `atActionCount: integer ≥ 0` | — |
| `delete_save` | `profileId: string`, `saveId: string`, `expectedSavedAt: string` | — |

`start_game` accepts exactly those three keys: `audience`, `kindProfileData` and every other key
are `invalid_arguments`. No descriptor declares an `outputSchema` (18 §12). The file is additive:
a new optional property is a minor change, and removing or narrowing one is breaking. It is
ServiceContract's parity input, never its replacement — SC keeps its own request schemas.

### 13.3 The wire mapping

Protocol revisions `2025-11-25` (preferred) and `2025-06-18`; any other offer is answered with
`2025-11-25`. Methods `initialize`, `tools/list` and `tools/call` only. Stdout carries JSON-RPC
frames only.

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
| `delete_save` | `{}` |
| Any other tool | Its `McpTools` return value, unchanged. |

Omitted `arguments` are `{}`. `structuredContent` is always an object and is mirrored by one
text block holding the same JSON. Validation runs before the profile default: `start_game` and
`list_campaigns` with no `profileId` property use the `--profile` default, an explicit one is
used as given, and no other tool is defaulted. `invalid_arguments` is a base reason code (§12)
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
  host: string;                            // the host identity the lock compares (18 §9)
  startedAt: string;                       // ISO 8601, wall clock; diagnostics only
  engineVersion: string;
  ownerToken: string;                      // random; release removes only its own
}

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
derived from is corrupt. An unknown `layoutVersion` or `localFormat` refuses — never reinterpret.

- **Reading a save.** A record with no `profileId`, or `audience` other than `"player"`, is
  refused at the read boundary (`storage_failure`); it is never assigned the default profile.
  Every `epochs` entry must resolve in the archive to the same digest, else the load refuses
  (`storage_failure`, and a stderr diagnostic naming the reference) before a session exists.
- **Writing a save.** Every referenced epoch file is on disk before the save file is published,
  and the save is acknowledged only after it is.
- **Deleting a save.** Succeeds only when the file's `record.savedAt` equals `expectedSavedAt`;
  otherwise `concurrent_modification`. Two racing deletes of one save succeed at most once.
- **Migration across archived content.** A `StoredEpoch` carries no migrator; `migrateState` is
  reattached from the same-id named input when one exists. With none, a save needing migration
  refuses with `save_requires_migration` or `migration_failed`. Branching across a migration is
  not promised.
- **Durability.** Every replacement is write-to-temp, flush, rename; every write-once file is
  published no-clobber. Against process interruption each file is old-complete or new-complete.
  Against power loss nothing is promised on Windows, which offers no directory flush.

---

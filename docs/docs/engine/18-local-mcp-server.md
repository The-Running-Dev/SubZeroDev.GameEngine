---
sidebar_label: Local MCP Server
---

# Local MCP Server — Stdio Host and Local Directory

<!-- Generated from design/10-design.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 1 — designed 2026-12-11. Not built. Its premises were red-teamed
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
| M2 | **Profiles are caller-selected, in one local namespace.** `start_game` and `list_campaigns` take an optional `profileId`; omitted, the stdio adapter supplies the default from `--profile`, else the built-in `local`. An explicit string is used as given, `""` included. `list_saves` and `delete_save` keep `profileId` required. The default lives in the adapter only — the engine's and every hosted default are unchanged. |
| M3 | **Profiles, saves and epochs persist in the directory; sessions do not.** Sessions are a fresh in-memory `SessionRecordStore` per process, so an unsaved session dies on exit while its explicit save survives. |
| M4 | **Campaign files are validated against a pinned copy of ServiceContract's schema.** The exact bytes of SC `schemas/content-contract/v2/campaign.json` at `db63df4`, validated fully with Ajv before `fromPortable`, then the combined registry build. No dependency on SC. |
| M5 | **Two runtime dependencies, both CLI-only:** `@modelcontextprotocol/server` 2.5.0 (the v2 SDK line) and `ajv` 8 (`Ajv2020`). Neither is reachable from the root or `/authoring` entry. |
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

- **The root and `/authoring` graphs reach none of it.** A test walks the import graph of
  `dist/index.js` and `dist/authoring.js` and fails if it reaches `dist/cli/`, the SDK, Ajv, or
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

Nothing is served, and nothing in the directory is written, until every check that can refuse
has run. Each step's failure exits nonzero with a stderr diagnostic (04 §13.1's exit codes).

1. **Parse the command line.** An unknown flag, a missing `--data`, or no `--campaign` is a usage
   error.
2. **Canonicalize the directory.** Resolve `--data` against the working directory, create it if
   absent, and take its real path. Everything below addresses files relative to that root.
3. **Establish the directory's identity.** Read `layout.json`; if absent, create it write-once
   (§8) with `layoutVersion: 1` and a random `directoryId`. An unknown `layoutVersion` refuses.
   Creation needs no lock: two first starts race on a no-clobber link, and the loser reads the
   winner's file.
4. **Acquire the lock** (§9). A live owner refuses. Everything after this step runs as the
   directory's only writer, and the leftover `tmp/` from an interrupted predecessor is swept.
5. **Validate the named inputs** — no writes. Read each `--campaign` file and parse it; validate
   the *original parsed document* against the pinned schema (§7); convert each valid one with
   `fromPortable`; then build the combined registry over every converted campaign with
   `buildValidatedContentRegistry`. A duplicate campaign id is reported against every file that
   contributed it. Every error is reported per file; one error of any kind, or zero inputs,
   refuses.
6. **Build the archive in memory.** `createContentArchive({ kinds, initial: active })`, where
   `active` is step 5's registry and holds the named inputs only.
7. **Restore every persisted epoch** — no writes. For each file under `epochs/`, check its outer
   shape, then `archive.restore(stored, { migrateState })`, where `migrateState` is the
   same-id named input's migrator if there is one (§5.1). Every outcome is collected before
   acting on any:
   - `integrity_failure` because the file's digest does not match its form → refuse: the
     evidence is corrupt.
   - `integrity_failure` because the key is already held with a different digest → refuse: a
     named input reuses a published `(campaignId, campaignVersion)` for different content, which
     04 C23 forbids. The diagnostic names the input file, the key and both digests. The epoch file
     is left untouched.
   - `unsupported` → continue. The epoch is not entered; its saves will refuse to load, and the
     diagnostic says *unsupported by this build*, which is distinct from corrupt.
   - `restored` → continue.
8. **Verify every save's epoch references** — no writes. Each save file carries the
   `(campaignId, campaignVersion, epochDigest)` of every epoch it depends on (§8). For each
   reference:
   - the archive holds the key with the same digest → verified;
   - the archive holds the key with a **different** digest → refuse startup, for the same reason
     as step 7's conflict. This is the case where an epoch file was removed and a named input
     was edited under the same version; without the reference it would be silently substituted.
   - the archive does not hold the key → that save is marked unloadable for this run, with a
     diagnostic. Startup continues; loading it refuses with `storage_failure` (04 §13.4).
9. **Publish.** Write a `StoredEpoch` file (write-once) for every epoch of the active registry
   that has none. This is the first write to the directory after the lock.
10. **Compose and serve.** `createEngine({ kinds, registry: active, archive })`, then
    `createSessionLayer` with `registry: active`, `persistence: { sessions: <in-memory>, saves:
    <file> }`, `profiles: <file>`, and **no `content` channel** — setting one would enable
    automatic adoption, and this host never offers a session new content. Connect the stdio
    transport.

**A missing epoch file whose key and digest an input still matches is re-published, not
refused.** If step 8 finds a reference the archive holds only because a named input supplied it,
with an equal digest, the content is byte-for-byte the content the save was made under — that is
what C28 makes a digest mean — so step 9 writes the file back, and stderr says it did. Nothing is
reconstructed from a *different* form under a reused version; that is step 8's refusal.

### 5.1 Migration and archived campaigns

A `StoredEpoch` holds no migrator (04 §4): a function is never part of a form. `restore`
reattaches `migrateState` from the same campaign id's named input when there is one. An archived
campaign with no named input has no migrator, so a save that needs migration into it refuses
with `save_requires_migration` or `migration_failed`, as any host's would. This host promises
that an archived campaign's saves **load and branch at their own version**; it does not promise
that a save made under one version can be migrated and then branched across the migration, and
the contract says so (04 §13.4).

### 5.2 A call, end to end

`tools/call` → look up the tool (unknown → protocol error) → treat omitted `arguments` as `{}` →
validate against the tool's own input schema (failure → `invalid_arguments`, with zero store
calls) → apply the adapter's profile default where M2 allows → dispatch to `McpTools` → map the
result or the thrown `SessionStoreError` (§6). Saving writes the save file through §8's atomic
publish after every epoch it references is on disk, and only then answers.

## 6. The Wire

The server is the SDK's low-level `Server` with `StdioServerTransport`, registering
`tools/list` and `tools/call` and nothing else, constructed with
`supportedProtocolVersions: ["2025-11-25", "2025-06-18"]`. A client that offers another version
is answered with the preferred one, `2025-11-25`, and may disconnect.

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
| Source | `The-Running-Dev/SubZeroDev.ServiceContract`, `schemas/content-contract/v2/campaign.json`, commit `db63df4ea4713ccedfd473df91dfd2ab27249760` |
| `$id` | `https://contracts.subzerodev.dev/content-contract/v2/campaign.json` |
| Versions | portable format 2 · content contract 0.3.0 · engine 0.18.0 |
| SHA-256 | `8dd4483d181a744c7b56505f823d4326c50a64d78613236ad96155b58be5f146` |

The engine vendors those exact LF bytes, `$comment` included, and records the same five facts in
`campaign.pin.json`. Engine CI recomputes the hash of the vendored file and of the copy inside
the packed tarball, and fails on any difference. SC has no tags and its own standalone-schema
test cannot see this copy, so the hash in the pin record is the only thing that detects drift;
updating it is a deliberate procedure — obtain the file at a named SC commit, compare it to the
hash that commit's file has, replace the bytes and the record together — and nothing at build,
test or run time touches the network.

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

**Nothing escapes the root.** Before opening any file, every path component below the canonical
root is checked not to be a symbolic link, junction or other reparse point, and the opened file's
real path must lie under the root. A link inside the directory is refused, not followed.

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
`\\?\` prefix — reads the same `layout.json` and so contends for the same endpoint.

Acquiring is listening. If the name is taken, a live process holds it: the starter connects,
reads the holder's one-line `{ pid, host, startedAt, engineVersion }` for the diagnostic, and
exits nonzero. There is no override, because the only owner that can block a start is a live
one, and a live owner must not be displaced.

`holder.json` covers what the endpoint cannot: a directory shared between machines or network
namespaces, where two kernels each grant their own endpoint. After acquiring, the process reads
`holder.json`:

- absent → write its own record, with a random `ownerToken`;
- present with this host's identity → its writer is dead (the kernel just granted the endpoint),
  so overwrite it;
- present with another host's identity, or unreadable → **refuse**. The process cannot know
  whether that owner is alive. Recovery is offline: with every process stopped, delete
  `holder.json` by hand.

A PID is never evidence of anything; it is in the record only to make the refusal message
useful. On a clean exit the process removes `holder.json` only if its `ownerToken` is still its
own, so a late release can never remove a successor's record.

macOS has no abstract namespace, and a socket file there has the stale-file problem this design
exists to avoid. The command refuses to start on macOS in this revision — it fails closed — and
the alternative is an open question (§12).

## 10. Distribution

- `package.json` gains `"bin": { "game-engine": "./dist/cli/main.js" }`, the descriptors export
  `"./mcp/tools.json"`, and `files` entries for `mcp/` and `schemas/`. The entry keeps its
  `#!/usr/bin/env node` line through the build.
- `@modelcontextprotocol/server` and `ajv` are pinned to exact versions and locked. The documents
  that count the engine's runtime dependencies, and `consumer-smoke/install-engine.mjs`, are
  updated with them.
- The packed tarball is checked for the executable, its shebang, the schema bytes against the pin,
  and the descriptors export.
- A clean consumer on Node 24 installs the tarball and runs the command from an unrelated working
  directory on Windows and on Linux, through initialize → list 13 tools → play → save → exit →
  restart → load → branch → delete.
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
| Re-publish the named inputs into a fresh in-memory archive each start | The missing-epoch gap: an edited input under an old version would be substituted silently for the content a save was made under (§5, step 8). |
| Depend on SC for the schema | A runtime dependency on a contract repository for one file, and SC has no tags to pin to. A pinned copy and a hash are cheaper and offline (M4). |
| Persist sessions to disk | A session is scratch until saved; on disk it would need revisions, conflict handling and cleanup for nothing a player asked to keep (M3). |

## 12. Open Questions

Each is recorded in `90-decisions.md`'s open register:

- **macOS.** The kernel-held endpoint has no direct equivalent. Candidates are a socket file with
  a serialized takeover, or an OS advisory lock through a native module (a dependency). Until one
  is chosen the command fails closed there.
- **Output schemas.** No descriptor declares an `outputSchema`; agents get structured content
  without a schema for it. Declaring them would freeze every result shape on the wire.
- **The brief's *Portable* evidence line** says the package has one runtime dependency. After
  this lands it has three, two of them Node-only and reachable only from the `bin`. The criterion
  itself — no hidden client or provider dependency in the platform — still holds for the root and
  `/authoring` graphs, and §4's import-graph test is what proves it; the evidence sentence is
  rewritten by the implementing slice.

## 13. Acceptance

Written as checks for `/agentkit:plan` to slice; none is built.

- **Profiles.** The default and an explicit profile both survive a restart; deleting a save
  through the wrong profile refuses; a missing and a malformed profile each load empty with
  their warning and leave the bad file preserved; a file whose embedded id differs is corrupt;
  a failed write warns and the action stands; changing `--profile` leaves old saves listed under
  their own profile.
- **Schema.** In one run: Hollow Moon passes; a document with format 999, one with a missing start
  node, two files sharing an id, and a malformed file each fail with per-file stderr diagnostics
  and a nonzero exit, and no tool is ever served. The vendored hash and the packed hash both
  match the pin.
- **Descriptors.** Thirteen tools, object-rooted, names equal to `McpTools`' keys, `start_game`
  accepting exactly its three keys; the descriptors file in the package equals the one in the
  repository.
- **Wire.** A real handshake on each supported version; an unsupported version gets
  `2025-11-25`; the §6 matrix holds on both versions; invalid input makes zero store calls;
  stdout carries frames only.
- **Epochs.** Hollow Moon 1.3.0, choose `travel-road`, save; then change
  `campaign.content.nodes.start.choices[0].effects[2].by` from 1 to 7 and restart.
  With the epoch file present, startup refuses with a conflict. With it removed, startup refuses
  before any substitution. As a positive control, restart naming only another campaign: the old
  id is absent from the catalog and refuses `start_game`, but loads by save id and branches at
  action count 1 byte-identically.
- **Storage.** Two processes racing for a dead owner's directory, and a live owner against a
  second start, each leave exactly one writer; a stale release after reacquisition removes
  nothing; Windows path aliases of one directory contend for one lock; an interrupted write
  leaves the old file; an unknown layout version refuses; at most one of two conditional deletes
  succeeds; an unsaved session id is gone after a restart while its explicit save loads.
- **Distribution.** §10's tarball and clean-consumer checks pass on Windows and Linux, and the
  root and `/authoring` import graphs reach no CLI module, SDK or Ajv.

## 14. Follow-Ups in Other Repositories

Dependencies of parity, not deliverables of this design, and not yet opened as issues:

- **ServiceContract.** Narrow `kindProfileData` alongside `audience` in `src/rows.ts`, keeping
  the `createSession` root `$ref`. Add a semantic parity corpus over all thirteen tools —
  missing and extra fields, wrong types, optional fields, nested action parameters, explicit
  profile ids, and `start_game`'s exact allowed keys — run against both SC's schemas and this
  package's descriptors export.
- **Platform.** Update the vendored contract and lock pins, then test MCP and HTTP through the
  real dispatcher with and without the start gate: `audience`, `kindProfileData` and unknown
  fields are rejected, positional binding holds, and the hosted error envelope is unchanged.

---
title: 'The Engine Package'
sidebar_label: Engine Package
---

# The Engine Package

The implementation lives in `src/engine/` as a standalone npm package. This page covers
working on it. What it must *do* is the specs' job — start with
[the core](/docs/engine/core).

## Layout

| Path | What |
|---|---|
| `src/engine/src/core/determinism/` | Seeded PCG32 and stream derivation |
| `src/engine/src/core/persistence/` | Canonical serialization |
| `src/engine/package.json` | Scripts and the Node floor |
| `src/engine/eslint.config.js` | The determinism guard |

Tests sit beside the code they cover as `.test.ts`, rather than in a parallel tree.

## Commands

Run everything from `src/engine/`, not the repository root — the package is not at the root
and npm will not find it from there.

```bash
cd src/engine
npm install
npm test        # vitest
npm run lint    # determinism guard + typescript-eslint
npm run typecheck
```

Node 24 is the floor. `engines.node` declares it and CI selects it explicitly, but npm treats
`engines` as advisory unless `engine-strict` is set — which this repository does not set — so a
local install on an older Node will warn rather than stop. The declaration states the floor;
it does not enforce it.

## Determinism is enforced, not hoped for

The eslint configuration **fails the build** on `Math.random`, on the `Math.*` functions that
are not bit-stable across engines, and on `Date.now` anywhere under `src/`. Randomness comes
from a seeded generator and nowhere else, so a session replays byte-for-byte from its seed and
its inputs.

That constraint is the reason for the seeded PCG32 and the canonical serializer: given the
same seed and the same actions, every run must produce the same bytes. See
[the core](/docs/engine/core) for how that surfaces in the engine API, and
[architecture](/docs/engine/architecture) for why the platform is built on it.

## Versioning and Releases

`src/engine/package.json`'s `version` is a real semver, and a git tag `vX.Y.Z` marks the
commit each release was cut at — plain tags, since the engine is currently the only thing in
this repository that is versioned at all. `src/engine/src/version.ts` exports
`ENGINE_VERSION`, read from `package.json` at import time rather than duplicated as a second
literal, so a release only ever bumps the version in one place.

This is what the replay regression oracle's `capturedUnder` reads
([`07-replay.md`](/docs/engine/replay) §2) — every committed fixture is stamped with the
`ENGINE_VERSION` that was current when its outcome was recorded, and the oracle's release-tag
comparison (07 §8) runs the corpus against the previous tag.

### The Replay Gate

A release publishes only if the candidate replays the newest published release's corpus. The `Replay`
stage of `build/Invoke-EngineRelease.ps1` runs before Pack in `release-engine-package.yml`, in
both modes, and the publish step never runs after it fails.

- **Prerequisite.** Full history and every tag, the engine's dependencies installed, and a
  registry credential. The workflow supplies all three. Locally: `git fetch --tags` and `npm ci`
  in `src/engine`, set `GH_TOKEN` (`$env:GH_TOKEN = gh auth token`), then
  `pwsh -NoProfile -File ./build/Test-ReplayOracle.ps1 -Tag v<next>`. Without a credential the
  stage exits 2 and compares nothing.
- **The baseline** is the newest `v*` tag at or below the candidate in version order whose
  version the registry reports as published — not the newest tag reachable from `HEAD`, and
  never a tag whose release failed, such as `v0.10.0`. Candidate `v0.22.0` compares against
  `v0.21.0`, and so does a validation of `v0.21.0` itself. The summary lists every tag passed
  over. Every
  `*.replay.test.ts` under `src/engine/src/campaigns/` runs, and the stage fails if they compared
  fewer pairs than the baseline holds.
- **An intended change** to a pair the baseline committed — a regenerated outcome, a changed or
  removed fixture — is acknowledged in `src/engine/fixtures/replay-acknowledgements.json`:
  `{ "baseline": "v0.15.0", "fixtures": { "bureaucracy-full-arc": "Why it changed." } }`.
  Entries count only when `baseline` is the baseline the release resolves, so set it to the
  newest published tag when acknowledging. An entry for a pair that did not change fails the stage, so
  clear the entries after the release that needed them. An acknowledged pair is compared
  against the candidate's own outcome and listed with its reason in the job summary.
- **There is no bypass.** No parameter or variable skips the stage.
- **Recovering a tag whose Replay stage failed.** Nothing was published. Delete the tag
  (`git push origin :refs/tags/vX.Y.Z` and `git tag -d vX.Y.Z`), then fix the engine or
  acknowledge the change, merge, and tag again. The failed tag stays unpublished, so it never
  becomes a baseline even if it is not deleted. A validation run — `workflow_dispatch` with the
  prospective tag, or a pull request touching the corpus or the release scripts, which validates
  the manifest's version — shows the same comparison first.

## Companion Consumption

The package is `@the-running-dev/game-engine`, published publicly to GitHub Packages. The
registry holds `0.4.0`, `0.5.0`, `0.8.0`, `0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`,
`0.17.0`, `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`, `0.19.3`, `0.19.4`, `0.19.5`, `0.19.6`, `0.20.0` and `0.21.0`, so the latest published version is **`0.21.0`**,
published on 2026-12-26.

The source is at <!-- fact:package-version -->0.22.0<!-- /fact -->, the candidate for the next release, which is not published. It is not consumer-certified until its own consumer matrix has passed: the compatibility evidence recorded so far covers `0.21.0` and earlier. `0.10.0` was tagged and never published — its release run failed before the publish step — and `0.9.0` and `0.11.0`
were never released.

`release-engine-package.yml` runs on a `v*` tag push and ships whatever
`src/engine/package.json` says at that tag, so the manifest version and the tag move together.
Release tags are expected to match `src/engine/package.json` exactly; the release workflow
verifies that relationship before publication.

It also runs in a **non-publishing validation mode** — on `workflow_dispatch` with a
prospective tag, and on any pull request that touches the package manifest, the lockfile, the
guards or the workflow. Validation runs the same guards, the same clean pack, the same archive
inspection, the same replay comparison and the same packed-consumer smoke, then proves each
guard rejects: a mismatched tag, a dirty candidate tree, an archive modified after its digest
was recorded, and four replay divergences. The publish
step is unreachable there, because the mode is derived from the trigger rather than from an
input — only a real `refs/tags/v*` push returns `publish`.

In both modes the **consumer matrix** runs after the replay comparison and before publication.
`release/consumer-matrix.json` names the candidate, its archive digest and a revision of each
consumer; each required entry runs that consumer's own commands against the candidate, in a job
that holds no publish credential, and the publish job needs the matrix's verdict
([`RELEASE.md`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/RELEASE.md) §6
has the order). The engine's own `consumer-smoke` entry binds by digest like the others: the
verdict credits it only when the archive the release job's Consumer stage installed is the
record's. A publish run that installed any other archive fails it; a validation run between
releases, which packs a later `src/engine`, reports it as one a publish would refuse and passes. The
retained verdict for `0.15.0` is `release/results/consumer-matrix-0.15.0.json`; its
`consumer-smoke` evidence is the tag's publish run, which installed the record's archive.

### What the Release Claims, and What Proves It

A green run proves only what its entries exercise. Each claim, beside the entry that proves it:

| Claim | Kind | Proved by |
|---|---|---|
| Node 24 or later | package claim | `engines.node` is `>=24`, advisory rather than enforced (see above). Every release and consumer job runs Node 24; nothing runs an older or newer one |
| ESM only | package claim | `"type": "module"`, and each export names only an `import` condition. No `require` entry exists |
| TypeScript `moduleResolution: "Bundler"` | proven | `consumer-smoke`, the engine's own packed consumer (`consumer-smoke/tsconfig.json`), installing the candidate archive |
| TypeScript `moduleResolution: "NodeNext"` | proven | the `typecheck` of `service-contract` and of `platform-game-service`, both `NodeNext` at their recorded revisions, each installing the candidate archive |
| A browser | **not claimed** | The matrix runs no browser. Adventures' browser, offline and PWA entries are optional and not run, and they build from the pinned source rather than the archive |

`adventures`, the one required `source-pin` entry, proves the engine's source at the candidate
inside a host on Postgres; it installs no archive, so it proves no resolution claim.

The guards themselves are `src/engine/scripts/verify-release.mjs`, unit-tested alongside the
engine, so they can be run and fixed without pushing a tag. That matters: the previous inline
shell version could only execute by doing the one thing a release-readiness check must not do.
Two of its behaviours were wrong until the guards moved here — `npm publish` re-packed instead
of publishing the inspected archive, and a failing `npm view` was read as "this version is
free" when an unauthenticated, forbidden or unreachable registry fails identically.

> **On visibility.** The package is deliberately public. The repository and its companion
> consumers are public, so private package visibility would add authentication without adding a
> meaningful boundary.

Companion projects consume it by registry from a tarball built and published in
`release-engine-package.yml`, not by source-tree `file:` links — a `file:` link resolves
through `src/` and would pass while `exports`, `files` and the declaration emit were all still
broken. The package has three declaration-bearing ESM entry points: the root, defined at
`src/engine/src/index.ts` and reached through `exports["."]`, and `./authoring`, defined at
`src/engine/src/authoring.ts`, and `./conformance`, defined at `src/engine/src/conformance.ts`,
which a host calls to check its `SessionPersistence` adapter. Deep paths into `dist/` are deliberately unresolvable rather
than merely discouraged.

Consume it with:

```bash
npm config set @the-running-dev:registry https://npm.pkg.github.com
npm install @the-running-dev/game-engine@0.15.0
```

Pin the exact version rather than a range. The whole point of the boundary is that a companion
records which engine it was proven against.

The engine repository's release workflow publishes with `GITHUB_TOKEN` and stores no
credential. A consumer needs no token while the package is public; if it is made private
(see the visibility note above), companion workflows will need a repository-scoped token with
package read permission.

### The `game-engine` Command

`game-engine check --campaign <file> [--campaign <file> ...] [--data <dir>] [--require-complete]`
checks campaign files without serving them. It writes one JSON report to stdout, with every
file's findings and, for each story-graph campaign, which endings and choice requirements a
search can reach. It writes no file.

- `ok` means no errors and nothing found unreachable.
- `complete` is false when some verdicts are unproven. A search has its own limits, and one run
  has an overall limit that campaigns draw on in id order. `--require-complete` turns this into
  exit 9.
- `--data` also says whether `mcp` would accept that data folder with these files: the saves and
  published campaign versions in it must still agree with them. It does not test whether a
  running server holds the folder.
- Exit 0 passes, 2 is a bad command line, 5 a file with an error, 3 a refused data folder, 6
  refused save or epoch evidence, 7 `--data` on a platform `mcp` does not serve, and 8 a
  reachability failure.

`game-engine check-mcp` is the same checker as a stdio MCP server, for an agent with no shell.
Its two tools are `check_campaign`, which takes the campaign documents themselves, and
`get_campaign_schema`. It takes no argument and writes nothing. The full contract is
[04 — Core §13.5 to §13.7](../engine/04-core.md).

The package also ships a local stdio MCP server, `game-engine mcp`, reached only through its
`bin`; the three library entries never import it. How a client configures it is in the package
README (`src/engine/README.md`, *Playing a Campaign From an MCP Client*). Two checks hold it to
the archive a consumer installs (S197), and both run in the `engine` CI job on Windows and Linux
(`build/Test-EnginePackage.ps1`) and in the release workflow's validation:

- `verify-release.mjs surface` checks the packed archive: the `game-engine` `bin` and its
  shebang, the vendored campaign schema against its pin, `mcp/tools.json` byte-for-byte against
  the repository's and through its export, and the import graphs of the root, `./authoring` and `./conformance`,
  which must reach no CLI module, MCP SDK or Ajv. Its own fixtures live in
  `scripts/package-surface.test.ts`.
- `consumer-smoke`'s `npm run mcp` (`consumer-smoke/mcp-journey.ts`) drives the installed
  command through the real MCP SDK client from an unrelated working directory. It first runs
  `game-engine check` on the packaged campaign and sends it to `check-mcp`. Then it lists the
  fourteen tools, plays, saves, exits, restarts, loads, branches and deletes a save and a session.

## Where the work is going

[TODO](/docs/engine/todo) breaks the work into ordered units. The MVP, the replay oracle and
the companion consumer boundary above are done — the last of those including its first
published version, which the programme tracked as a separate fact from the boundary being
merged. All three kinds — `story-graph`, `simulation` and `world-graph` — are implemented, and
`0.18.0` carries the whole of Hollow Moon's journey, through the Wick Coast to the Widowlight
Beacon, as a story-graph campaign. `0.19.0` ships the `game-engine` command, which serves the MCP
tools over stdio from a local data directory. `0.19.1`, `0.19.2`, `0.19.3` and `0.19.4` are patches on it, `0.19.5` adds the `./conformance` subpath, and `0.19.6` adds `bindings` to a scene body. `0.20.0` adds session deletion. `0.21.0` adds the campaign check commands. No milestone is scheduled after `0.21.0` yet.

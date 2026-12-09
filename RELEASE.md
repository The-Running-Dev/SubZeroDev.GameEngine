# Release Checklist — `@the-running-dev/game-engine@0.16.0`

This is the `0.16.0` release checklist. It records what was verified, on exactly which commit
and exactly which archive, and what a release owner must do to publish — **as a separate,
explicit action that nothing in this repository performs.**

> **Publication requires a separate explicit user action.** This checklist prepares and verifies
> a candidate. It does not publish the package, push the `v0.16.0` tag, create a GitHub release,
> deploy the site, change DNS, or release anything in a companion repository. None of those
> happened while this checklist was produced.
>
> **The owner instructed "Publish 0.16.0" on 2026-12-04.** That instruction authorizes the steps
> in [§6](#6-publication--the-separate-explicit-action) for `0.16.0` and no other version.
>
> **`0.16.0` was published on 2026-12-04** by that separate action; see §6 for what was done and
> §7 for what was verified after publication.

`0.16.0` supersedes nothing. It is the next candidate after the published `0.15.0`, and the same
build Hollow Moon's Windows pilot pins ([§11](#11-the-hollow-moon-pilot-candidate--0160-s183)).
The decisions that shaped what it carries are in `design/90-decisions.md`, 2026-12-04 (S183). The
host evidence it must carry follows the rules `0.12.0` used, from the same file, 2026-10-25.

Readiness status, and the wording that authorizes publication, is in
[§8 Authorization](#8-authorization). Read that before acting on anything below it.

---

## 1. Candidate identity

| | |
|---|---|
| Package | `@the-running-dev/game-engine` |
| Version | `0.16.0` |
| Required tag | `v0.16.0` (the guard rejects any other tag against this manifest) |
| Candidate commit | `68b8acb5e047b778bae3054805a23d2c3b9958ab` (see §1.1) |
| Candidate `src/engine` tree | `502544344f6c4dd7595a806548289a60f2a4690c` |
| Archive | `the-running-dev-game-engine-0.16.0.tgz` |
| Archive SHA-256 | `6ae69e3e522161602fb3d84f6da469710d66775a17d19c2cfe49e4671cebda79` |
| Baseline for compatibility | tag `v0.15.0` |
| Registry | `https://npm.pkg.github.com` (GitHub Packages) |
| Intended visibility | public — the decision is in `design/90-decisions.md` §2 and is **not** reopened here |

**The candidate is a merged slice, not a release-only commit.** Earlier candidates were a version
bump on a branch of their own. `0.16.0` was cut by S183
([#722](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/722)), which moved the
version and added the `campaigns/hollow-moon.campaign.json` file, its export and its `files`
entry, so the pilot could pin it. It is on `main` as the squash of #722; no candidate branch has
to be kept for the tag.

**Why the candidate identity is recorded by a later commit.** A candidate is a committed tree. Its
SHA cannot be written into a file that is part of the same commit, and its archive digest cannot
be computed before that commit exists. The evidence commit that follows records them and changes
nothing the archive contains: the archive holds `dist/`, `campaigns/`, `package.json` and
`README.md` from `src/engine/` only, and the evidence branch's `src/engine` tree equals the
candidate's. The digest in §1.1 is the check on that claim — re-pack and compare rather than
trusting this paragraph.

### 1.1 Recorded candidate

<!-- candidate:start -->
| | |
|---|---|
| Candidate commit | `68b8acb5e047b778bae3054805a23d2c3b9958ab` |
| Candidate committed | 2026-12-04T15:12:36+02:00 |
| Archive | `the-running-dev-game-engine-0.16.0.tgz` |
| Archive SHA-256 | `6ae69e3e522161602fb3d84f6da469710d66775a17d19c2cfe49e4671cebda79` |
| Archive entries | 385 |
| Node / npm | Node v26.12.1, npm 11.7.0 |

The validation run on CI ([47341563423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423))
packed the candidate independently on Linux under Node 24 and recorded the **same** digest as a
local Windows pack under Node 26.12.1. The package declares `engines.node >= 24`, so both satisfy
it; the difference is recorded rather than glossed.
<!-- candidate:end -->

The full per-gate record — command, exit code, duration, digest, evidence link, and every row
that did not run and why — is `.claude/release-candidate-0.16.0.json`. The `0.15.0` record and
the records before it are history and are not evidence for this candidate.

## 2. Registry access, checked read-only

The access mechanism is a GitHub token with `read:packages` (to check availability) and
`write:packages` (to publish). The release workflow uses `secrets.GITHUB_TOKEN`, granted
`packages: write` only in its separate `publish` job (S152); **no credential was chosen, created
or entered while producing this checklist**, and the check below is read-only.

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.16.0
```

Result on the candidate: **`OK registry`** in the validation run on CI
([47341563423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423)),
where the workflow's own token reads the scoped registry. Locally the check **could not be
evaluated** — exit 2, with no credential in the environment — and it is recorded as unevaluated,
not as a pass.

The same guard **rejects** an already-published version, which is what makes the positive answer
worth anything:

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.15.0
# REJECTED registry — @the-running-dev/game-engine@0.15.0 is already published … (exit 1)
```

An absent credential, a 401, a 403 or an unreachable registry all exit **2** — "could not be
evaluated" — and never `publishable`. A failing availability check is not proof that publication
is possible, and this guard will not let it read as one.

**The registry is level with the last tag.** `0.16.0` was published on 2026-12-04 by
[run 47361752446](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47361752446)
(attempt 3, §6) and is the latest published version.

## 3. Non-publishing validation commands

Every command here is non-publishing. `npm publish` is not reachable from any of them.

```bash
# the guards, individually
node src/engine/scripts/verify-release.mjs mode --event workflow_dispatch --ref refs/heads/main --input-tag v0.16.0
node src/engine/scripts/verify-release.mjs tag --tag v0.16.0
node src/engine/scripts/verify-release.mjs clean
node src/engine/scripts/verify-release.mjs archive --archive src/engine/<tarball> --expect <sha256>
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.16.0
```

`archive --expect` takes the archive's SHA-256 digest, not the candidate's commit SHA. Passing
the commit SHA is rejected, which is the guard working.

```bash
# the guards, as the release workflow runs them, with the negatives, publishing nothing
gh workflow run release-engine-package.yml --ref release/0.16.0-evidence -f tag=v0.16.0
```

The same validation path also runs automatically on any pull request touching
`src/engine/package.json`, `src/engine/package-lock.json`, the guards, or the workflow. Mode is
derived from the trigger, not from an input: only a real `refs/tags/v*` push returns `publish`.

## 4. Gate evidence

`.claude/release-candidate-0.16.0.json` is the record. Every row carries its command, exit code,
duration, artifact digest and evidence link. Rows that did not run say so and name why; an
unavailable check is never rendered as a pass.

The one archive in §1.1 is the archive every archive consumer used. Source-only checks and
submodule consumers identify the same candidate SHA.

## 5. Release-note source

The changelog is generated from `main`'s merge history into `docs/docs/engine/CHANGELOG.md` by the
docs workflow's `changelog` input (GitHub-ActionTemplates `actions/changelog`). There is no
hand-maintained changelog and this checklist does not start one.

The immutable release-note source for `0.16.0` is the commit range — 79 commits, S142 to S185:

```bash
git log --oneline v0.15.0..68b8acb5e047b778bae3054805a23d2c3b9958ab
```

The range opens with `0.15.0`'s own evidence and publication commits (#636, #637), which landed
on `main` after the tag, and ends with the candidate commit itself. Use the generated changelog
entries in that range as the release notes. Do not retype them.

## 6. Publication — the separate explicit action

**Done on 2026-12-04**, on the owner's explicit instruction recorded in §8, in this order:

1. [#724](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/724), the evidence pull
   request, merged as `9a67c39`. Its `src/engine` tree equals the candidate's.
2. Tag `v0.16.0` (lightweight) pushed at `9a67c39`. It has not moved since.
3. Publish run
   [47361752446](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47361752446)
   published on its third attempt:
   - **Attempt 1** failed the `adventures` entry: its source pin `bbd3e0b` could not be checked
     out. Adventures #143 had been squash-merged as `dcb9d9a` at 15:07Z, before the tag — step 9's
     order was not kept — and its branch deleted, so no ref reached the pinned commit. The branch
     `engine-0.16.0-candidate` was recreated in Adventures at `bbd3e0b`.
   - **Attempt 2** passed `adventures`, but the verdict still failed: it downloads every
     `consumer-result-*` artifact into one directory, and attempt 1's failed
     `consumer-result-adventures` overwrote the passing one. With the owner's approval that stale
     artifact (15854297523) was deleted. A re-run no longer needs that: each consumer job now names
     its result by its attempt, and the verdict lets the latest attempt for each entry decide it.
     The `service-contract` job's pair negative is named and read the same way.
   - **Attempt 3** succeeded in every job. The `publish` job re-verified the archive digest
     `6ae69e3e…cebda79`, and npm reported shasum `c3943d1f9984accca5304640bc9b56d56b0713ef` and
     `+ @the-running-dev/game-engine@0.16.0` at 15:53:42Z.
4. GitHub release [v0.16.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.16.0)
   created against the tag, with notes generated since `v0.15.0`.

The steps as written, for the next release. Two files carry the consumer proof: **`release/consumer-matrix.json` is the
identity record** — the version, the candidate, its archive digest and each consumer's revision —
and **`release/results/consumer-matrix-<version>.json` is the evidence**, the retained verdict of
the run that passed against it.

1. Confirm §8 says readiness is authorized, and that the candidate SHA in §1.1 is still the
   commit you intend to publish. If `src/engine` has changed on `main` since, **re-verify**; the
   authorization names a SHA, not a branch.
2. **Owners prepare candidate revisions.** Each companion's owner bumps the engine pin and its
   declared `engineVersion` in that repository's own pull request, where any changed golden
   transcript is reviewed as a semantic diff. The record names those commits; nothing here
   writes to a companion repository.
3. **The first validation run produces the digest.** Dispatch the release workflow on the
   branch that will carry the record. While the record does not name this version it reports
   `not-prepared` and still passes, and its summary carries the archive digest:
   ```bash
   gh workflow run release-engine-package.yml --ref <evidence branch> -f tag=v<version>
   ```
4. **The record is completed in the evidence commit.** Set `release/consumer-matrix.json`'s
   `version`, `candidate` (full SHA), `archiveSha256` and each consumer's `commit`, and commit it
   on the evidence branch. Its own check:
   ```bash
   node src/engine/scripts/verify-release.mjs matrix --record release/consumer-matrix.json \
     --mode validate --tag v<version> --digest <archive digest> --tagged HEAD --root .
   # state=prepared and publish=would-proceed, or each reason it would refuse
   ```
5. **A second validation run passes the matrix.** Dispatch again at the evidence commit. Every
   required entry and the pair negative must pass and the verdict must be `passed`. Retain the
   run's `consumer-matrix` artifact, with the run's identity, as
   `release/results/consumer-matrix-<version>.json` in the same evidence pull request. A failed
   entry goes back to step 2 for that consumer, never to a hand-gathered substitute. The
   engine's own `consumer-smoke` entry passes here only because the evidence commit's
   `src/engine` tree is the candidate's, so the run packs the record's archive. A publish run
   that installed any other archive fails that entry; a validation run between releases, when
   `src/engine` has moved on, reports it as one a publish would refuse and passes (S175).
6. **Check that every pinned revision is reachable, then push the tag** at **the commit that
   carries the prepared record**, not at the candidate. A consumer job clones its repository with
   no credential and checks the pinned commit out, so a commit no branch or tag reaches cannot be
   built — `0.16.0`'s first publish attempt failed exactly so. From the evidence commit, with
   nothing but network access:
   ```bash
   node src/engine/scripts/verify-release.mjs pins --record release/consumer-matrix.json --mode publish
   # exit 0 and unreachable=0; each pin.<entry> line names the refs that hold it.
   # A line ending "(branches only: …)" is held by a branch a merge may delete: see below.
   ```
   The release workflow's `release` job runs the same guard, and a publish run refuses there
   before any consumer job starts. The
   tagged commit's own `src/engine` tree must equal the candidate's: the publish run compares
   `git rev-parse <tagged>:src/engine` with `git rev-parse <candidate>:src/engine` and refuses
   on any difference. The candidate commit must still be fetchable when the tag is pushed.
   ```bash
   git tag v<version> <commit carrying the record>
   git push origin v<version>
   ```
7. `release-engine-package.yml` runs in `publish` mode. The `release` job, holding
   `packages: read` only, re-runs every guard, refuses unless the record names this version, this
   archive's digest and a candidate with the tagged `src/engine` tree, and uploads the inspected
   archive with its digest. Each required entry of the record other than the engine's own then
   runs in its own `consumers` job, with `contents: read` and no secret, at the revision the record
   pins and only if that revision vendors this archive (S153). A `source-pin` entry — Adventures —
   instead runs only if its `engine` submodule pins the candidate, and builds from that source
   without installing the archive. An entry vendoring ServiceContract also runs only if that
   tarball is the version at the record's `service-contract` revision and declares this engine
   version. What an entry needs beyond Node — PostgreSQL, Keycloak, the .NET edge — its hooks in
   `src/engine/scripts/consumers/` bring up and take down (S154). The `service-contract` job also
   runs the incompatible-pair negative: a copy of ServiceContract declaring another engine version
   must refuse to build with `EngineVersionMismatch`. The engine's own `consumer-smoke` entry binds
   by digest like every other archive entry: the `release` job's Consumer stage hashes the exact
   file it hands to `npm install`, before installing it, and publishes that SHA-256 as the job's
   `installed` output, and the entry passes only when the job succeeded and that digest is the
   record's `archiveSha256` (S175). The `consumer-matrix` job turns the
   results into one verdict — its summary table and the `consumer-matrix` artifact — and fails on
   a failed or missing required entry, or on a pair negative that did not pass while the record is
   prepared. The `publish` job needs that verdict; it is the only one
   holding `packages: write`, never packs, downloads the archive, re-verifies its digest,
   re-checks the record, and publishes **that archive** (`npm publish <tarball>`).
8. Create the GitHub release against the tag, with the §5 notes.
9. Merge the Adventures pull request that pins the engine submodule to the candidate. It is held
   until the tag exists so that Adventures never pins an engine commit no tag names. For `0.16.0`
   that is [SubZeroDev.Adventures#143](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/143).

**Pinned revisions stay reachable.** Every commit the record pins — the candidate and each required
entry's — must stay reachable from a branch or tag of its repository from the evidence commit
(step 4) until **30 days after the publish run that succeeds**. Thirty days is how long GitHub lets a
run be re-run, and a re-run checks every pin out again; §7's recovery needs the same. A pull-request
branch does not qualify on its own: a squash merge rewrites its commits and deleting the branch
leaves the pin unreachable. A source pin's owner therefore keeps a named ref at the pinned commit
for that window — for `0.16.0`, Adventures' branch `engine-0.16.0-candidate` at `bbd3e0b`, recreated
after attempt 1. Keep it until 2027-01-03 (the publish run finished on 2026-12-04). The `pins`
check names a pin held by branches only, so a fragile hold is visible before it is lost. Nothing
here writes to a companion repository; the ref is its owner's to push and to delete.

**Step 3 for `0.16.0`.** The digest came from validation run
[47341563423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423),
dispatched on `main` at the candidate itself for S183. The evidence branch's `src/engine` tree is
the candidate's, so a dispatch there packs the same bytes; it was not repeated.

**Steps 4 and 5 for `0.16.0`.** The record was completed at `aa90ff0`, where its check reported
`state=prepared` and `publish=would-proceed`. Validation run
[47358096684](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47358096684)
at that commit concluded success with verdict `passed`: all five required entries and the pair
negative passed, `consumer-smoke` installed the record's digest, and the four optional entries were
not run, as their details record. Its artifact is
[`release/results/consumer-matrix-0.16.0.json`](release/results/consumer-matrix-0.16.0.json).

## 7. After publication — verification and recovery

**Verified after publication (2026-12-04):**

- **Registry.** The package's version list shows `0.16.0`. The local registry guard (step 1) was
  unevaluated without a package-read token, and `npm pack` from the registry (step 2) needs one
  too, so neither was run; nothing here counts them as passes.
- **Byte identity.** The shasum npm reported on publish, `c3943d1f…0713ef`, is the SHA-1 of the
  §1.1 archive, and the `publish` job verified its SHA-256 `6ae69e3e…cebda79` before uploading it.
- **Isolated install and smoke.** The same archive (SHA-256 `6ae69e3e…cebda79`, 385 entries,
  archive guard OK) installed into a clean directory: `build` exit 0, `smoke` exit 0.
- **Entry points.** `.` (40 exports), `./authoring` (17) and
  `./campaigns/hollow-moon.campaign.json` resolve; deep `dist/` paths and `package.json` are
  refused with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

**Verify (separately executed):**

1. Registry metadata:
   ```bash
   node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.16.0
   # must now REJECT with "already published" (exit 1) — that is the success signal here
   ```
2. Download the published tarball and compare its SHA-256 against §1.1. A different digest means
   something other than the approved artifact was published; stop and investigate.
   ```bash
   npm pack @the-running-dev/game-engine@0.16.0
   node src/engine/scripts/verify-release.mjs archive --archive <downloaded tarball> --expect <§1.1 digest>
   ```
3. Isolated install and consumer smoke from the registry copy — a clean directory, no workspace
   link, no `file:` specifier:
   ```bash
   npm --prefix consumer-smoke ci
   ENGINE_TARBALL=<downloaded tarball> npm --prefix consumer-smoke run install:engine
   npm --prefix consumer-smoke run build && npm --prefix consumer-smoke run smoke
   ```
4. Confirm the supported entry points resolve from the installed package — `.`, `./authoring`
   and `./campaigns/hollow-moon.campaign.json` — and that no deep `dist/` path resolves.

**Recovery.** The last known-good published version is **`0.15.0`**. Consumer rollback is a
pinned reinstall:

```bash
npm install @the-running-dev/game-engine@0.15.0
```

Companions pin exact versions rather than ranges, so rollback is a one-line change in each
consumer and needs no registry operation.

**Deprecation — and its limits.** `0.16.0` is never overwritten, republished, or reused, and the
`v0.16.0` tag is never moved. **The recovery procedure this checklist promises is consumer-side
rollback to `0.15.0` plus publishing a corrected higher version, full stop** — decided 2026-09-13
(`design/90-decisions.md`). `npm deprecate` and `dist-tag` management are npmjs-registry features
whose GitHub Packages support this repository has never exercised, and npmjs behaviour must not be
assumed. A registry-supported deprecation remains available to test if a real withdrawal is ever
needed; it is not a precondition for this procedure.

## 8. Authorization

**Authorized, and published.** The owner instructed "Publish 0.16.0" on 2026-12-04, and chose to
have the companion pull requests opened first. Publishing was the §6 steps; nothing in this file
performs them. `0.16.0` was published the same day (§6).

The whole matrix was rerun against the candidate in §1.1. Nothing was carried forward from the
`0.15.0` record.

| Gate | Result on the candidate |
|---|---|
| Engine `typecheck`, `lint`, `test` | Fresh clone at the candidate, `npm ci`: typecheck and lint exit 0, the determinism guard silent; test exit 0, 153 files, 3780 passed and 3 skipped of 3783 |
| Compatibility sweep vs `v0.15.0` | `build/Test-CompatibilitySweep.ps1 -BaselineTag v0.15.0` passed end to end in 354 s: replay oracle 3 files, 55 passed and 6 skipped of 61; pack and archive guard, 385 entries at the §1.1 digest; packed consumer install, build and smoke. The first run had 3 failures, each a 5000 ms test timeout while the host was loaded; those 3 files passed alone (130 tests) and the full re-run passed with no change |
| Release guards, local | `clean`, `tag` and `archive` OK; the guard suite passed inside the engine run. `registry`: unevaluated (exit 2) without a package-read token — never counted as a pass |
| Release validation run on CI | [47341563423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423) green at the candidate: guards OK, the §1.1 digest packed on Node 24, consumer smoke and the four consumer jobs passed, registry guard reported `0.16.0` publishable. Publish job skipped. The matrix run at the evidence commit is in §6 step 5 |
| Documentation | `build/Test-Documentation.ps1` passes on the evidence branch. Production Docusaurus build: *docs / Build* on the evidence pull request (`docs.ps1` was not run locally) |
| ServiceContract | [#21](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/21), merged as `47199fc`: regenerated against the candidate archive as contract `0.11.0`, content contract `0.3.0`; 3 test files, 64 of 64 tests pass |
| Platform `game-service` | [#470](https://github.com/The-Running-Dev/SubZeroDev.Platform/pull/470), merged as `8201fc7`: vendors the candidate archive and ServiceContract `0.11.0`; every check on the pull request passed, including `game-service`, `game-service-isolation` and `adventures-proof`. Locally its typecheck passes; the edge-dependent test files could not start the .NET edge (`spawn dotnet ENOENT`) and are unevaluated, not failed |
| Adventures (host evidence) | see below |
| Static host | `dotnet test src/host/SubZeroDev.GameEngine.Host.Tests` at the candidate: 12 of 12. `src/host` is unchanged in the §5 range; the `Dockerfile` changed (the docs stage pins the docs-template image by digest, S159), and its container smoke is `host-image.yml` on the evidence pull request |
| Site | At the candidate: `format:check`, `lint`, `typecheck` exit 0; `test` 20 of 20; `test:browser` 23 of 23; `test:build` exit 0. The §5 range moves the site's engine lockfile entry and its roadmap data |
| GameOfLife | Scratch clone at `0b2c99c`, its engine submodule set to the candidate: typecheck clean; 4 files, 77 of 77 tests; `export:content` and `check:clean` pass; `Test-SpecSet` Valid with 0 findings and 8 references unresolvable from that repository. GameOfLife pins its own engine submodule; this checks the candidate, it does not move that pin |

**Adventures host evidence**, bound as `design/90-decisions.md` (2026-10-25) requires, on
[SubZeroDev.Adventures#143](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/143):

| | |
|---|---|
| Engine SHA | `68b8acb5e047b778bae3054805a23d2c3b9958ab` |
| Archive digest | `6ae69e3e522161602fb3d84f6da469710d66775a17d19c2cfe49e4671cebda79` |
| Adventures commit | `bbd3e0b4c71f4f7091f32bda8cbb3f3951b08ec8` |
| Content snapshot | `public/campaigns` tree `44ee7c5ae82bb5a187c4f5b9eee5c539612e55ae`, 12 entries. The manifest digest was not recomputed |
| CI run | [47354121002](https://github.com/The-Running-Dev/SubZeroDev.Adventures/actions/runs/47354121002) |

On `postgres:17`, the `server` job ran 33 files and **428 tests, all passed, none skipped**. Every
DB-gated suite in Adventures is declared `databaseUrl ? describe : describe.skip`, so a skip would
appear in that count; there is none. The `offline-e2e` and `compose` jobs passed, and every other
check on the pull request passed or was skipped by design. That pull request was to be held until
the `v0.16.0` tag existed (§6 step 9); it merged before the tag, as §6 records.

**Compatibility with `0.15.0`.** For code that plays the engine, `0.16.0` is a compatible
superset: the sweep's replay oracle and the packed consumer pass, and `formatVersion` stays 2. A
host sees these changes, each recorded in `design/90-decisions.md`:

- `SessionStoreErrorCode` gains `history_not_replayable` (S170): a stored session whose log no
  longer replays cannot be branched. A host that switches exhaustively on the union must handle
  it; ServiceContract maps it to `409`.
- A stored session record may carry optional `checkpoints`. An adapter may drop them; Platform's
  store does, and its conformance allowlist now admits the key.
- The host-result channel: `reportResult` and its awaits (S184, S185), accepted once even when the
  host retries.
- Story-graph content gains choice `params`, the `set_param` consequence, `awaits` on a choice
  node and the `branch` node (S178, S179). All are optional or new variants: every `0.15.0`
  document is still valid.
- The session event tap (S174).
- A new package subpath, `./campaigns/hollow-moon.campaign.json` (S183).
- `getStrings` grows from 263 to 278 keys. Additive: none removed, none changed.

The last one is what Platform's golden transcript caught, as at every release: entry 4
(`get-strings`) gains the 15 keys and nothing else. Its previous-release guard moved to `0.16.0`;
the previous-release fixture itself stays at the G2-shape adapter.

## 9. History

`0.16.0` was qualified at `68b8acb`, tagged at `9a67c39`, published on 2026-12-04 and released as
[v0.16.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.16.0). Its
record is `.claude/release-candidate-0.16.0.json`.

`0.15.0` was qualified at `b7517d8`, published on 2026-11-26 and released as
[v0.15.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.15.0). Its
checklist, with its publication record, is this file at `2bd7063`, and its record is
`.claude/release-candidate-0.15.0.json`. `0.14.0`'s checklist is this file at `5c453f9`,
`0.13.0`'s at `665a53c`, and `0.12.0`'s, including the three deliberate breaks against `0.10.0`,
at `9a8a54a`. None of it is evidence for `0.16.0`; every row was rerun.

## 10. Scope fence

Anything that changes `src/engine` before `0.16.0` publishes invalidates the candidate in §1.1:
the tree being published is then no longer the tree verified here, and the whole matrix reruns
against a new candidate. Work after S185 is post-`0.16.0` scope for exactly this reason.

## 11. The Hollow Moon pilot candidate — `0.16.0` (S183)

`0.16.0` is also the exact engine build Hollow Moon's Windows pilot pins (HollowMoon #11). Its
pilot record is [`release/hollow-moon-pilot-0.16.0.json`](release/hollow-moon-pilot-0.16.0.json),
written before publication was authorized.

| | |
|---|---|
| Candidate commit | `68b8acb5e047b778bae3054805a23d2c3b9958ab` ([#722](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/722)) |
| Archive | `the-running-dev-game-engine-0.16.0.tgz`, 385 entries |
| Archive SHA-256 | `6ae69e3e522161602fb3d84f6da469710d66775a17d19c2cfe49e4671cebda79` |
| Validation run | [47341563423](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423), validation mode, publish job skipped |
| Campaign | `hollow-moon` 1.1.0, `sha-256:3ca93da2…6cdee` |
| Hollow Moon revisions | three checked, all match; listed in the record |

This release publishes that candidate: §1.1 names the same commit and digest. The pilot record says
the committed consumer matrix was not prepared; this release prepares it. The published archive's
SHA-256 matches the pilot record's; the comparison is
[`release/hollow-moon-pilot-0.16.0-publication.json`](release/hollow-moon-pilot-0.16.0-publication.json),
beside the record, not over it.

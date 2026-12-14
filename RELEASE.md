# Release Checklist — `@the-running-dev/game-engine@0.19.1`

This is the `0.19.1` release checklist. It records what was verified, on exactly which commit
and exactly which archive, and what a release owner must do to publish — **as a separate,
explicit action that nothing in this repository performs.**

> **Publication requires a separate explicit user action.** This checklist prepares and verifies
> a candidate. It does not publish the package, push the `v0.19.1` tag, create a GitHub release,
> deploy the site, change DNS, or release anything in a companion repository.
>
> **The owner instructed "cut a release with the fix" on 2026-12-14.** That instruction authorizes
> the steps in [§6](#6-publication--the-separate-explicit-action) for `0.19.1` and no other
> version.
>
> **`0.19.1` was published on 2026-12-14** by run [49411363631](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49411363631)
> from tag `v0.19.1` at `14063ab`, and released as
> [v0.19.1](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.1).

`0.19.1` supersedes nothing. It is a patch on the published `0.19.0`, with two fixes: a
`world-graph` guest with no reachable exit no longer makes `advance_ticks` throw (#781,
issue #780), and on Windows a local MCP client that never reads no longer keeps the released
owner process alive (#775).

Readiness status, and the wording that authorizes publication, is in
[§8 Authorization](#8-authorization). Read that before acting on anything below it.

---

## 1. Candidate identity

| | |
|---|---|
| Package | `@the-running-dev/game-engine` |
| Version | `0.19.1` |
| Required tag | `v0.19.1` (the guard rejects any other tag against this manifest) |
| Candidate commit | `5bd80d0a24689c3fd6f5d043edfa60a0ea796657` (see §1.1) |
| Candidate `src/engine` tree | `f4fdbf38c135af7e3747a9b1db8887c685f18616` |
| Archive | `the-running-dev-game-engine-0.19.1.tgz` |
| Archive SHA-256 | `32fded2cd3b06f27b3970c5c1cd29ca70cbaeb23276c93c5d0bfb2ab7db8acc1` |
| Baseline for compatibility | tag `v0.19.0` |
| Registry | `https://npm.pkg.github.com` (GitHub Packages) |
| Intended visibility | public — the decision is in `design/90-decisions.md` §2 and is **not** reopened here |

**The candidate is a version bump on `main`.** `0.19.1` was cut by
[#782](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/782), which moved the package version and its lockfile
from `0.19.0` and nothing else in `src/engine`. It is on `main` as the squash of #782.

**Why the candidate identity is recorded by a later commit.** A candidate is a committed tree. Its
SHA cannot be written into a file that is part of the same commit, and its archive digest cannot
be computed before that commit exists. The evidence commit that follows records them and changes
nothing the archive contains: the archive holds `dist/`, `campaigns/`, `mcp/`, `schemas/`,
`package.json` and `README.md` from `src/engine/` only, and the evidence branch's `src/engine`
tree equals the candidate's. The digest in §1.1 is the check on that claim — re-pack and compare
rather than trusting this paragraph.

### 1.1 Recorded candidate

<!-- candidate:start -->
| | |
|---|---|
| Candidate commit | `5bd80d0a24689c3fd6f5d043edfa60a0ea796657` |
| Candidate committed | 2026-12-14T23:42:13+02:00 |
| Archive | `the-running-dev-game-engine-0.19.1.tgz` |
| Archive SHA-256 | `32fded2cd3b06f27b3970c5c1cd29ca70cbaeb23276c93c5d0bfb2ab7db8acc1` |
| Archive entries | 418 |
| Node / npm | Node v26.12.1, npm 11.7.0 |

The validation run on #782's head
([49398347662](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49398347662)) packed `src/engine` tree
`f4fdbf3`, the candidate's, on Linux under Node 24 and recorded the **same** digest as a local
Windows pack of a fresh clone at the candidate under Node 26.12.1. The package declares
`engines.node >= 24`, so both satisfy it.
<!-- candidate:end -->

The full per-gate record — command, exit code, duration, digest, evidence link, and every row
that did not run and why — is `.claude/release-candidate-0.19.1.json`. The `0.19.0` record and
the records before it are history and are not evidence for this candidate.

## 2. Registry access, checked read-only

The access mechanism is a GitHub token with `read:packages` (to check availability) and
`write:packages` (to publish). The release workflow uses `secrets.GITHUB_TOKEN`, granted
`packages: write` only in its separate `publish` job (S152); **no credential was chosen, created
or entered while producing this checklist**, and the check below is read-only.

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.1
```

Result on the candidate: **`OK registry`** in the validation run on CI
([49398347662](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49398347662)), where the workflow's own
token reads the scoped registry, with state `publishable` for `0.19.1`. Locally the check was
not run: there is no package-read token in the environment.

The same guard **rejects** an already-published version, which is what makes the positive answer
worth anything:

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.0
# REJECTED registry — @the-running-dev/game-engine@0.19.0 is already published … (exit 1)
```

An absent credential, a 401, a 403 or an unreachable registry all exit **2** — "could not be
evaluated" — and never `publishable`. A failing availability check is not proof that publication
is possible, and this guard will not let it read as one.

**The registry is level with the last tag.** `0.19.1` is the latest published version.

## 3. Non-publishing validation commands

Every command here is non-publishing. `npm publish` is not reachable from any of them.

```bash
# the guards, individually
node src/engine/scripts/verify-release.mjs mode --event workflow_dispatch --ref refs/heads/main --input-tag v0.19.1
node src/engine/scripts/verify-release.mjs tag --tag v0.19.1
node src/engine/scripts/verify-release.mjs clean
node src/engine/scripts/verify-release.mjs archive --archive src/engine/<tarball> --expect <sha256>
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.1
```

`archive --expect` takes the archive's SHA-256 digest, not the candidate's commit SHA. Passing
the commit SHA is rejected, which is the guard working.

```bash
# the guards, as the release workflow runs them, with the negatives, publishing nothing
gh workflow run release-engine-package.yml --ref release/0.19.1-evidence -f tag=v0.19.1
```

The same validation path also runs automatically on any pull request touching
`src/engine/package.json`, `src/engine/package-lock.json`, the guards, or the workflow. Mode is
derived from the trigger, not from an input: only a real `refs/tags/v*` push returns `publish`.

## 4. Gate evidence

`.claude/release-candidate-0.19.1.json` is the record. Every row carries its command, exit code,
duration, artifact digest and evidence link. Rows that did not run say so and name why; an
unavailable check is never rendered as a pass.

The one archive in §1.1 is the archive every archive consumer used. Source-only checks and
submodule consumers identify the same candidate SHA.

## 5. Release-note source

The changelog is generated from `main`'s merge history into `docs/docs/engine/CHANGELOG.md` by the
docs workflow's `changelog` input (GitHub-ActionTemplates `actions/changelog`). There is no
hand-maintained changelog and this checklist does not start one.

The immutable release-note source for `0.19.1` is the commit range — 8 commits, from
`0.19.0`'s publication record to the cut:

```bash
git log --oneline v0.19.0..5bd80d0a24689c3fd6f5d043edfa60a0ea796657
```

Use the generated changelog entries in that range as the release notes. Do not retype them.

## 6. Publication — the separate explicit action

**Done for `0.19.1`.** The owner's instruction of 2026-12-14 covered these steps. Tag `v0.19.1`
is at `14063ab`, the squash of the evidence pull request
[#783](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/783), whose `src/engine` tree is the candidate's. Run
[49411363631](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49411363631) succeeded on its first attempt, every
job including the publish. Adventures [#165](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/165) merged after
the tag, and `engine-0.19.1-candidate` was recreated at `4c010ad`.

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
   until the tag exists so that Adventures never pins an engine commit no tag names. For `0.19.1`
   that is [SubZeroDev.Adventures#165](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/165).
   Adventures deletes a merged branch automatically, so recreate the pin branch at the pinned
   commit straight after the merge, as `0.19.0` did.

**Pinned revisions stay reachable.** Every commit the record pins — the candidate and each required
entry's — must stay reachable from a branch or tag of its repository from the evidence commit
(step 4) until **30 days after the publish run that succeeds**. Thirty days is how long GitHub lets a
run be re-run, and a re-run checks every pin out again; §7's recovery needs the same. A pull-request
branch does not qualify on its own: a squash merge rewrites its commits and deleting the branch
leaves the pin unreachable. A source pin's owner therefore keeps a named ref at the pinned commit
for that window — for `0.19.1`, Adventures' branch `engine-0.19.1-candidate` at `4c010ad` stays
until 2027-01-13. `0.19.0`'s branch
`engine-0.19.0-candidate` at `cac81f0` stays until 2027-01-10, `0.18.0`'s branch
`engine-0.18.0-candidate` at `42d55e1` stays until 2027-01-09, `0.17.0`'s branch
`engine-0.17.0-candidate` at `8fddf18` stays until 2027-01-08, and `0.16.0`'s
`engine-0.16.0-candidate` at `bbd3e0b` until 2027-01-03. The `pins`
check names a pin held by branches only, so a fragile hold is visible before it is lost. Nothing
here writes to a companion repository; the ref is its owner's to push and to delete.

**Step 2 for `0.19.1`.** ServiceContract
[#29](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/29) merged as `e8c41c2` (contract `0.16.0`,
declaring engine `0.19.1`); Platform [#497](https://github.com/The-Running-Dev/SubZeroDev.Platform/pull/497) merged as
`4e21094`, vendoring the candidate archive and that contract; Adventures
[#165](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/165) pins the candidate at `4c010ad` and is held for
step 9.

**Step 3 for `0.19.1`.** The digest came from validation run
[49398347662](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49398347662), on #782's head, whose
`src/engine` tree `f4fdbf3` is the candidate's.

**Steps 4 and 5 for `0.19.1`.** The record was completed at `56f4fe0`, where its check
reported `state=prepared` and `publish=would-proceed`. Validation run
[49407750074](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49407750074)
at that commit concluded success with verdict `passed`: all five required entries and the pair
negative passed, `consumer-smoke` installed the record's digest, and the four optional entries
were not run, as their details record. Its artifact is
[`release/results/consumer-matrix-0.19.1.json`](release/results/consumer-matrix-0.19.1.json). The `pins` check in publish
mode reported 6 pins, `unreachable=0`; Adventures' pin is held by the branch
`engine-0.19.1-candidate` only, which is why that branch is kept.

## 7. After publication — verification and recovery

**Verified after publication, 2026-12-14:**

- **Registry.** GitHub Packages lists `0.19.1`, created 2026-12-14T22:51:17Z.
- **Byte identity.** The publish job's npm shasum, `5b508b1ed1ca732da65df2a47dda94a7fe621f99` over
  418 files, is the SHA-1 of the archive with the §1.1 SHA-256.
- **Not run.** The registry copy was not downloaded: there is no package-read token in this
  environment (401). Steps 1 to 4 below were therefore not executed against it. The install,
  smoke, `surface` and `mcp` results in §8 are from the same bytes before publication.

**Verify (separately executed):**

1. Registry metadata:
   ```bash
   node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.1
   # must now REJECT with "already published" (exit 1) — that is the success signal here
   ```
2. Download the published tarball and compare its SHA-256 against §1.1. A different digest means
   something other than the approved artifact was published; stop and investigate.
   ```bash
   npm pack @the-running-dev/game-engine@0.19.1
   node src/engine/scripts/verify-release.mjs archive --archive <downloaded tarball> --expect <§1.1 digest>
   ```
3. Isolated install and consumer smoke from the registry copy — a clean directory, no workspace
   link, no `file:` specifier:
   ```bash
   npm --prefix consumer-smoke ci
   ENGINE_TARBALL=<downloaded tarball> npm --prefix consumer-smoke run install:engine
   npm --prefix consumer-smoke run build && npm --prefix consumer-smoke run smoke
   ```
4. Confirm the supported entry points resolve from the installed package — `.`, `./authoring`,
   `./campaigns/hollow-moon.campaign.json` and `./mcp/tools.json` — and that no deep `dist/` path
   resolves. The command's own check is the `surface` guard on the downloaded archive and
   `consumer-smoke`'s `mcp` journey against the installed `game-engine` command:
   ```bash
   node src/engine/scripts/verify-release.mjs surface --archive <downloaded tarball>
   npm --prefix consumer-smoke run mcp
   ```

**Recovery.** The last known-good published version is **`0.19.0`**. Consumer rollback is a
pinned reinstall:

```bash
npm install @the-running-dev/game-engine@0.19.0
```

Companions pin exact versions rather than ranges, so rollback is a one-line change in each
consumer and needs no registry operation.

**Deprecation — and its limits.** `0.19.1`, once published, is never overwritten, republished, or
reused, and the `v0.19.1` tag is never moved. **The recovery procedure this checklist promises is
consumer-side rollback to `0.19.0` plus publishing a corrected higher version, full stop** — decided 2026-09-13
(`design/90-decisions.md`). `npm deprecate` and `dist-tag` management are npmjs-registry features
whose GitHub Packages support this repository has never exercised, and npmjs behaviour must not be
assumed. A registry-supported deprecation remains available to test if a real withdrawal is ever
needed; it is not a precondition for this procedure.

## 8. Authorization

**Authorized and published.** The owner instructed "cut a release with the fix" on
2026-12-14. Every gate below that ran passed against the candidate in §1.1. Publishing is the §6
steps; nothing in this file performs them.

Nothing was carried forward from the `0.19.0` record.

| Gate | Result on the candidate |
|---|---|
| Engine `typecheck`, `lint`, `test` | Fresh clone at the candidate, `npm ci`, inside the sweep: typecheck and lint exit 0; test exit 0, 162 files, 4091 passed and 5 skipped of 4096 |
| Compatibility sweep vs `v0.19.0` | `build/Test-CompatibilitySweep.ps1 -BaselineTag v0.19.0` passed end to end: replay oracle 3 files, 55 passed and 6 skipped of 61; pack and archive guard, 418 entries at the §1.1 digest; packed consumer install, build and smoke. The scratch clone ran the test step with `--hookTimeout=60000 --testTimeout=30000`, as earlier releases did. `surface` and `consumer-smoke`'s `mcp` journey (13 tools) passed on that archive |
| Release guards, local | `matrix` and `pins` OK. `registry`: not run without a package-read token — never counted as a pass |
| Release validation run on CI | [49398347662](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49398347662) green on #782's head: guards and negatives, the §1.1 digest packed on Node 24, consumer smoke, the companion jobs and the matrix verdict passed against the previous pins, registry guard reported `0.19.1` publishable. The matrix run at the evidence commit is in §6 step 5 |
| Documentation | `build/Test-Documentation.ps1` passes on the evidence branch. Production Docusaurus build: *docs / Build* on the evidence pull request (`docs.ps1` was not run locally) |
| ServiceContract | [#29](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/29), merged as `e8c41c2`: contract `0.16.0`; run [49403607926](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/actions/runs/49403607926), 5 test files, 226 of 226 |
| Platform `game-service` | [#497](https://github.com/The-Running-Dev/SubZeroDev.Platform/pull/497), merged as `4e21094`: vendors the candidate archive and ServiceContract `0.16.0`. CI run [49406302723](https://github.com/The-Running-Dev/SubZeroDev.Platform/actions/runs/49406302723): `game-service` on Postgres, 49 files, 605 of 605, replay byte-identical to the committed golden transcript, which did not change; `game-service-isolation`, 2 files, 54 of 54; every other check passed or was skipped by design |
| Adventures (host evidence) | see below |
| Static host | Not run locally: the package restore needs a package-read token (401). `src/host` and the `Dockerfile` are unchanged in the §5 range |
| Site | On the evidence branch: `format:check`, `lint`, `typecheck` exit 0; `test` 29 of 29; `test:browser` 23 of 23; `test:build` exit 0 |
| GameOfLife | Scratch clone at `0b2c99c`, its engine submodule set to the candidate: typecheck clean; 4 files, 77 of 77 tests; `export:content` and `check:clean` pass; `Test-SpecSet` Valid. The install refreshed its lockfile in the scratch clone only. GameOfLife pins its own engine submodule; this checks the candidate, it does not move that pin |

**Adventures host evidence**, bound as `design/90-decisions.md` (2026-10-25) requires, on
[SubZeroDev.Adventures#165](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/165):

| | |
|---|---|
| Engine SHA | `5bd80d0a24689c3fd6f5d043edfa60a0ea796657` |
| Archive digest | `32fded2cd3b06f27b3970c5c1cd29ca70cbaeb23276c93c5d0bfb2ab7db8acc1` |
| Adventures commit | `4c010ad97af19d1f24be37e055a3bf99a604d352` |
| Content snapshot | `public/campaigns` tree `e06cceacc4b66c2f862b942aa959a55e97d0dd1d`, 14 entries, the same tree as `0.19.0`'s. The manifest digest was not recomputed |
| CI run | [49403765147](https://github.com/The-Running-Dev/SubZeroDev.Adventures/actions/runs/49403765147) |

The `server` job ran 40 files and **499 tests, all passed, none skipped**. The `offline-e2e`
and `compose` jobs passed, and every other check on the pull request passed or was skipped by
design.

**Compatibility with `0.19.0`.** `0.19.1` is a compatible patch: `formatVersion` stays 2, the
bundled campaigns are unchanged, no root or `./authoring` export, signature or `SessionStore`
shape changes, and no reason key is added. What a host sees: a `world-graph` guest whose exits
are all unreachable heads for the first exit instead of `advance_ticks` throwing
(`design/20-contract.md`).

## 9. History

`0.19.0` was qualified at `0716ae7`, tagged at `466ae4d`, published on 2026-12-11 and released as
[v0.19.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.0). Its checklist, with its publication
record, is this file at `75a09fa`, and its record is `.claude/release-candidate-0.19.0.json`.

`0.18.0` was qualified at `ae07024`, tagged at `bdead0a`, published on 2026-12-10 and released as
[v0.18.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.18.0). Its
checklist, with its publication record, is this file at `44ffe9a`, and its record is
`.claude/release-candidate-0.18.0.json`.

`0.17.0` was qualified at `0559f78`, tagged at `1ba92e7`, published on 2026-12-09 and released as
[v0.17.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.17.0). Its
checklist, with its publication record, is this file at `669d6cb`, and its record is
`.claude/release-candidate-0.17.0.json`.

`0.16.0` was qualified at `68b8acb`, tagged at `9a67c39`, published on 2026-12-04 and released as
[v0.16.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.16.0). Its
checklist, with its publication record and its three publish attempts, is this file at `e053c6d`,
and its record is `.claude/release-candidate-0.16.0.json`.

`0.15.0` was qualified at `b7517d8`, published on 2026-11-26 and released as
[v0.15.0](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.15.0). Its
checklist, with its publication record, is this file at `2bd7063`, and its record is
`.claude/release-candidate-0.15.0.json`. `0.14.0`'s checklist is this file at `5c453f9`,
`0.13.0`'s at `665a53c`, and `0.12.0`'s, including the three deliberate breaks against `0.10.0`,
at `9a8a54a`. None of it is evidence for `0.19.1`; every row was rerun.

## 10. Scope fence

`0.19.1` is published, and the candidate in §1.1 is closed. A change to `src/engine` is
post-`0.19.1` scope and needs a new version, a new candidate and its own matrix.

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

`0.16.0` published that candidate, at the same commit and digest. The pilot record says the
committed consumer matrix was not prepared; `0.16.0`'s release prepared it. The published archive's
SHA-256 matches the pilot record's; the comparison is
[`release/hollow-moon-pilot-0.16.0-publication.json`](release/hollow-moon-pilot-0.16.0-publication.json),
beside the record, not over it.

`0.17.0` carried `hollow-moon` `1.2.0` (S188, S189) and `0.18.0`, `0.19.0` and `0.19.1` carry `1.3.0` (S190), not the
pilot's `1.1.0`. The pilot record is history: Hollow Moon adopts a later engine and its campaign
digest in its own pull request, and nothing here writes to it.

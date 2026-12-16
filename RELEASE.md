# Release Checklist — `@the-running-dev/game-engine@0.19.4`

This is the `0.19.4` release checklist. It records what was verified, on exactly which commit
and exactly which archive, and what a release owner must do to publish — **as a separate,
explicit action that nothing in this repository performs.**

> **Publication requires a separate explicit user action.** This checklist prepares and verifies
> a candidate. It does not publish the package, push the `v0.19.4` tag, create a GitHub release,
> deploy the site, change DNS, or release anything in a companion repository.
>
> **The owner instructed "Cut a release with the fix" on 2026-12-16.** That instruction
> authorizes the steps in [§6](#6-publication--the-separate-explicit-action) for `0.19.4` and no
> other version.
>
> **`0.19.4` was published on 2026-12-16** by run [49846509908](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49846509908)
> from tag `v0.19.4` at `b5d9ae1`, and released as
> [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.4).

`0.19.4` supersedes nothing. It is a patch on the published `0.19.3`, with one fix: a branch
of a session starts from what is committed, including what another store instance wrote (S200, #800).

Readiness status, and the wording that authorizes publication, is in
[§8 Authorization](#8-authorization). Read that before acting on anything below it.

---

## 1. Candidate identity

| | |
|---|---|
| Package | `@the-running-dev/game-engine` |
| Version | `0.19.4` |
| Required tag | `v0.19.4` (the guard rejects any other tag against this manifest) |
| Candidate commit | `e7269beaaa4d41131446a0acf68687819cbf5cf8` (see §1.1) |
| Candidate `src/engine` tree | `34d956faa9a15c6815352911de8094d46aa8d092` |
| Archive | `the-running-dev-game-engine-0.19.4.tgz` |
| Archive SHA-256 | `7327f08424498568c72d22c8eeaef1b5bd4d79c628b27ef4a81c73dd84c4a031` |
| Baseline for compatibility | tag `v0.19.3` |
| Registry | `https://npm.pkg.github.com` (GitHub Packages) |
| Intended visibility | public — the decision is in `design/90-decisions.md` §2 and is **not** reopened here |

**The candidate is a version bump on `main`.** `0.19.4` was cut by
[#801](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/801), which moved the package version and its lockfile
from `0.19.3` and nothing else in `src/engine`. It is on `main` as the squash of #801; the fix itself is
[#800](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/800).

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
| Candidate commit | `e7269beaaa4d41131446a0acf68687819cbf5cf8` |
| Candidate committed | 2026-12-16T17:57:15+02:00 |
| Archive | `the-running-dev-game-engine-0.19.4.tgz` |
| Archive SHA-256 | `7327f08424498568c72d22c8eeaef1b5bd4d79c628b27ef4a81c73dd84c4a031` |
| Archive entries | 418 |
| Node / npm | Node v26.12.1, npm 11.7.0 |

The validation run on #801's head
([49837232338](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49837232338)) packed `src/engine` tree
`34d956f`, the candidate's, on Linux under Node 24 and recorded the **same** digest as a local
Windows pack of the candidate under Node 26.12.1. The package declares
`engines.node >= 24`, so both satisfy it.
<!-- candidate:end -->

The full per-gate record — command, exit code, duration, digest, evidence link, and every row
that did not run and why — is `.claude/release-candidate-0.19.4.json`. The `0.19.3` record and
the records before it are history and are not evidence for this candidate.

## 2. Registry access, checked read-only

The access mechanism is a GitHub token with `read:packages` (to check availability) and
`write:packages` (to publish). The release workflow uses `secrets.GITHUB_TOKEN`, granted
`packages: write` only in its separate `publish` job (S152); **no credential was chosen, created
or entered while producing this checklist**, and the check below is read-only.

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.4
```

Result on the candidate: **`OK registry`** in the validation run on CI
([49837232338](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49837232338)), where the workflow's own
token reads the scoped registry, with state `publishable` for `0.19.4`. Locally the check was
not run: there is no package-read token in the environment.

The same guard **rejects** an already-published version, which is what makes the positive answer
worth anything:

```bash
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.3
# REJECTED registry — @the-running-dev/game-engine@0.19.3 is already published … (exit 1)
```

An absent credential, a 401, a 403 or an unreachable registry all exit **2** — "could not be
evaluated" — and never `publishable`. A failing availability check is not proof that publication
is possible, and this guard will not let it read as one.

**The registry is level with the last tag.** `0.19.4` is the latest published version.

## 3. Non-publishing validation commands

Every command here is non-publishing. `npm publish` is not reachable from any of them.

```bash
# the guards, individually
node src/engine/scripts/verify-release.mjs mode --event workflow_dispatch --ref refs/heads/main --input-tag v0.19.4
node src/engine/scripts/verify-release.mjs tag --tag v0.19.4
node src/engine/scripts/verify-release.mjs clean
node src/engine/scripts/verify-release.mjs archive --archive src/engine/<tarball> --expect <sha256>
node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.4
```

`archive --expect` takes the archive's SHA-256 digest, not the candidate's commit SHA. Passing
the commit SHA is rejected, which is the guard working.

```bash
# the guards, as the release workflow runs them, with the negatives, publishing nothing
gh workflow run release-engine-package.yml --ref release/0.19.4-evidence -f tag=v0.19.4
```

The same validation path also runs automatically on any pull request touching
`src/engine/package.json`, `src/engine/package-lock.json`, the guards, or the workflow. Mode is
derived from the trigger, not from an input: only a real `refs/tags/v*` push returns `publish`.

## 4. Gate evidence

`.claude/release-candidate-0.19.4.json` is the record. Every row carries its command, exit code,
duration, artifact digest and evidence link. Rows that did not run say so and name why; an
unavailable check is never rendered as a pass.

The one archive in §1.1 is the archive every archive consumer used. Source-only checks and
submodule consumers identify the same candidate SHA.

## 5. Release-note source

The changelog is generated from `main`'s merge history into `docs/docs/engine/CHANGELOG.md` by the
docs workflow's `changelog` input (GitHub-ActionTemplates `actions/changelog`). There is no
hand-maintained changelog and this checklist does not start one.

The immutable release-note source for `0.19.4` is the commit range — 5 commits, from
`0.19.3`'s publication record to the cut:

```bash
git log --oneline v0.19.3..e7269beaaa4d41131446a0acf68687819cbf5cf8
```

Use the generated changelog entries in that range as the release notes. Do not retype them.

## 6. Publication — the separate explicit action

**Status for `0.19.4`.** The owner's instruction of 2026-12-16 covers these steps. All of them are done: the evidence pull request
[#802](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/pull/802) merged as `b5d9ae1`, the tag and the publish run
are recorded below, and the GitHub release is [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.4).

The steps. Two files carry the consumer proof: **`release/consumer-matrix.json` is the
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
   until the tag exists so that Adventures never pins an engine commit no tag names. For `0.19.4`
   that is [SubZeroDev.Adventures#168](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/168).
   Adventures deletes a merged branch automatically, so recreate the pin branch at the pinned
   commit straight after the merge, as `0.19.0` did.

**Pinned revisions stay reachable.** Every commit the record pins — the candidate and each required
entry's — must stay reachable from a branch or tag of its repository from the evidence commit
(step 4) until **30 days after the publish run that succeeds**. Thirty days is how long GitHub lets a
run be re-run, and a re-run checks every pin out again; §7's recovery needs the same. A pull-request
branch does not qualify on its own: a squash merge rewrites its commits and deleting the branch
leaves the pin unreachable. A source pin's owner therefore keeps a named ref at the pinned commit
for that window — for `0.19.4`, Adventures' branch `engine-0.19.4-candidate` at `6b51fff` stays
until 2027-01-15. `0.19.3`'s branch `engine-0.19.3-candidate` at `05ab318` stays
until 2027-01-15. `0.19.2`'s branch `engine-0.19.2-candidate` at `33e804c` stays
until 2027-01-14. `0.19.1`'s branch
`engine-0.19.1-candidate` at `4c010ad` stays until 2027-01-13. `0.19.0`'s branch
`engine-0.19.0-candidate` at `cac81f0` stays until 2027-01-10, `0.18.0`'s branch
`engine-0.18.0-candidate` at `42d55e1` stays until 2027-01-09, `0.17.0`'s branch
`engine-0.17.0-candidate` at `8fddf18` stays until 2027-01-08, and `0.16.0`'s
`engine-0.16.0-candidate` at `bbd3e0b` until 2027-01-03. The `pins`
check names a pin held by branches only, so a fragile hold is visible before it is lost. Nothing
here writes to a companion repository; the ref is its owner's to push and to delete.

**Step 2 for `0.19.4`.** ServiceContract
[#32](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/32) merged as `7229c60` (contract `0.19.0`,
declaring engine `0.19.4`); Platform [#503](https://github.com/The-Running-Dev/SubZeroDev.Platform/pull/503) merged as
`2f17aa0`, vendoring the candidate archive and that contract; Adventures
[#168](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/168) pins the candidate at `6b51fff` and is held for
step 9.

**Step 3 for `0.19.4`.** The digest came from validation run
[49837232338](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49837232338), on #801's head, whose
`src/engine` tree `34d956f` is the candidate's.

**Steps 4 and 5 for `0.19.4`.** The record was completed at `bd38b1d`, where its check
reported `state=prepared` and `publish=would-proceed`. Validation run
[49842369800](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49842369800)
at that commit concluded success with verdict `passed`: all five required entries and the pair
negative passed and the four optional entries were not run, as their details record. Its artifact is
[`release/results/consumer-matrix-0.19.4.json`](release/results/consumer-matrix-0.19.4.json).

**Steps 6 to 9 for `0.19.4`.** The `pins` check in publish mode exited 0 with `unreachable=0` and
`publish=would-proceed`. `v0.19.4` was tagged at `b5d9ae1`, whose `src/engine` tree is `34d956f`, the
candidate's. The publish run
[49846509908](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49846509908) succeeded: the release
job, all four consumer jobs, the verdict and the publish job passed, and it published 418 files. Adventures
[#168](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/168) merged after the tag, and its pin branch
`engine-0.19.4-candidate` was recreated at `6b51fff`; the `pins` check now names it as the only holder of that pin.

## 7. After publication — verification and recovery

**Verified after publication:**

- **Registry copy.** The `Verify Published Package` workflow
  ([49848937124](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49848937124)) downloaded
  `@the-running-dev/game-engine@0.19.4` from GitHub Packages with the run token and matched its SHA-256 to §1.1 and its
  SHA-1 to the publish job. It then passed the `surface` guard and the `consumer-smoke` install, build, `smoke` and
  `mcp` steps from that copy (steps 2 to 4 below). Step 1, the registry-metadata guard, was not run in it.

**Verify (separately executed):**

1. Registry metadata:
   ```bash
   node src/engine/scripts/verify-release.mjs registry --package @the-running-dev/game-engine --version 0.19.4
   # must now REJECT with "already published" (exit 1) — that is the success signal here
   ```
2. Download the published tarball and compare its SHA-256 against §1.1. A different digest means
   something other than the approved artifact was published; stop and investigate.
   ```bash
   npm pack @the-running-dev/game-engine@0.19.4
   node src/engine/scripts/verify-release.mjs archive --archive <downloaded tarball> --expect <§1.1 digest>
   ```
3. Isolated install and consumer smoke from the registry copy — a clean directory, no workspace
   link, no `file:` specifier:
   ```bash
   npm --prefix consumer-smoke ci
   ENGINE_TARBALL=<downloaded tarball> npm --prefix consumer-smoke run install:engine
   npm --prefix consumer-smoke run build && npm --prefix consumer-smoke run smoke
   ```
4. Confirm the supported entry points resolve from the installed package — `.`, `./authoring`, `./conformance`,
   `./campaigns/hollow-moon.campaign.json` and `./mcp/tools.json` — and that no deep `dist/` path
   resolves. The command's own check is the `surface` guard on the downloaded archive and
   `consumer-smoke`'s `mcp` journey against the installed `game-engine` command:
   ```bash
   node src/engine/scripts/verify-release.mjs surface --archive <downloaded tarball>
   npm --prefix consumer-smoke run mcp
   ```

**Recovery.** The last known-good published version is **`0.19.3`**. Consumer rollback is a
pinned reinstall:

```bash
npm install @the-running-dev/game-engine@0.19.3
```

Companions pin exact versions rather than ranges, so rollback is a one-line change in each
consumer and needs no registry operation.

**Deprecation — and its limits.** `0.19.4`, once published, is never overwritten, republished, or
reused, and the `v0.19.4` tag is never moved. **The recovery procedure this checklist promises is
consumer-side rollback to `0.19.3` plus publishing a corrected higher version, full stop** — decided 2026-09-13
(`design/90-decisions.md`). `npm deprecate` and `dist-tag` management are npmjs-registry features
whose GitHub Packages support this repository has never exercised, and npmjs behaviour must not be
assumed. A registry-supported deprecation remains available to test if a real withdrawal is ever
needed; it is not a precondition for this procedure.

## 8. Authorization

**Authorized.** The owner instructed "Cut a release with the fix" on 2026-12-16. Every gate below that ran
passed against the candidate in §1.1. Publishing is the §6 steps; nothing in this file performs them.

Nothing was carried forward from the `0.19.3` record.

| Gate | Result on the candidate |
|---|---|
| Engine `typecheck`, `lint`, `test` | Fresh clone at the candidate, `npm ci`, inside the sweep: typecheck and lint exit 0; test exit 0, 162 files, 4106 passed and 5 skipped of 4111 |
| Compatibility sweep vs `v0.19.3` | `build/Test-CompatibilitySweep.ps1 -BaselineTag v0.19.3` passed end to end on its first run, with no timeout override: replay oracle 3 files, 55 passed and 6 skipped of 61; pack and archive guard, 418 entries at the §1.1 digest; packed consumer install, build and smoke. `surface` and `consumer-smoke`'s `mcp` journey (13 tools) passed on that archive |
| Release guards, local | `matrix` and `pins` OK. `registry`: not run without a package-read token — never counted as a pass |
| Release validation run on CI | [49837232338](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49837232338) green on #801's head: the §1.1 digest packed on Node 24, registry guard reported `0.19.4` publishable. The matrix run at the evidence commit is in §6 step 5 |
| Documentation | `build/Test-Documentation.ps1` passed on #801; on the evidence branch it runs with the pull request's checks. Production Docusaurus build: *docs / Build* on the evidence pull request (`docs.ps1` was not run locally) |
| ServiceContract | [#32](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/pull/32), merged as `7229c60`: contract `0.19.0`; run [49839574266](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/actions/runs/49839574266), 226 of 226 |
| Platform `game-service` | [#503](https://github.com/The-Running-Dev/SubZeroDev.Platform/pull/503), merged as `2f17aa0`: vendors the candidate archive and ServiceContract `0.19.0`. CI run [49840985127](https://github.com/The-Running-Dev/SubZeroDev.Platform/actions/runs/49840985127): `game-service` on Postgres, 49 files, 605 of 605; `game-service-isolation`, 54 of 54; every other check passed or was skipped by design |
| Adventures (host evidence) | see below |
| Static host | `Platform Static Host Image` run [49850981559](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49850981559) on `main` at `b925ce2`, after `0.19.4` published: it built, ran and smoked the image and published the immutable image, both jobs green. It ran at no archive of its own, so it covers `src/host` and the `Dockerfile` at that commit, not the packed `0.19.4` bytes |
| Site | `site/` changed in the §5 range only by the roadmap text and lockfile version; not re-run locally. *docs / Build* and the site checks run on the evidence pull request |
| GameOfLife | Scratch clone at `6d8627d`, its engine submodule set to the candidate: typecheck clean; 4 files, 77 of 77 tests; `export:content` and `check:clean` pass. `Test-SpecSet` was not run. The install refreshed its lockfile in the scratch clone only. GameOfLife pins its own engine submodule; this checks the candidate, it does not move that pin |

**Adventures host evidence**, bound as `design/90-decisions.md` (2026-10-25) requires, on
[SubZeroDev.Adventures#168](https://github.com/The-Running-Dev/SubZeroDev.Adventures/pull/168):

| | |
|---|---|
| Engine SHA | `e7269beaaa4d41131446a0acf68687819cbf5cf8` |
| Archive digest | `7327f08424498568c72d22c8eeaef1b5bd4d79c628b27ef4a81c73dd84c4a031` |
| Adventures commit | `6b51fffc3591ab9471f99fd26f0259e8d0e8f6e2` |
| Content snapshot | bundled campaigns unchanged since `0.19.3`; the manifest digest was not recomputed |
| CI run | [49839649534](https://github.com/The-Running-Dev/SubZeroDev.Adventures/actions/runs/49839649534) |

The `server` job ran 40 files and **499 tests, all passed, none skipped**. The `offline-e2e`
and `compose` jobs passed, and every other check on the pull request passed or was skipped by
design.

**Compatibility with `0.19.3`.** `0.19.4` is a patch: `formatVersion` stays 2, the bundled
campaigns are unchanged, and no export, signature or `SessionStore` shape changes. What a host
sees: `branchSession` reads its source from the store, so a branch taken through one instance includes
a move another instance committed, and a source that cannot be read is refused with `storage_failure` or
`unknown_session` and nothing is written.

## 9. History

`0.19.3` was qualified at `004d7dd`, tagged at `8fa4016`, published on 2026-12-16 and released as
[v0.19.3](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.3). Its checklist, with its publication
record, is this file at `8a59117`, and its record is `.claude/release-candidate-0.19.3.json`.

`0.19.2` was qualified at `cefcb90`, tagged at `6fa1ee7`, published on 2026-12-15 and released as
[v0.19.2](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.2). Its checklist, with its publication
record, is this file at `7ebc820`, and its record is `.claude/release-candidate-0.19.2.json`.

`0.19.1` was qualified at `5bd80d0`, tagged at `14063ab`, published on 2026-12-14 and released as
[v0.19.1](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/releases/tag/v0.19.1). Its checklist, with its publication
record, is this file at `f848b75`, and its record is `.claude/release-candidate-0.19.1.json`.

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
at `9a8a54a`. None of it is evidence for `0.19.4`; every row was rerun.

## 10. Scope fence

The candidate in §1.1 is closed. A change to `src/engine` is post-`0.19.4` scope and needs a new
version, a new candidate and its own matrix.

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

`0.17.0` carried `hollow-moon` `1.2.0` (S188, S189) and `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`, `0.19.3` and `0.19.4` carry `1.3.0` (S190), not the
pilot's `1.1.0`. The pilot record is history: Hollow Moon adopts a later engine and its campaign
digest in its own pull request, and nothing here writes to it.

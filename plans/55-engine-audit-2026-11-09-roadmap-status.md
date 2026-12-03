# 55 — The 2026-11-09 Engine Audit: Status and Remaining Work

Source: the private Notes brief
`SubZeroDev.GodComplex/2026-11-09-engine-audit-issue-roadmap-brief.md` and its draft set
`2026-11-09-engine-audit-issue-roadmap.md`, both from Notes commit `3d335d1`. The audit ran
against `main` at `c84d6b2` (package 0.14.0). This plan checks the drafts against `main` at
`4650b0c` (after S155) on 2026-12-01.

**Status:** executed through §3 step 4's D10, as of `main` at `96f7509` on 2026-12-03. S156–S168
landed, with the follow-up fixes #682, #683, #686, #688 and #694. Nothing in the engine is owed.
Two items wait on the owner: D13 (choose a consumer, kind and scenario) and D05 (record
budgets). Sections 2 and 3 below are the plan as proposed on 2026-12-01, kept as written.

D01–D13 are the audit's temporary identifiers. None of them was filed as a GitHub issue. #234
(presentation) moved on 2026-12-03 to SubZeroDev.Presentation#1, so this repository has no open
issue.

## 1. Status by draft

| Draft | Priority | Status | Where |
|---|---|---|---|
| D01 Replay gates publication | P1 | **Done** | S143, with three review fixes (decision log, the S143 baseline entry). The baseline is the newest published tag at or below the candidate. A missing baseline exits 2 |
| D02 Wrong-kind migration refused at export | P2 | **Done** | S144 |
| D03 Nested save validation | P1/P2 | **Done** | S145 (world-graph), S146 (simulation). Register: *checked their `kindState` at the top level only*, resolved |
| D04 Registry owns its content | P2 | **Done** | S147. Register: *resolved for the default epoch*. The builders still return the host's objects unfrozen, which was out of scope |
| D05 Operating limits | P2 | **Engine side done; open on the owner** | S148–S151 committed a baseline with `limitsEstablished: false`. The register entry stays open until the first consumer's owner records budgets and a supported configuration, or a bounded failed-target result |
| D06 Profile writes across host instances | P2, conditional | **Done** | S156 (register entry), S157 (the *ProfileStore* contract sentence). The two-instance test belongs in Adventures. See §2.2 |
| D07 Durable content-epoch recovery | P2, conditional | **Engine side done** | S156 updated the register. The three items still unproven are Adventures-owned. See §2.1 |
| D08 Consumer matrix before publication | P2 | **Done** | S152–S155. Register: *Found by the 2026-11-09 engine audit*. Evidence: `release/results/consumer-matrix-0.15.0.json` |
| D09 Documentation claims | P3 | **Done** | #657. Decision log 2026-12-01: two of the three claims were already right; the dependency claim was corrected in three places |
| D10 Capability evidence and next milestone | P2 | **Done** | S161–S168, reconciled in #689. Review follow-ups #682, #683, #686, #688 and #694. See §2.5 |
| D11 Review policy for high-risk changes | P3 | **Done** | S156 (decision log, 2026-12-01 *D11*), S160 (`strict_required_status_checks_policy` on). See §2.4 |
| D12 Pin mutable build inputs | P3 | **Done** | S158 (actions pinned to commits, `.github/dependabot.yml`), S159 (docs base image pinned to a digest). See §2.3 |
| D13 One real gameplay slice | P2, consumer-led | **Waiting on the owner** | No consumer, kind or scenario chosen. See §2.6 |

The audit's proposed first milestone was D01–D04 with D05 measured alongside. That milestone is
complete, and so is D08 after it. `design/30-slices.md` has no live slice after S155.

## 2. Open items

### 2.1 D07 — the engine's register has not caught up with Adventures

**Found.** `90-decisions.md` still says *The durable archive is unspecified* and gives the revisit
trigger "when the first host persists publications across restarts". That trigger has fired.
Plan 54 was executed by 2026-10-30 (Adventures#92–#94, before the audit):

- durable, immutable epochs with a publication manifest;
- digest-verified hydration;
- conflict protection across replicas;
- a decided private-content retention policy (plan 54 §2 D3).

Adventures' `server/src/content/epochs.test.ts` covers:

- hydrating into a fresh process;
- a superseded epoch staying resolvable after a restart;
- a refused key collision;
- a commit refused when another process published first;
- booting on what is current without reading source.

The audit worked from the engine snapshot and did not see this.

**Still unproven, by D07's own criteria:**

- the outcomes for a missing or tampered epoch, at the Adventures boundary;
- a backup restore that brings back both the records and the epochs they name;
- a runbook entry for recovery and startup order.

All three are owned by Adventures.

**Recommendation.** A docs-only engine slice that updates the register entry. It names
Adventures as the first durable host, cites Adventures#92–#94 and the test file, and narrows
what stays open to the three items above, as Adventures-owned. The Adventures work is filed in
Adventures by its owner; nothing here writes there. Reversing this means editing one register
paragraph.

### 2.2 D06 — Adventures merges profile writes by construction, but nothing proves it

**Found.** The engine's `ProfileStore` port is `load` and `save` of a whole profile
(`20-contract.md`, *ProfileStore*). The port says nothing about more than one writer, and the
in-memory store's locks are process-local. Adventures does not overwrite a whole profile:
`server/src/profile-store.ts` writes one row per unlocked achievement with
`on conflict (player_id, campaign_id, achievement_id) do nothing`, inside a transaction holding a
shared campaign lock. Two instances that unlock different achievements therefore both survive.

**Not established:**

- a two-instance test;
- whether ending and terminal records, if Adventures persists them, follow the same
  insert-only rule.

**Recommendation.** Two parts, each a separate decision:

1. **Engine register entry** (docs only). A durable `ProfileStore` with more than one writer must
   merge rather than replace, and Adventures does this by insert-only rows. The trigger to
   revisit is a second durable host.
2. **Contract sentence** in `20-contract.md` beside the *ProfileStore* rules, stating the same
   requirement. This amends the contract, so it needs an explicit approval. The cost of
   declining is that a second host could implement `save` as a replace and still conform.

The two-instance test belongs in Adventures.

### 2.3 D12 — every build input is a mutable reference

**Found.**

- Every `uses:` in all six workflows names a major tag: `actions/*`, `docker/*`,
  `anthropics/claude-code-action@v1`, and the user's own `The-Running-Dev/GitHub-ActionTemplates`
  `@v1` reusable workflows and actions.
- `docs/Dockerfile` defaults `BASE_IMAGE` to `ghcr.io/the-running-dev/docs-template:latest`.
- No Dependabot or Renovate configuration exists.
- `actions/checkout` is at `@v4` in two places and `@v7` in the rest.

**Recommendation.** One build-maintenance slice:

- Pin third-party actions to commit SHAs, each with a `# vX.Y.Z` comment.
- Add `.github/dependabot.yml` for the `github-actions` ecosystem, so the pins are kept current.
  This is configuration, not a package dependency.
- Make the `checkout` versions consistent.

Leave the user's own template repository and the docs base image on tags unless the owner
chooses otherwise. Those are the open decision, because pinning them makes every template
change a pull request here. The slice is proven by green `engine / Result`, `docs / Build`, a
release validation run (the consumer matrix included), and `host-image.yml`.

### 2.4 D11 — the review policy is practised but not recorded

**Found.** Ruleset 19779713 has:

- `required_approving_review_count: 0`;
- `required_review_thread_resolution: true`;
- `strict_required_status_checks_policy: false`;
- `dismiss_stale_reviews_on_push: true`;
- the two required checks, `engine / Result` and `docs / Build`.

In practice:

- the automated Claude review runs on every pull request;
- release and persistence changes have had independent reviews (the review of PR #646 found three
  S143 defects);
- `CLAUDE.md` records zero approvals and manual merging as deliberate.

None of this is in `90-decisions.md`.

**Recommendation.** A decision-log entry, docs only. It records:

- the solo-maintainer constraint;
- the high-risk classes: persistence, replay, the portable format and public API, and release;
- that a high-risk pull request carries a review from a fresh session or a different vendor,
  cited in its *Verified* section;
- that automated review is not counted as independent approval.

Whether to turn on `strict_required_status_checks_policy` (branches must be up to date) is a
settings change and a separate decision. Its cost is a rebase before every merge. Its benefit
is that the required checks prove the merged result, which today they prove only of the branch.

### 2.5 D10 — no next milestone, and no capability view

**Found.**

- The ledger has no live slice.
- The register already carries the 2026-10-17 review's recommendation that D10 restates: a
  capability map separating *implemented*, *exercised by a consumer*, *externally playtested* and
  *planned*, plus a first author journey.

**Recommendation.** This is design-tier work, so it should run through `/agentkit:design`, then
`/agentkit:plan`, in a fresh session, not here. The decision for now is only whether D10 is the
next milestone or waits until D13 exists to link to.

### 2.6 D13 — a played slice needs a consumer to choose it

**Found.** No consumer has chosen a scenario. The candidates are:

- SubZeroDev.GameOfLife (`simulation`), the flagship that has existing content;
- Sun Trap (`world-graph`), which is design only;
- Adventures, which hosts story-graph today.

The audit asks for the least-proven kind, which is `world-graph` or `simulation`. Its gates are
met: D03 and D04 are done, D07 is mostly built in Adventures, and D02 is done.

**Recommendation.** The owner chooses the consumer, kind and bounded scenario. The work lives in
that game's repository. The engine side is limited to recording defects found in play.

### 2.7 D05 — budgets

Nothing is owed by the engine. When the Adventures owner records budgets or a failed-target
result, the engine register entry closes in a docs-only change.

## 3. Proposed order

1. **S156 — register catch-up (D07, D06 part 1, D11 decision record).** Docs only. Three
   register or decision-log entries, with no code and no contract change. This is the cheapest
   step and it removes stale claims.
2. **D06 part 2 — the `ProfileStore` contract sentence**, only if approved. It may ride in S156
   or stand alone.
3. **S157 — pin build inputs (D12).**
4. **D10, then D13** — design-tier and consumer-led, each started in its own session when the
   owner chooses.
5. **D05** closes when the owner records budgets.

Each numbered step is one unit, built to a merged PR before the next starts.

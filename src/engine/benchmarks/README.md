# World-graph full-tick benchmark

This suite measures the real `advanceTicks` entry point, including the complete twenty-system
pipeline, change aggregation and an in-memory event recorder. It builds on the pathfinder
in PR #603; it neither replaces the search nor caches around it. No production code or
package exports change.

From the repository root, with **Node >=24** (the engine's supported runtime):

```bash
npm --prefix src/engine ci
npm --prefix src/engine run bench:world-graph -- --samples 21 --warmups 3 --out ../../artifacts/world-graph-bench.json
```

The output path is relative to `src/engine`, because npm runs scripts in the package directory.
Without `--out`, invoke the script directly for JSON-only stdout (progress goes to stderr):

```bash
cd src/engine
node --import tsx scripts/bench-world-graph.ts --samples 21 --warmups 3
```

A quick check uses `--scenario baseline --samples 2 --warmups 1`. Run `npm --prefix src/engine
test -- scripts/world-graph-bench.test.ts` for correctness checks; they have no elapsed-time
thresholds. Benchmarks are opt-in and are not a performance gate in ordinary CI.

## Scenarios and bounds

`scripts/world-graph-bench-fixture.ts` owns the fixed matrix: map sizes 8, 16, 32 and 64;
seeking-guest counts 4, 8 and 16; two or four service buildings; one or three products per
building; and batches of one, four or eight ticks. Most rows vary one factor around the
16×16 baseline; `combined` varies several. This is a bounded sweep, not a Cartesian product.
Select one row with `--scenario <id>`; the exact parameters are always in the JSON.

The CLI accepts `--samples` (2–31; default 7), `--warmups` (1–5; default 2), `--seed`
(1–128 characters; default `world-graph-bench-v1`), `--scenario` and `--out`. It rejects unknown,
duplicate, missing and invalid arguments before constructing any fixture. Internal fixture
bounds also reject maps above 64, more than 32 guests, eight buildings, four products per
building, four cleaners or sixteen ticks. These are **harness work bounds, not engine support
limits**. They bound work, not wall time on arbitrary machines. There is no adaptive search
for a maximum map size or population.

Fixtures extend the engine-owned reference campaign through its existing source builder.
Every scenario passes the real campaign validator, initial building placement checks,
state-shape validation and referential-integrity checks before timing. Validation warnings
are retained in the result. Seeded PCG streams choose building slots, guest positions and
litter positions; the real production stream factory handles pipeline draws. The typed
runtime guests are explicitly initialized as seeking, with affordable products and long
stays/patience. Two cleaners have reachable litter tasks, exercising staff assignment paths.
Buildings occupy alternating columns in the bottom two rows of slots, leaving entrances
reachable. Terrain is uniformly walkable and products have identical economics. Spawning is
capped at the initial population; objectives, failures, scheduled bankruptcy, ambient random
incidents and product litter are disabled to prevent a batch silently ending or growing.

This isolates guest/building/product scoring and staff path assignment while running every
system. Construction, large incident catalogs, explicit topologies, heterogeneous terrain,
and session-store/network/persistence overhead are not represented. It is not an exhaustive
production-content workload.

## Timing and repeatability

Each sample starts from a fresh clone of the **same seeded initial workload**. Campaign
building/validation, map materialization, cloning and context setup happen before the timer.
One synchronous `advanceTicks` call is timed; output hashing, invariant checks and JSON/file
I/O happen afterward. RNG handles and event buffers are fresh per sample. No forced GC or
heap tuning is applied; runtime pauses remain part of latency. Warm-ups use the same input
and are discarded. A reference execution is also excluded from latency statistics.

The primary `latency` distribution is **whole-call batch latency**, with raw per-sample
processed tick counts. `amortizedMsPerTick` divides batch latency by processed ticks; it is
not the distribution of individual tick latencies. Every measured and warm-up batch must
process exactly the requested ticks, stay unresolved, and match the reference SHA-256 of
canonical state/result/changes/events. An early terminal state is an error, not a shorter
successful sample. Fixture mutation is also checked.

A separate diagnostic pass wraps every existing `WORLD_GRAPH_SYSTEMS` entry through
`runWorldGraphTick`'s injection seam in the existing order. It reports individual tick and
system latencies plus seeking/queued guest and assigned staff counts as the batch evolves.
Those timings include instrumentation overhead and are **not** the primary batch samples.
Its final canonical state, aggregated changes and pipeline events must match the ordinary
batch. Another untimed run splits the batch into single-tick production actions and checks
canonical final-state parity; batch event boundaries and change aggregation intentionally
vary with that split.

Guests can stop seeking when queued or served. Consequently an eight-tick batch does not
mean eight fresh all-seeking ticks. Use the one-tick rows for that initial pressure and the
diagnostic counts to interpret longer batches; the harness never resets guest lifecycles
inside a batch.

## Reading the JSON

The versioned result includes workload/seed and fixture digest; measured/warm-up/verification
tick counts; raw samples; median, nearest-rank p95, minimum and maximum; deterministic output
digests; and diagnostic data. Median averages the central pair for even sample counts. p95
is `sorted[ceil(0.95 * n) - 1]`; with the default seven samples it is the maximum, so use the
21-sample command above for a less coarse tail statistic. Even 21 samples are a small local
run, not a stable tail guarantee.

Provenance includes the git commit, dirty status, harness and lockfile digests, exact script
arguments, Node/V8 versions and flags, OS, architecture, CPU and available parallelism. A dirty
run is explicitly marked and cannot be reproduced from its commit alone. `processedTicks`
counts measured work only; warm-up ticks and `verification.extraTicks` (reference, diagnostic,
and split runs) are separate. `verification.identicalOutputBatches` includes the reference,
warm-ups and measured batches. Diagnostic execution is one extra batch, not repeated samples
from the primary latency distribution.

Repeat runs on the same idle machine and compare identical seeds, arguments, digests and
runtime conditions. Timing values are expected to differ; deterministic hashes are not.
No result establishes a supported map/guest limit, and #603's single-route measurements
cannot be extrapolated to tick capacity. Any checked-in result is a recorded local run with
its own provenance, not a performance promise or a before/after comparison.

# Session-history benchmark

This suite measures what a session's history costs through the real session store (S148):
`createInMemorySessionStore` drives `createSession`, `submitAction` and `saveGame` over an
instrumented in-memory `SessionPersistence` that counts, sizes and times every adapter call. No
production code or package exports change. It runs on the machine you run it on; there is no
CI gate and no budget.

```bash
npm --prefix src/engine run bench:session -- --out ../../artifacts/session-bench.json
```

Heap is sampled only when Node exposes a collector, so for heap readings invoke the script
directly with the flag (npm does not pass Node flags through):

```bash
cd src/engine
node --expose-gc --import tsx scripts/bench-session.ts --runs 3 --warmups 1 --out ../../artifacts/session-bench.json
```

Without `--expose-gc` the result says `"heap": { "measured": false, "reason": "started without
--expose-gc" }` and every bucket's `heapUsedBytes` is `null` — never a guessed number. Run
`npm --prefix src/engine test -- scripts/session-bench.test.ts` for correctness checks; they have
no elapsed-time thresholds.

## Rows

`scripts/session-bench-fixture.ts` owns the versioned matrix (`SESSION_MATRIX_VERSION`). Every
selected row's campaign is built and validated, and its action sequence produced, before
anything is timed:

| Row | Kind | Shape | Sequence |
|---|---|---|---|
| `simulation-long-horizon` | simulation | history | the `long-horizon-win` replay fixture, played to its terminal |
| `world-graph-history` | world-graph | history | the world-graph benchmark's `baseline` campaign, 1,024 actions of one tick each |
| `story-bureaucracy` | story-graph | history | the `bureaucracy-full-arc` replay fixture, played to its terminal |
| `world-graph-density-map-8/16/32/64` | world-graph | density | that map size's world-graph benchmark campaign, 100 one-tick actions |

A replay row uses the fixture's own seed; a world-graph row uses `--seed`. A replay row that ends
before its terminal, or a world-graph row that ends or rejects an action before its count, fails
the run rather than reporting a shorter session. Select one row with `--scenario <id>`.

The CLI accepts `--runs` (1–5; default 1), `--warmups` (1–3; default 1), `--seed` (1–128
characters; default `session-bench-v1`), `--scenario`, `--out` and `--persistence` (see *A host's
own storage* below). It rejects unknown, duplicate,
missing and invalid arguments before building any fixture.

## What is timed

Each run builds a fresh engine, instrumented adapter and store, with a counting clock and
counting record ids, so every run writes the same records. Then:

- **Command time** — one `store.submitAction` call per submission, wall-clocked with
  `performance.now()`. An accepted action is one sample, labelled with its **history**: the number
  of accepted actions before it. A rejected submission is counted, not sampled.
- **Adapter time** — the time spent inside `SessionPersistence` calls during that command. It is
  part of command time, reported beside it, not subtracted from it.
- **Engine-only time** — the same accepted sequence replayed through `engine.submitAction` alone,
  with no store, no serialization and no adapter.
- `createSession` and each `saveGame` (at every bucket boundary and at the end) are timed as their
  own entries, never mixed into the action samples.
- **Capture time** (S187) — after the final save, one `captureSession` call, with its adapter
  calls and time. Capture reads the stored session and replays its whole log; it must write
  nothing, and a write fails the run.
- **Replay time** (S187) — once every run is known to agree, each run's captured fixture through
  `buildReplayOutcome` on a fresh engine, and separately through `compareCheckpoints`. The replay
  must reach the store's final status and accepted-action count, and every recorded checkpoint must
  compare equal. Setting up the replay context is not timed.

Campaign building, validation, registry construction, hashing, heap collection and JSON output
are not timed. A forced collection, when available, runs before the first action of each bucket,
between commands, never inside one.

Every store run, warm-up included, and every engine-only replay must end at the same SHA-256 of
the serialized final state — the store's last committed blob against `engine.serialize` of the
replay. Any difference fails the run. The adapter must also see exactly one `sessions.put` per
accepted action, none for a rejected one, and identical call counts and bytes across measured
runs. Every run's captured fixture must serialize to the same SHA-256.

## Reading the JSON

The result carries the same provenance as the world-graph benchmark — commit, dirty status,
harness and lockfile digests, arguments, seed, Node and V8 versions and flags, OS, architecture,
CPU, logical CPUs and memory — plus `matrixVersion` and `measurement.limitsEstablished: false`.

Per row:

- `buckets[]` — for each history range `[fromHistory, toHistoryExclusive)`, the sample count and
  nearest-rank p50/p95/p99 (`sorted[ceil(q * n) - 1]`), minimum and maximum of `command`,
  `adapter` and `engineOnly` latency, the blob size at the bucket's first and last action, and one
  `heapUsedBytes` reading per measured run.
- `blob` — the initial and final session blob size, and the mean, minimum and maximum growth per
  accepted action. Growth can be negative: state shrinks when, for instance, a plan is cleared.
- `bytesWritten` — the bytes written to sessions and to saves, and their total, for one run.
- `adapterCalls` — the count of each of the six adapter operations for one run; `adapterTimeMs`
  holds each measured run's time per operation. From schema 4 they include the capture's one
  `sessions.get`.
- `captureReplay` — the fixture's serialized `bytes`, `submissions`, `checkpoints` and `sha256`,
  and per measured run `captureMs`, `captureAdapterMs`, `replayMs` and `checkpointCompareMs`, with
  the capture's `captureAdapterCalls`. What a host retains, and for how long, is the host's policy
  and is not measured.
- `rawSamples[]` — per measured run, every action sample (`history`, `commandMs`, `adapterMs`,
  `blobBytes`, `growthBytes`), every save, every heap reading and every engine-only sample.
- `verification` — the shared final-state digest and how many runs it covers, and
  `identicalFixture`.

With the default single measured run, a small bucket's p99 is its maximum; use `--runs 3` or more
for a less coarse tail. The in-memory adapter's cost is a floor, not a database's; a host measures
its own with `--persistence`. **No result is a supported limit.** A recorded run describes one machine at one
commit; it is not a budget, a promise or a before/after comparison.

## Many sessions on one store

S149 adds three rows to the same CLI, in `manySessionResults` beside `results`, measuring what many
sessions and a bounded cache cost. Each run builds its own `createSessionLayer` over a fresh
instrumented adapter; no store method was added to observe it. `--scenario` selects any row from
either list. Run `npm --prefix src/engine test -- scripts/session-concurrency-bench.test.ts` for
their correctness checks, which have no elapsed-time thresholds.

| Row | Shape | What it does |
|---|---|---|
| `concurrency` | K sessions at once, K = 1, 4, 16, 64 | creates K sessions, then issues every session's 8 one-tick actions at once and awaits them with `Promise.all` |
| `cache-churn` | 32 sessions, `sessionCacheLimit` = ⌈ratio × 32⌉ for ratios 0.25, 0.5, 0.75 | 256 commands, one at a time, each to a session picked by a seeded hash |
| `pinned-excess` | 32 sessions, `sessionCacheLimit` 8 | one command on every session at once, held in flight before it commits |

Every row is the world-graph benchmark's `map-8` campaign; session `i` is created with seed
`<seed>-i`, so no two sessions share a state.

**Concurrency.** Each command's latency runs from its `submitAction` call to its settling; the
level reports p50/p95/p99 of all of them and throughput as commands over wall time. Commands to
one session queue on its lock, so latency splits into **lock wait** and **lock hold**. The store
exposes neither, so acquisition is observed where the command first touches the engine: the store
binds a per-command emitter with `engine.withEmitter` about one microtask after taking the lock,
and the harness patches that one method on the engine object and attributes the binding through
the first emitted record's `sessionId` and `attempt`. Wait is call to binding; hold is binding to
settle. The microtask between lock and binding is counted as wait.

**Cache churn.** Occupancy is inferred from the adapter, never read from the store: the store calls
`sessions.get` only for a session it does not hold, so a command that reads persistence once is a
**reload** and one that reads nothing is a **hit**. A command that reads twice fails the run.
Evictions are inferred too: every create and every reload caches one session, and the settled
probe shows `cacheLimit` remain, so evictions are `sessions + reloads − cacheLimit`. The probe
touches every session with `getScene`, most recently used first; a cache holding exactly the
`cacheLimit` most recent sessions reloads exactly `sessions − cacheLimit`, and anything else fails
the run. Hit and reload commands are reported as separate distributions.

**Pinned excess.** A command pins its session for as long as it runs, and a pinned session is never
evicted, so N commands in flight on N sessions hold all N in a cache limited to L. That excess of
N − L is **documented behaviour, not a defect**: evicting a pinned session would split one session
across two records. The row holds every `sessions.put` until all N are waiting, then checks that
loading them read persistence exactly N − L times and that a `getScene` probe of all N reads
nothing — the cache held every one. It reads heap there, lets the commands commit in creation
order, reads heap again once all have settled, and checks that a most-recent-first probe reloads
exactly N − L: the cache is back at its limit. Holding the writes happens outside the adapter's
timing.

**Heap.** Under the `--expose-gc` rule above, `cache-churn` reports heap per cached session at each
cache size: heap with exactly `cacheLimit` sessions cached, minus heap after `forget` drops them
all, divided by `cacheLimit`. `pinned-excess` reports heap with all N in flight and once settled.
Without the flag every heap field is `null` and `heap.measured` is `false`. A small cache size
divides a small difference, so expect its per-session figure to be the noisiest.

**Correctness.** Every session's final stored blob, by SHA-256, must equal the blob from the same
commands run one at a time with no cache limit — for every evicted and reloaded session, every
concurrent one and every one held in flight. Any difference fails the run. Reload and hit counts
must also match across runs.

The adapter now copies the blob on every read and write. A shared string would let the cache and
the adapter hold one copy between them, and heap per cached session would read as the record's
shell alone. That changes what an S148 row's adapter time and heap measure, so the matrix is
version 2 and the report `schemaVersion` 2; compare no number across the change.

## A host's own storage

S150 runs the same matrix — every row above, single-session and many-session — against a host's
own `SessionPersistence` instead of the in-memory reference. The engine ships no adapter: the host
writes a module whose **default export is a factory** returning a `SessionPersistence`, or a
promise of one, and names it with `--persistence`:

```ts
// bench-persistence.ts, in the host's repository
import type { SessionPersistence } from "@the-running-dev/game-engine";

export default async function createBenchPersistence(): Promise<SessionPersistence> {
  // Connect, and return an adapter over EMPTY storage: a fresh schema, database or key prefix.
}
```

From the host's checkout, with the engine as a submodule at `<submodule>`:

```bash
npm --prefix <submodule>/src/engine ci
npm --prefix <submodule>/src/engine run bench:session --   --persistence "$PWD/bench-persistence.ts" --out "$PWD/artifacts/session-bench.json"
```

Pass absolute paths: `npm --prefix` runs the script from `<submodule>/src/engine`, and the path is
resolved against that working directory. The script runs under `tsx`, so a `.ts` module loads as
it is, and its own imports — the host's database client — resolve from the module's location in
the host's tree, not from the engine's. For heap readings, run the script directly with
`node --expose-gc --import tsx scripts/bench-session.ts` from that directory, as above.

The module is loaded and its factory called once **before any row is built**, and the run is
refused if the file does not exist, has no default export function, or the factory returns no
object with `sessions.get`, `sessions.put`, `sessions.delete`, `saves.get`, `saves.put`,
`saves.listByProfile` and `saves.delete`. After that the factory is called once per warm-up and measured run, and each call
must return **fresh, empty storage**: every run creates the same session ids from revision 0, so a
store still holding the last run's records fails its first write as a revision conflict. Connection setup and teardown are the factory's; the benchmark
never closes what it returns, so a pool that is not closed or unreferenced keeps Node running after
the report is written.

The host's adapter is wrapped in the same instrumentation as the reference: every call counted and
timed from call to settle, every written blob sized once the adapter accepts it. The same checks
apply — one `sessions.put` per accepted action, the final state's SHA-256 equal to the engine-only
replay's, identical counts and bytes across runs — so an adapter that loses or reorders a write
fails the run rather than reporting a number.

The report's `adapter` block names what was measured: `source` is `"host"`, `module` the path as
given, `sha256` the module file's digest, and `storageTime` states that adapter time is the host's
storage, not the engine's; `measurement.store` and `measurement.adapter` say the same. Without the
flag `source` is `"engine"` and `module` and `sha256` are `null`. The block is new in report
`schemaVersion` 3; the matrix and the reference adapter are unchanged, so its numbers compare with
version 2's.

`npm --prefix src/engine test -- scripts/session-bench-host.test.ts` checks the refusals and runs a
short row of each kind, and the many-session rows, through a test adapter loaded by the flag,
expecting the reference adapter's final states. The scripts are not in the package's `files`, so
the flag adds no package export: a host runs it from the checkout, not from `node_modules`.

**One host's storage, measured from here.** `benchmarks/adapters/adventures-postgres/` holds the
factory S186 used to run this matrix through Adventures' Postgres `SessionPersistence`. It is
measurement only: outside the package, typecheck and lint. `prepare.mjs` copies Adventures'
`server/src/persistence.ts` beside the factory with its two import specifiers rewritten, so the
run measures this checkout's engine. It prints the copied file's SHA-256 and the commit that last
changed it; the copy itself is ignored by git. `probe.mjs` times single-row writes from 1 to 256
KiB, which tells the database's cost from the client's transport. With Adventures' migrations
applied to an empty database:

```bash
ADVENTURES_ROOT=<checkout> node benchmarks/adapters/adventures-postgres/prepare.mjs
ADVENTURES_ROOT=<checkout> BENCH_DATABASE_URL=postgres://… node benchmarks/adapters/adventures-postgres/probe.mjs
ADVENTURES_ROOT=<checkout> BENCH_DATABASE_URL=postgres://… node --expose-gc --import tsx scripts/bench-session.ts --persistence benchmarks/adapters/adventures-postgres/factory.ts --out <file>
```

The factory empties Adventures' session and save tables on every call, so point it only at a
disposable database. Why the fence is off and the ids are mapped is in the factory's header; the
recorded run, and what it does not measure, is in `results/README.md`.

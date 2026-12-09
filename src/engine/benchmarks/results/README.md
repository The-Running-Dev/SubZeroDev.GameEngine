# Recorded local measurement

[Raw JSON](node24-linux.json), measured from clean commit `9b8bd9a46094ddd4bcc92df39fdb648915dcbf39`
on Node.js `v24.19.0`, Linux x64, AMD EPYC 9V74 80-Core Processor, in a shared
container environment. The commit contains the harness and #603's optimization; the
following evidence commit adds only these measurement files.

All ten rows completed 21 measured batches after three warm-up batches each: 210 measured
batches and 420 measured ticks. All output-repeatability,
instrumentation-parity and split-batch checks passed. Each row also ran an excluded
reference batch, diagnostic batch and split batch. The raw JSON records their separate
counts, provenance, seed, validation warnings, deterministic hashes and raw samples.

Latency below is **whole-call batch latency** in milliseconds, including change aggregation
and in-memory event recording. All rows include two cleaners and two litter tasks.
Fixture construction and validation are excluded. The p95 uses nearest rank over 21 samples.

| Scenario | Map | Initial seeking guests | Service buildings | Products/building | Ticks/batch | Median ms | p95 ms |
|---|---|---|---|---|---|---|---|
| baseline | 16×16 | 8 | 2 | 1 | 1 | 7.57 | 8.22 |
| map-8 | 8×8 | 8 | 2 | 1 | 1 | 2.16 | 3.52 |
| map-32 | 32×32 | 8 | 2 | 1 | 1 | 30.56 | 32.99 |
| map-64 | 64×64 | 8 | 2 | 1 | 1 | 105.16 | 117.69 |
| guests-4 | 16×16 | 4 | 2 | 1 | 1 | 3.79 | 4.35 |
| guests-16 | 16×16 | 16 | 2 | 1 | 1 | 13.67 | 15.75 |
| buildings-4 | 16×16 | 8 | 4 | 1 | 1 | 10.90 | 13.07 |
| products-3 | 16×16 | 8 | 2 | 3 | 1 | 14.47 | 15.41 |
| batch-8 | 16×16 | 8 | 2 | 1 | 8 | 46.62 | 50.19 |
| combined | 32×32 | 16 | 4 | 3 | 4 | 873.62 | 948.85 |

Reproduce from the repository root on Node.js >=24, using the measured source commit for
an exact code comparison:

```bash
npm --prefix src/engine ci
npm --prefix src/engine run bench:world-graph -- --samples 21 --warmups 3 --out ../../artifacts/world-graph-bench.json
```

The default seed is recorded in the JSON. Its `arguments` field preserves the original
output filename; changing that filename does not change the workload. Timings vary between
runs; hashes should match at this source/runtime/seed. See the [method and bounds](../README.md)
for what is included. In particular, consecutive ticks let guests move into queues and
service; they are not repeated fresh all-seeking ticks. These local measurements establish
neither supported map/guest limits nor a speedup against #603's single-route timings.

# Recorded session baseline

S151 records the [session-history benchmark](../README.md#session-history-benchmark) as the
baseline for setting D05's budgets. [Run 1](session-node26-windows-run-1.json) is the baseline.
[Run 2](session-node26-windows-run-2.json) repeats it from the same commit, to show how far a
timing moves between two runs on one machine. Both ran from clean commit
`691c4aff19dcc3616115ec3971d802258cec3274` on:

- Node.js `v26.12.1` (V8 `14.6.202.34-node.40`)
- Windows 11 Enterprise 10.0.26200 x64
- 11th Gen Intel Core i7-11850H @ 2.50GHz, 16 logical CPUs, 31.7 GiB of memory

It is a development machine, and other work was running during both recordings. Both JSON files
record the same harness and lockfile digests. The benchmark measured its in-memory reference
adapter, so adapter time is the time spent copying records in memory, not storage time.

Run 1 finished at 2026-12-01T13:57:38Z and run 2 at 14:06:36Z. Each recording ran every row once
as a warm-up and then five measured times, with `--expose-gc`. To reproduce it, check out the
measured commit, run `npm ci`, then run this from `src/engine`:

```bash
node --expose-gc --import tsx scripts/bench-session.ts --runs 5 --warmups 1 --out ../../artifacts/s151-run-1.json
```

The `arguments` field keeps the original output filename. The filename does not change the
workload.

## Latency by history

Each cell gives p50 / p95 / p99 in milliseconds, using the nearest rank over all five measured
runs. The columns are:

- **Command:** one `store.submitAction` call.
- **Adapter:** the adapter calls made inside that command.
- **Engine-only:** the same action replayed through `engine.submitAction` alone.

History is the number of actions the session had accepted before the timed one.

| Row | History | Samples | Command | Adapter | Engine-only |
|---|---|---|---|---|---|
| simulation-long-horizon | 0–99 | 500 | 0.54 / 1.22 / 1.67 | 0.01 / 0.03 / 0.05 | 0.02 / 0.25 / 0.35 |
| simulation-long-horizon | 100–249 | 750 | 0.94 / 1.85 / 2.38 | 0.02 / 0.05 / 0.07 | 0.02 / 0.21 / 0.35 |
| simulation-long-horizon | 250–499 | 1250 | 1.57 / 2.90 / 3.65 | 0.03 / 0.08 / 0.12 | 0.02 / 0.20 / 0.35 |
| simulation-long-horizon | 500–999 | 2500 | 2.87 / 4.93 / 6.16 | 0.05 / 0.10 / 0.17 | 0.02 / 0.19 / 0.33 |
| simulation-long-horizon | 1000+ | 330 | 3.79 / 5.58 / 7.06 | 0.06 / 0.13 / 0.23 | 0.01 / 0.13 / 0.25 |
| world-graph-history | 0–99 | 500 | 14.95 / 26.56 / 31.87 | 0.05 / 0.09 / 0.29 | 4.56 / 12.07 / 16.60 |
| world-graph-history | 100–249 | 750 | 12.58 / 20.19 / 22.88 | 0.05 / 0.09 / 0.24 | 4.58 / 9.47 / 11.27 |
| world-graph-history | 250–499 | 1250 | 11.87 / 20.15 / 23.43 | 0.05 / 0.09 / 0.14 | 4.20 / 8.41 / 11.03 |
| world-graph-history | 500–999 | 2500 | 12.19 / 20.95 / 25.31 | 0.06 / 0.18 / 0.30 | 4.41 / 8.56 / 10.87 |
| world-graph-history | 1000+ | 120 | 13.70 / 24.08 / 26.23 | 0.08 / 0.24 / 0.27 | 4.58 / 8.74 / 10.21 |
| story-bureaucracy | 0+ | 35 | 0.17 / 0.30 / 0.32 | 0.00 / 0.01 / 0.01 | 0.03 / 0.04 / 0.06 |
| world-graph-density-map-8 | 0–49 | 250 | 2.80 / 4.37 / 4.92 | 0.02 / 0.03 / 0.05 | 1.19 / 2.13 / 2.33 |
| world-graph-density-map-8 | 50+ | 250 | 2.81 / 3.55 / 3.88 | 0.01 / 0.03 / 0.04 | 1.09 / 1.42 / 1.54 |
| world-graph-density-map-16 | 0–49 | 250 | 9.17 / 14.57 / 15.07 | 0.03 / 0.05 / 0.06 | 4.14 / 8.87 / 9.35 |
| world-graph-density-map-16 | 50+ | 250 | 8.68 / 10.09 / 11.00 | 0.03 / 0.06 / 0.40 | 3.61 / 4.45 / 4.84 |
| world-graph-density-map-32 | 0–49 | 250 | 50.29 / 100.09 / 112.70 | 0.25 / 0.42 / 0.58 | 26.12 / 72.03 / 88.71 |
| world-graph-density-map-32 | 50+ | 250 | 40.34 / 56.76 / 64.46 | 0.25 / 0.42 / 0.51 | 14.70 / 21.58 / 25.01 |
| world-graph-density-map-64 | 0–49 | 250 | 391.34 / 515.85 / 570.09 | 0.91 / 1.45 / 1.91 | 286.94 / 364.58 / 428.69 |
| world-graph-density-map-64 | 50+ | 250 | 216.15 / 345.70 / 409.00 | 0.90 / 1.56 / 2.16 | 104.40 / 233.62 / 257.43 |

story-bureaucracy has only 35 samples, so its p95 and p99 sit near its maximum.

The density rows are session commands of one tick each, run over the world-graph benchmark's
campaigns. They are not that benchmark's tick measurement, and they say nothing about larger maps.
On 32 and 64 cells a side, the first bucket was slower than the second. The benchmark does not
show why.

## Blob growth and adapter I/O

These figures are for one measured run. Every byte count and call count was identical across all
five runs and in both recordings. Adapter time is the median of the five runs' totals.

| Row | Accepted actions | Blob first → last | Growth per action, mean (min, max) | Session bytes written | `sessions.put` | Save bytes (`saves.put`) | Adapter ms per run |
|---|---|---|---|---|---|---|---|
| simulation-long-horizon | 1,066 | 2,190 → 84,974 B | 77.7 B (−1,261, 697) | 48,589,011 B | 1,067 | 246,154 B (5) | 43.55 |
| world-graph-history | 1,024 | 78,795 → 144,120 B | 63.8 B (−54, 719) | 116,188,074 B | 1,025 | 587,064 B (5) | 73.31 |
| story-bureaucracy | 7 | 497 → 1,167 B | 95.7 B (52, 140) | 6,543 B | 8 | 1,458 B (1) | 0.04 |
| world-graph-density-map-8 | 100 | 19,318 → 29,107 B | 97.9 B (−22, 631) | 2,629,038 B | 101 | 55,845 B (2) | 1.71 |
| world-graph-density-map-16 | 100 | 78,795 → 88,599 B | 98.0 B (−54, 719) | 8,645,748 B | 101 | 174,830 B (2) | 3.66 |
| world-graph-density-map-32 | 100 | 325,451 → 335,266 B | 98.2 B (−64, 989) | 33,604,668 B | 101 | 668,180 B (2) | 27.94 |
| world-graph-density-map-64 | 100 | 1,327,181 → 1,337,012 B | 98.3 B (−69, 1,703) | 135,080,091 B | 101 | 2,675,359 B (2) | 101.96 |

No row read a session back from persistence, because the store held each session throughout.
Every accepted action writes the whole blob. So for each row, session bytes written come within
12 % of the accepted actions multiplied by the mean of the first and last blob sizes.

## Heap

Heap is `heapUsed` after a forced collection, read at the start of each bucket. Each figure is the
median of five runs, in MiB. It covers the whole process, not one session.

| Row | Heap by bucket |
|---|---|
| simulation-long-horizon | 15.7, 15.8, 15.8, 15.9, 16.1 |
| world-graph-history | 18.2, 18.3, 18.4, 18.5, 18.8 |
| story-bureaucracy | 18.3 |
| world-graph-density-map-8 | 18.6, 18.6 |
| world-graph-density-map-16 | 19.0, 19.0 |
| world-graph-density-map-32 | 18.9, 19.2 |
| world-graph-density-map-64 | 21.9, 21.9 |

## Many sessions

Every many-session row runs the `map-8` campaign. Each row passed its correctness check in both
recordings. Its hit, reload, eviction and probe counts were also identical between the two.

**Concurrency.** Each session takes 8 actions, all issued at once. Latency is in milliseconds,
shown as p50 / p95 / p99. Throughput is the median of five runs.

| Sessions | Commands | Command | Lock wait | Lock hold | Commands/s |
|---|---|---|---|---|---|
| 1 | 8 | 22.94 / 51.50 / 59.54 | 13.25 / 41.63 / 52.55 | 7.14 / 17.28 / 19.34 | 207.5 |
| 4 | 32 | 65.09 / 122.52 / 131.55 | 43.48 / 107.84 / 118.79 | 20.60 / 36.76 / 43.00 | 275.1 |
| 16 | 128 | 322.74 / 555.00 / 638.15 | 206.23 / 500.58 / 580.38 | 92.58 / 154.84 / 171.77 | 245.6 |
| 64 | 512 | 1,061.49 / 1,963.50 / 2,002.06 | 764.71 / 1,797.79 / 1,900.94 | 330.47 / 519.41 / 567.92 | 263.2 |

Across both recordings, throughput for a single run ranged from 134 to 322 commands per second.
Throughput stayed flat as sessions were added, while latency grew with the time spent waiting.

**Cache churn and heap per cached session.** 32 sessions take 256 commands, one at a time.
Latency is in milliseconds, shown as p50 / p95 / p99. Heap per cached session is the median of
five runs, with the range in brackets.

| Cache limit | Hits | Reloads | Evictions | Hit command | Reload command | Heap per cached session |
|---|---|---|---|---|---|---|
| 8 | 68 | 188 | 212 | 3.48 / 7.26 / 8.64 | 3.32 / 6.66 / 9.03 | 42.1 KiB (33.9–88.4) |
| 16 | 141 | 115 | 131 | 3.49 / 6.37 / 8.03 | 3.18 / 5.40 / 7.13 | 32.7 KiB (30.3–34.3) |
| 24 | 196 | 60 | 68 | 3.78 / 7.08 / 9.30 | 3.29 / 6.61 / 8.14 | 28.8 KiB (26.9–30.2) |

**Pinned excess.** The largest excess observed was **24 sessions over a cache limit of 8**. This
row runs only one shape: 32 commands held in flight at once.

- Loading the 32 sessions reloaded 24 of them.
- A probe while all 32 were in flight reloaded none.
- Once they settled, a probe reloaded 24 again.

With all 32 in flight, heap was 21.5–21.6 MiB, against 18.6 MiB once they settled. That difference
was 2,953–3,015 KiB, about 125 KiB per excess session, in both recordings.

## Run to run

Every final-state digest matched between the two recordings. Each row's full 64-character
SHA-256 is in its `verification.finalStateSha256` field. These are the first 16 characters:

| Row | Final state |
|---|---|
| simulation-long-horizon | `1ca140d29276b909` |
| world-graph-history | `0bf7c5008d333a8a` |
| story-bureaucracy | `b92b53c9b1d008ae` |
| world-graph-density-map-8 | `d347c6360462e407` |
| world-graph-density-map-16 | `fe1abe364c220012` |
| world-graph-density-map-32 | `3d239c8681b43880` |
| world-graph-density-map-64 | `81566081f23e7cf8` |

This table shows how far the timings moved. Each move is the absolute change from run 1 to run 2,
as a percentage of run 1, taken over every p50, p95 and p99 above.

| Statistics | Count | Median move | Largest move | p50s only: median / largest |
|---|---|---|---|---|
| Single-session command | 57 | 14.8 % | 230.8 % | 24.1 % / 69.0 % |
| Single-session adapter | 57 | 21.3 % | 171.7 % | 20.2 % / 119.4 % |
| Single-session engine-only | 57 | 20.3 % | 216.4 % | 16.5 % / 54.7 % |
| Concurrency command | 12 | 4.4 % | 47.9 % | 2.4 % / 28.0 % |
| Concurrency lock wait | 12 | 2.6 % | 51.4 % | 2.6 % / 25.4 % |
| Concurrency lock hold | 12 | 2.8 % | 44.6 % | 3.3 % / 14.9 % |
| Cache-churn hit | 9 | 9.1 % | 21.0 % | 11.6 % / 20.9 % |
| Cache-churn reload | 9 | 7.2 % | 30.4 % | 5.9 % / 15.1 % |
| All | 225 | 14.6 % | 230.8 % | 14.9 % / 119.4 % (75 p50s) |

The largest moves are in the tails of small samples and in sub-millisecond figures:

- story-bureaucracy's command p99, over 35 samples, went from 0.317 to 1.048 ms.
- Adapter figures under 0.1 ms doubled.

Heap per cached session and the pinned-excess difference moved by 1.8 % or less.

**A difference between two figures means nothing unless it is larger than this spread.** That
holds within this baseline and between this baseline and a later run. Two runs on this machine
already showed a p50 moving by a quarter and a tail moving by more than double.

**These measurements establish no limit.** They are not a supported session length, map size,
session count or cache size. They are not a budget, a frame rate or a promise. They describe one
machine at one commit, with in-memory storage. Budgets and a supported configuration are for the
first consumer's owner to set against them (`design/90-decisions.md`, *No supported operating
envelope*).

# Recorded durable-adapter run

S186 runs the same matrix through a host's own durable storage: Adventures' Postgres
`SessionPersistence`, loaded by `--persistence` from
[`benchmarks/adapters/adventures-postgres/`](../adapters/adventures-postgres/factory.ts). It is
the evidence D05's budgets are proposed from (`design/90-decisions.md`, 2026-12-09).
[The Postgres run](session-node24-linux-postgres-run-1.json) has
[an in-memory run](session-node24-linux-memory.json) beside it from the same environment, so
storage's share of each command is the difference between the two.
[A second Postgres run](session-node24-linux-postgres-run-2.json) repeats it, to show the spread.
The tables below are run 1's.

Every run measured clean commit `63d0299ea6fa2715a2ff565f9862ca997e1f1fb7`, cloned fresh inside a
`node:24` container:

- Node.js `v24.23.0`, Linux x64 under WSL2 (kernel `6.18.58.1-microsoft-standard-WSL2`)
- Docker Desktop 29.10.1 on the same development machine as S151: 11th Gen Intel Core i7-11850H
  @ 2.50GHz, 16 logical CPUs, 15.5 GiB visible to the container
- PostgreSQL 17.12 (`postgres:17-alpine`), the version Adventures' CI uses, in a second container
  whose network namespace the benchmark shares, so the client reaches it over loopback. Its
  configuration was the image's default: `fsync` and `synchronous_commit` on,
  `shared_buffers` 128 MB. Adventures' 21 migrations were applied to an empty database.
- Adventures' `server/src/persistence.ts`, SHA-256
  `e9c88660581a3c67cdb50ebda12a43ef6fc0e28a4607855f6b852668abb00dda`, last changed in
  `47677f7b375d1b3cd1779951acbdf68b4834f1e8`, over its own `pg` 8.23.0. The report's `adapter`
  block holds the factory's SHA-256.

The in-memory run finished at 2026-12-09T10:41:52Z and Postgres run 1 at 10:58:13Z. Each ran
every row once as a warm-up and then five measured times, with `--expose-gc`. The commands are in
the [benchmarks README](../README.md#a-hosts-own-storage).

## What this run does not measure

- **The publication fence is off.** Adventures fences a session write against its published
  content, which locks and checks content rows. The benchmark's campaigns are not Adventures
  content, so the factory passes `fence: false`. Production writes cost more than these.
- **The ids are mapped.** Adventures' columns take UUIDs, so the factory maps each benchmark id
  to a deterministic UUID and back. The map is in memory and costs microseconds.
- **The storage is Adventures' own.** The blob is a `text` column with a stored generated
  `jsonb` column beside it, and a `BEFORE UPDATE` trigger runs on every write. Another host's
  schema would cost differently.
- **The database is local and untuned.** Both containers share one machine, so no network lies
  between them and the database competes with the benchmark for CPU. A production host
  would pay a network hop and might tune Postgres.
- **No fault is injected.** Every write commits. Recovery is covered, in part, by Adventures' own
  tests (`design/90-decisions.md`, *Durable adapter recovery is unproven*).

## Latency and storage cost

Each cell gives p50 / p95 in milliseconds, by nearest rank over all five measured runs. The
command and its adapter calls are timed as in S151's baseline. The last column is the Postgres
command p50 minus the in-memory command p50.

| Row | History | In-memory command | Postgres command | Postgres adapter | Difference, p50 |
|---|---|---|---|---|---|
| simulation-long-horizon | 0–99 | 1.54 / 3.84 | 4.91 / 7.02 | 3.63 / 4.78 | 3.37 |
| simulation-long-horizon | 100–249 | 3.12 / 5.63 | 7.42 / 12.51 | 4.70 / 8.27 | 4.30 |
| simulation-long-horizon | 250–499 | 5.16 / 9.10 | 10.78 / 17.90 | 6.15 / 10.62 | 5.62 |
| simulation-long-horizon | 500–999 | 9.02 / 15.88 | 18.15 / 27.08 | 9.06 / 14.13 | 9.12 |
| simulation-long-horizon | 1000+ | 11.76 / 16.64 | 21.32 / 31.33 | 10.11 / 15.00 | 9.56 |
| world-graph-history | 0–99 | 21.93 / 37.87 | 29.73 / 47.65 | 11.53 / 18.05 | 7.80 |
| world-graph-history | 100–249 | 23.92 / 40.78 | 31.59 / 45.29 | 12.54 / 18.43 | 7.67 |
| world-graph-history | 250–499 | 24.87 / 40.19 | 33.36 / 53.78 | 13.34 / 21.04 | 8.49 |
| world-graph-history | 500–999 | 27.80 / 42.94 | 37.95 / 48.53 | 15.10 / 20.10 | 10.16 |
| world-graph-history | 1000+ | 32.03 / 47.87 | 37.96 / 46.03 | 15.11 / 20.04 | 5.92 |
| story-bureaucracy | 0+ | 0.57 / 1.17 | 3.01 / 5.12 | 2.59 / 4.79 | 2.44 |
| world-graph-density-map-8 | 0–49 | 7.12 / 12.27 | 10.98 / 14.60 | 5.44 / 6.79 | 3.86 |
| world-graph-density-map-8 | 50+ | 7.09 / 12.20 | 11.83 / 17.21 | 5.92 / 8.86 | 4.75 |
| world-graph-density-map-16 | 0–49 | 22.12 / 32.66 | 32.97 / 51.88 | 12.40 / 19.38 | 10.85 |
| world-graph-density-map-16 | 50+ | 20.72 / 28.70 | 29.60 / 36.63 | 11.52 / 15.51 | 8.88 |
| world-graph-density-map-32 | 0–49 | 84.16 / 114.99 | 118.93 / 151.77 | 34.87 / 47.41 | 34.77 |
| world-graph-density-map-32 | 50+ | 72.94 / 86.24 | 101.67 / 143.24 | 34.82 / 49.38 | 28.72 |
| world-graph-density-map-64 | 0–49 | 439.98 / 599.43 | 570.36 / 733.45 | 127.15 / 170.14 | 130.37 |
| world-graph-density-map-64 | 50+ | 340.82 / 431.10 | 464.16 / 606.71 | 128.54 / 154.15 | 123.35 |

The Postgres adapter's p50 is close to the difference in every row: storage adds its own time and
changes nothing else. That time is about 2.5 ms for a write of 1 KiB, and grows by about 0.1 ms
per KiB of blob, to 128 ms for the 1.3 MB map-64 blob. A bare `update` of one `text` column, timed
by `probe.mjs` over the same connection, took 2.3 ms at 1 KiB and 4.9 ms at 256 KiB, so most of a
large write's time is not the database writing a row. It is Adventures' adapter's own work, the
generated `jsonb` column, or the trigger; this run does not separate them.

Every final-state digest, session and save byte count, and call count equals S151's and the
in-memory run's. Each row wrote one `sessions.put` when it created the session and one per accepted action, and read nothing back.

**In-memory, this run is slower than S151's baseline.** Simulation's command p50 at history 0–99
is 1.54 ms here and 0.54 ms there. Most of that gap appeared between the two commits, not between
the two environments: a same-machine rerun of S151's commit measured 0.49 ms, and this commit
1.69 ms on Windows. S176's per-action checkpoint digest accounts for it, at about 0.1 ms per KiB
of state (`design/90-decisions.md`, *No supported operating envelope*). Do not compare this
section's figures with S151's as if only the storage changed.

## Many sessions

The many-session rows run the `map-8` campaign, as in S151, and each passed its correctness
check. Latency is p50 / p95 / p99 in milliseconds; throughput is the median of five runs.

| Sessions | Commands | Postgres command | Lock wait | Lock hold | Commands/s | In-memory commands/s |
|---|---|---|---|---|---|---|
| 1 | 8 | 49.36 / 84.89 / 89.90 | 33.98 / 71.43 / 79.67 | 14.48 / 18.45 / 21.29 | 97.9 | 151.5 |
| 4 | 32 | 116.02 / 199.78 / 215.44 | 85.56 / 184.52 / 204.15 | 24.05 / 45.37 / 48.08 | 160.2 | 172.3 |
| 16 | 128 | 485.46 / 845.78 / 901.13 | 363.13 / 806.51 / 867.97 | 103.81 / 153.60 / 241.73 | 150.7 | 116.5 |
| 64 | 512 | 2,347.25 / 4,438.13 / 5,116.79 | 1,769.45 / 4,117.64 / 4,788.97 | 522.79 / 706.70 / 884.90 | 117.5 | 145.5 |

Every command is issued at once, so latency is mostly the wait for the session's lock. Throughput
stays between 98 and 160 commands per second through one store. One store serves a session's
commands one at a time; the store, not Postgres, sets that ceiling.

| Cache limit | Hits | Reloads | Hit command | Reload command | Heap per cached session |
|---|---|---|---|---|---|
| 8 | 68 | 188 | 12.17 / 18.47 / 29.51 | 12.50 / 18.53 / 25.41 | 52.0 KiB (33.0–96.8) |
| 16 | 141 | 115 | 12.49 / 18.21 / 23.37 | 12.71 / 19.58 / 23.33 | 27.9 KiB (27.4–28.8) |
| 24 | 196 | 60 | 11.94 / 18.21 / 22.37 | 12.00 / 17.06 / 22.86 | 28.2 KiB (27.9–28.8) |

A reload costs about what a hit does: the `sessions.get` it adds is small beside the write every
command makes. The pinned-excess row again held **24 sessions over a cache limit of 8**, with heap
at 23.7–23.8 MiB in flight against 20.7–20.8 MiB settled, about 129 KiB per excess session, and
final blobs identical to an unbounded cache.

## A run from Windows, kept as a diagnosis

The first Postgres run used a Windows client, Node.js `v26.12.1`, reaching the same container
through Docker Desktop's port forward. Its simulation row spent 44.8 s per run in the adapter
against 8.4 s from Linux, and map-8's 5.1 s against 0.6 s. The probe found why: from Windows, a
single-row update took 3.2–3.5 ms at 1–12 KiB, 47.9–48.3 ms at 16–64 KiB, and 5.7–5.8 ms at
96–128 KiB, while Postgres inside the container did the same updates in 3.3–6.0 ms. The stall is
the client's transport, and the rows whose blobs fall in that band paid it on every write. No
figure is taken from that run, and its JSON is not committed. A host measuring from Windows
should run the probe first.

## Run to run

Postgres run 2 finished at 2026-12-09T11:14:11Z, from the same commit and containers. Every digest,
byte count and call count matched run 1's. Over the single-session rows, the command's p50 moved
by a median of 5.1 % and at most 13.7 %, and its p50, p95 and p99 together by a median of 9.9 %
and at most 44.9 %. The adapter's figures moved by about as much. The concurrency rows' command
figures moved by a median of 14.0 % and at most 39.6 %; run 2's throughput was 94–182 commands per
second. No proposed budget is closer to either run's figure than this spread.

**These measurements establish no limit.** They describe one machine, one commit and one host's
storage, configured as above. Budgets and a supported configuration are for the first consumer's
owner to set. S186 proposes them in `design/90-decisions.md`, 2026-12-09; until the owner records
them, D05 stays open.

# Capture and replay

S187 times what the 2026-12-09 review also asked for: capturing a session as a replay fixture and
replaying it. Each row, after its last action and save, captures through
`SessionLayer.captureSession`, then replays the fixture through `buildReplayOutcome` and compares
its checkpoints through `compareCheckpoints`, each on a fresh engine. How this is timed and checked
is in the [benchmarks README](../README.md#what-is-timed).
[The in-memory run](session-node24-linux-capture-memory.json) and
[the Postgres run](session-node24-linux-capture-postgres.json) measured clean commit
`b59aa470ff06c4e6fcfc0bce63ca1aee249b9034`, in the containers, database and Adventures adapter
described under *Recorded durable-adapter run*, with Adventures' 21 migrations applied afresh.
They finished at 2026-12-09T13:40:33Z and 14:09:49Z, each one warm-up and five measured runs.

Every final-state digest, byte count and write equals S186's. Each row now reads once more: the
capture's one `sessions.get`, its only adapter call. Every run's fixture serialized to the same
SHA-256, in memory and over Postgres alike, every replay reached the store's final status and
action count, and every recorded checkpoint compared equal.

## Time and size

Times are p50 / maximum over the five measured runs, in milliseconds unless marked. Replay and
checkpoint comparison are the in-memory run's; they read no storage. The last column is the
in-memory run's commands summed over one run, at p50, for scale.

| Row | Actions | Fixture KiB | Capture, in-memory | Capture, Postgres | Postgres read, p50 | Replay | Checkpoint comparison | Commands, one run |
|---|---|---|---|---|---|---|---|---|
| simulation-long-horizon | 1066 | 280.6 | 53.9 / 101 | 43.2 / 111 | 1.68 | 40.8 / 72.8 | 5.7 s / 6.6 s | 8.8 s |
| world-graph-history | 1024 | 254.1 | 3.7 s / 5.4 s | 3.6 s / 7.4 s | 1.92 | 3.9 s / 6.2 s | 17.6 s / 21.8 s | 25.1 s |
| story-bureaucracy | 7 | 1.8 | 1.01 / 8.52 | 2.09 / 2.26 | 0.92 | 1.15 / 1.47 | 2.96 / 3.44 | 7.49 |
| world-graph-density-map-8 | 100 | 24.9 | 151 / 202 | 186 / 268 | 1.13 | 143 / 279 | 581 / 765 | 991 |
| world-graph-density-map-16 | 100 | 24.9 | 441 / 595 | 450 / 587 | 1.10 | 575 / 1.1 s | 1.9 s / 2.6 s | 2.2 s |
| world-graph-density-map-32 | 100 | 24.9 | 1.8 s / 2.7 s | 1.7 s / 2.0 s | 2.83 | 1.8 s / 2.4 s | 5.8 s / 6.8 s | 10.1 s |
| world-graph-density-map-64 | 100 | 24.9 | 19.0 s / 33.8 s | 15.1 s / 16.5 s | 7.11 | 20.2 s / 26.4 s | 40.5 s / 42.4 s | 54.7 s |

**A capture costs a replay.** It reads the record once, in 1–7 ms from Postgres, and then replays
the whole log, so its time tracks the replay's and not the storage's. A world-graph capture grows
with the map: 151 ms on 8×8 and 19 s on 64×64 for the same 100 actions.

**The replay runs on the host's event loop.** The capture holds the session's lock only for the
read, but the replay that follows is synchronous, so no other session on the instance progresses
while it runs. The open register records this (`design/90-decisions.md`, *A capture or branch
stalls every session on its instance*).

**Comparing checkpoints costs two to four and a half replays** on world-graph rows and about
140 on simulation's. It replays again and digests the state after every entry, and every row records a
checkpoint per action.

**A fixture is 250–270 bytes per action**, checkpoints included, and does not grow with the map
or the state: map-8's and map-64's are the same size. 1,000 actions make about 260 KiB. What a host
retains, for how long, and whether it compresses it is the host's policy, and is not measured here.

These figures are one machine at one commit, like the rest of this file; they set no budget.

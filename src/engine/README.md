# Game Engine (Implementation)

The code for the deterministic narrative game engine. The design lives in
[`../../docs/docs/engine/`](../../docs/docs/engine/02-architecture.md); this is the build.

**Status:** Three kinds implemented and tested — `story-graph`, `simulation`, and
`world-graph` — with a published package, public simulation authoring exports, and a
Bulgarian content pack proving a campaign can reskin without an engine change. The public
story client now lives at `https://adventures.subzerodev.com/`. Full,
unit-by-unit state: [`docs/docs/engine/TODO.md`](../../docs/docs/engine/TODO.md).

## Layout

```
src/
  core/            the shared, game-agnostic layer, used by every kind
    determinism/        seeded PRNG (PCG32), serializable state, named substreams
    persistence/         canonical (byte-stable) serialization
    session/, registry/, validation/, projection/, replay/, observability/,
    composition/, condition/, localization/    session store, registry, validation,
                                                projection, replay oracle, event sinks,
                                                composition roots, condition tree, i18n
  kinds/                game-logic modules: story-graph, simulation, world-graph
  clients/              text client
  mcp/                  MCP server
  campaigns/            engine-owned regression fixtures, not published campaign content
  portable/             the portable save/campaign format and migration contract
  authoring.ts           the public authoring seam consumers build campaigns against
  conformance.ts         the persistence conformance suite a host runs against its adapter
```

Structure mirrors the architecture's dependency layering
([`../../docs/docs/engine/02-architecture.md`](../../docs/docs/engine/02-architecture.md) §1):
clients → kinds → core. The core never imports a kind or client.

## Determinism Is Enforced, Not Hoped For

The whole engine must replay byte-for-byte from a seed and inputs
([`MVP.md`](../../docs/docs/engine/MVP.md)). Two mechanisms hold the line:

- **Seeded RNG only.** `src/core/determinism/pcg32.ts` is the sole source of randomness.
  It is verified bit-identical to the reference PCG32 (seed 42, 54 →
  `a15c02b7 7b47f409 ba1d3330 83d2f293 bfa4784b cbed606e`).
- **Canonical serialization.** `subzerodev-data-json` sorts object keys and rejects
  non-finite numbers, so the same state always serializes to the same bytes.
- **A lint guard.** `eslint.config.js` bans `Math.random`, `Math.pow/exp/log/sin/cos/tan`,
  and `Date.now` in `src/` — the APIs that are non-deterministic or not bit-stable across
  JS runtimes.

## Running

```bash
npm install
npm test        # vitest
npm run lint    # determinism guard + typescript-eslint
npm run typecheck
```

All three run in CI on every push and pull request (the `engine` job).

## Playing a Campaign From an MCP Client

The package ships one command, `game-engine`. `game-engine mcp` is a local stdio MCP server that
plays portable campaign files and keeps saves in a folder you name. Install the package from GitHub Packages,
which needs your own registry authentication; the command needs none when it runs:

```bash
npm config set @the-running-dev:registry https://npm.pkg.github.com
npm install --global @the-running-dev/game-engine@<version>
```

Then configure it in the client like any stdio server: the command, then `mcp`, `--data` and one
or more `--campaign`.

```json
{
  "mcpServers": {
    "game-engine": {
      "command": "game-engine",
      "args": [
        "mcp",
        "--data", "/absolute/path/to/game-data",
        "--campaign", "/absolute/path/to/first.campaign.json",
        "--campaign", "/absolute/path/to/second.campaign.json"
      ]
    }
  }
}
```

- `--data` is required and is never defaulted to the working directory, because a client starts
  servers from wherever it likes. One process owns a data folder at a time.
- `--campaign` names a portable campaign file and repeats; only the files named are playable.
- `--profile <id>` sets the default profile. Absent, it is `local`.

Use absolute paths: a relative one resolves against whatever working directory the client chose.
The server exposes fourteen tools, described in the packaged `mcp/tools.json`
(`@the-running-dev/game-engine/mcp/tools.json`). Windows and Linux are supported; on macOS the
command refuses to start. The full contract is the local MCP server design in
`design/10-design.md`.

## Checking a Campaign

`game-engine check --campaign <file>` reports, as JSON, what is wrong with campaign files and
which endings cannot be reached. Add `--data <dir>` to ask whether a data folder would still load
with them. It writes nothing.

An agent with no shell uses `game-engine check-mcp`, a second stdio server with two tools:
`check_campaign` takes the campaign documents themselves, and `get_campaign_schema` returns the
format they must match.

```json
{
  "mcpServers": {
    "game-engine-check": { "command": "game-engine", "args": ["check-mcp"] }
  }
}
```

## Full-tick performance measurements

The opt-in [world-graph benchmark](benchmarks/README.md) runs seeded, validated workloads
through the real tick pipeline and consecutive tick batches. It writes JSON timings and
repeatability/provenance evidence; its workload bounds do not establish engine capacity.

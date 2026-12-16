---
sidebar_label: Capability Map
---

# Capability Map

<!-- Generated from .config/Capabilities.psd1 by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

What the engine does, and the strongest evidence each capability has. A row's status is derived from its citations and never written: *planned*, then *implemented*, then *exercised by a consumer*, then *externally playtested*; the highest rung with a citation wins. The documentation gate checks every citation against the tree.

A consumer citation names a specific results file, so a release that did not rerun a consumer leaves its row citing the older version, in plain sight.

## Core

### A session replays byte for byte from its seed and inputs {#deterministic-core}

**Implemented**

- Contract: [20-contract.md#14-determinism-harness](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#14-determinism-harness)
- Planned: none
- Implemented: [`src/engine/src/core/determinism/pcg32.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/core/determinism/pcg32.ts), [`src/engine/eslint.config.js`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/eslint.config.js), [`src/engine/src/core/persistence/canonical.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/core/persistence/canonical.test.ts)
- Consumer: none
- Playtested: none

### Sessions persist, branch and resume through host ports {#session-store}

**Exercised by a consumer**

- Contract: [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api)
- Planned: none
- Implemented: [`src/engine/src/core/session/store.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/core/session/store.ts)
- Consumer: `adventures` in [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/release/results/consumer-matrix-0.19.4.json), [The-Running-Dev/SubZeroDev.Adventures@6b51fffc](https://github.com/The-Running-Dev/SubZeroDev.Adventures/commit/6b51fffc3591ab9471f99fd26f0259e8d0e8f6e2)
- Playtested: none

### An MCP server exposes the store to an agent {#mcp-surface}

**Implemented**

- Contract: [20-contract.md#13-the-mcp-surface](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#13-the-mcp-surface)
- Planned: none
- Implemented: [`src/engine/src/mcp/server.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/mcp/server.ts), [`src/engine/src/mcp/server.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/mcp/server.test.ts)
- Consumer: none
- Playtested: none


## Story graph

### A story-graph campaign plays turn by turn to an ending {#story-graph-play}

**Exercised by a consumer**

- Contract: [20-contract.md#8-runtime-state-and-the-turn](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#8-runtime-state-and-the-turn)
- Planned: none
- Implemented: [`src/engine/src/kinds/story-graph/kind.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/kinds/story-graph/kind.ts), [`src/engine/src/campaigns/bulgaria-bureaucracy.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/bulgaria-bureaucracy.ts), [`src/engine/src/campaigns/bulgaria-bureaucracy.replay.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/bulgaria-bureaucracy.replay.test.ts)
- Consumer: `adventures` in [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/release/results/consumer-matrix-0.19.4.json), [The-Running-Dev/SubZeroDev.Adventures@6b51fffc](https://github.com/The-Running-Dev/SubZeroDev.Adventures/commit/6b51fffc3591ab9471f99fd26f0259e8d0e8f6e2)
- Playtested: none


## Simulation

### A simulation campaign plays week by week {#simulation-play}

**Implemented**

- Contract: [20-contract.md#3-the-turn-is-a-week](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#3-the-turn-is-a-week)
- Planned: none
- Implemented: [`src/engine/src/kinds/simulation/kind.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/kinds/simulation/kind.ts), [`src/engine/src/campaigns/stable-life.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/stable-life.ts), [`src/engine/src/campaigns/stable-life.replay.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/stable-life.replay.test.ts)
- Consumer: none
- Playtested: none


## World graph

### A world-graph campaign advances in tick batches {#world-graph-play}

**Implemented**

- Contract: [20-contract.md#4-the-turn-is-a-tick-batch](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#4-the-turn-is-a-tick-batch)
- Planned: none
- Implemented: [`src/engine/src/kinds/world-graph/kind.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/kinds/world-graph/kind.ts), [`src/engine/src/campaigns/world-graph-mvp.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/world-graph-mvp.ts), [`src/engine/src/campaigns/world-graph-mvp.replay.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/campaigns/world-graph-mvp.replay.test.ts)
- Consumer: none
- Playtested: none


## Authoring

### An author builds a story-graph campaign from published exports {#campaign-authoring}

**Implemented**

- Contract: [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring)
- Planned: none
- Implemented: [`src/engine/src/authoring.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring.ts), [`src/engine/src/authoring.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring.test.ts)
- Consumer: none
- Playtested: none

### A campaign travels as a portable document with a stable digest {#portable-campaign}

**Exercised by a consumer**

- Contract: [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring)
- Planned: none
- Implemented: [`src/engine/src/portable/format.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/portable/format.ts), [`src/engine/src/portable/digest.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/portable/digest.test.ts)
- Consumer: `adventures` in [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/release/results/consumer-matrix-0.19.4.json), [The-Running-Dev/SubZeroDev.Adventures@6b51fffc](https://github.com/The-Running-Dev/SubZeroDev.Adventures/commit/6b51fffc3591ab9471f99fd26f0259e8d0e8f6e2)
- Playtested: none

### An author runs the validator and reachability check on a campaign {#campaign-validation}

**Implemented**

- Contract: [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring)
- Planned: none
- Implemented: [`src/engine/src/authoring/reachability.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring/reachability.ts), [`src/engine/src/authoring/reachability.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring/reachability.test.ts), [`src/engine/scripts/validate-campaign.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/scripts/validate-campaign.ts)
- Consumer: none
- Playtested: none

### An author plays, records and replays their own campaign {#author-playtest}

**Implemented**

- Contract: [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring)
- Planned: none
- Implemented: [`src/engine/src/authoring/playtest.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring/playtest.ts), [`src/engine/src/authoring/playtest.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/authoring/playtest.test.ts)
- Consumer: none
- Playtested: none

### An outside author has a path from campaign to regression test {#outside-author-path}

**Implemented**

- Contract: [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring)
- Planned: none
- Implemented: [`src/engine/examples/first-campaign/main.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/examples/first-campaign/main.ts), [`docs/docs/guide/first-campaign.md`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/docs/docs/guide/first-campaign.md)
- Consumer: none
- Playtested: none


## Hosting

### A game service hosts the engine behind a contract {#game-service-host}

**Exercised by a consumer**

- Contract: [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api)
- Planned: none
- Implemented: none
- Consumer: `platform-game-service` in [v0.19.4](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/release/results/consumer-matrix-0.19.4.json), [The-Running-Dev/SubZeroDev.Platform@2f17aa07](https://github.com/The-Running-Dev/SubZeroDev.Platform/commit/2f17aa07a9e9f10621a68b692a446fa01f28a7cd)
- Playtested: none

### A host checks its session persistence adapter against the port {#persistence-conformance}

**Implemented**

- Contract: [20-contract.md#75-the-persistence-conformance-suite](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#75-the-persistence-conformance-suite)
- Planned: none
- Implemented: [`src/engine/src/conformance/persistence.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/conformance/persistence.ts), [`src/engine/src/conformance/persistence.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/conformance/persistence.test.ts)
- Consumer: none
- Playtested: none

### The docs and the play route ship as one container image {#static-host-image}

**Implemented**

- Contract: [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api)
- Planned: none
- Implemented: [`Dockerfile`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/Dockerfile), [`tools/host-smoke/Invoke-HostImage.ps1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/tools/host-smoke/Invoke-HostImage.ps1)
- Consumer: none
- Playtested: none


## Tooling

### A replay fixture is judged across engine versions {#replay-oracle}

**Implemented**

- Contract: [20-contract.md#14-determinism-harness](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#14-determinism-harness)
- Planned: none
- Implemented: [`src/engine/src/core/replay/runner.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/core/replay/runner.ts), [`src/engine/src/core/replay/runner.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/core/replay/runner.test.ts)
- Consumer: none
- Playtested: none

### A plain text client plays any campaign through the store {#text-client}

**Implemented**

- Contract: [20-contract.md#6-scenes-and-actions-generic](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#6-scenes-and-actions-generic)
- Planned: none
- Implemented: [`src/engine/src/clients/text/client.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/clients/text/client.ts), [`src/engine/src/clients/text/client.test.ts`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/src/engine/src/clients/text/client.test.ts)
- Consumer: none
- Playtested: none

### The documentation is generated from the design and checked on every change {#documentation-gates}

**Implemented**

- Contract: [10-design.md#31-the-capability-file](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/10-design.md#31-the-capability-file)
- Planned: none
- Implemented: [`build/Test-GameEngineDocumentation.ps1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/build/Test-GameEngineDocumentation.ps1), [`build/ConvertTo-HumanDocumentation.ps1`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/build/ConvertTo-HumanDocumentation.ps1)
- Consumer: none
- Playtested: none

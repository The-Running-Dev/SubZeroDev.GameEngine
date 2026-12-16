---
sidebar_label: Work on or host the engine
---

# Work on or host the engine

<!-- Generated from .config/Capabilities.psd1 by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

The contract, the package, and which parts a consumer has already run against.

## Start here

1. [The capability map](/docs/capabilities)
2. [Architecture](/docs/engine/architecture)
3. [The engine package](/docs/guide/engine-package)
4. [Clients](/docs/engine/clients)

## Capabilities

| Status | Capability | Area | Contract |
|---|---|---|---|
| **Implemented** | [A session replays byte for byte from its seed and inputs](/docs/capabilities#deterministic-core) | Core | [20-contract.md#14-determinism-harness](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#14-determinism-harness) |
| **Exercised by a consumer** | [Sessions persist, branch and resume through host ports](/docs/capabilities#session-store) | Core | [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api) |
| **Implemented** | [An MCP server exposes the store to an agent](/docs/capabilities#mcp-surface) | Core | [20-contract.md#13-the-mcp-surface](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#13-the-mcp-surface) |
| **Implemented** | [A replay fixture is judged across engine versions](/docs/capabilities#replay-oracle) | Tooling | [20-contract.md#14-determinism-harness](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#14-determinism-harness) |
| **Implemented** | [A plain text client plays any campaign through the store](/docs/capabilities#text-client) | Tooling | [20-contract.md#6-scenes-and-actions-generic](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#6-scenes-and-actions-generic) |
| **Exercised by a consumer** | [A campaign travels as a portable document with a stable digest](/docs/capabilities#portable-campaign) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |
| **Exercised by a consumer** | [A game service hosts the engine behind a contract](/docs/capabilities#game-service-host) | Hosting | [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api) |
| **Implemented** | [A host checks its session persistence adapter against the port](/docs/capabilities#persistence-conformance) | Hosting | [20-contract.md#75-the-persistence-conformance-suite](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#75-the-persistence-conformance-suite) |
| **Implemented** | [The docs and the play route ship as one container image](/docs/capabilities#static-host-image) | Hosting | [20-contract.md#7-the-session-store-and-the-platform-api](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#7-the-session-store-and-the-platform-api) |
| **Implemented** | [The documentation is generated from the design and checked on every change](/docs/capabilities#documentation-gates) | Tooling | [10-design.md#31-the-capability-file](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/10-design.md#31-the-capability-file) |

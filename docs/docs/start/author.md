---
sidebar_label: Write a campaign
---

# Write a campaign

<!-- Generated from .config/Capabilities.psd1 by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

What an author can build, check and play today, and what is still being built for them.

## Start here

1. [Your first campaign, from source to regression test](/docs/guide/first-campaign)
2. [The capability map](/docs/capabilities)
3. [The story-graph kind](/docs/engine/story-graph-kind)
4. [Content packs](/docs/engine/content-packs)

## Capabilities

| Status | Capability | Area | Contract |
|---|---|---|---|
| **Exercised by a consumer** | [A story-graph campaign plays turn by turn to an ending](/docs/capabilities#story-graph-play) | Story graph | [20-contract.md#8-runtime-state-and-the-turn](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#8-runtime-state-and-the-turn) |
| **Implemented** | [A simulation campaign plays week by week](/docs/capabilities#simulation-play) | Simulation | [20-contract.md#3-the-turn-is-a-week](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#3-the-turn-is-a-week) |
| **Implemented** | [A world-graph campaign advances in tick batches](/docs/capabilities#world-graph-play) | World graph | [20-contract.md#4-the-turn-is-a-tick-batch](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#4-the-turn-is-a-tick-batch) |
| **Implemented** | [An author builds a story-graph campaign from published exports](/docs/capabilities#campaign-authoring) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |
| **Exercised by a consumer** | [A campaign travels as a portable document with a stable digest](/docs/capabilities#portable-campaign) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |
| **Implemented** | [An author runs the validator and reachability check on a campaign](/docs/capabilities#campaign-validation) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |
| **Implemented** | [An author plays, records and replays their own campaign](/docs/capabilities#author-playtest) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |
| **Implemented** | [An outside author has a path from campaign to regression test](/docs/capabilities#outside-author-path) | Authoring | [20-contract.md#19-published-narrative-authoring](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/main/design/20-contract.md#19-published-narrative-authoring) |

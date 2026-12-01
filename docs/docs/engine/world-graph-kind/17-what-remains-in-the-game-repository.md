---
title: '17. What Remains in the Game Repository'
sidebar_label: '17. What Remains in the Game Repository'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 17. What Remains in the Game Repository

This is the kind contract, not the game. **Sun Trap** — its vision, concrete content,
client specification, MVP, roadmap and balance harness — lives in
[SubZeroDev.SunTrap](https://github.com/The-Running-Dev/SubZeroDev.SunTrap), exactly as Life
in the Fast Lane does for `simulation` (10 §15).

| Lives with the game | Why not here |
|---|---|
| Concrete guest archetypes, roles, buildings, products, maps, scenarios, objectives and incidents | Campaign instances authored against §14; another game supplies different values without changing the kind |
| `ticksPerDay`, prices, curve points, utility weights and elasticity | Balance, revisited every playtest |
| The visual client and its renderer choice | 09 already fixes the client contract; the renderer is a game decision |
| The balance harness (§15) | Searches for dominant strategies — a game tool, not an engine gate |

**The TypeScript shapes live here.** `Guest`, `Building`, `WorldMap`,
`WorldGraphCampaignSource`, and every definition in §14 compile inside the engine-owned kind
the same way `simulation`'s state and content types do (10 §7, §15). Sun Trap does not keep a
second interface copy. Its existing `content-and-systems.md` draft was primary design input;
where it now disagrees, this contract is authoritative by that draft's own stated rule.

What remains with the game is the data carried by the schema and the balance decisions
behind it. That is the same contract/content split as every other kind, not a special
ownership exception for spatial games.

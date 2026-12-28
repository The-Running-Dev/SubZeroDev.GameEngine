---
title: '7.7 NPCs — Definition and Runtime State'
sidebar_label: '7.7 NPCs — Definition and Runtime State'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

### 7.7 NPCs — Definition and Runtime State

**Two of the three types below are not campaign data.** `NPCDefinition` is; `NPCState` and
`NPCMemory` are runtime state (`WorldState.npcs`, §2.2) that a `Kind.advance` reducer creates
and mutates as a game plays — the same content/state split every other section of this contract
draws (`JobDefinition` vs. `JobOpening`, §2.2 vs. §7.2, is the same pair). Placed together here
rather than split across §2 and §7 because the two are read together constantly (an NPC's
current role and memories are meaningless without its definition's `defaultRole`/tags to compare
against), and `WorldState.npcs: NPCState[]` (§2.2) already forward-referenced this exact section
before either type existed in this repository.

```typescript
interface NPCDefinition {
  id: string;
  nameKey: LocKey;
  descriptionKey: LocKey;

  defaultRole: string;
  initialRelationship: NPCRelationship;
  availability: AvailabilityRule[];
  startingMemories?: NPCMemory[];    // W105.4 — seeds NPCState.memories; absent = []

  tags: string[];
}

interface NPCState {
  id: string;
  definitionId: string;

  memories: NPCMemory[];

  currentRole: string;
  availability: AvailabilityRule[];

  flags: Record<string, boolean>;
}

/** The affective dimensions, structurally — held by actors (§6.11), not by NPCs. An NPC's own
 *  `initialRelationship` (above) is the seed an actor's own RelationshipState starts from, not
 *  a relationship the NPC itself carries. */
interface NPCRelationship {
  affinity: number;
  trust: number;
  respect: number;
  resentment: number;    // hidden — never appears in a projection
}

interface NPCMemory {
  id: string;
  aboutActorId: string;      // whom this memory concerns — §6.3's actorId
  eventId?: string;
  week: number;

  category: string;
  magnitude: number;

  descriptionKey: LocKey;
  expiresAtWeek?: number;
}

interface AvailabilityRule {
  locationId?: string;        // §7.9
  fromWeek?: number;
  toWeek?: number;
  condition?: Condition;      // §8
}
```

**`startingMemories` (W105.4; [issue #110](https://github.com/The-Running-Dev/SubZeroDev.GameOfLife/issues/110)).**
Before this amendment `NPCMemory` existed only as runtime state populated by play — a
scenario had no way to author an NPC who already remembers something at game start (a
landlord who already distrusts the player, a rival's old grudge). `startingMemories` is an
array of full `NPCMemory` values, author-supplied `id` included (the same convention every
other content id in this kind already uses — `JobDefinition.id`, `ItemDefinition.id`, and so
on — never minted by an `IdSource`). Whichever reducer first creates a `NPCState` for a given
`NPCDefinition` (§2.2's `WorldState.npcs`) seeds `memories` from this field — copied once, at
creation, the same "content declares the shape, state declares the instance" split every
content/state pair in this kind already follows (§6.7, §6.8, §6.12). Absent or empty produces
`memories: []`, today's behaviour, so no existing campaign is affected. `aboutActorId` (already
declared on `NPCMemory`, above) is ordinary authored data here, not a new field — a starting
memory almost always names `"player"` (§6.3), though nothing prevents authoring one about a
`RivalConfig.agentId` (§7.10) a scenario also declares.

**Seeded at game creation (W114).** `initialState` creates one `NPCState` per `NPCDefinition`
the campaign declares, in content order: `id` and `definitionId` are the definition's `id`
(§7.1's natural key), `memories` is seeded from `startingMemories` as above, `currentRole` is
`defaultRole`, `availability` is a copy of the authored rules, and `flags` starts empty.
`initialRelationship` is not copied onto the NPC; it seeds an actor's `RelationshipState`
(§6.11).

`WorldState.npcs: NPCState[]` (§2.2) forward-referenced this shape; it lands here. `NPCState`
holds only what genuinely belongs to the NPC — role, availability, memories — never the
affective dimensions, which `RelationshipState` (§6.11) already established live per-actor: the
same NPC can respect the player and resent a rival simultaneously.

# Red team - Local MCP server premises

Target: The five proposed local MCP premises supplied in conversation, against GameEngine @ 0f975d4f31a7f0a3bfe0a1482940273a8617aeaa. The proposal has no committed design revision. The [S192 decision record](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/90-decisions.md#L1091-L1107) identifies the transport gap.

Vendor: OpenAI

Model: GPT-6 (effort unavailable)

Date: 2026-12-11

Coverage: Partial. All five premises assessed against the player contract, campaign loading, replay, persistence, packaging and hosted dispatch. The probes used fresh engine layers over JSON-round-tripped records in memory, with a fresh session store per layer. Platform's real MCP surface used the [pinned 0.13.0 artifact](https://github.com/The-Running-Dev/SubZeroDev.Platform/blob/5cbfa9a506486d054531c0cbbff181976107a829/workloads/game-service/package.json#L23) and a recording dispatcher. No local CLI or filesystem adapter exists at this revision. No live deployment, process crash, power-loss or install test ran. The MCP, session store, portable format and save envelope tests passed (270 tests across five files).

## F1

Severity: BLOCKING

Status: unadjudicated

Claim: Editing a startup file without changing its version can silently invalidate a save's replay guarantee.

Where: Premises 2 and 4. [Content identity C23](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L138-L142), [branch invariant B1](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L2360-L2365), [save resolution](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/persistence/envelope.ts#L169-L209).

Breaks when: Start the packaged Hollow Moon 1.3.0 campaign, choose `travel-road` once, save, and rebuild the host from the JSON. In a copy of the campaign change only `campaign.content.nodes.start.choices[0].effects[2].by` from 1 to 7. Both versions validate. Load the original save and call `branch_session` at action count 1. No archive from the earlier host is present.

Consequence: Reproduced. The loaded source had `journey_turn = 1` and the full-length branch had 7. Both records reported `replayCompatible: true`. Only `kindState` differed. The unedited control produced byte-identical blobs. The [archive conflict check](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/registry/archive.ts#L329-L339) only sees a collision while the prior identity is held.

Cost: Cheap to settle before files ship. Expensive once two different campaigns have produced saves carrying the same identity.

## F2

Severity: BLOCKING

Status: unadjudicated

Claim: The single local profile and unchanged tool behavior disagree about who owns a save.

Where: Premises 1, 3 and 4. [Anonymous saves](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L2049-L2054), [tool inputs and results](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/mcp/server.ts#L33-L82), [delete checks](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/store.ts#L1407-L1419).

Breaks when: Call `start_game` without a profile, then `save_game`. Reopen the store and call `list_saves({profileId: "local"})`. Separately, start a game with `profileId: "other"`.

Consequence: Reproduced. The first list was empty. Loading by retained ID worked. Even supplying the actual timestamp, deleting under `local` returned `unknown_save`. The second save appeared under `other` alone. The tool returns only the ID on save. Losing it leaves the anonymous player with no discovery path. Assigning the omitted profile to a local default would change the documented anonymous behavior.

Cost: Cheap to classify now. Existing anonymous saves cannot reveal which profile their author intended.

## F3

Severity: BLOCKING

Status: unadjudicated

Claim: The engine and Platform already disagree about the accepted arguments to `start_game`.

Where: Premise 3 and the proposed schema ownership check. [Engine allowlist](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/mcp/server.ts#L33-L38), [ServiceContract generator](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/db63df4ea4713ccedfd473df91dfd2ab27249760/src/generate.ts#L159-L187), [request narrowing](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/db63df4ea4713ccedfd473df91dfd2ab27249760/src/rows.ts#L113-L119), [Platform validation](https://github.com/The-Running-Dev/SubZeroDev.Platform/blob/5cbfa9a506486d054531c0cbbff181976107a829/workloads/game-service/src/mcp-surface.ts#L75-L100).

Breaks when: Send `{"campaignId":"x","kindProfileData":{"x":1}}`. The pinned ServiceContract 0.13.0 artifact projects the store configuration and removes `audience`. Its schema still allows `kindProfileData`. The engine's MCP type has three fields and its handler reconstructs only those three.

Consequence: Reproduced with the actual Platform validator. The ordinary request and the extra profile data both reached the dispatcher. An extra `audience` or arbitrary `x` returned `malformed_payload` before dispatch. The engine [derives profile data separately](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/store.ts#L1191-L1197). This is a schema mismatch, with no demonstrated injection of gameplay state. Counting thirteen tools or excluding only `audience` misses it.

Cost: Cheap before a second schema ships. Later changes affect generated contracts, clients and host validation.

## F4

Severity: BLOCKING

Status: unadjudicated

Claim: The proposed startup gate attributes validation to a conversion function that discards the format version.

Where: Premise 2. [Portable conversion](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/portable/format.ts#L16-L21), [published schema](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/db63df4ea4713ccedfd473df91dfd2ab27249760/schemas/content-contract/v2/campaign.json#L1-L19), [validation tiers C15 and C16](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L101-L107).

Breaks when: Change only Hollow Moon's `formatVersion` from 2 to 999. Run `fromPortable`, then `buildValidatedContentRegistry` over the result.

Consequence: Reproduced. Both steps succeeded despite the schema's `const: 2`. A missing start node failed registry validation with `dangling_reference`. Two individually valid copies together failed with `duplicate_campaign_id`, and 100 copies produced 99 errors. An empty registry succeeded. File shape, combined registry errors, warnings and zero inputs have different outcomes. The proposed gate leaves unsupported formats playable.

Cost: Cheap at the startup boundary. Later, accepted files become a compatibility commitment.

## F5

Severity: STRUCTURAL

Status: unadjudicated

Claim: A newer engine version alone cannot establish whether an older file will load.

Where: Premise 4. [C12–C14](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L90-L99), [version tests](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/persistence/envelope.test.ts#L151-L171), [stored record](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/types.ts#L122-L133).

Breaks when: Reopen a 1.3.0 save with only Hollow Moon 1.4.0 registered and no migration, or with a different campaign ID. Neither experiment changes the engine.

Consequence: Reproduced `save_requires_migration` and `unknown_campaign`, respectively. The package version is informational. Even a successful migration can disable replay. The engine's save envelope also has no version field for the host's outer file layout. A promise bounded by the existing migration rules includes explicit refusals.

Cost: Cheap to distinguish the guarantees before release. Costly after files depend on an implicit outer layout.

## F6

Severity: STRUCTURAL

Status: unadjudicated

Claim: A local save can restore an audience and profile that the MCP start path did not select.

Where: Premises 1, 3 and 4. [Envelope checksum](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/persistence/envelope.ts#L51-L65), [restore](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/store.ts#L1357-L1373), [view](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/store.ts#L1111-L1115).

Breaks when: Change only the outer stored record's `audience` from `player` to `ai` and retain a non-default profile. Leave the inner blob untouched. Call `load_game` with the ID.

Consequence: Reproduced with a record adapter returning that data. The new session persisted `ai` and the other profile. The checksum still passed. The current three kinds do not expose additional view fields in this experiment. The player-only assumption can nevertheless be broken at the session boundary without an audience argument. No deployed file vulnerability is claimed.

Cost: Cheap to settle the trust placed in local records now. Later, previously accepted records become ambiguous.

## F7

Severity: STRUCTURAL

Status: unadjudicated

Claim: One user can run two stdio clients against one directory. The in-process lock then cannot enforce conditional deletion.

Where: Premises 1 and 4. [Delete precondition](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L2103-L2118), [D1–D3](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/design/20-contract.md#L2353-L2359), [store lock](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/core/session/store.ts#L1399-L1424).

Breaks when: Two independent session layers read the same save and timestamp before either removes it. In a deliberately incomplete shared adapter, removal succeeds even on a missing key. The same pair of calls was also tried on one layer.

Consequence: Both independent calls reported success for one deletion. On one layer only the first succeeded and the second returned `unknown_save`. This demonstrates the limit of the engine lock. No actual file adapter was tested. The premises also leave visibility of a partially written record after interruption unspecified.

Cost: Cheap while the directory ownership and write semantics are undecided. Expensive to diagnose after intermittent data loss.

## F8

Severity: STRUCTURAL

Status: unadjudicated

Claim: Identical game operations do not define the SDK's request descriptors, results or failures.

Where: Premise 3. [Hosted HTTP mapping](https://github.com/The-Running-Dev/SubZeroDev.Platform/blob/5cbfa9a506486d054531c0cbbff181976107a829/workloads/game-service/src/lifecycle.ts#L175-L226), [void conversion](https://github.com/The-Running-Dev/SubZeroDev.Platform/blob/5cbfa9a506486d054531c0cbbff181976107a829/workloads/game-service/src/dispatch.ts#L143-L149), [error rows](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/db63df4ea4713ccedfd473df91dfd2ab27249760/src/rows.ts#L135-L156), [MCP tool schema](https://modelcontextprotocol.io/specification/2025-11-25/schema#tool), [MCP structured content](https://modelcontextprotocol.io/specification/2025-11-25/server/tools#structured-content).

Breaks when: Compare the pinned descriptors with MCP 2025-11-25. Only `start_game` uses a root reference without the required top-level object type. A successful `list_saves` returns an array, while `delete_save` resolves to JavaScript `undefined` and Platform encodes it as JSON `null`. Neither raw result fits an object-valued `structuredContent`. A simulated rejected write raised `storage_failure` on `save_game`, whose generated error row lists only `unknown_session`.

Consequence: A client cannot derive a single interoperable representation from “same results.” A comparison limited to the listed per-operation errors would also omit a reproduced disk-write failure path. Platform's global error mapping is separate from those rows. No live SDK failure was tested.

Cost: Cheap at the initial protocol boundary. Costly once clients depend on different encodings.

## F9

Severity: LOCAL

Status: unadjudicated

Claim: The stated packaging reason for excluding all TypeScript-built campaigns is false.

Where: Premises 2 and 5. [Public exports](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/index.ts#L44-L54), [S192 composition](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/src/mcp/agent-journey.test.ts#L47-L58), [package manifest](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/blob/0f975d4f31a7f0a3bfe0a1482940273a8617aeaa/src/engine/package.json).

Breaks when: Inspect Platform's vendored `the-running-dev-game-engine-0.18.0.tgz`. Its `dist/index.js` exports `buildWorldGraphMvpCampaign` and its compiled campaign module is present. S192 uses that builder. The package also has Hollow Moon JSON, requires Node 24 or newer and has no `bin` entry.

Consequence: The JSON-only restriction is a scope choice. Package contents cannot justify it. Running the proposed command against the current package cannot exercise the server.

Cost: Cheap now. A false premise carried into package acceptance could treat an existing public export as a regression.

---
title: '12. Reason Codes, State Changes, Messages'
sidebar_label: '12. Reason Codes, State Changes, Messages'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 12. Reason Codes, State Changes, Messages

Kind-agnostic base vocabulary; kinds extend it (`Kind.reasonCodes`). Clients never
string-match English (games/04-engine-specification.md §2.3).

```typescript
type LocKey = string;            // key into the string table; stable, additive, never renamed;
                                 // `~` is reserved for response aliases (§7) — see below
type ReasonCode = string;        // stable, machine-readable; additive, never renamed

const BASE_REASON_CODES = [
  // the original seven — the kind-agnostic play vocabulary
  "action_not_available", "unknown_action", "requirement_unmet",
  "session_ended", "read_only_field", "check_succeeded", "check_failed",
  // the pure engine kernel: createGame / submitAction / deserialize rejections
  "unknown_campaign", "unknown_kind", "invalid_state",
  // registry assembly (§10.1)
  "string_conflict", "protected_string_key", "duplicate_campaign_id",
  // the core's own Tier-1 checks (§11, §17)
  "invalid_identifier", "invalid_loc_key", "missing_string_key",
  "missing_kind_reason_message",
  // the profile store (§7.1) — mirrors ProfileWarningCode
  "profile_missing", "profile_corrupt", "profile_write_failed",
  "profile_kind_data_unreadable", "profile_kind_data_rejected",
  // the save-load boundary (§10.2)
  "save_requires_migration", "migration_failed",
  // host persistence (§7.2)
  "unknown_session", "unknown_save", "storage_failure", "concurrent_modification",
  // session lifecycle (§7.4)
  "invalid_fork_point", "history_not_replayable",
  // the audit vocabulary — a `StateChange.reason`, not a rejection (below)
  "achievement_unlocked",
  // content-pack resolution (11 §7) — `resolvePacks`, `registry/packs.ts`
  "pack_kind_mismatch", "duplicate_campaign_id_in_pack", "pack_dependency_missing",
  "pack_dependency_version_conflict", "pack_dependency_cycle", "pack_override_unexpected",
  // campaign composition (§10.4) — registry build, before validation
  "include_missing", "include_version_mismatch", "include_kind_mismatch", "include_cycle",
  "include_alias_collision", "attachment_host_missing", "compose_unsupported",
  "reserved_version_identifier",
  // content epochs (16 §4.3, §5.4) — publish and adoption
  "content_version_conflict", "content_kind_changed", "content_not_adoptable",
  "content_incompatible",
  // durable epochs (§4; 16 §4.3, §5.1, §7) — publish, restore and the host's catalog
  "content_provenance_missing", "historical_string_collision", "epoch_unsupported",
  "campaign_version_unsupported",
  // host-reported results (S184) — refusals of `Engine.reportResult`
  "no_pending_result", "invalid_result", "stale_result",
  // the local MCP host (§13.3) — a tool call whose arguments fail its input schema
  "invalid_arguments",
] as const;
```

> **The base set grows; it was never fixed at the MVP.** The original seven were the
> vocabulary one *turn* needs. Everything after them was added by a unit that found a
> cross-kind failure mode with no code that fitted — the kernel's three rejections, registry
> assembly's three, the core's own Tier-1 four, the profile store's five, the save
> boundary's two, host persistence's four, session lifecycle's one, the audit vocabulary's
> one, content-pack resolution's six, campaign composition's seven, content epochs' four, and
> durable epochs' four, and host-reported results' three (S184: the refusals of
> `Engine.reportResult`, which only a host reaches), and the local MCP host's one
> (`invalid_arguments`, §13.3; designed 2026-12-11, not built). That is the intended
> shape: a code is registered when a real caller produces it, not pre-declared from this list.
> `campaign_version_unsupported` is the one base code the engine does not itself produce: a
> host answers it (409) when a request names a version whose restore was `unsupported` (§4),
> and it is registered here so its message ships with the core rather than with each host. It
> is distinct from a host's own `campaign_version_unavailable`, which means the version is not
> offered at all.
> Composition's seven were the one batch this contract named before their caller existed; they
> were specified with that caller (§10.4), and W120 shipped them in `reasons.ts`. Because `ReasonCode` is *additive, never
> renamed* (above), growth costs nothing — a client switching on a code it has never seen
> falls through to the localized message, which the core ships for every base code. Expect
> this list to keep growing, and keep it in step with
> `src/engine/src/core/kernel/reasons.ts`, which is where the shipped set and its messages
> actually live.

**The core ships their strings.** Every base code has a default-English message under a
**reserved `core.reason.*` namespace** (`core.reason.unknown_action`, …), shipped with the
engine. Registry construction (§10.1) merges core strings with kind and campaign strings
and **rejects any attempt to write a reserved key** — a campaign cannot restyle what
an engine-level error says, because clients and tooling depend on those meanings being
stable. A key is reserved if it starts with `core.reason.`, or is any other key in the core
catalog, or is a key in a registered kind's `reasonMessages`; the rejection is
`protected_string_key` with `details.reason: "engine_reserved"`. **A key containing `~` is
rejected too**, with `details.reason: "response_alias_namespace"`: that character is where
response aliases live (§7), and no engine key contains it — a test asserts so. The shape check
that already exists, `LOC_KEY_SHAPE` in `src/engine/src/core/validation/tiered.ts`, is
enforced for `titleKey` only and excludes `~` there; the reservation above is what covers every
other authored key. `ContentArchive.publish` applies both rules; `restore` tolerates a key that
was not reserved at publication (§4, `historical_string_collision`), because refusing it would
strand a session that was legal when it began. Kinds own the strings for codes *they* add (`Kind.reasonCodes`); campaigns own
their narrative strings. **Validation fails if any registered reason code has no localized
message** — that is what makes "clients never string-match English" enforceable rather than
aspirational.

```typescript

interface StateChange {
  path: string;                  // audit record, not a write path (games/04-engine-specification.md §10.4)
  op: "set" | "increment" | "decrement";
  value: string | number | boolean;
  previous?: string | number | boolean;
  reason: ReasonCode;
  visible: boolean;
}

interface OutcomeMessage {
  key: LocKey;
  params?: Readonly<Record<string, string | number>>;
  tone?: "neutral" | "positive" | "negative" | "absurd";
  visible: boolean;
}

interface CommandResult<T> { ok: boolean; value?: T; errors: ValidationError[]; warnings: ValidationWarning[]; }
interface ActionResult extends CommandResult<GameState> { changes: StateChange[]; messages: OutcomeMessage[]; }
```

`StateChange` is an **audit record emitted by typed reducers**, never the mutation
mechanism — the discipline the simulation kind arrived at (games/04-engine-specification.md §10.4). It feeds
history and the transparency requirement; `visible` gates what a client receives, and the
session store applies that gate (§7).

> **`StateChange` is not logging.** It is a domain record: localized, returned in
> `AdvanceResult`, persisted by what the store keeps, and shown to players. Operational
> logging and tracing is a **separate channel** that is emitted to a sink, never returned,
> never localized, and free to be discarded entirely with no behavioural difference —
> [`05-observability.md`](../05-observability.md) §1 draws the line and §2 explains why
> merging the two would break determinism.

**Two `StateChange` shapes are conventions this platform invented rather than derived from
the ancestor**, both real in code and load-bearing before either was written down here —
[`03-story-graph-kind.md`](../03-story-graph-kind.md) §7's `achievement_unlocked` and §5's
`consequence_applied`. Restated exactly as the code emits them, kind-agnostic in structure
even though the two examples are both story-graph's:

```typescript
// An achievement unlock (03 §7). The path reuses the condition-field name (§18) an
// `achieved.<id>` check already reads, so unlocking and querying agree on one name.
{ path: `achieved.${achievementId}`, op: "set", value: true,
  reason: "achievement_unlocked", visible: true }

// A variable write from resolving consequences (03 §5). One coalesced change per
// touched variable per batch, not one per typed op — `op` is always "set" regardless of
// which increment/decrement/set operations actually ran, because 03 §5's clamp-after-
// all-effects rule means an intermediate op has no individually meaningful audit value.
// `previous` is the pre-batch value; `visible` mirrors the variable's own declaration.
{ path: `var.${name}`, op: "set", value: <final value>, previous: <pre-batch value>,
  reason: "consequence_applied", visible: <declaration's own `visible`> }
```

Both are conventions, not requirements — a future kind may need a different shape for an
analogous concept, provided it documents that shape here the same way. What they fix is the
*pattern*: an audit record's `path` names the thing that changed using the same string a
`Condition` would read to check it, and `reason` identifies *why* using a stable code a
kind-agnostic session store (or a client) can switch on without string-matching prose.

> **A `StateChange.reason` is a registered `ReasonCode` like any other, and both of these
> are registered.** `StateChange.reason` is typed `ReasonCode`, and `visible` gates client
> display — so an audit record can reach a client exactly the way a rejection can, and owes
> a resolvable message for the same reason. Neither of the two above had one until
> reconciliation registered them, which is why this is now stated rather than assumed:
> `achievement_unlocked` is **base** vocabulary (`core.reason.achievement_unlocked`) because
> the session store's profile upsert (§7.1) switches on it without knowing which kind
> emitted it, while `consequence_applied` is **kind-owned**
> (`story-graph.reason.consequence_applied`, `src/engine/src/kinds/story-graph/reasons.ts`) because only
> that kind has a consequence. A kind inventing a third audit reason registers it the same
> way; there is no separate audit namespace exempt from §12's completeness rule.

**Kind-owned reason codes carry their own `messageKey` namespace, distinct from event
names.** A kind's `Kind.reasonCodes` need a localized message the same way the base set
does (above), and the convention is `<kindId>.reason.<code>` — no `kind.` wrapper, unlike
[`05-observability.md`](../05-observability.md) §9's *event* namespace,
`kind.<kindId>.<event>`. The two are easy to conflate because they differ only by one
segment, which is exactly why this needs stating rather than assuming: a reason-code
message key and an event name are different vocabularies serving different consumers
(one renders to a player, one traces a resolution), and neither is a namespace *for* the
other. `story-graph.reason.unknown_condition_field`
(`src/engine/src/kinds/story-graph/reasons.ts`) is the shipping example — a code this kind adds for a
condition-evaluation failure with no analogue in the base set, so it has no home but a
kind-owned namespace.

---

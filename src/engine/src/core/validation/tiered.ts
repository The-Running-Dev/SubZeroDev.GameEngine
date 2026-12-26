/**
 * The Tier 1 / Tier 2 framework.
 *
 * Contract: `04-core.md` §11, §17.
 *
 * `Campaign.content: unknown` is opaque to the core by design, so node/choice/variable
 * ids, referential integrity, and everything else buried inside a campaign's own content
 * can only be checked by that campaign's own kind, via `Kind.validateCampaign` — this
 * module delegates to it. What's checked here directly is the one identifier and the one
 * `LocKey` the core touches on every campaign regardless of kind: `Campaign.id` and
 * `Campaign.titleKey`.
 *
 * Tier 2's named examples (unreachable content, unexpected cycles, `no_reachable_choice`)
 * are all story-graph-specific graph-topology concerns — the core has no Tier-2 checks of
 * its own; a kind's warnings are collected and passed through unchanged.
 */

import type { BuiltCampaign, Campaign, CampaignAttachment, CampaignProvenance, ContentRegistry } from "../registry/types.js";
import { canonicalDigest } from "../registry/archive.js";
import { buildContentRegistry } from "../registry/build.js";
import { composeCampaigns, compositionClosure, type FindingOrigins } from "../registry/compose.js";
import { resolvePacks, type ContentPack } from "../registry/packs.js";
import type { Kind, KindId, KindRegistry } from "../kernel/types.js";
import type { CommandResult } from "../kernel/reasons.js";
import type { LocKey } from "../localization/types.js";
import type { ValidationError, ValidationWarning } from "./types.js";

/** 04 §17: campaign ids are kebab-case. */
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * 04 §17: `LocKey`s are dotted, `type.id[.field]` — two or three lowercase segments, each
 * drawn from the same ASCII `[a-z0-9_-]` every id uses (the general rule, not just the
 * `event.pipe_disaster.title`-style examples the table happens to show).
 */
const LOC_KEY_SHAPE = /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*){1,2}$/;

function validateCoreOwnedFields(campaign: Campaign, strings: ReadonlyMap<string, string>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!KEBAB_CASE.test(campaign.id)) {
    errors.push({ code: "invalid_identifier", messageKey: "core.reason.invalid_identifier", path: campaign.id });
  }

  if (!LOC_KEY_SHAPE.test(campaign.titleKey)) {
    errors.push({ code: "invalid_loc_key", messageKey: "core.reason.invalid_loc_key", path: campaign.titleKey });
  } else if (!strings.has(campaign.titleKey)) {
    errors.push({ code: "missing_string_key", messageKey: "core.reason.missing_string_key", path: campaign.titleKey });
  }

  return errors;
}

/** Registry assembly's own refusals (`registry/build.ts`): each names a campaign or a key. */
function attributeAssembly(errors: readonly ValidationError[], composed: readonly BuiltCampaign[], origins: FindingOrigins): void {
  for (const error of errors) {
    if (error.code === "duplicate_campaign_id") {
      origins.set(error, { campaignIds: [error.path!], campaignId: error.path! });
    } else if (error.code === "protected_string_key") {
      const id = String(error.details?.campaignId);
      origins.set(error, { campaignIds: [id], campaignId: id });
    } else if (error.code === "string_conflict") {
      const holders = composed.filter(({ strings }) => strings.has(error.path!)).map(({ campaign }) => campaign.id);
      if (holders.length > 0) origins.set(error, { campaignIds: holders });
    }
  }
}

/**
 * 04 §10.4: `att` is reserved as a dot-separated build-metadata identifier, because an applied
 * attachment stamps `att.<h>` there. Only build metadata is read — a prerelease `-att` is not
 * refused — and only a whole identifier matches, so `+attic` and `+x-att` are not refused.
 * Checked on the **authored** version, in both validated entry points.
 */
function reservedVersionErrors(authoredVersions: ReadonlyMap<string, string>): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const [id, version] of authoredVersions) {
    const plus = version.indexOf("+");
    if (plus === -1) continue;
    if (version.slice(plus + 1).split(".").includes("att")) {
      errors.push({
        code: "reserved_version_identifier",
        messageKey: "core.reason.reserved_version_identifier",
        path: id,
        details: { version },
      });
    }
  }
  return errors;
}

/** The `att.<h>` suffix (04 §10.4) appended as build metadata — never a second `+`. */
function stampVersion(authored: string, hash: string): string {
  return authored.includes("+") ? `${authored}.att.${hash}` : `${authored}+att.${hash}`;
}

/**
 * 04 §10.4: every campaign an attachment **reaches** — its own attachments, and those of every
 * module it composes (through an include or through an attachment), transitively — freezes
 * under `<authored>+att.<h>`, `<h>` being the first 12 hex digits of `canonicalDigest` over the
 * reaching attachments in argument order. Runs only after composition succeeded, so the
 * include graph is known to be acyclic and every referenced module present.
 */
function stampReachedVersions(
  composed: readonly BuiltCampaign[],
  source: readonly BuiltCampaign[],
  attachments: readonly CampaignAttachment[],
): BuiltCampaign[] {
  if (attachments.length === 0) return [...composed];

  const byId = new Map<string, Campaign>();
  for (const { campaign } of source) if (!byId.has(campaign.id)) byId.set(campaign.id, campaign);
  const indicesByHost = new Map<string, number[]>();
  attachments.forEach((attachment, index) => {
    const list = indicesByHost.get(attachment.hostCampaignId);
    if (list) list.push(index);
    else indicesByHost.set(attachment.hostCampaignId, [index]);
  });

  const reach = new Map<string, ReadonlySet<number>>();
  const reachOf = (id: string): ReadonlySet<number> => {
    const known = reach.get(id);
    if (known) return known;
    const own = indicesByHost.get(id) ?? [];
    const set = new Set<number>(own);
    const modules = [
      ...(byId.get(id)?.includes ?? []).map((include) => include.ref.id),
      ...own.map((index) => attachments[index]!.include.ref.id),
    ];
    for (const moduleId of modules) for (const index of reachOf(moduleId)) set.add(index);
    reach.set(id, set);
    return set;
  };

  return composed.map((built) => {
    const reaching = [...reachOf(built.campaign.id)].sort((a, b) => a - b);
    if (reaching.length === 0) return built;
    const hash = canonicalDigest(reaching.map((index) => attachments[index]!)).slice(0, 12);
    return { ...built, campaign: { ...built.campaign, version: stampVersion(built.campaign.version, hash) } };
  });
}

/**
 * 04 §12's completeness promise — "validation fails if any registered reason code has no
 * localized message" — checked against the kind's own `reasonMessages` (`kernel/types.ts`),
 * not the merged registry: a kind with a gap in its own table must fail even before its
 * messages ever reach `buildContentRegistry`'s merge.
 */
function missingReasonCodeMessages(kind: Kind<unknown>): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const code of kind.reasonCodes) {
    const key: LocKey = `${kind.id}.reason.${code}`;
    if (!kind.reasonMessages.has(key)) {
      errors.push({
        code: "missing_kind_reason_message",
        messageKey: "core.reason.missing_kind_reason_message",
        path: key,
        details: { kindId: kind.id },
      });
    }
  }
  return errors;
}

/**
 * The only sanctioned path to a frozen `ContentRegistry`: every campaign's Tier-1 checks
 * (core-owned, above, plus its kind's own `validateCampaign`) must pass before
 * `buildContentRegistry` (`registry/build.ts`, W4) is ever called. If any Tier-1 error
 * exists anywhere in the batch, the registry is never built — "an unvalidated registry
 * can never be frozen" holds by construction for anyone entering through this function.
 *
 * `buildContentRegistry` itself is untouched and still exported — a lower-level primitive
 * this function's own success path delegates to, once validation has cleared.
 *
 * Threads each *used* kind's `reasonMessages` into `buildContentRegistry`'s own
 * `kindMessages` param, and — per kind, once, not once per campaign — runs
 * `missingReasonCodeMessages` so a kind that declares a `reasonCodes` entry with no
 * matching message fails registry construction instead of silently never resolving (04
 * §12). Only kinds actually referenced by `builtCampaigns` are checked and threaded; a
 * kind never used in this batch (including a `KindRegistry` test double missing some of
 * its entries) is never touched.
 *
 * Composes first (04 §10.4, W120): a campaign that declares `includes` is validated and
 * frozen with its modules merged into its `content`, by `composeValidateAndAssemble` below.
 *
 * `attachments` (S141) are the ones a publication carries, applied in the order given exactly
 * as the pack path applies them; every campaign they reach is stamped with a derived version
 * (04 §10.4). Absent or empty, the registry is the one this function built before.
 */
export function buildValidatedContentRegistry(
  builtCampaigns: readonly BuiltCampaign[],
  kinds: KindRegistry,
  attachments: readonly CampaignAttachment[] = [],
): CommandResult<ContentRegistry> {
  // Unpacked, a campaign's authored version is the version it was built with (04 §10.4); an
  // attachment that reaches it stamps it after composition.
  const authoredVersions = new Map(builtCampaigns.map(({ campaign }) => [campaign.id, campaign.version] as const));
  return composeValidateAndAssemble(builtCampaigns, kinds, authoredVersions, attachments, true);
}

/**
 * `buildValidatedContentRegistry` with each error and warning's campaigns recorded beside it
 * (04 §13.5), for the checker under `src/cli/`. Internal: exported from no package entry.
 */
export function buildValidatedContentRegistryWithOrigins(
  builtCampaigns: readonly BuiltCampaign[],
  kinds: KindRegistry,
): { readonly result: CommandResult<ContentRegistry>; readonly origins: FindingOrigins } {
  const authoredVersions = new Map(builtCampaigns.map(({ campaign }) => [campaign.id, campaign.version] as const));
  const origins: FindingOrigins = new Map();
  return { result: composeValidateAndAssemble(builtCampaigns, kinds, authoredVersions, [], true, origins), origins };
}

/**
 * *Compose, validate, assemble* (04 §11) — both entry points' shared body. Composition runs
 * first (04 §10.4): its failures are Tier 1 errors in the same list, and nothing is validated
 * against content play would never see. Each campaign then validates **as composed**, against
 * its own strings united with every module's it composed, and the registry is assembled from
 * the composed campaigns with each one's own strings.
 */
function composeValidateAndAssemble(
  builtCampaigns: readonly BuiltCampaign[],
  kinds: KindRegistry,
  authoredVersions: ReadonlyMap<string, string>,
  attachments: readonly CampaignAttachment[],
  stamp: boolean,
  origins?: FindingOrigins,
): CommandResult<ContentRegistry> {
  const reserved = reservedVersionErrors(authoredVersions);
  for (const error of reserved) origins?.set(error, { campaignIds: [error.path!], campaignId: error.path! });
  const composition = composeCampaigns({ builtCampaigns, authoredVersions, attachments }, kinds, origins);
  if (!composition.ok || !composition.value) {
    return { ok: false, errors: [...reserved, ...composition.errors], warnings: composition.warnings };
  }
  // The pack path never stamps again: its versions are already the resolution id (04 §10.4).
  const composed = stamp
    ? stampReachedVersions(composition.value.builtCampaigns, builtCampaigns, attachments)
    : composition.value.builtCampaigns;
  const validationStrings = composition.value.validationStrings;

  const errors: ValidationError[] = [...reserved];
  const warnings: ValidationWarning[] = [];
  const checkedKindIds = new Set<KindId>();
  const kindMessages: ReadonlyMap<LocKey, string>[] = [];

  // A campaign is validated as composed, so what a finding on it arose from is that campaign and
  // every module composed into it: the finding may come from any of them.
  const includesOf = (id: string): string[] =>
    builtCampaigns.find(({ campaign }) => campaign.id === id)?.campaign.includes?.map(({ ref }) => ref.id) ?? [];
  const attribute = (findings: readonly (ValidationError | ValidationWarning)[], id: string): void => {
    if (!origins) return;
    const campaignIds = compositionClosure(id, includesOf);
    for (const finding of findings) origins.set(finding, { campaignIds, campaignId: id });
  };

  composed.forEach(({ campaign }, index) => {
    const strings = validationStrings[index]!;
    const coreErrors = validateCoreOwnedFields(campaign, strings);
    errors.push(...coreErrors);
    attribute(coreErrors, campaign.id);

    const kind = kinds[campaign.kindId];
    if (!kind) {
      const error: ValidationError = { code: "unknown_kind", messageKey: "core.reason.unknown_kind", path: campaign.kindId };
      errors.push(error);
      attribute([error], campaign.id);
      return;
    }

    if (!checkedKindIds.has(kind.id)) {
      checkedKindIds.add(kind.id);
      errors.push(...missingReasonCodeMessages(kind));
      kindMessages.push(kind.reasonMessages);
    }

    const kindResult = kind.validateCampaign(campaign, strings);
    errors.push(...kindResult.errors);
    warnings.push(...kindResult.warnings);
    attribute([...kindResult.errors, ...kindResult.warnings], campaign.id);
  });

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const built = buildContentRegistry(composed, kindMessages);
  if (!built.ok) {
    if (origins) attributeAssembly(built.errors, composed, origins);
    return { ok: false, errors: built.errors, warnings };
  }

  // Provenance is each campaign's validation table — its own strings united with every
  // module's it composed — and the attachments it received (20-contract §10.1). For a pack
  // registry that table is the whole fold, which carries no engine message: packs cannot
  // write one (`registry/packs.ts`).
  const provenance = new Map<string, CampaignProvenance>();
  composed.forEach(({ campaign }, index) => {
    provenance.set(campaign.id, {
      strings: validationStrings[index]!,
      attachments: attachments.filter((attachment) => attachment.hostCampaignId === campaign.id),
    });
  });

  // `built.ok` was just checked; `value` is always set on that branch (registry/build.ts's
  // own contract) — TS doesn't discriminate CommandResult's `ok` from a plain `boolean`.
  return { ok: true, value: { ...(built.value as ContentRegistry), provenance }, errors: [], warnings };
}

/**
 * The sanctioned path from an ordered pack set (11 §3) to a validated, frozen registry —
 * the two-stage sequence `resolvePacks` then `buildValidatedContentRegistry` folded
 * together, with the fold's `ResolutionId` reattached. Neither stage can do this alone:
 * `resolvePacks` runs no `Kind.validateCampaign` (11 §3), and `buildValidatedContentRegistry`
 * "knows no packs exist" so it has nothing to stamp `resolution` with (04 §10.1).
 *
 * Fails at whichever stage fails, reporting only that stage's errors and no registry — the
 * fold's own Tier 1 checks (§7: kind/campaign mismatch, dependency conflicts, cycles,
 * protected-string writes) short-circuit before a single campaign is ever validated.
 * Tier 2 warnings from both stages are combined into one result, never one discarded for
 * the other.
 *
 * Every campaign is validated against the *folded* string table, not its own pack's —
 * the same table 11 §3's per-key replace produces, so a campaign whose `titleKey` resolves
 * only through a later pack's contribution validates the same as one whose own pack always
 * carried it.
 */
export function buildValidatedPackRegistry(
  packs: readonly ContentPack[],
  kinds: KindRegistry,
): CommandResult<ContentRegistry> {
  const folded = resolvePacks(packs);
  if (!folded.ok || !folded.value) {
    return { ok: false, errors: folded.errors, warnings: folded.warnings };
  }
  const { campaigns, strings, resolution, authoredVersions, attachments } = folded.value;
  // Optional on the type, but never absent on a folded registry (04 §10.1) — asserted
  // rather than spread away, so the reattachment below cannot silently become a no-op.
  if (resolution === undefined) throw new Error("buildValidatedPackRegistry: expected the fold to name its resolution");

  // The pin is checked against each campaign's authored version, never the stamped
  // resolution id (04 §10.4); attachments apply to whichever campaign holds the host id
  // after the fold (11 §3a).
  const validated = composeValidateAndAssemble(
    Array.from(campaigns.values(), (campaign) => ({ campaign, strings })),
    kinds,
    authoredVersions,
    attachments,
    false,
  );
  if (!validated.ok || !validated.value) {
    return { ok: false, errors: validated.errors, warnings: [...folded.warnings, ...validated.warnings] };
  }

  return {
    ok: true,
    value: { ...validated.value, resolution },
    errors: [],
    warnings: [...folded.warnings, ...validated.warnings],
  };
}

/**
 * The campaign checker (design 19 §3): parsed documents in, findings out. No I/O and no
 * transport. It runs what `game-engine mcp` runs over its named inputs — the pinned schema,
 * `fromPortable`, the duplicate-id rule and one combined registry build — and `mcp`'s startup
 * check is this.
 *
 * Contract: `design/20-contract.md` §13.5. Every registry finding is one of the combined build's,
 * and names its inputs from the provenance that build records; no document is built alone.
 */

import type { KindRegistry } from "../../core/kernel/types.js";
import type { FindingOrigins } from "../../core/registry/compose.js";
import type { BuiltCampaign, ContentRegistry } from "../../core/registry/types.js";
import { buildValidatedContentRegistryWithOrigins } from "../../core/validation/tiered.js";
import type { ValidationError, ValidationWarning } from "../../core/validation/types.js";
import { fromPortable, type PortableCampaign } from "../../portable/format.js";
import { compileCampaignSchema } from "../mcp/campaign-schema.js";

export type CheckStage = "read" | "json" | "schema" | "convert" | "duplicate_id" | "registry" | "platform" | "directory" | "evidence";

export interface CheckFinding {
  readonly stage: CheckStage;
  /** The inputs it arose from, in input order. */
  readonly inputs: readonly string[];
  /** Registry findings only: the campaign being checked or composed, when there is one. */
  readonly campaignId?: string;
  readonly message: string;
  readonly code?: string;
  readonly path?: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
}

export interface CheckDocument {
  /** What a finding names this document by. */
  readonly input: string;
  readonly document: unknown;
}

export interface CheckedDocuments {
  readonly errors: readonly CheckFinding[];
  readonly warnings: readonly CheckFinding[];
  /** The campaigns that converted and whose id no other document claims. */
  readonly campaigns: readonly { readonly input: string; readonly built: BuiltCampaign }[];
  /** Present only when there is no error at all. */
  readonly registry?: ContentRegistry;
}

function registryFindings(
  findings: readonly (ValidationError | ValidationWarning)[],
  origins: FindingOrigins,
  campaigns: CheckedDocuments["campaigns"],
): CheckFinding[] {
  return findings.map((finding) => {
    const origin = origins.get(finding);
    const from = origin === undefined ? undefined : new Set(origin.campaignIds);
    const named = campaigns.filter(({ built }) => from === undefined || from.has(built.campaign.id));
    const where = finding.path === undefined ? "" : ` at ${finding.path}`;
    const details = finding.details === undefined ? "" : ` ${JSON.stringify(finding.details)}`;
    return {
      stage: "registry",
      // An origin naming no document here (nothing raises one) falls back to every input.
      inputs: (named.length > 0 ? named : campaigns).map(({ input }) => input),
      ...(origin?.campaignId === undefined ? {} : { campaignId: origin.campaignId }),
      message: `${finding.code}${where}${details}`,
      code: finding.code,
      ...(finding.path === undefined ? {} : { path: finding.path }),
      ...(finding.details === undefined ? {} : { details: finding.details }),
    };
  });
}

/**
 * Checks `documents` as one set. `unreadable` carries the findings of inputs that never became a
 * document, so the set is still checked and one run names every bad input.
 */
export function checkDocuments(
  documents: readonly CheckDocument[],
  kinds: KindRegistry,
  unreadable: readonly CheckFinding[] = [],
): CheckedDocuments {
  const checkSchema = compileCampaignSchema();
  const errors: CheckFinding[] = [...unreadable];
  const converted: { input: string; built: BuiltCampaign }[] = [];

  for (const { input, document } of documents) {
    const schema = checkSchema(document);
    if (!schema.ok) {
      for (const error of schema.errors) errors.push({ stage: "schema", inputs: [input], ...error });
      continue;
    }
    try {
      converted.push({ input, built: fromPortable(document as PortableCampaign).built });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      errors.push({ stage: "convert", inputs: [input], message: `cannot be converted: ${reason}` });
    }
  }

  // A duplicate id refuses every document that contributed it; the registry build would report
  // the id once, with no document to name.
  const byId = new Map<string, string[]>();
  for (const { input, built } of converted) byId.set(built.campaign.id, [...(byId.get(built.campaign.id) ?? []), input]);
  const campaigns = converted.filter(({ built }) => (byId.get(built.campaign.id) ?? []).length === 1);
  for (const [id, contributors] of byId) {
    if (contributors.length < 2) continue;
    for (const input of contributors) {
      const others = contributors.filter((other) => other !== input).join(", ");
      errors.push({ stage: "duplicate_id", inputs: [input], message: `campaign id ${JSON.stringify(id)} is also named by ${others}` });
    }
  }

  const { result, origins } = buildValidatedContentRegistryWithOrigins(
    campaigns.map(({ built }) => built),
    kinds,
  );
  errors.push(...registryFindings(result.errors, origins, campaigns));
  const warnings = registryFindings(result.warnings, origins, campaigns);
  const registry = errors.length === 0 && result.ok ? result.value : undefined;
  return { errors, warnings, campaigns, ...(registry === undefined ? {} : { registry }) };
}

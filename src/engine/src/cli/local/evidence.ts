/**
 * Steps 6 and 7 of design 18 §5: every epoch file restored into an archive over the active
 * registry, then every save's references checked against it. Writes nothing. Every outcome of a
 * step is collected before any is acted on. `mcp` refuses a start on what this finds, and
 * `check --data` reports it (04 §13.6).
 */

import type { KindRegistry } from "../../core/kernel/types.js";
import { createContentArchive, type ContentArchive } from "../../core/registry/archive.js";
import type { ContentRegistry } from "../../core/registry/types.js";
import { restoreEpochFiles, type NamedInput } from "./epochs.js";
import { verifySaves } from "./saves.js";

export interface Evidence {
  readonly archive: ContentArchive;
  /** Keys (`epochKey`) whose epoch is unsupported by this build, with the sentence saying so. */
  readonly unsupported: ReadonlyMap<string, string>;
  /** Keys (`epochKey`) a loadable save references. */
  readonly referenced: ReadonlySet<string>;
}

export type EvidenceInspection =
  | { readonly ok: true; readonly notes: readonly string[]; readonly evidence: Evidence }
  | {
      readonly ok: false;
      /** Diagnostics that refuse nothing. */
      readonly notes: readonly string[];
      /** `link` is a refusal of the directory; `epochs` and `saves` of the evidence in it. */
      readonly refused: "link" | "epochs" | "saves";
      /** One sentence per finding. */
      readonly lines: readonly string[];
    };

export function inspectEvidence(root: string, kinds: KindRegistry, registry: ContentRegistry, inputs: ReadonlyMap<string, NamedInput>): EvidenceInspection {
  const archive = createContentArchive({ kinds, initial: registry });

  const restored = restoreEpochFiles(root, archive, inputs);
  if (restored.links.length > 0) return { ok: false, notes: restored.notes, refused: "link", lines: restored.links };
  if (restored.refusals.length > 0) return { ok: false, notes: restored.notes, refused: "epochs", lines: restored.refusals };

  const saves = verifySaves(root, { archive, unsupported: restored.unsupported });
  const notes = [...restored.notes, ...saves.notes];
  if (saves.links.length > 0) return { ok: false, notes, refused: "link", lines: saves.links };
  if (saves.refusals.length > 0) return { ok: false, notes, refused: "saves", lines: saves.refusals };
  return { ok: true, notes, evidence: { archive, unsupported: restored.unsupported, referenced: saves.referenced } };
}

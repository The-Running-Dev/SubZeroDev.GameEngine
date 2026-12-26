/**
 * `check --data`: the refusals `mcp` makes of a platform and a data directory, made read-only
 * (04 §13.6). It creates nothing, and tests neither the lock nor `holder.json`.
 */

import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { KindRegistry } from "../../core/kernel/types.js";
import { inspectIdentity } from "../local/directory.js";
import type { NamedInput } from "../local/epochs.js";
import { inspectEvidence } from "../local/evidence.js";
import { lockSupported } from "../local/lock.js";
import type { CheckedDocuments, CheckFinding, CheckStage } from "./checker.js";

export interface DataFindings {
  readonly errors: readonly CheckFinding[];
  readonly warnings: readonly CheckFinding[];
}

/** `data` as given names every finding. The epoch and save checks need `checked`'s registry, so
 *  they run only when no file had an error. */
export function checkDataDirectory(data: string, cwd: string, kinds: KindRegistry, checked: CheckedDocuments, platform: NodeJS.Platform): DataFindings {
  const found = (stage: CheckStage, message: string): CheckFinding => ({ stage, inputs: [data], message });
  const refused = (stage: CheckStage, ...messages: readonly string[]): DataFindings => ({ errors: messages.map((message) => found(stage, message)), warnings: [] });

  if (!lockSupported(platform)) return refused("platform", `this revision has no data-directory lock on ${platform}; it runs on Windows and Linux`);

  let root: string;
  try {
    const path = resolve(cwd, data);
    if (!statSync(path).isDirectory()) return refused("directory", "it is not a directory");
    root = realpathSync.native(path);
  } catch (error) {
    // An absent directory passes: `mcp` would create it.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { errors: [], warnings: [] };
    return refused("directory", `it cannot be resolved: ${error instanceof Error ? error.message : String(error)}`);
  }

  const identity = inspectIdentity(root);
  if (!identity.ok) return refused("directory", identity.reason);

  const { registry } = checked;
  if (registry === undefined) return { errors: [], warnings: [] };
  const inputs = new Map<string, NamedInput>();
  for (const { input, built } of checked.campaigns) {
    const { id, migrateState } = built.campaign;
    inputs.set(id, migrateState === undefined ? { file: input } : { file: input, migrateState });
  }
  const inspected = inspectEvidence(root, kinds, registry, inputs);
  const warnings = inspected.notes.map((note) => found("evidence", note));
  if (inspected.ok) return { errors: [], warnings };
  return { errors: refused(inspected.refused === "link" ? "directory" : "evidence", ...inspected.lines).errors, warnings };
}

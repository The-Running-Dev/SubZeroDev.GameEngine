/**
 * Named campaign files into the checker (design 19 §4). A file that cannot be read or parsed is a
 * finding, not an early stop.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { KindRegistry } from "../../core/kernel/types.js";
import { checkDocuments, type CheckDocument, type CheckedDocuments, type CheckFinding } from "./checker.js";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function checkCampaignFiles(files: readonly string[], cwd: string, kinds: KindRegistry): CheckedDocuments {
  const documents: CheckDocument[] = [];
  const unreadable: CheckFinding[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(resolve(cwd, file), "utf8");
    } catch (error) {
      unreadable.push({ stage: "read", inputs: [file], message: `cannot be read: ${messageOf(error)}` });
      continue;
    }
    try {
      // A UTF-8 byte-order mark is an editor's artifact, not part of the document.
      documents.push({ input: file, document: JSON.parse(text.startsWith("\uFEFF") ? text.slice(1) : text) });
    } catch (error) {
      unreadable.push({ stage: "json", inputs: [file], message: `is not JSON: ${messageOf(error)}` });
    }
  }
  return checkDocuments(documents, kinds, unreadable);
}

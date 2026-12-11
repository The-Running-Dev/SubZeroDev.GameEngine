/**
 * The thirteen tools' argument validators, compiled from the descriptors file the package ships
 * (`mcp/tools.json`, 04 §13.2) — the same schemas a client reads are the ones this host checks.
 *
 * Contract: 04 §13.2–§13.3; design 18 §5.2, §6. A failure is a list of RFC 6901 pointers into
 * the arguments, escaped, sorted and de-duplicated; a missing required property and an
 * unexpected one are both reported at the property's own pointer. JSON Schema cannot say that a
 * string is well-formed UTF-16, so `profileId`, `saveId` and `campaignId` are checked after the
 * schema passes, and an ill-formed one fails at its own pointer.
 */

import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";

/** One tool's descriptor (04 §13.2). `inputSchema` is JSON Schema 2020-12, inline. */
export interface McpToolDescriptor {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

/** `mcp/tools.json` (04 §13.2). */
export interface McpToolDescriptorFile {
  readonly descriptorVersion: 1;
  readonly tools: readonly McpToolDescriptor[];
}

/** The arguments a tool call carried, checked: the object itself, or every pointer that failed. */
export type ArgumentCheck =
  | { readonly ok: true; readonly value: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly paths: readonly string[] };

/** The identifiers that must be well-formed UTF-16 wherever a tool takes them (04 §13.2). */
const WELL_FORMED_PROPERTIES = ["campaignId", "profileId", "saveId"] as const;

/** The package's own `mcp/tools.json`: three levels up from both `src/cli/mcp/` and
 *  `dist/cli/mcp/`, so the same URL serves the source under tsx and the built `bin`. */
export const DESCRIPTORS_URL = new URL("../../../mcp/tools.json", import.meta.url);

export function readDescriptors(url: URL = DESCRIPTORS_URL): McpToolDescriptorFile {
  return JSON.parse(readFileSync(url, "utf8")) as McpToolDescriptorFile;
}

/** RFC 6901 §3: `~` is `~0` and `/` is `~1`, in that order. */
function escapePointerToken(token: string): string {
  return token.replaceAll("~", "~0").replaceAll("/", "~1");
}

/** Where one Ajv error points. `required` and `additionalProperties` are reported by Ajv at the
 *  parent object; the contract reports them at the property they name. */
function pointerOf(error: ErrorObject): string {
  if (error.keyword === "required") {
    return `${error.instancePath}/${escapePointerToken(String((error.params as { missingProperty: string }).missingProperty))}`;
  }
  if (error.keyword === "additionalProperties") {
    return `${error.instancePath}/${escapePointerToken(String((error.params as { additionalProperty: string }).additionalProperty))}`;
  }
  return error.instancePath;
}

/** Code-unit order, not locale order: the paths are identifiers, and the determinism guard
 *  bans an argument-less `localeCompare` anyway. */
function sortedUnique(paths: Iterable<string>): string[] {
  return [...new Set(paths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** `String.prototype.isWellFormed` (ES2024). Node 24, the package's floor, has it; the
 *  compiler's ES2022 lib does not declare it. */
function isWellFormed(value: string): boolean {
  return (value as string & { isWellFormed(): boolean }).isWellFormed();
}

/** Compiles one validator per descriptor. No coercion, no defaults, no property removal: the
 *  arguments are checked exactly as received. */
export function compileArgumentValidators(file: McpToolDescriptorFile): ReadonlyMap<string, (args: unknown) => ArgumentCheck> {
  const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true, coerceTypes: false, useDefaults: false, removeAdditional: false });
  const validators = new Map<string, (args: unknown) => ArgumentCheck>();
  for (const tool of file.tools) {
    const validate: ValidateFunction = ajv.compile(tool.inputSchema);
    validators.set(tool.name, (args) => {
      if (!validate(args)) return { ok: false, paths: sortedUnique((validate.errors ?? []).map(pointerOf)) };
      const value = args as Readonly<Record<string, unknown>>;
      const illFormed = WELL_FORMED_PROPERTIES.filter((key) => typeof value[key] === "string" && !isWellFormed(value[key])).map((key) => `/${key}`);
      return illFormed.length > 0 ? { ok: false, paths: sortedUnique(illFormed) } : { ok: true, value };
    });
  }
  return validators;
}

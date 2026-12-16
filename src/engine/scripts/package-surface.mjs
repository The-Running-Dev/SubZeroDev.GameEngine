/**
 * S197.1 and S197.2: what the packed archive ships around the `bin`, read from the archive
 * itself rather than from the tree it was packed from.
 *
 * `src/cli/mcp/package-surface.test.ts` pins the same surface on a fresh build of the source;
 * this checks the bytes a consumer installs. The two differ exactly when `files`, a pack
 * script or a stale `dist/` puts something into the archive the source build does not have,
 * which is the case S197 exists for.
 *
 * Pure: it takes the archive's entries and the repository's own `mcp/tools.json` and schema
 * pin, and returns every problem it finds, so the caller decides how to report them.
 */

import { createHash } from "node:crypto";
import { posix } from "node:path";
import { isTarFile } from "./release-record.mjs";

export const BIN_NAME = "game-engine";
export const BIN_TARGET = "./dist/cli/main.js";
export const SHEBANG = "#!/usr/bin/env node\n";
export const TOOLS_EXPORT = "./mcp/tools.json";
export const SCHEMA_ENTRY = "package/schemas/content-contract/v2/campaign.json";

/** The package's library entry points: neither may reach the CLI, the MCP SDK or Ajv (C30). */
export const LIBRARY_EXPORTS = [".", "./authoring", "./conformance"];

/** The bare specifiers only the `bin` may reach. */
const BIN_ONLY = /^(?:@modelcontextprotocol\/|ajv(?:\/|$))/;

/** The same specifier grammar `package-surface.test.ts` walks the source build with. */
const SPECIFIER =
  /(?:^|[\s;}])(?:import|export)\s[^;]*?\sfrom\s*["']([^"']+)["']|(?:^|[\s;])import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** An archive-relative path for a package-relative one (`./dist/x.js` → `package/dist/x.js`). */
const inArchive = (packagePath) => posix.join("package", packagePath);

/** Every module reachable from `entry`, every bare specifier it reaches, and every import that resolves to nothing. */
export function walkImports(files, entry) {
  const modules = new Set();
  const bare = new Set();
  const broken = [];
  const pending = [entry];
  while (pending.length > 0) {
    const name = pending.pop();
    if (modules.has(name)) continue;
    modules.add(name);
    for (const match of files.get(name).toString("utf8").matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (!specifier.startsWith(".")) {
        bare.add(specifier);
        continue;
      }
      const target = posix.join(posix.dirname(name), specifier);
      if (!files.has(target)) broken.push(`${name} imports ${specifier}, which the archive does not contain`);
      // A JSON module (version.js reads ../package.json) is a leaf: it imports nothing.
      else if (!target.endsWith(".json")) pending.push(target);
    }
  }
  return { modules, bare, broken };
}

/**
 * Every way the archive's surface differs from S197.1 and S197.2. An empty list is a pass.
 *
 * @param {{ name: string; type: string; data: Buffer }[]} entries the archive's tar entries
 * @param {{ tools: Buffer; pin: { sha256: string } }} repository the repository's `mcp/tools.json` bytes and parsed schema pin
 */
export function packageSurfaceProblems(entries, repository) {
  const files = new Map(entries.filter(isTarFile).map((entry) => [entry.name, entry.data]));
  const problems = [];

  const manifestBytes = files.get("package/package.json");
  if (manifestBytes === undefined) return ["the archive has no package/package.json"];
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch (error) {
    return [`package/package.json is not JSON: ${error.message}`];
  }

  // S197.1 — the bin.
  const bin = manifest.bin ?? {};
  if (JSON.stringify(bin) !== JSON.stringify({ [BIN_NAME]: BIN_TARGET })) {
    problems.push(`bin is ${JSON.stringify(manifest.bin)}, not {"${BIN_NAME}":"${BIN_TARGET}"}`);
  }
  const main = files.get(inArchive(BIN_TARGET));
  if (main === undefined) problems.push(`the archive has no ${inArchive(BIN_TARGET)}`);
  else if (!main.toString("utf8").startsWith(SHEBANG)) problems.push(`${inArchive(BIN_TARGET)} does not start with ${JSON.stringify(SHEBANG)}`);

  // S197.1 — the vendored schema is the pinned one.
  const schema = files.get(SCHEMA_ENTRY);
  if (schema === undefined) problems.push(`the archive has no ${SCHEMA_ENTRY}`);
  else if (sha256(schema) !== repository.pin.sha256) {
    problems.push(`${SCHEMA_ENTRY} has sha256 ${sha256(schema)}, but its pin records ${repository.pin.sha256}`);
  }

  // S197.1 — the descriptors are the repository's, and the export a client resolves reaches them.
  const exports = manifest.exports ?? {};
  const toolsTarget = exports[TOOLS_EXPORT];
  if (typeof toolsTarget !== "string") problems.push(`exports has no "${TOOLS_EXPORT}" entry`);
  else {
    const tools = files.get(inArchive(toolsTarget));
    if (tools === undefined) problems.push(`exports "${TOOLS_EXPORT}" resolves to ${toolsTarget}, which the archive does not contain`);
    else if (!tools.equals(repository.tools)) problems.push(`${inArchive(toolsTarget)} differs from the repository's mcp/tools.json`);
  }
  if (Object.keys(exports).some((subpath) => /^\.\/(server|cli)(\/|$)/.test(subpath))) problems.push("exports names a ./server or ./cli subpath");

  // S197.2 — the library entries reach no CLI module, no SDK and no Ajv.
  for (const subpath of LIBRARY_EXPORTS) {
    const target = exports[subpath]?.import;
    if (typeof target !== "string") {
      problems.push(`exports "${subpath}" has no import target`);
      continue;
    }
    const entry = inArchive(target);
    if (!files.has(entry)) {
      problems.push(`exports "${subpath}" resolves to ${target}, which the archive does not contain`);
      continue;
    }
    const { modules, bare, broken } = walkImports(files, entry);
    problems.push(...broken);
    const cli = [...modules].filter((name) => name.startsWith("package/dist/cli/"));
    if (cli.length > 0) problems.push(`exports "${subpath}" reaches CLI modules: ${cli.join(", ")}`);
    const binOnly = [...bare].filter((specifier) => BIN_ONLY.test(specifier));
    if (binOnly.length > 0) problems.push(`exports "${subpath}" reaches ${binOnly.join(", ")}, which only the bin may import`);
  }

  // The walk has to see the bin's imports, or a blind grammar would pass every library entry.
  if (main !== undefined) {
    const { bare, broken } = walkImports(files, inArchive(BIN_TARGET));
    problems.push(...broken);
    if (![...bare].some((specifier) => specifier.startsWith("@modelcontextprotocol/server"))) {
      problems.push(`${inArchive(BIN_TARGET)} reaches no @modelcontextprotocol/server import, so the import walk cannot be trusted`);
    }
  }

  return problems;
}

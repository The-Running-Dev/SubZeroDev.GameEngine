/**
 * S197.1 and S197.2: the packed archive's surface, checked by `verify-release.mjs surface`.
 *
 * The archives are synthetic but carry the repository's real `mcp/tools.json` and vendored
 * schema, so a pass here is a pass on the bytes the package ships, and each negative case
 * changes exactly one thing a consumer would notice. CI and the release run the same check on
 * the real `npm pack` output (`build/Test-EnginePackage.ps1`, `build/Invoke-EngineRelease.ps1`).
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterAll, describe, expect, it, vi } from "vitest";
import { packageSurfaceProblems } from "./package-surface.mjs";

vi.setConfig({ testTimeout: 30_000 });

const SCRIPT = fileURLToPath(new URL("./verify-release.mjs", import.meta.url));
const ENGINE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const TOOLS = readFileSync(join(ENGINE_ROOT, "mcp/tools.json"));
const SCHEMA = readFileSync(join(ENGINE_ROOT, "schemas/content-contract/v2/campaign.json"));
const PIN = JSON.parse(readFileSync(join(ENGINE_ROOT, "schemas/content-contract/v2/campaign.pin.json"), "utf8")) as { sha256: string };
const REPOSITORY = { tools: TOOLS, pin: PIN };

const workspace = mkdtempSync(join(tmpdir(), "package-surface-"));
let archives = 0;
afterAll(() => rmSync(workspace, { recursive: true, force: true }));

const MANIFEST = {
  name: "@the-running-dev/game-engine",
  bin: { "game-engine": "./dist/cli/main.js" },
  exports: {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    "./authoring": { types: "./dist/authoring.d.ts", import: "./dist/authoring.js" },
    "./conformance": { types: "./dist/conformance.d.ts", import: "./dist/conformance.js" },
    "./mcp/tools.json": "./mcp/tools.json",
  },
};

type Files = Record<string, string | Buffer>;

/** A package whose surface holds: three library entries sharing a core module, and a bin reaching the SDK. */
function wellFormed(): Files {
  return {
    "package/package.json": JSON.stringify(MANIFEST),
    "package/mcp/tools.json": TOOLS,
    "package/schemas/content-contract/v2/campaign.json": SCHEMA,
    "package/dist/index.js": 'export * from "./core/engine.js";\nimport { version } from "./version.js";\n',
    "package/dist/authoring.js": 'export { createEngine } from "./core/engine.js";\n',
    "package/dist/conformance.js": 'export { createEngine } from "./core/engine.js";\n',
    "package/dist/version.js": 'import manifest from "../package.json" with { type: "json" };\nexport const version = manifest.version;\n',
    "package/dist/core/engine.js": 'import { parse } from "subzerodev-data-json";\nexport const createEngine = () => parse;\n',
    "package/dist/cli/main.js": '#!/usr/bin/env node\nimport { runMcp } from "./mcp/startup.js";\nawait runMcp();\n',
    "package/dist/cli/mcp/startup.js": 'import { McpServer } from "@modelcontextprotocol/server";\nimport Ajv from "ajv/dist/2020.js";\nimport { createEngine } from "../../core/engine.js";\nexport const runMcp = async () => [McpServer, Ajv, createEngine];\n',
  };
}

const entriesOf = (files: Files) => Object.entries(files).map(([name, body]) => ({ name, type: "0", data: Buffer.from(body) }));
const problems = (files: Files): string[] => packageSurfaceProblems(entriesOf(files), REPOSITORY);

/** The same files as a ustar archive, gzipped, as `npm pack` writes one. */
function archive(files: Files): string {
  const members = Object.entries(files).map(([name, body]) => {
    const data = Buffer.from(body);
    const header = Buffer.alloc(512, 0);
    header.write(name, 0, 100, "utf8");
    header.write("0000644\0", 100, 8, "utf8");
    header.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124, 12, "utf8");
    header.write("        ", 148, 8, "utf8");
    header.write("0", 156, 1, "utf8");
    header.write("ustar\x0000", 257, 8, "utf8");
    let checksum = 0;
    for (const byte of header) checksum += byte;
    header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "utf8");
    return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512, 0)]);
  });
  const path = join(workspace, `archive-${(archives += 1)}.tgz`);
  writeFileSync(path, gzipSync(Buffer.concat([...members, Buffer.alloc(1024, 0)])));
  return path;
}

function surface(...args: string[]): { code: number; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT, "surface", ...args], { encoding: "utf8" });
  return { code: result.status ?? -1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/** One byte of `body` flipped, so the change is the smallest a check could miss. */
function flipped(body: Buffer): Buffer {
  const bytes = Buffer.from(body);
  bytes[bytes.length - 2] = (bytes[bytes.length - 2] ?? 0) ^ 1;
  return bytes;
}

describe("S197.1 — the packed bin, schema and descriptors", () => {
  it("a package whose surface holds has no problems", () => {
    expect(problems(wellFormed())).toEqual([]);
  });

  it("a one-byte change to the vendored schema fails against its pin", () => {
    expect(problems({ ...wellFormed(), "package/schemas/content-contract/v2/campaign.json": flipped(SCHEMA) })).toEqual([expect.stringContaining("but its pin records")]);
  });

  it("a one-byte change to the packed mcp/tools.json fails against the repository's", () => {
    expect(problems({ ...wellFormed(), "package/mcp/tools.json": flipped(TOOLS) })).toEqual([expect.stringContaining("differs from the repository's mcp/tools.json")]);
  });

  it("a bin pointing anywhere else fails", () => {
    const manifest = { ...MANIFEST, bin: { "game-engine": "./dist/cli/other.js" } };
    expect(problems({ ...wellFormed(), "package/package.json": JSON.stringify(manifest) })).toContainEqual(expect.stringContaining("bin is"));
  });

  it("a bin with no shebang fails", () => {
    const files = wellFormed();
    files["package/dist/cli/main.js"] = String(files["package/dist/cli/main.js"]).replace("#!/usr/bin/env node\n", "");
    expect(problems(files)).toEqual([expect.stringContaining("does not start with")]);
  });

  it("a tools.json export that resolves elsewhere, or to nothing, fails", () => {
    const elsewhere = { ...MANIFEST, exports: { ...MANIFEST.exports, "./mcp/tools.json": "./dist/tools.json" } };
    expect(problems({ ...wellFormed(), "package/package.json": JSON.stringify(elsewhere) })).toEqual([expect.stringContaining("which the archive does not contain")]);
    const rest: Record<string, unknown> = { ...MANIFEST.exports };
    delete rest["./mcp/tools.json"];
    expect(problems({ ...wellFormed(), "package/package.json": JSON.stringify({ ...MANIFEST, exports: rest }) })).toEqual([expect.stringContaining('no "./mcp/tools.json" entry')]);
  });

  it("a ./cli subpath export fails", () => {
    const manifest = { ...MANIFEST, exports: { ...MANIFEST.exports, "./cli": "./dist/cli/main.js" } };
    expect(problems({ ...wellFormed(), "package/package.json": JSON.stringify(manifest) })).toEqual(["exports names a ./server or ./cli subpath"]);
  });
});

describe("S197.2 — the packed library entries reach no CLI module, SDK or Ajv", () => {
  it("a root entry importing a CLI module fails", () => {
    const files = wellFormed();
    files["package/dist/index.js"] = `${String(files["package/dist/index.js"])}export { runMcp } from "./cli/mcp/startup.js";\n`;
    const found = problems(files);
    expect(found).toContainEqual(expect.stringMatching(/^exports "\." reaches CLI modules/));
    expect(found).toContainEqual(expect.stringMatching(/^exports "\." reaches .*@modelcontextprotocol\/server.*ajv\/dist\/2020\.js/));
  });

  it("an authoring entry importing Ajv directly fails", () => {
    const files = wellFormed();
    files["package/dist/authoring.js"] = `import Ajv from "ajv";\n${String(files["package/dist/authoring.js"])}`;
    expect(problems(files)).toEqual(['exports "./authoring" reaches ajv, which only the bin may import']);
  });

  it("a dynamic import of the SDK from a shared module fails for every entry", () => {
    const files = wellFormed();
    files["package/dist/core/engine.js"] = `${String(files["package/dist/core/engine.js"])}export const later = () => import("@modelcontextprotocol/server");\n`;
    expect(problems(files)).toHaveLength(3);
  });

  it("a relative import the archive does not contain fails", () => {
    const files = wellFormed();
    files["package/dist/authoring.js"] = 'export * from "./missing.js";\n';
    expect(problems(files)).toEqual(['package/dist/authoring.js imports ./missing.js, which the archive does not contain']);
  });

  it("a walk that sees no SDK import from the bin is refused rather than trusted", () => {
    const files = wellFormed();
    files["package/dist/cli/mcp/startup.js"] = "export const runMcp = async () => [];\n";
    expect(problems(files)).toEqual([expect.stringContaining("the import walk cannot be trusted")]);
  });
});

describe("verify-release.mjs surface", () => {
  it("exits 0 on an archive whose surface holds", () => {
    const { code, output } = surface("--archive", archive(wellFormed()));
    expect(code, output).toBe(0);
    expect(output).toContain("OK surface");
  });

  it("exits 1, naming every problem, on an archive whose surface does not", () => {
    const files = { ...wellFormed(), "package/mcp/tools.json": flipped(TOOLS), "package/schemas/content-contract/v2/campaign.json": flipped(SCHEMA) };
    const { code, output } = surface("--archive", archive(files));
    expect(code, output).toBe(1);
    expect(output).toContain("REJECTED surface");
    expect(output).toContain("but its pin records");
    expect(output).toContain("differs from the repository's mcp/tools.json");
  });

  it("exits 2 on an archive it cannot read", () => {
    expect(surface("--archive", join(workspace, "absent.tgz")).code).toBe(2);
  });
});

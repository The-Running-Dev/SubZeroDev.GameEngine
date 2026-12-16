/**
 * S193.9's pin, S193.12 and S193.13's code: what the package ships around the `bin`.
 *
 * The import-graph walk builds the package into a temporary directory first: CI runs the tests
 * before any build, and the walk has to see the JavaScript a consumer imports, not the source.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE_REASON_CODES, CORE_REASON_MESSAGES } from "../../core/kernel/reasons.js";
import { CAMPAIGN_PIN_URL, CAMPAIGN_SCHEMA_URL, compileCampaignSchema } from "./campaign-schema.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

describe("S193.9 — the vendored campaign schema matches its pin", () => {
  const pin = JSON.parse(readFileSync(CAMPAIGN_PIN_URL, "utf8")) as { sha256: string; commit: string; $id: string };
  const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

  it("hashes to the pin record's SHA-256", () => {
    expect(pin.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(sha256(readFileSync(CAMPAIGN_SCHEMA_URL))).toBe(pin.sha256);
  });

  it("would fail on a one-byte change", () => {
    const bytes = Buffer.from(readFileSync(CAMPAIGN_SCHEMA_URL));
    bytes[bytes.length - 2] = (bytes[bytes.length - 2] ?? 0) ^ 1;
    expect(sha256(bytes)).not.toBe(pin.sha256);
  });

  it("is the schema its pin names, and accepts the shipped campaign", () => {
    expect((JSON.parse(readFileSync(CAMPAIGN_SCHEMA_URL, "utf8")) as { $id: string }).$id).toBe(pin.$id);
    const check = compileCampaignSchema();
    expect(check(JSON.parse(readFileSync(join(PACKAGE_ROOT, "campaigns/hollow-moon.campaign.json"), "utf8")))).toEqual({ ok: true });
    expect(check({ formatVersion: 2 }).ok).toBe(false);
  });
});

describe("S193.12 — the package's surface", () => {
  const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as { bin: Record<string, string>; exports: Record<string, unknown>; files: string[] };

  it("maps the game-engine bin to dist/cli/main.js and exports mcp/tools.json, with no ./server or ./cli subpath", () => {
    expect(manifest.bin).toEqual({ "game-engine": "./dist/cli/main.js" });
    expect(manifest.exports["./mcp/tools.json"]).toBe("./mcp/tools.json");
    expect(Object.keys(manifest.exports).filter((subpath) => /^\.\/(server|cli)(\/|$)/.test(subpath))).toEqual([]);
    expect(manifest.files).toEqual(expect.arrayContaining(["dist", "mcp", "schemas"]));
  });

  describe("the built root, /authoring and /conformance import graphs (C30)", () => {
    let outDir: string;
    beforeAll(() => {
      outDir = mkdtempSync(join(tmpdir(), "game-engine-dist-"));
      const tsc = join(PACKAGE_ROOT, "node_modules/typescript/bin/tsc");
      const built = spawnSync(process.execPath, [tsc, "-p", "tsconfig.build.json", "--outDir", outDir, "--declaration", "false", "--sourceMap", "false"], { cwd: PACKAGE_ROOT, encoding: "utf8" });
      if (built.status !== 0) throw new Error(`the build failed:\n${built.stdout}${built.stderr}`);
    }, 180_000);
    afterAll(() => rmSync(outDir, { recursive: true, force: true }));

    const SPECIFIER = /(?:^|[\s;}])(?:import|export)\s[^;]*?\sfrom\s*["']([^"']+)["']|(?:^|[\s;])import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

    /** Every module reachable from `entry` and every bare specifier it reaches. */
    function walk(entry: string): { modules: Set<string>; bare: Set<string> } {
      const modules = new Set<string>();
      const bare = new Set<string>();
      const pending = [resolve(outDir, entry)];
      while (pending.length > 0) {
        const file = pending.pop() as string;
        if (modules.has(file)) continue;
        modules.add(file);
        for (const match of readFileSync(file, "utf8").matchAll(SPECIFIER)) {
          const specifier = (match[1] ?? match[2] ?? match[3]) as string;
          if (specifier.startsWith(".") && specifier.endsWith(".json")) {
            // A JSON module (version.js reads ../package.json) is a leaf: it imports nothing.
            continue;
          } else if (specifier.startsWith(".")) {
            const target = resolve(dirname(file), specifier);
            expect(existsSync(target), `${relative(outDir, file)} imports ${specifier}`).toBe(true);
            pending.push(target);
          } else bare.add(specifier);
        }
      }
      return { modules, bare };
    }

    it.each(["index.js", "authoring.js", "conformance.js"])("dist/%s reaches no cli module, no SDK, no Ajv and no new node: module", (entry) => {
      const { modules, bare } = walk(entry);
      expect(modules.size).toBeGreaterThan(10);
      expect([...modules].map((file) => relative(outDir, file).replaceAll("\\", "/")).filter((file) => file.startsWith("cli/"))).toEqual([]);
      // The root imported exactly this before S193; the bin's dependencies stay behind the bin.
      expect([...bare].sort()).toEqual(["subzerodev-data-json"]);
    });

    it("dist/cli/main.js is built, starts with its shebang, and does reach the SDK and Ajv", () => {
      const main = join(outDir, "cli/main.js");
      expect(readFileSync(main, "utf8").startsWith("#!/usr/bin/env node\n")).toBe(true);
      const { bare } = walk("cli/main.js");
      expect(bare).toContain("@modelcontextprotocol/server");
      expect(bare).toContain("@modelcontextprotocol/server/stdio");
      expect(bare).toContain("ajv/dist/2020.js");
    });
  });
});

describe("S193.13 — invalid_arguments is a base reason code with a shipped string", () => {
  it("is registered and has its text", () => {
    expect(BASE_REASON_CODES).toContain("invalid_arguments");
    expect(CORE_REASON_MESSAGES.get("core.reason.invalid_arguments" as never)).toBe("That request's arguments don't match what the tool accepts.");
  });
});

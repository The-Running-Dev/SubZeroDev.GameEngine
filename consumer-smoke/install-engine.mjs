/**
 * Packs the engine and installs that tarball into this project.
 *
 * The dependency is installed rather than declared because the only honest way to
 * declare it is `file:../src/engine/<name>-<version>.tgz`, and that path carries the
 * engine's version — so it goes stale on every bump. It did: the committed pin said
 * `0.1.0` while `package.json` moved to `0.3.0`, leaving a dependency pointing at a
 * file that would never exist.
 *
 * Installing a *packed tarball* rather than linking the source tree is deliberate and
 * load-bearing (`plans/40-w41-engine-consumer-boundary.md`, Decision 2): a `file:` link
 * to `src/engine` resolves through `src/`, so the smoke test would pass while `exports`,
 * `files` and the declaration emit were all still broken — proving nothing about the
 * artefact that actually ships.
 *
 * The tarball brings three runtime dependencies from the public registry:
 * `subzerodev-data-json`, which the root entry imports, and `@modelcontextprotocol/server`
 * and `ajv`, which only the `game-engine` `bin` reaches (S193). The smoke imports the root,
 * so it exercises the first; S197's clean consumer runs the `bin`.
 *
 * CI does the same thing in `build/Test-EnginePackage.ps1` (the `engine` job of
 * `.github/workflows/ci.yml`); this script is the local equivalent, so `npm run install:engine && npm run build &&
 * npm run smoke` works from a clean checkout.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isAbsolute, join, resolve } from "node:path";

const enginePath = fileURLToPath(new URL("../src/engine", import.meta.url));
const here = fileURLToPath(new URL(".", import.meta.url));

/**
 * Run npm through its own JS entry point rather than the `npm`/`npm.cmd` shim.
 *
 * Two Windows-specific traps this avoids, both hit while writing it: `execFileSync("npm",…)`
 * cannot launch `npm.cmd` at all, and Node refuses to spawn a `.cmd` without a shell
 * (EINVAL — the CVE-2024-27980 mitigation). Reaching for `shell: true` fixes both and
 * introduces a third problem, DEP0190: arguments are concatenated rather than escaped.
 *
 * `npm_execpath` is set by npm for any script it runs and points at `npm-cli.js`, so
 * `node <npm-cli.js> …` sidesteps the shim entirely and is identical on every platform.
 */
const npmCli = process.env["npm_execpath"];
if (!npmCli) {
  throw new Error("npm_execpath is unset — run this through `npm run install:engine`, not `node` directly");
}

const runNpm = (args, options) => execFileSync(process.execPath, [npmCli, ...args], options);

const typeScriptBin = join(enginePath, "node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc");
if (!existsSync(typeScriptBin)) {
  console.log("Installing engine dependencies (clean checkout path)...");
  runNpm(["ci"], { cwd: enginePath, stdio: "inherit" });
}

// CI's release gate creates and inspects one clean tarball before it asks this
// consumer to install it. Re-packing here would turn the smoke into a check of
// a second artifact. Local callers retain the self-contained pack path.
const tarball = process.env["ENGINE_TARBALL"]
  ?? runNpm(["pack", "--silent"], { cwd: enginePath, encoding: "utf8" }).trim();

if (!tarball) {
  throw new Error("npm pack produced no tarball name");
}

const tarballPath = isAbsolute(tarball) ? tarball : resolve(enginePath, tarball);
if (!existsSync(tarballPath)) {
  throw new Error(`engine package tarball does not exist: ${tarballPath}`);
}

// S175: the release gate credits this smoke only for the archive it installed, so the
// digest is taken here, of the very file handed to `npm install`, before the install --
// not re-derived from a name or a path afterwards. ENGINE_INSTALLED_SHA256 names a file
// to write it to; the Consumer stage reads that file and publishes it as a job output.
const installedSha256 = createHash("sha256").update(readFileSync(tarballPath)).digest("hex");
const installedOut = process.env["ENGINE_INSTALLED_SHA256"];
if (installedOut) writeFileSync(installedOut, `${installedSha256}\n`);

console.log(`installing ${tarballPath} (sha256 ${installedSha256})`);

runNpm(["install", "--no-save", "--no-audit", "--no-fund", tarballPath], {
  cwd: here,
  stdio: "inherit",
});

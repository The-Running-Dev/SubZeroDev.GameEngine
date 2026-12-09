// Copies Adventures' Postgres SessionPersistence (server/src/persistence.ts) beside the factory,
// rewriting its two import specifiers: the engine package to this checkout's source, so the run
// measures this commit's engine, and the content-admission module to a stub the unfenced adapter
// never calls. Prints the source file's SHA-256 and commit so a run can be tied to them.
//   ADVENTURES_ROOT=<checkout> node benchmarks/adapters/adventures-postgres/prepare.mjs
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.env.ADVENTURES_ROOT;
if (!root) throw new Error("Set ADVENTURES_ROOT to a SubZeroDev.Adventures checkout.");
const source = join(root, "server", "src", "persistence.ts");
const text = readFileSync(source, "utf8");
const rewrites = [
  ['from "@the-running-dev/game-engine";', 'from "../../../src/index.ts";'],
  ['from "./content/admission.js";', 'from "./admission-unused.ts";'],
];
let out = text;
for (const [from, to] of rewrites) {
  if (out.split(from).length !== 2) throw new Error(`Expected exactly one ${from} in ${source}`);
  out = out.replace(from, to);
}
writeFileSync(new URL("./adventures-persistence.ts", import.meta.url), out);
const commit = execFileSync("git", ["-C", root, "log", "-1", "--format=%H", "--", "server/src/persistence.ts"], { encoding: "utf8" }).trim();
console.log(`persistence.ts sha256 ${createHash("sha256").update(readFileSync(source)).digest("hex")} last changed in ${commit}`);

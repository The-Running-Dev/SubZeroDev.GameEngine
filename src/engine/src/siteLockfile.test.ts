/** `site/` links this package by path, so its lockfile keeps a copy of this manifest. `npm ci`
 *  accepts a stale copy, so nothing else notices when the two part. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as Record<string, unknown>;

describe("the site lockfile's linked engine entry", () => {
  const manifest = read("../package.json");
  const lockfile = read("../../../site/package-lock.json") as { packages: Record<string, Record<string, unknown>> };
  const entry = lockfile.packages["../src/engine"]!;

  it.each(["name", "version", "license", "dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "engines"])(
    "records the manifest's %s",
    (field) => {
      expect(entry[field]).toEqual(manifest[field]);
    },
  );

  it("records the manifest's commands", () => {
    // npm writes a bin path without its leading "./".
    const bin = Object.entries(manifest["bin"] as Record<string, string>);
    expect(entry["bin"]).toEqual(Object.fromEntries(bin.map(([name, path]) => [name, path.replace(/^\.\//, "")])));
  });
});

/** The package's own version, for `serverInfo`. Two levels up from both `src/cli/` and `dist/cli/`. */

import { readFileSync } from "node:fs";

export function packageVersion(): string {
  return (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }).version;
}

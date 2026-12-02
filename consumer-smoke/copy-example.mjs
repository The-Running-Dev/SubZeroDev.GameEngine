/**
 * Copies the engine's published example into this project, so that its imports of
 * `@the-running-dev/game-engine` resolve to the installed tarball. Left in `src/engine/`
 * they would resolve through the package's self-reference and prove nothing about the
 * archive. The copy is ignored by git and replaced on every run.
 */

import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../src/engine/examples/first-campaign", import.meta.url));
const copy = fileURLToPath(new URL("./first-campaign", import.meta.url));

rmSync(copy, { recursive: true, force: true });
cpSync(source, copy, { recursive: true });

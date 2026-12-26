#!/usr/bin/env node
/**
 * The package's `bin`, `game-engine` (04 §13.1, §13.6, §13.7). Three commands, `mcp`, `check`
 * and `check-mcp`; anything else is a usage error. Node-only and reached from nothing but this entry point: the root and `/authoring`
 * graphs never import `src/cli/` (C30), so no browser consumer sees the SDK, Ajv or `node:fs`.
 */

import { CHECK_USAGE, runCheck } from "./check/command.js";
import { CHECK_MCP_USAGE, runCheckMcp } from "./check/server.js";
import { EXIT, MCP_USAGE, runMcp } from "./mcp/startup.js";

async function main(argv: readonly string[]): Promise<number> {
  const stderr = (line: string): void => void process.stderr.write(`${line}\n`);
  const [command, ...rest] = argv;
  if (command === "check") return runCheck(rest, { stdout: process.stdout, stderr, cwd: process.cwd() });
  if (command === "check-mcp") return runCheckMcp(rest, { stdin: process.stdin, stdout: process.stdout, stderr });
  if (command !== "mcp") {
    stderr(command === undefined ? "game-engine: a command is required" : `game-engine: unknown command ${JSON.stringify(command)}`);
    stderr(MCP_USAGE);
    stderr(CHECK_USAGE);
    stderr(CHECK_MCP_USAGE);
    return EXIT.usage;
  }
  return runMcp(rest, { stdin: process.stdin, stdout: process.stdout, stderr, cwd: process.cwd() });
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`game-engine: unexpected fault\n${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    process.exitCode = EXIT.fault;
  },
);

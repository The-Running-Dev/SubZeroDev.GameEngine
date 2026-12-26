/**
 * `game-engine check` — one `CheckReport` as JSON on stdout, and an exit code.
 *
 * Contract: `design/20-contract.md` §13.6. It writes no file.
 */

import type { Writable } from "node:stream";
import { shippedKinds } from "../kinds.js";
import { checkCampaignFiles } from "./files.js";
import { buildCheckReport, type CheckReport } from "./report.js";

/** 04 §13.6's exit codes, those this command can produce, in the table's order of precedence. */
export const CHECK_EXIT = { fault: 1, usage: 2, input: 5, failures: 8, incomplete: 9, ok: 0 } as const;

export const CHECK_USAGE = "usage: game-engine check --campaign <file> [--campaign <file> ...] [--require-complete]";

export interface CheckIo {
  readonly stdout: Writable;
  /** One diagnostic line, without its newline. */
  readonly stderr: (line: string) => void;
  /** What every `--campaign` resolves against. */
  readonly cwd: string;
}

export interface CheckArguments {
  readonly campaigns: readonly string[];
  readonly requireComplete: boolean;
}

export function parseCheckArguments(argv: readonly string[]): { ok: true; value: CheckArguments } | { ok: false; error: string } {
  const campaigns: string[] = [];
  let requireComplete = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] as string;
    if (flag === "--require-complete") {
      requireComplete = true;
      continue;
    }
    if (flag !== "--campaign") return { ok: false, error: `unknown argument ${JSON.stringify(flag)}` };
    const value = argv[++i];
    if (value === undefined || value.startsWith("--")) return { ok: false, error: `${flag} needs a value` };
    campaigns.push(value);
  }
  if (campaigns.length === 0) return { ok: false, error: "at least one --campaign is required" };
  return { ok: true, value: { campaigns, requireComplete } };
}

/** The first row of 04 §13.6's table that applies. */
export function exitCodeFor(report: CheckReport, requireComplete: boolean): number {
  if (report.errors.length > 0) return CHECK_EXIT.input;
  if (!report.ok) return CHECK_EXIT.failures;
  if (requireComplete && !report.complete) return CHECK_EXIT.incomplete;
  return CHECK_EXIT.ok;
}

export function runCheck(argv: readonly string[], io: CheckIo): number {
  const parsed = parseCheckArguments(argv);
  if (!parsed.ok) {
    io.stderr(`game-engine check: ${parsed.error}`);
    io.stderr(CHECK_USAGE);
    return CHECK_EXIT.usage;
  }
  const report = buildCheckReport(checkCampaignFiles(parsed.value.campaigns, io.cwd, shippedKinds()));
  io.stdout.write(`${JSON.stringify(report)}\n`);
  return exitCodeFor(report, parsed.value.requireComplete);
}

/**
 * `game-engine check` — one `CheckReport` as JSON on stdout, and an exit code.
 *
 * Contract: `design/20-contract.md` §13.6. It writes no file.
 */

import type { Writable } from "node:stream";
import { shippedKinds } from "../kinds.js";
import { checkDataDirectory } from "./data.js";
import { checkCampaignFiles } from "./files.js";
import { buildCheckReport, CHECK_SEARCH_BUDGET, type CheckReport } from "./report.js";

/** 04 §13.6's exit codes, in the table's order of precedence. */
export const CHECK_EXIT = { fault: 1, usage: 2, input: 5, platform: 7, directory: 3, evidence: 6, failures: 8, incomplete: 9, ok: 0 } as const;

export const CHECK_USAGE = "usage: game-engine check --campaign <file> [--campaign <file> ...] [--data <dir>] [--require-complete]";

export interface CheckIo {
  readonly stdout: Writable;
  /** One diagnostic line, without its newline. */
  readonly stderr: (line: string) => void;
  /** What `--data` and every `--campaign` resolve against. */
  readonly cwd: string;
  /** The platform `--data` is checked for; `process.platform` when absent. */
  readonly platform?: NodeJS.Platform;
}

export interface CheckArguments {
  readonly campaigns: readonly string[];
  readonly data?: string;
  readonly requireComplete: boolean;
}

export function parseCheckArguments(argv: readonly string[]): { ok: true; value: CheckArguments } | { ok: false; error: string } {
  const campaigns: string[] = [];
  let data: string | undefined;
  let requireComplete = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] as string;
    if (flag === "--require-complete") {
      requireComplete = true;
      continue;
    }
    if (flag !== "--campaign" && flag !== "--data") return { ok: false, error: `unknown argument ${JSON.stringify(flag)}` };
    const value = argv[++i];
    if (value === undefined || value.startsWith("--")) return { ok: false, error: `${flag} needs a value` };
    if (flag === "--campaign") campaigns.push(value);
    else if (data !== undefined) return { ok: false, error: "--data is given more than once" };
    else data = value;
  }
  if (campaigns.length === 0) return { ok: false, error: "at least one --campaign is required" };
  return { ok: true, value: { campaigns, requireComplete, ...(data === undefined ? {} : { data }) } };
}

/** The first row of 04 §13.6's table that applies. */
export function exitCodeFor(report: CheckReport, requireComplete: boolean): number {
  const found = new Set(report.errors.map(({ stage }) => stage));
  const fromData = ["platform", "directory", "evidence"] as const;
  if ([...found].some((stage) => !(fromData as readonly string[]).includes(stage))) return CHECK_EXIT.input;
  const refused = fromData.find((stage) => found.has(stage));
  if (refused !== undefined) return CHECK_EXIT[refused];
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
  const { campaigns, data } = parsed.value;
  const kinds = shippedKinds();
  const checked = checkCampaignFiles(campaigns, io.cwd, kinds);
  const found = data === undefined ? undefined : checkDataDirectory(data, io.cwd, kinds, checked, io.platform ?? process.platform);
  const report = buildCheckReport(checked, CHECK_SEARCH_BUDGET, found);
  io.stdout.write(`${JSON.stringify(report)}\n`);
  return exitCodeFor(report, parsed.value.requireComplete);
}

/**
 * `game-engine check-mcp`: the checker over stdio MCP, for an agent with no shell. Two tools,
 * campaigns sent inline, nothing read from disk but the package's own files, nothing written and
 * nothing kept between calls.
 *
 * Contract: `design/20-contract.md` §13.7. The protocol and argument checking are `mcp`'s
 * (§13.3). These two are not `McpTools` members and are not in `mcp/tools.json`.
 */

import { readFileSync } from "node:fs";
import type { Readable, Writable } from "node:stream";
import type { Server } from "@modelcontextprotocol/server";
import { shippedKinds } from "../kinds.js";
import type { McpToolDescriptorFile } from "../mcp/arguments.js";
import { CAMPAIGN_SCHEMA_URL } from "../mcp/campaign-schema.js";
import { createToolServer, serveStdio, toolResult, type ToolHandler } from "../mcp/wire.js";
import { packageVersion } from "../version.js";
import { checkDocuments } from "./checker.js";
import { buildCheckReport, CHECK_SEARCH_BUDGET } from "./report.js";

/** 04 §13.7's exit codes. */
const EXIT = { ok: 0, usage: 2 } as const;

export const CHECK_MCP_USAGE = "usage: game-engine check-mcp";

export const CHECK_DESCRIPTORS: McpToolDescriptorFile = {
  descriptorVersion: 1,
  tools: [
    {
      name: "check_campaign",
      description:
        "Check portable campaign documents as one set, without playing them. Returns every finding and, for each story-graph campaign, which endings and choice requirements can be reached. `ok` means no errors and nothing found unreachable; `complete` false means some verdicts are unproven.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["campaigns"],
        properties: { campaigns: { type: "array", minItems: 1, description: "The campaign documents themselves, including every module one of them includes." } },
      },
    },
    {
      name: "get_campaign_schema",
      description: "The JSON Schema a portable campaign document must match. It is large.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
    },
  ],
};

export function createCheckServer(diagnostic: (line: string) => void, budgetUnits: number = CHECK_SEARCH_BUDGET): Server {
  const kinds = shippedKinds();
  const handlers: ReadonlyMap<string, ToolHandler> = new Map<string, ToolHandler>([
    [
      "check_campaign",
      async ({ campaigns }) => {
        const documents = (campaigns as readonly unknown[]).map((document, i) => ({ input: `campaigns[${i}]`, document }));
        const report = buildCheckReport(checkDocuments(documents, kinds), budgetUnits);
        return toolResult({ ...report }, false);
      },
    ],
    ["get_campaign_schema", async () => toolResult({ schema: JSON.parse(readFileSync(CAMPAIGN_SCHEMA_URL, "utf8")) as object }, false)],
  ]);
  return createToolServer({ name: "game-engine-check", version: packageVersion(), diagnostic }, CHECK_DESCRIPTORS, (name) => handlers.get(name));
}

export interface CheckMcpIo {
  readonly stdin: Readable;
  readonly stdout: Writable;
  /** One diagnostic line, without its newline. */
  readonly stderr: (line: string) => void;
}

/** Runs `game-engine check-mcp` until stdin closes or the process is asked to stop. */
export async function runCheckMcp(argv: readonly string[], io: CheckMcpIo): Promise<number> {
  const diagnostic = (line: string): void => io.stderr(`game-engine check-mcp: ${line}`);
  if (argv.length > 0) {
    diagnostic(`unknown argument ${JSON.stringify(argv[0])}`);
    io.stderr(CHECK_MCP_USAGE);
    return EXIT.usage;
  }
  await serveStdio(createCheckServer(diagnostic), io.stdin, io.stdout, diagnostic);
  return EXIT.ok;
}

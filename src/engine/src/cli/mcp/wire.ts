/**
 * The wire (design 18 §6): the SDK's low-level `Server`, answering `tools/list` and `tools/call`
 * over the fourteen `McpTools` and nothing else.
 *
 * Contract: 04 §13.3. Three channels, never mixed:
 *  - a malformed request, an unknown tool or an unexpected fault is a JSON-RPC error whose
 *    message names neither an argument value nor an exception's text — the detail goes to the
 *    diagnostic sink (stderr);
 *  - arguments failing the tool's schema, and a thrown `SessionStoreError`, are an `isError`
 *    result carrying a `LocalToolError` an agent can branch on;
 *  - everything else, a refused move (`ok: false`) included, is a normal result.
 *
 * Not the high-level `McpServer`: it validates a tool's input itself and can turn a failure into
 * a text-only result with no structured code (18 §6's decision). This module holds no game logic;
 * it validates, applies the profile default, dispatches to `McpTools` and maps the outcome.
 */

import { Transform, type Readable, type Writable } from "node:stream";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { deserializeMessage, ProtocolError, ProtocolErrorCode, Server, STDIO_DEFAULT_MAX_BUFFER_SIZE } from "@modelcontextprotocol/server";
import type { McpTools } from "../../mcp/server.js";
import { SessionStoreError, type SessionStoreErrorCode } from "../../core/session/types.js";
import { compileArgumentValidators, type McpToolDescriptorFile } from "./arguments.js";

/** 04 §13.3: exactly these, preferred first. Any other offer is answered with the first. */
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18"] as const;

/** `structuredContent` of an `isError` result (04 §13.3). */
export type LocalToolError =
  | { readonly code: "invalid_arguments"; readonly paths: readonly string[] }
  | { readonly code: SessionStoreErrorCode; readonly operation: string };

export interface WireOptions {
  /** `serverInfo` in the `initialize` answer. */
  readonly name: string;
  readonly version: string;
  /** `--profile`, else `"local"` (04 §13.1). Applied by `start_game`, `list_campaigns` and
   *  `delete_session` only, and only when the arguments carry no `profileId` property at all. */
  readonly defaultProfileId: string;
  /** Where a sanitized error's detail goes. The host passes stderr; nothing here writes stdout. */
  readonly diagnostic: (line: string) => void;
}

/** The tools whose `profileId` the adapter defaults (04 §13.3, M2). */
const PROFILE_DEFAULTED: ReadonlySet<string> = new Set(["delete_session", "list_campaigns", "start_game"]);

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent: Record<string, unknown>;
  isError?: true;
}

/** Every result is an object mirrored by exactly one text block holding the same JSON. */
export function toolResult(structured: Record<string, unknown>, isError: boolean): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(structured) }],
    structuredContent: structured,
    ...(isError ? { isError: true as const } : {}),
  };
}

/** 04 §13.3's success column: `list_saves` is wrapped and both deletes answer `{}` so that every
 *  `structuredContent` is an object; anything else is the façade's value unchanged. */
function successShape(tool: string, value: unknown): Record<string, unknown> {
  if (tool === "list_saves") return { saves: value };
  if (tool === "delete_save" || tool === "delete_session") return {};
  return value as Record<string, unknown>;
}

/** The detail of a fault, for the diagnostic sink only. */
function describe(error: unknown): string {
  return error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error);
}

/** One tool's handler, given arguments its descriptor's schema has passed. */
export type ToolHandler = (args: Readonly<Record<string, unknown>>) => Promise<ToolResult>;

/**
 * The server both hosts share: `tools/list` answers `descriptors`, and `tools/call` checks the
 * arguments against the named tool's schema before its handler runs. An unknown tool and a
 * handler that throws are JSON-RPC errors.
 */
export function createToolServer(
  info: Pick<WireOptions, "name" | "version" | "diagnostic">,
  descriptors: McpToolDescriptorFile,
  handlerFor: (name: string) => ToolHandler | undefined,
): Server {
  const validators = compileArgumentValidators(descriptors);
  const server = new Server(
    { name: info.name, version: info.version },
    { capabilities: { tools: {} }, supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS] },
  );

  server.setRequestHandler("tools/list", () => ({ tools: descriptors.tools as never }));

  server.setRequestHandler("tools/call", async (request) => {
    const name = request.params.name;
    const validate = validators.get(name);
    const handler = validate === undefined ? undefined : handlerFor(name);
    if (validate === undefined || handler === undefined) {
      info.diagnostic(`tools/call: no tool is named ${JSON.stringify(name)}`);
      throw new ProtocolError(ProtocolErrorCode.InvalidParams, "Unknown tool.");
    }

    const checked = validate(request.params.arguments ?? {});
    if (!checked.ok) return toolResult({ code: "invalid_arguments", paths: checked.paths } satisfies LocalToolError, true);

    try {
      return await handler(checked.value);
    } catch (error) {
      info.diagnostic(`tools/call ${name}: unexpected fault\n${describe(error)}`);
      throw new ProtocolError(ProtocolErrorCode.InternalError, "Internal error.");
    }
  });

  return server;
}

/**
 * Builds the gameplay server over `tools`. Not connected: the caller connects a transport —
 * stdio in the host, an in-memory pair in tests.
 */
export function createWireServer(tools: McpTools, descriptors: McpToolDescriptorFile, options: WireOptions): Server {
  return createToolServer(options, descriptors, (name) => {
    const tool = (tools as unknown as Record<string, ((args: unknown) => Promise<unknown>) | undefined>)[name];
    if (tool === undefined) return undefined;
    return async (value) => {
      const args = PROFILE_DEFAULTED.has(name) && !Object.hasOwn(value, "profileId") ? { ...value, profileId: options.defaultProfileId } : value;
      try {
        return toolResult(successShape(name, await tool(args)), false);
      } catch (error) {
        if (error instanceof SessionStoreError) return toolResult({ code: error.code, operation: error.operation } satisfies LocalToolError, true);
        throw error;
      }
    };
  });
}

/**
 * Answers `server` over stdio until stdin closes or the process is asked to stop. `diagnostic`
 * takes what stderr is told; stdout carries JSON-RPC frames only.
 */
export async function serveStdio(server: Server, stdin: Readable, stdout: Writable, diagnostic: (line: string) => void): Promise<void> {
  const closed = new Promise<void>((resolveClosed) => {
    server.onclose = () => resolveClosed();
  });
  const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
  server.onerror = (error) => diagnostic(`transport: ${messageOf(error)}`);
  const stop = (): void => {
    server.close().catch((error: unknown) => diagnostic(`close: ${messageOf(error)}`));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const screened = stdin.pipe(screenFrames(stdout, diagnostic));
    await server.connect(new StdioServerTransport(screened, stdout));
    await closed;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    // A stop by signal closes the transport while stdin is still open, and an open stdin keeps
    // the process alive: it is let go here, so the caller can finish and the process end.
    stdin.unpipe();
    stdin.destroy();
  }
}

/**
 * The screen in front of the stdio transport (04 §13.3, a malformed request). The SDK's transport
 * drops a line that is not JSON, and reports one that is JSON but not a JSON-RPC message only to
 * `onerror`, so a client that sent an `id` would wait forever. This passes every well-formed
 * line through unchanged and answers the rest itself: `-32700` for a line that is not JSON,
 * `-32600` for one that is (a batch included, which neither revision has), with the frame's own
 * `id` when it carries a usable one and `null` otherwise. Neither message names anything the
 * frame held; the detail goes to the diagnostic sink. A blank line is skipped. Each answer is one
 * `write` of one whole line, so it never interleaves with the transport's own frames (C32).
 */
export function screenFrames(stdout: Writable, diagnostic: (line: string) => void): Transform {
  let pending = Buffer.alloc(0);
  const answer = (id: string | number | null, code: number, message: string): void => {
    stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } })}\n`);
  };
  const screen = (line: string): string | undefined => {
    if (line.trim() === "") return undefined;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      diagnostic("a frame on stdin is not JSON; answered with a parse error");
      answer(null, ProtocolErrorCode.ParseError, "Parse error.");
      return undefined;
    }
    try {
      deserializeMessage(line);
      return line;
    } catch (error) {
      const candidate = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { id?: unknown }).id : undefined;
      const id = typeof candidate === "string" || (typeof candidate === "number" && Number.isFinite(candidate)) ? candidate : null;
      diagnostic(`a frame on stdin is not a JSON-RPC message; answered with an invalid-request error: ${error instanceof Error ? error.message : String(error)}`);
      answer(id, ProtocolErrorCode.InvalidRequest, "Invalid request.");
      return undefined;
    }
  };
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      pending = Buffer.concat([pending, chunk]);
      let index: number;
      while ((index = pending.indexOf(0x0a)) !== -1) {
        const line = pending.toString("utf8", 0, index).replace(/\r$/, "");
        pending = pending.subarray(index + 1);
        const passed = screen(line);
        if (passed !== undefined) this.push(`${passed}\n`);
      }
      if (pending.length > STDIO_DEFAULT_MAX_BUFFER_SIZE) {
        done(new Error(`a frame on stdin exceeded ${STDIO_DEFAULT_MAX_BUFFER_SIZE} bytes`));
        return;
      }
      done();
    },
  });
}

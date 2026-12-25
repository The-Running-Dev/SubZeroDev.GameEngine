/**
 * S193.2–S193.8: the wire, in process. A real SDK `Client` (and, where a frame no client would
 * send is the point, raw JSON-RPC) talks to `createWireServer` over the SDK's in-memory transport
 * pair, with the real session layer over Hollow Moon behind it.
 */

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { Server } from "@modelcontextprotocol/server";
import { createEngine } from "../../core/kernel/engine.js";
import type { KindRegistry } from "../../core/kernel/types.js";
import { createInMemoryProfileStore } from "../../core/session/profile-store.js";
import { createSessionLayer } from "../../core/session/store.js";
import type { SessionStore } from "../../core/session/types.js";
import { buildValidatedContentRegistry } from "../../core/validation/tiered.js";
import { storyGraphKind } from "../../kinds/story-graph/kind.js";
import { createMcpTools, type McpTools } from "../../mcp/server.js";
import { fromPortable, type PortableCampaign } from "../../portable/format.js";
import { readDescriptors } from "./arguments.js";
import { createWireServer, SUPPORTED_PROTOCOL_VERSIONS } from "./wire.js";

const HOLLOW_MOON = new URL("../../../campaigns/hollow-moon.campaign.json", import.meta.url);
const DESCRIPTORS = readDescriptors();

function hollowMoonStore(): SessionStore {
  const kinds = { "story-graph": storyGraphKind } as unknown as KindRegistry;
  const portable = JSON.parse(readFileSync(HOLLOW_MOON, "utf8")) as PortableCampaign;
  const registry = buildValidatedContentRegistry([fromPortable(portable).built], kinds);
  if (!registry.ok || registry.value === undefined) throw new Error("Hollow Moon must build");
  return createSessionLayer({ engine: createEngine({ kinds, registry: registry.value }), registry: registry.value, profiles: createInMemoryProfileStore() });
}

/** Counts every method call that reaches the store. */
function spied(store: SessionStore): { store: SessionStore; calls: string[] } {
  const calls: string[] = [];
  const proxy = new Proxy(store, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        calls.push(String(property));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { store: proxy, calls };
}

interface Harness {
  readonly store: SessionStore;
  readonly calls: string[];
  readonly diagnostics: string[];
  readonly server: Server;
}

function harness(options: { tools?: (store: SessionStore) => McpTools; defaultProfileId?: string } = {}): Harness {
  const { store, calls } = spied(hollowMoonStore());
  const diagnostics: string[] = [];
  const server = createWireServer((options.tools ?? createMcpTools)(store), DESCRIPTORS, {
    name: "game-engine",
    version: "test",
    defaultProfileId: options.defaultProfileId ?? "local",
    diagnostic: (line) => diagnostics.push(line),
  });
  return { store, calls, diagnostics, server };
}

async function connectClient(server: Server, versions?: string[]): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "wire-test", version: "1" }, versions === undefined ? {} : { supportedProtocolVersions: versions });
  await client.connect(clientSide);
  return client;
}

interface RawResponse {
  readonly id: number;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** A JSON-RPC peer with no SDK client in the way, for frames a client would never send. */
async function connectRaw(server: Server): Promise<(method: string, params?: unknown) => Promise<RawResponse>> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const pending = new Map<number, (response: RawResponse) => void>();
  clientSide.onmessage = (message) => {
    const response = message as unknown as RawResponse;
    pending.get(response.id)?.(response);
  };
  await clientSide.start();
  let next = 1;
  return (method, params) =>
    new Promise((resolve) => {
      const id = next++;
      pending.set(id, resolve);
      void clientSide.send({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) } as never);
    });
}

async function initializeRaw(request: (method: string, params?: unknown) => Promise<RawResponse>, protocolVersion = "2025-11-25"): Promise<RawResponse> {
  return request("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "raw", version: "1" } });
}

type CallResult = { structuredContent?: Record<string, unknown>; content: { type: string; text?: string }[]; isError?: boolean };

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallResult> {
  return (await client.callTool({ name, arguments: args })) as CallResult;
}

/** Every `structuredContent` is an object mirrored by exactly one text block of the same JSON. */
function expectMirrored(result: CallResult): Record<string, unknown> {
  expect(typeof result.structuredContent).toBe("object");
  expect(Array.isArray(result.structuredContent)).toBe(false);
  expect(result.content).toHaveLength(1);
  expect(result.content[0]?.type).toBe("text");
  expect(JSON.parse(result.content[0]?.text ?? "")).toEqual(result.structuredContent);
  return result.structuredContent as Record<string, unknown>;
}

describe("S193.1 — the supported protocol revisions", () => {
  it("are exactly 2025-11-25 and 2025-06-18, preferred first", () => {
    expect([...SUPPORTED_PROTOCOL_VERSIONS]).toEqual(["2025-11-25", "2025-06-18"]);
  });

  it.each(["2025-03-26", "2024-11-05", "1999-01-01"])("answers an offer of %s with 2025-11-25", async (offer) => {
    const request = await connectRaw(harness().server);
    expect((await initializeRaw(request, offer)).result?.protocolVersion).toBe("2025-11-25");
  });
});

describe("S193.2 — the method set", () => {
  it("answers ping with an empty result", async () => {
    const request = await connectRaw(harness().server);
    await initializeRaw(request);
    expect((await request("ping")).result).toEqual({});
  });

  it.each(["resources/list", "prompts/list", "resources/templates/list", "logging/setLevel", "completion/complete", "server/discover", "tools/nonexistent"])("answers %s with method-not-found", async (method) => {
    const request = await connectRaw(harness().server);
    await initializeRaw(request);
    expect((await request(method, {})).error?.code).toBe(-32601);
  });
});

describe("S193.3 — tools/list", () => {
  it("returns the fourteen descriptors of mcp/tools.json, sorted by name", async () => {
    const client = await connectClient(harness().server);
    const listed = await client.listTools();
    expect(JSON.parse(JSON.stringify(listed.tools))).toEqual(DESCRIPTORS.tools);
    const names = listed.tools.map((tool) => tool.name);
    expect(names).toHaveLength(14);
    expect(names).toEqual([...names].sort());
  });

  it("names exactly McpTools' keys", () => {
    const keys = Object.keys(createMcpTools(hollowMoonStore())).sort();
    expect(DESCRIPTORS.tools.map((tool) => tool.name).sort()).toEqual(keys);
  });

  it("gives every tool a closed, self-contained object schema", () => {
    for (const tool of DESCRIPTORS.tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema.additionalProperties).toBe(false);
      const text = JSON.stringify(tool.inputSchema);
      expect(text).not.toContain('"$ref"');
      expect(text).not.toContain('"$id"');
    }
  });

  it("start_game takes campaignId, seed and profileId; audience and kindProfileData are invalid_arguments", async () => {
    const h = harness();
    const client = await connectClient(h.server);
    const started = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s", profileId: "p" }));
    expect(typeof started.sessionId).toBe("string");
    const before = h.calls.length;
    for (const extra of [{ audience: "debug" }, { kindProfileData: {} }]) {
      const refused = await call(client, "start_game", { campaignId: "hollow-moon", ...extra });
      expect(refused.isError).toBe(true);
      expect(expectMirrored(refused)).toEqual({ code: "invalid_arguments", paths: [`/${Object.keys(extra)[0] ?? ""}`] });
    }
    expect(h.calls.length).toBe(before);
  });
});

describe.each([["2025-11-25"], ["2025-06-18"]])("S193.4 — the three result channels on %s", (version) => {
  let h: Harness;
  let client: Client;
  beforeEach(async () => {
    h = harness();
    client = await connectClient(h.server, [version]);
    expect(client.getNegotiatedProtocolVersion()).toBe(version);
  });

  it("answers schema failures with invalid_arguments, RFC 6901 paths sorted and unique, and no store call", async () => {
    const cases: [string, Record<string, unknown>, string[]][] = [
      ["get_scene", {}, ["/sessionId"]],
      ["get_scene", { sessionId: 7 }, ["/sessionId"]],
      ["choose", { sessionId: "s", actionId: "a", params: { x: { nested: true } } }, ["/params/x"]],
      ["choose", { "a/b~c": 1 }, ["/actionId", "/a~1b~0c", "/sessionId"]],
      ["delete_save", { profileId: 1, saveId: 2 }, ["/expectedSavedAt", "/profileId", "/saveId"]],
      ["branch_session", { sessionId: "s", atActionCount: "3" }, ["/atActionCount"]],
    ];
    for (const [tool, args, paths] of cases) {
      const result = await call(client, tool, args);
      expect(result.isError).toBe(true);
      expect(expectMirrored(result)).toEqual({ code: "invalid_arguments", paths });
    }
    expect(h.calls).toEqual([]);
  });

  it("answers a thrown SessionStoreError with its code and operation", async () => {
    const result = await call(client, "get_scene", { sessionId: "no-such-session" });
    expect(result.isError).toBe(true);
    expect(expectMirrored(result)).toEqual({ code: "unknown_session", operation: "session" });
  });

  it("returns a refused move as a normal result carrying the whole SessionActionResult", async () => {
    const { sessionId } = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s" })) as { sessionId: string };
    const direct = createMcpTools(h.store);
    for (const tool of ["choose", "preview_action"] as const) {
      const result = await call(client, tool, { sessionId, actionId: "use-potion" });
      expect(result.isError).toBeUndefined();
      const refused = expectMirrored(result);
      expect(refused.ok).toBe(false);
      // A refused move changes nothing, so asking the façade directly gives the same result.
      expect(refused).toEqual(JSON.parse(JSON.stringify(await direct[tool]({ sessionId, actionId: "use-potion" }))));
    }
  });

  it("defaults delete_session's profileId and answers it with {}", async () => {
    const { sessionId } = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s" })) as { sessionId: string };
    expect(expectMirrored(await call(client, "delete_session", { sessionId }))).toEqual({});
    expect((await call(client, "get_scene", { sessionId })).isError).toBe(true);
  });

  it("wraps list_saves as { saves } and answers delete_save with {}", async () => {
    const { sessionId } = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s" })) as { sessionId: string };
    const { saveId } = expectMirrored(await call(client, "save_game", { sessionId })) as { saveId: string };
    const listed = expectMirrored(await call(client, "list_saves", { profileId: "local" })) as { saves: { saveId: string; savedAt: string }[] };
    expect(listed.saves.map((save) => save.saveId)).toEqual([saveId]);
    const savedAt = listed.saves[0]?.savedAt ?? "";
    expect(expectMirrored(await call(client, "delete_save", { profileId: "local", saveId, expectedSavedAt: savedAt }))).toEqual({});
    expect(expectMirrored(await call(client, "list_saves", { profileId: "local" }))).toEqual({ saves: [] });
  });
});

describe("S193.5 — sanitized JSON-RPC errors", () => {
  const SECRET = "SECRET-ARGUMENT-VALUE";

  it("an unknown tool names neither the tool's arguments nor its name; the detail is on stderr", async () => {
    const h = harness();
    const request = await connectRaw(h.server);
    await initializeRaw(request);
    const response = await request("tools/call", { name: "no_such_tool", arguments: { x: SECRET } });
    expect(response.error?.code).toBe(-32602);
    expect(JSON.stringify(response.error)).not.toContain(SECRET);
    expect(h.diagnostics.join("\n")).toContain("no_such_tool");
  });

  it.each([
    ["a missing name", { arguments: { x: SECRET } }],
    ["non-object arguments", { name: "get_scene", arguments: SECRET }],
    ["array arguments", { name: "get_scene", arguments: [SECRET] }],
  ])("a malformed request (%s) is a JSON-RPC error naming no argument value", async (_, params) => {
    const h = harness();
    const request = await connectRaw(h.server);
    await initializeRaw(request);
    const response = await request("tools/call", params);
    expect(response.error?.code).toBe(-32602);
    expect(JSON.stringify(response.error)).not.toContain(SECRET);
    expect(h.calls).toEqual([]);
  });

  it("an injected fault is an internal error naming neither the arguments nor the exception's text; the detail is on stderr", async () => {
    const EXCEPTION = "SECRET-EXCEPTION-TEXT";
    const h = harness({
      tools: (store) => ({
        ...createMcpTools(store),
        get_scene: () => Promise.reject(new Error(EXCEPTION)),
      }),
    });
    const request = await connectRaw(h.server);
    await initializeRaw(request);
    const response = await request("tools/call", { name: "get_scene", arguments: { sessionId: SECRET } });
    expect(response.error?.code).toBe(-32603);
    expect(JSON.stringify(response.error)).not.toContain(SECRET);
    expect(JSON.stringify(response.error)).not.toContain(EXCEPTION);
    expect(h.diagnostics.join("\n")).toContain(EXCEPTION);
  });
});

describe("S193.6 — identifiers must be well-formed UTF-16", () => {
  it.each([
    ["start_game", { campaignId: "hollow-moon", profileId: "\ud800" }, "/profileId"],
    ["list_campaigns", { profileId: "\ud801" }, "/profileId"],
    ["list_saves", { profileId: "a\udc00b" }, "/profileId"],
    ["load_game", { saveId: "\ud800" }, "/saveId"],
    ["delete_save", { profileId: "local", saveId: "\udfff", expectedSavedAt: "t" }, "/saveId"],
    ["start_game", { campaignId: "hollow\ud800moon" }, "/campaignId"],
  ])("%s with %j is invalid_arguments at its pointer with no store call", async (tool, args, path) => {
    const h = harness();
    const client = await connectClient(h.server);
    const result = await call(client, tool, args);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ code: "invalid_arguments", paths: [path] });
    expect(h.calls).toEqual([]);
  });

  it("plays and saves under the profile \"\\ufffd\", apart from every other profile", async () => {
    const client = await connectClient(harness().server);
    const { sessionId } = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s", profileId: "\ufffd" })) as { sessionId: string };
    expect(expectMirrored(await call(client, "choose", { sessionId, actionId: "travel-road" })).ok).toBe(true);
    const { saveId } = expectMirrored(await call(client, "save_game", { sessionId })) as { saveId: string };
    const listed = expectMirrored(await call(client, "list_saves", { profileId: "\ufffd" })) as { saves: { saveId: string }[] };
    expect(listed.saves.map((save) => save.saveId)).toEqual([saveId]);
    expect(expectMirrored(await call(client, "list_saves", { profileId: "local" }))).toEqual({ saves: [] });
  });
});

describe("S193.7 — the profile default", () => {
  function recording(defaultProfileId?: string): { harness: Harness; received: [string, unknown][] } {
    const received: [string, unknown][] = [];
    const h = harness({
      ...(defaultProfileId === undefined ? {} : { defaultProfileId }),
      tools: (store) => {
        const real = createMcpTools(store) as unknown as Record<string, (args: unknown) => Promise<unknown>>;
        return Object.fromEntries(
          Object.entries(real).map(([name, tool]) => [
            name,
            (args: unknown) => {
              received.push([name, args]);
              return tool(args);
            },
          ]),
        ) as unknown as McpTools;
      },
    });
    return { harness: h, received };
  }

  it.each([
    [undefined, "local"],
    ["casey", "casey"],
    ["", ""],
  ])("with --profile %j, start_game and list_campaigns default to %j", async (flag, expected) => {
    const { harness: h, received } = recording(flag);
    const client = await connectClient(h.server);
    await call(client, "list_campaigns", {});
    await call(client, "start_game", { campaignId: "hollow-moon" });
    expect(received).toEqual([
      ["list_campaigns", { profileId: expected }],
      ["start_game", { campaignId: "hollow-moon", profileId: expected }],
    ]);
  });

  it("uses an explicit profileId, \"\" included, as given", async () => {
    const { harness: h, received } = recording("casey");
    const client = await connectClient(h.server);
    await call(client, "list_campaigns", { profileId: "" });
    await call(client, "start_game", { campaignId: "hollow-moon", profileId: "" });
    expect(received).toEqual([
      ["list_campaigns", { profileId: "" }],
      ["start_game", { campaignId: "hollow-moon", profileId: "" }],
    ]);
  });

  it("defaults no other tool", async () => {
    const { harness: h, received } = recording("casey");
    const client = await connectClient(h.server);
    await call(client, "list_saves", { profileId: "other" });
    await call(client, "get_scene", { sessionId: "x" });
    await call(client, "load_game", { saveId: "x" });
    expect(received).toEqual([
      ["list_saves", { profileId: "other" }],
      ["get_scene", { sessionId: "x" }],
      ["load_game", { saveId: "x" }],
    ]);
  });
});

describe("S193.8 — branch_session's fork point is the store's to refuse", () => {
  it.each([-1, 0.5])("atActionCount %d reaches the store and returns invalid_fork_point", async (atActionCount) => {
    const h = harness();
    const client = await connectClient(h.server);
    const { sessionId } = expectMirrored(await call(client, "start_game", { campaignId: "hollow-moon", seed: "s" })) as { sessionId: string };
    const before = h.calls.length;
    const result = await call(client, "branch_session", { sessionId, atActionCount });
    expect(h.calls.length).toBeGreaterThan(before);
    expect(result.isError).toBe(true);
    expect(expectMirrored(result)).toEqual({ code: "invalid_fork_point", operation: expect.any(String) as unknown });
  });
});

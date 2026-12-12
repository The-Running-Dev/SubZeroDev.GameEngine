/**
 * One process per data directory (design 18 §9; contract 04 §13.4, C31).
 *
 * The lock is an endpoint the kernel owns, so it cannot outlive its holder: a named pipe on
 * Windows, an abstract-namespace Unix socket on Linux, named by a hash of the directory's
 * `directoryId` rather than its path, so every alias of one directory contends for one endpoint.
 * Acquiring is listening. A starter that finds the name taken connects, reads the holder's
 * one-line `{ pid, host, startedAt, engineVersion }` for its diagnostic, and refuses; there is no
 * override.
 *
 * `holder.json` covers what one endpoint cannot — another machine, or another network namespace
 * of this one. After acquiring, an absent record is published no-clobber; a record from this
 * scope and this `directoryId` is a dead writer's and is replaced; anything else refuses, because
 * this process cannot know whether that owner lives. Release removes the record only while its
 * `ownerToken` is still this process's own.
 *
 * macOS has neither an abstract namespace nor a stale-free socket file; the command refuses there
 * before this module is reached (04 §13.1, exit 7).
 */

import { createHash } from "node:crypto";
import { readFileSync, readlinkSync, unlinkSync } from "node:fs";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { hostname } from "node:os";
import { join } from "node:path";
import { HOLDER_FILE, publishOnce, publishReplace, type Checked } from "./directory.js";

export interface LocalHolder {
  readonly pid: number;
  /** The endpoint scope the lock compares: the host name, and on Linux the network namespace. */
  readonly host: string;
  readonly directoryId: string;
  /** ISO 8601, wall clock; diagnostics only. */
  readonly startedAt: string;
  readonly engineVersion: string;
  /** Random; release removes only its own. */
  readonly ownerToken: string;
}

/** What the endpoint tells a refused starter: the record without the token or the identity. */
export type HolderNotice = Pick<LocalHolder, "pid" | "host" | "startedAt" | "engineVersion">;

/** The platforms with a kernel-released endpoint this design can use. */
export function lockSupported(platform: NodeJS.Platform): boolean {
  return platform === "win32" || platform === "linux";
}

/** 18 §9: `<k>` is the first 32 hex digits of SHA-256 over `directoryId`, not over the path. */
export function endpointName(directoryId: string, platform: NodeJS.Platform): string {
  const k = createHash("sha256").update(directoryId, "utf8").digest("hex").slice(0, 32);
  return platform === "win32" ? `\\\\.\\pipe\\subzerodev-game-engine-${k}` : `\0subzerodev-game-engine-${k}`;
}

/**
 * The scope one endpoint name covers: the OS host name, and on Linux also the network namespace,
 * since abstract socket names are per namespace. The namespace is read as its link text,
 * `net:[<inode>]`.
 */
export function lockScope(platform: NodeJS.Platform): Checked<string> {
  if (platform !== "linux") return { ok: true, value: hostname() };
  try {
    return { ok: true, value: `${hostname()} ${readlinkSync("/proc/self/ns/net")}` };
  } catch (error) {
    return { ok: false, reason: `this process cannot read its network namespace, which scopes the lock on Linux: ${messageOf(error)}` };
  }
}

/** How long a refused starter waits for the live holder's notice. Diagnostics only. */
const NOTICE_TIMEOUT_MS = 2000;
/** Listen attempts when the name is taken but nobody answers: the holder exited in between. */
const LISTEN_ATTEMPTS = 5;

type Listened =
  | { readonly held: true; readonly server: Server }
  | { readonly held: false; readonly notice: string | undefined; readonly code: string | undefined };

/** The accepted connections of each held endpoint, closed with it. */
const connections = new WeakMap<Server, Set<Socket>>();

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function codeOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : undefined;
}

/** Connects to a taken endpoint and reads one line. `connected: false` when nobody listens. */
function readNotice(name: string): Promise<{ connected: boolean; line: string | undefined }> {
  return new Promise((settle) => {
    let connected = false;
    let text = "";
    const socket = createConnection(name);
    const finish = (): void => {
      clearTimeout(timer);
      socket.destroy();
      const newline = text.indexOf("\n");
      settle({ connected, line: connected ? (newline >= 0 ? text.slice(0, newline) : text) || undefined : undefined });
    };
    const timer = setTimeout(finish, NOTICE_TIMEOUT_MS);
    socket.setEncoding("utf8");
    socket.on("connect", () => (connected = true));
    socket.on("data", (chunk: string) => {
      text += chunk;
      if (text.includes("\n")) finish();
    });
    socket.on("end", finish);
    socket.on("error", finish);
  });
}

function listen(server: Server, name: string): Promise<Error | undefined> {
  return new Promise((settle) => {
    const failed = (error: Error): void => settle(error);
    server.once("error", failed);
    server.listen(name, () => {
      server.off("error", failed);
      settle(undefined);
    });
  });
}

/**
 * Acquires the endpoint, or reports the live holder's notice. Every connection to a held
 * endpoint is answered with `notice` and closed. The server is unreferenced: it never by itself
 * keeps the process alive, and the kernel releases it when the process ends however it ends.
 */
export async function acquireEndpoint(name: string, notice: HolderNotice): Promise<Listened> {
  const line = `${JSON.stringify(notice)}\n`;
  let code: string | undefined;
  for (let attempt = 0; attempt < LISTEN_ATTEMPTS; attempt++) {
    const open = new Set<Socket>();
    const server = createServer((socket) => {
      // A connection never keeps this process alive, and one that is never read is closed
      // with the endpoint rather than holding the process open after it has served.
      socket.unref();
      open.add(socket);
      socket.on("close", () => open.delete(socket));
      socket.on("error", () => undefined);
      // Written, then destroyed once the pipe has the line: not `end`, whose shutdown on a
      // Windows pipe waits for the peer to read, so a client that never reads would hold the
      // process open after it released. The line stays readable after the destroy.
      socket.write(line, () => socket.destroy());
    });
    const failure = await listen(server, name);
    if (failure === undefined) {
      server.on("error", () => undefined);
      server.unref();
      connections.set(server, open);
      return { held: true, server };
    }
    // libuv reports a taken pipe name as EADDRINUSE; EACCES is the same refusal on some Windows builds.
    code = codeOf(failure);
    if (code !== "EADDRINUSE" && code !== "EACCES") throw failure;
    const answer = await readNotice(name);
    if (answer.connected) return { held: false, notice: answer.line, code };
  }
  return { held: false, notice: undefined, code };
}

/** Closes the endpoint and its open connections; the name is free once this resolves. */
export function releaseEndpoint(server: Server): Promise<void> {
  for (const socket of connections.get(server) ?? []) socket.destroy();
  return new Promise((settle) => server.close(() => settle()));
}

/**
 * A refused starter's sentence about the live holder, from its notice line. With no line, `code`
 * is how listening failed: EACCES can also mean a name taken by another user, so it is named.
 */
export function describeNotice(line: string | undefined, code?: string): string {
  if (line === undefined) return `it did not say who it is${code === undefined ? "" : `; listening on its endpoint failed with ${code}`}`;
  try {
    const notice = JSON.parse(line) as Partial<HolderNotice>;
    return `pid ${String(notice.pid)} on host ${JSON.stringify(notice.host)}, started ${String(notice.startedAt)}, engine ${String(notice.engineVersion)}`;
  } catch {
    return `it answered ${JSON.stringify(line)}`;
  }
}

function readHolderText(root: string): { kind: "absent" } | { kind: "text"; text: string } | { kind: "unreadable"; reason: string } {
  try {
    return { kind: "text", text: readFileSync(join(root, HOLDER_FILE), "utf8") };
  } catch (error) {
    if (codeOf(error) === "ENOENT") return { kind: "absent" };
    return { kind: "unreadable", reason: messageOf(error) };
  }
}

/** The scope and identity of a record, or why it cannot be read. Other fields are diagnostics. */
function decodeHolder(text: string): { host: string; directoryId: string; ownerToken: string | undefined } | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.host !== "string" || typeof record.directoryId !== "string") return undefined;
  return { host: record.host, directoryId: record.directoryId, ownerToken: typeof record.ownerToken === "string" ? record.ownerToken : undefined };
}

const OFFLINE_RECOVERY = `this process cannot know whether that owner is alive. With every process stopped, delete ${HOLDER_FILE} by hand`;

export interface ClaimHooks {
  /** Runs between reading an absent record and publishing this one. Tests drive the race here. */
  readonly afterAbsentRead?: () => void;
}

/**
 * 18 §9, after the endpoint is held. Publishes `record` no-clobber when no record exists, replaces
 * a record from this scope and this directory, and refuses anything else.
 */
export function claimHolder(root: string, record: LocalHolder, hooks: ClaimHooks = {}): Checked<void> {
  const bytes = `${JSON.stringify(record)}\n`;
  const read = readHolderText(root);
  if (read.kind === "unreadable") return { ok: false, reason: `${HOLDER_FILE} cannot be read (${read.reason}); ${OFFLINE_RECOVERY}` };
  if (read.kind === "absent") {
    hooks.afterAbsentRead?.();
    let outcome: ReturnType<typeof publishOnce>;
    try {
      outcome = publishOnce(root, HOLDER_FILE, bytes);
    } catch (error) {
      return { ok: false, reason: `${HOLDER_FILE} cannot be written: ${messageOf(error)}` };
    }
    if (outcome.kind === "published") return { ok: true, value: undefined };
    return { ok: false, reason: `${HOLDER_FILE} was published by another owner between this process's read and its write; ${OFFLINE_RECOVERY}` };
  }
  const found = decodeHolder(read.text);
  if (found === undefined) return { ok: false, reason: `${HOLDER_FILE} is unreadable; ${OFFLINE_RECOVERY}` };
  if (found.host !== record.host) return { ok: false, reason: `${HOLDER_FILE} names host ${JSON.stringify(found.host)}, not this one (${JSON.stringify(record.host)}); ${OFFLINE_RECOVERY}` };
  if (found.directoryId !== record.directoryId) return { ok: false, reason: `${HOLDER_FILE} was written for directory ${JSON.stringify(found.directoryId)}, not this one (${record.directoryId}); ${OFFLINE_RECOVERY}` };
  // This scope's kernel just granted the endpoint, so the record's writer is dead.
  try {
    publishReplace(root, HOLDER_FILE, bytes);
  } catch (error) {
    return { ok: false, reason: `${HOLDER_FILE} cannot be written: ${messageOf(error)}` };
  }
  return { ok: true, value: undefined };
}

/** Removes `holder.json` only while its `ownerToken` is `ownerToken`. Reports whether it did. */
export function releaseHolder(root: string, ownerToken: string): boolean {
  const read = readHolderText(root);
  if (read.kind !== "text" || decodeHolder(read.text)?.ownerToken !== ownerToken) return false;
  try {
    unlinkSync(join(root, HOLDER_FILE));
    return true;
  } catch {
    return false;
  }
}

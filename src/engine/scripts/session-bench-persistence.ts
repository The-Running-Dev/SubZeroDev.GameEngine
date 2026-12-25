/**
 * Benchmark-only: an instrumentation wrapper that counts, sizes and times every call a session
 * store makes to a `SessionPersistence` (S148.1), around any adapter (S150.2). Without a host's
 * adapter it wraps the in-memory reference below, which holds §7.2's compare-and-swap rule and
 * copies records both ways, as a real database would, so the store pays the same copies it
 * would against one. The blob is copied too (S149.6): a shared string would let the cache and
 * the adapter hold one copy between them, and heap per cached session would read as the
 * record's shell alone.
 *
 * Its per-session read counts are how S149 infers cache occupancy (S149.7): a `sessions.get`
 * is a cache miss, since the store reads persistence only for a session it does not hold.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import {
  SESSION_PERSISTENCE_CONFLICT,
  type SessionPersistence,
  type StoredSaveRecord,
  type StoredSessionRecord,
} from "../src/core/session/types.js";

export const ADAPTER_OPERATIONS = [
  "sessions.get", "sessions.put", "sessions.delete", "saves.get", "saves.put", "saves.listByProfile", "saves.delete",
] as const;
export type AdapterOperation = (typeof ADAPTER_OPERATIONS)[number];

export interface AdapterTotals {
  readonly calls: Readonly<Record<AdapterOperation, number>>;
  readonly timeMs: Readonly<Record<AdapterOperation, number>>;
  readonly bytesWritten: { readonly sessions: number; readonly saves: number };
}

export interface InstrumentedPersistence {
  readonly persistence: SessionPersistence;
  /** A copy of the running totals; subtract two to attribute calls to one command. */
  totals(): AdapterTotals;
  /** Byte length of every session blob written, in write order. */
  readonly sessionBlobBytes: readonly number[];
  /** Byte length of every save blob written, in write order. */
  readonly saveBlobBytes: readonly number[];
  /** The blob the wrapped adapter holds for a session now, read past the instrumentation: not counted, not timed. */
  storedBlob(sessionId: string): Promise<string | undefined>;
  /** How many times `sessions.get` has been called for `sessionId` — each one a reload. */
  readsOf(sessionId: string): number;
  /** Holds every later `sessions.put` before it reaches the adapter, until `release()` (S149.4). */
  holdPuts(): PutHold;
}

export interface PutHold {
  /** Sessions whose writes are waiting now, in arrival order. */
  waiting(): readonly string[];
  /** Resolves once `count` writes are waiting. */
  whenWaiting(count: number): Promise<void>;
  /** Lets `sessionId`'s waiting write run, and later ones stay held; with no argument, lets every waiting and later write run. */
  release(sessionId?: string): void;
}

/** Makes one fresh, empty adapter: called once per warm-up or measured run (S150.1). */
export type PersistenceFactory = () => SessionPersistence | Promise<SessionPersistence>;

/** A fresh string with the same text, never one the caller still holds. */
const owned = (text: string): string => Buffer.from(text, "utf8").toString("utf8");

const zero = (): Record<AdapterOperation, number> =>
  Object.fromEntries(ADAPTER_OPERATIONS.map((op) => [op, 0])) as Record<AdapterOperation, number>;

/** The reference adapter: in memory, compare-and-swap on session writes, every record copied in and out. */
export function createMemoryPersistence(): SessionPersistence {
  const sessions = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
  return {
    sessions: {
      get: async (sessionId) => {
        const row = sessions.get(sessionId);
        return row ? { ...row, blob: owned(row.blob) } : undefined;
      },
      put: async (record) => {
        const stored = sessions.get(record.sessionId);
        if (stored && stored.revision !== record.revision - 1) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        sessions.set(record.sessionId, { ...record, blob: owned(record.blob) });
      },
      delete: async (sessionId, expectedRevision) => {
        if (sessions.get(sessionId)?.revision !== expectedRevision) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        sessions.delete(sessionId);
      },
    },
    saves: {
      get: async (saveId) => {
        const row = saves.get(saveId);
        return row ? { ...row, blob: owned(row.blob) } : undefined;
      },
      put: async (record) => { saves.set(record.saveId, { ...record, blob: owned(record.blob) }); },
      listByProfile: async (profileId) => [...saves.values()].filter((row) => row.profileId === profileId).map((row) => ({ ...row })),
      delete: async (saveId, expectedSavedAt) => { if (saves.get(saveId)?.savedAt === expectedSavedAt) saves.delete(saveId); },
    },
  };
}

/** Wraps `inner` so every call is counted and timed and every written blob sized, the same for any adapter (S150.2). */
export function createInstrumentedPersistence(inner: SessionPersistence = createMemoryPersistence()): InstrumentedPersistence {
  const calls = zero();
  const timeMs = zero();
  const bytesWritten = { sessions: 0, saves: 0 };
  const sessionBlobBytes: number[] = [];
  const saveBlobBytes: number[] = [];
  const reads = new Map<string, number>();
  type Hold = { waiters: { sessionId: string; wake: () => void }[]; watchers: { count: number; wake: () => void }[]; released: boolean };
  let hold: Hold | undefined;

  /** Waits for `release()` when writes are held. Outside `timed`, so held time is not adapter time. */
  async function heldWrite(sessionId: string): Promise<void> {
    const current = hold;
    if (!current || current.released) return;
    await new Promise<void>((wake) => {
      current.waiters.push({ sessionId, wake });
      for (const watcher of current.watchers.filter((w) => current.waiters.length >= w.count)) watcher.wake();
    });
  }

  /** Adapter time is call to settle, so an asynchronous adapter's own waits are its time. */
  async function timed<T>(op: AdapterOperation, body: () => Promise<T>): Promise<T> {
    calls[op] += 1;
    const start = performance.now();
    try {
      return await body();
    } finally {
      timeMs[op] += performance.now() - start;
    }
  }

  /** A write's bytes count once the adapter has accepted it: a refused write stored nothing. */
  const written = (blob: string, into: "sessions" | "saves", log: number[]): void => {
    const bytes = Buffer.byteLength(blob, "utf8");
    bytesWritten[into] += bytes;
    log.push(bytes);
  };

  const persistence: SessionPersistence = {
    sessions: {
      get: (sessionId) => {
        reads.set(sessionId, (reads.get(sessionId) ?? 0) + 1);
        return timed("sessions.get", () => inner.sessions.get(sessionId));
      },
      put: async (record) => {
        await heldWrite(record.sessionId);
        await timed("sessions.put", () => inner.sessions.put(record));
        written(record.blob, "sessions", sessionBlobBytes);
      },
      delete: (sessionId, expectedRevision) => timed("sessions.delete", () => inner.sessions.delete(sessionId, expectedRevision)),
    },
    saves: {
      get: (saveId) => timed("saves.get", () => inner.saves.get(saveId)),
      put: async (record) => {
        await timed("saves.put", () => inner.saves.put(record));
        written(record.blob, "saves", saveBlobBytes);
      },
      listByProfile: (profileId) => timed("saves.listByProfile", () => inner.saves.listByProfile(profileId)),
      delete: (saveId, expectedSavedAt) => timed("saves.delete", () => inner.saves.delete(saveId, expectedSavedAt)),
    },
  };

  return {
    persistence,
    totals: () => ({ calls: { ...calls }, timeMs: { ...timeMs }, bytesWritten: { ...bytesWritten } }),
    sessionBlobBytes,
    saveBlobBytes,
    storedBlob: async (sessionId) => (await inner.sessions.get(sessionId))?.blob,
    readsOf: (sessionId) => reads.get(sessionId) ?? 0,
    holdPuts() {
      if (hold && !hold.released) throw new Error("writes are already held");
      const current: Hold = { waiters: [], watchers: [], released: false };
      hold = current;
      return {
        waiting: () => current.waiters.map((w) => w.sessionId),
        whenWaiting: (count) => current.waiters.length >= count ? Promise.resolve()
          : new Promise<void>((wake) => { current.watchers.push({ count, wake }); }),
        release(sessionId) {
          if (sessionId === undefined) {
            current.released = true;
            for (const waiter of current.waiters.splice(0)) waiter.wake();
            return;
          }
          const index = current.waiters.findIndex((w) => w.sessionId === sessionId);
          if (index < 0) throw new Error(`no write is waiting for ${sessionId}`);
          current.waiters.splice(index, 1)[0]!.wake();
        },
      };
    },
  };
}

/** A fresh adapter from `create`, wrapped. */
export async function instrument(create: PersistenceFactory): Promise<InstrumentedPersistence> {
  return createInstrumentedPersistence(await create());
}

// ── S150.1, .3, .4 ──

const PERSISTENCE_METHODS = { sessions: ["get", "put", "delete"], saves: ["get", "put", "listByProfile", "delete"] } as const;

/** `value` as a `SessionPersistence`, or a refusal naming what it lacks. */
export function asPersistence(value: unknown, given: string): SessionPersistence {
  const missing = Object.entries(PERSISTENCE_METHODS).flatMap(([store, methods]) => {
    const target: unknown = value !== null && typeof value === "object" ? (value as Record<string, unknown>)[store] : undefined;
    const has = (method: string) => target !== null && typeof target === "object" && typeof (target as Record<string, unknown>)[method] === "function";
    return methods.filter((method) => !has(method)).map((method) => `${store}.${method}`);
  });
  if (missing.length > 0) throw new Error(`--persistence ${given}: the factory returned no SessionPersistence (missing ${missing.join(", ")})`);
  return value as SessionPersistence;
}

/** Which adapter a report measured. A host's storage time is the host's, not the engine's (S150.3). */
export type AdapterIdentity =
  | { readonly source: "engine"; readonly module: null; readonly sha256: null; readonly storageTime: string }
  | { readonly source: "host"; readonly module: string; readonly sha256: string; readonly storageTime: string };

export const REFERENCE_ADAPTER: AdapterIdentity = {
  source: "engine", module: null, sha256: null,
  storageTime: "the benchmark's in-memory reference adapter: adapter time is copying records in memory",
};

/**
 * Loads a host's `--persistence` module: its default export is a factory returning a
 * `SessionPersistence`, or a promise of one. Refused before any fixture is built when the
 * module is missing, has no default export function, or makes no adapter (S150.4). The factory
 * is called once here to check what it returns, then once per run.
 */
export async function loadPersistenceModule(given: string): Promise<{ create: PersistenceFactory; adapter: AdapterIdentity }> {
  const path = resolve(given);
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`--persistence ${given}: no such module`);
  const loaded = (await import(pathToFileURL(path).href)) as { default?: unknown };
  if (typeof loaded.default !== "function") throw new Error(`--persistence ${given}: the module has no default export factory`);
  const factory = loaded.default as () => unknown;
  const create: PersistenceFactory = async () => asPersistence(await factory(), given);
  await create();
  return {
    create,
    adapter: {
      source: "host", module: given, sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
      storageTime: "the host's: adapter time is the host's storage, not the engine's",
    },
  };
}

/** `after - before`, per operation. */
export function difference(after: AdapterTotals, before: AdapterTotals): AdapterTotals {
  const minus = (a: Readonly<Record<AdapterOperation, number>>, b: Readonly<Record<AdapterOperation, number>>) =>
    Object.fromEntries(ADAPTER_OPERATIONS.map((op) => [op, a[op] - b[op]])) as Record<AdapterOperation, number>;
  return {
    calls: minus(after.calls, before.calls),
    timeMs: minus(after.timeMs, before.timeMs),
    bytesWritten: { sessions: after.bytesWritten.sessions - before.bytesWritten.sessions, saves: after.bytesWritten.saves - before.bytesWritten.saves },
  };
}

export const totalTimeMs = (totals: AdapterTotals): number => ADAPTER_OPERATIONS.reduce((sum, op) => sum + totals.timeMs[op], 0);

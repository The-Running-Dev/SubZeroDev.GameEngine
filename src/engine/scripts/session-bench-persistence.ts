/**
 * Benchmark-only: an in-memory `SessionPersistence` that counts, sizes and times every call
 * (S148.1). It holds §7.2's compare-and-swap rule and copies records both ways, as a real
 * database would, so the store pays the same copies it would against one. The blob is copied
 * too (S149.6): a shared string would let the cache and the adapter hold one copy between
 * them, and heap per cached session would read as the record's shell alone.
 *
 * Its per-session read counts are how S149 infers cache occupancy (S149.7): a `sessions.get`
 * is a cache miss, since the store reads persistence only for a session it does not hold.
 */
import { performance } from "node:perf_hooks";
import {
  SESSION_PERSISTENCE_CONFLICT,
  type SessionPersistence,
  type StoredSaveRecord,
  type StoredSessionRecord,
} from "../src/core/session/types.js";

export const ADAPTER_OPERATIONS = [
  "sessions.get", "sessions.put", "saves.get", "saves.put", "saves.listByProfile", "saves.delete",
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
  /** The most recently written blob for a session — the state the store committed. */
  lastBlob(sessionId: string): string | undefined;
  /** How many times `sessions.get` has been called for `sessionId` — each one a reload. */
  readsOf(sessionId: string): number;
  /** Holds every later `sessions.put` before it runs, until `release()` (S149.4). */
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

/** A fresh string with the same text, never one the caller still holds. */
const owned = (text: string): string => Buffer.from(text, "utf8").toString("utf8");

const zero = (): Record<AdapterOperation, number> =>
  Object.fromEntries(ADAPTER_OPERATIONS.map((op) => [op, 0])) as Record<AdapterOperation, number>;

export function createInstrumentedPersistence(): InstrumentedPersistence {
  const sessions = new Map<string, StoredSessionRecord>();
  const saves = new Map<string, StoredSaveRecord>();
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

  async function timed<T>(op: AdapterOperation, body: () => T): Promise<T> {
    calls[op] += 1;
    const start = performance.now();
    try {
      return body();
    } finally {
      timeMs[op] += performance.now() - start;
    }
  }

  const persistence: SessionPersistence = {
    sessions: {
      get: (sessionId) => timed("sessions.get", () => {
        reads.set(sessionId, (reads.get(sessionId) ?? 0) + 1);
        const row = sessions.get(sessionId);
        return row ? { ...row, blob: owned(row.blob) } : undefined;
      }),
      put: async (record) => { await heldWrite(record.sessionId); return timed("sessions.put", () => {
        const stored = sessions.get(record.sessionId);
        if (stored && stored.revision !== record.revision - 1) throw Object.assign(new Error("revision conflict"), { name: SESSION_PERSISTENCE_CONFLICT });
        const bytes = Buffer.byteLength(record.blob, "utf8");
        bytesWritten.sessions += bytes;
        sessionBlobBytes.push(bytes);
        sessions.set(record.sessionId, { ...record, blob: owned(record.blob) });
      }); },
    },
    saves: {
      get: (saveId) => timed("saves.get", () => {
        const row = saves.get(saveId);
        return row ? { ...row, blob: owned(row.blob) } : undefined;
      }),
      put: (record) => timed("saves.put", () => {
        const bytes = Buffer.byteLength(record.blob, "utf8");
        bytesWritten.saves += bytes;
        saveBlobBytes.push(bytes);
        saves.set(record.saveId, { ...record, blob: owned(record.blob) });
      }),
      listByProfile: (profileId) => timed("saves.listByProfile", () =>
        [...saves.values()].filter((row) => row.profileId === profileId).map((row) => ({ ...row }))),
      delete: (saveId, expectedSavedAt) => timed("saves.delete", () => {
        if (saves.get(saveId)?.savedAt === expectedSavedAt) saves.delete(saveId);
      }),
    },
  };

  return {
    persistence,
    totals: () => ({ calls: { ...calls }, timeMs: { ...timeMs }, bytesWritten: { ...bytesWritten } }),
    sessionBlobBytes,
    saveBlobBytes,
    lastBlob: (sessionId) => sessions.get(sessionId)?.blob,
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

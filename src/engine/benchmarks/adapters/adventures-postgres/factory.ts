/**
 * GE-05 measurement only: the session benchmark's `--persistence` factory over Adventures' own
 * Postgres adapter, copied by `prepare.mjs`, against a disposable Postgres with Adventures'
 * migrations applied. Not part of the package, and outside typecheck and lint.
 *
 *   ADVENTURES_ROOT=<checkout> BENCH_DATABASE_URL=postgres://… \
 *     node --expose-gc --import tsx scripts/bench-session.ts --persistence benchmarks/adapters/adventures-postgres/factory.ts
 *
 * Each call empties the session tables, so every run starts from an empty store.
 * `fence: false`: the benchmark's campaigns are not Adventures-published content, so the
 * publication admission and deletion fence cannot admit them. A fenced write also locks and
 * checks the content rows, which this run does not pay for.
 * The benchmark's counter ids (`bench-session-0`) become deterministic UUIDs, which Adventures'
 * columns require, and are mapped back on every read.
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createPostgresPersistence } from "./adventures-persistence.ts";
import { storyGraphKind, simulationKind, worldGraphKind } from "../../../src/index.ts";

const root = process.env.ADVENTURES_ROOT;
const url = process.env.BENCH_DATABASE_URL;
if (!root || !url) throw new Error("Set ADVENTURES_ROOT and BENCH_DATABASE_URL.");
const { Pool } = createRequire(join(root, "server", "package.json"))("pg");
const pool = new Pool({ connectionString: url, max: 16 });
const KINDS = { "story-graph": storyGraphKind, simulation: simulationKind, "world-graph": worldGraphKind };

const back = new Map<string, string>();
function uuid(id: string): string {
  const h = createHash("sha256").update(id).digest("hex");
  const u = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  back.set(u, id);
  return u;
}
const original = (u: string) => back.get(u) ?? u;

export default async function create() {
  await pool.query("truncate sessions, saves cascade");
  const inner = createPostgresPersistence(pool, KINDS as never, undefined, { fence: false });
  return {
    sessions: {
      get: async (id: string) => {
        const row = await inner.sessions.get(uuid(id));
        return row && { ...row, sessionId: original(row.sessionId) };
      },
      put: (record: any, expected?: any) => inner.sessions.put({ ...record, sessionId: uuid(record.sessionId) }, expected),
    },
    saves: {
      get: async (id: string) => {
        const row = await inner.saves.get(uuid(id));
        return row && { ...row, saveId: original(row.saveId) };
      },
      put: (record: any, ...rest: any[]) => (inner.saves.put as any)({ ...record, saveId: uuid(record.saveId) }, ...rest),
      listByProfile: async (profileId: string) => (await inner.saves.listByProfile(profileId)).map((row: any) => ({ ...row, saveId: original(row.saveId) })),
      delete: (id: string) => inner.saves.delete(uuid(id)),
    },
  };
}

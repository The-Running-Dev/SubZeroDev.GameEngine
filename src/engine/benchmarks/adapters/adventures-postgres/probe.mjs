// Times one `update … set blob = $1` per payload size, 25 times each, through Adventures' own `pg`
// client, to tell the database's write cost from the client's transport. S186 found a ~45 ms stall
// at 16–64 KiB from Windows through Docker Desktop's port forward that Postgres itself did not pay.
//   ADVENTURES_ROOT=<checkout> BENCH_DATABASE_URL=postgres://… node benchmarks/adapters/adventures-postgres/probe.mjs
// Creates and drops the table `ge05_probe`; touches nothing else.
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.env.ADVENTURES_ROOT;
const url = process.env.BENCH_DATABASE_URL;
if (!root || !url) throw new Error("Set ADVENTURES_ROOT and BENCH_DATABASE_URL.");
const { Pool } = createRequire(join(root, "server", "package.json"))("pg");
const pool = new Pool({ connectionString: url, max: 1 });
await pool.query("create table if not exists ge05_probe (id int primary key, blob text)");
await pool.query("insert into ge05_probe values (1, '') on conflict (id) do nothing");
for (const kib of [1, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 256]) {
  const blob = "x".repeat(kib * 1024);
  const ms = [];
  for (let i = 0; i < 25; i += 1) {
    const start = process.hrtime.bigint();
    await pool.query("update ge05_probe set blob = $1 where id = 1", [blob]);
    ms.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  ms.sort((a, b) => a - b);
  console.log(`${kib}KiB p50=${ms[12].toFixed(2)} min=${ms[0].toFixed(2)} max=${ms[24].toFixed(2)}`);
}
await pool.query("drop table ge05_probe");
await pool.end();

/**
 * S194: one process owns a local data directory. The identity and holder rules are driven
 * in-process where an interleaving must be forced; the lock is driven through real processes,
 * since only the kernel's endpoint can say which of two processes holds it.
 */

import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runMcp, EXIT } from "../mcp/startup.js";
import { establishIdentity, HOLDER_FILE, LAYOUT_FILE, publishOnce, randomHex } from "./directory.js";
import { acquireEndpoint, claimHolder, endpointName, lockScope, lockSupported, releaseEndpoint, releaseHolder, type LocalHolder } from "./lock.js";

const PACKAGE_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const HOLLOW_MOON = "campaigns/hollow-moon.campaign.json";
const ENTRY = ["--import", "tsx", "src/cli/main.ts"];
const SPAWN_TIMEOUT = 60_000;
const LOCKABLE = lockSupported(process.platform);

const temporary: string[] = [];
const children: ChildProcessWithoutNullStreams[] = [];
function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), "game-engine-local-"));
  temporary.push(path);
  return path;
}
afterEach(() => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function mcpArgs(data: string): string[] {
  return ["mcp", "--data", data, "--campaign", HOLLOW_MOON];
}

/** Runs a start to completion with stdin closed at once. */
function runToExit(args: readonly string[]): { status: number | null; stderr: string } {
  const result = spawnSync(process.execPath, [...ENTRY, ...args], { cwd: PACKAGE_ROOT, encoding: "utf8", input: "", timeout: SPAWN_TIMEOUT });
  return { status: result.status, stderr: result.stderr };
}

interface Started {
  readonly child: ChildProcessWithoutNullStreams;
  /** Resolves `true` once the process answers `initialize`, `false` if it exits first. */
  readonly serving: Promise<boolean>;
  readonly exited: Promise<number | null>;
  stderr(): string;
  /** Closes stdin, the clean exit, and awaits the code. */
  stop(): Promise<number | null>;
}

/** Starts a process with stdin held open and sends `initialize`, so it stays alive serving. */
function start(args: readonly string[]): Started {
  const child = spawn(process.execPath, [...ENTRY, ...args], { cwd: PACKAGE_ROOT, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  let stderr = "";
  let stdout = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
  const exited = new Promise<number | null>((resolve) => child.on("close", (code) => resolve(code)));
  const serving = new Promise<boolean>((resolve) => {
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.includes('"id":1')) resolve(true);
    });
    void exited.then(() => resolve(false));
  });
  child.stdin.on("error", () => undefined);
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } })}\n`);
  return {
    child,
    serving,
    exited,
    stderr: () => stderr,
    stop: async () => {
      child.stdin.end();
      return exited;
    },
  };
}

/** Every file below `root`, by relative path, with its bytes. Directories map to `<dir>`. */
function snapshot(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const key = relative(root, path).replaceAll("\\", "/");
      if (lstatSync(path).isDirectory()) {
        files.set(key, "<dir>");
        walk(path);
      } else {
        files.set(key, readFileSync(path, "latin1"));
      }
    }
  };
  walk(root);
  return files;
}

function scope(): string {
  const found = lockScope(process.platform);
  if (!found.ok) throw new Error(found.reason);
  return found.value;
}

function holderOf(root: string): LocalHolder {
  return JSON.parse(readFileSync(join(root, HOLDER_FILE), "utf8")) as LocalHolder;
}

function layoutOf(root: string): { layoutVersion: number; directoryId: string } {
  return JSON.parse(readFileSync(join(root, LAYOUT_FILE), "utf8")) as { layoutVersion: number; directoryId: string };
}

/** A directory link that the platform lets an unprivileged process make. */
function linkDirectory(target: string, path: string): void {
  symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir");
}

describe("S194.1 — the directory's identity is written once", () => {
  it("creates layout.json in an empty directory and leaves it byte-identical after", () => {
    const root = temporaryDirectory();
    const first = establishIdentity(root);
    expect(first.ok).toBe(true);
    const bytes = readFileSync(join(root, LAYOUT_FILE), "utf8");
    expect(Object.keys(JSON.parse(bytes) as object).sort()).toEqual(["directoryId", "layoutVersion"]);
    expect(layoutOf(root).layoutVersion).toBe(1);
    expect(layoutOf(root).directoryId).toMatch(/^[0-9a-f]{32}$/);
    const second = establishIdentity(root);
    expect(second).toEqual(first);
    expect(readFileSync(join(root, LAYOUT_FILE), "utf8")).toBe(bytes);
    expect(readdirSync(join(root, "tmp"))).toEqual([]);
  });

  it("gives a write-once loser the winner's bytes", () => {
    const root = temporaryDirectory();
    expect(publishOnce(root, LAYOUT_FILE, "winner\n")).toEqual({ kind: "published" });
    expect(publishOnce(root, LAYOUT_FILE, "loser\n")).toEqual({ kind: "exists", existing: "winner\n" });
    expect(readFileSync(join(root, LAYOUT_FILE), "utf8")).toBe("winner\n");
  });

  it(
    "gives racing first starts one layout.json and one directoryId",
    async () => {
      const root = temporaryDirectory();
      const go = join(temporaryDirectory(), "go");
      const script = [
        `import { existsSync } from "node:fs";`,
        `import { establishIdentity } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL("./directory.ts", import.meta.url))).href)};`,
        `const [root, go] = process.argv.slice(-2);`,
        `process.stdout.write("ready\\n");`,
        `while (!existsSync(go)) {}`,
        `process.stdout.write(JSON.stringify(establishIdentity(root)) + "\\n");`,
      ].join("\n");
      const racers = Array.from({ length: 6 }, () => {
        const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script, root, go], { cwd: PACKAGE_ROOT });
        let out = "";
        let err = "";
        child.stderr.setEncoding("utf8").on("data", (chunk: string) => (err += chunk));
        const done = new Promise<string>((resolve) => child.on("close", () => resolve(out + err)));
        return {
          ready: new Promise<void>((resolve) => {
            child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
              out += chunk;
              if (out.includes("ready")) resolve();
            });
            void done.then(() => resolve());
          }),
          done,
        };
      });
      await Promise.all(racers.map((racer) => racer.ready));
      writeFileSync(go, "");
      const outputs = await Promise.all(racers.map((racer) => racer.done));
      const ids = outputs.map((out) => (JSON.parse(out.split("\n")[1] ?? out) as { value: { directoryId: string } }).value.directoryId);
      expect(new Set(ids).size).toBe(1);
      expect(ids[0]).toBe(layoutOf(root).directoryId);
      expect(readdirSync(root).sort()).toEqual([LAYOUT_FILE, "tmp"]);
      expect(readdirSync(join(root, "tmp"))).toEqual([]);
    },
    SPAWN_TIMEOUT,
  );
});

describe("S194.5 — an identity is never minted over data, nor guessed", () => {
  it.each([HOLDER_FILE, "epochs", "saves", "profiles"])("refuses a directory holding %s but no layout.json, writing nothing", (entry) => {
    const root = temporaryDirectory();
    if (entry === HOLDER_FILE) writeFileSync(join(root, entry), "{}");
    else mkdirSync(join(root, entry));
    const before = snapshot(root);
    const outcome = establishIdentity(root);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.reason).toContain("lost its identity");
    expect(snapshot(root)).toEqual(before);
  });

  it.each([
    ["an unknown layoutVersion", `{"layoutVersion":2,"directoryId":"${"a".repeat(32)}"}`, "does not know"],
    ["a malformed file", "not json", "unreadable"],
    ["a short directoryId", `{"layoutVersion":1,"directoryId":"abc"}`, "unreadable"],
    ["an extra field", `{"layoutVersion":1,"directoryId":"${"a".repeat(32)}","x":1}`, "unreadable"],
  ])("refuses %s", (_label, text, phrase) => {
    const root = temporaryDirectory();
    writeFileSync(join(root, LAYOUT_FILE), text);
    const outcome = establishIdentity(root);
    expect(outcome.ok ? "" : outcome.reason).toContain(phrase);
    expect(readFileSync(join(root, LAYOUT_FILE), "utf8")).toBe(text);
  });

  it("refuses, rather than throws, on a filesystem error no branch anticipated", () => {
    const root = temporaryDirectory();
    writeFileSync(join(root, "tmp"), "a file where the temp directory belongs");
    const outcome = establishIdentity(root);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.reason).toContain("cannot be used");
    expect(readdirSync(root)).toEqual(["tmp"]);
  });

  it("refuses a layout.json it cannot read", () => {
    const root = temporaryDirectory();
    mkdirSync(join(root, LAYOUT_FILE));
    const outcome = establishIdentity(root);
    expect(outcome.ok ? "" : outcome.reason).toContain("cannot be read");
  });

  it.each(["epochs", "saves", "profiles", "tmp"])("refuses %s as a link below the root, with or without a layout", (entry) => {
    const root = temporaryDirectory();
    const elsewhere = temporaryDirectory();
    linkDirectory(elsewhere, join(root, entry));
    expect(establishIdentity(root).ok).toBe(false);
    writeFileSync(join(root, LAYOUT_FILE), `{"layoutVersion":1,"directoryId":"${"b".repeat(32)}"}\n`);
    const outcome = establishIdentity(root);
    expect(outcome.ok ? "" : outcome.reason).toContain(`${entry} is a symbolic link or junction`);
    expect(readdirSync(elsewhere)).toEqual([]);
  });

  it.runIf(LOCKABLE)(
    "exits 3 at a process start over each refusal",
    () => {
      const unknown = temporaryDirectory();
      writeFileSync(join(unknown, LAYOUT_FILE), `{"layoutVersion":7,"directoryId":"${"c".repeat(32)}"}`);
      const orphan = temporaryDirectory();
      mkdirSync(join(orphan, "saves"));
      const linked = temporaryDirectory();
      linkDirectory(temporaryDirectory(), join(linked, "profiles"));
      for (const root of [unknown, orphan, linked]) {
        const { status, stderr } = runToExit(mcpArgs(root));
        expect(status, stderr).toBe(EXIT.directory);
        expect(existsSync(join(root, HOLDER_FILE))).toBe(false);
      }
    },
    SPAWN_TIMEOUT,
  );
});

describe.runIf(LOCKABLE)("S194.6 — the holder record", () => {
  function record(root: string, overrides: Partial<LocalHolder> = {}): LocalHolder {
    return { pid: 4242, host: scope(), directoryId: layoutOf(root).directoryId, startedAt: "2026-12-11T00:00:00.000Z", engineVersion: "0.0.0", ownerToken: randomHex(), ...overrides };
  }
  function identified(): string {
    const root = temporaryDirectory();
    expect(establishIdentity(root).ok).toBe(true);
    return root;
  }

  it("publishes an absent record with a random ownerToken", () => {
    const root = identified();
    const mine = record(root);
    expect(claimHolder(root, mine).ok).toBe(true);
    expect(holderOf(root)).toEqual(mine);
    expect(mine.ownerToken).toMatch(/^[0-9a-f]{32}$/);
    expect(readdirSync(join(root, "tmp"))).toEqual([]);
  });

  it("lets exactly one of two contenders that both read absent publish", () => {
    const root = identified();
    const first = record(root);
    const second = record(root);
    let secondOutcome: ReturnType<typeof claimHolder> | undefined;
    const firstOutcome = claimHolder(root, first, {
      afterAbsentRead: () => {
        secondOutcome = claimHolder(root, second);
      },
    });
    expect(secondOutcome?.ok).toBe(true);
    expect(firstOutcome.ok).toBe(false);
    expect(firstOutcome.ok ? "" : firstOutcome.reason).toContain("between this process's read and its write");
    expect(holderOf(root)).toEqual(second);
  });

  it("replaces a record from this scope and this directory", () => {
    const root = identified();
    writeFileSync(join(root, HOLDER_FILE), JSON.stringify(record(root, { pid: 1 })));
    const mine = record(root);
    expect(claimHolder(root, mine).ok).toBe(true);
    expect(holderOf(root)).toEqual(mine);
  });

  it.each([
    ["another host", (root: string) => JSON.stringify(record(root, { host: "some-other-host" })), "names host"],
    ["another directoryId", (root: string) => JSON.stringify(record(root, { directoryId: "d".repeat(32) })), "written for directory"],
    ["an unreadable record", () => "{ torn", "unreadable"],
    ["a record with no host", () => JSON.stringify({ pid: 1 }), "unreadable"],
  ])("refuses %s and leaves it byte-identical", (_label, make, phrase) => {
    const root = identified();
    const text = make(root);
    writeFileSync(join(root, HOLDER_FILE), text);
    const outcome = claimHolder(root, record(root));
    expect(outcome.ok ? "" : outcome.reason).toContain(phrase);
    expect(readFileSync(join(root, HOLDER_FILE), "utf8")).toBe(text);
  });

  it.runIf(process.platform === "linux")("refuses a record from another network namespace of this host", () => {
    const root = identified();
    expect(scope()).toMatch(/ net:\[\d+\]$/);
    const text = JSON.stringify(record(root, { host: `${hostname()} net:[1]` }));
    writeFileSync(join(root, HOLDER_FILE), text);
    expect(claimHolder(root, record(root)).ok).toBe(false);
    expect(readFileSync(join(root, HOLDER_FILE), "utf8")).toBe(text);
  });
});

describe.runIf(LOCKABLE)("S194.7 — release removes only the process's own record", () => {
  it("removes its own, and nothing after another process reacquired", () => {
    const root = temporaryDirectory();
    expect(establishIdentity(root).ok).toBe(true);
    const base = { pid: 1, host: scope(), directoryId: layoutOf(root).directoryId, startedAt: "x", engineVersion: "0" };
    const mine = { ...base, ownerToken: randomHex() };
    expect(claimHolder(root, mine).ok).toBe(true);
    expect(releaseHolder(root, mine.ownerToken)).toBe(true);
    expect(existsSync(join(root, HOLDER_FILE))).toBe(false);

    const stale = { ...base, ownerToken: randomHex() };
    const successor = { ...base, pid: 2, ownerToken: randomHex() };
    expect(claimHolder(root, stale).ok).toBe(true);
    expect(claimHolder(root, successor).ok).toBe(true);
    expect(releaseHolder(root, stale.ownerToken)).toBe(false);
    expect(holderOf(root)).toEqual(successor);
  });
});

describe.runIf(LOCKABLE)("S194.2 — the endpoint", () => {
  it("is named by the identity, and a second listener reads the holder's notice", async () => {
    const name = endpointName("e".repeat(32), process.platform);
    expect(endpointName("e".repeat(32), process.platform)).toBe(name);
    expect(endpointName("f".repeat(32), process.platform)).not.toBe(name);
    const notice = { pid: 7, host: "h", startedAt: "s", engineVersion: "v" };
    const first = await acquireEndpoint(name, notice);
    expect(first.held).toBe(true);
    const second = await acquireEndpoint(name, { ...notice, pid: 8 });
    expect(second).toMatchObject({ held: false, notice: JSON.stringify(notice) });
    if (first.held) await releaseEndpoint(first.server);
    const third = await acquireEndpoint(name, notice);
    expect(third.held).toBe(true);
    if (third.held) await releaseEndpoint(third.server);
  });

  it(
    "refuses a second start with exit 4 naming the holder, then serves after a clean exit and after a kill",
    async () => {
      const root = temporaryDirectory();
      const owner = start(mcpArgs(root));
      expect(await owner.serving, owner.stderr()).toBe(true);
      const held = holderOf(root);
      expect(held.pid).toBe(owner.child.pid);

      const refused = runToExit(mcpArgs(root));
      expect(refused.status, refused.stderr).toBe(EXIT.held);
      for (const part of [`pid ${held.pid}`, held.host, held.startedAt, held.engineVersion]) expect(refused.stderr).toContain(part);
      expect(holderOf(root)).toEqual(held);

      expect(await owner.stop()).toBe(0);
      expect(existsSync(join(root, HOLDER_FILE))).toBe(false);

      const next = start(mcpArgs(root));
      expect(await next.serving, next.stderr()).toBe(true);
      next.child.kill("SIGKILL");
      await next.exited;
      expect(existsSync(join(root, HOLDER_FILE))).toBe(true);

      const afterKill = start(mcpArgs(root));
      expect(await afterKill.serving, afterKill.stderr()).toBe(true);
      expect(holderOf(root).pid).toBe(afterKill.child.pid);
      expect(await afterKill.stop()).toBe(0);
    },
    SPAWN_TIMEOUT * 2,
  );
});

describe.runIf(process.platform === "linux")("S194.7 — a stop by signal releases the directory", () => {
  it(
    "exits 0 on SIGTERM with stdin still open and removes its holder record",
    async () => {
      const root = temporaryDirectory();
      const owner = start(mcpArgs(root));
      expect(await owner.serving, owner.stderr()).toBe(true);
      owner.child.kill("SIGTERM");
      expect(await owner.exited, owner.stderr()).toBe(0);
      expect(existsSync(join(root, HOLDER_FILE))).toBe(false);
    },
    SPAWN_TIMEOUT,
  );
});

describe.runIf(LOCKABLE)("S194.7 — an open connection to the endpoint", () => {
  it(
    "does not keep the owner alive after stdin closes",
    async () => {
      const root = temporaryDirectory();
      const owner = start(mcpArgs(root));
      expect(await owner.serving, owner.stderr()).toBe(true);
      const client = createConnection(endpointName(layoutOf(root).directoryId, process.platform));
      client.on("error", () => undefined);
      client.pause();
      await new Promise((settle) => client.once("connect", settle));
      try {
        expect(await owner.stop(), owner.stderr()).toBe(0);
        expect(existsSync(join(root, HOLDER_FILE))).toBe(false);
      } finally {
        client.destroy();
      }
    },
    SPAWN_TIMEOUT,
  );

  it("leaves no shutdown pending once released, so a client that never reads holds nothing open", async () => {
    const shutdowns = (): number => process.getActiveResourcesInfo().filter((name) => name.includes("ShutdownWrap")).length;
    const before = shutdowns();
    const notice = { pid: process.pid, host: scope(), startedAt: "2026-12-12T00:00:00.000Z", engineVersion: "0.0.0" };
    const endpoint = await acquireEndpoint(endpointName(randomHex(), process.platform), notice);
    if (!endpoint.held) throw new Error("the endpoint was not acquired");
    const silent = createConnection(endpoint.server.address() as string);
    silent.on("error", () => undefined);
    silent.pause();
    await new Promise((settle) => silent.once("connect", settle));
    // A second client that reads is answered after the silent one was accepted.
    const reader = createConnection(endpoint.server.address() as string);
    reader.setEncoding("utf8");
    let line = "";
    await new Promise<void>((settle) => reader.on("data", (chunk: string) => (line += chunk).includes("\n") && settle()));
    reader.destroy();
    try {
      expect(JSON.parse(line)).toEqual(notice);
      await releaseEndpoint(endpoint.server);
      await new Promise((settle) => setTimeout(settle, 200));
      expect(shutdowns()).toBe(before);
    } finally {
      silent.destroy();
    }
  });
});

describe.runIf(LOCKABLE)("S194.3 — racing for a dead owner's directory", () => {
  it(
    "leaves exactly one serving; the other exits 4",
    async () => {
      const root = temporaryDirectory();
      const dead = start(mcpArgs(root));
      expect(await dead.serving, dead.stderr()).toBe(true);
      dead.child.kill("SIGKILL");
      await dead.exited;
      expect(existsSync(join(root, HOLDER_FILE))).toBe(true);

      const contenders = [start(mcpArgs(root)), start(mcpArgs(root))];
      const outcomes = await Promise.all(contenders.map((contender) => Promise.race([contender.serving, contender.exited.then(() => false)])));
      expect(outcomes.filter(Boolean)).toHaveLength(1);
      const loser = contenders[outcomes.indexOf(false)];
      const winner = contenders[outcomes.indexOf(true)];
      expect(await loser?.exited, loser?.stderr()).toBe(EXIT.held);
      expect(holderOf(root).pid).toBe(winner?.child.pid);
      expect(await winner?.stop()).toBe(0);
    },
    SPAWN_TIMEOUT * 2,
  );
});

describe.runIf(process.platform === "win32")("S194.4 — every alias of a live owner's directory contends for one lock", () => {
  function freeDriveLetter(): string | undefined {
    const used = spawnSync("cmd", ["/c", "subst"], { encoding: "utf8" }).stdout;
    return "PQRSTUVWXYZ".split("").find((letter) => !existsSync(`${letter}:\\`) && !used.includes(`${letter}:\\`));
  }

  it(
    "refuses another case, the 8.3 name, a \\\\?\\ prefix, a junction and a subst drive with exit 4",
    async () => {
      const parent = temporaryDirectory();
      const root = join(parent, "Owned Data Directory");
      mkdirSync(root);
      const owner = start(mcpArgs(root));
      expect(await owner.serving, owner.stderr()).toBe(true);

      const shortName = spawnSync("cmd", ["/d", "/s", "/c", `"for %A in ("${root}") do @echo %~sA"`], { encoding: "utf8", windowsVerbatimArguments: true }).stdout.trim();
      expect(shortName).not.toBe(root);
      const junction = join(parent, "alias-junction");
      linkDirectory(root, junction);
      const letter = freeDriveLetter();
      expect(letter).toBeDefined();
      expect(spawnSync("cmd", ["/c", "subst", `${letter}:`, parent]).status).toBe(0);
      try {
        const aliases = [root.toUpperCase(), shortName, `\\\\?\\${root}`, junction, `${letter}:\\Owned Data Directory`];
        for (const alias of aliases) {
          const { status, stderr } = runToExit(mcpArgs(alias));
          expect([alias, status, stderr]).toEqual([alias, EXIT.held, expect.stringContaining(`pid ${owner.child.pid}`)]);
        }
      } finally {
        spawnSync("cmd", ["/c", "subst", `${letter}:`, "/d"]);
      }
      expect(await owner.stop()).toBe(0);
    },
    SPAWN_TIMEOUT * 3,
  );
});

describe.runIf(LOCKABLE)("S194.5 — a live owner's identity moved aside", () => {
  it(
    "refuses a second start with exit 3 and writes no new layout.json",
    async () => {
      const root = temporaryDirectory();
      const owner = start(mcpArgs(root));
      expect(await owner.serving, owner.stderr()).toBe(true);
      renameSync(join(root, LAYOUT_FILE), join(root, "layout.aside"));
      const { status, stderr } = runToExit(mcpArgs(root));
      expect(status, stderr).toBe(EXIT.directory);
      expect(existsSync(join(root, LAYOUT_FILE))).toBe(false);
      renameSync(join(root, "layout.aside"), join(root, LAYOUT_FILE));
      expect(await owner.stop()).toBe(0);
    },
    SPAWN_TIMEOUT,
  );
});

describe.runIf(LOCKABLE)("S194.8 — a refused start writes nothing it does not own", () => {
  function staleDirectory(): string {
    const root = temporaryDirectory();
    expect(establishIdentity(root).ok).toBe(true);
    const stale = { pid: 1, host: scope(), directoryId: layoutOf(root).directoryId, startedAt: "x", engineVersion: "0", ownerToken: randomHex() };
    writeFileSync(join(root, HOLDER_FILE), JSON.stringify(stale));
    writeFileSync(join(root, "tmp", "leftover-1.tmp"), "half a save");
    writeFileSync(join(root, "tmp", "leftover-2.tmp"), "");
    return root;
  }
  function unchangedButHolder(before: Map<string, string>, after: Map<string, string>): void {
    before.delete(HOLDER_FILE);
    after.delete(HOLDER_FILE);
    expect(after).toEqual(before);
  }

  it(
    "at step 2, a bad campaign",
    () => {
      const root = staleDirectory();
      const bad = join(temporaryDirectory(), "bad.json");
      writeFileSync(bad, "{}");
      const before = snapshot(root);
      expect(runToExit(["mcp", "--data", root, "--campaign", bad]).status).toBe(EXIT.input);
      unchangedButHolder(before, snapshot(root));
    },
    SPAWN_TIMEOUT,
  );

  it(
    "at step 4, an unknown layoutVersion",
    () => {
      const root = staleDirectory();
      writeFileSync(join(root, LAYOUT_FILE), `{"layoutVersion":9,"directoryId":"${"a".repeat(32)}"}`);
      const before = snapshot(root);
      expect(runToExit(mcpArgs(root)).status).toBe(EXIT.directory);
      unchangedButHolder(before, snapshot(root));
    },
    SPAWN_TIMEOUT,
  );

  it(
    "at step 5, a live endpoint and a foreign holder",
    async () => {
      const held = staleDirectory();
      const listener = await acquireEndpoint(endpointName(layoutOf(held).directoryId, process.platform), { pid: 1, host: "h", startedAt: "s", engineVersion: "v" });
      const beforeHeld = snapshot(held);
      try {
        expect(runToExit(mcpArgs(held)).status).toBe(EXIT.held);
      } finally {
        if (listener.held) await releaseEndpoint(listener.server);
      }
      unchangedButHolder(beforeHeld, snapshot(held));

      const foreign = staleDirectory();
      writeFileSync(join(foreign, HOLDER_FILE), JSON.stringify({ ...holderOf(foreign), host: "another-machine" }));
      const beforeForeign = snapshot(foreign);
      expect(runToExit(mcpArgs(foreign)).status).toBe(EXIT.directory);
      expect(snapshot(foreign)).toEqual(beforeForeign);
    },
    SPAWN_TIMEOUT,
  );
});

describe("S194.9 — macOS is refused before --data is touched", () => {
  it("exits 7 and creates nothing", async () => {
    const data = join(temporaryDirectory(), "never-created");
    const lines: string[] = [];
    const code = await runMcp(mcpArgs(data).slice(1), { stdin: process.stdin, stdout: process.stdout, stderr: (line) => lines.push(line), cwd: PACKAGE_ROOT, platform: "darwin" });
    expect(code).toBe(EXIT.platform);
    expect(lines.join("\n")).toContain("darwin");
    expect(existsSync(data)).toBe(false);
  });
});

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commitDataGit } from "./git";
import { acquireLock, lockPath, releaseLock } from "./lock";
const fdCounts = (globalThis as any).__lockFdCounts ??= { opened: 0, closed: 0, openFds: new Set<number>() };
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const counts = (globalThis as any).__lockFdCounts ??= { opened: 0, closed: 0, openFds: new Set() };
  return { ...actual,
    openSync: (...args: any[]) => { const fd = (actual.openSync as any)(...args); if (String(args[0]).includes(".engine.lock")) { counts.opened++; counts.openFds.add(fd); } return fd; },
    closeSync: (fd: number) => { if (counts.openFds.has(fd)) { counts.closed++; counts.openFds.delete(fd); } return actual.closeSync(fd); } };
});
import { readState, writeState } from "./state";

const temps: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

function fixture(): string {
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  vi.stubEnv("GIT_CONFIG_COUNT", "0");
  const base = mkdtempSync(path.join(tmpdir(), "engine-run-daemon-"));
  temps.push(base);
  mkdirSync(path.join(base, "data"), { recursive: true });
  writeFileSync(path.join(base, "data", "jobs.json"), JSON.stringify({ jobs: [], version: 1, updatedAt: "2026-10-31T00:00:00Z" }));
  return base;
}

describe("engine run-daemon pieces (temp dirs only)", () => {
  it("second lock acquire fails while the first is held, then succeeds after release", () => {
    const base = fixture();
    expect(acquireLock(base)).toBe(true);
    expect(existsSync(lockPath(base))).toBe(true);
    expect(acquireLock(base)).toBe(false);
    releaseLock(base);
    expect(existsSync(lockPath(base))).toBe(false);
    expect(acquireLock(base)).toBe(true);
    releaseLock(base);
  });

  it("a stale lock (dead pid) is reclaimed", () => {
    const base = fixture();
    writeFileSync(lockPath(base), JSON.stringify({ pid: 999999, startedAt: "2026-10-31T00:00:00Z" }));
    expect(acquireLock(base)).toBe(true);
    releaseLock(base);
  });

  it("state round-trips with a baseline of the core files", () => {
    const base = fixture();
    const state = writeState(base, "target-001");
    expect(state.lastTaskId).toBe("target-001");
    expect(state.baseline.entries.some((e) => e.path === "jobs.json" && e.exists)).toBe(true);
    expect(readState(base)?.lastTaskId).toBe("target-001");
  });

  it("git commit fails gracefully outside a repo and succeeds inside one", () => {
    const base = fixture();
    const noRepo = commitDataGit(base, "task-1", ["jobs.json"]);
    expect(noRepo.ok).toBe(false);
    spawnSync("git", ["init"], { cwd: path.join(base, "data"), encoding: "utf-8" });
    spawnSync("git", ["-C", path.join(base, "data"), "add", "jobs.json"], { encoding: "utf-8" });
    spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-C", path.join(base, "data"), "commit", "-m", "init"], { encoding: "utf-8" });
    writeFileSync(path.join(base, "data", "jobs.json"), JSON.stringify({ jobs: [], version: 2, updatedAt: "2026-11-01T00:00:00Z" }));
    const ok = commitDataGit(base, "task-2", ["jobs.json"]);
    expect(ok.ok).toBe(true);
    const log = spawnSync("git", ["-C", path.join(base, "data"), "log", "--oneline"], { encoding: "utf-8" });
    expect(log.stdout).toContain("engine: task-2");
  });
});

it("release only removes the lock owned by this process and lease token", () => {
  const base = fixture();
  writeFileSync(lockPath(base), JSON.stringify({ pid: process.pid, token: "foreign" }));
  releaseLock(base); expect(existsSync(lockPath(base))).toBe(true);
  rmSync(lockPath(base)); expect(acquireLock(base)).toBe(true);
  writeFileSync(lockPath(base), JSON.stringify({ pid: process.pid, token: "replacement" }));
  releaseLock(base); expect(existsSync(lockPath(base))).toBe(true);
});

it("repeated lock acquisition closes every successful open descriptor", () => {
  const base = fixture(); const before = process.platform === "win32" ? 0 : readdirSync("/dev/fd").length;
  fdCounts.opened = 0; fdCounts.closed = 0; fdCounts.openFds.clear();
  for (let i = 0; i < 50; i++) { expect(acquireLock(base)).toBe(true); releaseLock(base); expect(existsSync(lockPath(base))).toBe(false); }
  expect(fdCounts.opened).toBe(50);
  expect(fdCounts.closed).toBe(50);
  expect(fdCounts.openFds.size).toBe(0);
  if (process.platform !== "win32") expect(readdirSync("/dev/fd").length).toBeLessThanOrEqual(before + 1);
});

it("a real killed lock holder is reclaimed on the next engine start", () => {
  const base = fixture(); const module = new URL("./lock.ts", import.meta.url).href;
  const marker = path.join(base, "reached-kill.txt");
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `import { writeFileSync } from 'node:fs'; import { acquireLock } from ${JSON.stringify(module)}; if (!acquireLock(${JSON.stringify(base)})) throw new Error('lock failed'); writeFileSync(${JSON.stringify(marker)}, String(process.pid)); process.kill(process.pid, 'SIGKILL');`], { encoding: "utf8", timeout: 30000 });
  expect(child.error).toBeUndefined();
  expect(existsSync(marker)).toBe(true);
  const deadPid = Number(readFileSync(marker, "utf8"));
  expect(() => process.kill(deadPid, 0)).toThrow();
  if (process.platform === "win32") { expect(child.signal).toBeNull(); expect(child.status).not.toBe(0); } else expect(child.signal, child.stderr).toBe("SIGKILL");
  expect(existsSync(lockPath(base))).toBe(true);
  expect(JSON.parse(readFileSync(lockPath(base), "utf8")).pid).toBe(deadPid);
  expect(acquireLock(base)).toBe(true); releaseLock(base); expect(existsSync(lockPath(base))).toBe(false);
});

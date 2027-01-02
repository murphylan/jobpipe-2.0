import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readHeartbeatStatus } from "./heartbeat.ts";
import { lockPath } from "./lock.ts";
import { runDaemonLoop } from "./run-daemon.ts";
import { atomicCreateFileSync, atomicWriteFileSync } from "./storage.ts";

export type RuntimePhase = "starting" | "running" | "stopping" | "degraded";
export type RuntimeRecord = { instanceId: string; pid: number; lockToken: string; webPid: number | null; port: number; startedAt: string; phase: RuntimePhase };
export type RuntimeState = "Running" | "Starting" | "Stopping" | "Degraded" | "Stopped";
export type RuntimeStatus = { state: RuntimeState; instanceId: string | null; pid: number | null; webPid: number | null; port: number; url: string; heartbeat: string; detail: string };

export const DEFAULT_WEB_PORT = 5173;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHASES: RuntimePhase[] = ["starting", "running", "stopping", "degraded"];
const recordPath = (base: string) => path.join(base, "data/engine/runtime.json");
function stopPath(base: string, id: string): string {
  if (!UUID_RE.test(id)) throw new Error("invalid instance id");
  return path.join(base, "data/engine", `stop-${id}.json`);
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function webPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.JOBPIPE_WEB_PORT;
  if (!raw) return DEFAULT_WEB_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`invalid JOBPIPE_WEB_PORT: ${raw}`);
  return port;
}
function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as { code?: string }).code !== "ESRCH"; }
}
type RecordRead = { kind: "missing" } | { kind: "invalid"; detail: string } | { kind: "ok"; record: RuntimeRecord };
function readRecord(base: string): RecordRead {
  let raw: string;
  try { raw = readFileSync(recordPath(base), "utf8"); } catch (e) {
    return (e as { code?: string }).code === "ENOENT" ? { kind: "missing" } : { kind: "invalid", detail: "runtime record unreadable" };
  }
  try {
    const r = JSON.parse(raw);
    if (typeof r?.instanceId !== "string" || !UUID_RE.test(r.instanceId)) return { kind: "invalid", detail: "instance id is not a UUID" };
    if (!Number.isInteger(r?.pid) || r.pid <= 0) return { kind: "invalid", detail: "pid is not a positive integer" };
    if (typeof r?.lockToken !== "string" || !r.lockToken) return { kind: "invalid", detail: "lock token missing" };
    if (!(r.webPid === null || (Number.isInteger(r.webPid) && r.webPid > 0))) return { kind: "invalid", detail: "web pid invalid" };
    if (!Number.isInteger(r?.port) || r.port < 1 || r.port > 65535) return { kind: "invalid", detail: "port invalid" };
    if (!PHASES.includes(r?.phase)) return { kind: "invalid", detail: "phase invalid" };
    return { kind: "ok", record: r as RuntimeRecord };
  } catch { return { kind: "invalid", detail: "runtime record is not valid JSON" }; }
}
export function readRuntimeRecord(base: string): RuntimeRecord | null {
  const read = readRecord(base);
  return read.kind === "ok" ? read.record : null;
}
type LockRead = { kind: "missing" } | { kind: "invalid" } | { kind: "ok"; pid: number; token: string };
function readLockState(base: string): LockRead {
  let raw: string;
  try { raw = readFileSync(lockPath(base), "utf8"); } catch (e) {
    return (e as { code?: string }).code === "ENOENT" ? { kind: "missing" } : { kind: "invalid" };
  }
  try {
    const lock = JSON.parse(raw);
    if (!Number.isInteger(lock?.pid) || lock.pid <= 0 || typeof lock?.token !== "string" || !lock.token) return { kind: "invalid" };
    return { kind: "ok", pid: lock.pid, token: lock.token };
  } catch { return { kind: "invalid" }; }
}
function readLock(base: string): { pid: number; token: string } | null {
  const read = readLockState(base);
  return read.kind === "ok" ? read : null;
}
function writeRecord(base: string, record: RuntimeRecord): void {
  mkdirSync(path.dirname(recordPath(base)), { recursive: true });
  atomicWriteFileSync(recordPath(base), JSON.stringify(record, null, 2) + "\n");
}
async function portFree(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}
export async function probeWeb(port: number, instanceId: string | null): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/engine`, { signal: AbortSignal.timeout(2000) });
    return res.ok && instanceId !== null && res.headers.get("x-jobpipe-instance") === instanceId;
  } catch { return false; }
}

export type StartOptions = { port?: number; webArgs?: string[]; probeTimeoutMs?: number; stopTimeoutMs?: number };
export type RuntimeHandle = { instanceId: string; port: number; url: string; webPid: number | null; stopped: Promise<void>; stop: () => Promise<void>; ready: boolean };

export async function startRuntime(base: string, opts: StartOptions = {}): Promise<RuntimeHandle> {
  if (!existsSync(path.join(base, "data/jobs.json"))) throw new Error("workspace is not initialized; run: npm run engine -- init");
  const existing = readRecord(base);
  if (existing.kind === "invalid") throw new Error(`existing runtime record is damaged (${existing.detail}); refusing to start`);
  if (existing.kind === "ok") {
    const lock = readLock(base);
    const engineAlive = lock !== null && lock.pid === existing.record.pid && lock.token === existing.record.lockToken && pidAlive(lock.pid);
    const webResidual = (existing.record.webPid !== null && pidAlive(existing.record.webPid)) || await probeWeb(existing.record.port, existing.record.instanceId);
    if (!engineAlive && webResidual) throw new Error("residual web process from a previous instance is still present; refusing to start a second managed instance");
  }
  const port = opts.port ?? webPort();
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const args = opts.webArgs ?? [path.join(root, "node_modules/vinext/dist/cli.js"), "start", "--hostname", "127.0.0.1", "--port", String(port)];
  if (!opts.webArgs && !existsSync(path.join(root, "dist"))) throw new Error("web build output dist/ is missing; run npm run build first");
  if (args[0] && !args[0].startsWith("-") && !existsSync(args[0])) throw new Error(`web entry not found: ${args[0]}`);
  if (!(await portFree(port))) throw new Error(`port ${port} is already in use; refusing to start`);
  const daemon = runDaemonLoop(base, { handleSignals: false });
  const lock = readLock(base);
  if (!lock || lock.pid !== process.pid || !lock.token) { try { daemon.stop(); } catch { /* report ownership failure */ } throw new Error("engine lock ownership could not be verified; refusing to start web"); }
  const instanceId = randomUUID();
  const record: RuntimeRecord = { instanceId, pid: process.pid, lockToken: lock.token, webPid: null, port, startedAt: new Date().toISOString(), phase: "starting" };
  let web: ChildProcess | null = null;
  let webError: Error | null = null as Error | null;
  let cancelled = false;
  let stopping: Promise<void> | null = null;
  let resolveStopped!: () => void;
  let rejectStopped!: (error: Error) => void;
  const stopped = new Promise<void>((resolve, reject) => { resolveStopped = resolve; rejectStopped = reject; });
  stopped.catch(() => {});
  let terminal: Error | null = null;
  let cleanupLifecycle: () => void = () => {};
  const ownsLock = () => { const current = readLock(base); return current?.pid === process.pid && current.token === record.lockToken; };
  const stop = (): Promise<void> => {
    if (terminal) return Promise.reject(terminal);
    if (stopping) return stopping;
    cancelled = true;
    stopping = (async () => {
      let lostError: Error | null = null;
      if (ownsLock()) { try { record.phase = "stopping"; writeRecord(base, record); } catch { /* record write must not block cleanup */ } }
      else { try { daemon.stop(); } catch (e) { lostError = e instanceof Error ? e : new Error(String(e)); } }
      if (web && web.exitCode === null && web.signalCode === null) {
        const child = web;
        const budget = opts.stopTimeoutMs ?? 8000;
        await new Promise<void>((resolve, reject) => {
          const killTimer = setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* deadline will report */ } }, 5000);
          const onExit = () => { cleanup(); resolve(); };
          const deadline = setTimeout(() => { cleanup(); reject(new Error("web process did not exit within the stop deadline")); }, budget);
          const cleanup = () => { clearTimeout(killTimer); clearTimeout(deadline); child.off("exit", onExit); };
          child.once("exit", onExit);
          if (child.pid === undefined) { cleanup(); resolve(); return; }
          try { child.kill("SIGTERM"); } catch { /* exit/deadline decides; never assume stopped */ }
        });
      }
      // Clean own record/request only while still holding the engine lock.
      if (ownsLock()) {
        if (readRuntimeRecord(base)?.instanceId === instanceId) rmSync(recordPath(base), { force: true });
        rmSync(stopPath(base, instanceId), { force: true });
      }
      if (lostError) throw lostError;
      daemon.stop();
      resolveStopped();
    })().catch(error => {
      if (ownsLock()) {
        // Web has not exited and this instance still holds the lock: retryable.
        stopping = null;
        try {
          if (readRuntimeRecord(base)?.instanceId === instanceId) { record.phase = "degraded"; writeRecord(base, record); }
        } catch { /* keep original error */ }
      } else {
        // Engine terminated or lock lost: finalize this launcher lifecycle.
        terminal = error instanceof Error ? error : new Error(String(error));
        try { daemon.stop(); } catch { /* ownership-aware cleanup only */ }
        cleanupLifecycle();
        rejectStopped(terminal);
      }
      throw error;
    });
    return stopping;
  };
  let handledRequest = "";
  const poll = setInterval(() => {
    try {
      const raw = readFileSync(stopPath(base, instanceId), "utf8");
      if (raw === handledRequest) return;
      const req = JSON.parse(raw);
      if (req?.instanceId === instanceId && req?.pid === process.pid && req?.lockToken === record.lockToken) {
        handledRequest = raw;
        void stop().catch(() => {});
      }
    } catch { /* no valid stop request */ }
  }, 500);
  const onSignal = () => { void stop().catch(() => {}); };
  process.on("SIGINT", onSignal); process.on("SIGTERM", onSignal);
  cleanupLifecycle = () => { clearInterval(poll); process.off("SIGINT", onSignal); process.off("SIGTERM", onSignal); };
  void stopped.then(cleanupLifecycle, cleanupLifecycle);
  try {
    writeRecord(base, record);
    web = spawn(process.execPath, args, { cwd: root, shell: false, stdio: "ignore", env: { ...process.env, PIPELINE_DIR: base, JOBPIPE_INSTANCE_ID: instanceId, JOBPIPE_WEB_PORT: String(port) } });
    web.once("error", error => { webError = error; });
    record.webPid = web.pid ?? null; writeRecord(base, record);
    let webExited = false;
    web.once("exit", () => {
      webExited = true;
      if (!cancelled && record.phase === "running") { record.phase = "degraded"; try { writeRecord(base, record); } catch { /* status probe still reports degraded */ } }
    });
    const deadline = Date.now() + (opts.probeTimeoutMs ?? 30000);
    for (;;) {
      if (cancelled) throw new Error("start cancelled");
      if (await probeWeb(port, instanceId)) break;
      if (webError) throw new Error(`web process failed to spawn: ${webError.message}`);
      if (webExited) throw new Error("web process exited during startup");
      if (Date.now() > deadline) throw new Error("web process did not become ready in time");
      await sleep(250);
    }
    if (cancelled) throw new Error("start cancelled");
    record.phase = "running"; writeRecord(base, record);
  } catch (error) {
    await stop().catch(() => {});
    if (cancelled && (error as Error).message === "start cancelled") {
      return { instanceId, port, url: `http://127.0.0.1:${port}`, webPid: record.webPid, stopped, stop, ready: false };
    }
    throw error;
  }
  return { instanceId, port, url: `http://127.0.0.1:${port}`, webPid: record.webPid, stopped, stop, ready: true };
}

export async function runtimeStatus(base: string): Promise<RuntimeStatus> {
  const read = readRecord(base);
  const lock = readLock(base);
  const heartbeat = readHeartbeatStatus(base);
  const record = read.kind === "ok" ? read.record : null;
  const port = record?.port ?? webPort();
  const baseStatus = { instanceId: record?.instanceId ?? null, pid: record?.pid ?? null, webPid: record?.webPid ?? null, port, url: `http://127.0.0.1:${port}`, heartbeat: heartbeat.status };
  if (read.kind === "invalid") return { ...baseStatus, state: "Degraded", detail: `runtime record damaged: ${read.detail}` };
  if (readLockState(base).kind === "invalid") return { ...baseStatus, state: "Degraded", detail: "engine lock damaged or unreadable" };
  const engineAlive = lock !== null && pidAlive(lock.pid);
  if (!record && !engineAlive) {
    if (!(await portFree(port))) return { ...baseStatus, state: "Degraded", detail: `port ${port} occupied by an unmanaged process; identity unconfirmed` };
    if (heartbeat.rawStatus === "error" || heartbeat.rawStatus === "running" || heartbeat.status === "online" || heartbeat.error) return { ...baseStatus, state: "Degraded", detail: "heartbeat evidence remains without a trusted runtime record" };
    return { ...baseStatus, state: "Stopped", detail: "no running instance" };
  }
  if (!record || !lock || !engineAlive || lock.pid !== record.pid || lock.token !== record.lockToken)
    return { ...baseStatus, state: "Degraded", detail: "runtime record and engine lock identity do not agree" };
  if (record.phase === "starting") return { ...baseStatus, state: "Starting", detail: "instance is starting" };
  if (record.phase === "stopping") return { ...baseStatus, state: "Stopping", detail: "stop in progress" };
  const webOk = await probeWeb(port, record.instanceId);
  if (heartbeat.status === "online" && heartbeat.pid === record.pid && webOk && record.phase === "running")
    return { ...baseStatus, state: "Running", detail: "engine and web verified" };
  return { ...baseStatus, state: "Degraded", detail: `heartbeat=${heartbeat.status} heartbeatPid=${heartbeat.pid ?? "-"} webIdentity=${webOk ? "ok" : "unverified"} phase=${record.phase}` };
}

export async function stopRuntime(base: string, timeoutMs = 20000): Promise<RuntimeStatus> {
  const read = readRecord(base);
  if (read.kind === "invalid") throw new Error(`runtime record damaged (${read.detail}); stop state cannot be confirmed`);
  if (readLockState(base).kind === "invalid") throw new Error("engine lock damaged or unreadable; refusing to stop");
  const lock = readLock(base);
  if (read.kind === "missing" && (lock === null || !pidAlive(lock.pid))) return runtimeStatus(base);
  if (read.kind !== "ok" || !lock || lock.pid !== read.record.pid || lock.token !== read.record.lockToken || !pidAlive(read.record.pid))
    throw new Error("runtime identity cannot be confirmed; refusing to stop");
  const record = read.record;
  const file = stopPath(base, record.instanceId);
  mkdirSync(path.dirname(file), { recursive: true });
  const payload = JSON.stringify({ instanceId: record.instanceId, pid: record.pid, lockToken: record.lockToken, requestedAt: new Date().toISOString() }) + "\n";
  if (!atomicCreateFileSync(file, payload)) { rmSync(file, { force: true }); atomicCreateFileSync(file, payload); }
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const webGone = record.webPid === null || !pidAlive(record.webPid);
    const lockGone = !existsSync(lockPath(base));
    const heartbeat = readHeartbeatStatus(base);
    const idle = heartbeat.rawStatus === "idle" && heartbeat.pid === record.pid;
    if (webGone && lockGone && idle) return runtimeStatus(base);
    if (Date.now() > deadline) throw new Error(`stop timed out (webGone=${webGone} lockReleased=${lockGone} heartbeatIdle=${idle}); not force-killed`);
    await sleep(250);
  }
}

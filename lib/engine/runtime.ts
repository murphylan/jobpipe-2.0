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
export type RuntimeRecord = { instanceId: string; pid: number; webPid: number | null; port: number; startedAt: string; phase: RuntimePhase };
export type RuntimeState = "Running" | "Starting" | "Stopping" | "Degraded" | "Stopped";
export type RuntimeStatus = { state: RuntimeState; instanceId: string | null; pid: number | null; webPid: number | null; port: number; url: string; heartbeat: string; detail: string };

export const DEFAULT_WEB_PORT = 5173;
const recordPath = (base: string) => path.join(base, "data/engine/runtime.json");
const stopPath = (base: string, id: string) => path.join(base, "data/engine", `stop-${id}.json`);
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
export function readRuntimeRecord(base: string): RuntimeRecord | null {
  try {
    const r = JSON.parse(readFileSync(recordPath(base), "utf8"));
    if (typeof r?.instanceId !== "string" || !Number.isInteger(r?.pid) || !Number.isInteger(r?.port)) return null;
    return r as RuntimeRecord;
  } catch { return null; }
}
function readLock(base: string): { pid?: unknown } | null {
  try { return JSON.parse(readFileSync(lockPath(base), "utf8")); } catch { return null; }
}
function writeRecord(base: string, record: RuntimeRecord): void {
  mkdirSync(path.dirname(recordPath(base)), { recursive: true });
  atomicWriteFileSync(recordPath(base), JSON.stringify(record, null, 2) + "\n");
}
function removeOwnRecord(base: string, instanceId: string): void {
  if (readRuntimeRecord(base)?.instanceId === instanceId) rmSync(recordPath(base), { force: true });
  rmSync(stopPath(base, instanceId), { force: true });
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

export type StartOptions = { port?: number; webArgs?: string[]; probeTimeoutMs?: number };
export type RuntimeHandle = { instanceId: string; port: number; url: string; webPid: number | null; stopped: Promise<void>; stop: () => Promise<void> };

export async function startRuntime(base: string, opts: StartOptions = {}): Promise<RuntimeHandle> {
  if (!existsSync(path.join(base, "data/jobs.json"))) throw new Error("workspace is not initialized; run: npm run engine -- init");
  const port = opts.port ?? webPort();
  if (!(await portFree(port))) throw new Error(`port ${port} is already in use; refusing to start`);
  const daemon = runDaemonLoop(base, { handleSignals: false });
  const instanceId = randomUUID();
  const record: RuntimeRecord = { instanceId, pid: process.pid, webPid: null, port, startedAt: new Date().toISOString(), phase: "starting" };
  let web: ChildProcess | null = null;
  let stopping = false;
  let resolveStopped!: () => void;
  const stopped = new Promise<void>(r => { resolveStopped = r; });
  const stop = async (): Promise<void> => {
    if (stopping) return stopped;
    stopping = true;
    record.phase = "stopping"; writeRecord(base, record);
    if (web && web.exitCode === null && web.signalCode === null) {
      const exited = new Promise(r => web!.once("exit", r));
      web.kill("SIGTERM");
      await Promise.race([exited, sleep(5000).then(() => { web?.kill("SIGKILL"); return exited; })]);
    }
    daemon.stop();
    removeOwnRecord(base, instanceId);
    resolveStopped();
  };
  try {
    writeRecord(base, record);
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const args = opts.webArgs ?? [path.join(root, "node_modules/vinext/dist/cli.js"), "start", "--hostname", "127.0.0.1", "--port", String(port)];
    web = spawn(process.execPath, args, { cwd: root, shell: false, stdio: "ignore", env: { ...process.env, PIPELINE_DIR: base, JOBPIPE_INSTANCE_ID: instanceId, JOBPIPE_WEB_PORT: String(port) } });
    record.webPid = web.pid ?? null; writeRecord(base, record);
    let webExited = false;
    web.once("exit", () => {
      webExited = true;
      if (!stopping && record.phase === "running") { record.phase = "degraded"; writeRecord(base, record); }
    });
    const deadline = Date.now() + (opts.probeTimeoutMs ?? 30000);
    for (;;) {
      if (await probeWeb(port, instanceId)) break;
      if (webExited) throw new Error("web process exited during startup");
      if (Date.now() > deadline) throw new Error("web process did not become ready in time");
      await sleep(250);
    }
    record.phase = "running"; writeRecord(base, record);
  } catch (e) {
    await stop().catch(() => {});
    throw e;
  }
  const poll = setInterval(() => {
    try {
      const req = JSON.parse(readFileSync(stopPath(base, instanceId), "utf8"));
      if (req?.instanceId === instanceId && req?.pid === process.pid) { clearInterval(poll); void stop(); }
    } catch { /* no valid stop request */ }
  }, 500);
  void stopped.then(() => clearInterval(poll));
  const onSignal = () => { void stop(); };
  process.on("SIGINT", onSignal); process.on("SIGTERM", onSignal);
  void stopped.then(() => { process.off("SIGINT", onSignal); process.off("SIGTERM", onSignal); });
  return { instanceId, port, url: `http://127.0.0.1:${port}`, webPid: record.webPid, stopped, stop };
}

export async function runtimeStatus(base: string): Promise<RuntimeStatus> {
  const record = readRuntimeRecord(base);
  const lock = readLock(base);
  const heartbeat = readHeartbeatStatus(base);
  const port = record?.port ?? webPort();
  const baseStatus = { instanceId: record?.instanceId ?? null, pid: record?.pid ?? null, webPid: record?.webPid ?? null, port, url: `http://127.0.0.1:${port}`, heartbeat: heartbeat.status };
  const lockPid = typeof lock?.pid === "number" ? lock.pid : null;
  const engineAlive = lockPid !== null && pidAlive(lockPid);
  if (!record && !engineAlive) return { ...baseStatus, state: "Stopped", detail: "no running instance" };
  if (!record || !engineAlive || lockPid !== record.pid) return { ...baseStatus, state: "Degraded", detail: "runtime record and engine lock do not agree" };
  if (record.phase === "starting") return { ...baseStatus, state: "Starting", detail: "instance is starting" };
  if (record.phase === "stopping") return { ...baseStatus, state: "Stopping", detail: "stop in progress" };
  const webOk = await probeWeb(port, record.instanceId);
  if (heartbeat.status === "online" && webOk && record.phase === "running") return { ...baseStatus, state: "Running", detail: "engine and web verified" };
  return { ...baseStatus, state: "Degraded", detail: `heartbeat=${heartbeat.status} webIdentity=${webOk ? "ok" : "unverified"} phase=${record.phase}` };
}

export async function stopRuntime(base: string, timeoutMs = 20000): Promise<RuntimeStatus> {
  const record = readRuntimeRecord(base);
  const lock = readLock(base);
  const lockPid = typeof lock?.pid === "number" ? lock.pid : null;
  if (!record && (lockPid === null || !pidAlive(lockPid))) return runtimeStatus(base);
  if (!record || lockPid !== record.pid || !pidAlive(record.pid)) throw new Error("runtime identity cannot be confirmed; refusing to stop");
  mkdirSync(path.dirname(stopPath(base, record.instanceId)), { recursive: true });
  atomicCreateFileSync(stopPath(base, record.instanceId), JSON.stringify({ instanceId: record.instanceId, pid: record.pid, requestedAt: new Date().toISOString() }) + "\n");
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (!pidAlive(record.pid) || (readRuntimeRecord(base)?.instanceId !== record.instanceId && !existsSync(lockPath(base)))) return runtimeStatus(base);
    if (Date.now() > deadline) throw new Error("stop timed out; instance state unconfirmed, not force-killed");
    await sleep(250);
  }
}

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("./storage", async importOriginal => {
  const actual = await importOriginal<typeof import("./storage")>();
  return { ...actual, atomicWriteFileSync: (file: string, data: string) => {
    if ((globalThis as any).__failRuntimeWrite && file.endsWith("runtime.json")) throw new Error("injected runtime write failure");
    if ((globalThis as any).__failIdleHeartbeat && file.endsWith("heartbeat.json") && data.includes('"idle"')) throw new Error("injected idle heartbeat failure");
    return actual.atomicWriteFileSync(file, data);
  } };
});
import { initializeWorkspace } from "./initialize";
import { readHeartbeatStatus } from "./heartbeat";
import { runtimeStatus, startRuntime, stopRuntime, type RuntimeHandle } from "./runtime";
import { beginJournal } from "./journal";
import { publishEvent } from "../agent/publish";

const dirs: string[] = [];
const handles: RuntimeHandle[] = [];
afterEach(async () => {
  for (const h of handles.splice(0)) await h.stop().catch(() => {});
  dirs.splice(0).forEach(d => rmSync(d, { recursive: true, force: true }));
});
let portSeq = 19100 + Math.floor(Math.random() * 500);
const nextPort = () => ++portSeq;
function workspace(): string {
  const base = mkdtempSync(path.join(tmpdir(), "jobpipe-runtime-"));
  dirs.push(base); initializeWorkspace(base); return base;
}
const FAKE_WEB = ["-e", "require('node:http').createServer((req,res)=>{res.writeHead(200,{'x-jobpipe-instance':process.env.JOBPIPE_INSTANCE_ID||''});res.end('{}')}).listen(Number(process.env.JOBPIPE_WEB_PORT),'127.0.0.1')"];
async function start(base: string, port = nextPort()) {
  const h = await startRuntime(base, { port, webArgs: FAKE_WEB, probeTimeoutMs: 10000 });
  handles.push(h); return h;
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

it("starts engine and web, reports Running, stops cleanly and idempotently", async () => {
  const base = workspace(); const h = await start(base);
  const status = await runtimeStatus(base);
  expect(status.state).toBe("Running"); expect(status.webPid).toBe(h.webPid);
  await expect(startRuntime(base, { port: nextPort(), webArgs: FAKE_WEB })).rejects.toThrow(/already running/);
  const stopped = await stopRuntime(base);
  await h.stopped;
  expect(stopped.state).toBe("Stopped");
  expect(readHeartbeatStatus(base).status).toBe("offline");
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
  expect(h.webPid && alive(h.webPid)).toBe(false);
  expect((await stopRuntime(base)).state).toBe("Stopped");
}, 30000);

it("refuses an occupied port without disturbing the occupant", async () => {
  const base = workspace(); const port = nextPort();
  const occupant = createServer((_req, res) => res.end("other"));
  await new Promise<void>(r => occupant.listen(port, "127.0.0.1", r));
  try {
    await expect(startRuntime(base, { port, webArgs: FAKE_WEB })).rejects.toThrow(/already in use/);
    expect(occupant.listening).toBe(true);
    expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
  } finally { await new Promise(r => occupant.close(r)); }
}, 30000);

it("recovers resources when web fails during startup", async () => {
  const base = workspace();
  await expect(startRuntime(base, { port: nextPort(), webArgs: ["-e", "process.exit(3)"], probeTimeoutMs: 10000 })).rejects.toThrow(/exited during startup/);
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
  expect(existsSync(path.join(base, "data/engine/runtime.json"))).toBe(false);
  expect((await runtimeStatus(base)).state).toBe("Stopped");
}, 30000);

it("keeps engine running and reports Degraded when web exits later", async () => {
  const base = workspace(); const h = await start(base);
  process.kill(h.webPid!, "SIGKILL");
  await new Promise(r => setTimeout(r, 800));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(true);
  await stopRuntime(base); await h.stopped;
}, 30000);

it("ignores stale and mismatched stop requests", async () => {
  const base = workspace(); const h = await start(base);
  mkdirSync(path.join(base, "data/engine"), { recursive: true });
  writeFileSync(path.join(base, "data/engine/stop-stale.json"), JSON.stringify({ instanceId: "stale", pid: process.pid }));
  writeFileSync(path.join(base, `data/engine/stop-${h.instanceId}.json`), JSON.stringify({ instanceId: h.instanceId, pid: 999999 }));
  await new Promise(r => setTimeout(r, 1200));
  expect((await runtimeStatus(base)).state).toBe("Running");
  rmSync(path.join(base, `data/engine/stop-${h.instanceId}.json`));
  await stopRuntime(base); await h.stopped;
}, 30000);

it("survives five start/stop/status rounds with no residue", async () => {
  const base = workspace();
  for (let i = 0; i < 5; i++) {
    const h = await start(base);
    expect((await runtimeStatus(base)).state).toBe("Running");
    await stopRuntime(base); await h.stopped;
    expect((await runtimeStatus(base)).state).toBe("Stopped");
    expect(h.webPid && alive(h.webPid)).toBe(false);
  }
}, 60000);

it("reclaims after abnormal engine exit without second business mutation", async () => {
  const base = workspace(); const port = nextPort();
  const helper = path.join(base, "helper.mjs");
  const runtimeUrl = new URL("./runtime.ts", import.meta.url).href;
  writeFileSync(helper, `import { startRuntime } from ${JSON.stringify(runtimeUrl)};\nconst h = await startRuntime(${JSON.stringify(base)}, { port: ${port}, webArgs: ${JSON.stringify(FAKE_WEB)}, probeTimeoutMs: 10000 });\nconsole.log('READY ' + h.instanceId);\nawait h.stopped;\n`);
  const child = spawn(process.execPath, [helper], { stdio: ["ignore", "pipe", "pipe"] });
  await new Promise<void>((resolve, reject) => {
    child.stdout.on("data", d => { if (String(d).includes("READY")) resolve(); });
    child.once("exit", () => reject(new Error("helper exited early")));
    setTimeout(() => reject(new Error("helper timeout")), 15000);
  });
  expect((await runtimeStatus(base)).state).toBe("Running");
  publishEvent(base, { taskId: "acceptance-t08", event: "DISCOVERED", payload: { job: { id: "job-t08", company: "虚构公司T08", role: "Engineer", channel: "test", location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null, matchPoints: [], redFlags: [], conclusion: "pending", status: "new", version: 1, updatedAt: new Date().toISOString(), url: "https://example.invalid/t08", description: "fictional" } } });
  await new Promise(r => setTimeout(r, 3000));
  const jobsBefore = readFileSync(path.join(base, "data/jobs.json"), "utf8");
  expect(jobsBefore).toContain("job-t08");
  const record = JSON.parse(readFileSync(path.join(base, "data/engine/runtime.json"), "utf8"));
  child.kill("SIGKILL");
  await new Promise(r => child.once("exit", r));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  if (record.webPid && alive(record.webPid)) process.kill(record.webPid, "SIGKILL");
  await new Promise(r => setTimeout(r, 500));
  beginJournal(base, "acceptance-t08-recovery", ["jobs.json"]);
  writeFileSync(path.join(base, "data/jobs.json"), JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), jobs: [] }));
  const h = await start(base, port);
  expect((await runtimeStatus(base)).state).toBe("Running");
  expect(readFileSync(path.join(base, "data/jobs.json"), "utf8")).toBe(jobsBefore);
  await stopRuntime(base); await h.stopped;
}, 60000);


it("rejects identity mismatches and damaged records", async () => {
  const base = workspace(); const h = await start(base);
  const recordFile = path.join(base, "data/engine/runtime.json");
  const record = JSON.parse(readFileSync(recordFile, "utf8"));
  writeFileSync(recordFile, JSON.stringify({ ...record, lockToken: "wrong-token" }));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  await expect(stopRuntime(base, 1000)).rejects.toThrow(/identity/);
  writeFileSync(recordFile, JSON.stringify(record));
  const hbFile = path.join(base, "data/engine/heartbeat.json");
  const hb = JSON.parse(readFileSync(hbFile, "utf8"));
  writeFileSync(hbFile, JSON.stringify({ ...hb, pid: 999999, updatedAt: new Date().toISOString() }));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  await stopRuntime(base); await h.stopped;
  writeFileSync(recordFile, "{damaged");
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  await expect(stopRuntime(base, 1000)).rejects.toThrow(/damaged/);
  writeFileSync(recordFile, JSON.stringify({ ...record, instanceId: "../escape" }));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
}, 30000);

it("refuses a second instance while residual web remains", async () => {
  const base = workspace(); const h = await start(base);
  const record = JSON.parse(readFileSync(path.join(base, "data/engine/runtime.json"), "utf8"));
  // Simulate engine death leaving web: point record at a dead pid/token.
  writeFileSync(path.join(base, "data/engine/runtime.json"), JSON.stringify({ ...record, pid: 999999, lockToken: "stale" }));
  rmSync(path.join(base, "data/.engine.lock"), { force: true });
  await expect(startRuntime(base, { port: nextPort(), webArgs: FAKE_WEB })).rejects.toThrow(/residual web/);
  writeFileSync(path.join(base, "data/engine/runtime.json"), JSON.stringify(record));
  writeFileSync(path.join(base, "data/.engine.lock"), JSON.stringify({ pid: record.pid, token: record.lockToken, startedAt: record.startedAt }));
  await h.stop();
}, 30000);

it("cancels safely during Starting and recovers from record write failure", async () => {
  const base = workspace(); const port = nextPort();
  const slowWeb = ["-e", "setTimeout(()=>{require('node:http').createServer((q,r)=>{r.writeHead(200,{'x-jobpipe-instance':process.env.JOBPIPE_INSTANCE_ID||''});r.end('{}')}).listen(Number(process.env.JOBPIPE_WEB_PORT),'127.0.0.1')},4000)"];
  const starting = startRuntime(base, { port, webArgs: slowWeb, probeTimeoutMs: 15000 });
  await new Promise(r => setTimeout(r, 1200));
  const stoppedStatus = await stopRuntime(base, 10000);
  const handle = await starting; await handle.stopped;
  expect(stoppedStatus.state).toBe("Stopped");
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
  const base2 = workspace();
  (globalThis as any).__failRuntimeWrite = true;
  try {
    await expect(startRuntime(base2, { port: nextPort(), webArgs: FAKE_WEB })).rejects.toThrow(/injected runtime write failure/);
  } finally { (globalThis as any).__failRuntimeWrite = false; }
  expect(existsSync(path.join(base2, "data/.engine.lock"))).toBe(false);
}, 30000);


it("does not treat error heartbeat or damaged lock as stopped", async () => {
  const base = workspace(); const h = await start(base);
  await stopRuntime(base); await h.stopped;
  const hbFile = path.join(base, "data/engine/heartbeat.json");
  const hb = JSON.parse(readFileSync(hbFile, "utf8"));
  writeFileSync(hbFile, JSON.stringify({ ...hb, status: "error", error: "boom", updatedAt: new Date().toISOString() }));
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  expect((await stopRuntime(base)).state).toBe("Degraded");
  writeFileSync(path.join(base, "data/.engine.lock"), "{damaged");
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  await expect(stopRuntime(base, 1000)).rejects.toThrow(/lock damaged/);
}, 30000);

it("keeps lock when web stop times out and allows explicit retry", async () => {
  const base = workspace(); const port = nextPort();
  const stubborn = ["-e", "process.on('SIGTERM',()=>{});require('node:http').createServer((q,r)=>{r.writeHead(200,{'x-jobpipe-instance':process.env.JOBPIPE_INSTANCE_ID||''});r.end('{}')}).listen(Number(process.env.JOBPIPE_WEB_PORT),'127.0.0.1')"];
  const h = await startRuntime(base, { port, webArgs: stubborn, probeTimeoutMs: 10000, stopTimeoutMs: 600 });
  handles.push(h);
  if (process.platform === "win32") { await h.stop(); await h.stopped; expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false); return; }
  await expect(h.stop()).rejects.toThrow(/did not exit/);
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(true);
  expect((await runtimeStatus(base)).state).toBe("Degraded");
  process.kill(h.webPid!, "SIGKILL");
  await new Promise(r => setTimeout(r, 500));
  await h.stop(); await h.stopped;
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
}, 30000);


it("finalizes lifecycle after idle heartbeat failure and never touches the next instance", async () => {
  const base = workspace(); const old = await start(base);
  (globalThis as any).__failIdleHeartbeat = true;
  try {
    await expect(old.stop()).rejects.toThrow(/idle heartbeat/);
    await expect(old.stopped).rejects.toThrow(/idle heartbeat/);
  } finally { (globalThis as any).__failIdleHeartbeat = false; }
  expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
  const next = await start(base);
  const recordBefore = readFileSync(path.join(base, "data/engine/runtime.json"), "utf8");
  const lockBefore = readFileSync(path.join(base, "data/.engine.lock"), "utf8");
  await expect(old.stop()).rejects.toThrow(/idle heartbeat/);
  expect(readFileSync(path.join(base, "data/engine/runtime.json"), "utf8")).toBe(recordBefore);
  expect(readFileSync(path.join(base, "data/.engine.lock"), "utf8")).toBe(lockBefore);
  expect((await runtimeStatus(base)).state).toBe("Running");
  await stopRuntime(base); await next.stopped;
}, 30000);


it("never overwrites a new owner when the old instance lost its lock", async () => {
  const base = workspace();
  const stubborn = ["-e", "process.on('SIGTERM',()=>{});" + FAKE_WEB[1]];
  const old = await startRuntime(base, { port: nextPort(), webArgs: stubborn, stopTimeoutMs: 3500 });
  const lockFile = path.join(base, "data/.engine.lock");
  const recordFile = path.join(base, "data/engine/runtime.json");
  const hbFile = path.join(base, "data/engine/heartbeat.json");
  const newLock = JSON.stringify({ pid: process.pid, token: "new-owner-token", startedAt: new Date().toISOString() }) + "\n";
  const record = JSON.parse(readFileSync(recordFile, "utf8"));
  const newRecord = JSON.stringify({ ...record, lockToken: "new-owner-token" }, null, 2) + "\n";
  const newHb = JSON.stringify({ updatedAt: new Date().toISOString(), status: "running", pid: process.pid }, null, 2) + "\n";
  writeFileSync(lockFile, newLock); writeFileSync(recordFile, newRecord); writeFileSync(hbFile, newHb);
  const inboxFile = path.join(base, "data/inbox/lost-lock-probe.json");
  writeFileSync(inboxFile, JSON.stringify({ fictional: true }));
  await new Promise(r => setTimeout(r, 2600));
  expect(readFileSync(hbFile, "utf8")).toBe(newHb);
  expect(readFileSync(inboxFile, "utf8")).toContain("fictional");
  await expect(old.stop()).rejects.toThrow(/ownership lost|did not exit/);
  await expect(old.stopped).rejects.toThrow(/ownership lost|did not exit/);
  if (record.webPid) { try { process.kill(record.webPid, "SIGKILL"); } catch { /* already exited */ } }
  expect(readFileSync(lockFile, "utf8")).toBe(newLock);
  expect(readFileSync(recordFile, "utf8")).toBe(newRecord);
  expect(readFileSync(hbFile, "utf8")).toBe(newHb);
}, 30000);

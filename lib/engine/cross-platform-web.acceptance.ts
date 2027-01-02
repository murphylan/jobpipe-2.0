import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { publishEvent } from "../agent/publish";
import { processInboxOnce } from "./daemon";
import { initializeWorkspace } from "./initialize";
import { runtimeStatus, startRuntime, stopRuntime } from "./runtime";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(d => rmSync(d, { recursive: true, force: true })));
function workspace(): string {
  const base = mkdtempSync(path.join(tmpdir(), "jobpipe 中文 空格-"));
  dirs.push(base);
  return base;
}

it("serves fictional business data from the production Web build over localhost HTTP", async () => {
  const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  expect(existsSync(path.join(appRoot, "dist"))).toBe(true);
  const base = workspace();
  initializeWorkspace(base);
  publishEvent(base, {
    taskId: "acceptance-web",
    event: "DISCOVERED",
    payload: { job: { id: "job-web", company: "Web虚构公司", role: "工程师", channel: "Indeed", location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null, matchPoints: [], redFlags: [], conclusion: "pending" } },
  });
  expect(processInboxOnce(base, { nowMs: Date.now() + 2000 })[0].outcome).toBe("committed");
  const port = 18787 + Math.floor(Math.random() * 500);
  const vinext = path.join(appRoot, "node_modules/vinext/dist/cli.js");
  const child = spawn(process.execPath, [vinext, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: appRoot,
    env: { ...process.env, PIPELINE_DIR: base, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", d => { output += d; });
  child.stderr.on("data", d => { output += d; });
  try {
    let body = "";
    for (let i = 0; i < 60; i++) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/pipeline`);
        if (response.ok) { body = await response.text(); break; }
      } catch { /* server not up yet */ }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    expect(body, output.slice(-500)).toContain("Web虚构公司");
    for(const route of ["/jobs","/profile","/api/pipeline","/api/console-token","/api/resume-file?path=private.pdf"]) {
      const response=await fetch(`http://127.0.0.1:${port}${route}`,{headers:{"Sec-Fetch-Site":"cross-site",Origin:"http://example.test"}});
      expect(response.status,route).toBe(403);expect(await response.text()).not.toContain("Web虚构公司");
    }
    for (const [route, heading] of [["/jobs","岗位"],["/applications","申请"],["/profile","个人资料"],["/jobs-applications","Jobs & Applications"]] as const) {
      const response = await fetch(`http://127.0.0.1:${port}${route}`);
      expect(response.status, route).toBe(200);
      expect(response.redirected, route).toBe(false);
      const html = await response.text();
      expect(html, route).toContain(`<h1>${heading.replace("&", "&amp;")}</h1>`);
      expect(html, route).toContain('aria-label="主要导航"');
    }
  } finally {
    child.kill();
    await new Promise(resolve => child.once("exit", resolve));
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true);
  }
}, 60000);


it("unified start/stop/status runs real web and engine", async () => {
  const base = workspace(); initializeWorkspace(base);
  const port = 18787 + Math.floor(Math.random() * 500);
  const handle = await startRuntime(base, { port, probeTimeoutMs: 30000 });
  try {
    expect((await runtimeStatus(base)).state).toBe("Running");
    const res = await fetch(`http://127.0.0.1:${port}/api/engine`);
    expect(res.headers.get("x-jobpipe-instance")).toBe(handle.instanceId);
  } finally {
    await stopRuntime(base);
    await handle.stopped;
  }
  expect((await runtimeStatus(base)).state).toBe("Stopped");
}, 60000);


it("command-level start/status/stop across independent processes", async () => {
  const base = workspace(); initializeWorkspace(base);
  const port = 18787 + Math.floor(Math.random() * 500);
  const env = { ...process.env, PIPELINE_DIR: base, JOBPIPE_WEB_PORT: String(port) };
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const child = spawn(process.execPath, ["scripts/jobpipe.ts", "start"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout.on("data", d => { if (String(d).includes("running at")) resolve(); });
      child.once("exit", () => reject(new Error("start command exited early")));
      setTimeout(() => reject(new Error("start timeout")), 30000);
    });
    const status = spawnSync(process.execPath, ["scripts/jobpipe.ts", "status"], { cwd: root, env, encoding: "utf8" });
    expect(status.status).toBe(0); expect(status.stdout).toContain("Running");
    const record = JSON.parse(readFileSync(path.join(base, "data/engine/runtime.json"), "utf8"));
    const stop = spawnSync(process.execPath, ["scripts/jobpipe.ts", "stop"], { cwd: root, env, encoding: "utf8" });
    expect(stop.status).toBe(0); expect(stop.stdout).toContain("Stopped");
    await new Promise(r => child.once("exit", r));
    expect(existsSync(path.join(base, "data/.engine.lock"))).toBe(false);
    const hb = JSON.parse(readFileSync(path.join(base, "data/engine/heartbeat.json"), "utf8"));
    expect(hb.status).toBe("idle"); expect(hb.pid).toBe(record.pid);
    expect(() => process.kill(record.webPid, 0)).toThrow();
    const again = spawnSync(process.execPath, ["scripts/jobpipe.ts", "stop"], { cwd: root, env, encoding: "utf8" });
    expect(again.status).toBe(0);
  } finally { if (child.exitCode === null) child.kill("SIGKILL"); }
}, 90000);

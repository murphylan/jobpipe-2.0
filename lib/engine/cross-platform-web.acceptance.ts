import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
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
  const child = spawn(process.execPath, [vinext, "start", "--port", String(port)], {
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

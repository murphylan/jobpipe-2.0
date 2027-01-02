import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertMuseIntegration, pluginBinding } from "./muse-preflight.ts";
import { MUSE_EVENTS } from "./muse-hooks.ts";
import { initializeWorkspace } from "../engine/initialize.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
function inventory(source: string) {
  return { valid: true, active: true, record: { enabled: true, source: { path: source } }, capability_diagnostics: [],
    runtime_capabilities: MUSE_EVENTS.map(e => ({ candidate: { stable_id: `plugin:jobpipe-observer:hook:${e.toLowerCase()}` }, status: "trusted_enabled" })),
    plugin: { capabilities: { skills: [{ id: "jobpipe-start" }] } } };
}
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })));
function workspace() {
  const base = mkdtempSync(path.join(tmpdir(), "jobpipe 中文 空格-")); dirs.push(base);
  initializeWorkspace(base);
  mkdirSync(path.join(base, "docs/skill"), { recursive: true });
  mkdirSync(path.join(base, "scripts"), { recursive: true });
  writeFileSync(path.join(base, "AGENTS.md"), "fictional rules\n");
  writeFileSync(path.join(base, "docs/skill/inbox-contract.md"), "fictional contract\n");
  writeFileSync(path.join(base, "scripts/muse-start.ts"), "// fictional\n");
  return base;
}

describe("agent integration baseline", () => {
  it("rejects an approved plugin bound to another project", () => {
    const other = inventory(path.join(root, "../other-project/integrations/muse/jobpipe-observer"));
    expect(pluginBinding(other, root).sourceMatches).toBe(false);
    expect(() => assertMuseIntegration(other, root)).toThrow(/not bound to the current project/);
    const own = inventory(path.join(root, "integrations/muse/jobpipe-observer"));
    expect(pluginBinding(own, root)).toEqual({ sourceMatches: true, skillRegistered: true });
    expect(() => assertMuseIntegration(own, root)).not.toThrow();
  });

  it("honours explicit PIPELINE_DIR isolation and refuses a wrong workspace", () => {
    const base = workspace();
    const task = path.join(base, "task.md"); writeFileSync(task, "fictional task\n");
    const out = execFileSync(process.execPath, [path.join(root, "scripts/muse-hatch.ts"), "--stage", "screening", "--task-file", task, "--queue"],
      { cwd: root, encoding: "utf8", env: { ...process.env, PIPELINE_DIR: base } });
    expect(JSON.parse(out).queued).toBe(true);
    expect(readdirSync(path.join(base, "data/inbox")).filter(f => f.endsWith(".json")).length).toBe(1);
    const wrong = mkdtempSync(path.join(tmpdir(), "jobpipe-wrong-")); dirs.push(wrong);
    expect(() => execFileSync(process.execPath, [path.join(root, "scripts/muse-hatch.ts"), "--stage", "screening", "--task-file", task, "--queue"],
      { cwd: root, encoding: "utf8", env: { ...process.env, PIPELINE_DIR: wrong } })).toThrow();
    expect(existsSync(path.join(wrong, "data"))).toBe(false);
  }, 30000);

  it("muse-start command refuses wrong source, missing skill and unapproved hooks, and previews via PIPELINE_DIR", () => {
    const base = workspace();
    mkdirSync(path.join(base, "integrations/muse/jobpipe-observer"), { recursive: true });
    const task = path.join(base, "task.md"); writeFileSync(task, "fictional task\n");
    const inventoryFile = path.join(base, "inventory.json");
    const marker = path.join(base, "exec-marker");
    const fakeJs = path.join(base, "fake-muse.mjs");
    writeFileSync(fakeJs, `import { readFileSync, writeFileSync } from "node:fs"; const a = process.argv.slice(2); if (a[0] === "plugins") console.log(readFileSync(process.env.FAKE_INVENTORY, "utf8")); else if (a[0] === "exec") writeFileSync(process.env.FAKE_EXEC_MARKER, "ran");`);
    let binary: string;
    if (process.platform === "win32") { binary = path.join(base, "fake-muse.cmd"); writeFileSync(binary, `@echo off\r\n"${process.execPath}" "${fakeJs}" %*\r\n`); }
    else { binary = path.join(base, "fake-muse"); writeFileSync(binary, `#!/bin/sh\nexec "${process.execPath}" "${fakeJs}" "$@"\n`); chmodSync(binary, 0o755); }
    const run = (inv: unknown, extra: string[] = []) => {
      writeFileSync(inventoryFile, JSON.stringify(inv)); rmSync(marker, { force: true });
      try {
        const out = execFileSync(process.execPath, [path.join(root, "scripts/muse-start.ts"), "--stage", "screening", "--task-file", task, "--trust-workspace", "--muse-bin", binary, ...extra],
          { cwd: root, encoding: "utf8", env: { ...process.env, PIPELINE_DIR: base, FAKE_INVENTORY: inventoryFile, FAKE_EXEC_MARKER: marker } });
        return { ok: true, out };
      } catch (e) { return { ok: false, out: String((e as { stderr?: unknown }).stderr ?? e) }; }
    };
    const own = inventory(path.join(base, "integrations/muse/jobpipe-observer"));
    const wrongSource = run(inventory(path.join(root, "../other/integrations/muse/jobpipe-observer")));
    expect(wrongSource.ok).toBe(false); expect(existsSync(marker)).toBe(false);
    const missingSkill = run({ ...own, plugin: { capabilities: { skills: [] } } });
    expect(missingSkill.ok).toBe(false); expect(existsSync(marker)).toBe(false);
    const unapproved = run({ ...own, runtime_capabilities: own.runtime_capabilities.map((c, i) => i === 0 ? { ...c, status: "pending" } : c) });
    expect(unapproved.ok).toBe(false); expect(existsSync(marker)).toBe(false);
    expect(readdirSync(path.join(base, "data/inbox")).filter(f => f.endsWith(".json"))).toHaveLength(0);
    const preview = run(own, ["--preview"]);
    expect(preview.ok).toBe(true); expect(JSON.parse(preview.out).workspace).toBe(base);
    const correct = run(own);
    expect(correct.ok).toBe(true); expect(existsSync(marker)).toBe(true);
  }, 60000);
});

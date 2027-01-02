import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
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
function workspace() {
  const base = mkdtempSync(path.join(tmpdir(), "jobpipe 中文 空格-"));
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
    const wrong = mkdtempSync(path.join(tmpdir(), "jobpipe-wrong-"));
    expect(() => execFileSync(process.execPath, [path.join(root, "scripts/muse-hatch.ts"), "--stage", "screening", "--task-file", task, "--queue"],
      { cwd: root, encoding: "utf8", env: { ...process.env, PIPELINE_DIR: wrong } })).toThrow();
    expect(existsSync(path.join(wrong, "data"))).toBe(false);
  }, 30000);
});

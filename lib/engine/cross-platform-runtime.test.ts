import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { publishEvent } from "../agent/publish";
import { processInboxOnce } from "./daemon";
import { commitDataGit } from "./git";
import { initializeWorkspace } from "./initialize";
import { validateDataDir } from "./validate";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(d => rmSync(d, { recursive: true, force: true })));

function workspace(): string {
  const base = mkdtempSync(path.join(tmpdir(), "jobpipe 中文 空格-"));
  dirs.push(base);
  return base;
}

it("initializes in a Chinese/space path, refuses repeat, and validates data", () => {
  const base = workspace();
  const { created } = initializeWorkspace(base);
  expect(created.length).toBeGreaterThan(10);
  expect(validateDataDir(base).errors).toEqual([]);
  const jobs = readFileSync(path.join(base, "data/jobs.json"), "utf8");
  expect(() => initializeWorkspace(base)).toThrow(/not empty/);
  expect(readFileSync(path.join(base, "data/jobs.json"), "utf8")).toBe(jobs);
});

it("publishes a fictional event through inbox and daemon to a committed Receipt without second mutation", () => {
  const base = workspace();
  initializeWorkspace(base);
  const event = publishEvent(base, {
    taskId: "acceptance-discovered",
    event: "DISCOVERED",
    payload: { job: { id: "job-acceptance", company: "虚构公司", role: "工程师", channel: "Indeed", location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null, matchPoints: [], redFlags: [], conclusion: "pending" } },
  });
  expect(existsSync(path.join(base, "data/inbox", `${event.taskId}.json`))).toBe(true);
  expect(processInboxOnce(base, { nowMs: Date.now() + 2000 })[0].outcome).toBe("committed");
  const receipt = JSON.parse(readFileSync(path.join(base, "data/receipts/acceptance-discovered.json"), "utf8"));
  expect(receipt.status).toBe("committed");
  const jobs = readFileSync(path.join(base, "data/jobs.json"), "utf8");
  expect(JSON.parse(jobs).jobs).toHaveLength(1);
  expect(JSON.parse(jobs).jobs[0].company).toBe("虚构公司");
  const replay = path.join(base, "data/inbox/acceptance-discovered.json");
  copyFileSync(path.join(base, "data/processed/acceptance-discovered.json"), replay);
  utimesSync(replay, new Date(0), new Date(0));
  expect(processInboxOnce(base, { nowMs: Date.now() + 2000 })[0].outcome).toBe("duplicate");
  expect(readFileSync(path.join(base, "data/jobs.json"), "utf8")).toBe(jobs);
  const log = spawnSync("git", ["-C", path.join(base, "data"), "log", "--oneline"], { encoding: "utf8" });
  expect(log.status).toBe(0);
  expect(log.stdout).toContain("acceptance-discovered");
});

it("reports git unavailable explicitly instead of fabricating success", () => {
  const base = workspace();
  initializeWorkspace(base);
  const originalPath = process.env.PATH;
  process.env.PATH = path.join(base, "no-git-here");
  try {
    const result = commitDataGit(base, "acceptance-git-missing", ["jobs.json"]);
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/git unavailable|ENOENT/i);
  } finally {
    process.env.PATH = originalPath;
  }
});

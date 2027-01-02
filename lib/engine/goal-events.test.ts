import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { initializeWorkspace } from "./initialize.ts";
import { publishEvent } from "../agent/publish.ts";
import { processInboxOnce } from "./daemon.ts";
import { readGoals } from "../goals.ts";
import { buildExecutionContext } from "./execution-context.ts";

let base: string;
beforeEach(() => { base = mkdtempSync(path.join(tmpdir(), "jp-goals-")); initializeWorkspace(base); mkdirSync(path.join(base, "docs/skill"), { recursive: true }); writeFileSync(path.join(base, "AGENTS.md"), "rules"); writeFileSync(path.join(base, "docs/skill/inbox-contract.md"), "contract"); });
afterEach(() => rmSync(base, { recursive: true, force: true }));
const send = (taskId: string, payload: unknown) => { publishEvent(base, { taskId, event: "GOAL_CHANGED", payload }); utimesSync(path.join(base, "data/inbox", `${taskId}.json`), new Date(0), new Date(0)); return processInboxOnce(base); };

describe("job goals", () => {
  it("old workspace without goals file reads as unset and DailyTargets untouched", () => {
    expect(readGoals(base)).toEqual({ version: 0, updatedAt: "", goals: [] });
    expect(existsSync(path.join(base, "data/daily-targets.json"))).toBe(true);
  });
  it("adds multiple goals, partial update, pause and end via event chain; duplicate does not re-add", () => {
    expect(send("g1", { action: "add", goal: { name: "虚构全栈", priority: 10, roles: ["Full-stack"], locations: ["Remote"], mustHave: ["React"] } })[0].outcome).toBe("committed");
    expect(send("g2", { action: "add", goal: { id: "goal-consult", name: "虚构咨询", priority: 1 } })[0].outcome).toBe("committed");
    expect(send("g3", { action: "add", goal: { id: "goal-consult", name: "重复" } })[0].outcome).not.toBe("committed");
    expect(send("g4", { action: "update", goal: { id: "goal-g1", priority: 20, status: "paused" } })[0].outcome).toBe("committed");
    expect(send("g5", { action: "update", goal: { id: "goal-consult", status: "ended" } })[0].outcome).toBe("committed");
    const goals = readGoals(base).goals;
    expect(goals).toHaveLength(2);
    expect(goals.find(g => g.id === "goal-g1")).toMatchObject({ priority: 20, status: "paused", roles: ["Full-stack"], salary: null });
    expect(goals.find(g => g.id === "goal-consult")?.status).toBe("ended");
    expect(send("g6", { action: "update", goal: { id: "goal-g1", salary: { amount: 150000, currency: "USD", period: "year" } } })[0].outcome).toBe("committed");
    expect(send("g7", { action: "update", goal: { id: "goal-g1", salary: { amount: 160000 } } })[0].outcome).toBe("committed");
    expect(readGoals(base).goals.find(g => g.id === "goal-g1")?.salary).toEqual({ amount: 160000, currency: "USD", period: "year" });
  }, 30000);
  it("context loads active goals only; invalid goals file is isolated", () => {
    send("g1", { action: "add", goal: { name: "活跃目标" } });
    send("g2", { action: "add", goal: { name: "暂停目标", status: "paused" } });
    const ctx = buildExecutionContext(base, "screening", "fictional");
    expect(ctx.goals.map(g => g.name)).toEqual(["活跃目标"]);
    writeFileSync(path.join(base, "data/goals.json"), "{broken");
    const ctx2 = buildExecutionContext(base, "screening", "fictional");
    expect(ctx2.goals).toEqual([]); expect(ctx2.goalsError).toContain("invalid");
    expect(readFileSync(path.join(base, "data/goals.json"), "utf8")).toBe("{broken");
    publishEvent(base, { taskId: "k1", event: "KNOWLEDGE_CHANGED", payload: { action: "add", title: "t", body: "b", tags: [] } }); utimesSync(path.join(base, "data/inbox/k1.json"), new Date(0), new Date(0));
    expect(processInboxOnce(base)[0].outcome).toBe("committed");
  }, 30000);
});

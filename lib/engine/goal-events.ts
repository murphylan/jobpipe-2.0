import path from "node:path";
import { readGoals, jobGoalSchema, type JobGoal } from "../goals.ts";
import { commitFiles, type EventResult, type GenericChangeSet } from "./events.ts";
import { atomicWriteFileSync } from "./storage.ts";
import { canonicalJson } from "./serialize.ts";

/** GOAL_CHANGED: add or partial update only. Status changes are updates; no lifecycle event system. */
export function applyGoalChanged(baseDir: string, cs: GenericChangeSet): EventResult {
  const p = cs.payload;
  if (!["add", "update"].includes(String(p.action))) return { ok: false, errors: ["E_SCHEMA: unknown goal action"] };
  if (typeof p.goal !== "object" || p.goal === null || Array.isArray(p.goal)) return { ok: false, errors: ["E_SCHEMA: goal object required"] };
  const input = p.goal as Record<string, unknown>;
  if (p.action === "update" && (typeof input.id !== "string" || !input.id)) return { ok: false, errors: ["E_SCHEMA: update requires goal id"] };
  const result = commitFiles(baseDir, cs.taskId, ["goals.json"], () => {
    const data = readGoals(baseDir);
    if (p.action === "add") {
      const goal = jobGoalSchema.parse({ ...input, id: typeof input.id === "string" && input.id ? input.id : `goal-${cs.taskId}`, createdAt: cs.createdAt, updatedAt: cs.createdAt }) as JobGoal;
      if (data.goals.some(g => g.id === goal.id)) throw new Error("E_DUPLICATE: goal id exists");
      data.goals.push(goal);
    } else {
      const goal = data.goals.find(g => g.id === input.id);
      if (!goal) throw new Error("E_GUARD: goal not found");
      const salary = input.salary && typeof input.salary === "object" && !Array.isArray(input.salary) ? { ...(goal.salary ?? {}), ...(input.salary as object) } : input.salary;
      const merged = jobGoalSchema.parse({ ...goal, ...input, ...(input.salary !== undefined ? { salary } : {}), id: goal.id, createdAt: goal.createdAt, updatedAt: cs.createdAt }) as JobGoal;
      Object.assign(goal, merged);
    }
    data.version += 1;
    data.updatedAt = cs.createdAt;
    atomicWriteFileSync(path.join(baseDir, "data", "goals.json"), canonicalJson(data));
  });
  return result.ok ? { ok: true, summary: `GOAL_CHANGED ${String(p.action)}` } : result;
}

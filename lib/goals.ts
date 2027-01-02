import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export type JobGoal = {
  id: string; name: string; priority: number; status: "active" | "paused" | "ended";
  roles: string[]; industries: string[]; locations: string[]; employmentTypes: string[];
  salary: { amount?: number; currency?: string; period?: string } | null;
  companyPreferences: string[]; mustHave: string[]; preferred: string[]; excluded: string[];
  createdAt: string; updatedAt: string;
};
export type GoalsFile = { version: number; updatedAt: string; goals: JobGoal[] };

const strArr = z.array(z.string()).default([]);
export const jobGoalSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), priority: z.number().default(0),
  status: z.enum(["active", "paused", "ended"]).default("active"),
  roles: strArr, industries: strArr, locations: strArr, employmentTypes: strArr,
  salary: z.object({ amount: z.number().optional(), currency: z.string().optional(), period: z.string().optional() }).loose().nullable().default(null),
  companyPreferences: strArr, mustHave: strArr, preferred: strArr, excluded: strArr,
  createdAt: z.string(), updatedAt: z.string(),
}).loose();
export const goalsFileSchema = z.object({ version: z.number(), updatedAt: z.string(), goals: z.array(jobGoalSchema) }).loose();

/** Missing file means no goals set yet (old workspaces need no migration). Invalid file throws; callers must not overwrite it. */
export function readGoals(baseDir: string): GoalsFile {
  const full = path.join(baseDir, "data/goals.json");
  if (!existsSync(full)) return { version: 0, updatedAt: "", goals: [] };
  return goalsFileSchema.parse(JSON.parse(readFileSync(full, "utf-8"))) as GoalsFile;
}

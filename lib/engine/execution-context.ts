import { preflightApplicationSubmitted } from "./preflight.ts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readKnowledge, isActiveKnowledge, isVerifiedKnowledge } from "../knowledge.ts";
import { readGoals } from "../goals.ts";
import { readTaskState } from "./task-state.ts";
import { pendingTasks } from "../task-state.ts";
import { readWorkSettings } from "../work-settings.ts";
import { listAttempts, listRuns } from "./console.ts";
import { readReceipt } from "./receipt.ts";
import { quirksFileSchema } from "./schema.ts";
import { STAGE_IDS } from "../activity-display.ts";
import { containsSecretMaterial } from "../secret-material.ts";

/** Shared dependency projection; revisions and reread counters are informational only. */
export function readContextMemory(base: string, now = Date.now()) {
  const sensitive = /password|passwd|api[_ -]?key|access[_ -]?token|密码|口令|私钥/i;
  const safe = (text: string) => (sensitive.test(text) || containsSecretMaterial(text)) ? "[敏感内容已省略；请通过凭证管理器获取]" : text;
  let knowledge: { id: string; updatedAt: string; title: string; body: string; sourceType?: string; sourceRef?: string; verified?: boolean; expiresAt?: string }[] = [];
  let knowledgeVersion = 0, omittedKnowledgeCount = 0;
  let knowledgeError: string | undefined;
  try {
    const data = readKnowledge(base);
    knowledgeVersion = data.version;
    const active = data.entries.filter(entry => isActiveKnowledge(entry, now));
    const selected = active.filter(entry => entry.tags.includes("agent-context") && !entry.tags.some(tag => /secret|credential|password/i.test(tag)));
    omittedKnowledgeCount = active.length - selected.length;
    knowledge = selected.map(entry => ({
      id: entry.id, updatedAt: entry.updatedAt, title: safe(entry.title), body: safe(entry.body),
      ...(entry.sourceType ? { sourceType: entry.sourceType } : {}),
      ...(entry.sourceRef ? { sourceRef: safe(entry.sourceRef) } : {}),
      ...(entry.verified !== undefined || entry.sourceType === "agent" ? { verified: isVerifiedKnowledge(entry) } : {}),
      ...(entry.expiresAt ? { expiresAt: entry.expiresAt } : {}),
    }));
  } catch { knowledgeError = "knowledge file invalid; original preserved; do not assume missing facts"; }
  let quirks: { id: string; trigger: string; action: string }[] = [];
  let quirksVersion = 0, quirksError: string | undefined;
  try {
    const qfile = path.join(base, "data/quirks.json");
    const data = existsSync(qfile) ? quirksFileSchema.parse(JSON.parse(readFileSync(qfile, "utf8"))) : { version: 0, quirks: [] };
    quirksVersion = data.version;
    quirks = data.quirks.filter(q => !q.archived).map(q => ({ id: q.id, trigger: safe(q.trigger), action: safe(q.action) }));
  } catch { quirksError = "quirks file invalid; original preserved; unrelated work may continue"; }
  return {
    knowledgeAvailable: existsSync(path.join(base, "data/knowledge.json")) && !knowledgeError,
    knowledgeVersion, knowledge, omittedKnowledgeCount, ...(knowledgeError ? { knowledgeError } : {}),
    quirksVersion, quirks, ...(quirksError ? { quirksError } : {}),
  };
}

/** Derived, read-only Engine projection. No credentials or arbitrary profile fields. */
export function buildExecutionContext(base: string, stage: string, task: string, jobId?: string) {
  if (!STAGE_IDS.includes(stage) || !task.trim()) throw new Error("stage and task required");
  const rules = ["AGENTS.md", "docs/skill/inbox-contract.md"].map(file => ({ file, body: readFileSync(path.join(base, file), "utf8") }));
  const memory = readContextMemory(base);
  let proactiveWork: ReturnType<typeof readWorkSettings> | undefined;
  let workSettingsError: string | undefined;
  try { proactiveWork = readWorkSettings(base); } catch { workSettingsError = "work settings invalid; manual work may continue"; }
  let goals: ReturnType<typeof readGoals>["goals"] = []; let goalsError: string | undefined;
  try { goals = readGoals(base).goals.filter(g => g.status === "active").sort((a, b) => b.priority - a.priority); } catch { goalsError = "goals file is invalid; original file preserved, unrelated work may continue"; }
  const state = readTaskState(base);
  if (state.issues.length) throw new Error(`context data invalid: ${state.issues.join("; ")}`);
  const job = jobId ? state.tasks.find(t => t.jobId === jobId) : undefined;
  if (jobId && !job) throw new Error("context job not found");
  const content = {
    schemaVersion: 1, workspace: path.resolve(base), stage, task: containsSecretMaterial(task) ? "[敏感内容已省略]" : task,
    rules, ...memory,
    goals: goals.map(goal => JSON.parse(JSON.stringify(goal, (_key, value) => typeof value === "string" && containsSecretMaterial(value) ? "[敏感内容已省略]" : value))), ...(goalsError ? { goalsError } : {}), proactiveWork, ...(workSettingsError ? { workSettingsError } : {}), openAttempts: (()=>{try{return listAttempts(base).filter(a=>["recorded","uncertain","escalated"].includes(a.status)||(["confirmed","resolved-confirmed"].includes(a.status)&&!a.applicationId)).map(a=>({attemptId:a.attemptId,jobId:a.jobId,status:a.effectiveStatus,planId:a.planId,resumeVersion:a.resumeVersion,applicationId:a.applicationId}));}catch{return[]}})(), recentReceipts: (()=>{try{return listRuns(base).filter(r=>r.status==="committed"&&!["AGENT_CONTEXT_REQUESTED","AGENT_ACTIVITY"].includes(r.event)&&(()=>{const rc=readReceipt(base,r.taskId);return rc&&rc.event===r.event&&["committed","verified"].includes(rc.status);})()).slice(0,5).map(r=>({id:r.taskId,event:r.event,at:r.finishedAt}));}catch{return[]}})(), waitingJobs: state.tasks.filter(t=>t.runtime.waitingStatus).map(t=>({jobId:t.jobId,status:t.runtime.waitingStatus})), executableJobs: pendingTasks(state.tasks, Infinity, undefined, { executableOnly: true }).map(t=>t.jobId),
    ...(job ? { job: { jobId: job.jobId, businessStage: job.businessStage, resumeVersion: job.resumeVersion, waitingId: job.runtime.waitingId, activityId: job.runtime.activityId } } : {}),
    ...(stage === "apply" && jobId ? { preflight: preflightApplicationSubmitted(base, jobId) } : {}),
    requirements: ["Read the rules and context before work; report context digest in your first response.", "User approval is mandatory before applying. A context snapshot is not authorization; use Engine preflight immediately before submission.", "Publish semantic stage/progress/waiting events. Tool hooks prove execution only, never business success.", "Account method and vault references must be recorded as non-secret agent-context knowledge. Never put secret values in knowledge, prompts, hooks or Activity.", "Job goals describe user preferences for Agent judgment; a goal is not application authorization.", "Read committed Receipts and unfinished waiting items before retrying. Inbox submission alone is not completion. Unverified knowledge is a suggestion, never a confirmed personal fact. Ask only when a necessary fact is unresolved."],
  };
  const digest = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  return { ...content, digest };
}

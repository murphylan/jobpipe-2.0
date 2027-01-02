import path from "node:path";
import { readKnowledge, knowledgeMetadataSchema, type KnowledgeEntry } from "../knowledge.ts";
import { commitFiles, type EventResult, type GenericChangeSet } from "./events.ts";
import { atomicWriteFileSync } from "./storage.ts";
import { canonicalJson } from "./serialize.ts";

export function applyKnowledgeChanged(baseDir: string, cs: GenericChangeSet): EventResult {
  const p = cs.payload;
  if (!["add", "update", "archive", "reread", "delete"].includes(String(p.action))) return { ok: false, errors: ["E_SCHEMA: unknown knowledge action"] };
  if (["add", "update"].includes(String(p.action)) && (typeof p.title !== "string" || !p.title.trim() || typeof p.body !== "string" || !p.body.trim() || !Array.isArray(p.tags) || !p.tags.every(t => typeof t === "string"))) return { ok: false, errors: ["E_SCHEMA: invalid knowledge entry"] };
  if (p.action === "update" && (typeof p.id !== "string" || !p.id || typeof p.expectedUpdatedAt !== "string" || !p.expectedUpdatedAt)) return { ok: false, errors: ["E_SCHEMA: update requires id and expectedUpdatedAt"] };
  if (p.action === "archive" && (typeof p.id !== "string" || typeof p.archived !== "boolean")) return { ok: false, errors: ["E_SCHEMA: invalid archive request"] };
  if (p.taskId !== undefined && typeof p.taskId !== "string") return { ok: false, errors: ["E_SCHEMA: invalid reread taskId"] };
  const metadata = knowledgeMetadataSchema.safeParse(p);
  if ((p.action === "add" || p.action === "update") && !metadata.success) return { ok: false, errors: ["E_SCHEMA: invalid knowledge metadata"] };
  if (p.action === "delete" && (typeof p.id !== "string" || !p.id || typeof p.expectedUpdatedAt !== "string" || !p.expectedUpdatedAt || !cs.evidence?.some(e => e.kind === "user-approval" && e.text.trim()))) return { ok: false, errors: ["E_GUARD: deletion requires target, version and explicit user confirmation"] };
  const result = commitFiles(baseDir, cs.taskId, ["knowledge.json"], () => {
    const data = readKnowledge(baseDir);
    if (p.action === "add" || p.action === "update") {
      const previous = p.action === "update" ? data.entries.find(e => e.id === p.id) : undefined;
      if (p.action === "update" && (!previous || previous.archived || previous.updatedAt !== p.expectedUpdatedAt)) throw new Error("E_CONFLICT: knowledge changed or archived; reload before editing");
      const entry: KnowledgeEntry = { id: `k-${cs.taskId}`, title: (p.title as string).trim(), body: (p.body as string).trim(), tags: p.tags as string[], createdAt: cs.createdAt, updatedAt: cs.createdAt, archived: false };
      if (previous) {
        entry.sourceType = previous.sourceType;
        entry.sourceRef = previous.sourceRef;
        entry.verified = previous.verified;
        entry.expiresAt = previous.expiresAt;
      }
      if (metadata.success) Object.assign(entry, metadata.data);
      // An inference remains unverified unless the user actually confirms it.
      if (entry.sourceType === "agent" && (entry.verified === undefined || (previous?.sourceType !== "agent" && p.verified === undefined))) entry.verified = false;
      if (data.entries.some(e => e.id === entry.id)) throw new Error("E_DUPLICATE: knowledge id exists");
      if (previous) {
        entry.supersedes = previous.id;
        previous.archived = true;
        previous.archivedAt = cs.createdAt;
        previous.updatedAt = cs.createdAt;
      }
      data.entries.unshift(entry);
    } else if (p.action === "delete") {
      const index = data.entries.findIndex(e => e.id === p.id && e.updatedAt === p.expectedUpdatedAt);
      if (index < 0) throw new Error("E_CONFLICT: knowledge changed or missing; reload before deletion");
      data.entries.splice(index, 1);
    } else if (p.action === "archive") {
      const entry = data.entries.find(e => e.id === p.id);
      if (!entry) throw new Error("E_GUARD: knowledge entry not found");
      entry.archived = p.archived as boolean;
      entry.updatedAt = cs.createdAt;
      if (entry.archived) entry.archivedAt = cs.createdAt;
      else delete entry.archivedAt;
    } else {
      data.rereads.push({ at: cs.createdAt, ...(typeof p.taskId === "string" ? { taskId: p.taskId } : {}), count: data.entries.filter(e => !e.archived).length });
    }
    data.version += 1;
    data.updatedAt = cs.createdAt;
    atomicWriteFileSync(path.join(baseDir, "data", "knowledge.json"), canonicalJson(data));
  });
  return result.ok ? { ok: true, summary: `KNOWLEDGE_CHANGED ${String(p.action)}` } : result;
}

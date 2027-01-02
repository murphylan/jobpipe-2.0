import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { dataRoot } from "../data-root.ts";

export const AGENT_WORKSPACE_FILES = ["AGENTS.md", "docs/skill/inbox-contract.md", "scripts/muse-start.ts"] as const;

/** Explicit PIPELINE_DIR wins; otherwise keep the source-tree default. Never fall back to another project. */
export function resolveAgentWorkspace(scriptDir: string): string {
  const base = process.env.PIPELINE_DIR ? dataRoot() : realpathSync(path.resolve(scriptDir, ".."));
  const missing = AGENT_WORKSPACE_FILES.filter(file => !existsSync(path.join(base, file)));
  if (missing.length) throw new Error(`agent workspace ${base} is missing required rule files: ${missing.join(", ")}; refusing to run against another project`);
  return base;
}

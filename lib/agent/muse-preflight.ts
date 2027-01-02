import { realpathSync } from "node:fs";
import path from "node:path";
import { MUSE_EVENTS } from "./muse-hooks.ts";

export function pluginBinding(input: unknown, base: string): { sourceMatches: boolean; skillRegistered: boolean } {
  const p = (input ?? {}) as { valid?: boolean; active?: boolean; record?: { source?: { path?: unknown } }; plugin?: { capabilities?: { skills?: { id: string }[] } } };
  const canonical = (value: string) => { try { return realpathSync(value); } catch { return path.resolve(value); } };
  const source = p.record?.source?.path;
  const sourceMatches = typeof source === "string" && canonical(source) === canonical(path.join(base, "integrations/muse/jobpipe-observer"));
  const skillRegistered = sourceMatches && p.valid === true && p.active === true && p.plugin?.capabilities?.skills?.some(s => s.id === "jobpipe-start") === true;
  return { sourceMatches, skillRegistered };
}

export function assertMuseIntegration(input: unknown, base?: string) {
  if (!input || typeof input !== "object") throw new Error("Muse plugin inventory unavailable");
  const p = input as { valid?: boolean; active?: boolean; record?: { enabled?: boolean }; runtime_capabilities?: { candidate: { stable_id: string }; status: string }[]; capability_diagnostics?: unknown[] };
  if (!p.valid || !p.active || !p.record?.enabled || p.capability_diagnostics?.length) throw new Error("Muse plugin inactive or inventory unavailable; inspect jobpipe-observer");
  for (const event of MUSE_EVENTS) {
    if (!p.runtime_capabilities?.some(c => c.candidate.stable_id === `plugin:jobpipe-observer:hook:${event.toLowerCase()}` && c.status === "trusted_enabled"))
      throw new Error(`Muse hook ${event} not approved; install and approve jobpipe-observer before running`);
  }
  if (base !== undefined) {
    const binding = pluginBinding(input, base);
    if (!binding.sourceMatches) throw new Error("Muse plugin source is not bound to the current project; reinstall integrations/muse/jobpipe-observer from this project");
    if (!binding.skillRegistered) throw new Error("JobPipe entry Skill is not registered from the current project plugin; reinstall jobpipe-observer");
  }
}

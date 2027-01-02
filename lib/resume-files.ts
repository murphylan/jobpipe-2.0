import fs from "node:fs";
import path from "node:path";

export type ResolveResult = { ok: true; file: string } | { ok: false; reason: "invalid" | "not-found" };

/**
 * Validate a ?path= value against the data/resume-files whitelist.
 * Only a bare "<name>.pdf" filename is accepted — no traversal, no subdirs, no other extensions.
 */
export function resolveResumeFile(baseDir: string, requested: string | null): ResolveResult {
  if (
    !requested ||
    requested.includes("..") ||
    requested.includes("/") ||
    requested.includes("\\") ||
    /[\x00-\x1f:]/.test(requested) ||
    !requested.endsWith(".pdf")
  ) {
    return { ok: false, reason: "invalid" };
  }
  const dir = path.join(baseDir, "data/resume-files");
  const file = path.join(dir, path.basename(requested));
  if (!file.startsWith(dir + path.sep)) return { ok: false, reason: "invalid" };
  try {
    if (fs.lstatSync(dir).isSymbolicLink() || fs.lstatSync(path.dirname(dir)).isSymbolicLink()) return {ok:false,reason:"invalid"};
    const stat=fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || path.dirname(fs.realpathSync(file)) !== fs.realpathSync(dir)) return {ok:false,reason:"invalid"};
    return {ok:true,file};
  } catch (error) { return {ok:false,reason:(error as NodeJS.ErrnoException).code==="ENOENT"?"not-found":"invalid"}; }
}

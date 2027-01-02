import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { withEngineLock } from "./engine/lock.ts";
import { validateDataDir } from "./engine/validate.ts";
import { atomicWriteFileSync } from "./engine/storage.ts";
import { runtimeStatus } from "./engine/runtime.ts";
import { containsSecretMaterial } from "./secret-material.ts";
import { readState, writeState } from "./engine/state.ts";

const files = new Set(["jobs.json","applications.json","resume-versions.json","resumes.json","profile.json","quirks.json","skill.json","daily.json","daily-targets.json","knowledge.json","activity.json","waiting.json","plans.json","checkpoints.json","attempts.json","changelog.json","goals.json","authorizations.json","mail-tracking.json","work-settings.json","company-profile.json","mirror/ledger.csv","engine/state.json"]);
const dirs = ["resume-files","receipts","runs","processed","rejected","agent-contexts","inbox","inbox/decisions","inbox/evidence"];
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
type Entry = { path: string; sha256: string };
function safePath(p: string): boolean {
  if (files.has(p)) return true;
  const slash = p.lastIndexOf("/"), parent = p.slice(0,slash), name = p.slice(slash+1);
  return dirs.includes(parent) && !!name && !name.startsWith(".") && !name.includes("..") && !/[\\:\x00-\x1f]/.test(name) &&
    (parent === "resume-files" || parent === "inbox/evidence" ? /\.pdf$/i.test(name) : parent === "receipts" ? /\.(json|md)$/.test(name) : /\.json$/.test(name));
}
function inside(root: string, rel: string): string {
  if (!safePath(rel)) throw new Error("unsafe backup path");
  const full = path.join(root,...rel.split("/"));
  let cur = root;
  for (const part of rel.split("/")) {
    cur=path.join(cur,part);
    if (fs.lstatSync(cur).isSymbolicLink()) throw new Error("symbolic links are not portable data");
  }
  if (!fs.lstatSync(full).isFile()) throw new Error("backup entry is not a regular file");
  return full;
}
function list(root: string): string[] {
  if (fs.lstatSync(root).isSymbolicLink()) throw new Error("unsafe data directory");
  const names = [...files].filter(p=>fs.existsSync(path.join(root,p)));
  for (const dir of dirs) {
    const full=path.join(root,dir);
    if (!fs.existsSync(full)) continue;
    if (fs.lstatSync(full).isSymbolicLink() || !fs.lstatSync(full).isDirectory()) throw new Error("unsafe backup directory");
    for (const name of fs.readdirSync(full)) {
      const rel=dir+"/"+name;
      if (safePath(rel)) names.push(rel);
    }
  }
  return [...new Set(names)].sort();
}
function requireCore(entries: string[]) {
  for (const name of ["jobs.json","applications.json","mirror/ledger.csv"]) if (!entries.includes(name)) throw new Error("backup is missing core data");
}
function check(base: string) {
  const result=validateDataDir(base);
  if (result.errors.length) throw new Error("business data validation failed; originals retained");
}
function noJournal(base: string) {
  const j=path.join(base,"data",".journal");
  if (fs.existsSync(j)&&fs.readdirSync(j).length) throw new Error("recover unfinished transactions before backup");
}
function copy(root: string, target: string, rel: string): Entry {
  const bytes=fs.readFileSync(inside(root,rel));
  if (!rel.endsWith(".pdf") && containsSecretMaterial(bytes.toString("utf8"))) throw new Error("possible credential material in portable data; remove it before export");
  atomicWriteFileSync(path.join(target,...rel.split("/")),bytes);
  return {path:rel,sha256:hash(bytes)};
}
function nonNested(base: string, target: string): string {
  const resolved=path.join(fs.realpathSync(path.dirname(path.resolve(target))),path.basename(target));
  const relative=path.relative(fs.realpathSync(base),resolved);
  if (!relative || (!relative.startsWith(".."+path.sep)&&relative!==".."&&!path.isAbsolute(relative))) throw new Error("backup destination must be outside the workspace");
  return resolved;
}
export async function backupWorkspace(base: string, destination: string) {
  if ((await runtimeStatus(base)).state!=="Stopped") throw new Error("stop JobPipe and its Agent before backup");
  const dest=nonNested(base,destination);
  return withEngineLock(base,()=>{
    noJournal(base); check(base);
    const root=path.join(base,"data"), paths=list(root);
    requireCore(paths);
    fs.mkdirSync(dest,{mode:0o700});
    try {
      const target=path.join(dest,"data");fs.mkdirSync(target,{mode:0o700});
      const entries=paths.map(p=>copy(root,target,p));
      if (JSON.stringify(paths)!==JSON.stringify(list(root))||entries.some(entry=>hash(fs.readFileSync(inside(root,entry.path)))!==entry.sha256)) throw new Error("source changed during backup; stop Agent and retry");
      atomicWriteFileSync(path.join(dest,"manifest.json"),JSON.stringify({format:1,createdAt:new Date().toISOString(),entries},null,2)+"\n");
      return {files:entries.length};
    } catch (error) { fs.rmSync(dest,{recursive:true,force:true}); throw error; }
  });
}
export async function restoreWorkspace(base: string, source: string) {
  // No existing workspace is replaced, even if it appears empty.
  if (fs.existsSync(path.join(base,"data"))) throw new Error("restore requires a fresh workspace without a data directory; original retained");
  if ((await runtimeStatus(base)).state!=="Stopped") throw new Error("stop JobPipe before restore");
  const sourceRoot=path.resolve(source), root=path.join(sourceRoot,"data");
  if (fs.lstatSync(sourceRoot).isSymbolicLink() || fs.lstatSync(root).isSymbolicLink() || !fs.lstatSync(path.join(sourceRoot,"manifest.json")).isFile() || fs.lstatSync(path.join(sourceRoot,"manifest.json")).isSymbolicLink()) throw new Error("unsafe backup source");
  const manifest=JSON.parse(fs.readFileSync(path.join(sourceRoot,"manifest.json"),"utf8")) as {format:number;entries:Entry[]};
  if (manifest.format!==1||!Array.isArray(manifest.entries)||manifest.entries.some(e=>!e||typeof e.path!=="string"||!safePath(e.path)||typeof e.sha256!=="string"||!/^[a-f0-9]{64}$/.test(e.sha256))) throw new Error("invalid backup manifest");
  const paths=manifest.entries.map(e=>e.path);
  if (new Set(paths).size!==paths.length||JSON.stringify([...paths].sort())!==JSON.stringify(list(root))) throw new Error("backup file list mismatch");
  requireCore(paths);
  const stage=fs.mkdtempSync(path.join(base,".jobpipe-restore-"));
  try {
    const target=path.join(stage,"data");fs.mkdirSync(target,{mode:0o700});
    for (const entry of manifest.entries) {
      if (copy(root,target,entry.path).sha256!==entry.sha256) throw new Error("backup integrity check failed");
    }
    check(stage);
    const prior=readState(stage);
    if(prior) writeState(stage,prior.lastTaskId,{paths:["muse-settings.json","muse-live.json"]});
    const git=spawnSync("git",["init","-b","main",target],{encoding:"utf8"});
    if (git.status!==0) throw new Error("private Git initialization failed");
    if (fs.existsSync(path.join(base,"data"))) throw new Error("target changed; refusing to replace");
    fs.renameSync(target,path.join(base,"data"));
    return {files:paths.length};
  } finally {fs.rmSync(stage,{recursive:true,force:true});}
}
export async function diagnosticSummary(base: string) {
  const validation=validateDataDir(base);
  const runtime=await runtimeStatus(base);
  // Explicit projection: do not include paths, raw errors, PIDs, receipt bodies or logs.
  return {format:1,node:process.versions.node,platform:process.platform,arch:process.arch,state:runtime.state,heartbeat:runtime.heartbeat,validation:{errors:validation.errors.length,warnings:validation.warnings.length,knownDrift:validation.knownDrift.length}};
}

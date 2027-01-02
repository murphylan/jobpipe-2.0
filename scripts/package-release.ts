import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { publicationFindings } from "../lib/publication-privacy.ts";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const output=process.argv[2];
if(!output) throw new Error("Usage: node scripts/package-release.ts NEW_OUTPUT_DIRECTORY");
const out=path.resolve(output);
if(fs.existsSync(out)) throw new Error("Output directory already exists; use a new directory");
if(!["win32","darwin"].includes(process.platform)) throw new Error("Build on the target Windows or macOS platform");
if(fs.existsSync(path.join(root,"data"))) throw new Error("Use a fresh checkout without a user data directory");
const commit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const dirty=execFileSync("git",["status","--porcelain"],{cwd:root,encoding:"utf8"}).trim();
if(dirty) throw new Error("Build from a clean committed checkout");
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
const osName=process.platform==="win32"?"windows":"macos";
const name="JobPipe-2.0-"+osName+"-"+process.arch;
const stage=fs.mkdtempSync(path.join(os.tmpdir(),"jobpipe-release-"));
const bundle=path.join(stage,name);
const allowedRoot=new Set(["AGENTS.md","LICENSE","THIRD_PARTY_NOTICES.md","README.md","SECURITY.md","package.json","package-lock.json","vite.config.ts","tsconfig.json","next-env.d.ts","middleware.ts"]);
const allowedPrefix=["app/","components/","lib/","docs/","integrations/","scripts/","public/"];
let count=0;
try {
  fs.mkdirSync(bundle);
  const tracked=execFileSync("git",["ls-files","-z"],{cwd:root,encoding:"utf8"}).split("\0").filter(Boolean);
  for(const file of tracked) {
    if(!allowedRoot.has(file)&&!allowedPrefix.some(p=>file.startsWith(p))) continue;
    if(/(?:\.test\.tsx?$|\.acceptance\.ts$|^docs\/(?:archive|reports)\/|^scripts\/package-release\.ts$|^scripts\/verify-release\.ts$)/.test(file)) continue;
    const source=path.join(root,file);
    if(!fs.lstatSync(source).isFile()||fs.lstatSync(source).isSymbolicLink()) throw new Error("Invalid source artifact");
    if(publicationFindings(file,fs.readFileSync(source,"utf8")).length) throw new Error("Source privacy check failed: "+file);
    const target=path.join(bundle,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target);count++;
  }
  for(const dir of ["dist","node_modules"]) {
    const from=path.join(root,dir);
    if(!fs.existsSync(from)) throw new Error("Run npm ci and npm run build first");
    fs.cpSync(from,path.join(bundle,dir),{recursive:true,verbatimSymlinks:true});
  }
  const runtime=path.join(bundle,"runtime");fs.mkdirSync(runtime);
  const binary=path.join(runtime,process.platform==="win32"?"node.exe":"node");
  fs.copyFileSync(process.execPath,binary);
  if(process.platform!=="win32")fs.chmodSync(binary,0o755);
  const candidates=[path.join(path.dirname(process.execPath),"LICENSE"),path.join(path.dirname(process.execPath),"../LICENSE")];
  const license=candidates.find(p=>fs.existsSync(p));
  if(!license) throw new Error("Node distribution license unavailable; use official Node distribution");
  fs.copyFileSync(license,path.join(runtime,"NODE-LICENSE.txt"));
  const launchers=path.join(root,"delivery",osName);
  for(const file of fs.readdirSync(launchers)) {
    const target=path.join(bundle,file);
    fs.copyFileSync(path.join(launchers,file),target);
    if(process.platform!=="win32")fs.chmodSync(target,0o755);
  }
  fs.writeFileSync(path.join(bundle,"release.json"),JSON.stringify({product:"JobPipe 2.0",version:"2.0.0-rc.1",packageVersion:pkg.version,source:commit,platform:process.platform,arch:process.arch,node:process.versions.node,sourceFiles:count,git:"external runtime dependency",signed:false},null,2)+"\n");
  if(fs.existsSync(path.join(bundle,"data"))) throw new Error("Private data not allowed");
  fs.mkdirSync(out,{recursive:false});
  const archive=path.join(out,name+".zip");
  execFileSync("tar",["-a","-cf",archive,"-C",stage,name],{stdio:"inherit"});
  const digest=createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
  fs.writeFileSync(archive+".sha256",digest+"  "+path.basename(archive)+"\n");
  console.log("Built "+path.basename(archive)+" (unsigned release candidate) SHA-256 "+digest);
} finally {fs.rmSync(stage,{recursive:true,force:true});}

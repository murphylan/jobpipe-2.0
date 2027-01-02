import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { initializeWorkspace } from "./engine/initialize.ts";

export function prepareLaunch(base:string): "initialized"|"existing" {
  const [major,minor]=process.versions.node.split(".").map(Number);
  if (!(major===22&&minor>=18)&&major<24) throw new Error("JobPipe requires Node.js 22.18 or 24+; use the bundled runtime.");
  const git=spawnSync("git",["--version"],{encoding:"utf8",timeout:10000});
  if(git.status!==0) throw new Error("Git runtime not found. Install the official Git package from https://git-scm.com/downloads, then reopen JobPipe.");
  const data=path.join(base,"data");
  if(fs.existsSync(data)&&fs.readdirSync(data).length) {
    if(!fs.existsSync(path.join(data,"jobs.json"))) throw new Error("Existing data directory is not initialized; no files changed. Check backup and restore.");
    return "existing";
  }
  initializeWorkspace(base);
  return "initialized";
}

/** Only open the verified loopback URL; browser failure does not interrupt the Engine. */
export function openWorkbench(url:string) {
  const parsed=new URL(url);
  if(parsed.protocol!=="http:"||parsed.hostname!=="127.0.0.1"||parsed.pathname!=="/"||parsed.search||parsed.hash) throw new Error("invalid local workbench URL");
  const command=process.platform==="win32"?"rundll32.exe":process.platform==="darwin"?"open":"xdg-open";
  const args=process.platform==="win32"?["url.dll,FileProtocolHandler",url]:[url];
  const child=spawn(command,args,{stdio:"ignore",shell:false,detached:true});
  child.once("error",()=>console.log("Open this address in your browser: "+url));
  child.unref();
}

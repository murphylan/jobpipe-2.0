#!/usr/bin/env node
import { dataRoot } from "../lib/data-root.ts";
import { runtimeStatus, startRuntime, stopRuntime } from "../lib/engine/runtime.ts";
import { backupWorkspace, restoreWorkspace, diagnosticSummary } from "../lib/workspace-backup.ts";
import { prepareLaunch, openWorkbench } from "../lib/delivery.ts";
import { createInterface } from "node:readline/promises";

const command = process.argv[2];
const base = dataRoot();
try {
  if (command === "launch") {
    const current=await runtimeStatus(base);
    if(current.state==="Running") {
      console.log(`JobPipe already running at ${current.url}`);
      if(process.argv.includes("--open")) openWorkbench(current.url);
    } else {
      if(current.state!=="Stopped") throw new Error(`JobPipe ${current.state}: ${current.detail}`);
      prepareLaunch(base);
      const handle=await startRuntime(base);
      if(handle.ready) {
        console.log(`JobPipe running at ${handle.url}`);
        if(process.argv.includes("--open")) openWorkbench(handle.url);
      } else console.log("JobPipe start cancelled before ready.");
      await handle.stopped;
      console.log("JobPipe stopped.");
    }
  } else if (command === "start") {
    const handle = await startRuntime(base);
    console.log(handle.ready ? `JobPipe running at ${handle.url} (instance ${handle.instanceId}). Ctrl+C or 'npm run jobpipe -- stop' stops it.` : "JobPipe start cancelled before ready.");
    await handle.stopped;
    console.log("JobPipe stopped.");
  } else if (command === "stop") {
    const status = await stopRuntime(base);
    console.log(`JobPipe ${status.state}: ${status.detail}`);
    if (status.state !== "Stopped") process.exitCode = 1;
  } else if (command === "status") {
    const status = await runtimeStatus(base);
    console.log(`JobPipe ${status.state} url=${status.url} pid=${status.pid ?? "-"} webPid=${status.webPid ?? "-"} heartbeat=${status.heartbeat} (${status.detail})`);
  } else if (command === "backup" || command === "restore") {
    let target=process.argv[3];
    if(target==="--prompt") {
      const prompt=createInterface({input:process.stdin,output:process.stdout});
      try {target=(await prompt.question(command==="backup"?"New backup directory (outside JobPipe): ":"Existing portable backup directory: ")).trim().replace(/^"(.*)"$/,"$1");}
      finally {prompt.close();}
    }
    if (!target) throw new Error("Specify a new backup directory or existing backup source");
    const result=command === "backup" ? await backupWorkspace(base,target) : await restoreWorkspace(base,target);
    console.log(`${command} complete: ${result.files} files; original source retained`);
  } else if (command === "diagnostics") {
    console.log(JSON.stringify(await diagnosticSummary(base),null,2));
  } else {
    console.error("Usage: npm run jobpipe -- <launch [--open]|start|stop|status|backup DIR|restore DIR|diagnostics>");
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

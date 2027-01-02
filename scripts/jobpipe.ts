#!/usr/bin/env node
import { dataRoot } from "../lib/data-root.ts";
import { runtimeStatus, startRuntime, stopRuntime } from "../lib/engine/runtime.ts";

const command = process.argv[2];
const base = dataRoot();
try {
  if (command === "start") {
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
  } else {
    console.error("Usage: npm run jobpipe -- <start|stop|status>");
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

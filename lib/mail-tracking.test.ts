import {describe,it,expect} from "vitest";import {readMailTracking} from "./mail-tracking.ts";describe("mail",()=>{it("unconfigured",()=>{expect(readMailTracking("/tmp/nope-jp").records).toEqual([])});});

import { afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { GET,POST } from "../app/api/settings/mail/route";
import { getConsoleToken } from "./console-protection";
import { processInboxOnce } from "./engine/daemon";
import { readReceipt } from "./engine/receipt";
const tempRoots:string[]=[];
const previousDir=process.env.PIPELINE_DIR;
afterEach(()=>{ if(previousDir===undefined)delete process.env.PIPELINE_DIR;else process.env.PIPELINE_DIR=previousDir; tempRoots.splice(0).forEach(p=>rmSync(p,{recursive:true,force:true})); });
it("mail configuration is queued, confirmed by Receipt and read back; invalid requests cannot change configuration",async()=>{
 const base=mkdtempSync(path.join(tmpdir(),"jobpipe-mail-settings-"));tempRoots.push(base);mkdirSync(path.join(base,"data/inbox"),{recursive:true});process.env.PIPELINE_DIR=base;
 const token=getConsoleToken(base);
 const request=(account:string,authorized=true)=>new Request("http://localhost/api/settings/mail",{method:"POST",headers:{host:"localhost",origin:"http://localhost",...(authorized?{"x-console-token":token}:{})},body:JSON.stringify({account,provider:"gmail"})});
 const read=async()=>{const r=await GET(new Request("http://localhost/api/settings/mail",{headers:{host:"localhost"}}));expect(r.status).toBe(200);return await r.json();};
 expect((await POST(request("fictional@example.test",false))).status).toBe(403);
 expect((await POST(request("not-an-email"))).status).toBe(400);
 const save=async(account:string)=>{
  const before=await read();const response=await POST(request(account));expect(response.status).toBe(202);const {taskId}=await response.json();
  expect((await read()).account).toBe(before.account);
  expect(processInboxOnce(base,{nowMs:Date.now()+2000})[0].outcome).toBe("committed");
  expect(readReceipt(base,taskId)?.status).toBe("committed");
  expect((await read()).account).toBe(account || null);
 };
 await save("fictional@example.test");await save("other@example.test");await save("");
 expect(existsSync(path.join(base,"data/mail-tracking.json"))).toBe(true);
});

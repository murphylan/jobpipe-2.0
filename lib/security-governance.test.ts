import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { GET as token } from "../app/api/console-token/route";
import { POST as knowledge } from "../app/api/knowledge/route";
import { POST as archive } from "../app/api/knowledge/archive/route";
import { POST as waiting } from "../app/api/waiting/route";
import { POST as deletion } from "../app/api/deletions/route";
import { getConsoleToken } from "./console-protection";
import { resolveResumeFile } from "./resume-files";
import { readContextMemory } from "./engine/execution-context";
import { publicationFindings } from "./publication-privacy";
import { backupData } from "./backup";
import { backupWorkspace, restoreWorkspace, diagnosticSummary } from "./workspace-backup";
import { initializeWorkspace } from "./engine/initialize";
import { publishEvent } from "./agent/publish";
import { processInboxOnce } from "./engine/daemon";
import { readReceipt } from "./engine/receipt";
const roots:string[]=[];
function temp(){const p=fs.mkdtempSync(path.join(tmpdir(),"jobpipe privacy 中文 "));roots.push(p);return p;}
afterEach(()=>{vi.unstubAllEnvs();for(const p of roots.splice(0))fs.rmSync(p,{recursive:true,force:true});});
it("rejects unauthorized and cross-site console writes before any event is published",async()=>{
 const base=temp();vi.stubEnv("PIPELINE_DIR",base);vi.stubEnv("CONSOLE_TOKEN","test-local-token");
 const request=(headers:Record<string,string>,body:unknown={title:"Fictional",body:"Fact"})=>new Request("http://localhost/api/knowledge",{method:"POST",headers:{host:"localhost",...headers},body:JSON.stringify(body)});
 for (const handler of [knowledge,archive,waiting,deletion]) {
   expect((await handler(request({}))).status).toBe(403);
   expect((await handler(request({"x-console-token":"wrong"}))).status).toBe(403);
   expect((await handler(request({"x-console-token":"test-local-token",origin:"http://example.test"}))).status).toBe(403);
 }
 expect(fs.existsSync(path.join(base,"data","inbox"))).toBe(false);
 expect((await token(new Request("http://localhost/api/console-token",{headers:{host:"localhost","sec-fetch-site":"cross-site"}}))).status).toBe(403);
 expect((await knowledge(request({"x-console-token":"test-local-token"}))).status).toBe(202);
 expect(fs.readdirSync(path.join(base,"data/inbox"))).toHaveLength(1);
});
it("rejects non-regular PDF paths and linked directories without reading the target",()=>{
 const base=temp(),outside=temp(),dir=path.join(base,"data","resume-files");fs.mkdirSync(dir,{recursive:true});
 fs.mkdirSync(path.join(dir,"directory.pdf"));
 expect(resolveResumeFile(base,"directory.pdf").ok).toBe(false);
 fs.writeFileSync(path.join(outside,"private.pdf"),"%PDF-1.4");
 fs.rmSync(dir,{recursive:true});
 fs.symlinkSync(outside,dir,process.platform==="win32"?"junction":"dir");
 expect(resolveResumeFile(base,"private.pdf").ok).toBe(false);
});
it("filters explicit credential material from context memory, not normal preferences",()=>{
 const base=temp();fs.mkdirSync(path.join(base,"data"));
 const credential=["Bearer","fictional-token-value"].join(" ");
 const item=(id:string,body:string)=>({id,title:id,body,tags:["agent-context"],createdAt:"2027-01-01T00:00:00Z",updatedAt:"2027-01-01T00:00:00Z",archived:false});
 fs.writeFileSync(path.join(base,"data/knowledge.json"),JSON.stringify({version:1,updatedAt:"",entries:[item("private",credential),item("preference","Remote preferred")],rereads:[]}));
 const memory=JSON.stringify(readContextMemory(base));expect(memory).not.toContain(credential);expect(memory).toContain("Remote preferred");
 const windows=["C:","Users","fixture","private"].join("\\");
 expect(publicationFindings("fixture.ts",windows).map(x=>x.rule)).toContain("absolute-user-path");
});
it("transaction backups omit the console token",()=>{
 const base=temp();fs.mkdirSync(path.join(base,"data"));fs.writeFileSync(path.join(base,"data/jobs.json"),"{}");getConsoleToken(base);
 expect(fs.readdirSync(backupData(base))).toHaveLength(1);
});
it("portable backup preserves business proof and PDF, excludes local credentials, never overwrites existing data",async()=>{
 const base=temp(),container=temp(),destination=path.join(container,"portable"),target=temp(),failed=temp();
 initializeWorkspace(base);
 publishEvent(base,{taskId:"backup-fixture",event:"DISCOVERED",payload:{job:{id:"backup-job",company:"Fictional backup company",role:"Engineer",channel:"Example",location:"Remote",remote:"remote",salaryPosted:null,salaryAnswer:null,matchPoints:[],redFlags:[],conclusion:"pending"}}});
 expect(processInboxOnce(base,{nowMs:Date.now()+2000})[0].outcome).toBe("committed");
 fs.writeFileSync(path.join(base,"data/resume-files","test.pdf"),"%PDF-1.4 fictional");getConsoleToken(base);
 const before=fs.readFileSync(path.join(base,"data/jobs.json"));
 await backupWorkspace(base,destination);
 expect(fs.existsSync(path.join(destination,"data/.console-token"))).toBe(false);expect(fs.existsSync(path.join(destination,"data/.git"))).toBe(false);
 await restoreWorkspace(target,destination);
 expect(fs.readFileSync(path.join(target,"data/jobs.json"))).toEqual(before);
 expect(fs.readFileSync(path.join(target,"data/resume-files/test.pdf"),"utf8")).toBe("%PDF-1.4 fictional");
 expect(readReceipt(target,"backup-fixture")?.status).toBe("committed");
 expect(fs.readFileSync(path.join(base,"data/jobs.json"))).toEqual(before);
 await expect(restoreWorkspace(target,destination)).rejects.toThrow("fresh workspace");
 const diagnosis=JSON.stringify(await diagnosticSummary(target));expect(diagnosis).not.toContain("Fictional backup company");expect(diagnosis).not.toContain(target);
 fs.appendFileSync(path.join(destination,"data/jobs.json")," ");
 await expect(restoreWorkspace(failed,destination)).rejects.toThrow("integrity");expect(fs.existsSync(path.join(failed,"data"))).toBe(false);
},30000);

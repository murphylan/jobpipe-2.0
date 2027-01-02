import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { afterEach, expect,it } from "vitest";
import { prepareLaunch } from "./delivery";
const dirs:string[]=[];
afterEach(()=>dirs.splice(0).forEach(d=>fs.rmSync(d,{recursive:true,force:true})));
function temp(){const d=fs.mkdtempSync(path.join(os.tmpdir(),"jobpipe first run 中文 "));dirs.push(d);return d;}
it("initializes only a fresh workspace and does not rewrite existing jobs",()=>{
 const base=temp();
 expect(prepareLaunch(base)).toBe("initialized");
 const file=path.join(base,"data/jobs.json"),before=fs.readFileSync(file);
 expect(prepareLaunch(base)).toBe("existing");
 expect(fs.readFileSync(file)).toEqual(before);
});
it("refuses to initialize an unfamiliar nonempty data directory",()=>{
 const base=temp();fs.mkdirSync(path.join(base,"data"));fs.writeFileSync(path.join(base,"data/keep.txt"),"keep");
 expect(()=>prepareLaunch(base)).toThrow("no files changed");
 expect(fs.readFileSync(path.join(base,"data/keep.txt"),"utf8")).toBe("keep");
 expect(fs.existsSync(path.join(base,"data/jobs.json"))).toBe(false);
});

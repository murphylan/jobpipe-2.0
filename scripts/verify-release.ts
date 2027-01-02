import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { spawn,spawnSync,execFileSync } from "node:child_process";

const dir=path.resolve(process.argv[2]);
const archives=fs.readdirSync(dir).filter(name=>name.endsWith(".zip"));
if(archives.length!==1) throw new Error("Expected one platform archive");
const archive=path.join(dir,archives[0]),expected=fs.readFileSync(archive+".sha256","utf8").split(/\s/)[0];
if(createHash("sha256").update(fs.readFileSync(archive)).digest("hex")!==expected) throw new Error("Archive checksum mismatch");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"jobpipe extract 中文 "));
let child:ReturnType<typeof spawn>|undefined;
try {
 execFileSync("tar",["-xf",archive,"-C",temp],{stdio:"inherit"});
 const base=path.join(temp,archives[0].slice(0,-4));
 if(fs.existsSync(path.join(base,"data")))throw new Error("Release includes data directory");
 const release=JSON.parse(fs.readFileSync(path.join(base,"release.json"),"utf8"));
 if(release.platform!==process.platform||release.arch!==process.arch)throw new Error("Incorrect platform package");
 const node=path.join(base,"runtime",process.platform==="win32"?"node.exe":"node");
 const script=path.join(base,"scripts/jobpipe.ts");
 const port=24000+Math.floor(Math.random()*12000);
 const env={...process.env,PIPELINE_DIR:base,JOBPIPE_WEB_PORT:String(port),PATH:path.join(base,"runtime")+path.delimiter+process.env.PATH};
 const url="http://127.0.0.1:"+port;
 child=spawn(node,[script,"launch"],{cwd:base,env,stdio:["ignore","pipe","pipe"],shell:false});
 let logs="";child.stdout?.on("data",d=>{logs+=d;});child.stderr?.on("data",d=>{logs+=d;});
 let ready=false;
 for(let i=0;i<120;i++){
   if(child.exitCode!==null)throw new Error("Packaged launcher exited: "+logs.slice(-1000));
   try{const response=await fetch(url+"/api/pipeline");if(response.ok&&(await response.json()).jobs){ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,500));
 }
 if(!ready)throw new Error("Packaged Web did not become ready: "+logs.slice(-1000));
 const status=spawnSync(node,[script,"status"],{cwd:base,env,encoding:"utf8"});
 if(status.status!==0||!status.stdout.includes("Running"))throw new Error("Packaged status not Running");
 const exited=new Promise<void>(resolve=>child!.once("exit",()=>resolve()));
 const stop=spawnSync(node,[script,"stop"],{cwd:base,env,encoding:"utf8",timeout:30000});
 if(stop.status!==0||!stop.stdout.includes("Stopped"))throw new Error("Packaged stop failed");
 let timer:ReturnType<typeof setTimeout>|undefined;try{await Promise.race([exited,new Promise<void>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Packaged launcher did not exit")),5000);})]);}finally{clearTimeout(timer);}
 if(fs.existsSync(path.join(base,"data/.engine.lock")))throw new Error("Packaged lock remains");
 console.log("Extracted platform archive: bundled Node, initialized workspace, production HTTP, status, stop passed");
}finally{
 if(child&&child.exitCode===null&&child.signalCode===null)child.kill();
 fs.rmSync(temp,{recursive:true,force:true});
}

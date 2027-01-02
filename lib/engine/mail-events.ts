import path from "node:path";
import {readFileSync} from "node:fs";
import {readMailTracking,mailChangeSchema,mailKey,type MailRecord} from "../mail-tracking.ts";
import {commitFiles,type EventResult,type GenericChangeSet} from "./events.ts";
import {atomicWriteFileSync} from "./storage.ts";
import {canonicalJson} from "./serialize.ts";
import {readReceipt} from "./receipt.ts";
import {isSafeTaskId,eventHash} from "./envelope.ts";
function verifyBusinessReceipt(base:string,r:MailRecord) {
  if(!isSafeTaskId(r.receiptRef))throw new Error("E_MAIL_RECEIPT: missing reference");
  const receipt=readReceipt(base,r.receiptRef);
  if(!receipt||!["committed","verified"].includes(receipt.status)||!["APPLICATION_SUBMITTED","FOLLOWUP_RECEIVED"].includes(receipt.event))throw new Error("E_MAIL_RECEIPT: business receipt not committed");
  const source=JSON.parse(readFileSync(path.join(base,"data","processed",r.receiptRef+".json"),"utf8"));
  if(source.event!==receipt.event||source.taskId!==r.receiptRef||(receipt.inputHash&&receipt.inputHash!==eventHash(source)))throw new Error("E_MAIL_RECEIPT: identity mismatch");
  if(receipt.event==="APPLICATION_SUBMITTED" ? !r.jobId||source.payload?.jobId!==r.jobId : !r.ledgerRowId||String(source.payload?.ledgerRowId)!==r.ledgerRowId)throw new Error("E_MAIL_RECEIPT: job/ledger mismatch");
}
export function applyMailTrackingChanged(baseDir:string,cs:GenericChangeSet):EventResult {
  const parsed=mailChangeSchema.safeParse(cs.payload);
  if(!parsed.success)return {ok:false,errors:["E_SCHEMA: invalid mail tracking change"]};
  const p=parsed.data;
  const result=commitFiles(baseDir,cs.taskId,["mail-tracking.json"],()=>{
    const d=readMailTracking(baseDir);
    if(p.action==="configure"){
      const account=p.account||null,provider=account?p.provider:null;
      if(account!==d.account||provider!==d.provider)d.lastCheckedAt=null;
      d.account=account;d.provider=provider;
    }else if(p.action==="checked"){
      if(p.account!==d.account||p.provider!==d.provider)throw new Error("E_MAIL_ACCOUNT: mailbox mismatch");
      d.lastCheckedAt=p.lastCheckedAt;
    }else{
      const r=p.record;
      if(r.account!==d.account||r.provider!==d.provider)throw new Error("E_MAIL_ACCOUNT: mailbox mismatch");
      const i=d.records.findIndex(x=>mailKey(x)===mailKey(r));
      const prior=i<0?undefined:d.records[i];
      if(prior&&(prior.status==="processed"||prior.status==="ignored")&&r.status==="pending")return;
      const next={...prior,...r};
      if(next.status==="processed")verifyBusinessReceipt(baseDir,next);
      if(i<0)d.records.push(next);else d.records[i]=next;
    }
    d.version++;
    atomicWriteFileSync(path.join(baseDir,"data","mail-tracking.json"),canonicalJson(d));
  });
  return result.ok?{ok:true,summary:"MAIL_TRACKING_CHANGED"}:result;
}

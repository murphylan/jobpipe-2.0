import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
const provider = z.string().trim().min(1).max(80).transform(s => s.toLowerCase());
const account = z.string().trim().min(1).max(320).transform(s => s.toLowerCase());
const time = z.string().refine(s => Number.isFinite(Date.parse(s)));
export const mailRecordSchema = z.object({
  provider, account, messageId: z.string().min(1).max(1024), at: time,
  category: z.string().min(1).max(80), jobId: z.string().optional(),
  ledgerRowId: z.string().optional(), receiptRef: z.string().optional(),
  status: z.enum(["pending", "processed", "ignored"]),
});
export type MailRecord = z.infer<typeof mailRecordSchema>;
const fileSchema = z.object({version:z.number().int().nonnegative(),account:account.nullable(),provider:provider.nullable(),lastCheckedAt:time.nullable(),records:z.array(mailRecordSchema)});
export type MailTracking = z.infer<typeof fileSchema>;
export const mailChangeSchema = z.discriminatedUnion("action", [
  z.object({action:z.literal("configure"),account:z.string().trim().max(320).refine(s=>s===""||z.string().email().safeParse(s).success).transform(s=>s.toLowerCase()),provider:provider.default("gmail")}),
  z.object({action:z.literal("checked"),account,provider,lastCheckedAt:time}),
  z.object({action:z.literal("record"),record:mailRecordSchema}),
]);
export function mailKey(r: Pick<MailRecord,"provider"|"account"|"messageId">) { return JSON.stringify([r.provider,r.account,r.messageId]); }
export function readMailTracking(base:string):MailTracking {
  const f=path.join(base,"data","mail-tracking.json");
  if(!existsSync(f))return {version:0,account:null,provider:null,lastCheckedAt:null,records:[]};
  return fileSchema.parse(JSON.parse(readFileSync(f,"utf8")));
}

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { processInboxOnce } from "./daemon";
import { applyDiscovered, applyFollowupReceived, type GenericChangeSet } from "./events";
import { derive, parseLedger, OFFER_DECISION_ACTION } from "../ledger";
import { publishEvent } from "../agent/publish";
import { readMailTracking } from "../mail-tracking";

const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

const TODAY = "2026-10-31";
const HEADER = "id,date_submitted,company,role,req_url,channel,score,role_family,resume_version,employment_type,submission_status,evidence,stage,last_contact_date,recruiter,next_action,next_action_date,jd_snapshot_path,notes";

function fixture(): string {
  const base = mkdtempSync(path.join(tmpdir(), "engine-events-"));
  temps.push(base);
  mkdirSync(path.join(base, "data", "mirror"), { recursive: true });
  mkdirSync(path.join(base, "data", "inbox"), { recursive: true });
  const job = {
    id: "test-job", company: "Test Co", role: "Full Stack Developer", channel: "LinkedIn",
    location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null,
    matchPoints: [], redFlags: [], conclusion: "apply", status: "applied", jdKind: "full", url: "https://example.com/job",
  };
  writeFileSync(path.join(base, "data", "jobs.json"), JSON.stringify({ jobs: [job], version: 3, updatedAt: "2026-10-31T00:00:00Z" }));
  writeFileSync(path.join(base, "data", "applications.json"), JSON.stringify({
    applications: [{ id: `${TODAY}-test-job`, jobId: "test-job", ledgerRowId: "6", resumeVersion: "v20261031-base", source: "LinkedIn", collectedAt: "2026-10-31T20:00:00Z", appliedAt: "2026-10-31T20:00:00Z", employerConfirmed: true, stage: "applied", nextAction: "等回复 · 7 天后跟进", nextActionDue: "2026-11-07", interviewAt: null, notes: "", version: 1, updatedAt: "2026-10-31T20:00:00Z" }],
    version: 2, updatedAt: "2026-10-31T00:00:00Z",
  }));
  writeFileSync(path.join(base, "data", "mirror", "ledger.csv"), `${HEADER}\n6,${TODAY},Test Co,Full Stack Developer,https://example.com/job,LinkedIn,,LinkedIn,v20261031-base,,confirmed,Greenhouse confirmation email,applied,${TODAY},,等回复 · 7 天后跟进,2026-11-07,,\n`);
  writeFileSync(path.join(base, "data", "daily.json"), JSON.stringify({ days: { [TODAY]: { discovery: 0, screening: 0, tailoring: 0, review: 0, apply: 1 } }, version: 1, updatedAt: "2026-10-31T00:00:00Z" }));
  writeFileSync(path.join(base, "data", "changelog.json"), JSON.stringify({ entries: [], version: 1, updatedAt: "2026-10-31T00:00:00Z" }));
  return base;
}

describe("engine stage 3 events (temp dirs only)", () => {
  it("FOLLOWUP_RECEIVED updates the ledger row and the application, nothing else", () => {
    const base = fixture();
    const cs: GenericChangeSet = {
      taskId: "follow-001", event: "FOLLOWUP_RECEIVED", createdAt: "2026-11-01T10:00:00Z",
      payload: { ledgerRowId: "6", stage: "interview", lastContactDate: "2026-11-01", nextAction: "准备面试", nextActionDate: "2026-11-05" },
      evidence: [{ kind: "employer-message", text: "Recruiter invited to interview" }],
    };
    const r = applyFollowupReceived(base, cs);
    expect(r.ok).toBe(true);
    const ledger = readFileSync(path.join(base, "data", "mirror", "ledger.csv"), "utf-8").trim().split("\n");
    const row = ledger[1].split(",");
    expect(row[12]).toBe("interview");
    expect(row[13]).toBe("2026-11-01");
    expect(row[15]).toBe("准备面试");
    const apps = JSON.parse(readFileSync(path.join(base, "data", "applications.json"), "utf-8"));
    expect(apps.applications[0].stage).toBe("interview");
    expect(apps.applications[0].nextActionDue).toBe("2026-11-05");
  });

  it("FOLLOWUP_RECEIVED on a missing ledger row writes nothing", () => {
    const base = fixture();
    const cs: GenericChangeSet = {
      taskId: "follow-002", event: "FOLLOWUP_RECEIVED", createdAt: "2026-11-01T10:00:00Z",
      payload: { ledgerRowId: "99", stage: "interview" },
      evidence: [{ kind: "employer-message", text: "x" }],
    };
    const r = applyFollowupReceived(base, cs);
    expect(r.ok).toBe(false);
    const apps = JSON.parse(readFileSync(path.join(base, "data", "applications.json"), "utf-8"));
    expect(apps.applications[0].stage).toBe("applied");
  });

  it("DISCOVERED appends a new job without rewriting historical daily counts", () => {
    const base = fixture();
    const cs: GenericChangeSet = {
      taskId: "disc-001", event: "DISCOVERED", createdAt: "2026-11-01T10:00:00Z",
      payload: { job: { id: "new-job", company: "New Co", role: "Full Stack Developer", channel: "LinkedIn", url: "https://example.com/new", location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null, matchPoints: [], redFlags: [], conclusion: "pending" } },
    };
    const r = applyDiscovered(base, cs);
    expect(r.ok).toBe(true);
    const jobs = JSON.parse(readFileSync(path.join(base, "data", "jobs.json"), "utf-8"));
    expect(jobs.jobs).toHaveLength(2);
    expect(jobs.jobs[1].status).toBe("new");
    const daily = JSON.parse(readFileSync(path.join(base, "data", "daily.json"), "utf-8"));
    expect(daily.days["2026-11-01"]).toBeUndefined();
    expect(applyDiscovered(base, cs).ok).toBe(false);
  });

  it("daemon commits a DISCOVERED inbox file end to end", () => {
    const base = fixture();
    const inboxFile = path.join(base, "data", "inbox", "disc-001.json");
    writeFileSync(inboxFile, JSON.stringify({
      taskId: "disc-001", event: "DISCOVERED", createdAt: "2026-11-01T10:00:00Z",
      payload: { job: { id: "new-job", company: "New Co", role: "Full Stack Developer", channel: "LinkedIn", url: "https://example.com/new", location: "Remote", remote: "remote", salaryPosted: null, salaryAnswer: null, matchPoints: [], redFlags: [], conclusion: "pending" } },
    }));
    const past = new Date(Date.now() - 10000);
    utimesSync(inboxFile, past, past);
    const results = processInboxOnce(base);
    expect(results[0].outcome).toBe("committed");
    expect(existsSync(path.join(base, "data", "receipts", "disc-001.json"))).toBe(true);
    expect(existsSync(path.join(base, "data", "processed", "disc-001.json"))).toBe(true);
  });
});

describe("recruitment result details", () => {
  it("merges interview rounds and offer terms and requires a user decision before clearing the Offer reminder", () => {
    const base = fixture();
    const appFile = path.join(base, "data", "applications.json");
    const ledgerFile = path.join(base, "data", "mirror", "ledger.csv");
    const app = () => JSON.parse(readFileSync(appFile, "utf8")).applications[0];
    const employer = { kind: "employer-message", text: "Fictional recruitment update" };
    const follow = (taskId: string, payload: Record<string, unknown>, approved = false) => applyFollowupReceived(base, {
      taskId, event: "FOLLOWUP_RECEIVED", createdAt: "2026-11-01T10:00:00Z",
      payload: { ledgerRowId: "6", ...payload },
      evidence: approved ? [employer, { kind: "user-approval", text: "User confirmed decision" }] : [employer],
    });
    expect(follow("round-one", {stage:"interview",interviews:[{id:"r1",round:"Screen",at:"2026-11-05T12:00:00Z",status:"scheduled"}]}).ok).toBe(true);
    expect(follow("round-two", {stage:"interview",interviews:[{id:"r2",round:"Panel",at:"2026-11-06T12:00:00Z",status:"scheduled"}]}).ok).toBe(true);
    expect(follow("round-one-update", {stage:"interview",interviews:[{id:"r1",status:"completed",result:"Completed"}]}).ok).toBe(true);
    expect(app().interviews).toHaveLength(2);
    expect(app().interviews[0]).toMatchObject({id:"r1",round:"Screen",status:"completed"});
    expect(app().interviewAt).toBe("2026-11-06T12:00:00Z");
    expect(follow("offer-one",{stage:"offer",offer:{salary:100000,currency:"USD",period:"year",decisionDeadline:"2026-11-10",decision:"pending"}}).ok).toBe(true);
    expect(follow("offer-terms",{stage:"offer",offer:{terms:"Fictional terms"}}).ok).toBe(true);
    expect(app().offer).toMatchObject({salary:100000,currency:"USD",terms:"Fictional terms",decisionDeadline:"2026-11-10"});
    expect(derive(parseLedger(readFileSync(ledgerFile,"utf8")),"2026-11-10").some(f=>f.text.includes(OFFER_DECISION_ACTION))).toBe(true);
    const before = readFileSync(appFile,"utf8");
    expect(follow("offer-unauthorized",{stage:"offer",offer:{decision:"accepted"}}).ok).toBe(false);
    expect(readFileSync(appFile,"utf8")).toBe(before);
    expect(follow("offer-accepted",{stage:"offer",offer:{decision:"accepted"}},true).ok).toBe(true);
    expect(app().offer.decision).toBe("accepted");
    expect(app().nextAction).toBeNull();
    expect(derive(parseLedger(readFileSync(ledgerFile,"utf8")),"2026-11-10").some(f=>f.text.includes(OFFER_DECISION_ACTION))).toBe(false);
  });

  it("tracks a fictional rejection email through a real business receipt without downgrading processed on rediscovery", () => {
    const base = fixture();
    const send = (taskId:string,event:string,payload:unknown,evidence?:unknown) => {
      publishEvent(base,{taskId,event,payload,...(evidence?{evidence}:{})});
      utimesSync(path.join(base,"data","inbox",taskId+".json"),new Date(0),new Date(0));
      return processInboxOnce(base)[0]?.outcome;
    };
    const account="fictional@example.com",provider="gmail",at=new Date().toISOString();
    expect(readMailTracking(base).records).toEqual([]);
    expect(send("email-config","MAIL_TRACKING_CHANGED",{action:"configure",account,provider})).toBe("committed");
    expect(send("email-check","MAIL_TRACKING_CHANGED",{action:"checked",account,provider,lastCheckedAt:at})).toBe("committed");
    const record={account,provider,messageId:"fictional-id",at,category:"rejection",status:"pending",jobId:"test-job",ledgerRowId:"6",receiptRef:"email-followup"};
    expect(send("email-pending","MAIL_TRACKING_CHANGED",{action:"record",record})).toBe("committed");
    expect(send("email-repeat","MAIL_TRACKING_CHANGED",{action:"record",record})).toBe("committed");
    expect(readMailTracking(base).records).toHaveLength(1);
    expect(send("email-too-early","MAIL_TRACKING_CHANGED",{action:"record",record:{...record,status:"processed"}})).toBe("rejected");
    expect(readMailTracking(base).records[0].status).toBe("pending");
    expect(send("email-followup","FOLLOWUP_RECEIVED",{ledgerRowId:"6",stage:"rejected",rejectionReason:"Position filled",communications:[{at,source:"email",summary:"Fictional rejection"}]},[{kind:"employer-message",text:"Fictional rejection: position filled"}])).toBe("committed");
    expect(send("email-done","MAIL_TRACKING_CHANGED",{action:"record",record:{...record,status:"processed"}})).toBe("committed");
    expect(send("email-late","MAIL_TRACKING_CHANGED",{action:"record",record})).toBe("committed");
    expect(readMailTracking(base).records).toHaveLength(1);
    expect(readMailTracking(base).records[0].status).toBe("processed");
    expect(readMailTracking(base).lastCheckedAt).toBe(at);
    const app=JSON.parse(readFileSync(path.join(base,"data","applications.json"),"utf8")).applications[0];
    expect(app).toMatchObject({stage:"rejected",rejectionReason:"Position filled"});
    expect(app.communications).toHaveLength(1);
  }, 30000);
});

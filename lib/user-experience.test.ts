import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import Sidebar, {type View} from "../components/Sidebar";
import { viewToPath, viewFromPath } from "../components/App";
import JobsApplicationsView from "../components/views/JobsApplicationsView";
import ProfileView from "../components/views/ProfileView";
import ReminderCard from "../components/ReminderCard";
import { MailSettings } from "../components/views/SettingsView";
import type { Job } from "./jobs";
import type { Application, ProfileFile } from "./datafiles";
import { pendingTasks,type BusinessTask } from "./task-state";

const stamp = "2027-01-01T12:00:00Z";
it("has seven primary navigation destinations and preserves every legacy route", () => {
  const html = renderToStaticMarkup(createElement(Sidebar,{view:"today",onView:()=>{},badges:{}}));
  const primary = html.match(/<nav aria-label="主要导航">([\s\S]*?)<\/nav>/)?.[1] ?? "";
  expect((primary.match(/<button/g) ?? []).length).toBe(7);
  for(const title of ["工作台","岗位","申请","个人资料","简历","知识","设置"]) expect(primary).toContain(title);
  const views: View[] = ["today","jobs","applications","profile","jobs-applications","resumes","knowledge","skill","workflow","engine","activity","changelog","settings","help"];
  for(const view of views) expect(viewFromPath(viewToPath(view))).toBe(view);
  expect(html).toContain("次级导航");
  expect(html).toContain("综合记录与历史");
});
const job = (id:string,company:string,status:Job["status"]):Job => ({id,company,role:"Engineer",channel:"Example",location:"Remote",remote:"remote",salaryPosted:null,salaryAnswer:null,matchPoints:[],redFlags:[],conclusion:"pending",status});
it("uses one table for jobs and applications, keeping unrelated jobs out of application mode", () => {
 const jobs=[job("unapplied","Fictional discovery company","new"),job("applied","Fictional applicant company","applied")];
 const app:Application={id:"app",jobId:"applied",ledgerRowId:null,resumeVersion:"v1",source:"test",collectedAt:stamp,appliedAt:stamp,employerConfirmed:true,stage:"applied",nextAction:null,nextActionDue:null,interviewAt:null,notes:"",version:1,updatedAt:stamp};
 const common={jobs,apps:[app],ledger:[],daily:{version:1,updatedAt:stamp,days:{}},targets:{version:1,updatedAt:stamp,targets:{}},today:"2027-01-01"};
 const markup=(mode:"jobs"|"applications"|"all")=>renderToStaticMarkup(createElement(JobsApplicationsView,{...common,mode}));
 expect(markup("jobs")).toContain("Fictional discovery company");
 expect(markup("all")).toContain("Fictional discovery company");
 expect(markup("applications")).toContain("Fictional applicant company");
 expect(markup("applications")).not.toContain("Fictional discovery company");
 expect(markup("applications")).toContain("历史战绩");
});
it("shows actual profile details and shared goals without inventing missing information", () => {
 const profile = {version:1,updatedAt:stamp,preferredName:"Fictional Applicant",email:"applicant@example.test"} as ProfileFile;
 const html = renderToStaticMarkup(createElement(ProfileView,{profile,source:"real",blocks:[],onGoResumes:()=>{}}));
 expect(html).toContain("Fictional Applicant");expect(html).toContain("applicant@example.test");expect(html).toContain("求职目标");
 expect(html).toContain("待确认"); expect(html).not.toContain("$120K");
 const corrupt = renderToStaticMarkup(createElement(ProfileView,{profile:null,source:"corrupt",blocks:[],onGoResumes:()=>{}}));
 expect(corrupt).toContain("个人资料读取异常");
});
it("keeps a dedicated waiting panel while independent jobs remain executable", () => {
 const make=(id:string,waiting:boolean):BusinessTask=>({jobId:id,company:id,role:"Engineer",channel:"Example",businessStage:"screening",unfinished:true,runtime:waiting?{status:"waiting",source:"waiting",detail:"Need confirmation",waitingStatus:"open"}:{status:"idle",source:"none",detail:""},href:"/jobs?jobId="+id});
 const tasks=[make("A",true),make("B",false),make("C",false)];
 expect(pendingTasks(tasks).map(t=>t.jobId)).toEqual(["A","B","C"]);
 expect(pendingTasks(tasks,Infinity,undefined,{executableOnly:true}).map(t=>t.jobId)).toEqual(["B","C"]);
 const html = renderToStaticMarkup(createElement(ReminderCard,{inline:true,onGo:()=>{}}));
 expect(html).toContain('aria-label="待人工处理"');expect(html).toContain("正在读取");
});
it("offers dedicated mailbox configuration without claiming connection", () => {
 const html=renderToStaticMarkup(createElement(MailSettings));
 expect(html).toContain("保存邮箱");expect(html).toContain("取消配置");expect(html).toContain("不代表邮箱已授权或连接");
 expect(html).not.toContain('type="password"');
});

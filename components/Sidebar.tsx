"use client";

import type { ReactNode } from "react";
import { Activity, BookOpen, Briefcase, CircleHelp, Cpu, FileText, GraduationCap, LayoutGrid, ListChecks, Settings, Send, UserRound } from "lucide-react";

export type View = "today" | "jobs" | "applications" | "profile" | "jobs-applications" | "resumes" | "knowledge" | "skill" | "workflow" | "engine" | "activity" | "changelog" | "settings" | "help";

const GROUPS: {title:string;items:{id:View;label:string;icon:ReactNode}[]}[]=[{title:"开始使用",items:[{id:"today",label:"工作台",icon:<LayoutGrid size={18} strokeWidth={1.6}/>},{id:"workflow",label:"快速上手",icon:<ListChecks size={18} strokeWidth={1.6}/>},{id:"activity",label:"待我处理",icon:<Activity size={18} strokeWidth={1.6}/>} ]},{title:"我的求职资料",items:[{id:"profile",label:"个人资料",icon:<UserRound size={18} strokeWidth={1.6}/>},{id:"resumes",label:"简历",icon:<FileText size={18} strokeWidth={1.6}/>},{id:"knowledge",label:"知识",icon:<BookOpen size={18} strokeWidth={1.6}/>}]},{title:"求职进展",items:[{id:"jobs",label:"岗位",icon:<Briefcase size={18} strokeWidth={1.6}/>},{id:"applications",label:"申请",icon:<Send size={18} strokeWidth={1.6}/>},{id:"settings",label:"设置",icon:<Settings size={18} strokeWidth={1.6}/> }]}]; const ITEMS=GROUPS.flatMap(g=>g.items);
const SECONDARY: typeof ITEMS = [
  { id: "jobs-applications", label: "综合记录与历史", icon: <Briefcase size={18} strokeWidth={1.6} /> },
  { id: "skill", label: "AI 助手规则", icon: <GraduationCap size={18} strokeWidth={1.6} /> },
  { id: "engine", label: "引擎诊断", icon: <Cpu size={18} strokeWidth={1.6} /> },
  { id: "help", label: "产品手册", icon: <CircleHelp size={18} strokeWidth={1.6} /> },
  { id: "changelog", label: "变更记录", icon: <ListChecks size={18} strokeWidth={1.6} /> },
];

export default function Sidebar({
  view,
  onView,
  badges,
  collapsed,
}: {
  view: View;
  onView: (v: View) => void;
  badges: Partial<Record<View, number>>;
  collapsed?: boolean;
}) {
  return (
    <aside className={`side${collapsed ? " collapsed" : ""}`}>
      <div className="box brand">
        <span className="logo" aria-label="JobPipe">
          <svg width="28" height="28" viewBox="0 0 64 64" role="img" aria-label="JobPipe" style={{ marginLeft: 0 }}>
            <g transform="rotate(-90 32 32)">
              <path d="M9 13 H45" fill="none" stroke="#00794c" strokeWidth="12" strokeLinecap="round" />
              <path d="M45 13 V32 H20" fill="none" stroke="#f58220" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M20 32 V51 H39" fill="none" stroke="#e11b22" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M39 42.5 L57 51 L39 59.5 Z" fill="#e11b22" />
            </g>
          </svg>
        </span>
        {!collapsed && (
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <b>JobPipe</b>
            <small>求职管理</small>
          </div>
        )}
      </div>
      <nav aria-label="主要导航">{GROUPS.map(g=><div key={g.title}>{!collapsed && <div style={{padding:"8px 12px 2px",fontSize:11,color:"#64748b"}}>{g.title}</div>}{g.items.map(it => (
          <button key={it.id} className={`nav${view === it.id ? " on" : ""}`} onClick={() => onView(it.id)} title={it.label} aria-label={it.label} aria-current={view === it.id ? "page" : undefined}>
            {it.icon}{!collapsed && it.label}
            {!collapsed && badges[it.id] ? <span className="badge">{badges[it.id]}</span> : null}
            {collapsed && badges[it.id] ? <span className="cbadge">{badges[it.id]}</span> : null}
          </button>
        ))}</div>)}
      </nav>
      <details className="secondary-nav" open={SECONDARY.some(it => it.id === view) || undefined}>
        <summary title="其他功能" aria-label="其他功能">{collapsed ? "···" : "其他功能"}</summary>
        <nav aria-label="次级导航">
          {SECONDARY.map(it => (
            <button key={it.id} className={`nav${view === it.id ? " on" : ""}`} onClick={() => onView(it.id)} title={it.label} aria-label={it.label} aria-current={view === it.id ? "page" : undefined}>{it.icon}{!collapsed && it.label}</button>
          ))}
        </nav>
      </details>
      <div className="bot">
        <div className="box me">
          <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: "50%", background: "#e2e8f0", display: "grid", placeItems: "center", flex: "none" }}>J</span>
          {!collapsed && (
            <div>
              <b>JobPipe</b>
              <small>本地工作区</small>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

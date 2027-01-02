"use client";

import { UserRound } from "lucide-react";
import type { ProfileFile, ResumeBlock } from "../../lib/datafiles";
import GoalSection from "./GoalSection";

export default function ProfileView({ profile, source, blocks, blocksSource, onGoResumes }: {
  profile: ProfileFile | null;
  source?: string;
  blocks: ResumeBlock[];
  blocksSource?: string;
  onGoResumes: () => void;
}) {
  const p = profile;
  const rows = p ? [
    ["姓名", [p.legalFirstName, p.legalLastName].filter(Boolean).join(" ")],
    ["常用姓名", p.preferredName],
    ["邮箱", p.email],
    ["电话", p.phone],
    ["地址", [p.address?.line1, p.address?.city, p.address?.state, p.address?.zip, p.address?.country].filter(Boolean).join(", ")],
    ["LinkedIn", p.linkedin], ["GitHub", p.github],
  ] : [];
  return <div className="content knowledge-page">
    <div className="head"><div className="hicon"><UserRound size={24} strokeWidth={1.6}/></div><div><h1>个人资料</h1><p>资料核实及修正通过 Agent 与已有审批流程完成。</p></div></div>
    <section className="knowledge-list" aria-label="身份与联系方式">
      <div className="knowledge-toolbar"><strong>身份与联系方式</strong>{p?.updatedAt && <time>{p.updatedAt.slice(0, 10)}</time>}</div>
      {source === "corrupt" ? <p className="knowledge-empty" role="alert">个人资料读取异常，请核实原文件。</p> : source === "sample" ? <p className="knowledge-empty">当前仅为样例资料，非真实个人数据。</p> : p ? <dl className="activity-metadata" style={{padding:16}}>{rows.map(([label,value]) => <div key={label} style={{display:"grid",gridTemplateColumns:"minmax(85px,1fr) 3fr",gap:8,marginBottom:8}}><dt>{label}</dt><dd style={{overflowWrap:"anywhere"}}>{value || "待确认"}</dd></div>)}</dl> : <p className="knowledge-empty">尚未设置个人资料。</p>}
    </section>
    <GoalSection />
    <section className="knowledge-list" aria-label="职业经历">
      <div className="knowledge-toolbar"><strong>职业经历与技能</strong><button className="btn" onClick={onGoResumes}>查看简历构件</button></div>
      {blocksSource === "corrupt" ? <p className="knowledge-empty" role="alert">简历构件读取异常。</p> : blocksSource === "sample" ? <p className="knowledge-empty">当前仅为样例构件。</p> : blocks.length ? <ul className="knowledge-rows">{blocks.map(block => <li key={block.id}><div className="knowledge-row"><span className="knowledge-summary"><strong>{block.title}</strong><span>{block.kind} · {block.source || "来源未记录"}</span></span><span>{block.verificationStatus || "未标注核实状态"}</span><time>{block.updatedAt?.slice(0,10)}</time></div></li>)}</ul> : <p className="knowledge-empty">尚无职业资料构件。</p>}
    </section>
  </div>;
}

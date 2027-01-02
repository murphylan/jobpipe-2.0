"use client";

import { useEffect, useState } from "react";
import type { JobGoal } from "../../lib/goals";
import { fetchJson, pollInForeground } from "../../lib/polling";

export default function GoalSection() {
  const [goals, setGoals] = useState<JobGoal[]>([]);
  const [goalsError, setGoalsError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const poller = pollInForeground(async signal => {
      try {
        const result = await fetchJson<{ goals: JobGoal[] }>("/api/goals", signal);
        if (!signal.aborted) { setGoals(result.goals); setGoalsError(""); setLoading(false); }
      } catch {
        if (!signal.aborted) { setGoalsError("求职目标读取失败，原数据保留"); setLoading(false); }
      }
    }, 15000);
    return poller.stop;
  }, []);
  return (
    <section className="knowledge-list" aria-label="求职目标">
      <div className="knowledge-toolbar"><strong>求职目标</strong><span>通过与 Agent 对话建立或调整</span></div>
      {loading ? <div className="knowledge-empty" role="status">正在读取求职目标…</div> : goalsError ? <div className="knowledge-empty" role="alert">{goalsError}</div> : goals.length ? <ul className="knowledge-rows">{goals.map(goal => <li key={goal.id}><div className="knowledge-row"><span className="knowledge-summary"><strong>{goal.name}</strong><span>{[goal.roles.join(" · "), goal.industries.length ? `行业 ${goal.industries.join(" / ")}` : "", goal.companyPreferences.length ? `公司偏好 ${goal.companyPreferences.join("、")}` : "", goal.locations.length ? `地点 ${goal.locations.join(" / ")}` : "", goal.employmentTypes.join(" / "), goal.salary?.amount != null ? `薪资期望 ${goal.salary.amount} ${goal.salary.currency ?? ""}/${goal.salary.period ?? ""}` : "薪资期望 待确定", goal.mustHave.length ? `必要条件 ${goal.mustHave.join("、")}` : "", goal.preferred.length ? `优先条件 ${goal.preferred.join("、")}` : "", goal.excluded.length ? `排除 ${goal.excluded.join("、")}` : ""].filter(Boolean).join(" · ") || "—"}</span></span><span className="knowledge-tags"><span>{goal.status === "active" ? "启用" : goal.status === "paused" ? "暂停" : "结束"}</span><span>优先级 {goal.priority}</span></span><time dateTime={goal.updatedAt}>{goal.updatedAt.slice(0, 10)}</time></div></li>)}</ul> : <div className="knowledge-empty">尚未设置求职目标，通过与 Agent 对话建立</div>}
    </section>
  );
}

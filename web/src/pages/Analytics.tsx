import { useState } from "react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate, fmtDuration, pct } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Progress, Skeleton } from "../components/ui";

type A = { window: { days: number; from: string; to: string }; study: { by_day: { date: string; actual_seconds: number; planned_seconds: number }[]; total_seconds: number; active_days: number };
  mcq: { attempted: number; accuracy: number | null; by_subject: { subject_id: number; attempted: number; accuracy: number | null }[] };
  completion: { subject_id: number; topics_total: number; topics_completed: number; percent: number }[];
  tests: { id: string; taken_at: string; label: string | null; kind: string | null; is_synthetic: boolean; total_score: number | null; target_score: number | null }[];
  weak_topics: { items: { topic_id: number; name: string; subject_id: number; attempted: number; accuracy: number | null; reason: string }[]; min_sample: number; accuracy_threshold: number; enough_data: boolean } };
const WHY: Record<string, string> = { flagged_by_student: "You flagged it", low_accuracy: "Low accuracy", flagged_and_low_accuracy: "Flagged + low accuracy" };

export default function Analytics() {
  const [days, setDays] = useState(30);
  const { data: a, error, loading, reload } = useAsync(() => api<A>(`/student/analytics?days=${days}`), [days]);
  if (loading && !a) return <Skeleton h={160} n={4} />;
  const max = Math.max(3600, ...(a?.study.by_day.map((d) => d.actual_seconds) ?? [0]));
  const overall = a ? a.completion.reduce((s, c) => s + c.topics_completed, 0) : 0;
  return (
    <div className="page-stack">
      <PageHead kicker="INSIGHTS" title="Performance analytics" sub="Computed only from what you have recorded. Empty charts mean there is no data yet, never made-up numbers."
        right={<div className="seg">{[14, 30, 60, 90].map((d) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{d}d</button>)}</div>} />
      <ErrorBanner message={error} onRetry={reload} />
      {a && <>
        <div className="summary-grid">
          <div className="mini-stat"><small>STUDIED</small><strong>{fmtDuration(a.study.total_seconds)}</strong></div>
          <div className="mini-stat"><small>ACTIVE DAYS</small><strong>{a.study.active_days}/{a.window.days}</strong></div>
          <div className="mini-stat"><small>MCQ ACCURACY</small><strong>{pct(a.mcq.accuracy)}</strong></div>
          <div className="mini-stat"><small>TOPICS COMPLETE</small><strong>{overall}/38</strong></div>
        </div>
        <div className="panel"><div className="panel-heading"><h2>Study time per day</h2><span className="muted">{fmtDate(a.window.from)} – {fmtDate(a.window.to)}</span></div>
          {!a.study.total_seconds ? <EmptyState title="No study sessions in this period" text="Finish a session in the study timer and it will appear here." /> :
            <div className="bars" role="img" aria-label="Study time per day">{a.study.by_day.map((d) => <div key={d.date} className={d.actual_seconds ? "" : "zero"} style={{ height: `${Math.max(2, (d.actual_seconds / max) * 100)}%` }} title={`${fmtDate(d.date)}: ${fmtDuration(d.actual_seconds)} studied of ${fmtDuration(d.planned_seconds)} planned`} />)}</div>}</div>
        <div className="grid-2">
          <div className="panel"><div className="panel-heading"><h2>Syllabus completion</h2></div>{a.completion.map((c) => <div key={c.subject_id} className="hbar"><span>{SUBJECTS[c.subject_id]!.name}</span><Progress value={c.percent} /><b>{Math.round(c.percent)}%</b></div>)}<p className="muted">Weighted by exam questions. {a.completion.map((c) => `${c.topics_completed}/${c.topics_total}`).join(" · ")} units</p></div>
          <div className="panel"><div className="panel-heading"><h2>MCQ accuracy by subject</h2></div>{!a.mcq.attempted ? <EmptyState title="No MCQs logged" text="Log practice sets to see accuracy." /> : a.mcq.by_subject.map((s) => <div key={s.subject_id} className="hbar"><span>{SUBJECTS[s.subject_id]!.name}</span><Progress value={s.accuracy ?? 0} /><b>{pct(s.accuracy)}</b></div>)}</div>
        </div>
        <div className="panel"><div className="panel-heading"><h2>Test scores</h2></div>{!a.tests.length ? <EmptyState title="No finished tests yet" text="Record a test attempt in the Tests centre to see your trend." /> : <TrendChart tests={a.tests} />}</div>
        <div className="panel"><div className="panel-heading"><h2>Weak topics</h2></div>
          {!a.weak_topics.items.length ? <EmptyState title={a.weak_topics.enough_data ? "No weak topics detected" : "Not enough data yet"} text={`A topic is flagged when you mark it weak, or after at least ${a.weak_topics.min_sample} logged questions with accuracy under ${a.weak_topics.accuracy_threshold}%.`} /> :
            a.weak_topics.items.map((w) => <div key={w.topic_id} className="item" style={{ gridTemplateColumns: "60px minmax(0,1fr) auto" }}><span className="chip violet">{SUBJECTS[w.subject_id]?.short}</span><div><strong>{w.name}</strong><small>{WHY[w.reason]} · {w.attempted} questions logged</small></div><span className="chip red">{pct(w.accuracy)}</span></div>)}</div>
      </>}
    </div>
  );
}
function TrendChart({ tests }: { tests: A["tests"] }) {
  const pts = tests.filter((t) => t.total_score != null); const W = 640, H = 200, P = 28; const top = Math.max(200, ...pts.map((t) => t.total_score!));
  const x = (i: number) => P + (pts.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (pts.length - 1)), y = (v: number) => H - P - (v / top) * (H - 2 * P);
  return <div style={{ overflowX: "auto" }}><svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", minWidth: 420 }} role="img" aria-label="Test score trend">
    {[0, 0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1={P} x2={W - P} y1={y(g * top)} y2={y(g * top)} stroke="rgba(148,163,184,.15)" /><text x={4} y={y(g * top) + 3} fontSize="9" fill="#8998af">{Math.round(g * top)}</text></g>)}
    <polyline fill="none" stroke="#a99dff" strokeWidth="2.5" points={pts.map((t, i) => `${x(i)},${y(t.total_score!)}`).join(" ")} />
    {pts.map((t, i) => <g key={t.id}>{t.target_score != null && <line x1={x(i) - 7} x2={x(i) + 7} y1={y(t.target_score)} y2={y(t.target_score)} stroke="#58cda2" strokeWidth="2" />}<circle cx={x(i)} cy={y(t.total_score!)} r="4.5" fill={t.is_synthetic ? "#e6b16a" : "#a99dff"}><title>{`${t.label}: ${t.total_score} marks${t.target_score != null ? ` (target ${t.target_score})` : ""}${t.is_synthetic ? " · synthetic paper" : ""}`}</title></circle></g>)}</svg>
    <p className="muted">Violet = real paper, amber = synthetic paper, green tick = the plan's suggested target score where one exists. Marks out of 200 for full papers; shorter early tests have lower maximums.</p></div>;
}

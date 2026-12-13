import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate, todayISO } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Task = { id: string; due_date: string; done: boolean; reason: string | null; syllabus_topics: { name: string; subject_id: number } | null; notes: { title: string | null } | null };
type Topic = { id: number; name: string; subject_id: number };
const REASON: Record<string, string> = { yesterday: "Next-day recall", day7: "Day-7 recall", weak: "Weak topic", wrong_question: "Wrong question" };

export default function Revision() {
  const toast = useToast(); const [tab, setTab] = useState<"pending" | "overdue" | "done">("pending"); const [topic, setTopic] = useState(""); const [start, setStart] = useState(todayISO()); const [offs, setOffs] = useState<number[]>([1, 7]); const [moving, setMoving] = useState<string | null>(null); const [nd, setNd] = useState("");
  const topics = useAsync(() => api<Topic[]>("/reference/topics"), []);
  const tasks = useAsync(() => api<Task[]>(`/personal/revisions?status=${tab}`), [tab]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast.ok(msg); setMoving(null); tasks.reload(); } catch (e) { toast.err(errText(e)); } };
  const today = todayISO();
  return (
    <div className="page-stack">
      <PageHead kicker="RETENTION" title="Revision queue" sub="Schedule recall for a topic the way your plan does: the next day and again on day 7 (day 3 is available for error re-tests)." />
      <div className="panel"><div className="panel-heading"><h2>Schedule revision</h2></div><div className="row" style={{ alignItems: "flex-end" }}>
        <label className="field" style={{ minWidth: 220 }}>Topic<select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">Choose a topic</option>{Object.entries(SUBJECTS).map(([sid, s]) => <optgroup key={sid} label={s.name}>{(topics.data ?? []).filter((t) => t.subject_id === Number(sid)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}</select></label>
        <label className="field">Studied on<input type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} /></label>
        <div className="row">{[1, 3, 7].map((o) => <label key={o} className="row" style={{ fontSize: 11 }}><input type="checkbox" checked={offs.includes(o)} onChange={(e) => setOffs(e.target.checked ? [...offs, o].sort() : offs.filter((x) => x !== o))} />+{o}d</label>)}</div>
        <button className="primary-button" disabled={!topic || !offs.length || !start} onClick={() => act(() => api("/personal/revisions/schedule", { method: "POST", body: JSON.stringify({ topic_id: Number(topic), start_date: start, offsets: offs }) }), "Revision scheduled")}>Schedule</button></div></div>
      <div className="seg" style={{ width: "fit-content" }}>{(["pending", "overdue", "done"] as const).map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}</div>
      <ErrorBanner message={tasks.error || topics.error} onRetry={tasks.reload} />
      <div className="panel">{tasks.loading && !tasks.data ? <Skeleton h={56} n={4} /> : !tasks.data?.length ? <EmptyState title={tab === "done" ? "No completed revisions yet" : tab === "overdue" ? "Nothing overdue" : "No revisions scheduled"} text="Schedule a topic above after you study it." /> :
        tasks.data.map((t) => <div key={t.id} className={`item ${t.done ? "done" : ""}`} style={{ gridTemplateColumns: "70px minmax(0,1fr) auto" }}><div className="t">{fmtDate(t.due_date, { day: "numeric", month: "short" })}</div>
          <div><strong>{t.syllabus_topics?.name ?? t.notes?.title ?? "Note revision"}</strong><small>{t.reason ? REASON[t.reason] : "Custom revision"}{!t.done && t.due_date < today && " · overdue"}{!t.done && t.due_date === today && " · due today"}</small></div>
          <span className="row">{!t.done && <><button className="btn small good" onClick={() => act(() => api(`/personal/revisions/${t.id}`, { method: "PATCH", body: JSON.stringify({ done: true }) }), "Marked revised")}><Check size={11} />Done</button><button className="btn small" onClick={() => setMoving(moving === t.id ? null : t.id)}>Move</button></>}
            <button className="btn small danger" aria-label="Delete" onClick={() => act(() => api(`/personal/revisions/${t.id}`, { method: "DELETE" }), "Deleted")}><Trash2 size={11} /></button></span>
          {moving === t.id && <div className="row" style={{ gridColumn: "1 / -1" }}><input className="input" style={{ width: 160 }} type="date" value={nd} min={today} onChange={(e) => setNd(e.target.value)} /><button className="btn small" disabled={!nd} onClick={() => act(() => api(`/personal/revisions/${t.id}`, { method: "PATCH", body: JSON.stringify({ due_date: nd }) }), "Rescheduled")}>Save date</button></div>}</div>)}</div>
    </div>
  );
}

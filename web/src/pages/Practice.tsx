import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api, apiMeta } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate, pct, todayISO } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Progress, Skeleton, errText, useToast } from "../components/ui";

type Topic = { id: number; name: string; subject_id: number };
type Log = { id: string; log_date: string; planned: number | null; attempted: number; correct: number; incorrect: number; skipped: number; seconds_spent: number | null; syllabus_topics: { name: string } | null };
type Stats = { mcq: { attempted: number; accuracy: number | null; by_subject: { subject_id: number; attempted: number; accuracy: number | null }[] } };
const blank = { topic: "", planned: "", attempted: "", correct: "", incorrect: "", skipped: "", minutes: "", date: "" };

export default function Practice() {
  const toast = useToast(); const [f, setF] = useState(blank); const [page, setPage] = useState(1); const [busy, setBusy] = useState(false); const [subject, setSubject] = useState("");
  const topics = useAsync(() => api<Topic[]>("/reference/topics"), []);
  const stats = useAsync(() => api<Stats>("/student/analytics?days=30"), []);
  const logs = useAsync(() => apiMeta<Log[]>(`/activity/mcq-logs?page=${page}&limit=10`), [page]);
  const n = (v: string) => Number(v) || 0;
  const bad = n(f.correct) + n(f.incorrect) > n(f.attempted) ? "Correct plus incorrect cannot be more than attempted." : n(f.attempted) < 1 ? "Enter how many questions you attempted." : "";
  async function save() {
    setBusy(true);
    try { await api("/activity/mcq-logs", { method: "POST", body: JSON.stringify({ topic_id: f.topic ? Number(f.topic) : null, planned: f.planned ? n(f.planned) : undefined, attempted: n(f.attempted), correct: n(f.correct), incorrect: n(f.incorrect), skipped: n(f.skipped), seconds_spent: f.minutes ? n(f.minutes) * 60 : null, log_date: f.date || undefined }) });
      toast.ok("Practice logged"); setF({ ...blank, topic: f.topic }); setPage(1); logs.reload(); stats.reload(); } catch (e) { toast.err(errText(e)); } finally { setBusy(false); }
  }
  async function del(id: string) { try { await api(`/activity/mcq-logs/${id}`, { method: "DELETE" }); toast.ok("Deleted"); logs.reload(); stats.reload(); } catch (e) { toast.err(errText(e)); } }
  const inp = (k: keyof typeof blank, label: string, type = "number") => <label className="field">{label}<input type={type} min={0} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...(k === "date" ? { max: todayISO() } : {})} /></label>;
  const tList = (topics.data ?? []).filter((t) => !subject || t.subject_id === Number(subject));
  return (
    <div className="page-stack">
      <PageHead kicker="PRACTICE" title="MCQ practice log" sub="Record the questions you practised from your books and bit banks. There is no built-in question bank; every number here is yours." />
      <ErrorBanner message={topics.error || logs.error || stats.error} onRetry={() => { topics.reload(); logs.reload(); stats.reload(); }} />
      <div className="grid-2">
        <div className="panel"><div className="panel-heading"><h2>Log a practice set</h2></div><div className="stack-gap">
          <div className="grid-2"><label className="field">Subject<select value={subject} onChange={(e) => { setSubject(e.target.value); setF({ ...f, topic: "" }); }}><option value="">All</option>{Object.entries(SUBJECTS).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</select></label>
            <label className="field">Topic<select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="">Not specified</option>{tList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>
          <div className="grid-3">{inp("planned", "Planned")}{inp("attempted", "Attempted")}{inp("correct", "Correct")}{inp("incorrect", "Incorrect")}{inp("skipped", "Skipped")}{inp("minutes", "Minutes spent")}</div>
          {inp("date", "Date (optional, defaults to today)", "date")}{bad && f.attempted !== "" && <div className="error-banner">{bad}</div>}
          <button className="primary-button" disabled={busy || !!bad} onClick={save}>Save practice set</button></div></div>
        <div className="panel"><div className="panel-heading"><h2>Accuracy, last 30 days</h2></div>
          {stats.loading && !stats.data ? <Skeleton h={30} n={4} /> : !stats.data?.mcq.attempted ? <EmptyState title="No practice logged yet" text="Your accuracy by subject appears after your first set." /> : <>
            <p className="muted" style={{ marginBottom: 8 }}>{stats.data.mcq.attempted} questions attempted overall: accuracy {pct(stats.data.mcq.accuracy)}</p>
            {stats.data.mcq.by_subject.map((s) => <div key={s.subject_id} className="hbar"><span>{SUBJECTS[s.subject_id]!.name}</span><Progress value={s.accuracy ?? 0} /><b>{pct(s.accuracy)}</b></div>)}</>}</div>
      </div>
      <div className="panel"><div className="panel-heading"><h2>History</h2></div>
        {logs.loading && !logs.data ? <Skeleton h={46} n={4} /> : !logs.data?.data.length ? <EmptyState title="Nothing logged yet" /> : logs.data.data.map((l) => <div key={l.id} className="item" style={{ gridTemplateColumns: "70px minmax(0,1fr) auto" }}><div className="t">{fmtDate(l.log_date, { day: "numeric", month: "short" })}</div>
          <div><strong>{l.syllabus_topics?.name ?? "Mixed practice"}</strong><small>{l.attempted} attempted · {l.correct} correct · {l.incorrect} wrong · {l.skipped} skipped · accuracy {pct(l.attempted ? (l.correct / l.attempted) * 100 : null)}{l.seconds_spent ? ` · ${Math.round(l.seconds_spent / 60)} min` : ""}</small></div>
          <button className="btn small danger" aria-label="Delete" onClick={() => del(l.id)}><Trash2 size={11} /></button></div>)}
        {(logs.data?.meta?.totalPages ?? 1) > 1 && <div className="row" style={{ marginTop: 12 }}><button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="muted">Page {page} of {logs.data?.meta?.totalPages}</span><button className="btn small" disabled={page >= (logs.data?.meta?.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
    </div>
  );
}

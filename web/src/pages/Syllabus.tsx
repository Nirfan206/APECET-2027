import { useState } from "react";
import { ChevronDown, ChevronUp, Flag } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Progress, Skeleton, errText, useToast } from "../components/ui";

type Topic = { id: number; code: string; name: string; subject_id: number; questions: number; official_topics: string | null; priority: string | null; sub_topics_verified: boolean };
type Prog = { topic_id: number; status: "not_started" | "in_progress" | "completed"; first_pass_done: boolean; pyq_done: boolean; revision_done: boolean; weak: boolean; notes: string | null };
type Detail = { sessions: { id: number; session_no: number; description: string; planned_date: string }[] };
const PRIO: Record<string, string> = { highest: "red", high: "amber", steady: "blue", small: "green" };

export default function Syllabus() {
  const toast = useToast(); const [subject, setSubject] = useState(1); const [open, setOpen] = useState<number | null>(null);
  const [progress, setProgress] = useState<Record<number, Prog>>({});
  const { data, error, loading, reload } = useAsync(async () => {
    const [topics, prog] = await Promise.all([api<Topic[]>("/reference/topics"), api<Prog[]>("/student/topic-progress")]);
    setProgress(Object.fromEntries(prog.map((p) => [p.topic_id, p]))); return topics;
  }, []);
  const topics = (data ?? []).filter((t) => t.subject_id === subject);
  const weight = topics.reduce((a, t) => a + t.questions, 0), doneW = topics.filter((t) => progress[t.id]?.status === "completed").reduce((a, t) => a + t.questions, 0);

  async function patch(id: number, body: Partial<Prog>) {
    try { const row = await api<Prog>(`/student/topic-progress/${id}`, { method: "PATCH", body: JSON.stringify(body) }); setProgress((p) => ({ ...p, [id]: row })); } catch (e) { toast.err(errText(e)); }
  }
  return (
    <div className="page-stack">
      <PageHead kicker="SYLLABUS" title="Syllabus explorer" sub="Every unit from the verified plan. A unit counts as complete only after the first pass, PYQs and one revision." />
      <div className="subject-tabs" role="tablist">{Object.entries(SUBJECTS).map(([id, v]) => <button key={id} role="tab" aria-selected={subject === Number(id)} className={subject === Number(id) ? "active" : ""} onClick={() => { setSubject(Number(id)); setOpen(null); }}>{v.name}</button>)}</div>
      <ErrorBanner message={error} onRetry={reload} />
      {loading && !data ? <Skeleton h={84} n={5} /> : (
        <div className="panel">
          <div className="panel-heading"><div><span className="eyebrow">{SUBJECTS[subject]!.name.toUpperCase()}</span><h2>{topics.length} units · {weight} questions</h2></div><span className="progress-count">{weight ? Math.round((doneW / weight) * 100) : 0}% complete (by question weight)</span></div>
          <Progress value={weight ? (doneW / weight) * 100 : 0} label="Subject completion" />
          {!topics.length ? <EmptyState title="No topics" /> : topics.map((t) => <TopicRow key={t.id} t={t} p={progress[t.id]} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} onPatch={(b) => patch(t.id, b)} />)}
        </div>)}
    </div>
  );
}
function TopicRow({ t, p, open, onToggle, onPatch }: { t: Topic; p?: Prog; open: boolean; onToggle: () => void; onPatch: (b: Partial<Prog>) => void }) {
  const prog = p ?? { topic_id: t.id, status: "not_started", first_pass_done: false, pyq_done: false, revision_done: false, weak: false, notes: null } as Prog;
  const all = prog.first_pass_done && prog.pyq_done && prog.revision_done;
  const detail = useAsync(() => (open ? api<Detail>(`/reference/topics/${t.id}`) : Promise.resolve(null)), [open, t.id]);
  const [notes, setNotes] = useState(prog.notes ?? "");
  const flag = (k: "first_pass_done" | "pyq_done" | "revision_done", label: string) => <label className="row" style={{ gap: 6, fontSize: 11 }}><input type="checkbox" checked={prog[k]} onChange={(e) => onPatch({ [k]: e.target.checked, ...(!e.target.checked && prog.status === "completed" ? { status: "in_progress" } : {}) })} />{label}</label>;
  return (
    <div style={{ borderTop: "1px solid rgba(148,163,184,.1)", padding: "14px 0" }}>
      <div className="row">
        <div className="spacer"><strong style={{ fontSize: 13 }}>{t.name}</strong><div className="row" style={{ marginTop: 6 }}><span className="chip">{t.questions} Q</span>{t.priority && <span className={`chip ${PRIO[t.priority]}`}>{t.priority.toUpperCase()}</span>}{prog.weak && <span className="chip red">WEAK</span>}{!t.sub_topics_verified && <span className="chip amber" title="Sub-topic wording follows the old timetable and is not verified against the official syllabus (PDF page 2)">UNVERIFIED SUB-TOPICS</span>}</div></div>
        <select className="input" style={{ width: 140 }} aria-label={`Status of ${t.name}`} value={prog.status} onChange={(e) => onPatch({ status: e.target.value as Prog["status"] })}>
          <option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed" disabled={!all}>Completed{all ? "" : " (needs all 3 steps)"}</option></select>
        <button className="btn small" onClick={onToggle} aria-expanded={open}>{open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}Details</button>
      </div>
      <div className="row" style={{ marginTop: 10, gap: 18 }}>{flag("first_pass_done", "First pass")}{flag("pyq_done", "PYQs")}{flag("revision_done", "Revised")}
        <button className={`btn small ${prog.weak ? "danger" : ""}`} onClick={() => onPatch({ weak: !prog.weak })}><Flag size={11} />{prog.weak ? "Unmark weak" : "Mark weak"}</button></div>
      {open && <div className="stack-gap" style={{ marginTop: 14 }}>
        {t.official_topics && <p className="muted"><b>Official topics:</b> {t.official_topics}</p>}
        {!t.sub_topics_verified && <div className="info-banner">The unit titles and question counts are official; the sub-topic wording for this subject comes from the old timetable and standard coverage. Compare it with your official syllabus pages.</div>}
        {detail.loading ? <Skeleton h={36} n={2} /> : (detail.data?.sessions ?? []).map((s) => <div key={s.id} className="item" style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}><div className="t">#{s.session_no}</div><div><small style={{ marginTop: 0, color: "#c2cbdc" }}>{s.description}</small></div><span className="chip">{fmtDate(s.planned_date, { day: "numeric", month: "short" })}</span></div>)}
        <label className="field">My notes on this unit<textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (prog.notes ?? "") && onPatch({ notes: notes || null })} /></label>
      </div>}
    </div>
  );
}

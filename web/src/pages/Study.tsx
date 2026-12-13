import { useEffect, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Pause, Play, Square, Timer } from "lucide-react";
import { api, apiMeta, clearApiCache } from "../lib/api";
import { useAsync, useInterval } from "../lib/hooks";
import { SUBJECTS, clock, fmtDate, fmtDuration } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Progress, Skeleton, errText, useToast } from "../components/ui";

type Session = { id: string; status: "running" | "paused" | "ended"; planned_seconds: number; elapsed_seconds: number; remaining_seconds: number; subject_id: number | null; topic_id: number | null; started_at: string; actual_seconds: number | null; completed: boolean; notes: string | null; entry_id: string | null };
type Topic = { id: number; name: string; subject_id: number };
const BASE = "/activity/study-sessions";

export default function Study() {
  const toast = useToast(); const [params] = useSearchParams(); const entryId = params.get("entry");
  const [snap, setSnap] = useState<{ s: Session | null; at: number }>({ s: null, at: Date.now() });
  const [, tick] = useState(0); const [busy, setBusy] = useState(false); const [stopping, setStopping] = useState(false);
  const [f, setF] = useState({ subject: "", topic: "", minutes: 90 }); const [done, setDone] = useState({ completed: false, notes: "" });
  const key = useRef(crypto.randomUUID());
  const topics = useAsync(() => api<Topic[]>("/reference/topics"), []);
  const active = useAsync(async () => { clearApiCache(BASE); const s = await api<Session | null>(`${BASE}/active`); setSnap({ s, at: Date.now() }); return s; }, []);
  const history = useAsync(() => apiMeta<Session[]>(`${BASE}/history?limit=8`), []);
  const entry = useAsync(() => (entryId ? api<{ id: string; title: string; entry_date: string; start_time: string | null; end_time: string | null }[]>("/student/timetable-entries?limit=1000").then((l) => l.find((e) => e.id === entryId) ?? null) : Promise.resolve(null)), [entryId]);
  useInterval(() => tick((n) => n + 1), snap.s?.status === "running" ? 1000 : null);
  useInterval(() => { if (snap.s?.status === "running") active.reload(); }, 30000); // resync with the server clock

  const s = snap.s; const local = s ? s.elapsed_seconds + (s.status === "running" ? (Date.now() - snap.at) / 1000 : 0) : 0;
  const remaining = s ? s.planned_seconds - local : 0;
  useEffect(() => { document.title = s?.status === "running" ? `${clock(Math.max(0, remaining))} · ECET 27` : "ECET 27"; return () => { document.title = "ECET 27"; }; });

  async function call(path: string, body?: object, okMsg?: string) {
    setBusy(true);
    try { const r = await api<Session>(`${BASE}${path}`, { method: "POST", body: JSON.stringify(body ?? {}) }); setSnap({ s: r.status === "ended" ? null : r, at: Date.now() }); if (okMsg) toast.ok(okMsg); history.reload(); return r; }
    catch (e) { toast.err(errText(e)); active.reload(); } finally { setBusy(false); }
  }
  const topicList = (topics.data ?? []).filter((t) => !f.subject || t.subject_id === Number(f.subject));
  async function start() {
    const body: Record<string, unknown> = { client_key: key.current };
    if (entryId) body.entry_id = entryId; else body.planned_seconds = f.minutes * 60;
    if (f.subject) body.subject_id = Number(f.subject); if (f.topic) body.topic_id = Number(f.topic);
    const r = await call("/start", body, "Timer started"); if (r) key.current = crypto.randomUUID();
  }

  if (active.loading && !snap.s && !active.data) return <Skeleton h={260} n={2} />;
  return (
    <div className="page-stack">
      <PageHead kicker="FOCUS" title="Study timer" sub="Time is tracked on the server, so a refresh or a second device never loses your session. Nothing is marked complete automatically." />
      <ErrorBanner message={active.error} onRetry={active.reload} />
      {s ? (
        <div className="panel timer-card">
          <span className={`chip ${s.status === "running" ? "green" : "amber"}`}>{s.status === "running" ? "IN PROGRESS" : "PAUSED"}</span>
          <div className="muted">{s.subject_id ? SUBJECTS[s.subject_id]?.name : "Study session"}{s.topic_id && topics.data ? ` · ${topics.data.find((t) => t.id === s.topic_id)?.name ?? ""}` : ""}</div>
          <div className="timer-time" aria-live="off">{remaining >= 0 ? clock(remaining) : `+${clock(-remaining)}`}</div>
          <div className="muted">{remaining >= 0 ? "remaining" : "over the planned time"} · studied {clock(local)} of {fmtDuration(s.planned_seconds)}</div>
          <div className="timer-ring"><Progress value={(local / s.planned_seconds) * 100} label="Session progress" /></div>
          {remaining <= 0 && <div className="info-banner">Planned time reached. Keep going or stop when you are ready; the session is only marked complete when you say so.</div>}
          {!stopping ? <div className="row" style={{ justifyContent: "center" }}>
            {s.status === "running" ? <button className="primary-button" disabled={busy} onClick={() => call(`/${s.id}/pause`)}><Pause size={15} />Pause</button> : <button className="primary-button" disabled={busy} onClick={() => call(`/${s.id}/resume`)}><Play size={15} />Resume</button>}
            <button className="btn" disabled={busy} onClick={() => setStopping(true)}><Square size={13} />Stop</button></div> :
            <div className="stack-gap" style={{ width: "min(100%,420px)", textAlign: "left" }}>
              <label className="row"><input type="checkbox" checked={done.completed} onChange={(e) => setDone({ ...done, completed: e.target.checked })} /> I completed what I planned for this session</label>
              <label className="field">Notes (optional)<textarea rows={3} maxLength={2000} value={done.notes} onChange={(e) => setDone({ ...done, notes: e.target.value })} /></label>
              <div className="row"><button className="primary-button" disabled={busy} onClick={async () => { const r = await call(`/${s.id}/stop`, { completed: done.completed, notes: done.notes || null }, "Session saved"); if (r) { setStopping(false); setDone({ completed: false, notes: "" }); } }}>Save and stop</button><button className="btn" onClick={() => setStopping(false)}>Keep going</button></div></div>}
        </div>
      ) : (
        <div className="panel"><div className="panel-heading"><h2><Timer size={15} style={{ verticalAlign: -2 }} /> Start a session</h2></div>
          {entryId && <div className="info-banner" style={{ marginBottom: 14 }}>{entry.data ? <>Linked to <b>{entry.data.title}</b> on {fmtDate(entry.data.entry_date)}. If you start late, only the remaining time in its slot is planned.</> : "Linked to a timetable entry."}</div>}
          <div className="grid-3">
            <label className="field">Subject<select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value, topic: "" })}><option value="">Any</option>{Object.entries(SUBJECTS).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</select></label>
            <label className="field">Topic<select value={f.topic} onChange={(e) => { const t = topics.data?.find((x) => x.id === Number(e.target.value)); setF({ ...f, topic: e.target.value, subject: t ? String(t.subject_id) : f.subject }); }}><option value="">None</option>{topicList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            {!entryId && <label className="field">Planned minutes<input type="number" min={1} max={1440} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Math.min(1440, Math.max(1, Number(e.target.value) || 1)) })} /></label>}
          </div>
          <div style={{ marginTop: 16 }}><button className="primary-button" disabled={busy} onClick={start}><Play size={14} />Start timer</button></div>
        </div>
      )}
      <div className="panel"><div className="panel-heading"><h2>Recent sessions</h2><Link to="/practice" className="text-link">Log MCQs</Link></div>
        {history.loading && !history.data ? <Skeleton h={50} n={3} /> : !history.data?.data.length ? <EmptyState title="No sessions yet" text="Finished sessions appear here with the time you actually studied." /> :
          history.data.data.map((h) => <div key={h.id} className="item"><div className="t">{fmtDate(h.started_at.slice(0, 10), { day: "numeric", month: "short" })}</div><div><strong>{h.subject_id ? SUBJECTS[h.subject_id]?.name : "Study session"}</strong><small>{h.notes ?? ""}</small></div><span className="row"><span className="chip">{fmtDuration(h.actual_seconds ?? h.elapsed_seconds)}</span>{h.status === "ended" && <span className={`chip ${h.completed ? "green" : ""}`}>{h.completed ? "COMPLETED" : "NOT MARKED DONE"}</span>}{h.status !== "ended" && <span className="chip amber">{h.status.toUpperCase()}</span>}</span></div>)}</div>
    </div>
  );
}

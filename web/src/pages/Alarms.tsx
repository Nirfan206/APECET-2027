import { useState } from "react";
import { Bell, BellOff, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate, hhmm } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Alarm = { id: string; label: string; at_time: string; one_time_date: string | null; weekdays: number[]; snooze_minutes: number; subject_id: number | null; enabled: boolean };
type Notice = { id: string; title: string; body: string | null; scheduled_for: string; read_at: string | null };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const blank = { label: "", time: "06:20", mode: "weekly" as "weekly" | "once", days: [1, 2, 3, 4, 5, 6], date: "", snooze: 10, subject: "" };

export default function Alarms() {
  const toast = useToast(); const [f, setF] = useState(blank);
  const alarms = useAsync(() => api<Alarm[]>("/personal/alarms"), []); const inbox = useAsync(() => api<Notice[]>("/personal/notifications?limit=20"), []);
  const run = async (fn: () => Promise<unknown>, ok: string, after: () => void) => { try { await fn(); toast.ok(ok); after(); } catch (e) { toast.err(errText(e)); } };
  const valid = f.label.trim() && (f.mode === "once" ? f.date : f.days.length > 0);
  const desc = (a: Alarm) => a.one_time_date ? `Once on ${fmtDate(a.one_time_date)}` : a.weekdays.length === 7 ? "Every day" : a.weekdays.length ? a.weekdays.map((d) => DAYS[d]).join(", ") : "Daily";
  return (
    <div className="page-stack">
      <PageHead kicker="REMINDERS" title="Alarms & notifications" sub="Your alarm schedule is stored in your account." />
      <div className="info-banner"><b>Honest limits:</b> a website cannot ring while the browser is closed, and automatic alerts need a background scheduler plus a push service worker, which are not part of this release. Alarms you create here are saved and ready for that delivery layer; until then, use your phone's own alarm for must-not-miss sessions.</div>
      <ErrorBanner message={alarms.error || inbox.error} onRetry={() => { alarms.reload(); inbox.reload(); }} />
      <div className="grid-2">
        <div className="panel"><div className="panel-heading"><h2>New alarm</h2></div><div className="stack-gap">
          <label className="field">Label<input value={f.label} maxLength={100} placeholder="e.g. Engineering block" onChange={(e) => setF({ ...f, label: e.target.value })} /></label>
          <div className="grid-2"><label className="field">Time<input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
            <label className="field">Snooze<select value={f.snooze} onChange={(e) => setF({ ...f, snooze: Number(e.target.value) })}>{[5, 10, 15].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label></div>
          <div className="seg" style={{ width: "fit-content" }}><button className={f.mode === "weekly" ? "on" : ""} onClick={() => setF({ ...f, mode: "weekly" })}>Repeats</button><button className={f.mode === "once" ? "on" : ""} onClick={() => setF({ ...f, mode: "once" })}>One time</button></div>
          {f.mode === "weekly" ? <div className="row">{DAYS.map((d, i) => <button key={d} className={`btn small ${f.days.includes(i) ? "good" : ""}`} aria-pressed={f.days.includes(i)} onClick={() => setF({ ...f, days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}>{d}</button>)}</div> :
            <label className="field">Date<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>}
          <label className="field">Linked subject (optional)<select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option value="">None</option>{Object.entries(SUBJECTS).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</select></label>
          <button className="primary-button" disabled={!valid} onClick={() => run(() => api("/personal/alarms", { method: "POST", body: JSON.stringify({ label: f.label.trim(), at_time: f.time, snooze_minutes: f.snooze, subject_id: f.subject ? Number(f.subject) : null, ...(f.mode === "once" ? { one_time_date: f.date } : { weekdays: f.days }) }) }), "Alarm saved", () => { setF(blank); alarms.reload(); })}>Save alarm</button></div></div>
        <div className="panel"><div className="panel-heading"><h2>Your alarms</h2></div>
          {alarms.loading && !alarms.data ? <Skeleton h={50} n={3} /> : !alarms.data?.length ? <EmptyState title="No alarms yet" /> : alarms.data.map((a) => <div key={a.id} className="item" style={{ gridTemplateColumns: "60px minmax(0,1fr) auto", opacity: a.enabled ? 1 : 0.55 }}><div className="t" style={{ fontSize: 15, fontWeight: 800 }}>{hhmm(a.at_time)}</div><div><strong>{a.label}</strong><small>{desc(a)} · snooze {a.snooze_minutes}m{a.subject_id ? ` · ${SUBJECTS[a.subject_id]?.name}` : ""}</small></div>
            <span className="row"><button className="btn small" aria-label={a.enabled ? "Disable" : "Enable"} onClick={() => run(() => api(`/personal/alarms/${a.id}`, { method: "PATCH", body: JSON.stringify({ enabled: !a.enabled }) }), a.enabled ? "Alarm disabled" : "Alarm enabled", alarms.reload)}>{a.enabled ? <Bell size={12} /> : <BellOff size={12} />}</button><button className="btn small danger" aria-label="Delete" onClick={() => run(() => api(`/personal/alarms/${a.id}`, { method: "DELETE" }), "Alarm deleted", alarms.reload)}><Trash2 size={12} /></button></span></div>)}</div>
      </div>
      <div className="panel"><div className="panel-heading"><h2>Notification inbox</h2><button className="btn small" onClick={() => run(() => api("/personal/notifications/read-all", { method: "POST" }), "All marked read", inbox.reload)}>Mark all read</button></div>
        {inbox.loading && !inbox.data ? <Skeleton h={46} n={2} /> : !inbox.data?.length ? <EmptyState title="No notifications" text="Reminders will appear here once the notification scheduler is added." /> : inbox.data.map((n) => <div key={n.id} className="item" style={{ gridTemplateColumns: "70px minmax(0,1fr) auto", opacity: n.read_at ? 0.6 : 1 }}><div className="t">{fmtDate(n.scheduled_for.slice(0, 10), { day: "numeric", month: "short" })}</div><div><strong>{n.title}</strong><small>{n.body}</small></div>{!n.read_at && <button className="btn small" onClick={() => run(() => api(`/personal/notifications/${n.id}/read`, { method: "PATCH" }), "Marked read", inbox.reload)}>Read</button>}</div>)}</div>
    </div>
  );
}

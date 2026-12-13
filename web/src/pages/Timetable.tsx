import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, CircleSlash, Pencil, Play, RotateCcw, CalendarClock, FileText } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { PLAN_END, PLAN_START, addDaysISO, fmtDate, hhmm, mondayOf, monthLabel, todayISO } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Entry = { id: string; entry_date: string; slot: string; title: string; detail: string | null; start_time: string | null; end_time: string | null; status: string; edited: boolean; plan_block_id: number | null; rescheduled_from: string | null };
type CalEvent = { ref_id: string; event_kind: "study" | "test"; event_date: string; start_time: string | null; title: string; status: string; slot: string };
type PlanDay = { plan_date: string; day_type: string; target_text: string | null; recall_note: string | null; source_codes: string | null; preparation_phases: { name: string } | null };
type Block = { id: number; slot: string; start_time: string | null; end_time: string | null; title: string; raw_text: string | null };
const clamp = (d: string) => (d < PLAN_START ? PLAN_START : d > PLAN_END ? PLAN_END : d);
const SLOT_LABEL: Record<string, string> = { ENG: "Engineering", MATH: "Mathematics", SCI: "Physics / Chemistry", RECALL: "Recall", TEST: "Test", ANALYSIS: "Analysis", CORRECTION: "Correction", PLANNING: "Planning", CUSTOM: "Personal" };
const DAY_TYPES: Record<string, string> = { H: "High load", M: "Medium load", P: "Practice", T: "Test", R: "Revision", L: "Light", D: "Diagnostic" };

export default function Timetable() {
  const [view, setView] = useState<"day" | "week" | "month">("day");
  const [date, setDate] = useState(clamp(todayISO()));
  const range = useMemo(() => {
    if (view === "day") return [date, date] as const;
    if (view === "week") { const m = mondayOf(date); return [m, addDaysISO(m, 6)] as const; }
    const first = `${date.slice(0, 7)}-01`; const start = mondayOf(first); return [start, addDaysISO(start, 41)] as const;
  }, [view, date]);
  const move = (n: number) => setDate(clamp(view === "day" ? addDaysISO(date, n) : view === "week" ? addDaysISO(date, 7 * n) : addDaysISO(`${date.slice(0, 7)}-15`, 31 * n)));

  return (
    <div className="page-stack">
      <PageHead kicker="STUDY PLANNER" title="Your timetable" sub="Your personal copy of the verified preparation plan. Edit freely: the original plan is never changed."
        right={<div className="row"><div className="seg" role="tablist">{(["day", "week", "month"] as const).map((v) => <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}</div></div>} />
      <div className="row">
        <button className="btn" onClick={() => move(-1)} aria-label="Previous"><ChevronLeft size={14} /></button>
        <strong style={{ minWidth: 190, textAlign: "center" }}>{view === "month" ? monthLabel(date) : view === "week" ? `${fmtDate(range[0])} – ${fmtDate(range[1])}` : fmtDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</strong>
        <button className="btn" onClick={() => move(1)} aria-label="Next"><ChevronRight size={14} /></button>
        <button className="btn" onClick={() => setDate(clamp(todayISO()))}>Today</button>
        <input className="input" style={{ width: 150 }} type="date" min={PLAN_START} max={PLAN_END} value={date} onChange={(e) => e.target.value && setDate(clamp(e.target.value))} aria-label="Jump to date" />
      </div>
      {view === "day" && <DayView date={date} />}
      {view === "week" && <WeekView from={range[0]} to={range[1]} onPick={(d) => { setDate(d); setView("day"); }} />}
      {view === "month" && <MonthView from={range[0]} to={range[1]} month={date.slice(0, 7)} selected={date} onPick={(d) => { setDate(d); setView("day"); }} />}
    </div>
  );
}

function DayView({ date }: { date: string }) {
  const toast = useToast(); const [showRef, setShowRef] = useState(false); const [editing, setEditing] = useState<string | null>(null); const [moving, setMoving] = useState<string | null>(null);
  const { data, error, loading, reload } = useAsync(async () => {
    const [entries, day, tests] = await Promise.all([api<Entry[]>(`/student/timetable-entries?from=${date}&to=${date}`), api<PlanDay>(`/reference/days/${date}`).catch(() => null), api<CalEvent[]>(`/student/calendar?from=${date}&to=${date}`)]);
    return { entries, day, tests: tests.filter((t) => t.event_kind === "test") };
  }, [date]);
  const blocks = useAsync(() => (showRef ? api<Block[]>(`/reference/days/${date}/blocks`) : Promise.resolve([] as Block[])), [showRef, date]);
  async function act(id: string, path: string, method: string, body?: object, ok = "Saved") {
    try { await api(`/student/timetable-entries/${id}${path}`, { method, body: body ? JSON.stringify(body) : undefined }); toast.ok(ok); setEditing(null); setMoving(null); reload(); } catch (e) { toast.err(errText(e)); }
  }
  if (loading && !data) return <Skeleton h={80} n={5} />;
  const done = data?.entries.filter((e) => e.status === "completed").length ?? 0;
  return (
    <>
      <ErrorBanner message={error} onRetry={reload} />
      {data?.day && <div className="panel"><div className="row"><span className="chip violet">{data.day.preparation_phases?.name ?? "Plan"}</span><span className="chip">{DAY_TYPES[data.day.day_type] ?? data.day.day_type}</span><span className="spacer" /><span className="muted">{done} of {data.entries.length} done</span></div>
        {data.day.target_text && <p className="muted" style={{ marginTop: 12 }}><b>Target:</b> {data.day.target_text}</p>}{data.day.recall_note && <p className="muted"><b>Recall:</b> {data.day.recall_note}</p>}</div>}
      {data?.tests.map((t) => <div key={t.ref_id} className="info-banner"><b>Scheduled test:</b> {t.title} {t.start_time && `· ${hhmm(t.start_time)}`} · <Link to="/tests" className="text-link" style={{ display: "inline-flex" }}>Open test centre</Link></div>)}
      <div className="panel">
        <div className="panel-heading"><h2>Sessions</h2><button className="btn small" onClick={() => setShowRef((v) => !v)}><FileText size={12} />{showRef ? "Hide" : "Show"} original plan</button></div>
        {!data?.entries.length ? <EmptyState title="Nothing scheduled" text="No plan entries exist for this date. Dates outside 12 Dec 2026 – 31 Mar 2027 have no plan." /> :
          data.entries.map((e) => (
            <div key={e.id} className={`item ${e.status === "completed" ? "done" : ""}`}>
              <div className="t">{hhmm(e.start_time) || "—"}<br />{hhmm(e.end_time)}</div>
              <div><div className="row" style={{ gap: 8 }}><i className={`slot ${e.slot}`} style={{ height: 14, alignSelf: "center" }} /><strong>{e.title}</strong></div>
                <small>{SLOT_LABEL[e.slot] ?? e.slot}{e.edited && " · edited"}{e.rescheduled_from && ` · moved from ${fmtDate(e.rescheduled_from)}`}{e.detail && ` · ${e.detail}`}</small></div>
              <span className={`session-status status-${e.status}`}>{e.status.replace("_", " ")}</span>
              <div className="row" style={{ gridColumn: "2 / -1" }}>
                {["ENG", "MATH", "SCI"].includes(e.slot) && e.status !== "completed" && <Link className="btn small" to={`/study?entry=${e.id}`}><Play size={11} />Start timer</Link>}
                {e.status !== "completed" && <button className="btn small good" onClick={() => act(e.id, "", "PATCH", { status: "completed" }, "Marked complete")}><Check size={11} />Done</button>}
                {e.status !== "missed" && e.status !== "completed" && <button className="btn small" onClick={() => act(e.id, "", "PATCH", { status: "missed" }, "Marked missed")}><CircleSlash size={11} />Missed</button>}
                {e.status === "completed" && <button className="btn small" onClick={() => act(e.id, "", "PATCH", { status: "scheduled" }, "Reopened")}>Reopen</button>}
                {e.status !== "completed" && <button className="btn small" onClick={() => setMoving(moving === e.id ? null : e.id)}><CalendarClock size={11} />Reschedule</button>}
                <button className="btn small" onClick={() => setEditing(editing === e.id ? null : e.id)}><Pencil size={11} />Edit</button>
                {e.edited && e.plan_block_id && <button className="btn small" onClick={() => act(e.id, "/reset", "POST", undefined, "Restored the original plan")}><RotateCcw size={11} />Restore original</button>}
                {e.plan_block_id === null && <button className="btn small danger" onClick={() => act(e.id, "", "DELETE", undefined, "Deleted")}>Delete</button>}
              </div>
              {moving === e.id && <MoveForm min={PLAN_START} onSubmit={(d) => act(e.id, "", "PATCH", { entry_date: d }, "Rescheduled")} />}
              {editing === e.id && <EditForm entry={e} onSubmit={(b) => act(e.id, "", "PATCH", b)} />}
            </div>))}
      </div>
      {showRef && <div className="panel"><div className="panel-heading"><h2>Original plan (read-only reference)</h2></div>
        {blocks.loading ? <Skeleton h={50} n={3} /> : (blocks.data ?? []).map((b) => <div key={b.id} className="item"><div className="t">{hhmm(b.start_time)}<br />{hhmm(b.end_time)}</div><div><strong>{b.title}</strong><small>{b.raw_text}</small></div><span className="chip">{b.slot}</span></div>)}</div>}
    </>
  );
}
function MoveForm({ min, onSubmit }: { min: string; onSubmit: (d: string) => void }) {
  const [d, setD] = useState(""); return <div className="row" style={{ gridColumn: "1 / -1" }}><input className="input" style={{ width: 160 }} type="date" min={min} value={d} onChange={(e) => setD(e.target.value)} aria-label="New date" /><button className="btn small" disabled={!d} onClick={() => onSubmit(d)}>Move</button></div>;
}
function EditForm({ entry, onSubmit }: { entry: Entry; onSubmit: (b: object) => void }) {
  const [f, setF] = useState({ title: entry.title, start_time: hhmm(entry.start_time), end_time: hhmm(entry.end_time) });
  const bad = !f.title.trim() || (!!f.start_time && !!f.end_time && f.end_time <= f.start_time);
  return <div className="row" style={{ gridColumn: "1 / -1" }}>
    <input className="input" style={{ flex: 1, minWidth: 180 }} value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
    <input className="input" style={{ width: 110 }} type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} aria-label="Start" />
    <input className="input" style={{ width: 110 }} type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} aria-label="End" />
    <button className="btn small" disabled={bad} onClick={() => onSubmit({ title: f.title.trim(), start_time: f.start_time || null, end_time: f.end_time || null })}>Save</button>
    {bad && <small className="muted">End time must be after start time.</small>}</div>;
}

function WeekView({ from, to, onPick }: { from: string; to: string; onPick: (d: string) => void }) {
  const { data, error, loading, reload } = useAsync(() => api<Entry[]>(`/student/timetable-entries?from=${from}&to=${to}`), [from, to]);
  if (loading && !data) return <Skeleton h={90} n={4} />;
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(from, i));
  return <><ErrorBanner message={error} onRetry={reload} /><div className="grid-2">{days.map((d) => { const list = (data ?? []).filter((e) => e.entry_date === d);
    return <div key={d} className="panel"><div className="panel-heading" style={{ marginBottom: 8 }}><h2>{fmtDate(d)}</h2><button className="btn small" onClick={() => onPick(d)}>Open</button></div>
      {!list.length ? <p className="muted">{d < PLAN_START || d > PLAN_END ? "Outside the plan" : "No entries"}</p> : list.filter((e) => ["ENG", "MATH", "SCI", "TEST"].includes(e.slot)).map((e) => <div key={e.id} className={`row ${e.status === "completed" ? "muted" : ""}`} style={{ padding: "6px 0", fontSize: 12 }}><i className={`slot ${e.slot}`} style={{ height: 12 }} /><span className="spacer">{e.title}</span><span className={`session-status status-${e.status}`}>{e.status.replace("_", " ")}</span></div>)}</div>; })}</div></>;
}
function MonthView({ from, to, month, selected, onPick }: { from: string; to: string; month: string; selected: string; onPick: (d: string) => void }) {
  const { data, error, loading, reload } = useAsync(() => api<CalEvent[]>(`/student/calendar?from=${from}&to=${to}`), [from, to]);
  const by = useMemo(() => { const m = new Map<string, CalEvent[]>(); (data ?? []).forEach((e) => m.set(e.event_date, [...(m.get(e.event_date) ?? []), e])); return m; }, [data]);
  const today = todayISO();
  return <><ErrorBanner message={error} onRetry={reload} /><div className="panel">{loading && !data ? <Skeleton h={320} /> : <div className="cal">
    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="h">{d.toUpperCase()}</div>)}
    {Array.from({ length: 42 }, (_, i) => addDaysISO(from, i)).map((d) => { const ev = by.get(d) ?? []; const study = ev.filter((e) => e.event_kind === "study");
      return <button key={d} className={`${d.slice(0, 7) !== month ? "out" : ""} ${d === selected ? "sel" : ""} ${d === today ? "today" : ""}`} onClick={() => onPick(d)} aria-label={fmtDate(d)}>
        <b>{Number(d.slice(8))}</b><div className="dots">{ev.some((e) => e.event_kind === "test") && <i className="test" title="Test" />}{study.length > 0 && study.every((e) => e.status === "completed") ? <i className="ok" title="All done" /> : study.some((e) => e.status === "missed") ? <i className="miss" title="Missed" /> : study.length > 0 ? <i title="Planned" /> : null}</div></button>; })}</div>}
    <p className="muted" style={{ marginTop: 12 }}>Violet = planned · green = all done · red = something missed · amber square = test. Tap a day to open it.</p></div></>;
}

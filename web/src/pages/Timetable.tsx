import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { api } from "../lib/api";

type Day = {
  plan_date: string;
  day_type: string;
  eng_target: number | null;
  math_target: number | null;
  sci_target: number | null;
  target_text: string | null;
  recall_note: string | null;
};
type Entry = {
  id: string;
  entry_date: string;
  slot: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  detail: string | null;
  status: string;
};

function indiaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

export default function Timetable() {
  const today = useMemo(indiaToday, []);
  const [days, setDays] = useState<Day[]>([]);
  const [selected, setSelected] = useState(today);
  const [blocks, setBlocks] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api<Day[]>("/reference/days")
      .then((items) => {
        if (!alive) return;
        setDays(items);
        if (!items.some((d) => d.plan_date === today) && items[0]) {
          setSelected(items[0].plan_date);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load plan dates"))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [today]);

  useEffect(() => {
    let alive = true;
    setError("");
    setBlocks([]);
    (async () => {
      try {
        // Safe for existing accounts as well as newly registered accounts.
        await api<{ synced: number }>("/student/sync-plan", { method: "POST" });
        const entries = await api<Entry[]>(`/student/timetable-entries?from=${selected}&to=${selected}`);
        if (alive) setBlocks(entries);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not load timetable entries");
      }
    })();
    return () => { alive = false; };
  }, [selected]);

  const active = days.find((d) => d.plan_date === selected);
  const index = days.findIndex((d) => d.plan_date === selected);

  return (
    <div className="page-stack">
      <section className="page-title-row">
        <div><span className="eyebrow">DAILY EXECUTION</span><h1>Study timetable</h1><p className="muted">Your personal copy of the verified study plan.</p></div>
        <div className="date-chip"><CalendarDays size={17}/>{days.length} plan days</div>
      </section>
      {error && <div className="error-banner">{error}</div>}
      <div className="panel">
        <div className="panel-heading">
          <div><span className="eyebrow">SELECT A DATE</span><h2>Plan calendar</h2></div>
          <div className="stepper">
            <button className="icon-button" disabled={index <= 0} onClick={() => setSelected(days[index - 1]!.plan_date)}><ChevronLeft/></button>
            <button className="icon-button" disabled={index < 0 || index >= days.length - 1} onClick={() => setSelected(days[index + 1]!.plan_date)}><ChevronRight/></button>
          </div>
        </div>
        <div className="date-strip">
          {days.slice(Math.max(0, index - 3), Math.min(days.length, index + 4)).map((d) =>
            <button key={d.plan_date} onClick={() => setSelected(d.plan_date)} className={`date-tile ${d.plan_date === selected ? "selected" : ""}`}>
              <small>{new Date(d.plan_date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" })}</small>
              <strong>{new Date(d.plan_date + "T00:00:00").getDate()}</strong><span>{d.day_type}</span>
            </button>
          )}
        </div>
      </div>
      {active && <div className="summary-grid">
        <div className="mini-stat"><small>ENGINEERING TARGET</small><strong>{active.eng_target ?? "—"}</strong></div>
        <div className="mini-stat"><small>MATHS TARGET</small><strong>{active.math_target ?? "—"}</strong></div>
        <div className="mini-stat"><small>SCIENCE TARGET</small><strong>{active.sci_target ?? "—"}</strong></div>
        <div className="mini-stat"><small>DAY TYPE</small><strong>{active.day_type}</strong></div>
      </div>}
      <div className="panel">
        <div className="panel-heading"><div><span className="eyebrow">{selected}</span><h2>Sessions for this day</h2></div></div>
        <div className="timeline">
          {blocks.map((b) => <div className="timeline-row" key={b.id}>
            <div className="timeline-time"><Clock3 size={14}/>{b.start_time?.slice(0,5) ?? "—"}<small>{b.end_time?.slice(0,5) ?? ""}</small></div>
            <div className={`timeline-bar bar-${b.slot.toLowerCase()}`}/>
            <div className="timeline-content"><strong>{b.title}</strong><small>{b.slot} · {b.status.replaceAll("_", " ")}{b.detail ? ` · ${b.detail}` : ""}</small></div>
          </div>)}
          {!loading && !blocks.length && <div className="empty-state">No timetable sessions are assigned to this date yet.</div>}
          {loading && <div className="empty-state">Loading your study plan…</div>}
        </div>
        {active?.target_text && <div className="source-note"><strong>Plan note</strong><p>{active.target_text}</p></div>}
      </div>
    </div>
  );
}

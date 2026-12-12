import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowRight, BookOpen, CalendarCheck, CheckCircle2, Clock3, Flame,
  Target, Timer, TrendingUp, RefreshCw
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

type Day = { plan_date: string; day_type: string; target_text?: string | null };
type Block = { id: number; slot: string; start_time: string | null; end_time?: string | null; title: string; detail?: string | null };
type Topic = { id: number; subject_id: number };
type Progress = { topic_id: number; status: string };
type Test = { id: number; label: string; test_date: string; kind: string };
type TimetableEntry = { id: string; title: string; entry_date: string; start_time: string | null; status: string };

type DashboardData = {
  todayEntries: Array<{ id: string; title: string; start_time: string | null; status: string; slot: string }>;
  topics: Topic[];
  progress: Progress[];
  tests: Test[];
  day: Day | null;
};

const dateInIndia = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());

function displayDate() {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric"
  }).format(new Date());
}

function timeLabel(value: string | null) {
  if (!value) return "Time not set";
  const [h, m] = value.slice(0, 5).split(":").map(Number);
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(2000, 0, 1, h, m));
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  async function load(force = false) {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const today = dateInIndia();
      const [days, topics, progress, tests, entries] = await Promise.all([
        api<Day[]>(`/reference/days?from=${today}&to=${today}`),
        api<Topic[]>("/reference/topics"),
        api<Progress[]>("/student/topic-progress"),
        api<Test[]>("/reference/tests"),
        api<TimetableEntry[]>(`/student/timetable-entries?from=${today}&to=${today}`),
      ]);

      const day = days[0] ?? null;
      let referenceBlocks: Block[] = [];
      if (day) referenceBlocks = await api<Block[]>(`/reference/days/${today}/blocks`);

      const personal = entries.map(entry => ({
        id: entry.id,
        title: entry.title,
        start_time: entry.start_time,
        status: entry.status,
        slot: "PERSONAL",
      }));

      const merged = personal.length ? personal : referenceBlocks.map(block => ({
        id: String(block.id),
        title: block.title,
        start_time: block.start_time,
        status: "scheduled",
        slot: block.slot,
      }));

      setData({
        todayEntries: merged.sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? "")),
        topics,
        progress,
        tests: tests.filter(test => test.test_date >= today).slice(0, 4),
        day,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your preparation data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const completed = useMemo(() => data?.progress.filter(item => item.status === "completed").length ?? 0, [data]);
  const totalTopics = data?.topics.length ?? 0;
  const percent = totalTopics ? Math.round((completed / totalTopics) * 100) : 0;
  const completedToday = data?.todayEntries.filter(item => item.status === "completed").length ?? 0;

  if (loading) {
    return <div className="dashboard-loading">
      <div className="welcome-skeleton shimmer"/>
      <div className="stat-grid">{[1,2,3,4].map(x=><div className="stat-skeleton shimmer" key={x}/>)}</div>
      <div className="panel-skeleton shimmer"/>
    </div>;
  }

  return (
    <div className="page-stack dashboard-page">
      <section className="dashboard-hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot"/> YOUR DAILY COMMAND CENTRE</span>
          <h1>Make today <em>count.</em></h1>
          <p>One focused session at a time. Your ECET preparation, clearly organized.</p>
          <div className="hero-meta"><CalendarCheck size={15}/>{displayDate()}</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/>
          <div className="hero-core"><GraduationCapIcon/></div>
          <div className="hero-float float-a"><Target size={16}/><span>Stay focused</span></div>
          <div className="hero-float float-b"><TrendingUp size={16}/><span>Keep improving</span></div>
        </div>
      </section>

      {error && <div className="error-banner dashboard-error"><span>{error}</span><button onClick={() => void load(true)}><RefreshCw size={14}/> Retry</button></div>}

      <section className="dashboard-section-head">
        <div><span className="eyebrow">YOUR PROGRESS</span><h2>Preparation at a glance</h2></div>
        <button className="quiet-button" onClick={() => void load(true)} disabled={refreshing}><RefreshCw size={14} className={refreshing ? "spin" : ""}/> Refresh</button>
      </section>

      <section className="stat-grid dashboard-stats">
        <Stat icon={<Target/>} label="Syllabus completed" value={`${completed}/${totalTopics}`} note={`${percent}% of topics completed`} tone="violet"/>
        <Stat icon={<CalendarCheck/>} label="Today's sessions" value={`${data?.todayEntries.length ?? 0}`} note={`${completedToday} completed today`} tone="blue"/>
        <Stat icon={<Flame/>} label="Today's focus" value="—" note="Study time will appear after sessions are recorded" tone="orange"/>
        <Stat icon={<CheckCircle2/>} label="Study plan" value={data?.day ? data.day.day_type : "—"} note={data?.day ? "Today's plan is available" : "No reference plan for today"} tone="green"/>
      </section>

      <section className="dashboard-main-grid">
        <div className="panel study-plan-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">TODAY'S PLAN</span><h2>Your study sessions</h2></div>
            <Link to="/timetable" className="text-link">Full timetable <ArrowRight size={15}/></Link>
          </div>
          {data?.todayEntries.length ? (
            <div className="premium-schedule">
              {data.todayEntries.map((item, index) => (
                <div className="premium-schedule-row" key={item.id}>
                  <div className="premium-time">{timeLabel(item.start_time)}</div>
                  <div className={`premium-timeline-mark mark-${index % 4}`}><span/></div>
                  <div className="premium-session">
                    <strong>{item.title}</strong>
                    <div><span className="session-subject">{item.slot}</span><span className={`session-status status-${item.status}`}>{item.status.replaceAll("_", " ")}</span></div>
                  </div>
                  {item.status === "completed" && <CheckCircle2 className="session-check" size={17}/>}
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty"><div className="empty-icon"><CalendarCheck size={22}/></div><strong>No sessions scheduled for today</strong><p>Your reference plan may not include today's date, or your personal timetable is still empty.</p><Link to="/timetable" className="text-link">Open study planner <ArrowRight size={14}/></Link></div>
          )}
        </div>

        <div className="panel progress-panel">
          <div className="panel-heading"><div><span className="eyebrow">SYLLABUS COVERAGE</span><h2>Your learning journey</h2></div><BookOpen size={19} className="panel-heading-icon"/></div>
          <div className="progress-ring-wrap">
            <div className="progress-ring" style={{ "--progress": `${percent}%` } as CSSProperties}>
              <div><strong>{percent}%</strong><span>completed</span></div>
            </div>
          </div>
          <div className="progress-summary"><strong>{completed} of {totalTopics}</strong><span>topics completed</span></div>
          <Link to="/syllabus" className="progress-link">Continue syllabus <ArrowRight size={15}/></Link>
        </div>
      </section>

      <section className="panel upcoming-panel">
        <div className="panel-heading"><div><span className="eyebrow">STAY PREPARED</span><h2>Upcoming assessments</h2></div><Link to="/tests" className="text-link">All assessments <ArrowRight size={15}/></Link></div>
        {data?.tests.length ? <div className="upcoming-grid">{data.tests.map(test => (
          <div className="upcoming-card" key={test.id}><div className="upcoming-date"><strong>{new Date(`${test.test_date}T00:00:00+05:30`).getDate()}</strong><span>{new Date(`${test.test_date}T00:00:00+05:30`).toLocaleDateString("en-IN",{month:"short",timeZone:"Asia/Kolkata"})}</span></div><div><strong>{test.label}</strong><small>{test.kind.replaceAll("_"," ")}</small></div></div>
        ))}</div> : <div className="empty-state compact-empty">No upcoming assessments are available.</div>}
      </section>
    </div>
  );
}

function Stat({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string; note: string; tone: string }) {
  return <article className={`premium-stat tone-${tone}`}><div className="premium-stat-top"><span className="premium-stat-icon">{icon}</span><span className="premium-stat-label">{label}</span></div><strong>{value}</strong><small>{note}</small></article>;
}

function GraduationCapIcon() {
  return <svg viewBox="0 0 48 48" width="42" height="42" fill="none" aria-hidden="true"><path d="M4 18 24 8l20 10-20 10L4 18Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/><path d="M12 22v10c7 6 17 6 24 0V22M44 18v12" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/><circle cx="44" cy="33" r="2" fill="currentColor"/></svg>;
}

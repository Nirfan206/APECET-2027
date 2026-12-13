import { Link } from "react-router-dom";
import { BarChart3, CalendarDays, GraduationCap, NotebookPen, Timer, ClipboardCheck } from "lucide-react";
import { useAuth } from "../state/AuthContext";

const F = [
  [CalendarDays, "The complete 110-day plan", "Every date from 12 Dec 2026 to 31 Mar 2027, five phases, 16 Sunday tests and 7 full mocks, imported exactly from your timetable and editable without losing the original."],
  [Timer, "A study timer you can trust", "Server-side timing survives refreshes and device switches. A session is only complete when you say it is."],
  [ClipboardCheck, "Tests & mock tracking", "Record scores for every diagnostic, PYQ practice, re-attempt and full mock, with section accuracy and guessed-answer tracking."],
  [BarChart3, "Honest analytics", "Charts come only from your own sessions, MCQs and scores. No filler numbers, ever."],
  [NotebookPen, "Three notebooks", "Error notebook, formula notebook and short notes, searchable and tagged by subject and topic."],
  [GraduationCap, "Built for CSE, AP ECET 2027", "13 Engineering subjects, 8 Mathematics topics, 7 Physics units and 10 Chemistry units, weighted for 200 marks."],
] as const;
export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="landing">
      <nav><div className="auth-logo"><GraduationCap size={22} />ECET 27</div><div className="row">{user ? <Link className="primary-button" to="/">Open workspace</Link> : <><Link className="btn" to="/login">Sign in</Link><Link className="primary-button" to="/login?mode=signup">Get started</Link></>}</div></nav>
      <section className="hero"><span className="eyebrow"><i className="eyebrow-dot" />AP ECET 2027 · COMPUTER SCIENCE & ENGINEERING</span>
        <h1>Precision for every <em>study hour</em>.</h1>
        <p className="lead">A preparation workspace built around one verified plan: 5 focused hours a day, a recall session every night, tests every Sunday and a revision-only finish, so you always know what to do next.</p>
        <div className="row" style={{ marginTop: 28 }}><Link className="primary-button" to={user ? "/" : "/login?mode=signup"}>{user ? "Continue preparing" : "Create your free account"}</Link>{!user && <Link className="btn" to="/login">I already have an account</Link>}</div></section>
      <section className="features">{F.map(([Icon, t, d]) => <div key={t} className="panel"><div className="empty-icon" style={{ margin: 0 }}><Icon size={20} /></div><b>{t}</b><p className="muted">{d}</p></div>)}</section>
    </div>
  );
}

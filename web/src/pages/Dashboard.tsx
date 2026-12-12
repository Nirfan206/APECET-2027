
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Flame,
  Target,
  Clock3,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../state/AuthContext";

type TodayEntry = {
  id: string;
  title: string;
  start_time: string | null;
  status: string;
  slot: string;
};

type TopicProgress = {
  status: string;
  first_pass_done: boolean;
};

type UpcomingTest = {
  id: number;
  label: string;
  test_date: string;
  kind: string;
};

type Overview = {
  todayEntries: TodayEntry[];
  topicProgress: TopicProgress[];
  upcomingTests: UpcomingTest[];
  streak: {
    current_streak: number;
    best_streak: number;
  } | null;
};

function prettyTime(time: string | null) {
  return time ? time.slice(0, 5) : "Time not set";
}

function getTodayDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export default function Dashboard() {
  const { demoMode } = useAuth();

  const [data, setData] = useState<Overview>({
    todayEntries: [],
    topicProgress: [],
    upcomingTests: [],
    streak: null,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        const today = getTodayDate();

        const [
          days,
          topics,
          progress,
          tests,
          timetable,
        ] = await Promise.all([
          api<any[]>(
            `/reference/days?from=${today}&to=${today}`
          ),
          api<any[]>("/reference/topics"),
          api<any[]>("/student/topic-progress"),
          api<any[]>("/reference/tests"),
          api<any[]>(
            `/student/timetable-entries?from=${today}&to=${today}`
          ),
        ]);

        let todayEntries: TodayEntry[] = (timetable ?? []).map(
          (item: any) => ({
            id: String(item.id),
            title: item.title ?? "Study session",
            start_time: item.start_time ?? null,
            status: item.status ?? "scheduled",
            slot: item.slot ?? "STUDY",
          })
        );

        // Load the reference study blocks if no personal
        // timetable entries exist for today.
        if (todayEntries.length === 0 && days?.length > 0) {
          const day = days[0];

          const blocks = await api<any[]>(
            `/reference/days/${day.id}/blocks`
          );

          todayEntries = (blocks ?? []).map(
            (item: any, index: number) => ({
              id: String(item.id ?? index),
              title: item.title ?? item.name ?? "Study session",
              start_time: item.start_time ?? null,
              status: item.status ?? "planned",
              slot: item.slot ?? item.subject_code ?? "STUDY",
            })
          );
        }

        const todayTests = (tests ?? [])
          .filter((test: any) => {
            return (
              test.test_date &&
              test.test_date >= today
            );
          })
          .sort((a: any, b: any) =>
            a.test_date.localeCompare(b.test_date)
          )
          .slice(0, 5)
          .map((test: any) => ({
            id: Number(test.id),
            label: test.label ?? test.name ?? "Assessment",
            test_date: test.test_date,
            kind: test.kind ?? "practice",
          }));

        todayEntries.sort((a, b) => {
          if (!a.start_time) return 1;
          if (!b.start_time) return -1;
          return a.start_time.localeCompare(b.start_time);
        });

        if (!active) return;

        setData({
          todayEntries,
          topicProgress: progress ?? [],
          upcomingTests: todayTests,
          streak: null,
        });
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load dashboard data."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, [demoMode]);

  const total = data.topicProgress.length;

  const completed = data.topicProgress.filter(
    (topic) => topic.status === "completed"
  ).length;

  const progressPercentage =
    total > 0 ? Math.round((completed / total) * 100) : 0;

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="page-stack">
      {/* Welcome section */}
      <section className="welcome-row">
        <div>
          <span className="eyebrow">
            YOUR DAILY COMMAND CENTRE
          </span>

          <h1>Good to see you.</h1>

          <p className="muted">
            Small, consistent sessions make a big difference.
            Focus on today's plan.
          </p>
        </div>

        <div className="date-chip">
          <CalendarCheck size={17} />
          {today}
        </div>
      </section>

      {/* Error message */}
      {error && (
        <div className="error-banner">
          {error}
        </div>
      )}

      {/* Loading message */}
      {loading && (
        <div className="info-banner">
          Loading your study dashboard...
        </div>
      )}

      {/* Statistics */}
      <section className="stat-grid">
        <Stat
          icon={<Target />}
          label="Topics completed"
          value={loading ? "..." : `${completed}/${total}`}
          note={`${progressPercentage}% syllabus progress`}
        />

        <Stat
          icon={<Flame />}
          label="Current streak"
          value="—"
          note="Study streak data unavailable"
        />

        <Stat
          icon={<Clock3 />}
          label="Today's sessions"
          value={
            loading
              ? "..."
              : String(data.todayEntries.length)
          }
          note="Planned study blocks"
        />

        <Stat
          icon={<CheckCircle2 />}
          label="Best streak"
          value="—"
          note="Study streak data unavailable"
        />
      </section>

      {/* Main content */}
      <section className="content-grid">
        {/* Today's timetable */}
        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">TODAY</span>
              <h2>Your study plan</h2>
            </div>

            <Link
              to="/timetable"
              className="text-link"
            >
              Full timetable
              <ArrowUpRight size={15} />
            </Link>
          </div>

          <div className="schedule-list">
            {loading ? (
              <div className="empty-state">
                Loading today's sessions...
              </div>
            ) : data.todayEntries.length > 0 ? (
              data.todayEntries.map((item, index) => (
                <div
                  className="schedule-item"
                  key={item.id}
                >
                  <div className="schedule-time">
                    {prettyTime(item.start_time)}
                  </div>

                  <div
                    className={`schedule-dot dot-${index % 3}`}
                  />

                  <div className="schedule-detail">
                    <strong>{item.title}</strong>

                    <small>
                      {item.slot} ·{" "}
                      {item.status.replace(/_/g, " ")}
                    </small>
                  </div>

                  <span className="status-pill">
                    {item.status.replace(/_/g, " ")}
                  </span>
                </div>
              ))
            ) : (
              <div className="empty-state">
                No timetable blocks found for today.
              </div>
            )}
          </div>
        </div>

        {/* Focus mode */}
        <div className="panel focus-panel">
          <div className="focus-icon">
            <Clock3 size={23} />
          </div>

          <span className="eyebrow">
            FOCUS MODE
          </span>

          <h2>One session at a time.</h2>

          <p className="muted">
            Start a focused study block and record
            your actual study time.
          </p>

          <Link
            className="primary-button"
            to="/timetable"
          >
            Open timetable
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </section>

      {/* Upcoming tests */}
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">UP NEXT</span>
            <h2>Upcoming tests</h2>
          </div>

          <Link
            to="/tests"
            className="text-link"
          >
            View all
            <ArrowUpRight size={15} />
          </Link>
        </div>

        <div className="test-list">
          {loading ? (
            <div className="empty-state">
              Loading upcoming tests...
            </div>
          ) : data.upcomingTests.length > 0 ? (
            data.upcomingTests.map((test) => (
              <div
                className="test-row"
                key={test.id}
              >
                <div className="test-icon">
                  <BookOpen size={18} />
                </div>

                <div className="test-name">
                  <strong>{test.label}</strong>

                  <small>
                    {test.kind.replace(/_/g, " ")}
                  </small>
                </div>

                <time>
                  {new Date(
                    `${test.test_date.slice(0, 10)}T00:00:00`
                  ).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                  })}
                </time>
              </div>
            ))
          ) : (
            <div className="empty-state">
              No upcoming tests available.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  note,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-icon">
        {icon}
      </div>

      <span>{label}</span>

      <strong>{value}</strong>

      <small>{note}</small>
    </div>
  );
}

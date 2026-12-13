import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  BookOpen, CalendarDays, ClipboardCheck, LayoutDashboard, LogOut, NotebookPen, PanelLeftClose, PanelLeftOpen, GraduationCap, Menu, X,
  Timer, ListChecks, Repeat, LineChart, Bell, Settings as SettingsIcon, Sun, Moon
} from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../state/AuthContext";
import { api, clearApiCache } from "../lib/api";
import { useInterval } from "../lib/hooks";
import { setTheme } from "../state/theme";

const links = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/timetable", label: "Study planner", icon: CalendarDays },
  { to: "/syllabus", label: "Syllabus", icon: BookOpen },
  { to: "/tests", label: "Tests & mocks", icon: ClipboardCheck },
  { to: "/study", label: "Study timer", icon: Timer },
  { to: "/practice", label: "MCQ practice", icon: ListChecks },
  { to: "/revision", label: "Revision", icon: Repeat },
  { to: "/notes", label: "My notes", icon: NotebookPen },
  { to: "/analytics", label: "Analytics", icon: LineChart },
  { to: "/alarms", label: "Alarms", icon: Bell },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [dark, setDark] = useState(() => document.documentElement.getAttribute("data-theme") !== "light");
  const loadUnread = () => { clearApiCache("/personal/notifications/unread-count"); api<{ count: number }>("/personal/notifications/unread-count").then((r) => setUnread(r.count)).catch(() => {}); };
  useEffect(loadUnread, []);
  useInterval(loadUnread, 60_000);
  function flipTheme() { const next = dark ? "light" : "dark"; setTheme(next); setDark(!dark); api("/personal/settings", { method: "PATCH", body: JSON.stringify({ theme: next }) }).catch(() => {}); }

  async function logout() {
    await signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "mobile-nav-open" : ""}`}>
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><GraduationCap size={22} /></div>
          {!collapsed && <div className="brand-copy"><strong>ECET<span>27</span></strong><small>PREPARATION SPACE</small></div>}
          <button className="mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={18}/></button>
        </div>

        <div className="sidebar-label">{!collapsed && "YOUR WORKSPACE"}</div>
        <nav className="primary-nav">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} />
              {!collapsed && <span>{label}</span>}
              {!collapsed && to === "/" && <i className="nav-active-indicator" />}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="user-avatar">{(user?.email?.[0] ?? "S").toUpperCase()}</div>
          {!collapsed && <div className="user-meta"><strong>{user?.email ?? "Student"}</strong><small>Personal study account</small></div>}
          <button className="icon-button logout" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>
        </div>
        <button className="collapse-button" onClick={() => setCollapsed(v => !v)} aria-label="Toggle sidebar">
          {collapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
        </button>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
            <div><span className="topbar-kicker">YOUR PREPARATION, ORGANIZED</span><div className="topbar-title">AP ECET 2027</div></div>
          </div>
          <div className="topbar-right"><button className="icon-button" onClick={flipTheme} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title="Toggle theme">{dark ? <Sun size={16}/> : <Moon size={16}/>}</button><button className="icon-button" style={{ position: "relative" }} onClick={() => navigate("/alarms")} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}><Bell size={16}/>{unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}</button><span className="topbar-divider"/><span className="live-dot"/><span>Study workspace</span><span className="topbar-divider"/><span className="topbar-date">{new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",weekday:"short",day:"2-digit",month:"short"}).format(new Date())}</span></div>
        </header>
        <div className="page-content"><Outlet /></div>
      </main>
    </div>
  );
}

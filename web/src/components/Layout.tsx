import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { BookOpen, CalendarDays, ClipboardCheck, LayoutDashboard, LogOut, NotebookPen, PanelLeftClose, PanelLeftOpen, Timer, GraduationCap } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../state/AuthContext";

const links = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/timetable", label: "Timetable", icon: CalendarDays },
  { to: "/syllabus", label: "Syllabus", icon: BookOpen },
  { to: "/tests", label: "Tests & mocks", icon: ClipboardCheck },
  { to: "/notes", label: "My notes", icon: NotebookPen }
];

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const { signOut, user, demoMode } = useAuth();
  const navigate = useNavigate();
  async function logout() { await signOut(); navigate("/login"); }

  return <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><GraduationCap size={22}/></div>
        {!collapsed && <div><strong>ECET 2027</strong><small>SMART PREPARATION</small></div>}
      </div>
      <button className="collapse-button" onClick={() => setCollapsed(v => !v)} aria-label="Toggle sidebar">
        {collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}
      </button>
      <div className="nav-caption">{!collapsed && "WORKSPACE"}</div>
      <nav>{links.map(({to,label,icon:Icon,end}) =>
        <NavLink key={to} to={to} end={end} title={collapsed ? label : undefined} className={({isActive}) => `nav-link ${isActive ? "active" : ""}`}>
          <Icon size={19}/>{!collapsed && <span>{label}</span>}
        </NavLink>
      )}</nav>
      <div className="sidebar-bottom">
        <div className="user-avatar">{(user?.email?.[0] ?? "I").toUpperCase()}</div>
        {!collapsed && <div className="user-meta"><strong>{demoMode ? "Demo student" : user?.email}</strong><small>{demoMode ? "Preview account" : "Student account"}</small></div>}
        <button className="icon-button logout" onClick={logout} title="Sign out"><LogOut size={17}/></button>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        <div><span className="topbar-kicker">YOUR PREPARATION, ORGANIZED</span><div className="topbar-title">AP ECET 2027</div></div>
        <div className="topbar-right"><span className="live-dot"/><span>Study workspace</span></div>
      </header>
      <div className="page-content"><Outlet/></div>
    </main>
  </div>;
}

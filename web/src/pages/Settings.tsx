import { useEffect, useState } from "react";
import { KeyRound, Moon, Sun, Monitor } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { supabase } from "../lib/supabase";
import { useAuth } from "../state/AuthContext";
import { getTheme, setTheme, type ThemePref } from "../state/theme";
import { ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Profile = { display_name: string | null; timezone: string; exam_date: string | null };
type Pref = { type: string; enabled: boolean; lead_minutes: number | null; channel_inapp: boolean; channel_push: boolean; channel_email: boolean };
type Settings = { quiet_start: string | null; quiet_end: string | null; sound: string; theme: ThemePref };
const LABEL = (t: string) => t.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const ZONES = ["Asia/Kolkata", "UTC", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York"];

export default function Settings() {
  const toast = useToast(); const { user } = useAuth(); const [theme, setT] = useState<ThemePref>(getTheme());
  const { data, error, loading, reload } = useAsync(async () => { const [p, pr, s] = await Promise.all([api<Profile>("/student/profile"), api<Pref[]>("/personal/notification-preferences"), api<Settings>("/personal/settings")]); return { p, pr, s }; }, []);
  const [p, setP] = useState<Profile | null>(null); const [prefs, setPrefs] = useState<Pref[]>([]); const [quiet, setQuiet] = useState({ s: "", e: "" });
  useEffect(() => { if (data) { setP(data.p); setPrefs(data.pr); setQuiet({ s: data.s.quiet_start?.slice(0, 5) ?? "", e: data.s.quiet_end?.slice(0, 5) ?? "" }); } }, [data]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); } catch (e) { toast.err(errText(e)); } };
  if (loading && !data) return <Skeleton h={160} n={3} />;
  return (
    <div className="page-stack">
      <PageHead kicker="ACCOUNT" title="Settings" sub={user?.email ?? ""} />
      <ErrorBanner message={error} onRetry={reload} />
      {p && <div className="grid-2">
        <div className="panel"><div className="panel-heading"><h2>Profile</h2></div><div className="stack-gap">
          <label className="field">Display name<input value={p.display_name ?? ""} maxLength={100} onChange={(e) => setP({ ...p, display_name: e.target.value })} /></label>
          <label className="field">Timezone<select value={p.timezone} onChange={(e) => setP({ ...p, timezone: e.target.value })}>{[...new Set([p.timezone, ...ZONES])].map((z) => <option key={z}>{z}</option>)}</select></label>
          <label className="field">Exam date <small className="muted">(set it when the official date is announced)</small><input type="date" value={p.exam_date ?? ""} onChange={(e) => setP({ ...p, exam_date: e.target.value || null })} /></label>
          <div><button className="primary-button" onClick={() => run(() => api("/student/profile", { method: "PATCH", body: JSON.stringify({ display_name: p.display_name?.trim() || null, timezone: p.timezone, exam_date: p.exam_date }) }), "Profile saved")}>Save profile</button></div></div></div>
        <div className="panel"><div className="panel-heading"><h2>Appearance</h2></div>
          <div className="seg">{([["system", Monitor, "System"], ["dark", Moon, "Dark"], ["light", Sun, "Light"]] as const).map(([k, Icon, l]) => <button key={k} className={theme === k ? "on" : ""} onClick={() => { setT(k); setTheme(k); api("/personal/settings", { method: "PATCH", body: JSON.stringify({ theme: k }) }).catch(() => {}); }}><Icon size={12} style={{ verticalAlign: -2, marginRight: 5 }} />{l}</button>)}</div>
          <div className="panel-heading" style={{ marginTop: 26 }}><h2>Security</h2></div>
          <p className="muted" style={{ marginBottom: 12 }}>We will email a secure link to change your password.</p>
          <button className="btn" disabled={!supabase || !user?.email} onClick={() => run(async () => { const { error } = await supabase!.auth.resetPasswordForEmail(user!.email!, { redirectTo: `${window.location.origin}/reset-password` }); if (error) throw error; }, "Password reset email sent")}><KeyRound size={13} />Send password reset email</button></div>
      </div>}
      <div className="panel"><div className="panel-heading"><h2>Notification preferences</h2></div>
        <div className="info-banner" style={{ marginBottom: 14 }}>These preferences are saved to your account. Automatic reminders and browser push delivery need a background scheduler and a push service worker, which are not part of this release yet, so nothing will be sent until they are added.</div>
        <div className="row" style={{ marginBottom: 14, alignItems: "flex-end" }}><label className="field">Quiet hours from<input type="time" value={quiet.s} onChange={(e) => setQuiet({ ...quiet, s: e.target.value })} /></label><label className="field">to<input type="time" value={quiet.e} onChange={(e) => setQuiet({ ...quiet, e: e.target.value })} /></label>
          <button className="btn" onClick={() => run(() => api("/personal/settings", { method: "PATCH", body: JSON.stringify({ quiet_start: quiet.s || null, quiet_end: quiet.e || null }) }), "Quiet hours saved")}>Save</button></div>
        {prefs.map((x) => <div key={x.type} className="item" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><div><strong>{LABEL(x.type)}</strong></div>
          <span className="row"><label className="row" style={{ fontSize: 11 }}><input type="checkbox" checked={x.enabled} onChange={(e) => { setPrefs(prefs.map((y) => (y.type === x.type ? { ...y, enabled: e.target.checked } : y))); run(() => api(`/personal/notification-preferences/${x.type}`, { method: "PATCH", body: JSON.stringify({ enabled: e.target.checked }) }), e.target.checked ? "Enabled" : "Disabled"); }} />On</label>
            {x.lead_minutes !== null && <label className="row" style={{ fontSize: 11 }}>lead<input className="input" style={{ width: 62, padding: 5 }} type="number" min={0} max={120} defaultValue={x.lead_minutes} onBlur={(e) => { const v = Math.min(120, Math.max(0, Number(e.target.value) || 0)); if (v !== x.lead_minutes) run(() => api(`/personal/notification-preferences/${x.type}`, { method: "PATCH", body: JSON.stringify({ lead_minutes: v }) }), "Saved"); }} />min</label>}</span></div>)}</div>
    </div>
  );
}

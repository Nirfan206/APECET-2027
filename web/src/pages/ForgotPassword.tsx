import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { GraduationCap } from "lucide-react";
import { supabase } from "../lib/supabase";

export function ForgotPassword() {
  const [email, setEmail] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!supabase) return setErr("Authentication is not configured."); setBusy(true); setErr(""); setMsg("");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false); if (error) setErr(error.message); else setMsg("If an account exists for that email, a reset link is on its way. Check your inbox.");
  }
  return <div className="auth-page"><div className="auth-visual"><div className="auth-logo"><GraduationCap size={22} />ECET 27</div><div className="auth-copy"><h1>Back on <em>track</em>.</h1><p>We will email you a secure link to choose a new password.</p></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>Reset password</h2><p className="muted">Enter the email you registered with.</p>
      <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      {err && <div className="error-banner" role="alert">{err}</div>}{msg && <div className="info-banner" role="status">{msg}</div>}
      <button className="primary-button full" disabled={busy || !email}>{busy ? "Sending" : "Send reset link"}</button><div className="auth-switch"><Link to="/login" style={{ color: "#aebaff", fontWeight: 700 }}>Back to sign in</Link></div></form></div></div>;
}
export function ResetPassword() {
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!supabase) return; if (pw !== pw2) return setErr("The two passwords do not match.");
    setBusy(true); setErr(""); const { data } = await supabase.auth.getSession();
    if (!data.session) { setBusy(false); return setErr("This reset link has expired or was already used. Request a new one."); }
    const { error } = await supabase.auth.updateUser({ password: pw }); setBusy(false); if (error) setErr(error.message); else setMsg("Password updated. You can now continue to your workspace.");
  }
  return <div className="auth-page"><div className="auth-visual"><div className="auth-logo"><GraduationCap size={22} />ECET 27</div><div className="auth-copy"><h1>Choose a new <em>password</em>.</h1></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>New password</h2>
      <label>New password<input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" /></label>
      <label>Confirm password<input type="password" required minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
      {err && <div className="error-banner" role="alert">{err}</div>}{msg && <div className="info-banner" role="status">{msg} <Link to="/" style={{ color: "#aebaff", fontWeight: 700 }}>Open workspace</Link></div>}
      <button className="primary-button full" disabled={busy || !!msg}>{busy ? "Saving" : "Update password"}</button></form></div></div>;
}

import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, GraduationCap } from "lucide-react";
import { useAuth } from "../state/AuthContext";

export default function Login() {
  const { user, signIn, signUp, supabaseConfigured } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">(() => (new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "login"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);

    try {
      if (mode === "login") {
        await signIn(email.trim(), password);
        navigate("/", { replace: true });
      } else {
        await signUp(email.trim(), password, name.trim());
        setMessage(
          "Account created. If email confirmation is enabled in Supabase, check your inbox and confirm your email before signing in."
        );
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-visual">
        <div className="auth-logo"><GraduationCap size={24} /> ECET 2027</div>
        <div className="auth-copy">
          <span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span>
          <h1>Prepare with<br /><em>purpose.</em></h1>
          <p>A focused workspace for your AP ECET preparation — plan your day, track progress, and build consistency.</p>
        </div>
        <div className="auth-visual-footer">PLAN SMARTER · PRACTICE BETTER · IMPROVE DAILY</div>
      </div>

      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit}>
          <span className="eyebrow">STUDENT WORKSPACE</span>
          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="muted">
            {mode === "login"
              ? "Sign in to continue your preparation."
              : "Set up your personal ECET preparation space."}
          </p>

          {!supabaseConfigured && (
            <div className="info-banner">
              Authentication is not configured yet. Add VITE_SUPABASE_URL and
              VITE_SUPABASE_ANON_KEY in Render → frontend service → Environment,
              then redeploy this Static Site.
            </div>
          )}

          {mode === "signup" && (
            <label>
              Display name
              <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Your name" />
            </label>
          )}

          <label>
            Email address
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" autoComplete="email" />
          </label>

          <label>
            Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters" autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </label>

          {error && <div className="error-banner">{error}</div>}
          {message && <div className="info-banner">{message}</div>}

          <button className="primary-button full" disabled={busy || !supabaseConfigured}>
            {busy ? "Please wait" : mode === "login" ? "Sign in" : "Create account"}
            <ArrowRight size={17} />
          </button>

          {mode === "login" && <div className="auth-switch"><a href="/forgot-password" style={{ color: "#aebaff", fontWeight: 700 }}>Forgot your password?</a></div>}
          <div className="auth-switch">
            {mode === "login" ? "New here?" : "Already registered?"}{" "}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setError("");
                setMessage("");
              }}
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Inbox, RefreshCw } from "lucide-react";

export function Skeleton({ h = 90, n = 1 }: { h?: number; n?: number }) {
  return <div className="stack-gap">{Array.from({ length: n }, (_, i) => <div key={i} className="shimmer" style={{ height: h }} />)}</div>;
}
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="dashboard-empty compact-empty"><div className="empty-icon"><Inbox size={20} /></div><strong>{title}</strong>{text && <p>{text}</p>}{action}</div>;
}
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  if (!message) return null;
  return <div className="error-banner dashboard-error" role="alert"><span><AlertCircle size={14} style={{ verticalAlign: -2, marginRight: 6 }} />{message}</span>{onRetry && <button onClick={onRetry}><RefreshCw size={12} />Retry</button>}</div>;
}
export function PageHead({ kicker, title, sub, right }: { kicker: string; title: string; sub?: string; right?: ReactNode }) {
  return <div className="page-title-row"><div><span className="eyebrow">{kicker}</span><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{right}</div>;
}
export function Progress({ value, label }: { value: number; label?: string }) {
  return <div className="progress-track" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}><span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>;
}

type Toast = { id: number; kind: "ok" | "err"; text: string };
const ToastCtx = createContext<{ ok: (t: string) => void; err: (t: string) => void }>({ ok: () => {}, err: () => {} });
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Date.now() + Math.random(); setList((l) => [...l.slice(-3), { id, kind, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={{ ok: (t) => push("ok", t), err: (t) => push("err", t) }}>
      {children}
      <div className="toast-stack" aria-live="polite">{list.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.kind === "ok" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}
export const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

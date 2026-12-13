import { useEffect, useState } from "react";
import { Pencil, Search, Star, Trash2 } from "lucide-react";
import { api, apiMeta } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, fmtDate } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Note = { id: string; notebook: "error" | "formula" | "short"; subject_id: number | null; topic_id: number | null; title: string | null; body: string | null; error_type: string | null; starred: boolean; created_at: string };
type Topic = { id: number; name: string; subject_id: number };
const BOOKS = { error: "Error notebook", formula: "Formulas & concepts", short: "Short notes" } as const;
const ERR = ["concept", "calculation", "silly", "time", "guess", "formula"];
const blank = { title: "", body: "", subject: "", topic: "", errorType: "", starred: false };

export default function Notes() {
  const toast = useToast(); const [book, setBook] = useState<keyof typeof BOOKS>("error"); const [q, setQ] = useState(""); const [dq, setDq] = useState(""); const [starred, setStarred] = useState(false); const [page, setPage] = useState(1);
  const [f, setF] = useState(blank); const [editId, setEditId] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setDq(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const topics = useAsync(() => api<Topic[]>("/reference/topics"), []);
  const notes = useAsync(() => apiMeta<Note[]>(`/personal/notes?notebook=${book}&page=${page}&limit=10${starred ? "&starred=true" : ""}${dq ? `&q=${encodeURIComponent(dq)}` : ""}`), [book, page, starred, dq]);
  const tList = (topics.data ?? []).filter((t) => !f.subject || t.subject_id === Number(f.subject));
  const reset = () => { setF(blank); setEditId(null); };
  async function save() {
    setBusy(true);
    const body = { notebook: book, title: f.title.trim() || null, body: f.body.trim() || null, subject_id: f.subject ? Number(f.subject) : null, topic_id: f.topic ? Number(f.topic) : null, starred: f.starred, ...(book === "error" ? { error_type: f.errorType || null } : {}) };
    try { await api(editId ? `/personal/notes/${editId}` : "/personal/notes", { method: editId ? "PATCH" : "POST", body: JSON.stringify(body) }); toast.ok(editId ? "Note updated" : "Note saved"); reset(); notes.reload(); }
    catch (e) { toast.err(errText(e)); } finally { setBusy(false); }
  }
  async function del(id: string) { try { await api(`/personal/notes/${id}`, { method: "DELETE" }); toast.ok("Note deleted"); notes.reload(); } catch (e) { toast.err(errText(e)); } }
  async function star(n: Note) { try { await api(`/personal/notes/${n.id}`, { method: "PATCH", body: JSON.stringify({ starred: !n.starred }) }); notes.reload(); } catch (e) { toast.err(errText(e)); } }
  const edit = (n: Note) => { setEditId(n.id); setF({ title: n.title ?? "", body: n.body ?? "", subject: n.subject_id ? String(n.subject_id) : "", topic: n.topic_id ? String(n.topic_id) : "", errorType: n.error_type ?? "", starred: n.starred }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  return (
    <div className="page-stack">
      <PageHead kicker="NOTEBOOKS" title="My notes" sub="Three notebooks from your plan: log every mistake, keep formulas, and build one-page summaries." />
      <div className="subject-tabs" role="tablist">{(Object.keys(BOOKS) as (keyof typeof BOOKS)[]).map((b) => <button key={b} role="tab" aria-selected={book === b} className={book === b ? "active" : ""} onClick={() => { setBook(b); setPage(1); reset(); }}>{BOOKS[b]}</button>)}</div>
      <div className="notes-layout">
        <div className="panel note-form"><div className="panel-heading"><h2>{editId ? "Edit note" : "New note"}</h2>{editId && <button className="btn small" onClick={reset}>Cancel</button>}</div>
          <label>Title<input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={book === "error" ? "Question or concept you got wrong" : "Title"} /></label>
          <div className="grid-2"><label>Subject<select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value, topic: "" })}><option value="">None</option>{Object.entries(SUBJECTS).map(([id, v]) => <option key={id} value={id}>{v.name}</option>)}</select></label>
            <label>Topic<select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="">None</option>{tList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>
          {book === "error" && <label>Error type<select value={f.errorType} onChange={(e) => setF({ ...f, errorType: e.target.value })}><option value="">Not classified</option>{ERR.map((x) => <option key={x} value={x}>{x[0]!.toUpperCase() + x.slice(1)}</option>)}</select></label>}
          <label>{book === "error" ? "Right answer and the rule to remember" : "Content"}<textarea rows={7} maxLength={30000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
          <label className="row"><input type="checkbox" checked={f.starred} onChange={(e) => setF({ ...f, starred: e.target.checked })} />Star as important</label>
          <button className="primary-button full" disabled={busy || (!f.title.trim() && !f.body.trim())} onClick={save}>{editId ? "Update note" : "Save note"}</button></div>
        <div className="panel"><div className="row" style={{ marginBottom: 12 }}><div className="search-box spacer" style={{ marginBottom: 0 }}><Search size={14} /><input placeholder="Search titles and content" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" /></div>
          <label className="row" style={{ fontSize: 11 }}><input type="checkbox" checked={starred} onChange={(e) => { setStarred(e.target.checked); setPage(1); }} />Starred only</label></div>
          <ErrorBanner message={notes.error} onRetry={notes.reload} />
          {notes.loading && !notes.data ? <Skeleton h={80} n={3} /> : !notes.data?.data.length ? <EmptyState title={dq || starred ? "No notes match" : "No notes yet"} text={dq || starred ? "Try a different search." : "Write your first note on the left."} /> :
            notes.data.data.map((n) => <div key={n.id} className="note-card"><div><span className="row" style={{ gap: 6 }}>{n.subject_id && <span className="chip violet">{SUBJECTS[n.subject_id]?.short}</span>}{n.error_type && <span className="chip amber">{n.error_type.toUpperCase()}</span>}<time>{fmtDate(n.created_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</time></span>
              <span className="row" style={{ gap: 4 }}><button className="icon-button" aria-label={n.starred ? "Unstar" : "Star"} onClick={() => star(n)}><Star size={14} fill={n.starred ? "#f4c75f" : "none"} color={n.starred ? "#f4c75f" : undefined} /></button><button className="icon-button" aria-label="Edit" onClick={() => edit(n)}><Pencil size={14} /></button><button className="icon-button" aria-label="Delete" onClick={() => del(n.id)}><Trash2 size={14} /></button></span></div>
              {n.title && <h3>{n.title}</h3>}{n.body && <p>{n.body}</p>}</div>)}
          {(notes.data?.meta?.totalPages ?? 1) > 1 && <div className="row" style={{ marginTop: 12 }}><button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="muted">Page {page} of {notes.data?.meta?.totalPages}</span><button className="btn small" disabled={page >= (notes.data?.meta?.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Next</button></div>}</div>
      </div>
    </div>
  );
}

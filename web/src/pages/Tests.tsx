import { useMemo, useState } from "react";
import { ClipboardCheck, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { SUBJECTS, daysUntil, fmtDate, hhmm, pct } from "../lib/format";
import { EmptyState, ErrorBanner, PageHead, Skeleton, errText, useToast } from "../components/ui";

type Test = { id: number; test_date: string; label: string; kind: string; paper_label: string | null; is_synthetic: boolean; total_qs: number | null; eng_qs: number | null; math_qs: number | null; phy_qs: number | null; chem_qs: number | null; duration_min: number | null; start_time: string | null; target_score: number | null; target_text: string | null; ambiguity_note: string | null; coverage_text: string | null };
type Sec = { subject_id: number; attempted: number; correct: number; incorrect: number; skipped: number; guessed: number; minutes_used: number | null };
type Result = { id: string; test_id: number; attempt_no: number; taken_at: string | null; total_score: number | null; guessed_count: number | null; minutes_used: number | null; test_section_results: Sec[] };
const KINDS: Record<string, string> = { diagnostic: "Diagnostic", pyq_practice: "PYQ practice", pyq_reattempt: "PYQ re-attempt", mock_practice: "Mock practice", full_mock: "Full mock", sectional: "Sectional day" };
const qsOf = (t: Test, id: number) => [null, t.eng_qs, t.math_qs, t.phy_qs, t.chem_qs][id] as number | null;

export default function Tests() {
  const toast = useToast(); const [kind, setKind] = useState("all"); const [when, setWhen] = useState<"all" | "upcoming" | "past">("all"); const [entering, setEntering] = useState<{ test: Test; result: Result } | null>(null);
  const { data, error, loading, reload } = useAsync(async () => { const [tests, results] = await Promise.all([api<Test[]>("/reference/tests"), api<Result[]>("/activity/test-results")]); return { tests, results }; }, []);
  const list = useMemo(() => (data?.tests ?? []).filter((t) => (kind === "all" || t.kind === kind) && (when === "all" || (when === "upcoming" ? daysUntil(t.test_date) >= 0 : daysUntil(t.test_date) < 0))), [data, kind, when]);
  async function record(t: Test) { try { const result = await api<Result>("/activity/test-results", { method: "POST", body: JSON.stringify({ test_id: t.id }) }); setEntering({ test: t, result: { ...result, test_section_results: [] } }); } catch (e) { toast.err(errText(e)); } }
  async function remove(id: string) { try { await api(`/activity/test-results/${id}`, { method: "DELETE" }); toast.ok("Attempt deleted"); reload(); } catch (e) { toast.err(errText(e)); } }
  return (
    <div className="page-stack">
      <PageHead kicker="ASSESSMENTS" title="Tests & mocks" sub="The full schedule from your plan. Enter your own scores after each sitting; this app stores marks you report and never contains question papers." />
      <div className="row"><div className="seg">{(["all", "upcoming", "past"] as const).map((w) => <button key={w} className={when === w ? "on" : ""} onClick={() => setWhen(w)}>{w[0]!.toUpperCase() + w.slice(1)}</button>)}</div>
        <select className="input" style={{ width: 190 }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filter by type"><option value="all">All types</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><span className="muted">{list.length} of {data?.tests.length ?? 0}</span></div>
      <ErrorBanner message={error} onRetry={reload} />
      {entering && <ScoreForm {...entering} onClose={() => setEntering(null)} onSaved={() => { setEntering(null); toast.ok("Scores saved"); reload(); }} />}
      {loading && !data ? <Skeleton h={110} n={4} /> : !list.length ? <EmptyState title="No tests match" text="Try a different filter." /> : list.map((t) => {
        const attempts = (data?.results ?? []).filter((r) => r.test_id === t.id), d = daysUntil(t.test_date);
        return (
          <div key={t.id} className="panel">
            <div className="row"><div className="upcoming-date"><strong>{Number(t.test_date.slice(8))}</strong><span>{fmtDate(t.test_date, { month: "short" })}</span></div>
              <div className="spacer"><strong style={{ fontSize: 14 }}>{t.label}</strong><div className="row" style={{ marginTop: 6 }}><span className="chip violet">{KINDS[t.kind] ?? t.kind}</span>{t.is_synthetic && <span className="chip amber">SYNTHETIC PAPER</span>}<span className="chip">{fmtDate(t.test_date)}{t.start_time ? ` · ${hhmm(t.start_time)}` : ""}</span><span className={`chip ${d < 0 ? "" : d === 0 ? "green" : "blue"}`}>{d < 0 ? `${-d}d ago` : d === 0 ? "TODAY" : `in ${d}d`}</span></div></div>
              <button className="btn" onClick={() => record(t)}><ClipboardCheck size={13} />Record attempt</button></div>
            <p className="muted" style={{ marginTop: 12 }}><b>Paper:</b> {t.paper_label ?? "—"}{t.total_qs ? ` · ${t.total_qs} questions` : ""}{t.duration_min ? ` · ${t.duration_min} min` : ""}{" · "}Eng {t.eng_qs ?? "?"} · Maths {t.math_qs ?? "?"} · Phy {t.phy_qs ?? "?"} · Chem {t.chem_qs ?? "?"}</p>
            {t.target_text && <p className="muted"><b>Suggested target:</b> {t.target_text}</p>}{t.ambiguity_note && <div className="info-banner" style={{ marginTop: 8 }}><b>PDF note:</b> {t.ambiguity_note}</div>}
            {attempts.length > 0 && <div style={{ marginTop: 12 }}>{attempts.map((r) => { const att = r.test_section_results.reduce((a, s) => a + s.attempted, 0), cor = r.test_section_results.reduce((a, s) => a + s.correct, 0);
              return <div key={r.id} className="item" style={{ gridTemplateColumns: "70px minmax(0,1fr) auto" }}><div className="t">Attempt {r.attempt_no}</div>
                <div><strong>{r.taken_at ? `${r.total_score ?? "–"} marks` : "Not finished"}</strong><small>{r.taken_at ? `${fmtDate(r.taken_at.slice(0, 10))} · accuracy ${att ? pct((cor / att) * 100) : "–"}${r.minutes_used ? ` · ${r.minutes_used} min` : ""}${r.guessed_count ? ` · ${r.guessed_count} guessed` : ""}` : "Open it again from “Record attempt” to add scores."}</small>
                  <small>{r.test_section_results.map((s) => `${SUBJECTS[s.subject_id]?.short} ${s.correct}/${s.attempted}`).join(" · ")}</small></div>
                <button className="btn small danger" aria-label="Delete attempt" onClick={() => remove(r.id)}><Trash2 size={11} /></button></div>; })}</div>}
          </div>);
      })}
    </div>
  );
}
function ScoreForm({ test, result, onClose, onSaved }: { test: Test; result: Result; onClose: () => void; onSaved: () => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Record<number, Sec>>(Object.fromEntries([1, 2, 3, 4].map((id) => [id, { subject_id: id, attempted: 0, correct: 0, incorrect: 0, skipped: 0, guessed: 0, minutes_used: null }])));
  const set = (id: number, k: keyof Sec, v: string) => setRows((r) => ({ ...r, [id]: { ...r[id]!, [k]: v === "" ? (k === "minutes_used" ? null : 0) : Math.max(0, Number(v) || 0) } }));
  const problems = [1, 2, 3, 4].flatMap((id) => { const r = rows[id]!, lim = qsOf(test, id), out: string[] = []; if (r.correct + r.incorrect > r.attempted) out.push(`${SUBJECTS[id]!.name}: correct + incorrect is more than attempted`); if (r.guessed > r.attempted) out.push(`${SUBJECTS[id]!.name}: guessed is more than attempted`); if (lim != null && r.attempted + r.skipped > lim) out.push(`${SUBJECTS[id]!.name}: this test has only ${lim} questions`); return out; });
  const filled = [1, 2, 3, 4].filter((id) => rows[id]!.attempted + rows[id]!.skipped > 0);
  async function save() {
    setBusy(true);
    try { await api(`/activity/test-results/${result.id}/sections`, { method: "PUT", body: JSON.stringify({ sections: filled.map((id) => rows[id]) }) }); await api(`/activity/test-results/${result.id}/finish`, { method: "POST", body: "{}" }); onSaved(); }
    catch (e) { toast.err(errText(e)); setBusy(false); }
  }
  return (
    <div className="panel"><div className="panel-heading"><h2>Scores for {test.label}</h2><button className="btn small" onClick={onClose}>Close</button></div>
      <p className="muted">Enter what you actually got. Marks = correct answers (the plan states 200 questions = 200 marks). Leave a subject at 0 if it was not part of the sitting.</p>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 560 }}><thead><tr style={{ color: "#8998af", textAlign: "left" }}><th>Section</th>{["Attempted", "Correct", "Incorrect", "Skipped", "Guessed", "Minutes"].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {[1, 2, 3, 4].map((id) => <tr key={id}><td style={{ padding: "6px 6px 6px 0" }}>{SUBJECTS[id]!.name}{qsOf(test, id) != null && <small className="muted"> /{qsOf(test, id)}</small>}</td>
          {(["attempted", "correct", "incorrect", "skipped", "guessed", "minutes_used"] as const).map((k) => <td key={k}><input className="input" style={{ width: 78, padding: 6 }} type="number" min={0} aria-label={`${SUBJECTS[id]!.name} ${k}`} value={rows[id]![k] ?? ""} onChange={(e) => set(id, k, e.target.value)} /></td>)}</tr>)}</tbody></table></div>
      {problems.map((p) => <div key={p} className="error-banner" style={{ marginTop: 8 }}>{p}</div>)}
      <div className="row" style={{ marginTop: 14 }}><button className="primary-button" disabled={busy || !filled.length || problems.length > 0} onClick={save}>Save scores</button><span className="muted">Total: {filled.reduce((a, id) => a + rows[id]!.correct, 0)} marks</span></div>
    </div>
  );
}

import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { unwrap, wrap } from "../lib/http.js";
import { DEFAULT_TZ, todayIn, addDays } from "../lib/tz.js";

const r = Router();
const MIN_SAMPLE = 10; // a topic needs at least this many attempted questions before it can be called weak from accuracy
const WEAK_BELOW = 60; // accuracy % under which a topic with enough data is flagged
const pct = (c: number, a: number) => (a > 0 ? Math.round((c / a) * 1000) / 10 : null);

/** Everything here is computed from the student's own rows. Nothing is estimated or invented; empty data yields nulls/zeros. */
r.get("/analytics", requireAuth, wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id;
  const days = Math.min(Math.max(parseInt(String(req.query.days ?? 30), 10) || 30, 7), 120);
  const tz = (await db.from("profiles").select("timezone").eq("id", userId).maybeSingle()).data?.timezone || DEFAULT_TZ;
  const today = todayIn(tz), since = addDays(today, -(days - 1));
  const [sessions, mcq, tests, progress, topics] = await Promise.all([
    unwrap(db.from("study_sessions").select("subject_id,planned_seconds,actual_seconds,started_at,status").eq("user_id", userId).eq("status", "ended").gte("started_at", `${addDays(since, -1)}T00:00:00Z`)),
    unwrap(db.from("mcq_logs").select("topic_id,attempted,correct,incorrect,skipped,seconds_spent,log_date").eq("user_id", userId)),
    unwrap(db.from("test_results").select("id,test_id,taken_at,total_score,guessed_count,minutes_used,attempt_no,test_schedules(label,kind,test_date,is_synthetic,target_score),test_section_results(subject_id,attempted,correct)").eq("user_id", userId).not("taken_at", "is", null).order("taken_at")),
    unwrap(db.from("topic_progress").select("topic_id,status,weak,syllabus_topics(subject_id)").eq("user_id", userId)),
    unwrap(db.from("syllabus_topics").select("id,name,code,subject_id,questions")),
  ]);
  const topicById = new Map<number, { id: number; name: string; code: string; subject_id: number; questions: number }>(topics.map((t: { id: number }) => [t.id, t]));

  // study time per local day within the window
  const perDay = new Map<string, { actual: number; planned: number }>();
  for (const s of sessions as { started_at: string; actual_seconds: number | null; planned_seconds: number }[]) {
    const d = todayIn(tz, new Date(s.started_at)); if (d < since || d > today) continue;
    const e = perDay.get(d) ?? { actual: 0, planned: 0 }; e.actual += s.actual_seconds ?? 0; e.planned += s.planned_seconds; perDay.set(d, e);
  }
  const studyByDay = Array.from({ length: days }, (_, i) => { const d = addDays(since, i); const e = perDay.get(d); return { date: d, actual_seconds: e?.actual ?? 0, planned_seconds: e?.planned ?? 0 }; });

  // MCQ accuracy by topic and subject
  const byTopic = new Map<number, { attempted: number; correct: number; seconds: number }>();
  const bySubject = new Map<number, { attempted: number; correct: number }>();
  for (const m of mcq as { topic_id: number | null; attempted: number; correct: number; seconds_spent: number | null }[]) {
    if (!m.topic_id) continue; const t = topicById.get(m.topic_id); if (!t) continue;
    const a = byTopic.get(m.topic_id) ?? { attempted: 0, correct: 0, seconds: 0 }; a.attempted += m.attempted; a.correct += m.correct; a.seconds += m.seconds_spent ?? 0; byTopic.set(m.topic_id, a);
    const s = bySubject.get(t.subject_id) ?? { attempted: 0, correct: 0 }; s.attempted += m.attempted; s.correct += m.correct; bySubject.set(t.subject_id, s);
  }
  const totalAttempted = (mcq as { attempted: number }[]).reduce((a, m) => a + m.attempted, 0), totalCorrect = (mcq as { correct: number }[]).reduce((a, m) => a + m.correct, 0);

  // weak topics: flagged by the student, or enough questions attempted with low accuracy
  const flagged = new Set<number>((progress as { topic_id: number; weak: boolean }[]).filter((p) => p.weak).map((p) => p.topic_id));
  const weakTopics = [...topicById.values()].flatMap((t) => {
    const a = byTopic.get(t.id), acc = a ? pct(a.correct, a.attempted) : null;
    const lowAcc = !!a && a.attempted >= MIN_SAMPLE && acc !== null && acc < WEAK_BELOW;
    if (!flagged.has(t.id) && !lowAcc) return [];
    return [{ topic_id: t.id, name: t.name, code: t.code, subject_id: t.subject_id, attempted: a?.attempted ?? 0, accuracy: acc, reason: flagged.has(t.id) ? (lowAcc ? "flagged_and_low_accuracy" : "flagged_by_student") : "low_accuracy" }];
  });
  const topicsWithEnoughData = [...byTopic.values()].filter((a) => a.attempted >= MIN_SAMPLE).length;

  // subject completion (topic-level and question-weighted)
  const completion = [1, 2, 3, 4].map((sid) => {
    const subjTopics = [...topicById.values()].filter((t) => t.subject_id === sid);
    const done = subjTopics.filter((t) => (progress as { topic_id: number; status: string }[]).some((p) => p.topic_id === t.id && p.status === "completed"));
    const qs = subjTopics.reduce((a, t) => a + t.questions, 0), qd = done.reduce((a, t) => a + t.questions, 0);
    return { subject_id: sid, topics_total: subjTopics.length, topics_completed: done.length, weight_total: qs, weight_completed: qd, percent: qs ? Math.round((qd / qs) * 1000) / 10 : 0 };
  });

  const testTrend = (tests as { id: string; taken_at: string; total_score: number | null; guessed_count: number | null; attempt_no: number; test_schedules: { label: string; kind: string; test_date: string; is_synthetic: boolean; target_score: number | null } | null; test_section_results: { subject_id: number; attempted: number; correct: number }[] }[])
    .map((t) => ({ id: t.id, taken_at: t.taken_at, label: t.test_schedules?.label ?? null, kind: t.test_schedules?.kind ?? null, is_synthetic: t.test_schedules?.is_synthetic ?? false,
      attempt_no: t.attempt_no, total_score: t.total_score, target_score: t.test_schedules?.target_score ?? null, guessed_count: t.guessed_count,
      sections: t.test_section_results.map((s) => ({ subject_id: s.subject_id, accuracy: pct(s.correct, s.attempted) })) }));

  res.json({ data: {
    window: { days, from: since, to: today, timezone: tz },
    study: { by_day: studyByDay, total_seconds: studyByDay.reduce((a, d) => a + d.actual_seconds, 0), active_days: studyByDay.filter((d) => d.actual_seconds > 0).length },
    mcq: { attempted: totalAttempted, correct: totalCorrect, accuracy: pct(totalCorrect, totalAttempted),
      by_subject: [1, 2, 3, 4].map((sid) => ({ subject_id: sid, attempted: bySubject.get(sid)?.attempted ?? 0, accuracy: pct(bySubject.get(sid)?.correct ?? 0, bySubject.get(sid)?.attempted ?? 0) })),
      by_topic: [...byTopic.entries()].map(([id, a]) => ({ topic_id: id, name: topicById.get(id)!.name, subject_id: topicById.get(id)!.subject_id, attempted: a.attempted, accuracy: pct(a.correct, a.attempted), seconds: a.seconds })) },
    completion, tests: testTrend,
    weak_topics: { items: weakTopics, min_sample: MIN_SAMPLE, accuracy_threshold: WEAK_BELOW, enough_data: topicsWithEnoughData > 0 || flagged.size > 0 },
  } });
}));
export default r;

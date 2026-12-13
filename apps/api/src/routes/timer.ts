import { Router } from "express";
import type { Request } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { HttpError, notFound, unwrap, wrap, pageParams, pageMeta, dbError } from "../lib/http.js";
import { DEFAULT_TZ, todayIn, secondsOfDayIn, addDays, plannedSecondsForEntry } from "../lib/tz.js";

/**
 * Study timer state machine (uses existing columns from migrations 001/002):
 *   planned -> running <-> paused -> ended      (one running/paused session per student: ss_one_active_per_user)
 * Elapsed time is accumulated_seconds + (now - last_resumed_at) while running, computed by the API clock.
 * Every transition is a compare-and-swap on (status, last_resumed_at) so double clicks / two devices cannot double count.
 * The timer NEVER marks a session "completed" by itself: `completed` is set only by the student on stop.
 */
const r = Router();
const STREAK_MIN_SECONDS = 300; // a session counts toward the study streak once at least 5 minutes were studied
type Db = SupabaseClient;
const LIVE = "id,user_id,entry_id,subject_id,topic_id,planned_seconds,started_at,ended_at,paused_seconds,actual_seconds,status,completed,notes,accumulated_seconds,last_resumed_at,client_key,elapsed_seconds,remaining_seconds";

async function tzOf(db: Db, userId: string): Promise<string> {
  const { data } = await db.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return data?.timezone || DEFAULT_TZ;
}
const live = async (db: Db, id: string) => {
  const row = await unwrap(db.from("study_sessions_live").select(LIVE).eq("id", id).maybeSingle());
  if (!row) throw notFound("Study session");
  return row;
};
const mine = (req: Request) => ({ db: req.supabase!, userId: req.user!.id });

async function ownEntry(db: Db, userId: string, entryId: string) {
  const e = await unwrap(db.from("user_timetable_entries").select("id,entry_date,start_time,end_time,status,title").eq("id", entryId).eq("user_id", userId).maybeSingle());
  if (!e) throw new HttpError(422, "INVALID_ENTRY", "That timetable entry does not belong to you.");
  return e;
}

const startSchema = z.object({
  planned_seconds: z.number().int().min(60).max(86400).optional(),
  entry_id: z.string().uuid().nullable().optional(),
  subject_id: z.number().int().min(1).max(4).nullable().optional(),
  topic_id: z.number().int().positive().nullable().optional(),
  client_key: z.string().min(8).max(64).optional(),
}).strict().refine((b) => b.planned_seconds !== undefined || !!b.entry_id, { message: "planned_seconds or entry_id is required" });

r.get("/study-sessions/active", requireAuth, wrap(async (req, res) => {
  const { db, userId } = mine(req);
  const row = await unwrap(db.from("study_sessions_live").select(LIVE).eq("user_id", userId).in("status", ["running", "paused"]).maybeSingle());
  res.json({ data: row ?? null });
}));

r.get("/study-sessions/history", requireAuth, wrap(async (req, res) => {
  const { db, userId } = mine(req); const p = pageParams(req.query, 50);
  let q = db.from("study_sessions_live").select(LIVE, { count: "exact" }).eq("user_id", userId).order("started_at", { ascending: false });
  if (typeof req.query.status === "string") q = q.eq("status", req.query.status);
  if (typeof req.query.from === "string") q = q.gte("started_at", req.query.from);
  if (typeof req.query.to === "string") q = q.lte("started_at", req.query.to);
  const { data, error, count } = await q.range(p.from, p.to);
  if (error) throw dbError(error);
  res.json({ data, meta: { page: p.page, limit: p.limit, total: count ?? 0, totalPages: Math.max(1, Math.ceil((count ?? 0) / p.limit)) } });
}));

r.post("/study-sessions/start", requireAuth, validateBody(startSchema), wrap(async (req, res) => {
  const { db, userId } = mine(req); const b = req.body as z.infer<typeof startSchema>;
  // Idempotent replay (double click / offline retry): same client_key returns the existing session.
  if (b.client_key) {
    const ex = await unwrap(db.from("study_sessions").select("id").eq("user_id", userId).eq("client_key", b.client_key).maybeSingle());
    if (ex) return res.status(200).json({ data: await live(db, ex.id), meta: { replayed: true } });
  }
  const active = await unwrap(db.from("study_sessions_live").select(LIVE).eq("user_id", userId).in("status", ["running", "paused"]).maybeSingle());
  if (active) throw new HttpError(409, "ACTIVE_SESSION_EXISTS", "You already have an active study session. Stop or resume it first.", { active });

  const tz = await tzOf(db, userId);
  let planned = b.planned_seconds ?? null; let subject_id = b.subject_id ?? null; const topic_id = b.topic_id ?? null;
  if (b.entry_id) {
    const entry = await ownEntry(db, userId, b.entry_id);
    if (planned === null) planned = plannedSecondsForEntry(entry, todayIn(tz), secondsOfDayIn(tz)); // late start => remaining time only
  }
  if (planned === null) throw new HttpError(422, "PLANNED_TIME_REQUIRED", "This entry has no start/end time, so planned_seconds is required.");
  if (topic_id) {
    const t = await unwrap(db.from("syllabus_topics").select("subject_id").eq("id", topic_id).maybeSingle());
    if (!t) throw new HttpError(422, "INVALID_TOPIC", "Unknown topic.");
    if (subject_id && subject_id !== t.subject_id) throw new HttpError(422, "SUBJECT_TOPIC_MISMATCH", "The topic does not belong to that subject.");
    subject_id = t.subject_id;
  }
  const nowIso = new Date().toISOString();
  const { data, error } = await db.from("study_sessions").insert({
    user_id: userId, entry_id: b.entry_id ?? null, subject_id, topic_id, planned_seconds: planned,
    status: "running", started_at: nowIso, last_resumed_at: nowIso, accumulated_seconds: 0, client_key: b.client_key ?? null,
  }).select("id").single();
  if (error) throw dbError(error); // a race with another start is rejected by ss_one_active_per_user => 409
  if (b.entry_id) await db.from("user_timetable_entries").update({ status: "in_progress", updated_at: nowIso }).eq("id", b.entry_id).eq("user_id", userId).in("status", ["scheduled", "rescheduled"]);
  res.status(201).json({ data: await live(db, data.id) });
}));

/** Run a transition only if the row is still in the state we read (compare-and-swap). */
async function transition(db: Db, userId: string, id: string, from: "running" | "paused", patch: Record<string, unknown>, cas: Record<string, unknown> = {}) {
  let q = db.from("study_sessions").update(patch).eq("id", id).eq("user_id", userId).eq("status", from);
  for (const [k, v] of Object.entries(cas)) q = v === null ? q.is(k, null) : q.eq(k, v as string);
  const { data, error } = await q.select("id");
  if (error) throw dbError(error);
  if (!data?.length) throw new HttpError(409, "STATE_CONFLICT", "The session state changed. Reload and try again.");
}
const elapsedSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000)) : 0);
async function ownSession(db: Db, userId: string, id: string) {
  const s = await unwrap(db.from("study_sessions").select("*").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!s) throw notFound("Study session"); return s;
}
const idParam = z.string().uuid();
const checkId = (v: string) => { if (!idParam.safeParse(v).success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid id."); };

r.post("/study-sessions/:id/pause", requireAuth, wrap(async (req, res) => {
  const { db, userId } = mine(req); const id = String(req.params.id); checkId(id);
  const s = await ownSession(db, userId, id);
  if (s.status !== "running") throw new HttpError(409, "INVALID_STATE", `Only a running session can be paused (this one is ${s.status}).`);
  await transition(db, userId, id, "running", { status: "paused", accumulated_seconds: s.accumulated_seconds + elapsedSince(s.last_resumed_at), last_resumed_at: null }, { last_resumed_at: s.last_resumed_at });
  res.json({ data: await live(db, id) });
}));

r.post("/study-sessions/:id/resume", requireAuth, wrap(async (req, res) => {
  const { db, userId } = mine(req); const id = String(req.params.id); checkId(id);
  const s = await ownSession(db, userId, id);
  if (s.status !== "paused") throw new HttpError(409, "INVALID_STATE", `Only a paused session can be resumed (this one is ${s.status}).`);
  await transition(db, userId, id, "paused", { status: "running", last_resumed_at: new Date().toISOString() });
  res.json({ data: await live(db, id) });
}));

const stopSchema = z.object({ completed: z.boolean().default(false), notes: z.string().max(2000).nullable().optional() }).strict();
r.post("/study-sessions/:id/stop", requireAuth, validateBody(stopSchema), wrap(async (req, res) => {
  const { db, userId } = mine(req); const id = String(req.params.id); checkId(id); const b = req.body as z.infer<typeof stopSchema>;
  const s = await ownSession(db, userId, id);
  if (s.status !== "running" && s.status !== "paused") throw new HttpError(409, "INVALID_STATE", "This session has already ended.");
  const acc = s.accumulated_seconds + (s.status === "running" ? elapsedSince(s.last_resumed_at) : 0);
  const endedAt = new Date(); const wall = Math.floor((endedAt.getTime() - new Date(s.started_at).getTime()) / 1000);
  await transition(db, userId, id, s.status, {
    status: "ended", ended_at: endedAt.toISOString(), last_resumed_at: null, accumulated_seconds: acc, actual_seconds: acc,
    paused_seconds: Math.max(0, wall - acc), completed: b.completed, ...(b.notes !== undefined ? { notes: b.notes } : {}),
  }, s.status === "running" ? { last_resumed_at: s.last_resumed_at } : {});
  if (s.entry_id) {
    await db.from("user_timetable_entries").update({ status: b.completed ? "completed" : "scheduled", updated_at: endedAt.toISOString() })
      .eq("id", s.entry_id).eq("user_id", userId).in("status", ["in_progress", "scheduled"]);
  }
  if (acc >= STREAK_MIN_SECONDS) await bumpStreak(db, userId, await tzOf(db, userId));
  res.json({ data: await live(db, id) });
}));

async function bumpStreak(db: Db, userId: string, tz: string) {
  const today = todayIn(tz);
  const row = await unwrap(db.from("study_streaks").select("current_streak,best_streak,last_study_date").eq("user_id", userId).maybeSingle());
  if (!row || row.last_study_date === today) return;
  const cur = row.last_study_date === addDays(today, -1) ? row.current_streak + 1 : 1;
  await db.from("study_streaks").update({ current_streak: cur, best_streak: Math.max(row.best_streak, cur), last_study_date: today }).eq("user_id", userId);
}

const patchSchema = z.object({ notes: z.string().max(2000).nullable().optional(), completed: z.boolean().optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/study-sessions/:id", requireAuth, validateBody(patchSchema), wrap(async (req, res) => {
  const { db, userId } = mine(req); const id = String(req.params.id); checkId(id);
  const s = await ownSession(db, userId, id);
  if (s.status !== "ended") throw new HttpError(409, "INVALID_STATE", "Stop the session before editing it.");
  await unwrap(db.from("study_sessions").update(req.body).eq("id", id).eq("user_id", userId).select("id").single());
  if (s.entry_id && (req.body as { completed?: boolean }).completed !== undefined)
    await db.from("user_timetable_entries").update({ status: req.body.completed ? "completed" : "scheduled", updated_at: new Date().toISOString() }).eq("id", s.entry_id).eq("user_id", userId);
  res.json({ data: await live(db, id) });
}));

r.get("/study-sessions/:id", requireAuth, wrap(async (req, res) => {
  const { db } = mine(req); const id = String(req.params.id); checkId(id);
  res.json({ data: await live(db, id) });
}));
export default r;
void pageMeta;

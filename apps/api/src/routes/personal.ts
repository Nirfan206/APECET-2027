import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { HttpError, notFound, unwrap, wrap, dbError, pageParams, pageMeta } from "../lib/http.js";
import { DEFAULT_TZ, todayIn, addDays } from "../lib/tz.js";

const r = Router();
r.use(requireAuth);
const uuid = z.string().uuid();
const checkId = (v: string) => { if (!uuid.safeParse(v).success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid id."); };
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "Invalid date");
const ctx = (req: Request) => ({ db: req.supabase!, userId: req.user!.id });
const subjectId = z.number().int().min(1).max(4);
const ERROR_TYPES = ["concept", "calculation", "silly", "time", "guess", "formula"] as const;

async function checkTopicSubject(db: Request["supabase"], topic_id?: number | null, subject_id?: number | null) {
  if (!topic_id) return;
  const t = await unwrap(db!.from("syllabus_topics").select("subject_id").eq("id", topic_id).maybeSingle());
  if (!t) throw new HttpError(422, "INVALID_TOPIC", "Unknown topic.");
  if (subject_id && subject_id !== t.subject_id) throw new HttpError(422, "SUBJECT_TOPIC_MISMATCH", "The topic does not belong to that subject.");
}

/* ---------------- notes ---------------- */
const noteFields = {
  notebook: z.enum(["error", "formula", "short"]), subject_id: subjectId.nullable().optional(), topic_id: z.number().int().positive().nullable().optional(),
  title: z.string().max(200).nullable().optional(), body: z.string().max(30000).nullable().optional(), error_type: z.enum(ERROR_TYPES).nullable().optional(),
  starred: z.boolean().optional(), attachment_path: z.string().max(300).nullable().optional(), retest_day3: z.boolean().optional(), retest_day7: z.boolean().optional(),
};
const noteCreate = z.object(noteFields).strict();
const notePatch = z.object(noteFields).partial().strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
const noPathEscape = (p: string | null | undefined, userId: string) => {
  if (p && (!p.startsWith(`${userId}/`) || p.includes(".."))) throw new HttpError(422, "INVALID_ATTACHMENT", "Attachments must be stored in your own folder.");
};

r.get("/notes", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const p = pageParams(req.query);
  let q = db.from("notes").select("*", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false });
  const s = req.query;
  if (typeof s.notebook === "string") q = q.eq("notebook", s.notebook);
  if (typeof s.subject_id === "string") q = q.eq("subject_id", Number(s.subject_id));
  if (typeof s.topic_id === "string") q = q.eq("topic_id", Number(s.topic_id));
  if (s.starred === "true") q = q.eq("starred", true);
  if (typeof s.from === "string") q = q.gte("created_at", s.from);
  if (typeof s.to === "string") q = q.lte("created_at", `${s.to}T23:59:59.999Z`);
  if (typeof s.q === "string" && s.q.trim()) {
    const t = s.q.trim().slice(0, 100).replace(/[\\",%*()]/g, " "); // strip PostgREST filter syntax characters
    q = q.or(`title.ilike."*${t}*",body.ilike."*${t}*"`);
  }
  const { data, error, count } = await q.range(p.from, p.to);
  if (error) throw dbError(error);
  res.json({ data, meta: pageMeta(p, count) });
}));
r.post("/notes", validateBody(noteCreate), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const b = req.body as z.infer<typeof noteCreate>;
  noPathEscape(b.attachment_path, userId); await checkTopicSubject(db, b.topic_id, b.subject_id);
  res.status(201).json({ data: await unwrap(db.from("notes").insert({ ...b, user_id: userId }).select("*").single()) });
}));
r.patch("/notes/:id", validateBody(notePatch), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id); const b = req.body as z.infer<typeof notePatch>;
  noPathEscape(b.attachment_path, userId); await checkTopicSubject(db, b.topic_id, b.subject_id);
  res.json({ data: await unwrap(db.from("notes").update(b).eq("id", id).eq("user_id", userId).select("*").single()) });
}));
r.delete("/notes/:id", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const gone = await unwrap(db.from("notes").delete().eq("id", id).eq("user_id", userId).select("id"));
  if (!gone?.length) throw notFound("Note"); res.status(204).end();
}));

/* ---------------- revisions ---------------- */
const REASONS = ["yesterday", "day7", "weak", "wrong_question"] as const;
const revCreate = z.object({ topic_id: z.number().int().positive().nullable().optional(), note_id: uuid.nullable().optional(), due_date: isoDate, reason: z.enum(REASONS).nullable().optional() })
  .strict().refine((b) => !!b.topic_id || !!b.note_id, "topic_id or note_id is required");
async function checkNoteOwned(db: Request["supabase"], userId: string, noteId?: string | null) {
  if (!noteId) return;
  const n = await unwrap(db!.from("notes").select("id").eq("id", noteId).eq("user_id", userId).maybeSingle());
  if (!n) throw new HttpError(422, "INVALID_NOTE", "That note does not belong to you.");
}
r.get("/revisions", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const p = pageParams(req.query);
  const tz = (await db.from("profiles").select("timezone").eq("id", userId).maybeSingle()).data?.timezone || DEFAULT_TZ; const today = todayIn(tz);
  let q = db.from("revision_tasks").select("*, syllabus_topics(id,name,code,subject_id), notes(id,title)", { count: "exact" }).eq("user_id", userId).order("due_date");
  const st = req.query.status;
  if (st === "pending") q = q.eq("done", false); else if (st === "done") q = q.eq("done", true).order("due_date", { ascending: false });
  else if (st === "overdue") q = q.eq("done", false).lt("due_date", today);
  if (typeof req.query.from === "string") q = q.gte("due_date", req.query.from);
  if (typeof req.query.to === "string") q = q.lte("due_date", req.query.to);
  const { data, error, count } = await q.range(p.from, p.to);
  if (error) throw dbError(error);
  res.json({ data, meta: pageMeta(p, count) });
}));
r.post("/revisions", validateBody(revCreate), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const b = req.body as z.infer<typeof revCreate>; await checkNoteOwned(db, userId, b.note_id);
  res.status(201).json({ data: await unwrap(db.from("revision_tasks").insert({ ...b, user_id: userId }).select("*").single()) });
}));
// Spaced revision from the PDF recall rhythm: next day and day 7 (and day 3 for error-notebook re-tests).
const spaced = z.object({ topic_id: z.number().int().positive().nullable().optional(), note_id: uuid.nullable().optional(), start_date: isoDate.optional(),
  offsets: z.array(z.union([z.literal(1), z.literal(3), z.literal(7)])).min(1).max(3).default([1, 7]) }).strict().refine((b) => !!b.topic_id || !!b.note_id, "topic_id or note_id is required");
r.post("/revisions/schedule", validateBody(spaced), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const b = req.body as z.infer<typeof spaced>; await checkNoteOwned(db, userId, b.note_id);
  const base = b.start_date ?? todayIn((await db.from("profiles").select("timezone").eq("id", userId).maybeSingle()).data?.timezone || DEFAULT_TZ);
  const rows = [...new Set(b.offsets)].map((o) => ({ user_id: userId, topic_id: b.topic_id ?? null, note_id: b.note_id ?? null, due_date: addDays(base, o), reason: o === 1 ? "yesterday" : o === 7 ? "day7" : null }));
  res.status(201).json({ data: await unwrap(db.from("revision_tasks").insert(rows).select("*")) });
}));
const revPatch = z.object({ done: z.boolean().optional(), due_date: isoDate.optional(), reason: z.enum(REASONS).nullable().optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/revisions/:id", validateBody(revPatch), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const cur = await unwrap(db.from("revision_tasks").select("done").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!cur) throw notFound("Revision task");
  if (cur.done && req.body.due_date) throw new HttpError(409, "INVALID_STATE", "A completed revision cannot be rescheduled.");
  res.json({ data: await unwrap(db.from("revision_tasks").update(req.body).eq("id", id).eq("user_id", userId).select("*").single()) });
}));
r.delete("/revisions/:id", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const gone = await unwrap(db.from("revision_tasks").delete().eq("id", id).eq("user_id", userId).select("id"));
  if (!gone?.length) throw notFound("Revision task"); res.status(204).end();
}));

/* ---------------- alarms ---------------- */
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use HH:MM");
const alarmFields = {
  label: z.string().trim().min(1).max(100), at_time: timeStr, one_time_date: isoDate.nullable().optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(), sound: z.string().max(40).optional(),
  snooze_minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]).optional(), subject_id: subjectId.nullable().optional(), enabled: z.boolean().optional(),
};
const alarmRule = (b: { one_time_date?: string | null; weekdays?: number[] }) => !(b.one_time_date && b.weekdays?.length);
const alarmCreate = z.object(alarmFields).strict().refine(alarmRule, "Use either one_time_date or weekdays, not both");
const alarmPatch = z.object(alarmFields).partial().strict().refine((b) => Object.keys(b).length > 0, "Nothing to update").refine(alarmRule, "Use either one_time_date or weekdays, not both");
const dedupe = (a: unknown) => ([...new Set(a as number[])]);
r.get("/alarms", wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  res.json({ data: await unwrap(db.from("alarms").select("*").eq("user_id", userId).order("at_time")) });
}));
r.post("/alarms", validateBody(alarmCreate), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const b = { ...req.body, ...(req.body.weekdays ? { weekdays: dedupe(req.body.weekdays) } : {}) };
  res.status(201).json({ data: await unwrap(db.from("alarms").insert({ ...b, user_id: userId }).select("*").single()) });
}));
r.patch("/alarms/:id", validateBody(alarmPatch), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const b = { ...req.body, ...(req.body.weekdays ? { weekdays: dedupe(req.body.weekdays) } : {}) };
  if (b.one_time_date) b.weekdays = []; if (b.weekdays?.length) b.one_time_date = null;
  res.json({ data: await unwrap(db.from("alarms").update(b).eq("id", id).eq("user_id", userId).select("*").single()) });
}));
r.delete("/alarms/:id", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const gone = await unwrap(db.from("alarms").delete().eq("id", id).eq("user_id", userId).select("id"));
  if (!gone?.length) throw notFound("Alarm"); res.status(204).end();
}));

/* ---------------- notifications, preferences, settings, push ---------------- */
// Only due notifications (scheduled_for <= now) are shown. NOTE: nothing in this API *creates* notifications yet (no scheduler/worker).
r.get("/notifications", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const p = pageParams(req.query, 100);
  let q = db.from("notifications").select("*", { count: "exact" }).eq("user_id", userId).lte("scheduled_for", new Date().toISOString()).order("scheduled_for", { ascending: false });
  if (req.query.unread === "true") q = q.is("read_at", null);
  const { data, error, count } = await q.range(p.from, p.to);
  if (error) throw dbError(error);
  res.json({ data, meta: pageMeta(p, count) });
}));
r.get("/notifications/unread-count", wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  const { count, error } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null).lte("scheduled_for", new Date().toISOString());
  if (error) throw dbError(error); res.json({ data: { count: count ?? 0 } });
}));
r.post("/notifications/read-all", wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  const rows = await unwrap(db.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null).lte("scheduled_for", new Date().toISOString()).select("id")); // due ones only
  res.json({ data: { updated: rows?.length ?? 0 } });
}));
r.patch("/notifications/:id/read", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  res.json({ data: await unwrap(db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId).select("*").single()) });
}));

export const PREFERENCE_TYPES = ["pre_engineering", "start_engineering", "pre_mathematics", "start_mathematics", "pre_science", "start_science", "revision_recall",
  "session_completed", "daily_target_done", "daily_target_missed", "pending_mcqs", "pending_revision", "error_notebook", "upcoming_pyq", "upcoming_mock", "mock_starting",
  "test_analysis", "weekly_summary", "streak_broken", "three_missed", "weekly_target_missed", "weak_subject", "milestone"] as const;
r.get("/notification-preferences", wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  res.json({ data: await unwrap(db.from("notification_preferences").select("*").eq("user_id", userId).order("type")) });
}));
const prefPatch = z.object({ enabled: z.boolean().optional(), lead_minutes: z.number().int().min(0).max(120).optional(), channel_inapp: z.boolean().optional(),
  channel_push: z.boolean().optional(), channel_email: z.boolean().optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/notification-preferences/:type", validateBody(prefPatch), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const type = String(req.params.type);
  if (!(PREFERENCE_TYPES as readonly string[]).includes(type)) throw new HttpError(404, "NOT_FOUND", "Unknown notification type.");
  res.json({ data: await unwrap(db.from("notification_preferences").update(req.body).eq("user_id", userId).eq("type", type).select("*").single()) });
}));

const settingsPatch = z.object({ quiet_start: timeStr.nullable().optional(), quiet_end: timeStr.nullable().optional(), sound: z.string().max(40).optional(),
  theme: z.enum(["system", "dark", "light"]).optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.get("/settings", wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  res.json({ data: await unwrap(db.from("user_settings").select("quiet_start,quiet_end,sound,theme").eq("user_id", userId).maybeSingle()) });
}));
r.patch("/settings", validateBody(settingsPatch), wrap(async (req, res) => {
  const { db, userId } = ctx(req);
  res.json({ data: await unwrap(db.from("user_settings").update(req.body).eq("user_id", userId).select("quiet_start,quiet_end,sound,theme").single()) });
}));

const pushSchema = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(300), auth: z.string().min(10).max(100) }), user_agent: z.string().max(300).optional() }).strict();
r.get("/push-subscriptions", wrap(async (req, res) => {
  const { db, userId } = ctx(req); // keys are never returned
  res.json({ data: await unwrap(db.from("push_subscriptions").select("id,endpoint,user_agent,created_at").eq("user_id", userId)) });
}));
r.post("/push-subscriptions", validateBody(pushSchema), wrap(async (req, res) => {
  const { db, userId } = ctx(req); const b = req.body as z.infer<typeof pushSchema>;
  const row = { user_id: userId, endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, user_agent: b.user_agent ?? null };
  const { data, error } = await db.from("push_subscriptions").upsert(row, { onConflict: "endpoint" }).select("id,endpoint,created_at").single();
  if (error) throw error.code === "42501" ? new HttpError(409, "ENDPOINT_IN_USE", "This browser is registered to another account. Sign out there first.") : dbError(error);
  res.status(201).json({ data });
}));
r.delete("/push-subscriptions/:id", wrap(async (req, res) => {
  const { db, userId } = ctx(req); const id = String(req.params.id); checkId(id);
  const gone = await unwrap(db.from("push_subscriptions").delete().eq("id", id).eq("user_id", userId).select("id"));
  if (!gone?.length) throw notFound("Subscription"); res.status(204).end();
}));
export default r;

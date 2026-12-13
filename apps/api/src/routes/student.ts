import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { HttpError, notFound, unwrap, wrap, dbError, pageParams, pageMeta } from "../lib/http.js";
import { isValidTz } from "../lib/tz.js";

const r = Router();
r.use(requireAuth);
const uuid = z.string().uuid();
const checkId = (v: string) => { if (!uuid.safeParse(v).success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid id."); };
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "Invalid date");
const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use HH:MM");
const STATUSES = ["scheduled", "in_progress", "completed", "missed", "rescheduled"] as const;

/* ---- profile ---- */
r.get("/profile", wrap(async (req, res) => {
  res.json({ data: await unwrap(req.supabase!.from("profiles").select("*").eq("id", req.user!.id).maybeSingle()) });
}));
const profilePatch = z.object({ display_name: z.string().trim().max(100).nullable().optional(), timezone: z.string().max(80).refine(isValidTz, "Unknown timezone").optional(),
  exam_date: isoDate.nullable().optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/profile", validateBody(profilePatch), wrap(async (req, res) => {
  res.json({ data: await unwrap(req.supabase!.from("profiles").update(req.body).eq("id", req.user!.id).select("*").single()) });
}));

/* ---- personal timetable (an editable copy of the PDF plan; the reference plan is never modified) ---- */
r.get("/timetable-entries", wrap(async (req, res) => {
  const p = pageParams(req.query, 1000);
  let q = req.supabase!.from("user_timetable_entries").select("*", { count: "exact" }).eq("user_id", req.user!.id).order("entry_date").order("start_time");
  if (typeof req.query.from === "string") q = q.gte("entry_date", req.query.from);
  if (typeof req.query.to === "string") q = q.lte("entry_date", req.query.to);
  if (typeof req.query.status === "string") q = q.eq("status", req.query.status);
  if (typeof req.query.slot === "string") q = q.eq("slot", req.query.slot);
  const { data, error, count } = await q.range(p.from, Math.min(p.to, 4999));
  if (error) throw dbError(error);
  res.json({ data, meta: pageMeta(p, count) });
}));

const entryPatch = z.object({ entry_date: isoDate.optional(), title: z.string().trim().min(1).max(200).optional(), detail: z.string().max(4000).nullable().optional(),
  start_time: timeStr.nullable().optional(), end_time: timeStr.nullable().optional(), status: z.enum(STATUSES).optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/timetable-entries/:id", validateBody(entryPatch), wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const id = String(req.params.id); checkId(id); const b = req.body as z.infer<typeof entryPatch>;
  const cur = await unwrap(db.from("user_timetable_entries").select("*").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!cur) throw notFound("Timetable entry");
  const patch: Record<string, unknown> = { ...b, updated_at: new Date().toISOString() };
  const contentChanged = ["title", "detail", "start_time", "end_time", "entry_date"].some((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (contentChanged) patch.edited = true;
  if (b.entry_date && b.entry_date !== cur.entry_date) {
    if (cur.status === "completed") throw new HttpError(409, "INVALID_STATE", "A completed entry cannot be rescheduled.");
    patch.rescheduled_from = cur.rescheduled_from ?? cur.entry_date; // remember where it originally was
    if (!b.status) patch.status = "rescheduled";
  }
  res.json({ data: await unwrap(db.from("user_timetable_entries").update(patch).eq("id", id).eq("user_id", userId).select("*").single()) });
}));

const customEntry = z.object({ entry_date: isoDate, slot: z.enum(["ENG", "MATH", "SCI", "RECALL", "CUSTOM"]).default("CUSTOM"), title: z.string().trim().min(1).max(200),
  detail: z.string().max(4000).nullable().optional(), start_time: timeStr.nullable().optional(), end_time: timeStr.nullable().optional() }).strict();
r.post("/timetable-entries", validateBody(customEntry), wrap(async (req, res) => {
  res.status(201).json({ data: await unwrap(req.supabase!.from("user_timetable_entries").insert({ ...req.body, user_id: req.user!.id, edited: true }).select("*").single()) });
}));
r.delete("/timetable-entries/:id", wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const id = String(req.params.id); checkId(id);
  const cur = await unwrap(db.from("user_timetable_entries").select("plan_block_id").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!cur) throw notFound("Timetable entry");
  if (cur.plan_block_id) throw new HttpError(409, "REFERENCE_ENTRY", "Entries from the preparation plan cannot be deleted. Mark them missed or reschedule instead.");
  await unwrap(db.from("user_timetable_entries").delete().eq("id", id).eq("user_id", userId));
  res.status(204).end();
}));
// Restore an edited entry to the original PDF plan.
r.post("/timetable-entries/:id/reset", wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const id = String(req.params.id); checkId(id);
  const cur = await unwrap(db.from("user_timetable_entries").select("plan_block_id").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!cur) throw notFound("Timetable entry");
  if (!cur.plan_block_id) throw new HttpError(409, "NO_REFERENCE", "This custom entry has no original plan to restore.");
  const { error } = await db.rpc("reset_entry_to_plan", { p_entry: id }); if (error) throw dbError(error);
  res.json({ data: await unwrap(db.from("user_timetable_entries").select("*").eq("id", id).single()) });
}));
// Add any newly seeded plan blocks to this student's copy (never overwrites edits).
r.post("/timetable/sync", wrap(async (req, res) => {
  const { data, error } = await req.supabase!.rpc("sync_my_plan"); if (error) throw dbError(error);
  res.json({ data: { added: data ?? 0 } });
}));
r.get("/calendar", wrap(async (req, res) => {
  let q = req.supabase!.from("calendar_events").select("*").eq("user_id", req.user!.id).order("event_date").order("start_time");
  if (typeof req.query.from === "string") q = q.gte("event_date", req.query.from);
  if (typeof req.query.to === "string") q = q.lte("event_date", req.query.to);
  res.json({ data: await unwrap(q) });
}));

/* ---- topic progress ---- */
r.get("/topic-progress", wrap(async (req, res) => {
  res.json({ data: await unwrap(req.supabase!.from("topic_progress").select("*,syllabus_topics(id,code,name,subject_id)").eq("user_id", req.user!.id)) });
}));
const progressPatch = z.object({ status: z.enum(["not_started", "in_progress", "completed"]).optional(), first_pass_done: z.boolean().optional(), pyq_done: z.boolean().optional(),
  revision_done: z.boolean().optional(), weak: z.boolean().optional(), notes: z.string().max(2000).nullable().optional() }).strict().refine((b) => Object.keys(b).length > 0, "Nothing to update");
r.patch("/topic-progress/:topicId", validateBody(progressPatch), wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const topicId = Number(req.params.topicId);
  if (!Number.isInteger(topicId) || topicId < 1) throw new HttpError(400, "VALIDATION_ERROR", "Invalid topic id.");
  const topic = await unwrap(db.from("syllabus_topics").select("id").eq("id", topicId).maybeSingle());
  if (!topic) throw notFound("Topic");
  const cur = (await unwrap(db.from("topic_progress").select("*").eq("user_id", userId).eq("topic_id", topicId).maybeSingle())) ?? { status: "not_started", first_pass_done: false, pyq_done: false, revision_done: false, weak: false, notes: null };
  const merged = { ...cur, ...req.body };
  // PDF rule (completion checklist): a unit counts as complete only after first pass, PYQs and one revision.
  if (merged.status === "completed" && !(merged.first_pass_done && merged.pyq_done && merged.revision_done))
    throw new HttpError(422, "COMPLETION_RULE", "A topic is complete only after the first pass, PYQs and one revision are all done.");
  const row = { user_id: userId, topic_id: topicId, status: merged.status, first_pass_done: merged.first_pass_done, pyq_done: merged.pyq_done, revision_done: merged.revision_done, weak: merged.weak, notes: merged.notes };
  res.json({ data: await unwrap(db.from("topic_progress").upsert(row, { onConflict: "user_id,topic_id" }).select("*").single()) });
}));
export default r;

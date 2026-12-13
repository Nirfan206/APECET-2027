import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { HttpError, notFound, unwrap, wrap, dbError } from "../lib/http.js";

/**
 * Test attempts (diagnostics, PYQ, re-attempts, mocks). Only scores the student enters are stored: no question content.
 * Marks: the PDF states 200 questions = 200 marks, so a section's marks = its correct answers (no negative marking is defined).
 * Section subject ids: 1 Engineering, 2 Mathematics, 3 Physics, 4 Chemistry.
 */
const r = Router();
const SECTION_QS: Record<number, string> = { 1: "eng_qs", 2: "math_qs", 3: "phy_qs", 4: "chem_qs" };
const uuid = z.string().uuid();
const checkId = (v: string) => { if (!uuid.safeParse(v).success) throw new HttpError(400, "VALIDATION_ERROR", "Invalid id."); };

const startSchema = z.object({ test_id: z.number().int().positive(), started_at: z.string().datetime().optional() }).strict();
r.post("/test-results", requireAuth, validateBody(startSchema), wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const b = req.body as z.infer<typeof startSchema>;
  const test = await unwrap(db.from("test_schedules").select("id").eq("id", b.test_id).maybeSingle());
  if (!test) throw notFound("Test");
  for (let attempt = 0; attempt < 3; attempt++) {
    const last = await unwrap(db.from("test_results").select("attempt_no").eq("user_id", userId).eq("test_id", b.test_id).order("attempt_no", { ascending: false }).limit(1));
    const next = (last?.[0]?.attempt_no ?? 0) + 1;
    const { data, error } = await db.from("test_results").insert({ user_id: userId, test_id: b.test_id, attempt_no: next, started_at: b.started_at ?? new Date().toISOString() }).select("*").single();
    if (!error) return res.status(201).json({ data });
    if (error.code !== "23505") throw dbError(error); // concurrent attempt number: retry
  }
  throw new HttpError(409, "CONFLICT", "Could not allocate an attempt number. Please retry.");
}));

const sectionSchema = z.object({
  subject_id: z.number().int().min(1).max(4), attempted: z.number().int().min(0).max(200), correct: z.number().int().min(0).max(200),
  incorrect: z.number().int().min(0).max(200), skipped: z.number().int().min(0).max(200),
  guessed: z.number().int().min(0).max(200).default(0), minutes_used: z.number().int().min(0).max(180).nullable().optional(),
}).strict().superRefine((s, ctx) => {
  if (s.correct + s.incorrect > s.attempted) ctx.addIssue({ code: "custom", message: "correct + incorrect cannot exceed attempted", path: ["attempted"] });
  if (s.guessed > s.attempted) ctx.addIssue({ code: "custom", message: "guessed cannot exceed attempted", path: ["guessed"] });
});
const sectionsSchema = z.object({ sections: z.array(sectionSchema).min(1).max(4) }).strict()
  .refine((b) => new Set(b.sections.map((s) => s.subject_id)).size === b.sections.length, "Each subject may appear only once");

async function ownResult(db: ReturnType<typeof Object>, userId: string, id: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = await unwrap((db as any).from("test_results").select("*, test_schedules(*)").eq("id", id).eq("user_id", userId).maybeSingle());
  if (!row) throw notFound("Test attempt"); return row;
}

r.put("/test-results/:id/sections", requireAuth, validateBody(sectionsSchema), wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const id = String(req.params.id); checkId(id);
  const result = await ownResult(db, userId, id); const test = result.test_schedules;
  for (const s of (req.body as z.infer<typeof sectionsSchema>).sections) {
    const limit = test[SECTION_QS[s.subject_id]!] as number | null; // null = the PDF does not state this section size
    if (limit != null && s.attempted + s.skipped > limit)
      throw new HttpError(422, "SECTION_TOO_LARGE", `This test has only ${limit} questions in that section (attempted + skipped = ${s.attempted + s.skipped}).`);
  }
  const existing: { id: string; subject_id: number }[] = await unwrap(db.from("test_section_results").select("id,subject_id").eq("result_id", id));
  for (const s of (req.body as z.infer<typeof sectionsSchema>).sections) {
    const row = { result_id: id, ...s }; const found = existing.find((e) => e.subject_id === s.subject_id);
    const q = found ? db.from("test_section_results").update(row).eq("id", found.id) : db.from("test_section_results").insert(row);
    await unwrap(q.select("id"));
  }
  res.json({ data: await unwrap(db.from("test_section_results").select("*").eq("result_id", id).order("subject_id")) });
}));

const finishSchema = z.object({ total_score: z.number().min(0).max(200).optional(), minutes_used: z.number().int().min(0).max(240).optional() }).strict();
r.post("/test-results/:id/finish", requireAuth, validateBody(finishSchema), wrap(async (req, res) => {
  const db = req.supabase!, userId = req.user!.id; const id = String(req.params.id); checkId(id); const b = req.body as z.infer<typeof finishSchema>;
  await ownResult(db, userId, id);
  const sections: { correct: number; guessed: number; minutes_used: number | null }[] = await unwrap(db.from("test_section_results").select("correct,guessed,minutes_used").eq("result_id", id));
  if (!sections.length && b.total_score === undefined) throw new HttpError(422, "NO_SCORES", "Enter section scores or a total score first.");
  const sum = (f: (s: (typeof sections)[number]) => number) => sections.reduce((a, s) => a + f(s), 0);
  const patch = {
    taken_at: new Date().toISOString(), total_score: b.total_score ?? sum((s) => s.correct), guessed_count: sum((s) => s.guessed ?? 0),
    minutes_used: b.minutes_used ?? (sections.some((s) => s.minutes_used != null) ? sum((s) => s.minutes_used ?? 0) : null),
  };
  await unwrap(db.from("test_results").update(patch).eq("id", id).eq("user_id", userId).select("id").single());
  res.json({ data: await getDetail(db, userId, id) });
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getDetail(db: any, userId: string, id: string) {
  const result = await ownResult(db, userId, id);
  const sections: Record<string, number | null>[] = await unwrap(db.from("test_section_results").select("*").eq("result_id", id).order("subject_id"));
  const withAcc = sections.map((s) => ({ ...s, accuracy: s.attempted ? Math.round(((s.correct as number) / (s.attempted as number)) * 1000) / 10 : null }));
  const attempted = sections.reduce((a, s) => a + (s.attempted ?? 0), 0), correct = sections.reduce((a, s) => a + (s.correct ?? 0), 0);
  return { ...result, sections: withAcc, accuracy: attempted ? Math.round((correct / attempted) * 1000) / 10 : null,
    target_score: result.test_schedules?.target_score ?? null, target_text: result.test_schedules?.target_text ?? null };
}
r.get("/test-results/:id", requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id); checkId(id);
  res.json({ data: await getDetail(req.supabase!, req.user!.id, id) });
}));
r.delete("/test-results/:id", requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id); checkId(id);
  await ownResult(req.supabase!, req.user!.id, id);
  await unwrap(req.supabase!.from("test_results").delete().eq("id", id).eq("user_id", req.user!.id));
  res.status(204).end();
}));
export default r;

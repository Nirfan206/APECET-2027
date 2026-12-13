import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { PostgrestError } from "@supabase/supabase-js";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

/** Wrap an async handler so rejections reach the central error handler. */
export const wrap = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

// Friendly, non-leaking messages for known database constraints (names come from migrations 001/002).
const CONSTRAINT_MESSAGES: Record<string, string> = {
  ss_one_active_per_user: "You already have an active study session. Stop or resume it first.",
  ss_client_key_uq: "This study session was already started.",
  test_results_attempt_uq: "This attempt number already exists. Please retry.",
  mcq_counts_chk: "Correct plus incorrect answers cannot exceed attempted questions.",
  ute_time_chk: "End time must be after start time.",
  alarms_weekdays_chk: "Weekdays must be numbers from 0 (Sunday) to 6 (Saturday).",
  ute_one_copy_per_block: "This timetable entry already exists.",
  plan_blocks_time_chk: "End time must be after start time.",
};
const CODE_MAP: Record<string, [number, string, string]> = {
  "23505": [409, "CONFLICT", "That record already exists or conflicts with an existing one."],
  "23503": [422, "INVALID_REFERENCE", "A referenced record does not exist."],
  "23514": [422, "CONSTRAINT_VIOLATION", "The values provided are not allowed."],
  "23502": [422, "MISSING_VALUE", "A required value is missing."],
  "22P02": [400, "INVALID_INPUT", "One of the values has an invalid format."],
  "22007": [400, "INVALID_INPUT", "One of the values has an invalid date or time format."],
  "42501": [403, "FORBIDDEN", "You do not have permission to perform this action."],
  PGRST116: [404, "NOT_FOUND", "The requested record was not found."],
  PGRST301: [401, "INVALID_TOKEN", "Session invalid or expired."],
};

export function dbError(e: Pick<PostgrestError, "code" | "message">): HttpError {
  const mapped = CODE_MAP[e.code];
  if (!mapped) return new HttpError(500, "DATABASE_ERROR", "A database error occurred.");
  const named = Object.keys(CONSTRAINT_MESSAGES).find((c) => e.message?.includes(c));
  return new HttpError(mapped[0], mapped[1], named ? CONSTRAINT_MESSAGES[named]! : mapped[2]);
}
export function sendDbError(res: Response, e: Pick<PostgrestError, "code" | "message">) {
  const h = dbError(e);
  return res.status(h.status).json({ error: { code: h.code, message: h.message } });
}
/** Await a supabase query and return its data, throwing a mapped HttpError on failure. */
// Rows are not generated from a typed Database schema, so results are intentionally permissive (validated at the edges by zod).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function unwrap<T = any>(q: PromiseLike<{ data: any; error: PostgrestError | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw dbError(error);
  return data as T;
}
export const notFound = (what = "Record") => new HttpError(404, "NOT_FOUND", `${what} not found.`);

/** Optional pagination: only applied when page or limit is supplied (keeps existing list contracts). */
export function pageParams(query: Request["query"], defaultLimit = 500) {
  const hasPaging = query.page !== undefined || query.limit !== undefined;
  const limit = Math.min(Math.max(parseInt(String(query.limit ?? defaultLimit), 10) || defaultLimit, 1), 500);
  const page = Math.max(parseInt(String(query.page ?? 1), 10) || 1, 1);
  return { hasPaging, limit, page, from: (page - 1) * limit, to: (page - 1) * limit + limit - 1 };
}
export const pageMeta = (p: ReturnType<typeof pageParams>, total: number | null) =>
  p.hasPaging ? { page: p.page, limit: p.limit, total: total ?? 0, totalPages: Math.max(1, Math.ceil((total ?? 0) / p.limit)) } : undefined;

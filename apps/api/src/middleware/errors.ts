import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { HttpError } from "../lib/http.js";
import { env } from "../config/env.js";

export const notFound = (_req: Request, res: Response) =>
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });

export const errorHandler = (e: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (e instanceof HttpError) return res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details } });
  if (e instanceof ZodError) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid request.", details: e.flatten() } });
  if ((e as { type?: string })?.type === "entity.parse.failed") return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON." } });
  console.error(`[${req.method} ${req.path}]`, e);
  // Never leak internals in production.
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: env.NODE_ENV === "production" ? "Unexpected server error." : e instanceof Error ? e.message : "Unexpected error" } });
};

import type { Request, Response, NextFunction } from "express";
import type { ZodType } from "zod";
const fail = (res: Response, flat: unknown) => res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid request.", details: flat } });
export const validateBody = (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) return fail(res, parsed.error.flatten());
  req.body = parsed.data; next();
};
export const validateQuery = (schema: ZodType) => (req: Request, res: Response, next: NextFunction) => {
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) return fail(res, parsed.error.flatten());
  (req as Request & { q: unknown }).q = parsed.data; next();
};

import { describe, it, expect } from "vitest";
import { dbError, pageParams, pageMeta, HttpError } from "../../src/lib/http.js";

describe("database error mapping", () => {
  it("maps known Postgres codes to safe statuses and friendly messages", () => {
    expect(dbError({ code: "23505", message: 'duplicate key value violates unique constraint "ss_one_active_per_user"' })).toMatchObject({ status: 409, message: expect.stringMatching(/active study session/) });
    expect(dbError({ code: "23514", message: 'violates check constraint "mcq_counts_chk"' }).message).toMatch(/cannot exceed attempted/);
    expect(dbError({ code: "PGRST116", message: "no rows" }).status).toBe(404);
    expect(dbError({ code: "42501", message: "permission denied" }).status).toBe(403);
  });
  it("never leaks raw database text for unknown errors", () => {
    const e = dbError({ code: "XX000", message: 'relation "secret_table" exploded' });
    expect(e).toBeInstanceOf(HttpError); expect(e.status).toBe(500); expect(e.message).not.toMatch(/secret_table/);
  });
});
describe("pagination", () => {
  it("is off unless requested, and clamps limits", () => {
    expect(pageParams({}).hasPaging).toBe(false);
    const p = pageParams({ page: "3", limit: "20" }); expect(p).toMatchObject({ page: 3, limit: 20, from: 40, to: 59, hasPaging: true });
    expect(pageParams({ limit: "99999" }).limit).toBe(500); expect(pageParams({ page: "-4", limit: "abc" }).page).toBe(1);
    expect(pageMeta(p, 95)).toEqual({ page: 3, limit: 20, total: 95, totalPages: 5 }); expect(pageMeta(pageParams({}), 5)).toBeUndefined();
  });
});

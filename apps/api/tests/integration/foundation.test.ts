import { describe, it, expect, beforeAll } from "vitest";
import { http, makeUser, q, type TestUser } from "../harness/helpers.js";

describe("foundation, auth guard and reference data", () => {
  let a: TestUser;
  beforeAll(async () => { a = await makeUser("a"); });

  it("health endpoint", async () => { const r = await (await http()).get("/health"); expect(r.status).toBe(200); expect(r.body.status).toBe("ok"); });
  it("unknown route returns JSON 404", async () => { const r = await (await http()).get("/api/v1/nope").set(a.auth); expect(r.status).toBe(404); expect(r.body.error.code).toBe("NOT_FOUND"); });
  it("protected routes require a token", async () => {
    const h = await http();
    for (const path of ["/api/v1/student/profile", "/api/v1/reference/days", "/api/v1/activity/study-sessions/active", "/api/v1/personal/notes", "/api/v1/student/analytics"])
      expect((await h.get(path)).status, path).toBe(401);
  });
  it("rejects a garbage / non-user token", async () => {
    const r = await (await http()).get("/api/v1/student/profile").set("Authorization", "Bearer not-a-real-token"); expect(r.status).toBe(401); expect(r.body.error.code).toBe("INVALID_TOKEN");
  });
  it("signup/login validate input before contacting Supabase Auth", async () => {
    const h = await http();
    expect((await h.post("/api/v1/auth/signup").send({ email: "nope", password: "short" })).status).toBe(400);
    expect((await h.post("/api/v1/auth/login").send({})).status).toBe(400);
  });
  it("malformed JSON gives 400 JSON, not a stack trace", async () => {
    const r = await (await http()).post("/api/v1/personal/notes").set(a.auth).set("Content-Type", "application/json").send("{bad json"); expect(r.status).toBe(400); expect(r.body.error.code).toBe("INVALID_JSON");
  });

  it("serves the verified PDF reference data", async () => {
    const h = await http();
    expect((await h.get("/api/v1/reference/days").set(a.auth)).body.data).toHaveLength(110);
    expect((await h.get("/api/v1/reference/tests").set(a.auth)).body.data).toHaveLength(23);
    expect((await h.get("/api/v1/reference/topics").set(a.auth)).body.data).toHaveLength(38);
    expect((await h.get("/api/v1/reference/subjects").set(a.auth)).body.data).toHaveLength(4);
    expect((await h.get("/api/v1/reference/phases").set(a.auth)).body.data).toHaveLength(6);
    const day = await h.get("/api/v1/reference/days/2026-12-14").set(a.auth);
    expect(day.body.data.day_type).toBe("H"); expect(day.body.data.preparation_phases.id).toBe(1);
    const blocks = await h.get("/api/v1/reference/days/2026-12-14/blocks").set(a.auth);
    expect(blocks.body.data.some((b: { title: string }) => b.title === "Digital Electronics")).toBe(true);
    const range = await h.get("/api/v1/reference/blocks?from=2026-12-14&to=2026-12-20").set(a.auth); expect(range.body.data.length).toBeGreaterThan(20);
    const topic = await h.get("/api/v1/reference/topics/1").set(a.auth); expect(topic.body.data.sessions.length).toBeGreaterThan(0);
    expect((await h.get("/api/v1/reference/days/not-a-date").set(a.auth)).status).toBe(400);
    expect((await h.get("/api/v1/reference/days/2030-01-01").set(a.auth)).status).toBe(404);
  });
  it("students cannot modify reference data through the API's own client (RLS/grants)", async () => {
    const before = await q("select md5(string_agg(title,'|' order by id)) m from plan_blocks");
    // no write endpoints exist; verify the DB itself would refuse as the authenticated role
    await expect(q("set local role authenticated; update plan_blocks set title='x'")).rejects.toThrow();
    const after = await q("select md5(string_agg(title,'|' order by id)) m from plan_blocks"); expect(after[0]!.m).toBe(before[0]!.m);
  });
});

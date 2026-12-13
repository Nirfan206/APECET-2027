import { describe, it, expect, beforeAll } from "vitest";
import { http, makeUser, q, type TestUser } from "../harness/helpers.js";

describe("personal timetable (editable copy of the PDF plan) and topic progress", () => {
  let a: TestUser, b: TestUser, entry: { id: string; title: string; plan_block_id: number; entry_date: string };
  beforeAll(async () => {
    a = await makeUser("a"); b = await makeUser("b");
    const r = await (await http()).get("/api/v1/student/timetable-entries?from=2026-12-14&to=2026-12-14").set(a.auth);
    entry = r.body.data.find((e: { slot: string }) => e.slot === "ENG");
  });

  it("each new student automatically receives all 503 plan blocks", async () => {
    const r = await (await http()).get("/api/v1/student/timetable-entries?limit=1").set(a.auth);
    expect(r.body.meta.total).toBe(503);
    expect(entry.title).toBe("Digital Electronics");
  });
  it("editing an entry marks it edited and never touches the reference plan", async () => {
    const h = await http();
    const r = await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ title: "My DE session", start_time: "07:00", end_time: "09:00" });
    expect(r.status).toBe(200); expect(r.body.data.edited).toBe(true); expect(r.body.data.title).toBe("My DE session");
    const ref = await q("select title from plan_blocks where id=$1", [entry.plan_block_id]); expect(ref[0]!.title).toBe("Digital Electronics");
    const other = await h.get("/api/v1/student/timetable-entries?from=2026-12-14&to=2026-12-14").set(b.auth); // student B is unaffected
    expect(other.body.data.find((e: { slot: string }) => e.slot === "ENG").title).toBe("Digital Electronics");
  });
  it("reset restores the original plan", async () => {
    const r = await (await http()).post(`/api/v1/student/timetable-entries/${entry.id}/reset`).set(a.auth);
    expect(r.status).toBe(200); expect(r.body.data.title).toBe("Digital Electronics"); expect(r.body.data.edited).toBe(false);
  });
  it("reschedule remembers the original date; completed entries cannot be moved", async () => {
    const h = await http();
    const r = await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ entry_date: "2026-12-30" });
    expect(r.body.data.status).toBe("rescheduled"); expect(r.body.data.rescheduled_from).toBe("2026-12-14");
    await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ status: "completed" });
    expect((await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ entry_date: "2026-12-31" })).status).toBe(409);
  });
  it("invalid input is rejected: bad time order, unknown fields, spoofed user_id", async () => {
    const h = await http();
    const bad = await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ start_time: "10:00", end_time: "09:00" });
    expect(bad.status).toBe(422); expect(bad.body.error.message).toMatch(/End time/);
    expect((await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth).send({ user_id: b.id, title: "x" })).status).toBe(400);
    expect((await h.patch(`/api/v1/student/timetable-entries/not-a-uuid`).set(a.auth).send({ title: "x" })).status).toBe(400);
  });
  it("another student can neither read nor change my entry", async () => {
    const h = await http();
    expect((await h.patch(`/api/v1/student/timetable-entries/${entry.id}`).set(b.auth).send({ title: "hacked" })).status).toBe(404);
    expect((await h.post(`/api/v1/student/timetable-entries/${entry.id}/reset`).set(b.auth)).status).toBe(404);
    expect((await h.delete(`/api/v1/student/timetable-entries/${entry.id}`).set(b.auth)).status).toBe(404);
    expect((await q("select title from user_timetable_entries where id=$1", [entry.id]))[0]!.title).not.toBe("hacked");
  });
  it("plan entries cannot be deleted, custom entries can", async () => {
    const h = await http();
    expect((await h.delete(`/api/v1/student/timetable-entries/${entry.id}`).set(a.auth)).status).toBe(409);
    const c = await h.post("/api/v1/student/timetable-entries").set(a.auth).send({ entry_date: "2027-01-02", title: "Extra practice", start_time: "18:00", end_time: "19:00" });
    expect(c.status).toBe(201); expect(c.body.data.slot).toBe("CUSTOM");
    expect((await h.delete(`/api/v1/student/timetable-entries/${c.body.data.id}`).set(a.auth)).status).toBe(204);
  });
  it("sync is idempotent and calendar merges study + tests", async () => {
    const h = await http();
    expect((await h.post("/api/v1/student/timetable/sync").set(a.auth)).body.data.added).toBe(0);
    const cal = await h.get("/api/v1/student/calendar?from=2026-12-20&to=2026-12-20").set(a.auth);
    expect(cal.body.data.some((e: { event_kind: string }) => e.event_kind === "test")).toBe(true);
    expect(cal.body.data.some((e: { event_kind: string }) => e.event_kind === "study")).toBe(true);
  });

  it("topic progress enforces the PDF completion rule", async () => {
    const h = await http();
    const r1 = await h.patch("/api/v1/student/topic-progress/1").set(a.auth).send({ status: "completed" });
    expect(r1.status).toBe(422); expect(r1.body.error.code).toBe("COMPLETION_RULE");
    const r2 = await h.patch("/api/v1/student/topic-progress/1").set(a.auth).send({ first_pass_done: true, pyq_done: true, revision_done: true, status: "completed" });
    expect(r2.status).toBe(200); expect(r2.body.data.status).toBe("completed");
    expect((await h.patch("/api/v1/student/topic-progress/999").set(a.auth).send({ weak: true })).status).toBe(404);
    const mine = await h.get("/api/v1/student/topic-progress").set(a.auth); const theirs = await h.get("/api/v1/student/topic-progress").set(b.auth);
    expect(mine.body.data).toHaveLength(38);
    expect(theirs.body.data.find((p: { topic_id: number }) => p.topic_id === 1).status).toBe("not_started");
  });
  it("profile: valid timezone only, own row only", async () => {
    const h = await http();
    expect((await h.patch("/api/v1/student/profile").set(a.auth).send({ timezone: "Mars/Olympus" })).status).toBe(400);
    const r = await h.patch("/api/v1/student/profile").set(a.auth).send({ display_name: "Asha", exam_date: "2027-04-20" });
    expect(r.body.data.display_name).toBe("Asha"); expect(r.body.data.id).toBe(a.id);
    expect((await h.get("/api/v1/student/profile").set(b.auth)).body.data.display_name).not.toBe("Asha");
  });
});

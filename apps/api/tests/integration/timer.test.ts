import { describe, it, expect, beforeAll } from "vitest";
import { http, makeUser, q, type TestUser } from "../harness/helpers.js";
import { todayIn, secondsOfDayIn } from "../../src/lib/tz.js";

const base = "/api/v1/activity/study-sessions";
const shift = (id: string, seconds: number) => q("update study_sessions set last_resumed_at = last_resumed_at - make_interval(secs => $2), started_at = started_at - make_interval(secs => $2) where id=$1", [id, seconds]);

describe("study timer state machine", () => {
  let a: TestUser, b: TestUser;
  beforeAll(async () => { a = await makeUser("a"); b = await makeUser("b"); });

  it("start validates its input", async () => {
    const h = await http();
    expect((await h.post(`${base}/start`).set(a.auth).send({})).status).toBe(400);
    expect((await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 30 })).status).toBe(400);
    expect((await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 600, user_id: b.id })).status).toBe(400);
    expect((await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 600, subject_id: 2, topic_id: 1 })).status).toBe(422); // topic 1 is Engineering
  });

  it("full lifecycle: start, recover, pause, resume, stop; the timer never auto-completes", async () => {
    const h = await http();
    const s = await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 5400, topic_id: 1, client_key: "key-lifecycle-1" });
    expect(s.status).toBe(201); expect(s.body.data.status).toBe("running"); expect(s.body.data.subject_id).toBe(1); const id = s.body.data.id;

    // a second start is refused, and replaying the same key is idempotent
    const dup = await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 600 });
    expect(dup.status).toBe(409); expect(dup.body.error.code).toBe("ACTIVE_SESSION_EXISTS");
    const replay = await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 5400, client_key: "key-lifecycle-1" });
    expect(replay.status).toBe(200); expect(replay.body.data.id).toBe(id); expect(replay.body.meta.replayed).toBe(true);

    // "refresh": the active session is recoverable with server-computed elapsed time
    await shift(id, 120);
    const act = await h.get(`${base}/active`).set(a.auth);
    expect(act.body.data.id).toBe(id); expect(act.body.data.elapsed_seconds).toBeGreaterThanOrEqual(119); expect(act.body.data.elapsed_seconds).toBeLessThan(126);
    expect(act.body.data.remaining_seconds).toBeLessThanOrEqual(5400 - 119);

    const p = await h.post(`${base}/${id}/pause`).set(a.auth);
    expect(p.status).toBe(200); expect(p.body.data.status).toBe("paused"); expect(p.body.data.accumulated_seconds).toBeGreaterThanOrEqual(119); expect(p.body.data.accumulated_seconds).toBeLessThan(126);
    const frozen = p.body.data.elapsed_seconds; await new Promise((r) => setTimeout(r, 1200));
    expect((await h.get(`${base}/active`).set(a.auth)).body.data.elapsed_seconds).toBe(frozen); // paused time does not count
    expect((await h.post(`${base}/${id}/pause`).set(a.auth)).status).toBe(409);

    const r = await h.post(`${base}/${id}/resume`).set(a.auth); expect(r.body.data.status).toBe("running");
    expect((await h.post(`${base}/${id}/resume`).set(a.auth)).status).toBe(409);
    await shift(id, 400); // pretend 400 more seconds were studied
    const st = await h.post(`${base}/${id}/stop`).set(a.auth).send({ notes: "Boolean algebra done" });
    expect(st.status).toBe(200); expect(st.body.data.status).toBe("ended"); expect(st.body.data.completed).toBe(false); // not auto-completed
    expect(st.body.data.actual_seconds).toBeGreaterThanOrEqual(519); expect(st.body.data.notes).toBe("Boolean algebra done");
    expect((await h.get(`${base}/active`).set(a.auth)).body.data).toBeNull();
    expect((await h.post(`${base}/${id}/stop`).set(a.auth).send({})).status).toBe(409);

    // 5+ minutes studied => streak starts
    const streak = await q("select current_streak,best_streak,last_study_date::text d from study_streaks where user_id=$1", [a.id]);
    expect(streak[0]!.current_streak).toBe(1); expect(streak[0]!.d).toBe(todayIn());
    // the student, not the timer, marks completion
    const done = await h.patch(`${base}/${id}`).set(a.auth).send({ completed: true }); expect(done.body.data.completed).toBe(true);
    const hist = await h.get(`${base}/history?limit=5`).set(a.auth); expect(hist.body.meta.total).toBe(1);
  });

  it("another student cannot see or control my session", async () => {
    const h = await http();
    const s = await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 600 }); const id = s.body.data.id;
    for (const path of ["pause", "resume", "stop"]) expect((await h.post(`${base}/${id}/${path}`).set(b.auth)).status, path).toBe(404);
    expect((await h.get(`${base}/${id}`).set(b.auth)).status).toBe(404);
    expect((await h.get(`${base}/active`).set(b.auth)).body.data).toBeNull();
    await h.post(`${base}/${id}/stop`).set(a.auth).send({});
  });

  it("two simultaneous pause clicks never double count (compare-and-swap)", async () => {
    const h = await http();
    const s = await h.post(`${base}/start`).set(a.auth).send({ planned_seconds: 900 }); const id = s.body.data.id; await shift(id, 60);
    const [x, y] = await Promise.all([h.post(`${base}/${id}/pause`).set(a.auth), h.post(`${base}/${id}/pause`).set(a.auth)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const row = await q("select accumulated_seconds from study_sessions where id=$1", [id]); expect(row[0]!.accumulated_seconds).toBeLessThan(66);
    await h.post(`${base}/${id}/stop`).set(a.auth).send({});
  });

  it("two simultaneous starts create exactly one session", async () => {
    const h = await http();
    const [x, y] = await Promise.all([h.post(`${base}/start`).set(b.auth).send({ planned_seconds: 600 }), h.post(`${base}/start`).set(b.auth).send({ planned_seconds: 600 })]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    const open = await q("select count(*)::int n from study_sessions where user_id=$1 and status in ('running','paused')", [b.id]); expect(open[0]!.n).toBe(1);
    await h.post(`${base}/${(x.status === 201 ? x : y).body.data.id}/stop`).set(b.auth).send({});
  });

  it("entry-linked sessions: ownership, late-start remaining time, completion updates the entry", async () => {
    const h = await http();
    const bEntry = (await h.get("/api/v1/student/timetable-entries?limit=1").set(b.auth)).body.data[0];
    expect((await h.post(`${base}/start`).set(a.auth).send({ entry_id: bEntry.id, planned_seconds: 600 })).status).toBe(422); // someone else's entry

    const now = secondsOfDayIn(), start = Math.max(0, now - 3600), end = Math.min(86399, now + 3600);
    const hm = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    const e = await h.post("/api/v1/student/timetable-entries").set(a.auth).send({ entry_date: todayIn(), title: "Late start test", start_time: hm(start), end_time: hm(end) });
    const s = await h.post(`${base}/start`).set(a.auth).send({ entry_id: e.body.data.id });
    expect(s.status).toBe(201); expect(Math.abs(s.body.data.planned_seconds - (end - secondsOfDayIn()))).toBeLessThan(10); // only the REMAINING window is planned
    expect((await h.get("/api/v1/student/timetable-entries?status=in_progress").set(a.auth)).body.data.some((x: { id: string }) => x.id === e.body.data.id)).toBe(true);
    await h.post(`${base}/${s.body.data.id}/stop`).set(a.auth).send({ completed: true });
    expect((await q("select status from user_timetable_entries where id=$1", [e.body.data.id]))[0]!.status).toBe("completed");

    const noTimes = await h.post("/api/v1/student/timetable-entries").set(a.auth).send({ entry_date: todayIn(), title: "No times" });
    expect((await h.post(`${base}/start`).set(a.auth).send({ entry_id: noTimes.body.data.id })).status).toBe(422);
  });
});

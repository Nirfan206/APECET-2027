import { describe, it, expect, beforeAll } from "vitest";
import { http, makeUser, q, type TestUser } from "../harness/helpers.js";

const A = "/api/v1/activity", S = "/api/v1/student";
describe("MCQ practice, test attempts and analytics", () => {
  let a: TestUser, b: TestUser;
  beforeAll(async () => { a = await makeUser("a"); b = await makeUser("b"); });

  it("MCQ logs validate counts, ownership and topics", async () => {
    const h = await http();
    expect((await h.post(`${A}/mcq-logs`).set(a.auth).send({ attempted: 10, correct: 8, incorrect: 5, skipped: 0 })).status).toBe(400);
    expect((await h.post(`${A}/mcq-logs`).set(a.auth).send({ attempted: 10, correct: 8, incorrect: 2, skipped: 0, user_id: b.id })).status).toBe(400);
    expect((await h.post(`${A}/mcq-logs`).set(a.auth).send({ attempted: 10, correct: 8, incorrect: 2, skipped: 0, topic_id: 9999 })).status).toBe(422);
    const bs = await h.post(`${A}/study-sessions/start`).set(b.auth).send({ planned_seconds: 600 });
    expect((await h.post(`${A}/mcq-logs`).set(a.auth).send({ attempted: 5, correct: 5, incorrect: 0, skipped: 0, session_id: bs.body.data.id })).status).toBe(422); // B's session
    await h.post(`${A}/study-sessions/${bs.body.data.id}/stop`).set(b.auth).send({});
    const ok = await h.post(`${A}/mcq-logs`).set(a.auth).send({ topic_id: 1, planned: 25, attempted: 20, correct: 15, incorrect: 5, skipped: 5, seconds_spent: 900 });
    expect(ok.status).toBe(201); expect(ok.body.data.user_id).toBe(a.id);
    const list = await h.get(`${A}/mcq-logs?topic_id=1&limit=10`).set(a.auth); expect(list.body.meta.total).toBe(1);
    expect((await h.get(`${A}/mcq-logs`).set(b.auth)).body.data).toHaveLength(0);
    expect((await h.delete(`${A}/mcq-logs/${ok.body.data.id}`).set(b.auth)).status).toBe(404);
    expect((await h.delete(`${A}/mcq-logs/${ok.body.data.id}`).set(a.auth)).status).toBe(204);
  });

  it("analytics: empty data stays empty (no invented numbers)", async () => {
    const r = await (await http()).get(`${S}/analytics?days=14`).set(a.auth); const d = r.body.data;
    expect(r.status).toBe(200); expect(d.study.by_day).toHaveLength(14); expect(d.study.total_seconds).toBe(0);
    expect(d.mcq.accuracy).toBeNull(); expect(d.tests).toEqual([]); expect(d.weak_topics.items).toEqual([]); expect(d.weak_topics.enough_data).toBe(false);
    expect(d.completion).toHaveLength(4); expect(d.completion.every((c: { percent: number }) => c.percent === 0)).toBe(true);
  });

  it("analytics: weak topics need enough data; student flags always count", async () => {
    const h = await http(); const c = await makeUser("c");
    await h.post(`${A}/mcq-logs`).set(c.auth).send({ topic_id: 4, attempted: 5, correct: 1, incorrect: 4, skipped: 0 });        // too few questions to judge
    let d = (await h.get(`${S}/analytics`).set(c.auth)).body.data; expect(d.weak_topics.items).toEqual([]);
    await h.post(`${A}/mcq-logs`).set(c.auth).send({ topic_id: 4, attempted: 10, correct: 4, incorrect: 6, skipped: 0 });       // now 15 attempted, 5 correct => 33%
    d = (await h.get(`${S}/analytics`).set(c.auth)).body.data;
    expect(d.weak_topics.items).toHaveLength(1); expect(d.weak_topics.items[0]).toMatchObject({ topic_id: 4, attempted: 15, accuracy: 33.3, reason: "low_accuracy" }); expect(d.weak_topics.enough_data).toBe(true);
    await h.patch(`${S}/topic-progress/2`).set(c.auth).send({ weak: true });
    d = (await h.get(`${S}/analytics`).set(c.auth)).body.data; expect(d.weak_topics.items.map((x: { topic_id: number }) => x.topic_id).sort()).toEqual([2, 4]);
    expect(d.mcq.by_subject.find((s: { subject_id: number }) => s.subject_id === 1).attempted).toBe(15);
  });

  it("test attempts: numbering, section limits, scoring, ownership", async () => {
    const h = await http();
    const tests = (await h.get("/api/v1/reference/tests").set(a.auth)).body.data as { id: number; label: string; eng_qs: number | null; phy_qs: number | null; is_synthetic: boolean }[];
    const pyq1 = tests.find((t) => t.label === "PYQ Practice 1")!, diag1 = tests.find((t) => t.label === "Diagnostic Test 1")!;
    expect(tests.filter((t) => t.is_synthetic)).toHaveLength(3); expect(diag1.phy_qs).toBeNull();

    expect((await h.post(`${A}/test-results`).set(a.auth).send({ test_id: 99999 })).status).toBe(404);
    const [r1, r2] = [await h.post(`${A}/test-results`).set(a.auth).send({ test_id: pyq1.id }), await h.post(`${A}/test-results`).set(a.auth).send({ test_id: pyq1.id })];
    expect([r1.body.data.attempt_no, r2.body.data.attempt_no]).toEqual([1, 2]); const id = r1.body.data.id;

    const tooBig = await h.put(`${A}/test-results/${id}/sections`).set(a.auth).send({ sections: [{ subject_id: 1, attempted: 25, correct: 10, incorrect: 15, skipped: 0 }] });
    expect(tooBig.status).toBe(422); expect(tooBig.body.error.code).toBe("SECTION_TOO_LARGE"); // PYQ Practice 1 has 20 Engineering questions
    expect((await h.put(`${A}/test-results/${id}/sections`).set(a.auth).send({ sections: [{ subject_id: 1, attempted: 10, correct: 8, incorrect: 5, skipped: 0 }] })).status).toBe(400);
    expect((await h.put(`${A}/test-results/${id}/sections`).set(a.auth).send({ sections: [{ subject_id: 1, attempted: 10, correct: 5, incorrect: 5, skipped: 0 }, { subject_id: 1, attempted: 1, correct: 1, incorrect: 0, skipped: 0 }] })).status).toBe(400);
    expect((await h.put(`${A}/test-results/${id}/sections`).set(b.auth).send({ sections: [{ subject_id: 1, attempted: 1, correct: 1, incorrect: 0, skipped: 0 }] })).status).toBe(404);

    const secs = [{ subject_id: 1, attempted: 20, correct: 14, incorrect: 6, skipped: 0, guessed: 3, minutes_used: 18 }, { subject_id: 2, attempted: 10, correct: 6, incorrect: 4, skipped: 0, guessed: 1, minutes_used: 12 }];
    expect((await h.put(`${A}/test-results/${id}/sections`).set(a.auth).send({ sections: secs })).status).toBe(200);
    await h.put(`${A}/test-results/${id}/sections`).set(a.auth).send({ sections: [{ ...secs[1], correct: 7, incorrect: 3 }] }); // update in place, no duplicate rows
    expect((await q("select count(*)::int n from test_section_results where result_id=$1", [id]))[0]!.n).toBe(2);

    expect((await h.post(`${A}/test-results/${r2.body.data.id}/finish`).set(a.auth).send({})).status).toBe(422); // nothing entered yet
    const fin = await h.post(`${A}/test-results/${id}/finish`).set(a.auth).send({});
    expect(fin.status).toBe(200); expect(fin.body.data.total_score).toBe(21); expect(fin.body.data.guessed_count).toBe(4); expect(fin.body.data.minutes_used).toBe(30);
    expect(fin.body.data.accuracy).toBe(70); expect(fin.body.data.sections.find((s: { subject_id: number }) => s.subject_id === 1).accuracy).toBe(70);
    expect((await h.get(`${A}/test-results/${id}`).set(b.auth)).status).toBe(404);
    expect((await h.get(`${A}/test-results`).set(b.auth)).body.data).toHaveLength(0);
    expect((await h.get(`${A}/test-results`).set(a.auth)).body.data).toHaveLength(2);

    const trend = (await h.get(`${S}/analytics`).set(a.auth)).body.data.tests; expect(trend).toHaveLength(1);
    expect(trend[0]).toMatchObject({ label: "PYQ Practice 1", total_score: 21, is_synthetic: false });
    // diagnostic test 1: the PDF does not split Physics/Chemistry, so those sections are not size-limited
    const d = await h.post(`${A}/test-results`).set(a.auth).send({ test_id: diag1.id });
    expect((await h.put(`${A}/test-results/${d.body.data.id}/sections`).set(a.auth).send({ sections: [{ subject_id: 3, attempted: 25, correct: 10, incorrect: 15, skipped: 0 }] })).status).toBe(200);
    expect((await h.delete(`${A}/test-results/${r2.body.data.id}`).set(a.auth)).status).toBe(204);
  });
});

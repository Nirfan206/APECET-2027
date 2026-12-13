import { describe, it, expect, beforeAll } from "vitest";
import { http, makeUser, q, type TestUser } from "../harness/helpers.js";

const P = "/api/v1/personal";
describe("notes, revisions, alarms, notifications, settings, push", () => {
  let a: TestUser, b: TestUser;
  beforeAll(async () => { a = await makeUser("a"); b = await makeUser("b"); });

  it("notes: CRUD, filters, search, ownership, strict bodies", async () => {
    const h = await http();
    expect((await h.post(`${P}/notes`).set(a.auth).send({ notebook: "diary" })).status).toBe(400);
    expect((await h.post(`${P}/notes`).set(a.auth).send({ notebook: "short", user_id: b.id })).status).toBe(400);
    expect((await h.post(`${P}/notes`).set(a.auth).send({ notebook: "short", subject_id: 2, topic_id: 1 })).status).toBe(422);
    expect((await h.post(`${P}/notes`).set(a.auth).send({ notebook: "short", attachment_path: `${b.id}/x.png` })).status).toBe(422);
    expect((await h.post(`${P}/notes`).set(a.auth).send({ notebook: "short", attachment_path: `${a.id}/../${b.id}/x.png` })).status).toBe(422);
    const mathTopic = (await q<{ id: number }>("select id from syllabus_topics where subject_id=2 order by id limit 1"))[0]!.id;
    const n1 = await h.post(`${P}/notes`).set(a.auth).send({ notebook: "formula", subject_id: 2, topic_id: mathTopic, title: "Cos(A+B)", body: "cos A cos B - sin A sin B" });
    const n2 = await h.post(`${P}/notes`).set(a.auth).send({ notebook: "error", subject_id: 1, topic_id: 1, title: "NAND universal", body: "Forgot De Morgan", error_type: "concept", starred: true, attachment_path: `${a.id}/q1.png` });
    expect(n1.status).toBe(201); expect(n2.body.data.user_id).toBe(a.id);
    expect((await h.get(`${P}/notes?notebook=error`).set(a.auth)).body.data).toHaveLength(1);
    expect((await h.get(`${P}/notes?starred=true`).set(a.auth)).body.data).toHaveLength(1);
    expect((await h.get(`${P}/notes?subject_id=2`).set(a.auth)).body.data[0].title).toBe("Cos(A+B)");
    expect((await h.get(`${P}/notes?q=morgan`).set(a.auth)).body.data).toHaveLength(1);
    expect((await h.get(`${P}/notes?q=${encodeURIComponent('a,b)"*%\\')}`).set(a.auth)).status).toBe(200); // filter-syntax characters cannot break the query
    expect((await h.get(`${P}/notes?page=1&limit=1`).set(a.auth)).body.meta).toMatchObject({ total: 2, totalPages: 2 });
    expect((await h.get(`${P}/notes`).set(b.auth)).body.data).toHaveLength(0);
    expect((await h.patch(`${P}/notes/${n2.body.data.id}`).set(b.auth).send({ title: "hack" })).status).toBe(404);
    expect((await h.delete(`${P}/notes/${n2.body.data.id}`).set(b.auth)).status).toBe(404);
    expect((await h.patch(`${P}/notes/${n2.body.data.id}`).set(a.auth).send({ starred: false, retest_day3: true })).body.data.retest_day3).toBe(true);
    expect((await h.delete(`${P}/notes/${n1.body.data.id}`).set(a.auth)).status).toBe(204);
    expect((await h.delete(`${P}/notes/${n1.body.data.id}`).set(a.auth)).status).toBe(404);
  });

  it("revisions: validation, ownership, spaced schedule, completion", async () => {
    const h = await http();
    const note = (await h.post(`${P}/notes`).set(b.auth).send({ notebook: "short", title: "B's note" })).body.data;
    expect((await h.post(`${P}/revisions`).set(a.auth).send({ due_date: "2027-01-05" })).status).toBe(400);
    expect((await h.post(`${P}/revisions`).set(a.auth).send({ note_id: note.id, due_date: "2027-01-05" })).status).toBe(422); // B's note
    expect((await h.post(`${P}/revisions`).set(a.auth).send({ topic_id: 1, due_date: "2027-13-45" })).status).toBe(400);
    const sp = await h.post(`${P}/revisions/schedule`).set(a.auth).send({ topic_id: 1, start_date: "2027-01-10", offsets: [1, 3, 7] });
    expect(sp.status).toBe(201); expect(sp.body.data.map((r: { due_date: string; reason: string | null }) => [r.due_date, r.reason])).toEqual([["2027-01-11", "yesterday"], ["2027-01-13", null], ["2027-01-17", "day7"]]);
    const id = sp.body.data[0].id;
    expect((await h.get(`${P}/revisions?status=pending`).set(a.auth)).body.data).toHaveLength(3);
    expect((await h.get(`${P}/revisions?status=overdue`).set(a.auth)).body.data.length).toBeGreaterThanOrEqual(0);
    expect((await h.patch(`${P}/revisions/${id}`).set(b.auth).send({ done: true })).status).toBe(404);
    expect((await h.patch(`${P}/revisions/${id}`).set(a.auth).send({ done: true })).body.data.done).toBe(true);
    expect((await h.patch(`${P}/revisions/${id}`).set(a.auth).send({ due_date: "2027-02-01" })).status).toBe(409);
    expect((await h.get(`${P}/revisions?status=done`).set(a.auth)).body.data).toHaveLength(1);
    expect((await h.get(`${P}/revisions`).set(a.auth)).body.data[0].syllabus_topics.name).toBeTruthy();
    expect((await h.delete(`${P}/revisions/${sp.body.data[1].id}`).set(a.auth)).status).toBe(204);
  });

  it("alarms: validation, weekdays, one-time rule, ownership", async () => {
    const h = await http();
    expect((await h.post(`${P}/alarms`).set(a.auth).send({ label: "x", at_time: "25:61" })).status).toBe(400);
    expect((await h.post(`${P}/alarms`).set(a.auth).send({ label: "x", at_time: "06:30", weekdays: [7] })).status).toBe(400);
    expect((await h.post(`${P}/alarms`).set(a.auth).send({ label: "x", at_time: "06:30", snooze_minutes: 7 })).status).toBe(400);
    expect((await h.post(`${P}/alarms`).set(a.auth).send({ label: "x", at_time: "06:30", weekdays: [1], one_time_date: "2027-01-01" })).status).toBe(400);
    const al = await h.post(`${P}/alarms`).set(a.auth).send({ label: "Engineering", at_time: "06:20", weekdays: [1, 1, 3, 5], snooze_minutes: 10, subject_id: 1 });
    expect(al.status).toBe(201); expect(al.body.data.weekdays).toEqual([1, 3, 5]);
    const up = await h.patch(`${P}/alarms/${al.body.data.id}`).set(a.auth).send({ one_time_date: "2027-01-02", enabled: false });
    expect(up.body.data.weekdays).toEqual([]); expect(up.body.data.enabled).toBe(false);
    expect((await h.get(`${P}/alarms`).set(b.auth)).body.data).toHaveLength(0);
    expect((await h.patch(`${P}/alarms/${al.body.data.id}`).set(b.auth).send({ label: "hack" })).status).toBe(404);
    expect((await h.delete(`${P}/alarms/${al.body.data.id}`).set(b.auth)).status).toBe(404);
    expect((await h.delete(`${P}/alarms/${al.body.data.id}`).set(a.auth)).status).toBe(204);
  });

  it("notifications: only due ones are listed; students can read/mark but never create", async () => {
    const h = await http();
    await q(`insert into notifications(user_id,type,title,dedupe_key,scheduled_for) values
      ($1,'pre_engineering','Due now','k-due',now()-interval '5 min'),($1,'start_engineering','Due too','k-due2',now()-interval '1 min'),($1,'revision_recall','Future','k-future',now()+interval '1 day')`, [a.id]);
    const list = await h.get(`${P}/notifications`).set(a.auth); expect(list.body.data.map((n: { title: string }) => n.title)).toEqual(["Due too", "Due now"]);
    expect((await h.get(`${P}/notifications/unread-count`).set(a.auth)).body.data.count).toBe(2);
    expect((await h.get(`${P}/notifications`).set(b.auth)).body.data).toHaveLength(0);
    expect((await h.patch(`${P}/notifications/${list.body.data[0].id}/read`).set(b.auth)).status).toBe(404);
    expect((await h.patch(`${P}/notifications/${list.body.data[0].id}/read`).set(a.auth)).body.data.read_at).toBeTruthy();
    expect((await h.get(`${P}/notifications?unread=true`).set(a.auth)).body.data).toHaveLength(1);
    expect((await h.post(`${P}/notifications/read-all`).set(a.auth)).body.data.updated).toBe(1);
    expect((await h.get(`${P}/notifications/unread-count`).set(a.auth)).body.data.count).toBe(0);
    expect((await h.post(`${P}/notifications`).set(a.auth).send({ title: "x" })).status).toBe(404); // no create endpoint exists
  });

  it("preferences, settings", async () => {
    const h = await http();
    const prefs = await h.get(`${P}/notification-preferences`).set(a.auth); expect(prefs.body.data).toHaveLength(23);
    expect((await h.patch(`${P}/notification-preferences/pre_engineering`).set(a.auth).send({ lead_minutes: 15, channel_push: false })).body.data).toMatchObject({ lead_minutes: 15, channel_push: false });
    expect((await h.patch(`${P}/notification-preferences/pre_engineering`).set(a.auth).send({ lead_minutes: 500 })).status).toBe(400);
    expect((await h.patch(`${P}/notification-preferences/not_a_type`).set(a.auth).send({ enabled: false })).status).toBe(404);
    expect((await h.get(`${P}/notification-preferences`).set(b.auth)).body.data.find((p: { type: string }) => p.type === "pre_engineering").lead_minutes).not.toBe(15);
    const s = await h.patch(`${P}/settings`).set(a.auth).send({ theme: "light", quiet_start: "22:30", quiet_end: "06:00" });
    expect(s.body.data).toMatchObject({ theme: "light", quiet_start: "22:30:00" });
    expect((await h.patch(`${P}/settings`).set(a.auth).send({ theme: "neon" })).status).toBe(400);
  });

  it("push subscriptions: keys never returned; endpoint cannot be hijacked", async () => {
    const h = await http(); const sub = { endpoint: "https://push.example.test/abc123", keys: { p256dh: "BPubKeyPubKeyPubKey", auth: "authsecret1234" } };
    expect((await h.post(`${P}/push-subscriptions`).set(a.auth).send({ endpoint: "nope", keys: sub.keys })).status).toBe(400);
    const c = await h.post(`${P}/push-subscriptions`).set(a.auth).send(sub); expect(c.status).toBe(201);
    expect((await h.post(`${P}/push-subscriptions`).set(a.auth).send(sub)).status).toBe(201); // same user re-registering is fine
    const list = await h.get(`${P}/push-subscriptions`).set(a.auth); expect(list.body.data).toHaveLength(1); expect(JSON.stringify(list.body)).not.toMatch(/p256dh|authsecret/);
    expect((await h.post(`${P}/push-subscriptions`).set(b.auth).send(sub)).status).toBe(409);
    expect((await h.delete(`${P}/push-subscriptions/${c.body.data.id}`).set(b.auth)).status).toBe(404);
    expect((await h.delete(`${P}/push-subscriptions/${c.body.data.id}`).set(a.auth)).status).toBe(204);
  });
});

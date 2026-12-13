import { describe, it, expect, beforeAll } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { http, makeUser, type TestUser } from "../harness/helpers.js";

/**
 * Contract check: every API call written in the web app's source must reach a REAL backend route
 * (i.e. not the 404 "Route not found." fallback). Calls built dynamically in Timetable/Study are listed explicitly below.
 */
const WEB = resolve(process.cwd(), "../../web/src");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : []; });
const UUID = "00000000-0000-4000-8000-000000000000";

function extract(): Set<string> {
  const found = new Set<string>();
  for (const file of walk(WEB)) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\bapi(?:Meta)?(?:<[^(]*?>)?\(\s*([`"'])((?:\\.|(?!\1).)*)\1([\s\S]{0,260})/g)) {
      let path = m[2]!; if (!path.startsWith("/")) continue;
      path = path.split("?")[0]!.replace(/\$\{[^}]+\}/g, UUID);
      const tail = m[3]!.split(/\)\s*[;,.]|\)\s*\)/)[0]!; // options of this call only
      const methods = [...tail.matchAll(/method:\s*(?:[^"'`]*?)?["'](GET|POST|PUT|PATCH|DELETE)["']/g)].map((x) => x[1]!);
      const ternary = tail.match(/method:[^,}]*\?\s*["'](\w+)["']\s*:\s*["'](\w+)["']/); if (ternary) methods.push(ternary[1]!, ternary[2]!);
      for (const method of methods.length ? [...new Set(methods)] : ["GET"]) found.add(`${method} /api/v1${path}`);
    }
  }
  return found;
}
// Built dynamically at runtime in the UI (base path + action), listed here so they are verified too.
const DYNAMIC = [
  ...["start"].map((a) => `POST /api/v1/activity/study-sessions/${a}`), ...["pause", "resume", "stop"].map((a) => `POST /api/v1/activity/study-sessions/${UUID}/${a}`),
  "GET /api/v1/activity/study-sessions/active", "GET /api/v1/activity/study-sessions/history",
  `PATCH /api/v1/student/timetable-entries/${UUID}`, `DELETE /api/v1/student/timetable-entries/${UUID}`, `POST /api/v1/student/timetable-entries/${UUID}/reset`,
];

describe("frontend -> backend API contract", () => {
  let u: TestUser; beforeAll(async () => { u = await makeUser("contract"); });
  const calls = [...new Set([...extract(), ...DYNAMIC])].sort();
  it("found a realistic number of calls", () => { expect(calls.length).toBeGreaterThan(30); });
  for (const c of calls) {
    it(c.replace(UUID, ":id"), async () => {
      const [method, path] = c.split(" ") as [string, string]; const h = await http();
      const req = (h as unknown as Record<string, (p: string) => import("supertest").Test>)[method.toLowerCase()]!(path).set(u.auth);
      const res = await (method === "GET" || method === "DELETE" ? req : req.send({}));
      expect(res.body?.error?.message, `${c} -> ${res.status} ${JSON.stringify(res.body)}`).not.toBe("Route not found.");
      expect(res.status, `${c} -> ${JSON.stringify(res.body)}`).not.toBe(401); expect(res.status).not.toBe(500);
    });
  }
});

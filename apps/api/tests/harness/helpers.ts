import jwt from "jsonwebtoken";
import pg from "pg";
import request from "supertest";

let pool: pg.Pool | undefined;
/** Superuser connection to the THROWAWAY test database (used to arrange/inspect data and to simulate the passage of time). */
export const admin = () => (pool ??= new pg.Pool({ connectionString: process.env.TEST_DB_URL, max: 4 }));
let n = 0;
export type TestUser = { id: string; email: string; token: string; auth: { Authorization: string } };
export async function makeUser(label = "student"): Promise<TestUser> {
  const email = `${label}-${Date.now()}-${n++}@test.local`;
  const { rows } = await admin().query("insert into auth.users(email) values ($1) returning id", [email]); // signup trigger provisions the student
  const token = jwt.sign({ sub: rows[0].id, email, role: "authenticated", aud: "authenticated" }, process.env.TEST_JWT_SECRET!, { expiresIn: "1h" });
  return { id: rows[0].id, email, token, auth: { Authorization: `Bearer ${token}` } };
}
export async function http() {
  const { app } = await import("../../src/app.js"); // imported lazily so env set by globalSetup is in place
  return request(app);
}
export const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await admin().query(sql, params)).rows as T[];

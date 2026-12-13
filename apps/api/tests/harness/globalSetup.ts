import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import { resolve } from "node:path";
import jwt from "jsonwebtoken";
import pg from "pg";

/**
 * Starts a disposable "mini Supabase": a fresh local PostgreSQL database built from the repo's real migrations + seed,
 * a real PostgREST (same engine Supabase uses for its REST API + RLS), and a tiny gateway that maps /rest/v1 and /auth/v1/user.
 * SAFETY: refuses to run unless the database is local and named ecet_api_test*. It can never touch your Supabase project.
 */
const ADMIN = process.env.TEST_DB_ADMIN_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
const DB_NAME = "ecet_api_test";
const SECRET = "test-jwt-secret-at-least-32-characters-long!!";
const PGRST_PORT = 3011, GATEWAY_PORT = 54399;
let pgrst: ChildProcess | undefined; let gateway: http.Server | undefined;
const sql = (f: string) => readFileSync(resolve(process.cwd(), f), "utf8");

export async function setup() {
  const host = new URL(ADMIN).hostname;
  if (!["127.0.0.1", "localhost"].includes(host)) throw new Error(`Refusing to run integration tests against non-local database host: ${host}`);
  const admin = new pg.Client({ connectionString: ADMIN }); await admin.connect();
  await admin.query(`drop database if exists ${DB_NAME} with (force)`); await admin.query(`create database ${DB_NAME}`); await admin.end();
  const dbUrl = ADMIN.replace(/\/[^/]*$/, `/${DB_NAME}`);
  const db = new pg.Client({ connectionString: dbUrl }); await db.connect();
  for (const f of ["00_local_supabase_shim.sql", "001_init_schema.sql", "002_schema_hardening.sql", "seed.sql"]) await db.query(sql(f));
  await db.query(`do $$ begin create role authenticator noinherit login password 'pgrst'; exception when duplicate_object then null; end $$;
                  grant anon, authenticated, service_role to authenticator;`);
  await db.end();

  const pgrstBin = process.env.POSTGREST_BIN ?? "postgrest";
  pgrst = spawn(pgrstBin, [], { env: { ...process.env, PGRST_DB_URI: `postgres://authenticator:pgrst@127.0.0.1:5432/${DB_NAME}`, PGRST_DB_SCHEMAS: "public",
    PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(PGRST_PORT), PGRST_SERVER_HOST: "127.0.0.1" }, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${PGRST_PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 250)); if (i === 59) throw new Error("PostgREST did not start"); } }

  gateway = http.createServer((req, res) => {
    const url = req.url ?? "";
    if (url.startsWith("/auth/v1/user") && req.method === "GET") {           // what supabase.auth.getUser(token) calls
      try {
        const p = jwt.verify((req.headers.authorization ?? "").replace("Bearer ", ""), SECRET) as jwt.JwtPayload;
        if (p.role !== "authenticated") throw new Error("not a user token");
        res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ id: p.sub, aud: "authenticated", role: "authenticated", email: p.email }));
      } catch { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ code: 401, msg: "invalid JWT" })); }
      return;
    }
    if (url.startsWith("/rest/v1/")) {
      const headers = { ...req.headers }; delete headers.host;
      const up = http.request({ host: "127.0.0.1", port: PGRST_PORT, path: url.replace("/rest/v1", ""), method: req.method, headers }, (r) => { res.writeHead(r.statusCode ?? 500, r.headers); r.pipe(res); });
      up.on("error", () => { res.writeHead(502); res.end(); }); req.pipe(up); return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => gateway!.listen(GATEWAY_PORT, "127.0.0.1", r));

  Object.assign(process.env, {
    NODE_ENV: "test", TEST_DB_URL: dbUrl, TEST_JWT_SECRET: SECRET, SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`, FRONTEND_URL: "http://localhost:5173",
    SUPABASE_ANON_KEY: jwt.sign({ role: "anon", iss: "test" }, SECRET), SUPABASE_SERVICE_ROLE_KEY: jwt.sign({ role: "service_role", iss: "test" }, SECRET),
  });
}
export async function teardown() { pgrst?.kill("SIGTERM"); await new Promise<void>((r) => (gateway ? gateway.close(() => r()) : r())); }

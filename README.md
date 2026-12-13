# AP ECET 2027 Smart Preparation Platform

React + TypeScript (Vite) frontend, Express + TypeScript API, Supabase (PostgreSQL + Auth + Row Level Security).
The preparation plan (110 dates, 157 sessions, 23 tests) is imported **verbatim from the PDF** and is read-only; each student gets an editable personal copy.

```
web/            React app            apps/api/        Express API + SQL migrations + tests
deploy/         Render reference     .github/workflows/ci.yml   CI (not yet run on GitHub)
```

## Honest status

| Area | Status |
|---|---|
| Landing page, register/login, forgot + reset password | Built. **Auth email flows not live-tested** (needs your Supabase project + email redirect URLs) |
| Dashboard | Existing page kept; fixed IST "today" and a broken blocks request |
| Daily / weekly / monthly timetable, edit, reschedule, restore original, original-plan view | Built, API tested |
| Syllabus explorer (4 subjects), per-topic progress, PDF completion rule | Built, API tested. Physics/Chemistry sub-topics are shown as **unverified**, as in the PDF |
| Study timer (server-side, recoverable, one active session, late-start planning) | Built, API tested incl. concurrency |
| Diagnostics / PYQ / re-attempt / mock / full-mock centre, score entry, history | Built, API tested. Stores only marks you enter, no question content |
| MCQ practice log, analytics, weak-topic detection (needs ≥10 logged questions) | Built, API tested |
| Notes (3 notebooks, search, star), revision queue | Built, API tested |
| Settings, theme (dark/light/system), notification preferences, alarms, inbox | Built, API tested |
| **Not built** | Notification **scheduler/worker**, browser **push / service worker / PWA / offline**, email notifications, note **image uploads** (no storage policies), **study-resources** page, CSV/PDF export, auto-detection of missed sessions |
| **Not verified** | Real Supabase Auth, a live Render deploy, visual appearance (no browser was available: **light theme and mobile layouts have not been looked at**), CI on GitHub |

Alarms and notification preferences are stored but **nothing sends reminders yet**; the UI says so.

## Local setup
```bash
cd apps/api && cp .env.example .env   # fill SUPABASE_URL, SUPABASE_ANON_KEY (service-role key is optional)
npm ci && npm run dev                  # http://localhost:5000  (health: /health)
cd ../../web && cp .env.example .env   # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL=http://localhost:5000/api/v1
npm ci && npm run dev                  # http://localhost:5173
```

## Supabase setup (once)
Run in the SQL editor, each in a fresh tab, in order: `apps/api/001_init_schema.sql` → `002_schema_hardening.sql` → `seed.sql` → `validate_supabase_editor.sql` (all PASS).
Never run `00_local_supabase_shim.sql` there (test-only). Authentication → URL Configuration: set Site URL to your frontend and add `<frontend>/reset-password` to Redirect URLs.
No new migrations were added in this release; the API uses the existing schema and functions only.

## Render
**API** (Web Service): root `apps/api`, build `npm ci && npm run build`, start `npm start`, health check `/health`.
Env: `NODE_ENV=production`, `TZ=Asia/Kolkata`, `FRONTEND_URL` (comma-separate multiple origins), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, optional `SUPABASE_SERVICE_ROLE_KEY`.
**Web** (Static Site): root `web`, build `npm ci && npm run build`, publish `dist`, env `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL=https://<api>/api/v1`.
**Required:** Static Site → Redirects/Rewrites → add rule `/*` → `/index.html` (Rewrite), otherwise refreshing `/study` or `/tests` returns 404. Redeploy the web service after changing any `VITE_*` value.
On Render's free plan the API sleeps when idle; the first request after a pause can take ~30 s.

## Security model
Every request carries the student's Supabase JWT, verified with Supabase Auth; data queries run **as that student** so Row Level Security applies. No endpoint uses the service-role key. User ids are never accepted from request bodies (strict schemas reject them). Foreign-key references are ownership-checked in the API because FK checks bypass RLS. Reference (plan) tables are read-only for students. Errors never leak database text; rate limiting uses `trust proxy` for Render.

## API (all under `/api/v1`, JSON `{data, meta?}` / `{error:{code,message}}`)
`auth` · `reference` (days, blocks, phases, topics, tests) · `student` (profile, timetable-entries [+reset, sync], calendar, topic-progress, analytics) · `activity` (study-sessions: start/pause/resume/stop/active/history, mcq-logs, test-results [+sections, finish]) · `personal` (notes, revisions [+schedule], alarms, notifications, notification-preferences, settings, push-subscriptions). Lists accept `page`/`limit`.
Rules to know: a study session counts toward the streak after ≥5 min; a topic is "complete" only with first pass + PYQs + revision; test marks = correct answers (the plan states 200 Q = 200 marks; no negative marking is defined).

## Tests (all run locally; commands from `apps/api`)
```bash
npm run typecheck && npm run build && npm test          # unit
npm run test:integration                                 # needs local PostgreSQL + PostgREST binary
```
Integration tests build a **throwaway** database `ecet_api_test` from the real migrations and seed, start a real PostgREST (Supabase's REST engine) and a gateway standing in for `/rest/v1` and `/auth/v1/user`. They refuse to run against any non-local host. Set `TEST_DB_ADMIN_URL` (default `postgres://postgres:postgres@127.0.0.1:5432/postgres`) and `POSTGREST_BIN`.

### Test results (this build)
API typecheck ✔ · API production build ✔ · unit **11/11** ✔ · integration **72/72** ✔ (RLS isolation, ownership, timer state machine + concurrency, test attempts, notes/revisions/alarms/notifications, validation, error mapping, **every frontend API call resolves to a real route**) · web typecheck + production build ✔ (largest chunk 235 kB; all pages lazy-loaded).
Not covered by automated tests: React components (no UI test runner was added), real Supabase Auth, browsers.

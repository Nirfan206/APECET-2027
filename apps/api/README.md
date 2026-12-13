# AP ECET 2027 API starter

Place this folder at `apps/api` in your project.

## Setup
1. Copy `.env.example` to `.env`.
2. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. Keep `SUPABASE_SERVICE_ROLE_KEY` out of frontend code and Git. Ordinary student requests use the user's JWT and RLS, not service-role access.
4. Run `npm install`, `npm run typecheck`, then `npm run dev`.
5. Health check: `GET http://localhost:5000/health`.

Protected routes require `Authorization: Bearer <Supabase access token>`.

## Important
This is a backend starter scaffold, not a claim that every feature is production-complete. The actual final schema includes changes from migration 002 (especially timer fields and notification functions). Compare each query with the live schema and run tests before deployment. Do not run migrations from this API.

## Release notes: backend expansion
Added: central error mapping (no database text leaks), IST-aware date helpers, study timer state machine, test attempts with section scores,
analytics, notes/revisions/alarms/notification/settings/push-subscription management, timetable edit/reschedule/reset/sync, topic-progress completion rule.
Fixed: second test attempt failed (`attempt_no`), `read-all` marked future notifications, rate limit ignored `trust proxy`.
See the root `README.md` for status, setup and test results.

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

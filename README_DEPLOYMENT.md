# AP ECET 2027 Smart Preparation

Monorepo:
- `web/`: React + TypeScript + Vite frontend (Render Static Site)
- `apps/api/`: Express + TypeScript API (Render Web Service)
- `apps/api/001_init_schema.sql`: base Supabase schema
- `apps/api/002_schema_hardening.sql`: security, signup trigger, personal plan sync and timer hardening
- `apps/api/seed.sql`: verified timetable seed
- `apps/api/validate_supabase_editor.sql`: Supabase SQL Editor validation

## Supabase setup (new project only)
Run in Supabase SQL Editor, in this exact order:
1. `apps/api/001_init_schema.sql`
2. `apps/api/002_schema_hardening.sql`
3. `apps/api/seed.sql`
4. `apps/api/validate_supabase_editor.sql` (all validation rows must PASS)

Do not run `00_local_supabase_shim.sql` on Supabase. Do not rerun `002_schema_hardening.sql` on a database where it has already succeeded; it contains one-shot constraint additions. The seed is repeatable.

## Render API service
Root directory: `apps/api`
Build command: `npm install && npm run build`
Start command: `npm start`
Environment:
- `NODE_ENV=production`
- `FRONTEND_URL=https://ap-ecet-2027-web.onrender.com`
- `SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co`
- `SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY=` (only needed for privileged server jobs; never put in frontend)
- `TZ=Asia/Kolkata`

## Render Static Site
Root directory: `web`
Build command: `npm install && npm run build`
Publish directory: `dist`
Environment (build-time):
- `VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co`
- `VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY`
- `VITE_API_BASE_URL=https://ap-ecet-2027-api.onrender.com/api/v1`

Add rewrite `/*` -> `/index.html` (Rewrite) for React Router.

## Important security
Never commit `.env` files or share service-role keys. This project archive included environment files; rotate the Supabase service-role key if it was a real key, then update Render API environment. Frontend publishable/anon keys are intended to be public and must be restricted by RLS.

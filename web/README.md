# AP ECET 2027 Frontend starter

React + TypeScript + Vite + Tailwind CSS v4.

## Run
1. Copy `.env.example` to `.env`.
2. Set Supabase URL and publishable/anon key.
3. Set API base URL to your backend.
4. `npm install`
5. `npm run dev`

## Current pages
- Login / signup
- Dashboard
- Timetable
- Syllabus progress
- Tests
- Notes

The interface includes a demo mode when Supabase or API credentials are not configured. Demo data is only illustrative; it is not imported from the official study-plan PDF.

## Backend expectation
Protected API calls use the Supabase access token as a Bearer token. API base defaults to `http://localhost:5000/api/v1`.

Do not place a Supabase service-role key in this frontend.

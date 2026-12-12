# AP ECET 2027 – UI and performance refresh

This update refreshes the authenticated workspace design and improves frontend loading behavior.

## Included changes
- Premium responsive workspace shell with mobile navigation.
- Redesigned dashboard with clear hierarchy, progress ring, study schedule, and upcoming assessments.
- Dashboard reads actual data from existing API endpoints; it does not inject sample dashboard records.
- Lazy-loaded application pages to reduce initial JavaScript work.
- GET request caching (30 seconds) and in-flight request deduplication.
- Request timeout and clearer network error messages.
- Cache invalidation after successful mutations.

## Deployment
Frontend Render settings remain:
- Root directory: `web`
- Build command: `npm install && npm run build`
- Publish directory: `dist`

Keep the existing Render environment variables. Vite environment variables are embedded at build time, so trigger a new frontend deployment after changing them.

## Important
This is a UI and frontend data-loading improvement, not a claim that every product feature is complete. The dashboard uses the existing `/reference/days`, `/reference/topics`, `/reference/tests`, `/student/topic-progress`, and `/student/timetable-entries` APIs. Confirm these endpoints and the live Supabase RLS policies in the deployed environment.

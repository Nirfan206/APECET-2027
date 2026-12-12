# Stage 3: Import Verification Report

Source: `AP_ECET_2027_Complete_Restart_Timetable.pdf` (47 pages). Verified with `scripts/verify_local.sh`:
extract PDF → generate seed → empty PostgreSQL 16 → shim → 001 → 002 → seed (run twice) → `validate.sql` → `rls_isolation.sql`.
Result: **61 PASS / 0 FAIL** and **ALL RLS / ISOLATION / TIMER / NOTIFICATION TESTS PASSED**.

> Scope of this verification: it ran on a *local* PostgreSQL with a small Supabase-compatibility shim
> (`tests/00_local_supabase_shim.sql`: roles, `auth.users`, `auth.uid()`). It has **not** yet been run against a live Supabase project.
> That is the first task of Stage 10 and needs your project credentials. Nothing here claims otherwise.

## 1. Table counts (reference data)
| Table | Rows | Matches PDF |
|---|---|---|
| subjects | 4 | Engineering, Mathematics, Physics, Chemistry |
| syllabus_topics | 38 | 13 + 8 + 7 + 10 |
| topic_subtopics (sessions) | 157 | 64 + 46 + 22 + 25 |
| preparation_phases | 6 | Diagnostic + Phases 1–5 |
| plan_days | 110 | 12 Dec 2026 – 31 Mar 2027, no gaps |
| plan_blocks | 503 | ENG 120, MATH 91, SCI 109, RECALL 110, TEST 19, ANALYSIS 22, CORRECTION 16, PLANNING 16 |
| test_schedules | 23 | 2 diagnostic, 7 PYQ practice, 2 re-attempt, 2 mock practice, 7 full mock, 3 Saturday sectional |

Per student (created by the signup trigger): 503 editable timetable entries, 38 topic_progress rows, 23 notification preferences, 1 profile, 1 settings row, 1 streak row.

## 2. Confirmation against the PDF
* **110 dates**: min/max/count/contiguity all checked; 16 Sundays, all test/diagnostic days. Phase day counts 2/28/28/21/21/10 = PDF page 6.
* **Day types**: D 2, H 40, M 28, P 9, R 7, T 21, L 3 (= 110).
* **Session totals**: Engineering 64, Mathematics 46, Physics 22, Chemistry 25 (157). Each of the 157 sessions is linked from exactly one daily block, and the block date equals the session's planned date. Question weightages: 100 / 50 / 25 / 25.
* **Tests**: Full Mocks 1–7 present (Wednesday mocks 2, 4, 6 at 06:30 merged from page 39 with Sunday mocks 1, 3, 5, 7 from page 37). Three synthetic papers flagged (`T-SYN-A/B/C`).
* The in-seed `DO` block asserts these totals inside the transaction, so a wrong import rolls back instead of committing.

## 3. Foreign keys and duplicates
* 0 unvalidated FK constraints; 9 explicit orphan checks all 0 (topics→subjects, sessions→topics, days→phases, blocks→days/sessions/topics/subjects, block-topic = session-topic, user entries→blocks).
* 7 duplicate checks all 0 (plan_date, block (date,slot,seq), topic code and name, session (topic,no), test (date,label), per-user entry per block), backed by unique constraints.
* **Idempotency**: an md5 over all reference rows is identical before and after two further seed runs; a student's edited entry survived re-seeding and no duplicate entries appeared.

## 4. Preserved verbatim / not invented
| Item | Handling |
|---|---|
| Paper codes | `paper_label` keeps the PDF text (e.g. `T-AP18 (real paper)`); `paper_codes[]` holds the parsed codes. No question content is stored anywhere. |
| Synthetic papers | `is_synthetic = true` for `T-SYN-A/B/C`. |
| Sat 6, 13, 20 Mar: "200–50 timed Qs" | `plan_days.target_text` stores the text as printed; numeric targets are NULL. `test_schedules.total_qs` and `duration_min` are NULL; per-section counts come from the explicit text (100/50/25/25) and the section timings are quoted in `ambiguity_note`. |
| Diagnostic Test 1 | 25 combined Physics/Chemistry questions: `phy_qs`/`chem_qs` NULL, explained in `ambiguity_note`. |
| Sat 20 Mar paper "T-AP18 to T-AP21" | Label verbatim; `paper_codes` holds only the two endpoints, **not** expanded to AP19/AP20. |
| Full Mock 7 target "75–80%+ (150–160/200)" | `target_text` verbatim; `target_score` NULL (range, not one number). |
| Topic priority | From PDF page 4. Topics not listed there stay NULL (e.g. Vectors, Acoustics, Polymers). |
| Physics/Chemistry sub-topics | `sub_topics_verified = false` for all 17 units (PDF page 2 says unverified). |
| Block times | Fixed routine from PDF pages 5–6; Wednesday mocks and 13 Dec taken from each row's own text. |

## 5. Schema review (migration 002)
| Area | Finding → change |
|---|---|
| Calendar view | Views bypass RLS by default → recreated with `security_invoker = true`; includes tests; anon revoked. Verified: caller sees 526 rows (503 + 23), none of another user's. |
| Profile creation | Missing → `handle_new_user` trigger (SECURITY DEFINER, `search_path=''`) creates profile, settings, streak, 23 notification prefs, 38 topic rows and the editable timetable copy. |
| Reference permissions | Supabase default grants ALL → revoked; students have SELECT only, anon nothing. Verified: UPDATE/DELETE/INSERT on reference tables give `42501`. |
| Per-user policies | Rewritten as `to authenticated` with `(select auth.uid())`. Verified A cannot read, update or insert B's rows. |
| Notifications | `unique(user_id, dedupe_key)` verified (duplicate → `23505`, `ON CONFLICT DO NOTHING` inserts 0). Students can read and set `read_at` only; inserts are service-role only. Added `claim_due_notifications()` (`FOR UPDATE SKIP LOCKED`, 5-min lock, 5 attempts), executable by service_role only. |
| Timer persistence | Added `accumulated_seconds`, `last_resumed_at`, `client_key`; one running/paused session per user; `study_sessions_live` view computes elapsed/remaining on the server. Verified recovery (elapsed 180 s) and rejection of a second active session. |
| Constraints | MCQ check was wrong (`correct+incorrect+skipped <= attempted+skipped`) → fixed; added alarm weekday, time-order, planned-seconds checks, test attempt uniqueness. |
| Indexes | Added FK indexes and partial indexes (due notifications, unread, one copy per block, running session). |
| Open item | Storage-bucket policies for note images are not defined yet (Stage 8). |

## 6. Running it on Supabase
1. Supabase SQL editor (or `supabase db push`): run `001_init_schema.sql`, then `002_schema_hardening.sql`, then `seed/seed.sql`, then `seed/validate.sql` (all rows must say PASS).
2. The seed must run as `postgres`/service role (SQL editor, CLI). It is never executed from the browser.
3. The service-role key lives only in the backend `.env` and is never shipped to the frontend.
4. Do **not** run `tests/00_local_supabase_shim.sql` on Supabase; it is local-only.
5. Re-seeding is safe: students' edits are preserved, and `select public.sync_my_plan()` adds any newly seeded blocks to a student's copy.

---
## Addendum: `001_init_schema.sql` review (foundation migration)
`supabase/migrations/001_init_schema.sql` was re-reviewed against `002_schema_hardening.sql`, `seed.sql`, `validate.sql` and the shim, and hardened for a brand-new Supabase project.

**What it defines:** 22 tables (7 reference: `subjects, syllabus_topics, topic_subtopics, preparation_phases, plan_days, plan_blocks, test_schedules`; 15 user: `profiles, user_timetable_entries, study_sessions, mcq_logs, topic_progress, test_results, test_section_results, notes, revision_tasks, alarms, notification_preferences, user_settings, notifications, push_subscriptions, study_streaks`) plus the `calendar_events` view, with primary/foreign keys, uniques, checks, defaults and indexes. RLS is enabled on all 22 tables from this file (own-row policies `to authenticated` with `(select auth.uid())`; reference tables read-only via SELECT policy; notifications SELECT-only).

**Changes made in this review:** removed the `pgcrypto` dependency (`gen_random_uuid()` is built in); `create table if not exists`, named indexes and `drop policy if exists` so it can be re-run; view created with `security_invoker = true`; policies tightened (`to authenticated`, `WITH CHECK`, notifications read-only); documented header. No seed data or timetable record was touched.

**Dependency audit (executed):** the seed writes 64 columns across 7 tables. After `001` alone, 14 are missing (`plan_blocks.seq/raw_text/subject_id/topic_id`, `plan_days.source_codes/coverage_note/pdf_page`, `test_schedules.paper_codes/paper_label/target_text/coverage_text/after_note/ambiguity_note/mock_no`); all 14 are added by `002`; after `002` none are missing. `001` run twice, then `002`: no errors. Full chain re-verified: **PASS=61 FAIL=0**, isolation tests passed. Final schema: 22 tables, 233 columns, 36 FKs, 8 unique + 19 check constraints, 59 indexes, 23 RLS policies, 0 tables without RLS.

**Unresolved / to know:**
1. **Not executed on Supabase.** All runs were on local PostgreSQL 16 with a shim. Supabase-specific behaviour (e.g. the editor's handling of the 190 KB seed, the trigger on `auth.users`) is unproven until you run it.
2. `002` is **one-shot** (it uses `ADD CONSTRAINT`). It is wrapped in a transaction, so a failure rolls back cleanly, but it can't be run twice. `001` and `seed.sql` can.
3. `validate.sql` uses psql `\echo`; use `validate_supabase_editor.sql` in the dashboard.
4. `001`'s original `mcq_logs_check` is deliberately kept (named) because `002` drops and replaces it; and `calendar_events` is recreated by `002` with extra columns.
5. Storage-bucket policies (note images) are not defined yet (Stage 8).

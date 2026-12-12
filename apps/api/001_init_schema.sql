-- 001_init_schema.sql: FOUNDATION migration for the AP ECET 2027 Smart Preparation System (Supabase / PostgreSQL 15+)
-- Run order: 001 (this file) -> 002_schema_hardening.sql -> seed/seed.sql -> seed/validate.sql
--   * Reference tables hold the PDF plan (read-only to students). User tables hold each student's own data (RLS-isolated).
--   * Safe on a brand-new Supabase project (uses only auth.users, auth.uid(), gen_random_uuid()); re-runnable (IF NOT EXISTS / DROP POLICY IF EXISTS).
--   * 002 later adds the extra columns, grants, signup trigger and functions. Nothing here is removed or renamed by 002 except
--     the 'calendar_events' view (recreated with more columns) and the 'notifications' policy (replaced by read + mark-read).

-- Reference tables = PDF plan (read-only to students). User tables = RLS-isolated.


-- ===== REFERENCE DATA (seeded from PDF) =====
create table if not exists subjects (
  id smallint primary key,
  code text unique not null,            -- ENG, MATH, PHY, CHEM
  name text not null,
  questions smallint not null,
  marks smallint not null
);

create table if not exists syllabus_topics (          -- e.g. Digital Electronics, Matrices, Acoustics
  id serial primary key,
  subject_id smallint not null references subjects(id),
  code text unique not null,            -- E-DE, M-MAT, P-A, C-POL ...
  name text not null,
  questions smallint not null,
  official_topics text,
  priority text check (priority in ('highest','high','steady','small')),
  sub_topics_verified boolean not null default true  -- false for Physics/Chemistry
);

create table if not exists topic_subtopics (          -- one row per planned session (64+46+22+25)
  id serial primary key,
  topic_id int not null references syllabus_topics(id),
  session_no smallint not null,
  description text not null,
  planned_date date not null,
  unique (topic_id, session_no)
);

create table if not exists preparation_phases (
  id smallint primary key,
  name text not null,
  start_date date not null,
  end_date date not null
);

create table if not exists plan_days (                -- 110 rows: one per calendar date
  plan_date date primary key,
  phase_id smallint references preparation_phases(id),
  week_no smallint,
  day_type char(1) not null check (day_type in ('H','M','P','T','R','L','D')),
  eng_target smallint, math_target smallint, sci_target smallint,
  accuracy_goal smallint,
  recall_note text,                     -- "Rev:" cell, stored verbatim
  target_text text                      -- verbatim, unmodified
);

create table if not exists plan_blocks (              -- engineering/maths/science blocks per day
  id serial primary key,
  plan_date date not null references plan_days(plan_date),
  slot text not null check (slot in ('ENG','MATH','SCI','TEST','RECALL')),
  start_time time, end_time time,
  title text not null,
  detail text,
  source_codes text,
  subtopic_id int references topic_subtopics(id)
);
create index if not exists plan_blocks_plan_date_idx on plan_blocks(plan_date);

create table if not exists test_schedules (
  id serial primary key,
  test_date date not null,
  label text not null,                  -- 'Full Mock 2', 'PYQ Practice 1'
  kind text not null check (kind in ('diagnostic','pyq_practice','pyq_reattempt','mock_practice','full_mock','sectional')),
  paper_code text,                      -- T-AP18 ... code only, no question content
  is_synthetic boolean not null default false,
  total_qs smallint, eng_qs smallint, math_qs smallint, phy_qs smallint, chem_qs smallint,
  duration_min smallint,
  start_time time,
  target_score smallint,
  notes text
);

-- ===== USER DATA =====
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Kolkata',
  exam_date date,                        -- configurable once officially announced
  created_at timestamptz not null default now()
);

create table if not exists user_timetable_entries (   -- editable copy; originals stay in plan_blocks
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_block_id int references plan_blocks(id),   -- null = user-created
  entry_date date not null,
  slot text not null,
  title text not null,
  start_time time, end_time time,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','missed','rescheduled')),
  rescheduled_from date,
  edited boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists ute_user_date_idx on user_timetable_entries(user_id, entry_date);

create table if not exists study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid references user_timetable_entries(id) on delete set null,
  subject_id smallint references subjects(id),
  topic_id int references syllabus_topics(id),
  planned_seconds int not null,
  started_at timestamptz, ended_at timestamptz,
  paused_seconds int not null default 0,
  actual_seconds int,
  status text not null default 'planned' check (status in ('planned','running','paused','ended','missed')),
  completed boolean not null default false,   -- set by student, never by timer expiry
  notes text
);
create index if not exists ss_user_started_idx on study_sessions(user_id, started_at);

create table if not exists mcq_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid references study_sessions(id) on delete set null,
  topic_id int references syllabus_topics(id),
  log_date date not null default current_date,
  planned smallint default 0, attempted smallint default 0,
  correct smallint default 0, incorrect smallint default 0, skipped smallint default 0,
  seconds_spent int,
  constraint mcq_logs_check check (correct + incorrect + skipped <= attempted + skipped)  -- replaced by mcq_counts_chk in 002
);

create table if not exists topic_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id int not null references syllabus_topics(id),
  status text not null default 'not_started' check (status in ('not_started','in_progress','completed')),
  first_pass_done boolean not null default false,
  pyq_done boolean not null default false,
  revision_done boolean not null default false,
  weak boolean not null default false,
  notes text,
  primary key (user_id, topic_id)
);

create table if not exists test_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  test_id int not null references test_schedules(id),
  started_at timestamptz, taken_at timestamptz,
  total_score numeric, guessed_count smallint, minutes_used smallint
);
create table if not exists test_section_results (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references test_results(id) on delete cascade,
  subject_id smallint not null references subjects(id),
  attempted smallint, correct smallint, incorrect smallint, skipped smallint, guessed smallint,
  minutes_used smallint
);

create table if not exists notes (                    -- error / formula / short-note notebooks
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notebook text not null check (notebook in ('error','formula','short')),
  subject_id smallint references subjects(id),
  topic_id int references syllabus_topics(id),
  title text, body text,
  error_type text check (error_type in ('concept','calculation','silly','time','guess','formula')),
  starred boolean not null default false,
  attachment_path text,                 -- Supabase Storage
  retest_day3 boolean default false, retest_day7 boolean default false,
  created_at timestamptz not null default now()
);
create index if not exists notes_user_nb_idx on notes(user_id, notebook, created_at desc);

create table if not exists revision_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id int references syllabus_topics(id),
  note_id uuid references notes(id) on delete cascade,
  due_date date not null,
  reason text check (reason in ('yesterday','day7','weak','wrong_question')),
  done boolean not null default false
);

create table if not exists alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  at_time time not null,
  one_time_date date,
  weekdays smallint[] default '{}',     -- 0=Sun..6=Sat; empty + null date = daily
  sound text default 'default',
  snooze_minutes smallint default 10 check (snooze_minutes in (5,10,15)),
  subject_id smallint references subjects(id),
  enabled boolean not null default true
);

create table if not exists notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,                   -- 'pre_engineering','session_start','revision','mock_start',...
  enabled boolean not null default true,
  lead_minutes smallint default 10,
  channel_inapp boolean default true, channel_push boolean default true, channel_email boolean default false,
  primary key (user_id, type)
);

create table if not exists user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  quiet_start time, quiet_end time,
  sound text default 'default', theme text default 'system',
  schedule_json jsonb                   -- editable daily routine
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null, body text,
  dedupe_key text not null,             -- e.g. 'pre_engineering:2026-12-14'
  scheduled_for timestamptz not null,
  sent_at timestamptz, read_at timestamptz,
  unique (user_id, dedupe_key)          -- idempotent scheduling
);
create index if not exists notifications_scheduled_for_idx on notifications(scheduled_for) where sent_at is null;

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null, auth text not null,
  user_agent text, created_at timestamptz default now()
);

create table if not exists study_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak int not null default 0,
  best_streak int not null default 0,
  last_study_date date
);

do $$ begin
  if not exists (select 1 from pg_views where schemaname = 'public' and viewname = 'calendar_events') then
    create view public.calendar_events with (security_invoker = true) as
      select user_id, entry_date as event_date, title, slot as kind, status from public.user_timetable_entries;
  end if;
end $$;

-- ===== RLS =====
-- Personal tables: a student can only touch rows where user_id = their own auth id.
do $$ declare t text; begin
  foreach t in array array['user_timetable_entries','study_sessions','mcq_logs','topic_progress','test_results','notes',
    'revision_tasks','alarms','notification_preferences','user_settings','push_subscriptions','study_streaks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own rows" on %I', t);
    execute format('create policy "own rows" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Notifications: students may only READ their own (the backend creates them with the service role). 002 adds "mark as read".
alter table notifications enable row level security;
drop policy if exists "own rows" on notifications;
create policy "own rows" on notifications for select to authenticated using (user_id = (select auth.uid()));

alter table profiles enable row level security;
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter table test_section_results enable row level security;
drop policy if exists "own sections" on test_section_results;
create policy "own sections" on test_section_results for all to authenticated
  using (exists (select 1 from test_results r where r.id = result_id and r.user_id = (select auth.uid())))
  with check (exists (select 1 from test_results r where r.id = result_id and r.user_id = (select auth.uid())));

-- Reference tables (the PDF plan): readable by signed-in students; no write policy exists, so only the service role/postgres can write.
do $$ declare t text; begin
  foreach t in array array['subjects','syllabus_topics','topic_subtopics','preparation_phases','plan_days','plan_blocks','test_schedules'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "read reference" on %I', t);
    execute format('create policy "read reference" on %I for select to authenticated using (true)', t);
  end loop;
end $$;

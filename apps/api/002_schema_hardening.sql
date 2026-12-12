-- 002_schema_hardening.sql  (Stage 3 schema review: seed columns, RLS/permissions, signup trigger,
-- notification dedupe/claiming, timer persistence, constraints, indexes)
begin;

-- ===== A. reference tables: extra columns needed by the PDF import =====
alter table plan_days add column if not exists source_codes text,
  add column if not exists coverage_note text, add column if not exists pdf_page smallint;
alter table plan_blocks add column if not exists seq smallint not null default 1,
  add column if not exists raw_text text,                       -- verbatim PDF cell text
  add column if not exists subject_id smallint references subjects(id),
  add column if not exists topic_id int references syllabus_topics(id);
alter table plan_blocks drop constraint if exists plan_blocks_slot_check;
alter table plan_blocks add constraint plan_blocks_slot_check
  check (slot in ('ENG','MATH','SCI','TEST','ANALYSIS','CORRECTION','PLANNING','RECALL'));
alter table plan_blocks add constraint plan_blocks_natural_key unique (plan_date, slot, seq);
alter table plan_blocks add constraint plan_blocks_time_chk check (start_time is null or end_time is null or end_time > start_time);
alter table test_schedules add column if not exists paper_codes text[] not null default '{}',
  add column if not exists paper_label text,                    -- verbatim, e.g. 'T-AP18 (real paper)'
  add column if not exists target_text text, add column if not exists coverage_text text,
  add column if not exists after_note text, add column if not exists ambiguity_note text,
  add column if not exists mock_no smallint;
alter table test_schedules add constraint test_schedules_natural_key unique (test_date, label);
create index if not exists plan_blocks_subtopic_idx on plan_blocks(subtopic_id) where subtopic_id is not null;
create index if not exists plan_blocks_topic_idx on plan_blocks(topic_id) where topic_id is not null;
create index if not exists plan_blocks_subject_idx on plan_blocks(subject_id);
create index if not exists plan_days_phase_idx on plan_days(phase_id);
create index if not exists syllabus_topics_subject_idx on syllabus_topics(subject_id);
create index if not exists topic_subtopics_date_idx on topic_subtopics(planned_date);
create index if not exists test_schedules_date_idx on test_schedules(test_date);

-- ===== B. user tables: constraints, indexes, timer persistence =====
alter table user_timetable_entries add column if not exists detail text;
alter table user_timetable_entries add constraint ute_time_chk check (start_time is null or end_time is null or end_time > start_time);
create unique index if not exists ute_one_copy_per_block on user_timetable_entries(user_id, plan_block_id) where plan_block_id is not null;
create index if not exists ute_plan_block_idx on user_timetable_entries(plan_block_id);
create index if not exists ute_status_idx on user_timetable_entries(user_id, status, entry_date);

-- study_sessions: server-side timer state so a refresh/crash/offline device can recover
alter table study_sessions add column if not exists accumulated_seconds int not null default 0,
  add column if not exists last_resumed_at timestamptz,           -- set while status='running'
  add column if not exists client_key text;                       -- idempotency key (double-click / offline replay)
alter table study_sessions add constraint ss_planned_chk check (planned_seconds > 0);
alter table study_sessions add constraint ss_acc_chk check (accumulated_seconds >= 0);
alter table study_sessions add constraint ss_running_chk check (status <> 'running' or last_resumed_at is not null);
alter table study_sessions add constraint ss_ended_chk check (status <> 'ended' or ended_at is not null);
create unique index if not exists ss_one_active_per_user on study_sessions(user_id) where status in ('running','paused');
create unique index if not exists ss_client_key_uq on study_sessions(user_id, client_key) where client_key is not null;
create index if not exists ss_entry_idx on study_sessions(entry_id);
create index if not exists ss_topic_idx on study_sessions(topic_id);

alter table mcq_logs drop constraint if exists mcq_logs_check;
alter table mcq_logs add constraint mcq_counts_chk check (attempted >= 0 and correct >= 0 and incorrect >= 0 and skipped >= 0 and planned >= 0 and correct + incorrect <= attempted);
create index if not exists mcq_user_date_idx on mcq_logs(user_id, log_date);
create index if not exists mcq_topic_idx on mcq_logs(topic_id);
alter table alarms add constraint alarms_weekdays_chk check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]);
create index if not exists alarms_user_idx on alarms(user_id) where enabled;
alter table test_results add column if not exists attempt_no smallint not null default 1;
alter table test_results add constraint test_results_attempt_uq unique (user_id, test_id, attempt_no);
create index if not exists tsr_result_idx on test_section_results(result_id);
create index if not exists notes_topic_idx on notes(topic_id);
create index if not exists revtask_due_idx on revision_tasks(user_id, due_date) where not done;
create index if not exists push_user_idx on push_subscriptions(user_id);
create index if not exists tp_topic_idx on topic_progress(topic_id);

-- notifications: duplicate prevention = unique(user_id, dedupe_key); worker claim columns for safe parallel sending
alter table notifications add column if not exists claimed_at timestamptz, add column if not exists attempts smallint not null default 0;
drop index if exists notifications_scheduled_for_idx;
create index if not exists notif_due_idx on notifications(scheduled_for) where sent_at is null;
create index if not exists notif_user_idx on notifications(user_id, scheduled_for desc);
create index if not exists notif_unread_idx on notifications(user_id) where read_at is null and sent_at is not null;

-- ===== C. calendar view: must run with the CALLER's rights (views bypass RLS by default) =====
drop view if exists calendar_events;
create view calendar_events with (security_invoker = true) as
  select e.user_id, e.id::text as ref_id, 'study'::text as event_kind, e.entry_date as event_date,
         e.start_time, e.end_time, e.slot, e.title, e.status
  from user_timetable_entries e
  union all
  select p.id, t.id::text, 'test', t.test_date, t.start_time, null, t.kind, t.label, 'scheduled'
  from profiles p cross join test_schedules t;                 -- profiles is RLS-filtered: caller sees only their own row

create view study_sessions_live with (security_invoker = true) as
  select s.*, x.elapsed_seconds, greatest(s.planned_seconds - x.elapsed_seconds, 0) as remaining_seconds
  from study_sessions s,
  lateral (select s.accumulated_seconds + case when s.status = 'running' and s.last_resumed_at is not null
            then extract(epoch from now() - s.last_resumed_at)::int else 0 end as elapsed_seconds) x;

-- ===== D. grants + RLS (Supabase grants ALL to anon/authenticated by default; remove what is not wanted) =====
do $$ declare t text; begin
  -- reference data: read-only for signed-in students, invisible to anon, writable only by service role/postgres
  foreach t in array array['subjects','syllabus_topics','topic_subtopics','preparation_phases','plan_days','plan_blocks','test_schedules'] loop
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
  -- personal data: no anon access; per-command own-row policies using the cached (select auth.uid()) form
  foreach t in array array['user_timetable_entries','study_sessions','mcq_logs','topic_progress','test_results','notes','revision_tasks',
                           'alarms','notification_preferences','user_settings','push_subscriptions','study_streaks'] loop
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('drop policy if exists "own rows" on %I', t);
    execute format('create policy "own rows" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
revoke all on profiles, test_section_results, notifications from anon;
grant select, insert, update, delete on profiles, test_section_results to authenticated;
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "own sections" on test_section_results;
create policy "own sections" on test_section_results for all to authenticated
  using (exists (select 1 from test_results r where r.id = result_id and r.user_id = (select auth.uid())))
  with check (exists (select 1 from test_results r where r.id = result_id and r.user_id = (select auth.uid())));
-- notifications are created/sent only by the backend (service role); students may read them and mark them read
drop policy if exists "own rows" on notifications;
revoke all on notifications from authenticated;
grant select on notifications to authenticated; grant update (read_at) on notifications to authenticated;
create policy "read own" on notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "mark own read" on notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on calendar_events, study_sessions_live from anon; grant select on calendar_events, study_sessions_live to authenticated;

-- ===== E. functions =====
-- Each student gets an editable copy of the PDF plan. Re-running never overwrites a student's edits.
create or replace function public.sync_plan_for_user(p_user uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.user_timetable_entries(user_id, plan_block_id, entry_date, slot, title, detail, start_time, end_time)
  select p_user, b.id, b.plan_date, b.slot, b.title, b.detail, b.start_time, b.end_time from public.plan_blocks b
  on conflict (user_id, plan_block_id) where plan_block_id is not null do nothing;
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name)
    values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))) on conflict do nothing;
  insert into public.user_settings(user_id) values (new.id) on conflict do nothing;
  insert into public.study_streaks(user_id) values (new.id) on conflict do nothing;
  insert into public.notification_preferences(user_id, type)
    select new.id, x from unnest(array['pre_engineering','start_engineering','pre_mathematics','start_mathematics','pre_science','start_science',
      'revision_recall','session_completed','daily_target_done','daily_target_missed','pending_mcqs','pending_revision','error_notebook',
      'upcoming_pyq','upcoming_mock','mock_starting','test_analysis','weekly_summary','streak_broken','three_missed','weekly_target_missed',
      'weak_subject','milestone']) x on conflict do nothing;
  insert into public.topic_progress(user_id, topic_id) select new.id, id from public.syllabus_topics on conflict do nothing;
  perform public.sync_plan_for_user(new.id);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- student-callable: re-sync own plan (adds any newly seeded blocks) and reset one edited entry to the original PDF plan
create or replace function public.sync_my_plan() returns int language sql security definer set search_path = '' as
$$ select public.sync_plan_for_user((select auth.uid())) $$;
create or replace function public.reset_entry_to_plan(p_entry uuid) returns void language sql security invoker set search_path = '' as
$$ update public.user_timetable_entries e set title = b.title, detail = b.detail, start_time = b.start_time, end_time = b.end_time,
     entry_date = b.plan_date, status = 'scheduled', edited = false, rescheduled_from = null, updated_at = now()
   from public.plan_blocks b where e.id = p_entry and e.plan_block_id = b.id $$;

-- notification worker: atomically claims due rows (SKIP LOCKED) so two workers never send the same reminder
create or replace function public.claim_due_notifications(p_batch int default 100) returns setof public.notifications
language sql security definer set search_path = '' as $$
  update public.notifications n set claimed_at = now(), attempts = n.attempts + 1
  where n.id in (select id from public.notifications where sent_at is null and scheduled_for <= now() and attempts < 5
                 and (claimed_at is null or claimed_at < now() - interval '5 minutes')
                 order by scheduled_for limit p_batch for update skip locked)
  returning n.* $$;

revoke all on function public.sync_plan_for_user(uuid), public.handle_new_user(), public.claim_due_notifications(int) from public, anon, authenticated;
revoke all on function public.sync_my_plan(), public.reset_entry_to_plan(uuid) from public, anon;
grant execute on function public.sync_my_plan(), public.reset_entry_to_plan(uuid) to authenticated;
grant execute on function public.claim_due_notifications(int), public.sync_plan_for_user(uuid) to service_role;
commit;

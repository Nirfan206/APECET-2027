-- RLS / isolation / timer / notification tests. Run AFTER migrations + seed. Works on PostgreSQL with the Supabase role model.
-- Creates two throw-away users, exercises them through the real 'authenticated'/'anon'/'service_role' roles, then deletes them.
create or replace function public._t_try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlstate; end $$;
create or replace function public._t_n(q text) returns bigint language plpgsql as $$ declare r bigint; begin execute q into r; return r; end $$;
create or replace function public._t_rows(q text) returns int language plpgsql as $$ declare n int; begin execute q; get diagnostics n = row_count; return n; end $$;
grant execute on function public._t_try(text), public._t_n(text), public._t_rows(text) to anon, authenticated, service_role;

do $$
declare a uuid; b uuid; ea uuid; eb uuid; r text := ''; bad int := 0; nblocks bigint; ntests bigint; got text; k int;
begin
  select count(*) into nblocks from plan_blocks; select count(*) into ntests from test_schedules;
  insert into auth.users(email) values ('alice@test.local') returning id into a;     -- trigger provisions everything
  insert into auth.users(email) values ('bob@test.local')   returning id into b;
  r := r || chr(10) || format('signup trigger: alice entries=%s (expect %s) | profiles=%s settings=%s streaks=%s prefs=%s topic_progress=%s',
     (select count(*) from user_timetable_entries where user_id=a), nblocks, (select count(*) from profiles where id=a),
     (select count(*) from user_settings where user_id=a), (select count(*) from study_streaks where user_id=a),
     (select count(*) from notification_preferences where user_id=a), (select count(*) from topic_progress where user_id=a));
  if (select count(*) from user_timetable_entries where user_id=a)<>nblocks or (select count(*) from topic_progress where user_id=a)<>38
     or (select count(*) from notification_preferences where user_id=a)<>23 then bad := bad+1; r := r || chr(10) || 'FAIL signup provisioning'; end if;
  select id into ea from user_timetable_entries where user_id=a order by entry_date, start_time limit 1;
  select id into eb from user_timetable_entries where user_id=b order by entry_date, start_time limit 1;

  -- ===== alice (authenticated) =====
  set local role authenticated; perform set_config('request.jwt.claim.sub', a::text, true);
  k := public._t_n('select count(*) from user_timetable_entries');       r := r || chr(10) || format('A sees own entries: %s', k);                   if k<>nblocks then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  k := public._t_n(format('select count(*) from user_timetable_entries where user_id=%L', b)); r := r || chr(10) || format('A sees B entries: %s (expect 0)', k); if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  k := public._t_n(format('select count(*) from profiles where id=%L', b));                    if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL profile leak'; end if;
  k := public._t_rows(format('update user_timetable_entries set title=''HACK'' where id=%L', eb)); r := r || chr(10) || format('A updates B entry rows: %s (expect 0)', k); if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try(format('insert into user_timetable_entries(user_id,entry_date,slot,title) values (%L,current_date,''ENG'',''x'')', b)); r := r || chr(10) || ('A inserts row for B -> '||got||' (expect 42501)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try('update plan_blocks set title=''HACK'''); r := r || chr(10) || ('A updates reference plan_blocks -> '||got||' (expect 42501)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try('delete from plan_days');                 if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL delete plan_days'; end if;
  got := public._t_try('insert into test_schedules(test_date,label,kind) values (current_date,''x'',''full_mock'')'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL insert test_schedules'; end if;
  k := public._t_n('select count(*) from plan_blocks'); r := r || chr(10) || format('A can READ reference plan_blocks: %s', k); if k<>nblocks then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  k := public._t_n('select count(*) from calendar_events'); r := r || chr(10) || format('A calendar_events rows: %s (expect %s)', k, nblocks+ntests); if k<>nblocks+ntests then bad:=bad+1; r:=r||chr(10)||'FAIL calendar'; end if;
  k := public._t_n(format('select count(*) from calendar_events where user_id<>%L', a));  if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL calendar leaks other users'; end if;
  -- editable copy that never destroys the original
  perform public._t_rows(format('update user_timetable_entries set title=''My edit'', edited=true where id=%L', ea));
  k := public.sync_my_plan(); if k<>0 or (select title from user_timetable_entries where id=ea)<>'My edit' then bad:=bad+1; r:=r||chr(10)||'FAIL resync overwrote edit'; end if; r := r || chr(10) || format('resync added %s, edit kept', k);
  perform public.reset_entry_to_plan(ea);
  if (select title from user_timetable_entries where id=ea) <> (select b2.title from plan_blocks b2 join user_timetable_entries e on e.plan_block_id=b2.id where e.id=ea) then bad:=bad+1; r:=r||chr(10)||'FAIL reset'; end if; r := r || chr(10) || 'reset_entry_to_plan restored original';
  if (select count(*) from plan_blocks)<>nblocks then bad:=bad+1; end if;
  -- privileged functions
  got := public._t_try(format('select public.sync_plan_for_user(%L)', b)); r := r || chr(10) || ('A calls sync_plan_for_user(B) -> '||got||' (expect 42501)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try('select * from public.claim_due_notifications(5)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL claim exposed'; end if;
  -- timer persistence + single active session + idempotency key
  got := public._t_try(format('insert into study_sessions(user_id,subject_id,planned_seconds,status,started_at,last_resumed_at,accumulated_seconds,client_key) values (%L,1,9000,''running'',now()-interval ''120 s'',now()-interval ''120 s'',60,''k1'')', a)); if got<>'ok' then bad:=bad+1; r:=r||chr(10)||'FAIL start session '||got; end if;
  k := public._t_n('select elapsed_seconds from study_sessions_live where client_key=''k1'''); r := r || chr(10) || format('timer recovery: elapsed=%s (expect ~180)', k); if k not between 179 and 183 then bad:=bad+1; r:=r||chr(10)||'FAIL elapsed'; end if;
  k := public._t_n('select remaining_seconds from study_sessions_live where client_key=''k1'''); if k not between 8817 and 8821 then bad:=bad+1; r:=r||chr(10)||'FAIL remaining'; end if;
  got := public._t_try(format('insert into study_sessions(user_id,subject_id,planned_seconds,status,started_at,last_resumed_at,client_key) values (%L,2,5400,''running'',now(),now(),''k2'')', a)); r := r || chr(10) || ('second active session -> '||got||' (expect 23505)'); if got<>'23505' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try(format('insert into study_sessions(user_id,subject_id,planned_seconds,status,client_key) values (%L,2,5400,''planned'',''k1'')', a)); if got<>'23505' then bad:=bad+1; r:=r||chr(10)||'FAIL idempotency key'; end if;
  got := public._t_try(format('insert into mcq_logs(user_id,attempted,correct,incorrect) values (%L,10,8,5)', a)); r := r || chr(10) || ('mcq correct+incorrect>attempted -> '||got||' (expect 23514)'); if got<>'23514' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  reset role;

  -- ===== backend creates notifications (service role); dedupe =====
  set local role service_role;
  got := public._t_try(format('insert into notifications(user_id,type,title,dedupe_key,scheduled_for) values (%L,''pre_engineering'',''Engineering in 10 min'',''pre_engineering:2026-12-14'',now()-interval ''1 min'')', a)); if got<>'ok' then bad:=bad+1; r:=r||chr(10)||'FAIL svc insert'; end if;
  got := public._t_try(format('insert into notifications(user_id,type,title,dedupe_key,scheduled_for) values (%L,''pre_engineering'',''dup'',''pre_engineering:2026-12-14'',now())', a)); r := r || chr(10) || ('duplicate notification -> '||got||' (expect 23505)'); if got<>'23505' then bad:=bad+1; r:=r||chr(10)||'FAIL dedupe'; end if;
  k := public._t_rows(format('insert into notifications(user_id,type,title,dedupe_key,scheduled_for) values (%L,''pre_engineering'',''dup'',''pre_engineering:2026-12-14'',now()) on conflict (user_id,dedupe_key) do nothing', a)); if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL idempotent upsert'; end if;
  k := public._t_n('select count(*) from public.claim_due_notifications(10)'); r := r || chr(10) || format('worker claimed %s due row(s)', k); if k<>1 then bad:=bad+1; r:=r||chr(10)||'FAIL claim'; end if;
  k := public._t_n('select count(*) from public.claim_due_notifications(10)'); if k<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL re-claim within lock window'; end if;
  reset role;
  update notifications set sent_at=now() where user_id=a;
  -- student can read + mark read, nothing else
  set local role authenticated; perform set_config('request.jwt.claim.sub', a::text, true);
  if public._t_n('select count(*) from notifications')<>1 then bad:=bad+1; r:=r||chr(10)||'FAIL A cannot read own notification'; end if;
  got := public._t_try('update notifications set title=''x'''); r := r || chr(10) || ('A edits notification title -> '||got||' (expect 42501)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try('insert into notifications(user_id,type,title,dedupe_key,scheduled_for) select auth.uid(),''x'',''x'',''x'',now()'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL student insert notification'; end if;
  if public._t_rows('update notifications set read_at=now()')<>1 then bad:=bad+1; r:=r||chr(10)||'FAIL mark read'; end if;
  reset role;
  set local role authenticated; perform set_config('request.jwt.claim.sub', b::text, true);
  if public._t_n('select count(*) from notifications')<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL B sees A notification'; end if;
  if public._t_n('select count(*) from study_sessions')<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL B sees A session'; end if;
  reset role;

  -- ===== anon =====
  set local role anon;
  got := public._t_try('select count(*) from plan_blocks'); r := r || chr(10) || ('anon reads plan_blocks -> '||got||' (expect 42501)'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL'; end if;
  got := public._t_try('select count(*) from calendar_events'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL anon calendar'; end if;
  got := public._t_try('select count(*) from notes'); if got<>'42501' then bad:=bad+1; r:=r||chr(10)||'FAIL anon notes'; end if;
  reset role;

  delete from auth.users where id in (a,b);   -- cascades prove ON DELETE CASCADE wiring
  if (select count(*) from user_timetable_entries where user_id in (a,b))<>0 then bad:=bad+1; r:=r||chr(10)||'FAIL cascade'; end if;
  raise notice E'%', r;
  if bad>0 then raise exception 'RLS/ISOLATION TESTS FAILED: % problem(s)', bad; end if;
  raise notice 'ALL RLS / ISOLATION / TIMER / NOTIFICATION TESTS PASSED';
end $$;
drop function public._t_try(text), public._t_n(text), public._t_rows(text);

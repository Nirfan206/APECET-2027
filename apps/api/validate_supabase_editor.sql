-- Same checks as validate.sql with the psql-only \echo lines removed, so it runs in the Supabase SQL editor.
-- NOTE: the editor shows only the LAST statement result; run each numbered block (select ... ) separately to see every result.
-- Import verification. Safe to run any time on Supabase (SQL editor) or psql. Every row must say PASS.
select 'subjects' t, count(*) from subjects union all select 'syllabus_topics', count(*) from syllabus_topics
union all select 'topic_subtopics', count(*) from topic_subtopics union all select 'preparation_phases', count(*) from preparation_phases
union all select 'plan_days', count(*) from plan_days union all select 'plan_blocks', count(*) from plan_blocks
union all select 'test_schedules', count(*) from test_schedules order by 1;

with c(name, expected, actual) as (
 select 'calendar dates 12 Dec 2026..31 Mar 2027', 110, (select count(*) from plan_days where plan_date between '2026-12-12' and '2027-03-31')
 union all select 'no gaps (max-min+1)', 110, (select max(plan_date)-min(plan_date)+1 from plan_days)
 union all select 'distinct dates', 110, (select count(distinct plan_date) from plan_days)
 union all select 'Sundays are test/diagnostic days (16)', 16, (select count(*) from plan_days where extract(dow from plan_date)=0 and day_type in ('T','D'))
 union all select 'Sundays in range', 16, (select count(*) from plan_days where extract(dow from plan_date)=0)
 union all select 'Engineering topics', 13, (select count(*) from syllabus_topics where subject_id=1)
 union all select 'Mathematics topics', 8, (select count(*) from syllabus_topics where subject_id=2)
 union all select 'Physics units', 7, (select count(*) from syllabus_topics where subject_id=3)
 union all select 'Chemistry units', 10, (select count(*) from syllabus_topics where subject_id=4)
 union all select 'Engineering sessions', 64, (select count(*) from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=1)
 union all select 'Mathematics sessions', 46, (select count(*) from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=2)
 union all select 'Physics sessions', 22, (select count(*) from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=3)
 union all select 'Chemistry sessions', 25, (select count(*) from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=4)
 union all select 'Engineering weightage = 100 Qs', 100, (select sum(questions) from syllabus_topics where subject_id=1)
 union all select 'Mathematics weightage = 50', 50, (select sum(questions) from syllabus_topics where subject_id=2)
 union all select 'Physics weightage = 25', 25, (select sum(questions) from syllabus_topics where subject_id=3)
 union all select 'Chemistry weightage = 25', 25, (select sum(questions) from syllabus_topics where subject_id=4)
 union all select 'phases (diagnostic + 5)', 6, (select count(*) from preparation_phases)
 union all select 'phase days 2/28/28/21/21/10', 1, (select (string_agg(c::text,',' order by phase_id)='2,28,28,21,21,10')::int from (select phase_id,count(*) c from plan_days group by 1) x)
 union all select 'tests total', 23, (select count(*) from test_schedules)
 union all select 'diagnostic tests', 2, (select count(*) from test_schedules where kind='diagnostic')
 union all select 'PYQ practice 1-7', 7, (select count(*) from test_schedules where kind='pyq_practice')
 union all select 'PYQ re-attempts', 2, (select count(*) from test_schedules where kind='pyq_reattempt')
 union all select 'mock practice 1-2', 2, (select count(*) from test_schedules where kind='mock_practice')
 union all select 'full mocks 1-7', 7, (select count(*) from test_schedules where kind='full_mock')
 union all select 'full mock numbers 1..7 all present', 7, (select count(distinct mock_no) from test_schedules where kind='full_mock' and mock_no between 1 and 7)
 union all select 'Saturday timed sectional days', 3, (select count(*) from test_schedules where kind='sectional')
 union all select 'synthetic papers (T-SYN-A/B/C)', 3, (select count(*) from test_schedules where is_synthetic)
 union all select 'Wednesday full mocks 10/17/24 Mar at 06:30', 3, (select count(*) from test_schedules where kind='full_mock' and extract(dow from test_date)=3 and start_time='06:30')
 union all select 'ambiguous values kept verbatim (notes present)', 4, (select count(*) from test_schedules where ambiguity_note is not null)
 union all select 'ambiguous sectional totals not invented (total_qs NULL)', 3, (select count(*) from test_schedules where kind='sectional' and total_qs is null)
 union all select 'every session placed in the daily plan once', 157, (select count(distinct subtopic_id) from plan_blocks where subtopic_id is not null)
 union all select 'sessions not placed', 0, (select count(*) from topic_subtopics s where not exists (select 1 from plan_blocks b where b.subtopic_id=s.id))
 union all select 'session placed more than once', 0, (select count(*) from (select subtopic_id from plan_blocks where subtopic_id is not null group by 1 having count(*)>1) x)
 union all select 'planned_date of session = date of its block', 0, (select count(*) from plan_blocks b join topic_subtopics s on s.id=b.subtopic_id where s.planned_date<>b.plan_date)
 union all select 'Physics/Chemistry sub-topics flagged unverified', 17, (select count(*) from syllabus_topics where not sub_topics_verified)
 union all select 'every date has a RECALL block', 110, (select count(distinct plan_date) from plan_blocks where slot='RECALL')
)
select name, expected, actual, case when expected=actual then 'PASS' else 'FAIL' end as status from c;

select 'unvalidated FK constraints' as check, count(*) as bad, case when count(*)=0 then 'PASS' else 'FAIL' end status from pg_constraint where contype='f' and not convalidated;
with o(name,bad) as (
 select 'topics->subjects', count(*) from syllabus_topics t left join subjects s on s.id=t.subject_id where s.id is null
 union all select 'subtopics->topics', count(*) from topic_subtopics x left join syllabus_topics t on t.id=x.topic_id where t.id is null
 union all select 'plan_days->phases', count(*) from plan_days d left join preparation_phases p on p.id=d.phase_id where p.id is null
 union all select 'plan_blocks->plan_days', count(*) from plan_blocks b left join plan_days d on d.plan_date=b.plan_date where d.plan_date is null
 union all select 'plan_blocks->subtopics', count(*) from plan_blocks b left join topic_subtopics s on s.id=b.subtopic_id where b.subtopic_id is not null and s.id is null
 union all select 'plan_blocks->topics', count(*) from plan_blocks b left join syllabus_topics t on t.id=b.topic_id where b.topic_id is not null and t.id is null
 union all select 'plan_blocks->subjects', count(*) from plan_blocks b left join subjects s on s.id=b.subject_id where b.subject_id is not null and s.id is null
 union all select 'block topic matches block subtopic topic', count(*) from plan_blocks b join topic_subtopics s on s.id=b.subtopic_id where s.topic_id<>b.topic_id
 union all select 'user entries->plan_blocks', count(*) from user_timetable_entries e left join plan_blocks b on b.id=e.plan_block_id where e.plan_block_id is not null and b.id is null)
select name as check, bad, case when bad=0 then 'PASS' else 'FAIL' end status from o;

with d(name,dups) as (
 select 'plan_days.plan_date', count(*) from (select plan_date from plan_days group by 1 having count(*)>1) x
 union all select 'plan_blocks(date,slot,seq)', count(*) from (select 1 from plan_blocks group by plan_date,slot,seq having count(*)>1) x
 union all select 'syllabus_topics.code', count(*) from (select code from syllabus_topics group by 1 having count(*)>1) x
 union all select 'syllabus_topics.name', count(*) from (select name from syllabus_topics group by 1 having count(*)>1) x
 union all select 'topic_subtopics(topic,session_no)', count(*) from (select 1 from topic_subtopics group by topic_id,session_no having count(*)>1) x
 union all select 'test_schedules(date,label)', count(*) from (select 1 from test_schedules group by test_date,label having count(*)>1) x
 union all select 'user entries (user,plan_block)', count(*) from (select 1 from user_timetable_entries where plan_block_id is not null group by user_id,plan_block_id having count(*)>1) x)
select name as check, dups, case when dups=0 then 'PASS' else 'FAIL' end status from d;

with s(name, ok) as (
 select 'RLS enabled on every public table', not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity)
 union all select 'students cannot write reference tables', not exists (select 1 from information_schema.role_table_grants where grantee='authenticated' and table_schema='public' and table_name in ('subjects','syllabus_topics','topic_subtopics','preparation_phases','plan_days','plan_blocks','test_schedules') and privilege_type<>'SELECT')
 union all select 'anon has no table grants', not exists (select 1 from information_schema.role_table_grants where grantee='anon' and table_schema='public')
 union all select 'calendar_events uses security_invoker', exists (select 1 from pg_class where relname='calendar_events' and reloptions::text like '%security_invoker=true%')
 union all select 'study_sessions_live uses security_invoker', exists (select 1 from pg_class where relname='study_sessions_live' and reloptions::text like '%security_invoker=true%')
 union all select 'signup trigger installed', exists (select 1 from pg_trigger where tgname='on_auth_user_created')
 union all select 'notifications dedupe unique key present', exists (select 1 from pg_indexes where indexname='notifications_user_id_dedupe_key_key'))
select name as check, case when ok then 'PASS' else 'FAIL' end status from s;

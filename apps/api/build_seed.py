#!/usr/bin/env python3
"""Stage 3b: build supabase/seed/seed.sql from data/pdf_extract.json.
The generated script is idempotent (natural-key upserts), runs in ONE transaction and aborts
(rolls back) if any post-import assertion about the PDF totals fails."""
import re, sys, json, datetime as dt
SRC, OUT = sys.argv[1], sys.argv[2]
D = json.load(open(SRC))

def q(v):
    if v is None: return 'NULL'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"
def arr(a): return "ARRAY[" + ",".join(q(x) for x in a) + "]::text[]" if a else "'{}'::text[]"

# ---------- static facts stated in the PDF ----------
SUBJECTS = [(1, 'ENG', 'Engineering', 100, 100), (2, 'MATH', 'Mathematics', 50, 50),
            (3, 'PHY', 'Physics', 25, 25), (4, 'CHEM', 'Chemistry', 25, 25)]          # p2
SUBJ_ID = {s[1]: s[0] for s in SUBJECTS}
CODES = {  # source codes used in the PDF's daily "Source" column
 'Digital Electronics':'E-DE','Software Engineering':'E-SE','Computer Organisation and Microprocessors':'E-CO',
 'Data Structures through C':'E-DS','Computer Networks and Cyber Security':'E-CN','Operating Systems':'E-OS',
 'DBMS':'E-DBMS','Java Programming':'E-JAVA','Web Technologies':'E-WEB','Big Data and Cloud Computing':'E-BD',
 'Android Programming':'E-AND','Internet of Things':'E-IOT','Python Programming':'E-PY',
 'Partial Fractions':'M-PF','Matrices':'M-MAT','Trigonometry':'M-TRI','Complex Numbers':'M-CPLX',
 'Analytical Geometry':'M-GEO','Differentiation and Applications':'M-DIFF','Integration and Applications':'M-INT',
 'Differential Equations':'M-DE','Units and Dimensions':'P-U','Elements of Vectors':'P-V','Kinematics':'P-K',
 'Work, Power and Energy':'P-W','Acoustics':'P-A','Heat':'P-H','Modern Physics':'P-M','Atomic Structure':'C-AS',
 'Chemical Bonding':'C-CB','Solutions':'C-SOL','Acids and Bases':'C-AB','Electrochemistry':'C-EC',
 'Water Technology':'C-WT','Corrosion':'C-COR','Polymers':'C-POL','Fuels':'C-FUEL','Environmental Chemistry':'C-ENV'}
PRIORITY = {  # p4 priority table; topics not listed there stay NULL (not invented)
 'highest': ['Data Structures through C','Operating Systems','Java Programming','Trigonometry','Differentiation and Applications'],
 'high': ['Computer Organisation and Microprocessors','DBMS','Web Technologies','Python Programming','Internet of Things',
          'Integration and Applications','Differential Equations','Analytical Geometry'],
 'steady': ['Digital Electronics','Software Engineering','Computer Networks and Cyber Security',
            'Big Data and Cloud Computing','Android Programming','Matrices'],
 'small': ['Partial Fractions','Complex Numbers','Units and Dimensions','Kinematics','Fuels','Chemical Bonding',
           'Acids and Bases','Corrosion','Environmental Chemistry']}
PRIO = {n: k for k, v in PRIORITY.items() for n in v}
PHASES = [(0,'Diagnostic','2026-12-12','2026-12-13',2),(1,'Phase 1 – Foundation and basic concepts','2026-12-14','2027-01-10',28),
          (2,'Phase 2 – Core syllabus coverage','2027-01-11','2027-02-07',28),
          (3,'Phase 3 – Complete syllabus and sectional practice','2027-02-08','2027-02-28',21),
          (4,'Phase 4 – PYQs, consolidation and full mocks','2027-03-01','2027-03-21',21),
          (5,'Phase 5 – Final revision and examination readiness','2027-03-22','2027-03-31',10)]  # p6
STD = {'ENG':('06:30','09:00'),'MATH':('10:00','11:30'),'SCI':('16:00','17:00'),'RECALL':('20:30','20:45')}  # p5
SUN = {'TEST':('09:00','12:00'),'ANALYSIS':('13:00','15:00'),'CORRECTION':('15:00','17:00'),'PLANNING':('19:00','20:00')}  # p6
SUN_TXT = {'ANALYSIS':'Test analysis: score by section, accuracy, time per question, error classification',
           'CORRECTION':'Error correction: re-solve every wrong or guessed question; update error and formula notebooks',
           'PLANNING':"Weekly planning: choose next week's repair topics from the analysis"}  # p6

topics = D['topics']
NAMES = {s: sorted([t['name'] for t in topics if t['subject'] == s], key=len, reverse=True) for s in SUBJ_ID}
SESS = {(t['name'], s['date']): (t, s) for t in topics for s in t['sessions']}
for t in topics: assert t['name'] in CODES, t['name']
tcode = {t['name']: CODES[t['name']] for t in topics}

def title_of(text):
    m = re.match(r'([^:]{3,80}):', text)
    if m: return m.group(1).strip()
    m = re.match(r'([^;]{3,100});', text)
    if m: return m.group(1).strip()
    return text[:80].rsplit(' ', 1)[0] if len(text) > 80 else text

linked = {}   # (topic name, session_no) -> date, to prove each session is placed exactly once
def mk(date, slot, seq, text, subj, names=None, prefix_re=None, times=None, title=None, detail=None):
    st, en = times or STD.get(slot, (None, None))
    topic = sess_no = None; body = text
    if names:
        m = re.match(r'(%s): (.*)$' % '|'.join(map(re.escape, names)), text)
        if m:
            topic, body = m.group(1), m.group(2)
            hit = SESS.get((topic, date))
            if hit and hit[1]['text'] == body:
                sess_no = hit[1]['no']; linked.setdefault((topic, sess_no), []).append(date)
    if title is None: title = topic or title_of(body)
    if detail is None:
        detail = body if topic else (body[len(title) + 1:].strip(' :;') if body.startswith(title) and len(body) > len(title) else None)
    return dict(date=date, slot=slot, seq=seq, start=st, end=en, title=title, detail=detail or None, raw=text,
                subject=subj, topic=tcode.get(topic), session_no=sess_no)

eng_split = lambda: re.compile(r'(?<=[.;])\s+(?=(?:%s):\s)' % '|'.join(map(re.escape, NAMES['ENG'])))
ENG_SPLIT = eng_split()
SCI_SPLIT = re.compile(r'(?:^|(?<=[.;])\s+)(?=(?:Physics|Chemistry):)')

blocks, plan_days = [], []
for d in D['days']:
    date, text_e, load = d['date'], d['eng'], d['load']
    pid = 0 if d['phase'] == 'Diagnostic' else int(re.match(r'Phase (\d)', d['phase']).group(1))
    tg, rev = d['target'].split('Rev:', 1) if 'Rev:' in d['target'] else (d['target'], '')
    tg, rev = tg.strip(), rev.strip()
    m = re.match(r'Target: (\d+) Eng MCQs, (\d+) Maths problems, (\d+) Sci MCQs; accuracy (\d+)%\+\.?$', tg)
    nums = tuple(int(x) for x in m.groups()) if m else (None,) * 4
    cov = re.search(r'(Syllabus covered so far:.*?)(?= 9:00–12:00 test|$)', text_e)
    plan_days.append(dict(date=date, pid=pid, week=d['week'], load=load, nums=nums, rev=rev or None, target=tg or None,
                          source=d['source'], cov=cov.group(1) if cov else None, page=d['pdf_page']))
    sunday_like = d['weekday'] == 'Sun'
    if sunday_like:                                     # test day: test, analysis, correction, planning
        head = text_e.split(' Syllabus covered so far:')[0]
        is_diag = date == '2026-12-13'
        lab = re.match(r'TEST DAY[^.]*\.\s*(.+?):\s', text_e).group(1)
        blocks.append(mk(date, 'TEST', 1, head, None, times=('09:00', '10:00') if is_diag else SUN['TEST'], title=lab, detail=None))
        for i, k in enumerate(('ANALYSIS', 'CORRECTION', 'PLANNING')):
            raw = SUN_TXT[k]
            if is_diag:
                raw = re.search({'ANALYSIS': r'13:00-15:00 analyse[^;]*', 'CORRECTION': r'15:00-17:00 error correction[^;]*',
                                 'PLANNING': r'19:00-20:00 finalise[^.]*\)'}[k], text_e).group(0).rstrip('.')
            blocks.append(mk(date, k, 1, raw, None, times=SUN[k], title=raw.split(':')[0] if not is_diag else raw))
    elif 'FULL-LENGTH MOCK' in text_e:                  # Wednesday full mocks
        lab = re.match(r'FULL-LENGTH MOCK – (FULL MOCK \d)', text_e).group(1).title()
        blocks.append(mk(date, 'TEST', 1, text_e, None, times=('06:30', '09:30'), title=lab, detail=None))
        assert '10:00–11:30 AM Engineering analysis' in text_e and 'Maths, Physics and Chemistry analysis and error correction' in text_e
        blocks.append(mk(date, 'ANALYSIS', 1, 'Engineering analysis', None, times=('10:00', '11:30'), title='Engineering analysis'))
        blocks.append(mk(date, 'ANALYSIS', 2, 'Maths, Physics and Chemistry analysis and error correction', None,
                         times=('16:00', '17:00'), title='Maths, Physics and Chemistry analysis and error correction'))
    else:                                               # regular / diagnostic day 1 / Saturday timed days
        for i, seg in enumerate(ENG_SPLIT.split(text_e), 1):
            blocks.append(mk(date, 'ENG', i, seg, 'ENG', NAMES['ENG']))
        blocks.append(mk(date, 'MATH', 1, d['math'], 'MATH', NAMES['MATH']))
        for i, seg in enumerate([s for s in SCI_SPLIT.split(d['sci']) if s.strip()], 1):
            sm = re.match(r'(Physics|Chemistry): (.*)$', seg)
            code = {'Physics': 'PHY', 'Chemistry': 'CHEM'}[sm.group(1)] if sm else None
            b = mk(date, 'SCI', i, sm.group(2) if sm else seg, code, NAMES[code] if code else None)
            b['raw'] = seg
            if sm and b['topic'] is None:               # keep title free of the subject prefix
                b['title'] = sm.group(1) + ': ' + title_of(sm.group(2)); b['detail'] = sm.group(2)[len(title_of(sm.group(2))) + 1:].strip(' :;') or None
            blocks.append(b)
    blocks.append(mk(date, 'RECALL', 1, 'Rev: ' + rev if rev else 'Revision and error notebook', None, title='Revision and error notebook', detail=rev or None))

# ---------- tests ----------
tests = []
KIND = lambda t: ('diagnostic' if t.startswith('Diagnostic') else 'pyq_practice' if t.startswith('PYQ Practice') else
                  'pyq_reattempt' if t.startswith('PYQ Re-attempt') else 'mock_practice' if t.startswith('Mock Practice') else 'full_mock')
codes_of = lambda s: re.findall(r'T-[A-Z0-9]+(?:-[A-Z])?', s)
mockby = {m['date']: m for m in D['mocks']}
daybyd = {x['date']: x for x in D['days']}
for t in D['sunday_tests']:
    mo = mockby.pop(t['date'], None); lab = t['type']
    tests.append(dict(date=t['date'], label=lab, kind=KIND(lab), paper=t['paper'], qs=t['qs'], eng=t['eng'], math=t['math'], phy=t['phy'],
                      chem=t['chem'], minutes=t['minutes'], start='09:00', cov=t['coverage'],
                      target=mo['target'] if mo else None, after=mo['after'] if mo else None,
                      mock_no=int(re.search(r'Full Mock (\d)', lab).group(1)) if lab.startswith('Full Mock') else None))
for date, mo in mockby.items():                         # Wednesday mocks (p39 + the day's own row)
    row = daybyd[date]['eng']; sp = re.search(r'Engineering (\d+) · Maths (\d+) · Physics (\d+) · Chemistry (\d+)', row)
    tests.append(dict(date=date, label=mo['label'], kind='full_mock', paper=mo['paper'], qs=int(re.match(r'(\d+) Qs', mo['qs_time']).group(1)),
                      eng=int(sp[1]), math=int(sp[2]), phy=int(sp[3]), chem=int(sp[4]), minutes=int(re.search(r'(\d+) min', mo['qs_time']).group(1)),
                      start='06:30', cov='Entire syllabus', target=mo['target'], after=mo['after'], mock_no=int(re.search(r'Mock (\d)', mo['label']).group(1))))
for t in tests:   # numeric score target only when the PDF gives one number such as "(110/200)"
    m = re.search(r'\((\d+)/200\)', t['target'] or ''); t['score'] = int(m.group(1)) if m else None
d1 = daybyd['2026-12-12']
tests.append(dict(date='2026-12-12', label='Diagnostic Test 1', kind='diagnostic', paper=d1['source'], qs=100, eng=50, math=25, phy=None, chem=None,
                  minutes=90, start='06:30', cov=None, target=None, after=None, mock_no=None, score=None,
                  ambiguity='PDF gives 25 combined Physics/Chemistry questions; the Physics/Chemistry split is not stated.'))
for date in ('2027-03-06', '2027-03-13', '2027-03-20'):  # Saturday timed sectional days
    r = daybyd[date]; sp = lambda pat, s: int(re.search(pat, s).group(1))
    tests.append(dict(date=date, label=re.match(r'([^.]+)\.', r['eng']).group(1), kind='sectional', paper=r['source'], qs=None,
                      eng=sp(r'Engineering (\d+) Qs', r['eng']), math=sp(r'Mathematics (\d+) Qs', r['math']),
                      phy=sp(r'Physics (\d+) Qs', r['sci']), chem=sp(r'Chemistry (\d+) Qs', r['sci']), minutes=None, start='06:30',
                      cov=None, target=None, after=None, mock_no=None, score=None,
                      ambiguity='Target cell reads verbatim: ' + r['target'].split('Rev:')[0].strip() + ' Total Qs and duration deliberately left NULL; section timings: '
                                + ' | '.join([r['eng'].split('(')[0].split('.')[-1].strip(), r['math'].split(',')[0], r['sci'].split(';')[0]])))
for t in tests:
    t.setdefault('ambiguity', None)
    t['codes'] = codes_of(t['paper']); t['synthetic'] = 'synthetic' in t['paper'].lower()
assert len(tests) == 23, len(tests)

# ---------- emit SQL ----------
o = []; w = o.append
w('-- GENERATED by scripts/build_seed.py from data/pdf_extract.json. DO NOT EDIT BY HAND.')
w('-- Idempotent: natural-key upserts. One transaction: any failed assertion rolls everything back.')
w('-- Run as the postgres/service role (SQL editor, psql, supabase db reset). Never from the browser.')
w('begin;\nset local statement_timeout = \'60s\';')
w('insert into subjects(id,code,name,questions,marks) values\n' + ',\n'.join(f'({a},{q(b)},{q(c)},{d_},{e})' for a, b, c, d_, e in SUBJECTS) +
  '\non conflict (id) do update set code=excluded.code,name=excluded.name,questions=excluded.questions,marks=excluded.marks;')
w('insert into preparation_phases(id,name,start_date,end_date) values\n' + ',\n'.join(f'({a},{q(b)},{q(c)},{q(e)})' for a, b, c, e, _ in PHASES) +
  '\non conflict (id) do update set name=excluded.name,start_date=excluded.start_date,end_date=excluded.end_date;')
w('insert into syllabus_topics(subject_id,code,name,questions,official_topics,priority,sub_topics_verified) values\n' + ',\n'.join(
  f"({SUBJ_ID[t['subject']]},{q(tcode[t['name']])},{q(t['name'])},{t['questions']},{q(t['official_topics'])},{q(PRIO.get(t['name']))},{q(t['subject'] in ('ENG','MATH'))})" for t in topics) +
  '\non conflict (code) do update set subject_id=excluded.subject_id,name=excluded.name,questions=excluded.questions,official_topics=excluded.official_topics,priority=excluded.priority,sub_topics_verified=excluded.sub_topics_verified;')
w('insert into topic_subtopics(topic_id,session_no,description,planned_date)\nselect t.id,v.no,v.descr,v.d::date from (values\n' + ',\n'.join(
  f"({q(tcode[t['name']])},{s['no']},{q(s['text'])},{q(s['date'])})" for t in topics for s in t['sessions']) +
  '\n) as v(code,no,descr,d) join syllabus_topics t on t.code=v.code\non conflict (topic_id,session_no) do update set description=excluded.description,planned_date=excluded.planned_date;')
w('insert into plan_days(plan_date,phase_id,week_no,day_type,eng_target,math_target,sci_target,accuracy_goal,recall_note,target_text,source_codes,coverage_note,pdf_page) values\n' + ',\n'.join(
  f"({q(p['date'])},{p['pid']},{q(p['week'])},{q(p['load'])},{','.join(q(x) for x in p['nums'])},{q(p['rev'])},{q(p['target'])},{q(p['source'])},{q(p['cov'])},{p['page']})" for p in plan_days) +
  '\non conflict (plan_date) do update set phase_id=excluded.phase_id,week_no=excluded.week_no,day_type=excluded.day_type,eng_target=excluded.eng_target,math_target=excluded.math_target,sci_target=excluded.sci_target,accuracy_goal=excluded.accuracy_goal,recall_note=excluded.recall_note,target_text=excluded.target_text,source_codes=excluded.source_codes,coverage_note=excluded.coverage_note,pdf_page=excluded.pdf_page;')
w('insert into plan_blocks(plan_date,slot,seq,start_time,end_time,title,detail,raw_text,subject_id,topic_id,subtopic_id)\nselect v.d::date,v.slot,v.seq,v.st::time,v.en::time,v.title,v.detail,v.raw,s.id,t.id,st.id from (values\n' + ',\n'.join(
  f"({q(b['date'])},{q(b['slot'])},{b['seq']},{q(b['start'])},{q(b['end'])},{q(b['title'])},{q(b['detail'])},{q(b['raw'])},{q(b['subject'])},{q(b['topic'])},{q(b['session_no'])})" for b in blocks) +
  '\n) as v(d,slot,seq,st,en,title,detail,raw,subj,tcode,sno)\nleft join subjects s on s.code=v.subj left join syllabus_topics t on t.code=v.tcode\nleft join topic_subtopics st on st.topic_id=t.id and st.session_no=v.sno::int\n'
  'on conflict (plan_date,slot,seq) do update set start_time=excluded.start_time,end_time=excluded.end_time,title=excluded.title,detail=excluded.detail,raw_text=excluded.raw_text,subject_id=excluded.subject_id,topic_id=excluded.topic_id,subtopic_id=excluded.subtopic_id;')
w('insert into test_schedules(test_date,label,kind,paper_code,paper_codes,paper_label,is_synthetic,total_qs,eng_qs,math_qs,phy_qs,chem_qs,duration_min,start_time,target_score,target_text,coverage_text,after_note,ambiguity_note,mock_no) values\n' + ',\n'.join(
  f"({q(t['date'])},{q(t['label'])},{q(t['kind'])},{q(', '.join(t['codes']) or None)},{arr(t['codes'])},{q(t['paper'])},{q(t['synthetic'])},{q(t['qs'])},{q(t['eng'])},{q(t['math'])},{q(t['phy'])},{q(t['chem'])},{q(t['minutes'])},{q(t['start'])},{q(t['score'])},{q(t['target'])},{q(t['cov'])},{q(t['after'])},{q(t['ambiguity'])},{q(t['mock_no'])})" for t in tests) +
  '\non conflict (test_date,label) do update set kind=excluded.kind,paper_code=excluded.paper_code,paper_codes=excluded.paper_codes,paper_label=excluded.paper_label,is_synthetic=excluded.is_synthetic,total_qs=excluded.total_qs,eng_qs=excluded.eng_qs,math_qs=excluded.math_qs,phy_qs=excluded.phy_qs,chem_qs=excluded.chem_qs,duration_min=excluded.duration_min,start_time=excluded.start_time,target_score=excluded.target_score,target_text=excluded.target_text,coverage_text=excluded.coverage_text,after_note=excluded.after_note,ambiguity_note=excluded.ambiguity_note,mock_no=excluded.mock_no;')

# ---------- in-transaction assertions (expected values come from the PDF extraction) ----------
nb = len(blocks); sunday_n = sum(1 for p in plan_days if p['load'] in ('T', 'D') and daybyd[p['date']]['weekday'] == 'Sun')
w(f"""do $$
declare n int; begin
  select count(*) into n from plan_days; if n<>110 then raise exception 'plan_days=% expected 110',n; end if;
  if (select min(plan_date)||'/'||max(plan_date) from plan_days)<>'2026-12-12/2027-03-31' then raise exception 'date range'; end if;
  if (select count(distinct plan_date) from plan_days)<>110 or (select max(plan_date)-min(plan_date)+1 from plan_days)<>110 then raise exception 'gap in dates'; end if;
  select count(*) into n from syllabus_topics where subject_id=1; if n<>13 then raise exception 'eng topics=%',n; end if;
  select count(*) into n from syllabus_topics where subject_id=2; if n<>8 then raise exception 'math topics=%',n; end if;
  select count(*) into n from syllabus_topics where subject_id=3; if n<>7 then raise exception 'phy topics=%',n; end if;
  select count(*) into n from syllabus_topics where subject_id=4; if n<>10 then raise exception 'chem topics=%',n; end if;
  select count(*) into n from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=1; if n<>64 then raise exception 'eng sessions=%',n; end if;
  select count(*) into n from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=2; if n<>46 then raise exception 'math sessions=%',n; end if;
  select count(*) into n from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=3; if n<>22 then raise exception 'phy sessions=%',n; end if;
  select count(*) into n from topic_subtopics s join syllabus_topics t on t.id=s.topic_id where t.subject_id=4; if n<>25 then raise exception 'chem sessions=%',n; end if;
  select count(*) into n from preparation_phases; if n<>6 then raise exception 'phases=%',n; end if;
  if (select string_agg(c::text,',' order by phase_id) from (select phase_id,count(*) c from plan_days group by 1) x)<>'2,28,28,21,21,10' then raise exception 'phase day counts'; end if;
  select count(*) into n from plan_days where day_type in ('T','D') and extract(dow from plan_date)=0; if n<>{sunday_n} then raise exception 'sunday tests=%',n; end if;
  select count(*) into n from test_schedules; if n<>23 then raise exception 'tests=%',n; end if;
  select count(*) into n from test_schedules where kind='full_mock'; if n<>7 then raise exception 'full mocks=%',n; end if;
  select count(*) into n from plan_blocks; if n<>{nb} then raise exception 'plan_blocks=% expected {nb}',n; end if;
  select count(*) into n from topic_subtopics s where not exists (select 1 from plan_blocks b where b.subtopic_id=s.id); if n<>0 then raise exception '% sessions not placed in the daily plan',n; end if;
  select count(*) into n from (select subtopic_id from plan_blocks where subtopic_id is not null group by 1 having count(*)>1) x; if n<>0 then raise exception 'session placed twice'; end if;
end $$;""")
w("-- give every already-registered student their own editable copy (new students get it via trigger)\nselect public.sync_plan_for_user(id) from auth.users;\ncommit;")
open(OUT, 'w').write('\n'.join(o) + '\n')
unplaced = [(k, v) for k, v in linked.items() if len(v) != 1]
print(f'blocks={nb} tests={len(tests)} sessions_linked={len(linked)} dup_or_missing={unplaced}')
assert len(linked) == 157 and not unplaced

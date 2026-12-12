#!/usr/bin/env python3
"""Stage 3a: extract the AP ECET 2027 timetable PDF into data/pdf_extract.json.
Usage: python3 scripts/extract_pdf.py data/AP_ECET_2027_Complete_Restart_Timetable.pdf data/pdf_extract.json
Only reads the PDF; invents nothing. Text newlines (line wraps) are collapsed to spaces."""
import re, sys, json, datetime as dt
import pdfplumber

PDF, OUT = sys.argv[1], sys.argv[2]
MON = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}

def norm(s):
    return re.sub(r'\s+', ' ', (s or '').replace('\n', ' ')).strip()

def pdate(label):
    m = re.search(r'(\d{1,2}) (Jan|Feb|Mar|Dec)', label)
    day, mon = int(m.group(1)), MON[m.group(2)]
    return dt.date(2026 if mon == 12 else 2027, mon, day)

pdf = pdfplumber.open(PDF)
assert len(pdf.pages) == 47, 'PDF must have 47 pages'
tables = lambda pn: pdf.pages[pn - 1].extract_tables()

# ---- syllabus session tables (pages 7-17) ----
SUBJECT_PAGES = [('ENG', 7, 10), ('MATH', 11, 13), ('PHY', 14, 15), ('CHEM', 16, 17)]
topics = []
for subj, p0, p1 in SUBJECT_PAGES:
    for pn in range(p0, p1 + 1):
        for t in tables(pn):
            m = re.match(r'(.+?) · (\d+) questions? · (\d+) sessions? · first pass (.+)', t[0][0] or '')
            if not m:
                continue
            sessions = []
            for r in t[3:]:
                if r[0] and r[0].strip().isdigit():
                    d = pdate(r[2])
                    assert d.strftime('%a') == r[2].split()[0], f'weekday mismatch {r[2]}'
                    sessions.append(dict(no=int(r[0]), text=norm(r[1]), date=d.isoformat()))
            assert len(sessions) == int(m.group(3)), f'{m.group(1)}: session count'
            topics.append(dict(subject=subj, name=m.group(1), questions=int(m.group(2)),
                               declared_sessions=int(m.group(3)), first_pass=m.group(4),
                               official_topics=norm(t[1][0]).replace('Official topics: ', ''),
                               pdf_page=pn, sessions=sessions))

# ---- daily timetable (pages 19-35) ----
days = []
for pn in range(19, 36):
    lines = pdf.pages[pn - 1].extract_text().split('\n')
    wk = re.match(r'Week (\d+) of 16', lines[1])
    week = int(wk.group(1)) if wk else None
    phase = 'Diagnostic' if lines[2].startswith('Diagnostic') else norm(lines[2].split(' · ')[0])
    for t in tables(pn):
        for r in t:
            m = re.match(r'^(\d+ \w{3})\n(\w{3}) · (\w)$', r[0] or '')
            if not m:
                continue
            d = pdate(m.group(1))
            assert d.strftime('%a') == m.group(2)
            days.append(dict(date=d.isoformat(), weekday=m.group(2), load=m.group(3), pdf_page=pn,
                             week=week, phase=phase, eng=norm(r[1]), math=norm(r[2]) if r[2] else None,
                             sci=norm(r[3]) if r[3] else None, source=norm(r[4]), target=norm(r[5])))

# ---- Sunday tests (p37) and mock schedule (p39) ----
sunday = [dict(date=pdate(r[0]).isoformat(), type=norm(r[1]), paper=norm(r[2]), qs=int(r[3]), eng=int(r[4]),
               math=int(r[5]), phy=int(r[6]), chem=int(r[7]), minutes=int(r[8]), coverage=norm(r[9]))
          for t in tables(37) for r in t if r[0] and r[0].startswith('Sun')]
mocks = [dict(label=norm(r[0]), date=pdate(r[1]).isoformat(), time=norm(r[2]), paper=norm(r[3]),
              qs_time=norm(r[4]), target=norm(r[5]), after=norm(r[6]))
         for t in tables(39) for r in t if r[0] and r[0].startswith('Full Mock')]

json.dump(dict(topics=topics, days=sorted(days, key=lambda d: d['date']), sunday_tests=sunday, mocks=mocks),
          open(OUT, 'w'), indent=1, ensure_ascii=False)
print(f'topics={len(topics)} sessions={sum(len(t["sessions"]) for t in topics)} days={len(days)} '
      f'sunday_tests={len(sunday)} mocks={len(mocks)}')

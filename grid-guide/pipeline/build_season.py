"""Build one clean season JSON from Rob's parsed series.json (parse.py output).
usage: python3 -I build_season.py series.json build_cards.py out.json "2027 Season 1" 2026-12-15 12
Reuses clean_title / freq / parse_week from build_cards.py so the data matches the cards."""
import json, re, sys, datetime as dt
src_series, bc_path, outp, season_name, w1, nweeks = sys.argv[1:7]
code = open(bc_path).read(); code = code[:code.index('out = []')]
ns = {}
sys.argv = ['bc', src_series, w1, '/dev/null']
exec(code, ns)
S = ns['S']; clean_title, freq, parse_week, WK = ns['clean_title'], ns['freq'], ns['parse_week'], ns['WK']
DAYS = {'mon':0,'tue':1,'wed':2,'thu':3,'fri':4,'sat':5,'sun':6}

def cadence(f):
    fl = f.lower()
    if 'open qualifier' in fl:   # "Open Qualifier every hour at :15 after - Race every hour at :45 after"
        m = re.search(r'race every hour at :(\d\d)', fl); return dict(type='interval', every=60, offset=int(m.group(1)))
    if 'gmt' in fl and not re.search(r':\d\d', fl):
        slots = []; cur = None
        # walk tokens: a day name sets the current day; numbers before/after "GMT" are hours
        toks = re.findall(r'[a-z]+|\d+', fl)
        pending = []
        for t in toks:
            if t[:3] in DAYS and t not in ('at','and','gmt'):
                if pending and cur is None: pass
                cur = DAYS[t[:3]]
                for h in pending: slots.append((cur, h))
                pending = []
            elif t.isdigit():
                if cur is None or ('gmt wed' in fl or fl[0].isdigit()): pending.append(int(t))
                else: slots.append((cur, int(t)))
        # "21 GMT Wed, 2 GMT Fri, ..." style: numbers precede day names
        if fl[0].isdigit():
            slots = []; pend = []
            for t in toks:
                if t.isdigit(): pend.append(int(t))
                elif t[:3] in DAYS: slots += [(DAYS[t[:3]], h) for h in pend]; pend = []
        return dict(type='slots', biweekly='every other' in fl, slots=sorted({(d, h) for d, h in slots}))
    every = 120 if re.search(r'2 hours', fl) else 30 if re.search(r'30 min|thirty|:15 and :45|:15 & :45', fl) else 60 if re.search(r'hour', fl) else None
    if every is None: return None
    m = re.search(r':(\d\d)', fl)
    off = int(m.group(1)) if m else 30 if 'half past' in fl else 15 if '15 past' in fl else 0
    if every == 30: off %= 30
    if 'odd' in fl: off += 60
    c = dict(type='interval', every=every, offset=off)
    # Most "every 2 hours" lines give only the minute, not whether races start
    # on even or odd GMT hours. Mark those so nothing shows a guessed hour.
    if every == 120 and not re.search(r'\b(odd|even)\b', fl): c['hour'] = False
    return c

def label(c, f):
    if not c: return f
    if c['type'] == 'interval':
        e = {30: 'Every 30 min', 60: 'Every hour', 120: 'Every 2 hours'}[c['every']]
        return e
    return f.replace('Races ', '')

def slug(t):
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')

def wkinfo(lines, k):
    row = lines[k]; rest = [row] + [l for l in lines[k+1:k+6] if not WK.match(l)]
    txt = ' '.join(rest)
    rain = bool(re.search(r'Rain possible|Rain chance', txt))
    return rain

out = []; seen = set()
for s in S:
    lines = s['block'].split('\n')
    ai = next(i for i, l in enumerate(lines) if '-->' in l)
    cars = ' '.join(l.strip() for l in lines[1:ai]).strip()
    lic = lines[ai].strip()
    f = freq(s['block']); c = cadence(f)
    title = clean_title(s['title'])
    sid = slug(title); n = 2
    while sid in seen: sid = f'{slug(title)}-{n}'; n += 1
    seen.add(sid)
    cw = 'See race week for cars' in s['block']
    weeks = []
    for k, l in enumerate(lines):
        if WK.match(l):
            w = parse_week(lines, k, cw)
            w['rain'] = wkinfo(lines, k)
            w['sw'] = (dt.date.fromisoformat(w['date']) - dt.date.fromisoformat(w1)).days // 7 + 1
            weeks.append(w)
    rec = dict(id=sid, title=title, cat=s['cat'].title().replace('Car', 'Car'), cls=s['cls'],
               fixed=title.endswith('(Fixed)'), cars=cars if not cw else 'Car of the week (see race week)',
               license=lic, schedule=f, label=label(c, f), cadence=c, weeks=weeks)
    out.append(rec)
d0 = dt.date.fromisoformat(w1)
season = dict(season=season_name, status='preliminary', week1=w1, weeks=int(nweeks),
              rollover='Tuesday 00:00 GMT',
              weekStarts=[(d0 + dt.timedelta(days=7*i)).isoformat() for i in range(int(nweeks))],
              source="iRacing preliminary schedule PDF", series=out)
json.dump(season, open(outp, 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'series')

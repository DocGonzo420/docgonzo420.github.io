import re, json, sys, datetime as dt
# usage: build_cards.py <series.json> <week-start YYYY-MM-DD> <out.json>
S = json.load(open(sys.argv[1])); start = dt.date.fromisoformat(sys.argv[2]); outp = sys.argv[3]
end = start + dt.timedelta(days=6)
WK = re.compile(r'^Week (\d+) \((\d{4}-\d\d-\d\d)\)\s+(.*)$')
TEMP = re.compile(r'\s(\d+°F/|Constant weather|Rain possible|Rain chance|No rain|All dry events|Grid by)')
def clean_title(t):
    fixed = bool(re.search(r'\bFixed\b', t))
    t = re.sub(r'\s*-?\s*20\d\d\s*-?\s*Season( \d+)?\s*-?\s*', ' ', t)   # "2027 Season 1", "2027 - Season 1", "2026 Season"
    t = re.sub(r'\s*-?\s*\bFixed\b\s*-?\s*', ' ', t)
    t = re.sub(r'\bOpen\s*$', '', t)
    t = re.sub(r'Series Series', 'Series', t)
    t = re.sub(r'\s+-\s+by\b', ' by', t); t = re.sub(r'(\w)-(Asia)', r'\1 - \2', t); t = re.sub(r' -(\w)', r' - \1', t)
    t = re.sub(r'\s+', ' ', t).strip(' -')
    return t + (' (Fixed)' if fixed else '')
def freq(blk):
    bl = blk.split('\n')
    for i, l in enumerate(bl):
        if '-->' in l and i+1 < len(bl): return bl[i+1].split('|')[0].strip()
    for l in bl:
        s = l.strip()
        if s.startswith('Races ') or s.startswith('Every ') or 'Timeslots' in s:
            return s.split('|')[0].strip()
    return ''
def first_start(f):
    m = re.search(r'at (?:the )?:(\d\d)|on the :(\d\d)|(\d\d) past', f)
    mm = next(g for g in m.groups() if g) if m else ('00' if re.search(r'on the hour|top of the hour|every 30 min', f) else None)
    if mm is None: return ''
    hh = '01' if 'odd' in f else '00'
    return f'{hh}:{mm}'
def label(f):
    fl = f.lower()
    if re.search(r'(odd|even) 2 hours', fl): return 'Every 2 hours'
    if re.search(r'every 30 min', fl): return 'Every 30 min'
    m = re.search(r'every (\d+) hours?', fl)
    if m: return f'Every {m.group(1)} hours'
    if re.search(r'hourly|every hour', fl): return 'Every hour'
    return f.replace('Races ', '')
def parse_week(lines, k, carweek=False):
    m = WK.match(lines[k]); row = m.group(3)
    tm = TEMP.search(row)
    track = row[:tm.start()].strip() if tm else re.split(r'\s{2,}', row)[0]
    if k+1 < len(lines):   # wrapped track name (skip the "(sim date)" line and car lists)
        seg = lines[k+1][22:66].strip() if len(lines[k+1]) > 22 else ''
        if seg and not seg.startswith('(') and ',' not in seg and len(seg.split()) <= 3 and not seg.startswith('disabled') and not carweek:
            track += ' ' + seg
    rest = []
    for l in lines[k:k+12]:
        if l is not lines[k] and WK.match(l): break
        rest.append(l)
    durs = re.findall(r'(\d+)\s+(mins|laps)\b', rest[0])
    if not durs and not TEMP.search(row):   # track filled row 1; weather + duration start on row 2
        for l in rest[1:3]:
            durs = re.findall(r'(\d+)\s+(mins|laps)\s*$', l)
            if durs: break
    if durs: dur = f'{durs[-1][0]} {durs[-1][1]}'
    else:
        n = re.search(r'(\d+)\s*$', rest[0]); dur = ''
        if n:
            for l in rest[1:]:
                u = re.search(r'\b(mins|laps)\s*$', l)
                if u: dur = f'{n.group(1)} {u.group(1)}'; break
    h = track.split(' - '); n2 = len(h)//2
    if len(h) % 2 == 0 and h[:n2] == h[n2:]: track = ' - '.join(h[:n2])   # source dup: "Iowa Speedway - Oval - 2011 - Oval - 2011"
    circ, conf = track.split(' - ', 1) if ' - ' in track else (track, '')
    h = conf.split(' - '); n2 = len(h)//2
    if n2 and len(h) % 2 == 0 and h[:n2] == h[n2:]: conf = ' - '.join(h[:n2])   # source dup: "Oval - 2011 - Oval - 2011"
    if conf.strip() == circ.strip(): conf = ''
    if conf == 'Grand': conf = 'Grand Prix'
    return dict(week=int(m.group(1)), date=m.group(2), circuit=circ.strip(), config=conf.strip(), duration=dur)
out = []
for s in S:
    lines = s['block'].split('\n'); f = freq(s['block'])
    cw = 'See race week for cars' in s['block']
    weeks = [k for k, l in enumerate(lines) if WK.match(l)]
    hit = None; nxt = None
    for k in weeks:
        d = dt.date.fromisoformat(WK.match(lines[k]).group(2))
        if start <= d <= end and hit is None: hit = k
        if d > end and nxt is None: nxt = k
    rec = dict(title=clean_title(s['title']), raw=s['title'], cls=s['cls'], cat=s['cat'], freq=f, label=label(f), first=first_start(f))
    if hit is not None: rec.update(parse_week(lines, hit, cw)); rec['off'] = False
    else:
        rec['off'] = True
        if nxt is not None:
            w = parse_week(lines, nxt, cw); rec['next'] = f"{w['date']} · {w['circuit']}"
        else: rec['next'] = 'Season ended'
    out.append(rec)
json.dump(out, open(outp, 'w'), indent=1, ensure_ascii=False)

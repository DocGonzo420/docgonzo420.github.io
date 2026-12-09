import json, re, sys, datetime as dt
d = json.load(open(sys.argv[1])); comp = open(sys.argv[2]).read().split('\n')
w1 = dt.date.fromisoformat(d['week1'])
ours = {}
for s in d['series']:
    for w in s['weeks']:
        w['sw'] = (dt.date.fromisoformat(w['date']) - w1).days // 7 + 1
    ours.setdefault(s['title'], []).append(s)
H = re.compile(r'^\[([A-Z ]+) / ([RDCBA])\] (.*?) \| (.*)$')
cur = None; n = ok = bad = 0; missing = []; issues = []
for l in comp:
    m = H.match(l)
    if m:
        cur = ours.get(m.group(3)); 
        if not cur: missing.append(m.group(3))
        else:
            cur = cur.pop(0)
            if cur['cls'] != m.group(2) or cur['cat'].upper() != m.group(1): issues.append(('catcls', cur['title'], m.group(1), m.group(2)))
            fs = m.group(4)
            hd = fs.split(' · ')[0] if ' · ' in fs else ''
            c = cur['cadence']
            if c and c['type'] == 'interval' and hd:
                mine = f"{c['offset']//60:02d}:{c['offset']%60:02d} GMT"
                if mine != hd: issues.append(('start', cur['title'], hd, mine, cur['schedule']))
        continue
    mw = re.match(r'^\s+W(\d+): (.*)$', l)
    if mw and cur:
        sw = int(mw.group(1)); txt = mw.group(2)
        e = [w for w in cur['weeks'] if w['sw'] == sw]
        if txt == 'off':
            if e: issues.append(('should be off', cur['title'], sw, e))
            continue
        n += 1
        if not e: bad += 1; issues.append(('missing week', cur['title'], sw, txt)); continue
        w = e[0]
        mine = ' | '.join(x for x in (w['circuit'], w['config'], w['duration']) if x)
        if mine == txt: ok += 1
        else: bad += 1; issues.append(('diff', cur['title'], sw, txt, mine))
print('weeks compared', n, 'match', ok, 'diff', bad, 'missing series', missing)
for i in issues: print(i)

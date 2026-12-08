import re, json, sys
# usage: parse.py <clean_layout.txt> <series.json>
L = open(sys.argv[1]).read().split('\n')
HDR = re.compile(r'^\s*([RDCBA]) Class Series \(([A-Z ]+)\)\s*$')  # TOC lines have dot leaders, so they never match
secs = {i: (m.group(1), m.group(2)) for i, l in enumerate(L) for m in [HDR.match(l)] if m}
def section_at(i):
    k = max([s for s in secs if s <= i], default=None)
    return secs.get(k, ('?', '?'))
out = []
arrows = [i for i, l in enumerate(L) if '-->' in l and not l.startswith(' ')]
for i in arrows:
    j = i
    while j-1 >= 0 and L[j-1].strip() and not L[j-1].startswith(' ') and not L[j-1].startswith('Week') and not HDR.match(L[j-1]):
        j -= 1
    out.append(dict(title=L[j].strip(), start=j, arrow=i))
for n, s in enumerate(out):
    s['end'] = out[n+1]['start'] if n+1 < len(out) else len(L)
    s['cls'], s['cat'] = section_at(s['start'])
    s['block'] = '\n'.join(L[s['start']:s['end']])
json.dump(out, open(sys.argv[2], 'w'), indent=1)
print(len(out))

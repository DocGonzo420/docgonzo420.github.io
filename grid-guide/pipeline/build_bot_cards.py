"""Render the overview cards for every week of a season, for the Discord bot.

usage: python3 -I build_bot_cards.py <series.json> <week1 YYYY-MM-DD> <weeks> <season id> ["2027 SEASON 1"]
Writes grid-guide/cards/<season id>/weekN/<card>.jpg and grid-guide/cards/<season id>/index.json.
Needs Pillow and what render.py needs (Python playwright, the @fontsource fonts; CHROME and FONTS_DIR if not default).
"""
import json, os, subprocess, sys, datetime as dt
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
series, w1, weeks, sid = sys.argv[1], dt.date.fromisoformat(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
label = sys.argv[5] if len(sys.argv) > 5 else None
root = os.path.join(here, '..', 'cards', sid)
# Each card: which categories and licence classes it covers, so the bot can pick the right ones.
CARDS = [
    dict(key='gt_1of2', title='Sports Car · Class A and B', cats=['Sports Car'], classes=['A', 'B']),
    dict(key='gt_2of2', title='Sports Car · Class C', cats=['Sports Car'], classes=['C']),
    dict(key='formula', title='Formula · Class B, C and D', cats=['Formula Car'], classes=['B', 'C', 'D']),
    dict(key='oval', title='Oval · Rookie, D and C', cats=['Oval'], classes=['R', 'D', 'C']),
]
def name(key, n):
    return {'gt_1of2': f'gt_overview_week{n}_1of2', 'gt_2of2': f'gt_overview_week{n}_2of2',
            'formula': f'formula_overview_week{n}', 'oval': f'oval_overview_week{n}'}[key]
M = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
index = {'season': sid, 'cards': CARDS, 'weeks': {}}
for n in range(1, weeks + 1):
    start = w1 + dt.timedelta(days=7 * (n - 1)); end = start + dt.timedelta(days=6)
    dl = f'{M[start.month-1]} {start.day} - {M[end.month-1]} {end.day}, {end.year}'
    out = os.path.join(root, f'week{n}'); os.makedirs(out, exist_ok=True)
    wj = os.path.join(out, 'cards.json')
    subprocess.run([sys.executable, '-I', os.path.join(here, 'build_cards.py'), series, start.isoformat(), wj], check=True, stdout=subprocess.DEVNULL)
    args = [sys.executable, '-I', os.path.join(here, 'render.py'), wj, str(n), dl] + ([label] if label else [])
    subprocess.run(args, check=True, env={**os.environ, 'OUT_DIR': out}, stdout=subprocess.DEVNULL)
    os.remove(wj)
    files = {}
    for c in CARDS:
        # JPEG keeps a card near 150 KB instead of 450 KB as PNG, and Discord shows it the same.
        src = os.path.join(out, name(c['key'], n) + '.png'); dst = os.path.join(out, c['key'] + '.jpg')
        Image.open(src).convert('RGB').save(dst, quality=88, optimize=True, progressive=True); os.remove(src)
        files[c['key']] = f'week{n}/{c["key"]}.jpg'
    index['weeks'][str(n)] = files
    print('week', n, dl)
json.dump(index, open(os.path.join(root, 'index.json'), 'w'), indent=1)

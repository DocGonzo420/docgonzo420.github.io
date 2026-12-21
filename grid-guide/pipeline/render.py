import json, sys, html, asyncio, os
from playwright.async_api import async_playwright
# usage: render.py <wN.json> <N> "<date label>" ["<SEASON LABEL>"]
data = json.load(open(sys.argv[1])); week = sys.argv[2]; datelabel = sys.argv[3]
season = sys.argv[4] if len(sys.argv) > 4 else '2027 SEASON 1'
# Optional settings: OUT_DIR (where PNGs go), FONTS_DIR (an npm folder with the @fontsource fonts),
# CHROME (a Chrome or Chrome headless shell to use), SCALE (pixel density, 2 for print-sharp, 1 for Discord).
OUT_DIR = os.environ.get('OUT_DIR', '/mnt/user-data/outputs')
F = os.environ.get('FONTS_DIR', '/home/claude/fonts') + '/node_modules/@fontsource/'
fonts = ''.join(f'<link rel="stylesheet" href="file://{F}{p}">' for p in
  ['oswald/600.css','oswald/700.css','barlow-condensed/500.css','barlow-condensed/600.css','jetbrains-mono/500.css','jetbrains-mono/700.css'])
THEMES = {
 'gt': dict(bg='linear-gradient(160deg,#0c2a1e,#061710 70%)', panel='rgba(255,255,255,.04)', acc='#e0a240', acc2='#c8743a', ink='#eef3ea', dim='#8fa89a', line='rgba(224,162,64,.25)', name='GT OVERVIEW'),
 'formula': dict(bg='linear-gradient(160deg,#16181c,#0a0b0d 70%)', panel='rgba(255,255,255,.035)', acc='#2fd3e6', acc2='#ff7a1a', ink='#eef2f5', dim='#8a949e', line='rgba(47,211,230,.22)', name='FORMULA OVERVIEW'),
 'oval': dict(bg='linear-gradient(160deg,#1b1b1d,#0b0b0c 70%)', panel='rgba(255,255,255,.035)', acc='#e23a2e', acc2='#f2c14e', ink='#f3f0ea', dim='#9a948a', line='rgba(226,58,46,.25)', name='OVAL OVERVIEW'),
}
def rows(cat, cls):
    return [r for r in data if r['cat']==cat and r['cls']==cls and not (r['off'] and r.get('next')=='Season ended')]
def row_html(r):
    t = html.escape(r['title'])
    if r['off']:
        return f'<div class="row off"><div class="t">{t}</div><div class="trk">Off this week · next {html.escape(r["next"])}</div><div class="d">—</div><div class="s">—</div></div>'
    trk = html.escape(r['circuit']) + (f' <span class="cfg">{html.escape(r["config"])}</span>' if r['config'] else '')
    first = (':' + r['first'][3:]) if r['first'] and r['label'] == 'Every 2 hours' else r['first']   # source never says even/odd hours
    sched = (f'<b>{first}</b> GMT · {html.escape(r["label"])}' if first else html.escape(r['label']))
    return f'<div class="row"><div class="t">{t}</div><div class="trk">{trk}</div><div class="d">{html.escape(r["duration"])}</div><div class="s">{sched}</div></div>'
def card(theme, cat, classes, sub=''):
    th = THEMES[theme]
    secs = ''
    for c in classes:
        rs = rows(cat, c)
        if not rs: continue
        secs += f'<div class="sec"><div class="ch"><span class="badge">{"ROOKIE" if c=="R" else "CLASS "+c}</span><span class="n">{len(rs)} series</span></div>' + ''.join(row_html(r) for r in rs) + '</div>'
    return f'''<!doctype html><html><head><meta charset="utf-8">{fonts}<style>
*{{box-sizing:border-box;margin:0;padding:0}}
html{{background:#000}} body{{width:1180px;min-height:0;background:{th['bg']};color:{th['ink']};font-family:'Barlow Condensed';padding:36px 40px 30px}}
.hd{{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid {th['acc']};padding-bottom:14px;margin-bottom:18px}}
.hd h1{{font-family:Oswald;font-weight:700;font-size:50px;letter-spacing:2px;line-height:1}}
.hd h1 span{{color:{th['acc']}}}
.hd .meta{{text-align:right;font-family:'JetBrains Mono';font-size:15px;color:{th['dim']};line-height:1.5}}
.hd .meta b{{color:{th['acc2']};font-size:20px}}
.sec{{margin-bottom:16px}}
.ch{{display:flex;align-items:center;gap:12px;margin-bottom:6px}}
.badge{{font-family:Oswald;font-weight:600;font-size:18px;letter-spacing:2px;background:{th['acc']};color:#0b0b0b;padding:3px 12px}}
.ch .n{{font-family:'JetBrains Mono';font-size:13px;color:{th['dim']}}}
.row{{display:grid;grid-template-columns:330px 1fr 92px 250px;gap:14px;align-items:center;padding:7px 12px;background:{th['panel']};border-left:3px solid {th['line']};margin-bottom:3px;font-size:19px}}
.t{{font-weight:600}}
.trk{{color:{th['ink']}}} .cfg{{color:{th['dim']}}}
.d{{font-family:'JetBrains Mono';font-weight:700;color:{th['acc2']};font-size:16px;text-align:right}}
.s{{font-family:'JetBrains Mono';font-size:14px;color:{th['dim']}}} .s b{{color:{th['ink']}}}
.off{{opacity:.45}} .off .trk{{font-style:italic;font-size:16px}}
.ft{{margin-top:10px;font-family:'JetBrains Mono';font-size:12px;color:{th['dim']};text-align:right}}
</style></head><body><div class="hd"><h1>{th['name'].split()[0]} <span>{th['name'].split()[1]}</span>{(' <span style="font-size:26px;color:'+th['dim']+'">'+sub+'</span>') if sub else ''}</h1>
<div class="meta">{season}<br><b>WEEK {week}</b><br>{datelabel}</div></div>{secs}
<div class="ft">Times GMT · first start of day + cadence</div></body></html>'''
cards = {
 f'gt_overview_week{week}_1of2': card('gt','SPORTS CAR',['A','B'],'1 of 2'),
 f'gt_overview_week{week}_2of2': card('gt','SPORTS CAR',['C'],'2 of 2'),
 f'formula_overview_week{week}': card('formula','FORMULA CAR',['B','C','D']),
 f'oval_overview_week{week}': card('oval','OVAL',['R','D','C']),
}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None); pg = await b.new_page(viewport={'width':1180,'height':900}, device_scale_factor=float(os.environ.get('SCALE', '2')))
        for name, h in cards.items():
            fn = os.path.join(OUT_DIR, f'{name}.html'); open(fn,'w').write(h)
            await pg.goto('file://'+fn); await pg.wait_for_timeout(300)
            await pg.locator('body').screenshot(path=os.path.join(OUT_DIR, f'{name}.png')); os.remove(fn)
        await b.close()
asyncio.run(main())
print('\n'.join(cards))

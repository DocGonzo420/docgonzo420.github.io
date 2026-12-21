// Grid Guide Discord bot as a Cloudflare Worker.
// Slash commands: /week, /next, /series, /track, /pick, /help. Optional Tuesday post to a channel webhook.
// Also serves plain text at /text/next?series=<id>&tz=<IANA zone> for stream tools.
// It reads the same season file as docgonzolabs.com/grid-guide, so a new season needs no bot change.
import * as L from '../lib.js';
import { COMMANDS } from './commands.js';

const JSON_HEADERS = { 'content-type': 'application/json;charset=UTF-8' };
const EPHEMERAL = 64;
let cache = { at: 0, season: null, cards: undefined };
const dataBase = env => (env.DATA_BASE || 'https://docgonzolabs.com/grid-guide/data/').replace(/\/?$/, '/');

async function getSeason(env) {
  if (cache.season && Date.now() - cache.at < 3600000) return cache.season;
  const base = dataBase(env);
  const idx = await (await fetch(base + 'seasons.json', { cf: { cacheTtl: 3600 } })).json();
  const meta = idx.seasons.find(s => s.id === idx.current);
  const season = L.prepare(await (await fetch(base + meta.file, { cf: { cacheTtl: 3600 } })).json());
  season.id = meta.id;
  cache = { at: Date.now(), season, cards: undefined };
  return season;
}

// The overview card images that build_bot_cards.py puts on the site, one set per week.
// Returns null when this season has none, so the bot falls back to text.
async function getCards(env, S) {
  if (cache.cards !== undefined) return cache.cards;
  const url = new URL(`../cards/${S.id}/`, dataBase(env)).href;
  try {
    const r = await fetch(url + 'index.json', { cf: { cacheTtl: 3600 } });
    cache.cards = r.ok ? { ...(await r.json()), base: url } : null;
  } catch {
    cache.cards = null;
  }
  return cache.cards;
}

const CARD_COLOR = { gt_1of2: 0xe0a240, gt_2of2: 0xe0a240, formula: 0x2fd3e6, oval: 0xe23a2e };
// One message with the card images that cover these categories and classes in week sw, or null if none do.
export function cardMessage(S, cards, sw, cats = [], classes = []) {
  const files = cards && cards.weeks[String(sw)];
  if (!files) return null;
  const pick = cards.cards.filter(c => files[c.key] &&
    (!cats.length || c.cats.some(x => cats.includes(x))) &&
    (!classes.length || c.classes.some(x => classes.includes(x))));
  if (!pick.length) return null;
  return {
    content: `**${S.season} · Week ${sw}** (${L.weekLabel(S, sw)}) · start times in GMT`,
    embeds: pick.slice(0, 10).map(c => ({ title: c.title, color: CARD_COLOR[c.key] || 0x888888, image: { url: cards.base + files[c.key] } })),
    allowed_mentions: { parse: [] },
  };
}
const NO_CARD = "There's no card image for that yet, so here it is as text.";

// ---------- Discord signature check (Ed25519) ----------
function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
export async function verify(request, body, publicKey) {
  const sig = request.headers.get('x-signature-ed25519');
  const ts = request.headers.get('x-signature-timestamp');
  if (!sig || !ts || !publicKey) return false;
  try {
    const key = await crypto.subtle.importKey('raw', hexToBytes(publicKey), { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify('Ed25519', key, hexToBytes(sig), new TextEncoder().encode(ts + body));
  } catch {
    return false;
  }
}

// ---------- Command handlers (pure, testable) ----------
const opt = (i, name) => (i.data.options || []).find(o => o.name === name)?.value;
const ts = (t, f = 't') => `<t:${Math.floor(t / 1000)}:${f}>`;

export function cmdWeek(S, i, now = Date.now()) {
  const cat = L.catFrom(opt(i, 'category'));
  const cls = opt(i, 'class');
  const sw = Math.min(Math.max(opt(i, 'week') || L.defaultWeek(S, now), 1), S.weeks);
  const list = L.filterSeries(S, { cats: cat ? [cat] : [], classes: cls ? [cls] : [] });
  if (!list.length) return ['No series match that.'];
  if (!cat && !cls) {
    const counts = L.CATS.map(c => `${L.CAT_SHORT[c]}: ${S.series.filter(s => s.cat === c && L.entry(s, sw)).length}`).join(' · ');
    return [`**${S.season} · Week ${sw}** (${L.weekLabel(S, sw)})\nSeries racing: ${counts}\nPick a category or class to see tracks, for example \`/week category:Oval\`. Full list: https://docgonzolabs.com/grid-guide/?w=${sw}`];
  }
  return L.overview(S, sw, list, 'discord', { showOff: false });
}

export function cmdNext(S, i, now = Date.now()) {
  const cat = L.catFrom(opt(i, 'category'));
  const cls = opt(i, 'class');
  const hours = Math.min(Math.max(opt(i, 'hours') || 1, 1), 6);
  const list = L.filterSeries(S, { cats: cat ? [cat] : [], classes: cls ? [cls] : [] });
  const label = [cat && L.CAT_SHORT[cat], cls && L.CLASS_NAME[cls]].filter(Boolean).join(' · ');
  return nextFor(S, list, hours, label, now);
}

function nextFor(S, list, hours, label, now) {
  const ups = L.upcoming(S, now, hours, list);
  const mins = L.minuteOnly(S, now, list);
  // Every-2-hours series whose start hour the schedule doesn't give: minute only.
  const minLines = mins.length ? ['', "**Every 2 hours, hour not listed** (the schedule gives only the minute, in GMT)",
    ...mins.map(u => `${L.minuteMark(u.s.cadence.offset)} ${L.CLASS_EMOJI[u.s.cls]} **${u.s.title}** · ${L.trackText(u.w)} · ${u.w.duration}`)] : [];
  if (!ups.length) {
    const n = L.upcoming(S, now, 24 * 8, list)[0];
    const head = `Nothing${label ? ` in ${label}` : ''} with a known start time starts in the next ${hours} hour${hours > 1 ? 's' : ''}.` +
      (n ? ` Next up: **${n.s.title}** ${ts(n.t, 'F')} (${ts(n.t, 'R')}).` : '');
    return minLines.length ? L.chunk(head, minLines, 1900).map(m => m.replace(/\n\n/g, '\n')) : [head];
  }
  const lines = ups.map(u => `${ts(u.t)} ${L.CLASS_EMOJI[u.s.cls]} **${u.s.title}** · ${L.trackText(u.w)} · ${u.w.duration}`);
  return L.chunk(`**Starting in the next ${hours} hour${hours > 1 ? 's' : ''}${label ? ` · ${label}` : ''}** (times show in your time zone)`, [...lines, ...minLines], 1900)
    .map(m => m.replace(/\n\n/g, '\n'));
}

export function findSeries(S, q) {
  q = String(q || '').toLowerCase().trim();
  return S.series.find(s => s.id === q) ||
    S.series.find(s => s.title.toLowerCase() === q) ||
    L.filterSeries(S, { q }).find(Boolean) || null;
}

export function cmdSeries(S, i, now = Date.now()) {
  const s = findSeries(S, opt(i, 'name'));
  if (!s) return ['No series found by that name.'];
  const sw = L.defaultWeek(S, now), w = L.entry(s, sw), nx = L.nextStart(S, s, now);
  const lines = [
    `${L.CLASS_EMOJI[s.cls]} **${s.title}** · ${s.catShort} · ${L.CLASS_NAME[s.cls]}`,
    `Cars: ${s.cars}`,
    `Races: ${L.cadenceText(s)}${nx ? ` · next ${ts(nx, 'f')} (${ts(nx, 'R')})` : ''}`,
    w ? `**Week ${sw}:** ${L.trackText(w)} · ${w.duration}${w.rain ? ' · 🌧️ rain possible' : ''}` : `**Week ${sw}:** off`,
    '',
    ...s.weeks.filter(x => x.sw >= 1 && x.sw <= S.weeks).map(x => `${x.sw === sw ? '▶' : '·'} W${x.sw} ${L.shortDate(x.date + 'T00:00:00Z')}: ${L.trackText(x)} · ${x.duration}`),
    `<https://docgonzolabs.com/grid-guide/?ids=${s.id}&s=${s.id}>`,
  ];
  return L.chunk('', [lines.join('\n')], 1990);
}

export function cmdTrack(S, i, now = Date.now()) {
  const q = String(opt(i, 'name') || '').toLowerCase().trim();
  const sw = Math.min(Math.max(opt(i, 'week') || L.defaultWeek(S, now), 1), S.weeks);
  const hits = L.sortSeries(S.series).flatMap(s => L.entries(s, sw).filter(w => L.trackText(w).toLowerCase().includes(q)).map(w => ({ s, w })));
  if (!q || !hits.length) return [`No series race at "${opt(i, 'name')}" in Week ${sw}.`];
  return L.chunk(`**Week ${sw} at ${hits[0].w.circuit}**${hits.some(h => h.w.circuit !== hits[0].w.circuit) ? ' and similar' : ''}`,
    hits.map(h => `${L.CLASS_EMOJI[h.s.cls]} **${h.s.title}** · ${L.trackText(h.w)} · ${h.w.duration}`), 1900).map(m => m.replace(/\n\n/g, '\n'));
}

export function autocomplete(S, i) {
  const focused = (i.data.options || []).find(o => o.focused);
  const q = String(focused?.value || '').toLowerCase();
  let choices;
  if (i.data.name === 'track') {
    const names = [...new Set(S.series.flatMap(s => s.weeks.map(w => w.circuit)))].sort();
    choices = names.filter(n => n.toLowerCase().includes(q)).slice(0, 25).map(n => ({ name: n.slice(0, 100), value: n.slice(0, 100) }));
  } else {
    choices = L.sortSeries(L.filterSeries(S, { q })).slice(0, 25).map(s => ({ name: `${s.title} (${s.cls})`.slice(0, 100), value: s.id }));
  }
  return { type: 8, data: { choices } };
}

// ---------- /pick: tick-several menus for licence classes, categories and series ----------
// The picks live in each menu's and button's custom_id, so the Worker keeps no state.
// Series are stored by their position in the season file, in base 36.
const PICK_MAX_SERIES = 10;
export function encodePick(st) {
  return `c${st.c.join('')}|k${st.k.join('')}|s${st.s.map(n => n.toString(36)).join('.')}`;
}
export function decodePick(str = '') {
  const st = { c: [], k: [], s: [] };
  for (const part of str.split('|')) {
    const v = part.slice(1);
    if (part[0] === 'c') st.c = [...v].filter(x => L.CLASSES.includes(x));
    if (part[0] === 'k') st.k = [...v].map(Number).filter(n => n >= 0 && n < L.CATS.length);
    if (part[0] === 's' && v) st.s = v.split('.').map(x => parseInt(x, 36)).filter(n => Number.isInteger(n));
  }
  return st;
}
function pickFilter(S, st) {
  return { cats: st.k.map(n => L.CATS[n]), classes: st.c };
}
function pickList(S, st) {
  if (st.s.length) return st.s.map(n => S.series[n]).filter(Boolean);
  return L.filterSeries(S, pickFilter(S, st));
}
function pickLabel(S, st) {
  const parts = [];
  if (st.c.length) parts.push(st.c.map(c => L.CLASS_NAME[c]).join(', '));
  if (st.k.length) parts.push(st.k.map(n => L.CAT_SHORT[L.CATS[n]]).join(', '));
  if (st.s.length) parts.push(`${st.s.length} series`);
  return parts.join(' · ');
}
export function pickPanel(S, st, now = Date.now()) {
  const enc = encodePick(st);
  const sw = L.defaultWeek(S, now);
  const pool = L.sortSeries(L.filterSeries(S, pickFilter(S, st))).filter(s => L.entry(s, sw) || st.s.includes(S.series.indexOf(s)));
  // A select menu holds 25 options at most: keep the picked series, then fill with the rest.
  const picked = st.s.map(n => S.series[n]).filter(Boolean);
  const shown = [...picked, ...pool.filter(s => !picked.includes(s))].slice(0, 25);
  const label = pickLabel(S, st);
  const lines = [
    '**Pick what you race, then press a button.** You can tick several in each menu.',
    label ? `Picked: ${label}` : 'Nothing picked yet.',
  ];
  if (pool.length > 25) lines.push(`The series menu shows 25 of ${pool.length} racing this week. Pick a class or category to narrow it.`);
  const select = (id, placeholder, options, max) => ({ type: 1, components: [{
    type: 3, custom_id: `pk:${id}:${enc}`, placeholder, min_values: 0, max_values: Math.max(1, Math.min(max, options.length)),
    options: options.length ? options : [{ label: 'No series match', value: 'none' }], disabled: !options.length,
  }] });
  return {
    content: lines.join('\n'),
    components: [
      select('cls', 'Licence classes (any)', L.CLASSES.map(c => ({ label: L.CLASS_NAME[c], value: c, default: st.c.includes(c) })), 5),
      select('cat', 'Categories (any)', L.CATS.map((c, n) => ({ label: L.CAT_SHORT[c], value: String(n), default: st.k.includes(n) })), L.CATS.length),
      select('ser', 'Series (optional)', shown.map(s => {
        const n = S.series.indexOf(s);
        return { label: s.title.slice(0, 100), value: String(n), description: `${L.CAT_SHORT[s.cat]} · ${L.CLASS_NAME[s.cls]}`.slice(0, 100), default: st.s.includes(n) };
      }), PICK_MAX_SERIES),
      { type: 1, components: [
        { type: 2, style: 1, label: 'This week', custom_id: `pk:wk:${enc}` },
        { type: 2, style: 1, label: 'Next 3 hours', custom_id: `pk:nx:${enc}` },
        { type: 2, style: 1, label: 'Cards', custom_id: `pk:cd:${enc}` },
        { type: 2, style: 2, label: 'Clear', custom_id: 'pk:clr' },
      ] },
    ],
  };
}
export function cmdHelp(S) {
  return [
    '**Grid Guide commands**',
    '`/week` This week\'s tracks for a category or licence class. Add `image:True` for the overview card instead of text.',
    '`/next` Races starting soon, in your time zone.',
    '`/series` One series: this week\'s track, next start and all 12 weeks.',
    '`/track` Every series racing at a track this week.',
    '`/pick` Tick several licence classes, categories or series, then see this week, the next 3 hours or the cards.',
    '`/help` This list.',
    'Add `private:True` to most commands to see the answer just for yourself.',
    `Full schedule: <https://docgonzolabs.com/grid-guide/>`,
  ].join('\n');
}

export function cmdPick(S, i, now = Date.now()) {
  return pickPanel(S, { c: [], k: [], s: [] }, now);
}
// Returns { type, data, more } for a press or a menu change on the /pick panel.
export function pickComponent(S, i, now = Date.now()) {
  const [, kind, enc] = i.data.custom_id.split(':');
  const st = decodePick(enc);
  const values = i.data.values || [];
  if (kind === 'clr') return { type: 7, data: pickPanel(S, { c: [], k: [], s: [] }, now) };
  if (kind === 'cls' || kind === 'cat' || kind === 'ser') {
    if (kind === 'cls') st.c = L.CLASSES.filter(c => values.includes(c));
    if (kind === 'cat') st.k = values.map(Number).filter(n => n >= 0 && n < L.CATS.length).sort();
    if (kind === 'ser') st.s = values.filter(v => v !== 'none').map(Number).filter(n => S.series[n]).slice(0, PICK_MAX_SERIES);
    // Drop picked series that no longer fit the classes and categories.
    if (kind !== 'ser') {
      const ok = new Set(L.filterSeries(S, pickFilter(S, st)));
      st.s = st.s.filter(n => ok.has(S.series[n]));
    }
    return { type: 7, data: pickPanel(S, st, now) };
  }
  const list = pickList(S, st);
  if (!st.c.length && !st.k.length && !st.s.length) {
    return { type: 4, data: { content: 'Pick at least one licence class, category or series first.', flags: EPHEMERAL } };
  }
  if (!list.length) return { type: 4, data: { content: 'No series match those picks.', flags: EPHEMERAL } };
  const msgs = kind === 'nx'
    ? nextFor(S, list, 3, pickLabel(S, st), now)
    : L.overview(S, L.defaultWeek(S, now), list, 'discord', { showOff: true });
  return { type: 4, data: { content: msgs[0], allowed_mentions: { parse: [] } }, more: msgs.slice(1) };
}

// The Cards button on /pick: card images for the picked classes and categories (or the picked series' own).
export function pickCards(S, i, cards, now = Date.now()) {
  const st = decodePick(i.data.custom_id.split(':')[2]);
  if (!st.c.length && !st.k.length && !st.s.length) {
    return { type: 4, data: { content: 'Pick at least one licence class, category or series first.', flags: EPHEMERAL } };
  }
  const picked = st.s.map(n => S.series[n]).filter(Boolean);
  const cats = picked.length ? [...new Set(picked.map(s => s.cat))] : st.k.map(n => L.CATS[n]);
  const classes = picked.length ? [...new Set(picked.map(s => s.cls))] : st.c;
  const msg = cardMessage(S, cards, L.defaultWeek(S, now), cats, classes);
  if (msg) return { type: 4, data: msg };
  return { type: 4, data: { content: "There's no card image for those picks. The cards cover Sports Car A to C, Formula B to D and Oval Rookie to C. Try This week for text.", flags: EPHEMERAL } };
}

const HANDLERS = { week: cmdWeek, next: cmdNext, series: cmdSeries, track: cmdTrack };

// ---------- Worker entry ----------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET') {
      if (url.pathname === '/text/next') return textNext(await getSeason(env), url);
      if (url.pathname === '/setup') return setup(env, url);
      return new Response('Grid Guide bot is running.', { headers: { 'content-type': 'text/plain' } });
    }
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const body = await request.text();
    if (!(await verify(request, body, env.DISCORD_PUBLIC_KEY))) return new Response('Bad signature', { status: 401 });
    const i = JSON.parse(body);
    if (i.type === 1) {
      // PING. Discord sends one, signed, when the Interactions Endpoint URL is saved,
      // so this is a safe moment to register the slash commands without a setup key.
      if (env.DISCORD_BOT_TOKEN) ctx.waitUntil(register(env, i.application_id).catch(() => {}));
      return Response.json({ type: 1 });
    }
    const S = await getSeason(env);
    if (i.type === 4) return Response.json(autocomplete(S, i));
    if (i.type === 3 && String(i.data?.custom_id || '').startsWith('pk:cd:')) {
      return Response.json(pickCards(S, i, await getCards(env, S)));
    }
    if (i.type === 3 && String(i.data?.custom_id || '').startsWith('pk:')) {
      const r = pickComponent(S, i);
      if (r.more && r.more.length) ctx.waitUntil(followups(env, i, r.more, 0));
      return Response.json({ type: r.type, data: r.data });
    }
    if (i.type === 2) {
      if (i.data.name === 'week' && opt(i, 'image')) {
        const cat = L.catFrom(opt(i, 'category')), cls = opt(i, 'class');
        const sw = Math.min(Math.max(opt(i, 'week') || L.defaultWeek(S, Date.now()), 1), S.weeks);
        const msg = cardMessage(S, await getCards(env, S), sw, cat ? [cat] : [], cls ? [cls] : []);
        const flags = opt(i, 'private') ? EPHEMERAL : 0;
        if (msg) return Response.json({ type: 4, data: { ...msg, flags } });
        const msgs = cmdWeek(S, i);
        msgs[0] = NO_CARD + '\n' + msgs[0];
        if (msgs.length > 1) ctx.waitUntil(followups(env, i, msgs.slice(1), flags));
        return Response.json({ type: 4, data: { content: msgs[0], flags, allowed_mentions: { parse: [] } } });
      }
      if (i.data.name === 'help') return Response.json({ type: 4, data: { content: cmdHelp(S), flags: EPHEMERAL } });
      if (i.data.name === 'pick') return Response.json({ type: 4, data: { ...cmdPick(S, i), flags: EPHEMERAL } });
      const h = HANDLERS[i.data.name];
      if (!h) return Response.json({ type: 4, data: { content: 'Unknown command.', flags: EPHEMERAL } });
      const msgs = h(S, i);
      const flags = opt(i, 'private') ? EPHEMERAL : 0;
      if (msgs.length > 1) ctx.waitUntil(followups(env, i, msgs.slice(1), flags));
      return Response.json({ type: 4, data: { content: msgs[0], flags, allowed_mentions: { parse: [] } } });
    }
    return new Response('Unhandled', { status: 400 });
  },

  // Cron: post the new week's overview to a channel webhook (set WEBHOOK_URL as a secret).
  async scheduled(event, env, ctx) {
    if (!env.WEBHOOK_URL) return;
    const S = await getSeason(env);
    const sw = L.weekAt(S, Date.now() + 3600000);
    if (sw < 1 || sw > S.weeks) return;
    const cats = (env.POST_CATEGORIES || '').split(',').map(L.catFrom).filter(Boolean);
    const classes = (env.POST_CLASSES || '').toUpperCase().split(',').filter(c => L.CLASSES.includes(c));
    const ids = (env.POST_SERIES || '').split(',').map(s => s.trim()).filter(Boolean);
    const list = L.filterSeries(S, { cats, classes, ids });
    const msgs = L.overview(S, sw, list, 'discord', { showOff: false });
    ctx.waitUntil((async () => {
      for (const m of msgs) {
        await fetch(env.WEBHOOK_URL, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ content: m, allowed_mentions: { parse: [] } }) });
      }
    })());
  },
};

async function followups(env, i, msgs, flags) {
  for (const m of msgs) {
    await fetch(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ content: m, flags, allowed_mentions: { parse: [] } }),
    });
  }
}

export function textNext(S, url, now = Date.now()) {
  const ids = (url.searchParams.get('series') || '').split(',').filter(Boolean);
  let tz = url.searchParams.get('tz') || 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = 'UTC'; }
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const minFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, minute: '2-digit' });
  const lines = ids.map(id => S.series.find(s => s.id === id)).filter(Boolean).map(s => {
    const w = L.entry(s, L.weekAt(S, now)), n = L.nextStart(S, s, now);
    const mins = n ? Math.round((n - now) / 60000) : null;
    if (w && L.hourUnknown(s)) return `${s.name}: ${w.circuit} ${w.duration}, every 2 h at :${minFmt.format(Date.UTC(2026, 0, 1, 0, s.cadence.offset % 60)).padStart(2, '0')}`;
    return `${s.name}: ${w ? `${w.circuit} ${w.duration}` : 'off'}${n ? `, next ${mins < 60 ? `in ${mins} min` : fmt.format(n)}` : ''}`;
  });
  return new Response(lines.join('\n') || 'Add ?series=<id>', {
    headers: { 'content-type': 'text/plain;charset=UTF-8', 'access-control-allow-origin': '*', 'cache-control': 'max-age=30' },
  });
}

// Registers the slash commands. Runs by itself when Discord checks the
// Interactions Endpoint URL (see PING above), so only DISCORD_PUBLIC_KEY and
// DISCORD_BOT_TOKEN are needed. /setup?key=<SETUP_KEY> re-runs it by hand.
async function register(env, appId) {
  return fetch(`https://discord.com/api/v10/applications/${env.DISCORD_APP_ID || appId}/commands`, {
    method: 'PUT',
    headers: { ...JSON_HEADERS, authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    body: JSON.stringify(COMMANDS),
  });
}

async function setup(env, url) {
  const key = url.searchParams.get('key') || '';
  if (!env.SETUP_KEY || key.length !== env.SETUP_KEY.length || key !== env.SETUP_KEY) return new Response('Not allowed', { status: 403 });
  if (!env.DISCORD_APP_ID || !env.DISCORD_BOT_TOKEN) return new Response('Add the DISCORD_APP_ID and DISCORD_BOT_TOKEN secrets first.', { status: 400 });
  const res = await register(env);
  const text = res.ok ? `Registered ${COMMANDS.length} commands: ${COMMANDS.map(c => '/' + c.name).join(', ')}. They can take a few minutes to show up in Discord.` : `Discord said ${res.status}: ${await res.text()}`;
  return new Response(text, { status: res.ok ? 200 : 502, headers: { 'content-type': 'text/plain' } });
}

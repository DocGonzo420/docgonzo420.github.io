// Grid Guide Discord bot as a Cloudflare Worker.
// Slash commands: /week, /next, /series, /track. Optional Tuesday post to a channel webhook.
// Also serves plain text at /text/next?series=<id>&tz=<IANA zone> for stream tools.
// It reads the same season file as docgonzolabs.com/grid-guide, so a new season needs no bot change.
import * as L from '../lib.js';
import { COMMANDS } from './commands.js';

const JSON_HEADERS = { 'content-type': 'application/json;charset=UTF-8' };
const EPHEMERAL = 64;
let cache = { at: 0, season: null };

async function getSeason(env) {
  if (cache.season && Date.now() - cache.at < 3600000) return cache.season;
  const base = (env.DATA_BASE || 'https://docgonzolabs.com/grid-guide/data/').replace(/\/?$/, '/');
  const idx = await (await fetch(base + 'seasons.json', { cf: { cacheTtl: 3600 } })).json();
  const meta = idx.seasons.find(s => s.id === idx.current);
  const season = L.prepare(await (await fetch(base + meta.file, { cf: { cacheTtl: 3600 } })).json());
  cache = { at: Date.now(), season };
  return season;
}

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
  const ups = L.upcoming(S, now, hours, list);
  const mins = L.minuteOnly(S, now, list);
  const label = [cat && L.CAT_SHORT[cat], cls && L.CLASS_NAME[cls]].filter(Boolean).join(' · ');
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
    if (i.type === 2) {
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

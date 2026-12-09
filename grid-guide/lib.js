// Grid Guide shared logic. Plain ES module with no DOM use, so the web pages,
// the OBS overlay and the Discord bot (Cloudflare Worker) all share it.

export const DAY = 86400000;
export const WEEK = 7 * DAY;

export const CATS = ['Sports Car', 'Formula Car', 'Oval', 'Dirt Oval', 'Dirt Road', 'Unranked'];
export const CAT_SHORT = {
  'Sports Car': 'Sports Car', 'Formula Car': 'Formula', 'Oval': 'Oval',
  'Dirt Oval': 'Dirt Oval', 'Dirt Road': 'Dirt Road', 'Unranked': 'Unranked',
};
export const CLASSES = ['R', 'D', 'C', 'B', 'A'];
export const CLASS_NAME = { R: 'Rookie', D: 'Class D', C: 'Class C', B: 'Class B', A: 'Class A' };
export const CLASS_COLOR = { R: '#e0322e', D: '#f28c28', C: '#e2bb12', B: '#2fa257', A: '#2a72d6' };
export const CLASS_EMOJI = { R: '🟥', D: '🟧', C: '🟨', B: '🟩', A: '🟦' };

// Accept loose words for categories (Discord options, URL params).
export function catFrom(word) {
  if (!word) return null;
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  const map = {
    sports: 'Sports Car', sportscar: 'Sports Car', road: 'Sports Car', gt: 'Sports Car', sc: 'Sports Car',
    formula: 'Formula Car', formulacar: 'Formula Car', open: 'Formula Car', openwheel: 'Formula Car',
    oval: 'Oval', dirtoval: 'Dirt Oval', dirt: 'Dirt Oval', dirtroad: 'Dirt Road', rallycross: 'Dirt Road',
    unranked: 'Unranked',
  };
  return map[w] || CATS.find(c => c.toLowerCase().replace(/[^a-z]/g, '') === w) || null;
}

export function prepare(season) {
  season.t1 = Date.parse(season.week1 + 'T00:00:00Z');
  for (const s of season.series) {
    s.catShort = CAT_SHORT[s.cat] || s.cat;
    s.name = s.title.replace(/ \(Fixed\)$/, '');
  }
  return season;
}

// Season week number for a moment (weeks roll over Tuesday 00:00 GMT).
export function weekAt(season, t) {
  return Math.floor((+t - season.t1) / WEEK) + 1;
}
export function weekStart(season, sw) { return new Date(season.t1 + (sw - 1) * WEEK); }
export function weekEnd(season, sw) { return new Date(season.t1 + sw * WEEK - 1); }

// The week the site should open on: the live week, Week 1 before the season,
// or the last week after it.
export function defaultWeek(season, now = Date.now()) {
  const w = weekAt(season, now);
  return Math.min(Math.max(w, 1), season.weeks);
}

export function entries(s, sw) { return s.weeks.filter(w => w.sw === sw); }
export function entry(s, sw) { return s.weeks.find(w => w.sw === sw) || null; }
export function nextEntry(s, sw) { return s.weeks.find(w => w.sw > sw) || null; }

export function trackText(w, sep = ' · ') {
  if (!w) return '';
  return w.config ? `${w.circuit}${sep}${w.config}` : w.circuit;
}

// Short date like "Dec 15" in GMT (week boundaries are GMT).
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(d) { d = new Date(d); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; }
export function weekLabel(season, sw) {
  return `${shortDate(weekStart(season, sw))} – ${shortDate(weekEnd(season, sw))}`;
}

// Most "every 2 hours" series list only the minute, not whether they start
// on even or odd GMT hours. Those have cadence.hour === false and get no exact
// start times anywhere; pages show the minute and "every 2 hours" instead.
export function hourUnknown(s) { return s.cadence?.type === 'interval' && s.cadence.hour === false; }
export function minuteMark(min) { return ':' + String(((min % 60) + 60) % 60).padStart(2, '0'); }

// Series in `list` that race this week but have no known start hour.
export function minuteOnly(season, from = Date.now(), list = season.series) {
  const sw = weekAt(season, from), m = new Date(+from).getUTCMinutes();
  return list.filter(hourUnknown).map(s => ({ s, w: entry(s, sw) })).filter(x => x.w)
    .sort((a, b) => ((a.s.cadence.offset - m + 60) % 60) - ((b.s.cadence.offset - m + 60) % 60) || a.s.name.localeCompare(b.s.name));
}

// Session start times for one series between two moments. Only weeks that
// have a race entry count, so off weeks and biweekly series come out right.
export function startsBetween(season, s, from, to, limit = 500) {
  const out = [];
  const c = s.cadence;
  if (!c || hourUnknown(s)) return out;
  from = +from; to = +to;
  if (c.type === 'interval') {
    const step = c.every * 60000, off = c.offset * 60000;
    let t = Math.ceil((from - off) / step) * step + off;
    for (; t <= to && out.length < limit; t += step) {
      if (entry(s, weekAt(season, t))) out.push(t);
    }
  } else if (c.type === 'slots') {
    for (let sw = weekAt(season, from); sw <= weekAt(season, to); sw++) {
      if (!entry(s, sw)) continue;
      const ws = +weekStart(season, sw);
      for (const [day, hour] of c.slots) {
        const t = ws + ((day - 1 + 7) % 7) * DAY + hour * 3600000; // weekStart is Tuesday
        if (t >= from && t <= to) out.push(t);
      }
    }
    out.sort((a, b) => a - b);
  }
  return out;
}

export function nextStart(season, s, from = Date.now()) {
  const sw = weekAt(season, from);
  const n = startsBetween(season, s, from, +weekEnd(season, Math.max(sw, 1) + 1), 1);
  return n.length ? n[0] : null;
}

// Every session starting in the next `hours`, soonest first.
export function upcoming(season, from = Date.now(), hours = 1, list = season.series) {
  const to = +from + hours * 3600000, out = [];
  for (const s of list) {
    for (const t of startsBetween(season, s, from, to)) {
      out.push({ s, t, w: entry(s, weekAt(season, t)) });
    }
  }
  return out.sort((a, b) => a.t - b.t || a.s.name.localeCompare(b.s.name));
}

export function filterSeries(season, { cats, classes, ids, q } = {}) {
  let list = season.series;
  if (cats && cats.length) list = list.filter(s => cats.includes(s.cat));
  if (classes && classes.length) list = list.filter(s => classes.includes(s.cls));
  if (ids && ids.length) list = list.filter(s => ids.includes(s.id));
  if (q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    list = list.filter(s => {
      const hay = (s.title + ' ' + s.cars + ' ' + s.weeks.map(w => w.circuit).join(' ')).toLowerCase();
      return words.every(w => hay.includes(w));
    });
  }
  return list;
}

export function sortSeries(list) {
  return [...list].sort((a, b) =>
    CATS.indexOf(a.cat) - CATS.indexOf(b.cat) ||
    CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) ||
    a.name.localeCompare(b.name));
}

// Group into [{cat, cls, rows:[{s, w(entries)}]}] for one week.
export function weekGroups(season, sw, list) {
  const groups = [];
  for (const s of sortSeries(list)) {
    let g = groups[groups.length - 1];
    if (!g || g.cat !== s.cat || g.cls !== s.cls) groups.push(g = { cat: s.cat, cls: s.cls, rows: [] });
    g.rows.push({ s, w: entries(s, sw), next: nextEntry(s, sw) });
  }
  return groups;
}

function hhmm(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }
export function cadenceText(s) {
  const c = s.cadence;
  if (!c) return s.schedule;
  if (hourUnknown(s)) return `Every 2 hours at ${minuteMark(c.offset)} past (GMT). The schedule doesn't say which hours.`;
  if (c.type === 'interval') return `${s.label}, first at ${hhmm(c.offset)} GMT`;
  return s.label;
}

// ---------- Text overviews ----------
// style: 'discord' (Discord markdown), 'reddit' (Markdown tables), 'plain'.
export function overview(season, sw, list, style = 'discord', opts = {}) {
  const head = `${season.season} · Week ${sw} (${weekLabel(season, sw)})`;
  const groups = weekGroups(season, sw, list);
  const showOff = opts.showOff !== false;
  const lines = [];
  if (style === 'reddit') {
    lines.push(`## ${head}`, '');
    let cat = null;
    for (const g of groups) {
      const rows = g.rows.filter(r => r.w.length || showOff);
      if (!rows.length) continue;
      if (g.cat !== cat) {
        cat = g.cat;
        lines.push(`### ${g.cat}`, '', '| Class | Series | Track | Length |', '|:-:|---|---|---|');
      }
      for (const r of rows) {
        if (!r.w.length) { lines.push(`| ${g.cls} | ${r.s.title} | *Off this week* | |`); continue; }
        for (const w of r.w) lines.push(`| ${g.cls} | ${r.s.title} | ${trackText(w, ' - ')}${w.rain ? ' (rain possible)' : ''} | ${w.duration} |`);
      }
      const nextG = groups[groups.indexOf(g) + 1];
      if (!nextG || nextG.cat !== cat) lines.push('');
    }
    lines.push(`^(${season.status === 'preliminary' ? 'Preliminary schedule. ' : ''}Times and tracks from iRacing's schedule PDF.)`);
    return [lines.join('\n')];
  }
  if (style === 'plain') {
    lines.push(head.toUpperCase(), '');
    for (const g of groups) {
      const rows = g.rows.filter(r => r.w.length || showOff);
      if (!rows.length) continue;
      lines.push(`${g.cat.toUpperCase()} · ${CLASS_NAME[g.cls]}`);
      for (const r of rows) {
        if (!r.w.length) { lines.push(`  ${r.s.title}: off this week`); continue; }
        for (const w of r.w) lines.push(`  ${r.s.title}: ${trackText(w, ' - ')}, ${w.duration}${w.rain ? ', rain possible' : ''}`);
      }
      lines.push('');
    }
    return [lines.join('\n').trim()];
  }
  // Discord: keep each message under 2000 characters, breaking between groups.
  const blocks = [];
  for (const g of groups) {
    const rows = g.rows.filter(r => r.w.length || showOff);
    if (!rows.length) continue;
    const b = [`${CLASS_EMOJI[g.cls]} **${CAT_SHORT[g.cat]} · ${CLASS_NAME[g.cls]}**`];
    for (const r of rows) {
      if (!r.w.length) { b.push(`> ${r.s.title} · *off this week*`); continue; }
      for (const w of r.w) b.push(`> **${r.s.title}** · ${trackText(w)} · ${w.duration}${w.rain ? ' · 🌧️' : ''}`);
    }
    blocks.push(b.join('\n'));
  }
  return chunk(`# ${head}`, blocks, opts.limit || 1900);
}

export function chunk(head, blocks, limit = 1900) {
  const msgs = []; let cur = head;
  for (const b of blocks) {
    if ((cur + '\n\n' + b).length > limit) {
      if (cur) msgs.push(cur);
      cur = b.length > limit ? b.slice(0, limit - 1) + '…' : b;
    } else cur = cur ? cur + '\n\n' + b : b;
  }
  if (cur) msgs.push(cur);
  return msgs;
}

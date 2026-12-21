// Built from grid-guide/bot/worker.js + grid-guide/lib.js. Paste this whole file into the Cloudflare dashboard editor.

// ../lib.js
var DAY = 864e5;
var WEEK = 7 * DAY;
var CATS = ["Sports Car", "Formula Car", "Oval", "Dirt Oval", "Dirt Road", "Unranked"];
var CAT_SHORT = {
  "Sports Car": "Sports Car",
  "Formula Car": "Formula",
  "Oval": "Oval",
  "Dirt Oval": "Dirt Oval",
  "Dirt Road": "Dirt Road",
  "Unranked": "Unranked"
};
var CLASSES = ["R", "D", "C", "B", "A"];
var CLASS_NAME = { R: "Rookie", D: "Class D", C: "Class C", B: "Class B", A: "Class A" };
var CLASS_EMOJI = { R: "\u{1F7E5}", D: "\u{1F7E7}", C: "\u{1F7E8}", B: "\u{1F7E9}", A: "\u{1F7E6}" };
function catFrom(word) {
  if (!word) return null;
  const w = String(word).toLowerCase().replace(/[^a-z]/g, "");
  const map = {
    sports: "Sports Car",
    sportscar: "Sports Car",
    road: "Sports Car",
    gt: "Sports Car",
    sc: "Sports Car",
    formula: "Formula Car",
    formulacar: "Formula Car",
    open: "Formula Car",
    openwheel: "Formula Car",
    oval: "Oval",
    dirtoval: "Dirt Oval",
    dirt: "Dirt Oval",
    dirtroad: "Dirt Road",
    rallycross: "Dirt Road",
    unranked: "Unranked"
  };
  return map[w] || CATS.find((c) => c.toLowerCase().replace(/[^a-z]/g, "") === w) || null;
}
function prepare(season) {
  season.t1 = Date.parse(season.week1 + "T00:00:00Z");
  for (const s of season.series) {
    s.catShort = CAT_SHORT[s.cat] || s.cat;
    s.name = s.title.replace(/ \(Fixed\)$/, "");
  }
  return season;
}
function weekAt(season, t) {
  return Math.floor((+t - season.t1) / WEEK) + 1;
}
function weekStart(season, sw) {
  return new Date(season.t1 + (sw - 1) * WEEK);
}
function weekEnd(season, sw) {
  return new Date(season.t1 + sw * WEEK - 1);
}
function defaultWeek(season, now = Date.now()) {
  const w = weekAt(season, now);
  return Math.min(Math.max(w, 1), season.weeks);
}
function entries(s, sw) {
  return s.weeks.filter((w) => w.sw === sw);
}
function entry(s, sw) {
  return s.weeks.find((w) => w.sw === sw) || null;
}
function nextEntry(s, sw) {
  return s.weeks.find((w) => w.sw > sw) || null;
}
function trackText(w, sep = " \xB7 ") {
  if (!w) return "";
  return w.config ? `${w.circuit}${sep}${w.config}` : w.circuit;
}
var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(d) {
  d = new Date(d);
  return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
function weekLabel(season, sw) {
  return `${shortDate(weekStart(season, sw))} \u2013 ${shortDate(weekEnd(season, sw))}`;
}
function hourUnknown(s) {
  return s.cadence?.type === "interval" && s.cadence.hour === false;
}
function minuteMark(min) {
  return ":" + String((min % 60 + 60) % 60).padStart(2, "0");
}
function minuteOnly(season, from = Date.now(), list = season.series) {
  const sw = weekAt(season, from), m = (/* @__PURE__ */ new Date(+from)).getUTCMinutes();
  return list.filter(hourUnknown).map((s) => ({ s, w: entry(s, sw) })).filter((x) => x.w).sort((a, b) => (a.s.cadence.offset - m + 60) % 60 - (b.s.cadence.offset - m + 60) % 60 || a.s.name.localeCompare(b.s.name));
}
function startsBetween(season, s, from, to, limit = 500) {
  const out = [];
  const c = s.cadence;
  if (!c || hourUnknown(s)) return out;
  from = +from;
  to = +to;
  if (c.type === "interval") {
    const step = c.every * 6e4, off = c.offset * 6e4;
    let t = Math.ceil((from - off) / step) * step + off;
    for (; t <= to && out.length < limit; t += step) {
      if (entry(s, weekAt(season, t))) out.push(t);
    }
  } else if (c.type === "slots") {
    for (let sw = weekAt(season, from); sw <= weekAt(season, to); sw++) {
      if (!entry(s, sw)) continue;
      const ws = +weekStart(season, sw);
      for (const [day, hour] of c.slots) {
        const t = ws + (day - 1 + 7) % 7 * DAY + hour * 36e5;
        if (t >= from && t <= to) out.push(t);
      }
    }
    out.sort((a, b) => a - b);
  }
  return out;
}
function nextStart(season, s, from = Date.now()) {
  const sw = weekAt(season, from);
  const n = startsBetween(season, s, from, +weekEnd(season, Math.max(sw, 1) + 1), 1);
  return n.length ? n[0] : null;
}
function upcoming(season, from = Date.now(), hours = 1, list = season.series) {
  const to = +from + hours * 36e5, out = [];
  for (const s of list) {
    for (const t of startsBetween(season, s, from, to)) {
      out.push({ s, t, w: entry(s, weekAt(season, t)) });
    }
  }
  return out.sort((a, b) => a.t - b.t || a.s.name.localeCompare(b.s.name));
}
function filterSeries(season, { cats, classes, ids, q } = {}) {
  let list = season.series;
  if (cats && cats.length) list = list.filter((s) => cats.includes(s.cat));
  if (classes && classes.length) list = list.filter((s) => classes.includes(s.cls));
  if (ids && ids.length) list = list.filter((s) => ids.includes(s.id));
  if (q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    list = list.filter((s) => {
      const hay = (s.title + " " + s.cars + " " + s.weeks.map((w) => w.circuit).join(" ")).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }
  return list;
}
function sortSeries(list) {
  return [...list].sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) || a.name.localeCompare(b.name));
}
function weekGroups(season, sw, list) {
  const groups = [];
  for (const s of sortSeries(list)) {
    let g = groups[groups.length - 1];
    if (!g || g.cat !== s.cat || g.cls !== s.cls) groups.push(g = { cat: s.cat, cls: s.cls, rows: [] });
    g.rows.push({ s, w: entries(s, sw), next: nextEntry(s, sw) });
  }
  return groups;
}
function hhmm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
function cadenceText(s) {
  const c = s.cadence;
  if (!c) return s.schedule;
  if (hourUnknown(s)) return `Every 2 hours at ${minuteMark(c.offset)} past (GMT). The schedule doesn't say which hours.`;
  if (c.type === "interval") return `${s.label}, first at ${hhmm(c.offset)} GMT`;
  return s.label;
}
function overview(season, sw, list, style = "discord", opts = {}) {
  const head = `${season.season} \xB7 Week ${sw} (${weekLabel(season, sw)})`;
  const groups = weekGroups(season, sw, list);
  const showOff = opts.showOff !== false;
  const lines = [];
  if (style === "reddit") {
    lines.push(`## ${head}`, "");
    let cat = null;
    for (const g of groups) {
      const rows = g.rows.filter((r) => r.w.length || showOff);
      if (!rows.length) continue;
      if (g.cat !== cat) {
        cat = g.cat;
        lines.push(`### ${g.cat}`, "", "| Class | Series | Track | Length |", "|:-:|---|---|---|");
      }
      for (const r of rows) {
        if (!r.w.length) {
          lines.push(`| ${g.cls} | ${r.s.title} | *Off this week* | |`);
          continue;
        }
        for (const w of r.w) lines.push(`| ${g.cls} | ${r.s.title} | ${trackText(w, " - ")}${w.rain ? " (rain possible)" : ""} | ${w.duration} |`);
      }
      const nextG = groups[groups.indexOf(g) + 1];
      if (!nextG || nextG.cat !== cat) lines.push("");
    }
    lines.push(`^(${season.status === "preliminary" ? "Preliminary schedule. " : ""}Times and tracks from iRacing's schedule PDF.)`);
    return [lines.join("\n")];
  }
  if (style === "plain") {
    lines.push(head.toUpperCase(), "");
    for (const g of groups) {
      const rows = g.rows.filter((r) => r.w.length || showOff);
      if (!rows.length) continue;
      lines.push(`${g.cat.toUpperCase()} \xB7 ${CLASS_NAME[g.cls]}`);
      for (const r of rows) {
        if (!r.w.length) {
          lines.push(`  ${r.s.title}: off this week`);
          continue;
        }
        for (const w of r.w) lines.push(`  ${r.s.title}: ${trackText(w, " - ")}, ${w.duration}${w.rain ? ", rain possible" : ""}`);
      }
      lines.push("");
    }
    return [lines.join("\n").trim()];
  }
  const blocks = [];
  for (const g of groups) {
    const rows = g.rows.filter((r) => r.w.length || showOff);
    if (!rows.length) continue;
    const b = [`${CLASS_EMOJI[g.cls]} **${CAT_SHORT[g.cat]} \xB7 ${CLASS_NAME[g.cls]}**`];
    for (const r of rows) {
      if (!r.w.length) {
        b.push(`> ${r.s.title} \xB7 *off this week*`);
        continue;
      }
      for (const w of r.w) b.push(`> **${r.s.title}** \xB7 ${trackText(w)} \xB7 ${w.duration}${w.rain ? " \xB7 \u{1F327}\uFE0F" : ""}`);
    }
    blocks.push(b.join("\n"));
  }
  return chunk(`# ${head}`, blocks, opts.limit || 1900);
}
function chunk(head, blocks, limit = 1900) {
  const msgs = [];
  let cur = head;
  for (const b of blocks) {
    if ((cur + "\n\n" + b).length > limit) {
      if (cur) msgs.push(cur);
      cur = b.length > limit ? b.slice(0, limit - 1) + "\u2026" : b;
    } else cur = cur ? cur + "\n\n" + b : b;
  }
  if (cur) msgs.push(cur);
  return msgs;
}

// commands.js
var category = {
  name: "category",
  description: "Category",
  type: 3,
  required: false,
  choices: [
    { name: "Sports Car", value: "sportscar" },
    { name: "Formula", value: "formula" },
    { name: "Oval", value: "oval" },
    { name: "Dirt Oval", value: "dirtoval" },
    { name: "Dirt Road", value: "dirtroad" },
    { name: "Unranked", value: "unranked" }
  ]
};
var cls = {
  name: "class",
  description: "License class",
  type: 3,
  required: false,
  choices: ["R", "D", "C", "B", "A"].map((c) => ({ name: c === "R" ? "Rookie" : `Class ${c}`, value: c }))
};
var week = { name: "week", description: "Season week (1 to 12). Defaults to this week.", type: 4, required: false, min_value: 1, max_value: 13 };
var priv = { name: "private", description: "Only you see the answer", type: 5, required: false };
var COMMANDS = [
  { name: "week", description: "This week's tracks for a category or class", options: [
    category,
    cls,
    week,
    { name: "image", description: "Show the overview card images instead of text", type: 5, required: false },
    priv
  ] },
  { name: "next", description: "Races starting soon, in your time zone", options: [
    category,
    cls,
    { name: "hours", description: "How far ahead (1 to 6 hours)", type: 4, required: false, min_value: 1, max_value: 6 },
    priv
  ] },
  { name: "series", description: "One series: track this week, next start and full schedule", options: [
    { name: "name", description: "Series name", type: 3, required: true, autocomplete: true },
    priv
  ] },
  { name: "track", description: "Which series race at a track this week", options: [
    { name: "name", description: "Track name", type: 3, required: true, autocomplete: true },
    week,
    priv
  ] },
  { name: "pick", description: "Tick several licence classes, categories or series, then see this week or what races soon" },
  { name: "help", description: "List the Grid Guide commands (only you see it)" }
];

// worker.js
var JSON_HEADERS = { "content-type": "application/json;charset=UTF-8" };
var EPHEMERAL = 64;
var cache = { at: 0, season: null, cards: void 0 };
var dataBase = (env) => (env.DATA_BASE || "https://docgonzolabs.com/grid-guide/data/").replace(/\/?$/, "/");
async function getSeason(env) {
  if (cache.season && Date.now() - cache.at < 36e5) return cache.season;
  const base = dataBase(env);
  const idx = await (await fetch(base + "seasons.json", { cf: { cacheTtl: 3600 } })).json();
  const meta = idx.seasons.find((s) => s.id === idx.current);
  const season = prepare(await (await fetch(base + meta.file, { cf: { cacheTtl: 3600 } })).json());
  season.id = meta.id;
  cache = { at: Date.now(), season, cards: void 0 };
  return season;
}
async function getCards(env, S) {
  if (cache.cards !== void 0) return cache.cards;
  const url = new URL(`../cards/${S.id}/`, dataBase(env)).href;
  try {
    const r = await fetch(url + "index.json", { cf: { cacheTtl: 3600 } });
    cache.cards = r.ok ? { ...await r.json(), base: url } : null;
  } catch {
    cache.cards = null;
  }
  return cache.cards;
}
var CARD_COLOR = { gt_1of2: 14721600, gt_2of2: 14721600, formula: 3134438, oval: 14826030 };
function cardMessage(S, cards, sw, cats = [], classes = []) {
  const files = cards && cards.weeks[String(sw)];
  if (!files) return null;
  const pick = cards.cards.filter((c) => files[c.key] && (!cats.length || c.cats.some((x) => cats.includes(x))) && (!classes.length || c.classes.some((x) => classes.includes(x))));
  if (!pick.length) return null;
  return {
    content: `**${S.season} \xB7 Week ${sw}** (${weekLabel(S, sw)}) \xB7 start times in GMT`,
    embeds: pick.slice(0, 10).map((c) => ({ title: c.title, color: CARD_COLOR[c.key] || 8947848, image: { url: cards.base + files[c.key] } })),
    allowed_mentions: { parse: [] }
  };
}
var NO_CARD = "There's no card image for that yet, so here it is as text.";
function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
async function verify(request, body, publicKey) {
  const sig = request.headers.get("x-signature-ed25519");
  const ts2 = request.headers.get("x-signature-timestamp");
  if (!sig || !ts2 || !publicKey) return false;
  try {
    const key = await crypto.subtle.importKey("raw", hexToBytes(publicKey), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, hexToBytes(sig), new TextEncoder().encode(ts2 + body));
  } catch {
    return false;
  }
}
var opt = (i, name) => (i.data.options || []).find((o) => o.name === name)?.value;
var ts = (t, f = "t") => `<t:${Math.floor(t / 1e3)}:${f}>`;
function cmdWeek(S, i, now = Date.now()) {
  const cat = catFrom(opt(i, "category"));
  const cls2 = opt(i, "class");
  const sw = Math.min(Math.max(opt(i, "week") || defaultWeek(S, now), 1), S.weeks);
  const list = filterSeries(S, { cats: cat ? [cat] : [], classes: cls2 ? [cls2] : [] });
  if (!list.length) return ["No series match that."];
  if (!cat && !cls2) {
    const counts = CATS.map((c) => `${CAT_SHORT[c]}: ${S.series.filter((s) => s.cat === c && entry(s, sw)).length}`).join(" \xB7 ");
    return [`**${S.season} \xB7 Week ${sw}** (${weekLabel(S, sw)})
Series racing: ${counts}
Pick a category or class to see tracks, for example \`/week category:Oval\`. Full list: https://docgonzolabs.com/grid-guide/?w=${sw}`];
  }
  return overview(S, sw, list, "discord", { showOff: false });
}
function cmdNext(S, i, now = Date.now()) {
  const cat = catFrom(opt(i, "category"));
  const cls2 = opt(i, "class");
  const hours = Math.min(Math.max(opt(i, "hours") || 1, 1), 6);
  const list = filterSeries(S, { cats: cat ? [cat] : [], classes: cls2 ? [cls2] : [] });
  const label = [cat && CAT_SHORT[cat], cls2 && CLASS_NAME[cls2]].filter(Boolean).join(" \xB7 ");
  return nextFor(S, list, hours, label, now);
}
function nextFor(S, list, hours, label, now) {
  const ups = upcoming(S, now, hours, list);
  const mins = minuteOnly(S, now, list);
  const minLines = mins.length ? [
    "",
    "**Every 2 hours, hour not listed** (the schedule gives only the minute, in GMT)",
    ...mins.map((u) => `${minuteMark(u.s.cadence.offset)} ${CLASS_EMOJI[u.s.cls]} **${u.s.title}** \xB7 ${trackText(u.w)} \xB7 ${u.w.duration}`)
  ] : [];
  if (!ups.length) {
    const n = upcoming(S, now, 24 * 8, list)[0];
    const head = `Nothing${label ? ` in ${label}` : ""} with a known start time starts in the next ${hours} hour${hours > 1 ? "s" : ""}.` + (n ? ` Next up: **${n.s.title}** ${ts(n.t, "F")} (${ts(n.t, "R")}).` : "");
    return minLines.length ? chunk(head, minLines, 1900).map((m) => m.replace(/\n\n/g, "\n")) : [head];
  }
  const lines = ups.map((u) => `${ts(u.t)} ${CLASS_EMOJI[u.s.cls]} **${u.s.title}** \xB7 ${trackText(u.w)} \xB7 ${u.w.duration}`);
  return chunk(`**Starting in the next ${hours} hour${hours > 1 ? "s" : ""}${label ? ` \xB7 ${label}` : ""}** (times show in your time zone)`, [...lines, ...minLines], 1900).map((m) => m.replace(/\n\n/g, "\n"));
}
function findSeries(S, q) {
  q = String(q || "").toLowerCase().trim();
  return S.series.find((s) => s.id === q) || S.series.find((s) => s.title.toLowerCase() === q) || filterSeries(S, { q }).find(Boolean) || null;
}
function cmdSeries(S, i, now = Date.now()) {
  const s = findSeries(S, opt(i, "name"));
  if (!s) return ["No series found by that name."];
  const sw = defaultWeek(S, now), w = entry(s, sw), nx = nextStart(S, s, now);
  const lines = [
    `${CLASS_EMOJI[s.cls]} **${s.title}** \xB7 ${s.catShort} \xB7 ${CLASS_NAME[s.cls]}`,
    `Cars: ${s.cars}`,
    `Races: ${cadenceText(s)}${nx ? ` \xB7 next ${ts(nx, "f")} (${ts(nx, "R")})` : ""}`,
    w ? `**Week ${sw}:** ${trackText(w)} \xB7 ${w.duration}${w.rain ? " \xB7 \u{1F327}\uFE0F rain possible" : ""}` : `**Week ${sw}:** off`,
    "",
    ...s.weeks.filter((x) => x.sw >= 1 && x.sw <= S.weeks).map((x) => `${x.sw === sw ? "\u25B6" : "\xB7"} W${x.sw} ${shortDate(x.date + "T00:00:00Z")}: ${trackText(x)} \xB7 ${x.duration}`),
    `<https://docgonzolabs.com/grid-guide/?ids=${s.id}&s=${s.id}>`
  ];
  return chunk("", [lines.join("\n")], 1990);
}
function cmdTrack(S, i, now = Date.now()) {
  const q = String(opt(i, "name") || "").toLowerCase().trim();
  const sw = Math.min(Math.max(opt(i, "week") || defaultWeek(S, now), 1), S.weeks);
  const hits = sortSeries(S.series).flatMap((s) => entries(s, sw).filter((w) => trackText(w).toLowerCase().includes(q)).map((w) => ({ s, w })));
  if (!q || !hits.length) return [`No series race at "${opt(i, "name")}" in Week ${sw}.`];
  return chunk(
    `**Week ${sw} at ${hits[0].w.circuit}**${hits.some((h) => h.w.circuit !== hits[0].w.circuit) ? " and similar" : ""}`,
    hits.map((h) => `${CLASS_EMOJI[h.s.cls]} **${h.s.title}** \xB7 ${trackText(h.w)} \xB7 ${h.w.duration}`),
    1900
  ).map((m) => m.replace(/\n\n/g, "\n"));
}
function autocomplete(S, i) {
  const focused = (i.data.options || []).find((o) => o.focused);
  const q = String(focused?.value || "").toLowerCase();
  let choices;
  if (i.data.name === "track") {
    const names = [...new Set(S.series.flatMap((s) => s.weeks.map((w) => w.circuit)))].sort();
    choices = names.filter((n) => n.toLowerCase().includes(q)).slice(0, 25).map((n) => ({ name: n.slice(0, 100), value: n.slice(0, 100) }));
  } else {
    choices = sortSeries(filterSeries(S, { q })).slice(0, 25).map((s) => ({ name: `${s.title} (${s.cls})`.slice(0, 100), value: s.id }));
  }
  return { type: 8, data: { choices } };
}
var PICK_MAX_SERIES = 10;
function encodePick(st) {
  return `c${st.c.join("")}|k${st.k.join("")}|s${st.s.map((n) => n.toString(36)).join(".")}`;
}
function decodePick(str = "") {
  const st = { c: [], k: [], s: [] };
  for (const part of str.split("|")) {
    const v = part.slice(1);
    if (part[0] === "c") st.c = [...v].filter((x) => CLASSES.includes(x));
    if (part[0] === "k") st.k = [...v].map(Number).filter((n) => n >= 0 && n < CATS.length);
    if (part[0] === "s" && v) st.s = v.split(".").map((x) => parseInt(x, 36)).filter((n) => Number.isInteger(n));
  }
  return st;
}
function pickFilter(S, st) {
  return { cats: st.k.map((n) => CATS[n]), classes: st.c };
}
function pickList(S, st) {
  if (st.s.length) return st.s.map((n) => S.series[n]).filter(Boolean);
  return filterSeries(S, pickFilter(S, st));
}
function pickLabel(S, st) {
  const parts = [];
  if (st.c.length) parts.push(st.c.map((c) => CLASS_NAME[c]).join(", "));
  if (st.k.length) parts.push(st.k.map((n) => CAT_SHORT[CATS[n]]).join(", "));
  if (st.s.length) parts.push(`${st.s.length} series`);
  return parts.join(" \xB7 ");
}
function pickPanel(S, st, now = Date.now()) {
  const enc = encodePick(st);
  const sw = defaultWeek(S, now);
  const pool = sortSeries(filterSeries(S, pickFilter(S, st))).filter((s) => entry(s, sw) || st.s.includes(S.series.indexOf(s)));
  const picked = st.s.map((n) => S.series[n]).filter(Boolean);
  const shown = [...picked, ...pool.filter((s) => !picked.includes(s))].slice(0, 25);
  const label = pickLabel(S, st);
  const lines = [
    "**Pick what you race, then press a button.** You can tick several in each menu.",
    label ? `Picked: ${label}` : "Nothing picked yet."
  ];
  if (pool.length > 25) lines.push(`The series menu shows 25 of ${pool.length} racing this week. Pick a class or category to narrow it.`);
  const select = (id, placeholder, options, max) => ({ type: 1, components: [{
    type: 3,
    custom_id: `pk:${id}:${enc}`,
    placeholder,
    min_values: 0,
    max_values: Math.max(1, Math.min(max, options.length)),
    options: options.length ? options : [{ label: "No series match", value: "none" }],
    disabled: !options.length
  }] });
  return {
    content: lines.join("\n"),
    components: [
      select("cls", "Licence classes (any)", CLASSES.map((c) => ({ label: CLASS_NAME[c], value: c, default: st.c.includes(c) })), 5),
      select("cat", "Categories (any)", CATS.map((c, n) => ({ label: CAT_SHORT[c], value: String(n), default: st.k.includes(n) })), CATS.length),
      select("ser", "Series (optional)", shown.map((s) => {
        const n = S.series.indexOf(s);
        return { label: s.title.slice(0, 100), value: String(n), description: `${CAT_SHORT[s.cat]} \xB7 ${CLASS_NAME[s.cls]}`.slice(0, 100), default: st.s.includes(n) };
      }), PICK_MAX_SERIES),
      { type: 1, components: [
        { type: 2, style: 1, label: "This week", custom_id: `pk:wk:${enc}` },
        { type: 2, style: 1, label: "Next 3 hours", custom_id: `pk:nx:${enc}` },
        { type: 2, style: 1, label: "Cards", custom_id: `pk:cd:${enc}` },
        { type: 2, style: 2, label: "Clear", custom_id: "pk:clr" }
      ] }
    ]
  };
}
function cmdHelp(S) {
  return [
    "**Grid Guide commands**",
    "`/week` This week's tracks for a category or licence class. Add `image:True` for the overview card instead of text.",
    "`/next` Races starting soon, in your time zone.",
    "`/series` One series: this week's track, next start and all 12 weeks.",
    "`/track` Every series racing at a track this week.",
    "`/pick` Tick several licence classes, categories or series, then see this week, the next 3 hours or the cards.",
    "`/help` This list.",
    "Add `private:True` to most commands to see the answer just for yourself.",
    `Full schedule: <https://docgonzolabs.com/grid-guide/>`
  ].join("\n");
}
function cmdPick(S, i, now = Date.now()) {
  return pickPanel(S, { c: [], k: [], s: [] }, now);
}
function pickComponent(S, i, now = Date.now()) {
  const [, kind, enc] = i.data.custom_id.split(":");
  const st = decodePick(enc);
  const values = i.data.values || [];
  if (kind === "clr") return { type: 7, data: pickPanel(S, { c: [], k: [], s: [] }, now) };
  if (kind === "cls" || kind === "cat" || kind === "ser") {
    if (kind === "cls") st.c = CLASSES.filter((c) => values.includes(c));
    if (kind === "cat") st.k = values.map(Number).filter((n) => n >= 0 && n < CATS.length).sort();
    if (kind === "ser") st.s = values.filter((v) => v !== "none").map(Number).filter((n) => S.series[n]).slice(0, PICK_MAX_SERIES);
    if (kind !== "ser") {
      const ok = new Set(filterSeries(S, pickFilter(S, st)));
      st.s = st.s.filter((n) => ok.has(S.series[n]));
    }
    return { type: 7, data: pickPanel(S, st, now) };
  }
  const list = pickList(S, st);
  if (!st.c.length && !st.k.length && !st.s.length) {
    return { type: 4, data: { content: "Pick at least one licence class, category or series first.", flags: EPHEMERAL } };
  }
  if (!list.length) return { type: 4, data: { content: "No series match those picks.", flags: EPHEMERAL } };
  const msgs = kind === "nx" ? nextFor(S, list, 3, pickLabel(S, st), now) : overview(S, defaultWeek(S, now), list, "discord", { showOff: true });
  return { type: 4, data: { content: msgs[0], allowed_mentions: { parse: [] } }, more: msgs.slice(1) };
}
function pickCards(S, i, cards, now = Date.now()) {
  const st = decodePick(i.data.custom_id.split(":")[2]);
  if (!st.c.length && !st.k.length && !st.s.length) {
    return { type: 4, data: { content: "Pick at least one licence class, category or series first.", flags: EPHEMERAL } };
  }
  const picked = st.s.map((n) => S.series[n]).filter(Boolean);
  const cats = picked.length ? [...new Set(picked.map((s) => s.cat))] : st.k.map((n) => CATS[n]);
  const classes = picked.length ? [...new Set(picked.map((s) => s.cls))] : st.c;
  const msg = cardMessage(S, cards, defaultWeek(S, now), cats, classes);
  if (msg) return { type: 4, data: msg };
  return { type: 4, data: { content: "There's no card image for those picks. The cards cover Sports Car A to C, Formula B to D and Oval Rookie to C. Try This week for text.", flags: EPHEMERAL } };
}
var HANDLERS = { week: cmdWeek, next: cmdNext, series: cmdSeries, track: cmdTrack };
var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      if (url.pathname === "/text/next") return textNext(await getSeason(env), url);
      if (url.pathname === "/setup") return setup(env, url);
      return new Response("Grid Guide bot is running.", { headers: { "content-type": "text/plain" } });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const body = await request.text();
    if (!await verify(request, body, env.DISCORD_PUBLIC_KEY)) return new Response("Bad signature", { status: 401 });
    const i = JSON.parse(body);
    if (i.type === 1) {
      if (env.DISCORD_BOT_TOKEN) ctx.waitUntil(register(env, i.application_id).catch(() => {
      }));
      return Response.json({ type: 1 });
    }
    const S = await getSeason(env);
    if (i.type === 4) return Response.json(autocomplete(S, i));
    if (i.type === 3 && String(i.data?.custom_id || "").startsWith("pk:cd:")) {
      return Response.json(pickCards(S, i, await getCards(env, S)));
    }
    if (i.type === 3 && String(i.data?.custom_id || "").startsWith("pk:")) {
      const r = pickComponent(S, i);
      if (r.more && r.more.length) ctx.waitUntil(followups(env, i, r.more, 0));
      return Response.json({ type: r.type, data: r.data });
    }
    if (i.type === 2) {
      if (i.data.name === "week" && opt(i, "image")) {
        const cat = catFrom(opt(i, "category")), cls2 = opt(i, "class");
        const sw = Math.min(Math.max(opt(i, "week") || defaultWeek(S, Date.now()), 1), S.weeks);
        const msg = cardMessage(S, await getCards(env, S), sw, cat ? [cat] : [], cls2 ? [cls2] : []);
        const flags2 = opt(i, "private") ? EPHEMERAL : 0;
        if (msg) return Response.json({ type: 4, data: { ...msg, flags: flags2 } });
        const msgs2 = cmdWeek(S, i);
        msgs2[0] = NO_CARD + "\n" + msgs2[0];
        if (msgs2.length > 1) ctx.waitUntil(followups(env, i, msgs2.slice(1), flags2));
        return Response.json({ type: 4, data: { content: msgs2[0], flags: flags2, allowed_mentions: { parse: [] } } });
      }
      if (i.data.name === "help") return Response.json({ type: 4, data: { content: cmdHelp(S), flags: EPHEMERAL } });
      if (i.data.name === "pick") return Response.json({ type: 4, data: { ...cmdPick(S, i), flags: EPHEMERAL } });
      const h = HANDLERS[i.data.name];
      if (!h) return Response.json({ type: 4, data: { content: "Unknown command.", flags: EPHEMERAL } });
      const msgs = h(S, i);
      const flags = opt(i, "private") ? EPHEMERAL : 0;
      if (msgs.length > 1) ctx.waitUntil(followups(env, i, msgs.slice(1), flags));
      return Response.json({ type: 4, data: { content: msgs[0], flags, allowed_mentions: { parse: [] } } });
    }
    return new Response("Unhandled", { status: 400 });
  },
  // Cron: post the new week's overview to a channel webhook (set WEBHOOK_URL as a secret).
  async scheduled(event, env, ctx) {
    if (!env.WEBHOOK_URL) return;
    const S = await getSeason(env);
    const sw = weekAt(S, Date.now() + 36e5);
    if (sw < 1 || sw > S.weeks) return;
    const cats = (env.POST_CATEGORIES || "").split(",").map(catFrom).filter(Boolean);
    const classes = (env.POST_CLASSES || "").toUpperCase().split(",").filter((c) => CLASSES.includes(c));
    const ids = (env.POST_SERIES || "").split(",").map((s) => s.trim()).filter(Boolean);
    const list = filterSeries(S, { cats, classes, ids });
    const msgs = overview(S, sw, list, "discord", { showOff: false });
    ctx.waitUntil((async () => {
      for (const m of msgs) {
        await fetch(env.WEBHOOK_URL, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ content: m, allowed_mentions: { parse: [] } }) });
      }
    })());
  }
};
async function followups(env, i, msgs, flags) {
  for (const m of msgs) {
    await fetch(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}`, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ content: m, flags, allowed_mentions: { parse: [] } })
    });
  }
}
function textNext(S, url, now = Date.now()) {
  const ids = (url.searchParams.get("series") || "").split(",").filter(Boolean);
  let tz = url.searchParams.get("tz") || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" });
  const minFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, minute: "2-digit" });
  const lines = ids.map((id) => S.series.find((s) => s.id === id)).filter(Boolean).map((s) => {
    const w = entry(s, weekAt(S, now)), n = nextStart(S, s, now);
    const mins = n ? Math.round((n - now) / 6e4) : null;
    if (w && hourUnknown(s)) return `${s.name}: ${w.circuit} ${w.duration}, every 2 h at :${minFmt.format(Date.UTC(2026, 0, 1, 0, s.cadence.offset % 60)).padStart(2, "0")}`;
    return `${s.name}: ${w ? `${w.circuit} ${w.duration}` : "off"}${n ? `, next ${mins < 60 ? `in ${mins} min` : fmt.format(n)}` : ""}`;
  });
  return new Response(lines.join("\n") || "Add ?series=<id>", {
    headers: { "content-type": "text/plain;charset=UTF-8", "access-control-allow-origin": "*", "cache-control": "max-age=30" }
  });
}
async function register(env, appId) {
  return fetch(`https://discord.com/api/v10/applications/${env.DISCORD_APP_ID || appId}/commands`, {
    method: "PUT",
    headers: { ...JSON_HEADERS, authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    body: JSON.stringify(COMMANDS)
  });
}
async function setup(env, url) {
  const key = url.searchParams.get("key") || "";
  if (!env.SETUP_KEY || key.length !== env.SETUP_KEY.length || key !== env.SETUP_KEY) return new Response("Not allowed", { status: 403 });
  if (!env.DISCORD_APP_ID || !env.DISCORD_BOT_TOKEN) return new Response("Add the DISCORD_APP_ID and DISCORD_BOT_TOKEN secrets first.", { status: 400 });
  const res = await register(env);
  const text = res.ok ? `Registered ${COMMANDS.length} commands: ${COMMANDS.map((c) => "/" + c.name).join(", ")}. They can take a few minutes to show up in Discord.` : `Discord said ${res.status}: ${await res.text()}`;
  return new Response(text, { status: res.ok ? 200 : 502, headers: { "content-type": "text/plain" } });
}
export {
  autocomplete,
  cardMessage,
  cmdHelp,
  cmdNext,
  cmdPick,
  cmdSeries,
  cmdTrack,
  cmdWeek,
  decodePick,
  worker_default as default,
  encodePick,
  findSeries,
  pickCards,
  pickComponent,
  pickPanel,
  textNext,
  verify
};

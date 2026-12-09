// Browser helpers shared by the Grid Guide pages.
import { prepare } from './lib.js';

export async function loadSeason(id) {
  const idx = await (await fetch(new URL('data/seasons.json', import.meta.url))).json();
  const pick = id || new URLSearchParams(location.search).get('season') || idx.current;
  const meta = idx.seasons.find(s => s.id === pick) || idx.seasons.find(s => s.id === idx.current);
  const season = await (await fetch(new URL('data/' + meta.file, import.meta.url))).json();
  season.id = meta.id;
  return prepare(season);
}

const KEY = 'gridguide.starred';
export function getStars() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
export function setStars(ids) { localStorage.setItem(KEY, JSON.stringify([...new Set(ids)])); }
export function toggleStar(id) {
  const s = new Set(getStars()); s.has(id) ? s.delete(id) : s.add(id); setStars([...s]); return s.has(id);
}

export const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
};

const tf = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const df = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
export const localTime = t => tf.format(t);
export const localDayTime = t => df.format(t);
export function sameLocalDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }
export function smartTime(t, now = Date.now()) { return sameLocalDay(t, now) ? localTime(t) : localDayTime(t); }

export function untilText(t, now = Date.now()) {
  const m = Math.round((t - now) / 60000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? `in ${h} h ${r} min` : `in ${h} h`;
  return `in ${Math.round(h / 24)} d`;
}

export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = el('div', { class: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800);
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { toast('Copy failed, select the text instead'); }
}

export function registerSW() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register(new URL('sw.js', import.meta.url)).catch(() => {});
  }
}

// The minute past the hour, in the viewer's time zone, for a GMT minute.
export function localMinute(min) {
  return ':' + new Intl.DateTimeFormat(undefined, { minute: '2-digit' }).format(Date.UTC(2026, 0, 1, 0, min % 60)).padStart(2, '0');
}

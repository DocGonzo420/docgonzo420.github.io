// Week + filter controls shared by the Text and Cards pages.
import * as L from './lib.js';
import { el, getStars } from './ui.js';

export function filterBar(S, box, onChange) {
  const state = { sw: L.defaultWeek(S), cats: [], classes: [], mine: false };
  const fire = () => onChange(state, L.filterSeries(S, { cats: state.cats, classes: state.classes, ids: state.mine ? getStars() : null }));
  const lbl = el('div', { class: 'lbl' });
  const prev = el('button', { 'aria-label': 'Previous week', onclick: () => { state.sw--; upd(); } }, '‹');
  const next = el('button', { 'aria-label': 'Next week', onclick: () => { state.sw++; upd(); } }, '›');
  const upd = () => {
    lbl.innerHTML = ''; lbl.append(`Week ${state.sw}`, el('small', {}, L.weekLabel(S, state.sw)));
    prev.disabled = state.sw <= 1; next.disabled = state.sw >= S.weeks; fire();
  };
  const chip = (text, arr, v, style) => el('button', { class: 'chip' + (style ? ' cls' : ''), style, 'aria-pressed': 'false',
    onclick: e => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); e.target.setAttribute('aria-pressed', arr.includes(v)); fire(); } }, text);
  const mine = el('button', { class: 'chip', 'aria-pressed': 'false',
    onclick: e => { state.mine = !state.mine; e.target.setAttribute('aria-pressed', state.mine); fire(); } },
    `★ My series${getStars().length ? ` (${getStars().length})` : ''}`);
  box.append(
    el('div', { class: 'bar' }, el('div', { class: 'weekpick' }, prev, lbl, next)),
    el('div', { class: 'bar chips' }, L.CATS.map(c => chip(L.CAT_SHORT[c], state.cats, c))),
    el('div', { class: 'bar chips' }, L.CLASSES.map(c => chip(c, state.classes, c, `--c:var(--${c})`)), mine),
  );
  state.refresh = fire;
  upd();
  return state;
}

// Suggestions under a text field while typing. The cursor always stays in the field.
// (The browser's own list, <datalist>, takes the keyboard on Linux when its arrow is clicked.)
import { colorStyle } from './colors.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MOST = 6, RECENT = 90; // days
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // "kava" finds "Káva"

// Names that fit the typed text: those that start with it, then those with a word that does, then the rest.
export function matches(names, typed) {
  const q = plain(typed.trim());
  if (!q) return [];
  const rank = (n) => { const s = plain(n); return s === q ? -1 : s.startsWith(q) ? 0 : s.includes(' ' + q) ? 1 : s.includes(q) ? 2 : -1; };
  return names.map((n) => [rank(n), n]).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).slice(0, MOST).map(([, n]) => n);
}

// What was used before, the most used in the last 90 days first: [{ name, category, currency, amount, regular }].
// The details are those of the newest entry. regular: the last two cost the same, like rent or a phone plan.
export function usual(entries, type, now) {
  const from = new Date(Date.parse(now) - RECENT * 864e5).toISOString().slice(0, 10), seen = new Map();
  for (const e of entries) { // the newest first
    if (e.type !== type) continue;
    const key = e.what.trim().toLowerCase(), x = seen.get(key);
    if (!x) seen.set(key, { name: e.what, category: e.category, currency: e.currency, amount: e.amount, regular: false, times: 1, recent: e.date >= from ? 1 : 0 });
    else { if (x.times === 1) x.regular = e.amount === x.amount && e.currency === x.currency; x.times++; if (e.date >= from) x.recent++; }
  }
  return [...seen.values()].sort((a, b) => b.recent - a.recent);
}

// The typed part in bold. Letters with marks can change the length, so then nothing is marked.
function marked(name, typed) {
  const q = plain(typed.trim()), at = plain(name).length === name.length && q ? plain(name).indexOf(q) : -1;
  return at < 0 ? esc(name) : `${esc(name.slice(0, at))}<b>${esc(name.slice(at, at + q.length))}</b>${esc(name.slice(at + q.length))}`;
}

// source() → [{ name, color, about, price }], the most useful first. picked(item) after a choice.
// A click into the empty field, or arrow down, shows the first ones.
export function suggest(input, source, picked) {
  const list = document.createElement('div');
  list.className = 'suggest'; list.id = input.id + '-list'; list.popover = 'manual'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Suggestions');
  input.closest('label, div').after(list);
  for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-controls', list.id], ['aria-expanded', 'false']]) input.setAttribute(k, v);
  let at = -1;
  const isOpen = () => list.matches(':popover-open');
  function close() { if (isOpen()) list.hidePopover(); at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
  function mark(i) {
    at = i;
    [...list.children].forEach((o, n) => o.setAttribute('aria-selected', n === i));
    if (i < 0) input.removeAttribute('aria-activedescendant'); else input.setAttribute('aria-activedescendant', list.children[i].id);
  }
  function place() {
    const r = input.getBoundingClientRect(), below = innerHeight - r.bottom;
    Object.assign(list.style, { left: `${r.left}px`, width: `${Math.min(Math.max(r.width, 340), innerWidth - r.left - 8)}px`, top: below > 270 || below > r.top ? `${r.bottom + 4}px` : 'auto', bottom: below > 270 || below > r.top ? 'auto' : `${innerHeight - r.top + 4}px` });
  }
  let found = [];
  function choose(i) { const x = found[i]; input.value = x.name; close(); picked(x); }

  function offer() {
    const all = source();
    found = input.value.trim() ? matches(all.map((x) => x.name), input.value).map((n) => all.find((x) => x.name === n)) : all.slice(0, MOST);
    if (!found.length) return close();
    list.innerHTML = found.map((x, i) => `<div role="option" id="${list.id}-${i}" aria-selected="false"><i style="${colorStyle(x.color)}"></i><span class="s-name">${marked(x.name, input.value)}<small>${esc(x.about)}</small></span><span class="s-price">${esc(x.price)}</span></div>`).join('');
    mark(-1); place();
    if (!isOpen()) list.showPopover();
    input.setAttribute('aria-expanded', 'true');
  }
  input.addEventListener('input', () => (input.value.trim() ? offer() : close()));
  input.addEventListener('click', () => { if (!input.value && !isOpen()) offer(); });
  input.addEventListener('keydown', (e) => {
    if (!isOpen()) { if (e.key === 'ArrowDown') { e.preventDefault(); offer(); } return; }
    const n = list.children.length;
    if (e.key === 'ArrowDown') mark((at + 1) % n);
    else if (e.key === 'ArrowUp') mark(at <= 0 ? n - 1 : at - 1);
    else if (e.key === 'Enter' && at >= 0) choose(at);
    else if (e.key === 'Escape') { close(); e.stopPropagation(); }
    else return;
    e.preventDefault();
  });
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keeps the cursor in the field
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const o = e.target.closest('[role=option]'); if (o) choose([...list.children].indexOf(o)); });
  input.addEventListener('blur', close);
  input.form.addEventListener('submit', close);
  for (const ev of ['scroll', 'resize']) addEventListener(ev, () => { if (isOpen()) place(); }, { passive: true });
}

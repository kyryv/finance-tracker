// Suggestions under a text field while typing. The cursor always stays in the field.
// (The browser's own list, <datalist>, takes the keyboard on Linux when its arrow is clicked.)
import { colorStyle } from './colors.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MOST = 6;

// Names that fit the typed text: those that start with it, then those with a word that does, then the rest.
export function matches(names, typed) {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const rank = (n) => { const s = n.toLowerCase(); return s === q ? -1 : s.startsWith(q) ? 0 : s.includes(' ' + q) ? 1 : s.includes(q) ? 2 : -1; };
  return names.map((n) => [rank(n), n]).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).slice(0, MOST).map(([, n]) => n);
}

// source() → [{ name, color }], the newest first. picked(name) after a choice.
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
    Object.assign(list.style, { left: `${r.left}px`, width: `${r.width}px`, top: below > 270 || below > r.top ? `${r.bottom + 4}px` : 'auto', bottom: below > 270 || below > r.top ? 'auto' : `${innerHeight - r.top + 4}px` });
  }
  function choose(i) { input.value = list.children[i].dataset.name; close(); picked(input.value); }

  input.addEventListener('input', () => {
    const all = source(), found = matches(all.map((x) => x.name), input.value);
    if (!found.length) return close();
    list.innerHTML = found.map((n, i) => `<div role="option" id="${list.id}-${i}" data-name="${esc(n)}" aria-selected="false"><i style="${colorStyle(all.find((x) => x.name === n).color)}"></i>${esc(n)}</div>`).join('');
    mark(-1); place();
    if (!isOpen()) list.showPopover();
    input.setAttribute('aria-expanded', 'true');
  });
  input.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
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

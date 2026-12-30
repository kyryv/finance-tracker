// A dropdown whose choices have colours. The browser's own <select> cannot show them on every device.
// Mouse, touch and keyboard: arrows move, a letter jumps, Enter chooses, Escape closes.
import { colorStyle } from './colors.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// signal: ends the listeners on the page, for a dropdown that does not stay.
// empty: what the button says before a choice
export function makePicker(button, label, picked, signal, empty = label) {
  const list = document.createElement('div');
  list.className = 'choices'; list.popover = 'auto'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label);
  button.after(list);
  button.popoverTargetElement = list; // the browser opens and closes it, also with a click next to it
  button.setAttribute('aria-haspopup', 'listbox');
  let items = [], value = '', shown = '';

  function draw(next = items, chosen = value) {
    items = next; value = items.some((i) => i.id === chosen) ? chosen : '';
    const now = items.find((i) => i.id === value);
    const html = items.map((i) => `<button type="button" role="option" tabindex="-1" data-id="${esc(i.id)}" aria-selected="${i.id === value}" style="${colorStyle(i.color)}">${esc(i.name)}</button>`).join('');
    if (html !== shown) list.innerHTML = shown = html;
    button.textContent = now ? now.name : empty;
    button.style.cssText = now ? colorStyle(now.color) : '';
    button.classList.toggle('chosen', !!now);
    button.setAttribute('aria-label', now ? `${label}: ${now.name}` : label);
  }
  function place() {
    const b = button.getBoundingClientRect(), s = list.style, below = innerHeight - b.bottom, down = below > 330 || below > b.top;
    s.left = `${Math.max(8, Math.min(b.left, innerWidth - Math.min(448, innerWidth - 16) - 8))}px`;
    s.top = down ? `${b.bottom + 6}px` : 'auto'; s.bottom = down ? 'auto' : `${innerHeight - b.top + 6}px`;
    s.maxHeight = `${(down ? below : b.top) - 14}px`;
  }
  list.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') place(); });
  list.addEventListener('toggle', (e) => {
    button.setAttribute('aria-expanded', e.newState === 'open');
    if (e.newState === 'open') (list.querySelector('[aria-selected=true]') || list.firstElementChild)?.focus();
  });
  addEventListener('scroll', () => { if (list.matches(':popover-open')) place(); }, { passive: true, capture: true, signal }); // capture: also scrolling inside a window
  addEventListener('resize', () => { if (list.matches(':popover-open')) place(); }, { signal });
  list.addEventListener('click', (e) => {
    const id = e.target.closest('[data-id]')?.dataset.id;
    if (id === undefined) return;
    list.hidePopover(); draw(items, id); button.focus(); picked(id);
  });
  list.addEventListener('keydown', (e) => {
    const all = [...list.children], at = all.indexOf(document.activeElement);
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
    let to = null;
    if (step) to = all[at + step];
    else if (e.key === 'Home') to = all[0];
    else if (e.key === 'End') to = all.at(-1);
    else if (e.key === 'Escape') { list.hidePopover(); button.focus(); e.stopPropagation(); } // not the whole form
    else if (e.key === 'Tab') { list.hidePopover(); button.focus(); return; }
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) to = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((x) => x.textContent.toLowerCase().startsWith(e.key.toLowerCase()));
    else return;
    e.preventDefault(); to?.focus();
  });
  return { draw, get value() { return value; }, focus: () => button.focus() };
}

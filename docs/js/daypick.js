// One button for the date, with a small calendar under it.
// The value is "2026-12-29", "2026-12" when the day is not known, or "" when it still has to be chosen.
// Keyboard: arrows move by a day or a week, Page Up and Page Down by a month, Enter chooses, Escape closes.
import { today, monthOf, dayOf, makeDate, daysIn, shiftMonth, monthLabel, monthNames, dayLabel, shiftDay } from './dates.js';

const ARROW = { '-12': 'M12 5l-7 7 7 7M19 5l-7 7 7 7', '-1': 'M15 5l-7 7 7 7', 1: 'M9 5l7 7-7 7', 12: 'M12 5l7 7-7 7M5 5l7 7-7 7' };
const SAYS = { '-12': 'A year back', '-1': 'Previous month', 1: 'Next month', 12: 'A year on' };

// "Today", "Yesterday", "Mon 28 Dec", "Mon 28 Dec 2025", "No day, Nov 2026"
export function dateText(date, now = today()) {
  if (!date) return 'Choose a day';
  if (date === now) return 'Today';
  if (date === shiftDay(now, -1)) return 'Yesterday';
  if (!dayOf(date)) return `No day, ${monthNames[+date.slice(5) - 1].slice(0, 3)} ${date.slice(0, 4)}`;
  const [day, n, m] = dayLabel(date).split(' ');
  return `${day.slice(0, 3)} ${n} ${m.slice(0, 3)}${date.slice(0, 4) === now.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;
}

export function makeDayPicker(button, label, picked) {
  const box = document.createElement('div');
  box.className = 'calendar'; box.popover = 'auto'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', label);
  button.after(box);
  button.popoverTargetElement = box;
  button.setAttribute('aria-haspopup', 'dialog');
  let value = '', month = monthOf(today()), at = today(); // at: the day the keyboard is on

  function label_() { const text = dateText(value); button.textContent = text; button.classList.toggle('unset', !value); button.setAttribute('aria-label', `${label}: ${text}`); }
  // m: the month to open when no day is chosen yet
  function set(date, m = monthOf(date || today())) { value = date; month = m; label_(); }
  function draw() {
    const now = today(), y = +month.slice(0, 4), n = +month.slice(5), empty = (new Date(Date.UTC(y, n - 1, 1)).getUTCDay() + 6) % 7; // weeks start on Monday
    const step = (by) => `<button type="button" class="icon" data-step="${by}" aria-label="${SAYS[by]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW[by]}"/></svg></button>`;
    const quick = (date, text) => `<button type="button" data-date="${date}" aria-pressed="${date === value}">${text}</button>`;
    const days = Array.from({ length: daysIn(y, n) }, (_, i) => makeDate(y, n, i + 1));
    if (monthOf(at) !== month) at = days.includes(value) ? value : days.includes(now) ? now : days[0];
    box.innerHTML = `<div class="cal-quick">${quick(now, 'Today')}${quick(shiftDay(now, -1), 'Yesterday')}</div>
      <div class="cal-top">${step(-12)}${step(-1)}<b aria-live="polite">${monthLabel(month)}</b>${step(1)}${step(12)}</div>
      <div class="cal-days">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<span aria-hidden="true">${d}</span>`).join('')}${days.map((d, i) => `<button type="button" data-date="${d}" tabindex="${d === at ? 0 : -1}" aria-label="${dayLabel(d)}" aria-pressed="${d === value}"${d === now ? ' aria-current="date"' : ''}${i ? '' : ` style="grid-column:${empty + 1}"`}>${i + 1}</button>`).join('')}</div>
      <button type="button" class="cal-none" data-date="${month}" aria-pressed="${month === value}">I don’t know the day</button>`;
  }
  const focusDay = () => box.querySelector('.cal-days [tabindex="0"]')?.focus();
  function place() {
    const b = button.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, below = innerHeight - b.bottom - 14;
    box.style.left = `${Math.max(8, Math.min(b.left, innerWidth - w - 8))}px`;
    box.style.top = `${Math.max(8, h <= below ? b.bottom + 6 : b.top - 14 >= h ? b.top - 6 - h : innerHeight - h - 8)}px`;
  }
  const isOpen = () => box.matches(':popover-open');
  box.addEventListener('beforetoggle', (e) => { if (e.newState === 'open') { if (value) month = monthOf(value); at = dayOf(value) ? value : ''; draw(); } });
  box.addEventListener('toggle', (e) => { button.setAttribute('aria-expanded', e.newState === 'open'); if (e.newState === 'open') { place(); focusDay(); } });
  for (const ev of ['scroll', 'resize']) addEventListener(ev, () => { if (isOpen()) place(); }, { passive: true });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.step) { month = shiftMonth(month, +b.dataset.step); draw(); place(); box.querySelector(`[data-step="${b.dataset.step}"]`).focus(); }
    if (b?.dataset.date) { set(b.dataset.date); box.hidePopover(); button.focus(); picked(value); }
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { box.hidePopover(); button.focus(); e.stopPropagation(); e.preventDefault(); return; } // not the whole form
    if (!e.target.closest('.cal-days')) return;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], months = { PageUp: -1, PageDown: 1 }[e.key];
    if (!by && !months) return;
    e.preventDefault();
    if (by) at = shiftDay(at, by);
    else { const m = shiftMonth(monthOf(at), months); at = `${m}-${String(Math.min(dayOf(at), daysIn(+m.slice(0, 4), +m.slice(5)))).padStart(2, '0')}`; }
    month = monthOf(at); draw(); place(); focusDay();
  });
  label_();
  return { set, get value() { return value; } };
}

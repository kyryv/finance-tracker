// The two charts: where the money went (ring with a list) and cash flow (earned and spent, month by month).
// Sums come first, drawing after. Everything is in the chosen currency; sums are in its smallest unit.
import { overview, convert } from './rates.js';
import { digitsOf, formatNumber, symbolOf } from './money.js';
import { monthOf, monthLabel, monthNames } from './dates.js';
import { colorStyle } from './colors.js';

const MOST = 7; // more slices than this cannot be told apart, so the small ones become "Other"
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n, cur, exact) => `${exact ? '' : '≈ '}${formatNumber(n, cur)} ${symbolOf(cur)}`;
const percent = (part, all) => { const p = (part / all) * 100; return p < 1 ? '<1%' : `${Math.round(p)}%`; };

// ---- sums ----
// Spending by category, the biggest first: [{ category, amount }]. o is overview() of the same entries.
// The amounts always add up to o.spent, also when they are rounded estimates.
export function spending(entries, target, rate, o, keyOf = (id) => id) {
  const sums = new Map(), unit = o.exact ? 1 : 10 ** digitsOf(target);
  for (const e of entries) {
    if (e.type !== 'expense' || !e.amount) continue;
    const r = rate(e.currency, target, e.date), key = keyOf(e.category);
    if (r !== null) sums.set(key, (sums.get(key) || 0) + (e.currency === target ? e.amount : convert(e.amount, e.currency, target, r)));
  }
  const list = [...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([category, raw]) => ({ category, raw, amount: Math.floor(raw / unit) * unit }));
  let rest = Math.round((o.spent - list.reduce((a, x) => a + x.amount, 0)) / unit);
  const next = [...list].sort((a, b) => (b.raw - b.amount) - (a.raw - a.amount));
  for (let i = 0; rest > 0 && next.length; i++, rest--) next[i % next.length].amount += unit;
  if (rest < 0 && list.length) list[0].amount += rest * unit;
  return list.map(({ category, amount }) => ({ category, amount }));
}
export const split = (list) => (list.length <= MOST ? { big: list, small: [] } : { big: list.slice(0, MOST - 1), small: list.slice(MOST - 1) });

// Map(month → overview), for every month in the list, also empty ones.
export function flow(entries, months, target, rate) {
  const by = new Map(months.map((m) => [m, []]));
  for (const e of entries) by.get(monthOf(e.date))?.push(e);
  return new Map([...by].map(([m, list]) => [m, overview(list, target, rate)]));
}
// At most n months (oldest first): the newest ones, or the ones around the chosen month when it is older.
export function windowOf(months, chosen, n) {
  const at = months.indexOf(chosen), end = at < 0 || at >= months.length - n ? months.length : Math.max(n, at + Math.ceil(n / 2));
  return months.slice(Math.max(0, end - n), end);
}
// Round steps for the scale: [0, 10000, 20000, 30000]
export function ticks(max) {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4, ten = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].find((s) => s * ten >= rough * (1 - 1e-9)) * ten;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => +(i * step).toPrecision(12));
}
const short = (n, top) => (top >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : top >= 1e4 ? `${+(n / 1e3).toFixed(2)}k` : String(n)).replace(/^0[kM]$/, '0');

// ---- where the money went ----
function slice(from, to) {
  const R = 100, r = 64, p = (radius, turn) => `${(radius * Math.sin(turn * 2 * Math.PI)).toFixed(2)} ${(-radius * Math.cos(turn * 2 * Math.PI)).toFixed(2)}`;
  if (to - from > 0.9999) return `M0-${R}A${R} ${R} 0 1 1-.01-${R}ZM0-${r}A${r} ${r} 0 1 0 .01-${r}Z`;
  const large = to - from > 0.5 ? 1 : 0;
  return `M${p(R, from)}A${R} ${R} 0 ${large} 1 ${p(R, to)}L${p(r, to)}A${r} ${r} 0 ${large} 0 ${p(r, from)}Z`;
}
// catOf(id) → { name, color } or undefined
export function ringHtml(list, cur, exact, catOf) {
  const all = list.reduce((a, x) => a + x.amount, 0), { big, small } = split(list);
  if (!all) return '';
  const name = (x) => catOf(x.category)?.name || 'No category', style = (x) => colorStyle(catOf(x.category)?.color);
  const parts = big.map((x, i) => ({ id: i, name: name(x), style: style(x), amount: x.amount }));
  if (small.length) parts.push({ id: 'rest', name: `Other, ${small.length} small ones`, style: '--c:var(--rest)', amount: small.reduce((a, x) => a + x.amount, 0) });
  let at = 0;
  const paths = parts.map((x) => { const from = at; at += x.amount / all; return `<path data-part="${x.id}" style="${x.style}" d="${slice(from, at)}"/>`; }).join('');
  const cells = (x) => `<i style="${x.style}"></i><span>${esc(x.name)}</span><b>${esc(money(x.amount, cur, exact))}</b><em>${percent(x.amount, all)}</em>`;
  const row = (x) => (x.id === 'rest'
    ? `<li><details><summary class="part" data-part="rest">${cells(x)}</summary><ul>${small.map((s) => `<li class="part">${cells({ name: name(s), style: style(s), amount: s.amount })}</li>`).join('')}</ul></details></li>`
    : `<li class="part" data-part="${x.id}">${cells(x)}</li>`);
  return `<div class="ring"><svg viewBox="-102 -102 204 204" aria-hidden="true">${paths}</svg><p><b></b><span></span></p></div><ul class="parts">${parts.map(row).join('')}</ul>`;
}
// Points out one part of the ring (null = none); the middle says which one and how much.
export function pointRing(box, part, total) {
  const ring = box.querySelector('.ring');
  if (!ring) return;
  box.classList.toggle('pointing', part !== null);
  box.querySelectorAll('[data-part]').forEach((el) => el.classList.toggle('on', el.dataset.part === part));
  const row = part === null ? null : box.querySelector(`.part[data-part="${part}"]`);
  ring.querySelector('p b').textContent = row ? row.querySelector('b').textContent : total;
  ring.querySelector('p span').textContent = row ? `${row.querySelector('span').textContent}, ${row.querySelector('em').textContent}` : 'spent';
}

// ---- cash flow ----
const left = (o) => o.earned - o.spent;
export function flowHtml(data, chosen, cur) {
  const unit = 10 ** digitsOf(cur), scale = ticks(Math.max(...[...data.values()].map((o) => Math.max(o.earned, o.spent))) / unit), top = scale.at(-1);
  const bar = (kind, n) => `<i class="${kind}" style="height:${n ? Math.max(1, (n / unit / top) * 100).toFixed(2) : 0}%"></i>`;
  const cols = [...data].map(([m, o], i) => `<button type="button" data-m="${m}"${m === chosen ? ' aria-current="true"' : ''} aria-label="${esc(`${monthLabel(m)}: earned ${money(o.earned, cur, o.exact)}, spent ${money(o.spent, cur, o.exact)}, ${left(o) < 0 ? 'short by' : 'left'} ${money(Math.abs(left(o)), cur, o.exact)}`)}">
    <span class="bars">${bar('earned', o.earned)}${bar('spent', o.spent)}</span><span>${monthNames[+m.slice(5) - 1].slice(0, 3)}</span>${i === 0 || m.endsWith('-01') ? `<small>${m.slice(0, 4)}</small>` : ''}</button>`).join('');
  const back = [...scale].reverse();
  return `<div class="scale" aria-hidden="true">${back.map((t) => `<span>${short(t, top)}</span>`).join('')}</div><div class="area"><div class="grid" aria-hidden="true">${back.map(() => '<i></i>').join('')}</div><div class="cols" style="--n:${data.size}">${cols}</div></div>`;
}
// The legend, with the numbers of one month (or of all months)
export function flowNow(label, o, cur) {
  const item = (kind, name, n) => `<div><dt>${kind ? `<i class="${kind}"></i>` : ''}${name}</dt><dd>${esc(money(n, cur, o.exact))}</dd></div>`;
  return `<p>${label}</p><dl>${item('earned', 'Earned', o.earned)}${item('spent', 'Spent', o.spent)}${item('', left(o) < 0 ? 'Short by' : 'Left', Math.abs(left(o)))}</dl>`;
}
export function flowTable(data, cur) {
  const cell = (n, o) => `<td>${o.exact ? '' : '≈ '}${formatNumber(n, cur)}</td>`; // the currency is in the header, so it fits on a phone
  return `<table><thead><tr><th>In ${esc(symbolOf(cur))}</th><th>Earned</th><th>Spent</th><th>Left</th></tr></thead><tbody>${[...data].reverse().map(([m, o]) => `<tr><td>${monthNames[+m.slice(5) - 1].slice(0, 3)} ${m.slice(0, 4)}</td>${cell(o.earned, o)}${cell(o.spent, o)}${cell(left(o), o)}</tr>`).join('')}</tbody></table>`;
}

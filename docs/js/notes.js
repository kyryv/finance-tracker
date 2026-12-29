// The totals of one currency, drawn like a small banknote with a fine wave pattern. Each currency has its own colour.
import { formatNumber, symbolOf } from './money.js';

const HUE = { CZK: 262, UAH: 212, EUR: 28, USD: 150, JPY: 345, PLN: 185, GBP: 312 };
const hueOf = (cur) => HUE[cur] ?? [...cur].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// Woven lines, as on real notes. The shape depends on the currency, so each one is recognisable.
function waves(cur) {
  const k = [...cur].reduce((a, c) => a + c.charCodeAt(0), 0), W = 420, H = 180;
  let d = '';
  for (let i = 0; i < 16; i++) {
    const phase = (i / 16) * Math.PI * 2;
    for (let x = 0; x <= W; x += 14) {
      const y = H / 2 + Math.sin(x / (46 + (k % 17)) + phase) * 52 * Math.cos(x / (120 + (k % 41))) + Math.sin(x / 23 + phase * 2) * 14;
      d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }
  }
  return `<svg class="waves" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="${d}"/></svg>`;
}
const pattern = new Map();

export function noteHtml(cur, t) {
  if (!pattern.has(cur)) pattern.set(cur, waves(cur));
  const left = t.earned - t.spent, share = t.spent ? Math.round((t.surviving / t.spent) * 100) : 0;
  const money = (n) => `${formatNumber(n, cur)} ${symbolOf(cur)}`;
  return `<article class="note" style="--h:${hueOf(cur)}">${pattern.get(cur)}
    <div class="note-top"><span>Spent</span><b>${cur}</b></div>
    <p class="big">${formatNumber(t.spent, cur)}</p>
    ${t.spent ? `<div class="share" role="img" aria-label="Surviving ${share}%, living ${100 - share}%"><i style="flex:${t.surviving}"></i><i style="flex:${t.living}"></i></div>
    <dl><div><dt>Surviving</dt><dd>${money(t.surviving)}</dd></div><div><dt>Living</dt><dd>${money(t.living)}</dd></div>` : '<dl>'}
      ${t.earned ? `<div><dt>Earned</dt><dd>${money(t.earned)}</dd></div><div><dt>${left < 0 ? 'Short by' : 'Left'}</dt><dd>${money(Math.abs(left))}</dd></div>` : ''}</dl>
  </article>`;
}

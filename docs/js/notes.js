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

const line = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
const wavesOf = (cur) => { if (!pattern.has(cur)) pattern.set(cur, waves(cur)); return pattern.get(cur); };

// Everything together in the chosen currency. o: from overview(). info: a sentence about the rates.
export function totalHtml(cur, o, choices, info) {
  const about = o.exact ? '' : '≈ ', left = o.earned - o.spent, share = o.spent ? Math.round((o.surviving / o.spent) * 100) : 0;
  const money = (n) => `${about}${formatNumber(n, cur)} ${symbolOf(cur)}`;
  return `<article class="note total">${wavesOf(cur)}
    <div class="note-top"><span>${o.exact ? 'Spent' : 'Spent, everything together'}</span><label>in <select id="target" aria-label="Show everything in">${choices}</select></label></div>
    <p class="big">${about}${formatNumber(o.spent, cur)}</p>
    ${o.spent ? `<div class="share" role="img" aria-label="Surviving ${share}%, living ${100 - share}%"><i style="flex:${o.surviving}"></i><i style="flex:${o.living}"></i></div>` : ''}
    <dl>${o.spent ? line('Surviving', money(o.surviving)) + line('Living', money(o.living)) : ''}${o.earned ? line('Earned', money(o.earned)) + line(left < 0 ? 'Short by' : 'Left', money(Math.abs(left))) : ''}</dl>
    ${info ? `<p class="info">${info}</p>` : ''}
  </article>`;
}

// One currency, only its own entries, exact.
export function noteHtml(cur, t) {
  const money = (n) => `${formatNumber(n, cur)} ${symbolOf(cur)}`;
  return `<article class="note" style="--h:${hueOf(cur)}">${wavesOf(cur)}
    <div class="note-top"><span>Spent</span><b>${cur}</b></div>
    <p class="big">${formatNumber(t.spent, cur)}</p>
    <dl>${t.earned ? line('Earned', money(t.earned)) : ''}${t.exchanged ? line('Exchanged', `${t.exchanged > 0 ? '+' : ''}${money(t.exchanged)}`) : ''}</dl>
  </article>`;
}

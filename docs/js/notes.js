// The totals of one currency, drawn like a small banknote with a fine engraved pattern. Each currency has its own colour.
import { formatNumber, symbolOf } from './money.js';

const HUE = { CZK: 262, UAH: 212, EUR: 28, USD: 150, JPY: 345, PLN: 185, GBP: 312 };
const hueOf = (cur) => HUE[cur] ?? [...cur].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// An engraved rosette, as on real notes: one closed curve, turned a little many times.
// The number of petals depends on the currency, so each one is recognisable.
function rosette(cur) {
  const k = [...cur].reduce((a, c) => a + c.charCodeAt(0), 0), petals = 5 + (k % 6), turns = 10, steps = 160;
  let d = '';
  for (const [size, deep] of [[96, .34], [40, .3]]) for (let i = 0; i < turns; i++) {
    for (let s = 0; s < steps; s++) {
      const t = (s / steps) * Math.PI * 2, r = size * (1 - deep + deep * Math.cos(petals * t + (i / turns) * Math.PI * 2));
      d += `${s ? 'L' : 'M'}${(206 + r * Math.cos(t)).toFixed(1)} ${(70 + r * Math.sin(t)).toFixed(1)}`;
    }
    d += 'Z';
  }
  return `<svg class="waves" viewBox="0 0 240 140" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path d="${d}"/></svg>`;
}
const pattern = new Map();

const line = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
const wavesOf = (cur) => { if (!pattern.has(cur)) pattern.set(cur, rosette(cur)); return pattern.get(cur); };

// Everything together in the chosen currency. o: from overview(). info: a sentence about the rates. than: compared with the month before.
export function totalHtml(cur, o, choices, info, than = '') {
  const about = o.exact ? '' : '≈ ', left = o.earned - o.spent, share = o.spent ? Math.round((o.surviving / o.spent) * 100) : 0;
  const money = (n) => `${about}${formatNumber(n, cur)} ${symbolOf(cur)}`;
  return `<article class="note total">${wavesOf(cur)}
    <div class="total-main"><div class="note-top"><span>Spent</span><label>in <select id="target" aria-label="Show everything in">${choices}</select></label></div>
    <p class="big">${about}${formatNumber(o.spent, cur)}</p>${than ? `<p class="than">${than}</p>` : ''}</div>
    <div class="total-more"><dl>${o.earned ? line('Earned', money(o.earned)) + line(left < 0 ? 'Short by' : 'Left', money(Math.abs(left))) : ''}${o.spent ? line('Surviving', money(o.surviving)) + line('Living', money(o.living)) : ''}</dl>
    ${o.spent ? `<div class="share" role="img" aria-label="Surviving ${share}%, living ${100 - share}%"><i style="flex:${o.surviving}"></i><i style="flex:${o.living}"></i></div>` : ''}</div>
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

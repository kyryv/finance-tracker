// How the value of saved money changed since the day it was saved. Only sums, no screen.
import { convert, shiftDay } from './rates.js';
import { monthOf } from './dates.js';

const oldest = (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
// The deposits that are still there on a day. Money that was taken out is subtracted from the oldest deposits of that box first.
export function lots(moves, until = '9999') {
  const now = moves.filter((m) => m.date <= until), ins = now.filter((m) => m.type === 'in').sort(oldest).map((m) => ({ ...m }));
  for (const out of now) if (out.type === 'out') {
    let rest = out.amount;
    for (const l of ins) if (rest && l.box === out.box && l.currency === out.currency) { const n = Math.min(rest, l.amount); l.amount -= n; rest -= n; }
  }
  return ins.filter((l) => l.amount);
}
const inCur = (lot, cur, rate, day) => { const r = rate(lot.currency, cur, day); return r === null ? null : convert(lot.amount, lot.currency, cur, r); };
const growth = (then, now) => (then ? now / then - 1 : null);

// Then and now in another currency. missing: currencies without a rate; those deposits are in the list, but not in the sums.
export function exchanged(list, cur, rate, today) {
  let then = 0, now = 0;
  const missing = new Set(), items = list.map((lot) => {
    const a = inCur(lot, cur, rate, lot.date), b = inCur(lot, cur, rate, today);
    if (a === null || b === null) { missing.add(lot.currency); return { lot, then: null, now: null, change: null }; }
    then += a; now += b;
    return { lot, then: a, now: b, change: growth(a, b) };
  });
  return { items, then, now, change: growth(then, now), missing: [...missing] };
}
// What the money buys in a country, compared with the day it was saved: exchange rate and prices together.
// Money saved in the newest known month or later cannot be compared yet (early: how many deposits).
export function buying(list, country, index, rate, today) {
  const last = Object.keys(index).sort().at(-1);
  let then = 0, now = 0, early = 0, unknown = 0;
  const items = list.map((lot) => {
    const m = monthOf(lot.date), a = inCur(lot, country.currency, rate, lot.date), b = inCur(lot, country.currency, rate, today);
    if (m >= last) { early++; return { lot, change: null, early: true }; }
    if (!index[m] || a === null || b === null) { unknown++; return { lot, change: null, early: false }; }
    const real = b / (index[last] / index[m]);
    then += a; now += real;
    return { lot, change: growth(a, real), early: false };
  });
  return { items, last, change: growth(then, now), early, unknown };
}
// For the graph: on each day, what the money was worth and what it was worth when it was saved. [] = nothing to draw yet, null = a rate is missing.
export function history(moves, cur, rate, today, most = 120) {
  const first = moves.map((m) => (m.date.length === 7 ? `${m.date}-01` : m.date)).sort()[0];
  if (!first || first >= today) return [];
  const days = Math.round((Date.parse(today) - Date.parse(first)) / 864e5), step = Math.max(1, Math.ceil(days / most)), out = [];
  for (let back = Math.floor(days / step) * step; back >= 0; back -= step) {
    const date = shiftDay(today, -back);
    let worth = 0, saved = 0;
    for (const lot of lots(moves, date)) {
      const a = inCur(lot, cur, rate, lot.date), b = inCur(lot, cur, rate, date);
      if (a === null || b === null) return null;
      saved += a; worth += b;
    }
    out.push({ date, worth, saved });
  }
  return out;
}
// Which rates all this needs: every year from the first deposit until now
export function yearsNeeded(moves, currencies, today) {
  const first = Math.min(...moves.map((m) => +m.date.slice(0, 4))), out = [];
  for (let y = first; y <= +today.slice(0, 4); y++) for (const from of new Set(moves.map((m) => m.currency))) for (const to of currencies) if (from !== to) out.push({ currency: from, toCurrency: to, date: y === +today.slice(0, 4) ? today : `${y}-12-31` });
  return out;
}
// A round scale for gains and losses, always with zero: [-20, 0, 20, 40]. least: the smallest step that makes sense (1 for yen).
export function scale(low, high, least = 0.01) {
  low = Math.min(0, low); high = Math.max(0, high);
  if (high - low < least) return [-1, 0, 1];
  const rough = (high - low) / 3, ten = 10 ** Math.floor(Math.log10(rough)), step = Math.max(least, [1, 2, 2.5, 5, 10].find((s) => s * ten >= rough * (1 - 1e-9)) * ten);
  const from = Math.floor(low / step + 1e-9), to = Math.ceil(high / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => +((from + i) * step).toPrecision(12));
}
export function percent(change) {
  const p = Math.abs(change * 100), text = p < 0.05 ? '0' : p.toFixed(p < 100 ? 1 : 0);
  return `${text === '0' ? '' : change > 0 ? '+' : '−'}${text}%`;
}

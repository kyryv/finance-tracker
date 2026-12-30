// Boxes: money put aside for a purpose. Only sums here, no screen and no database.
// Money in a box is neither spent nor earned. A box can hold several currencies; what it is worth uses the rate of today.
import { overview, convert } from './rates.js';
import { digitsOf } from './money.js';
import { monthOf } from './dates.js';

// Created once, the first time the app opens after boxes were added. The goals can be changed in the app.
export const START_BOXES = [
  { id: 'b-english', name: 'English Certificate' }, { id: 'b-living', name: '3 months of living', goalMonths: 3 },
  { id: 'b-japanese', name: 'Japanese Courses' }, { id: 'b-birthday', name: 'Birthday Party' },
].map((b, sort) => ({ currency: 'CZK', goalAmount: 0, goalMonths: 0, goalGroup: 'all', by: '', ...b, sort }));

const RECENT = 3; // a month of living is the average of this many finished months

// What is inside: Map(currency → amount), without the empty ones
export function contents(moves, box) {
  const out = new Map();
  for (const m of moves) if (m.box === box) out.set(m.currency, (out.get(m.currency) || 0) + (m.type === 'in' ? m.amount : -m.amount));
  return new Map([...out].filter(([, n]) => n));
}
// All of it in one currency, today. missing: currencies without a rate; they are not in the amount.
export function worth(held, target, rateNow) {
  let sum = 0, exact = true;
  const missing = [];
  for (const [cur, n] of held) {
    if (cur === target) { sum += n; continue; }
    const r = rateNow(cur, target);
    exact = false;
    if (r === null) missing.push(cur); else sum += convert(n, cur, target, r);
  }
  const unit = exact ? 1 : 10 ** digitsOf(target);
  return { amount: Math.round(sum / unit) * unit, exact, missing };
}
export function together(all, target, rateNow) {
  const held = new Map();
  for (const one of all) for (const [cur, n] of one) held.set(cur, (held.get(cur) || 0) + n);
  return worth(held, target, rateNow);
}

// What one month costs: the average of the last finished months that have spending.
// Without a finished month, the current one. group: 'all' or 'surviving'. null = no spending yet.
export function monthOfLiving(entries, cur, rate, today, group = 'all') {
  const now = monthOf(today), by = new Map();
  for (const e of entries) if (e.type === 'expense' && monthOf(e.date) <= now) { const m = monthOf(e.date); if (!by.has(m)) by.set(m, []); by.get(m).push(e); }
  const done = [...by.keys()].filter((m) => m < now).sort().slice(-RECENT), months = done.length ? done : [...by.keys()];
  if (!months.length) return null;
  const all = months.map((m) => overview(by.get(m), cur, rate)), unit = 10 ** digitsOf(cur);
  const sum = all.reduce((a, o) => a + (group === 'surviving' ? o.surviving : o.spent), 0);
  return { amount: Math.round(sum / months.length / unit) * unit, months, missing: [...new Set(all.flatMap((o) => [...o.missing.keys()]))] };
}

const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
// Everything the screen shows about one box
export function look(box, moves, entries, rate, today) {
  const held = contents(moves, box.id), now = worth(held, box.currency, (a, b) => rate(a, b, today));
  let goal = null, living = null;
  if (box.goalMonths) {
    living = monthOfLiving(entries, box.currency, rate, today, box.goalGroup);
    if (living?.amount && !living.missing.length) goal = { amount: living.amount * box.goalMonths, exact: false };
  } else if (box.goalAmount) goal = { amount: box.goalAmount, exact: true };
  const left = goal ? Math.max(0, goal.amount - now.amount) : 0, late = !!box.by && box.by < today, unit = 10 ** digitsOf(box.currency);
  const monthly = left && box.by && !late ? Math.ceil(left / Math.max(1, Math.round(days(today, box.by) / 30.44)) / unit) * unit : 0;
  return { held, now, goal, living, left, late, monthly, reached: !!goal && !left, share: goal ? Math.max(0, Math.min(1, now.amount / goal.amount)) : 0 };
}

// What the exchange rates must cover: everything inside today, and the spending behind “months of living”
export function neededRates(boxes, moves, entries, today) {
  const out = new Map(), add = (currency, toCurrency, date) => out.set(`${currency} ${toCurrency} ${date.slice(0, 4)}`, { currency, toCurrency, date });
  for (const b of boxes) {
    for (const cur of [b.currency, ...contents(moves, b.id).keys()]) add(cur, b.currency, today);
    if (b.goalMonths) for (const e of entries) if (e.type === 'expense') add(e.currency, b.currency, e.date);
  }
  return [...out.values()];
}

// Savings of the old app that are not in a box yet: the newest balance of each currency, minus what was moved from it.
export function oldSavings(latest, moves) {
  return latest.map((b) => ({ ...b, amount: b.amount - moves.reduce((a, m) => a + (m.from === 'old' && m.currency === b.currency ? m.amount : 0), 0) })).filter((b) => b.amount > 0);
}
// Without this move, would a box hold less than nothing?
export function neededLater(moves, move) {
  return move.type === 'in' && (contents(moves.filter((m) => m.id !== move.id), move.box).get(move.currency) || 0) < 0;
}

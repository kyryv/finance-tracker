// What an entry, a category and a savings balance look like, and the sums over them. No screen, no database.
//
// entry:    { id, type: 'expense'|'income', date, what, amount (smallest unit), currency, category (id),
//             group: 'surviving'|'living'|null, note, createdAt (ms) }
// exchange: the same with type 'exchange', no category and no group: amount and currency were given,
//           toAmount and toCurrency were received. It is neither spending nor income.
// category: { id, name, type: 'expense'|'income', group, color (name, see colors.js), sort }
// box:      { id, name, currency, goalAmount (0 = none), goalMonths (0 = none; months of living), goalGroup: 'all'|'surviving',
//             by (date or ''), sort }
// move:     { id, box (id), type: 'in'|'out', date, amount, currency, note, from: 'old'|'' (savings of the old app), createdAt }
// rule:     { id, type: 'expense'|'income', match (see keyOf in statement.js), label (name from the bank), category (id, or 'skip'),
//             what ('' = the name from the bank) }: “Always like this” for bank statements
// settings: { id: 'currencies', codes: ['UAH', …] }: the currencies offered in the form; { id: 'boxes', started }: the first boxes were made
// balance:  { id: '2026-11_CZK', month, currency, amount } (month-end savings from the old app; kept and in the backup, not shown)
import { isDate, isMonth, monthOf } from './dates.js';
import { isCurrency } from './money.js';
import { isColor } from './colors.js';

export const GROUPS = ['surviving', 'living'];
export const LIMITS = { what: 200, note: 500, category: 60, box: 60, months: 60 };

// Short, stable id for a text (cyrb53). The same category gets the same id on every device and in every import.
function hash(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const shortId = hash;
const plain = (name) => name.trim().toLowerCase();
export const categoryId = (type, name) => 'c-' + hash(`${type}|${plain(name)}`);
export const sameName = (a, b) => plain(a) === plain(b);

export const DEFAULT_CATEGORIES = [
  ...[['Rent', 'navy'], ['Groceries', 'green'], ['SIM', 'sky'], ['House / Personal Care', 'wine']].map((c) => [...c, 'expense', 'surviving']),
  ...[['Transportation', 'orange'], ['Café/Restaurants', 'brown'], ['Education', 'violet'], ['Charity', 'pink'], ['Entertainment', 'plum'],
    ['Home & Tools', 'olive'], ['Electronics & Tech', 'teal'], ['Hobbies', 'yellow'], ['Personal & Clothing', 'lavender'], ['Services & Admin', 'slate']].map((c) => [...c, 'expense', 'living']),
  ...[['Earnings', 'lime'], ['Other income', 'mint']].map((c) => [...c, 'income', null]),
].map(([name, color, type, group], sort) => ({ id: categoryId(type, name), name, type, group, color, sort }));

// Reads a stored item. null = damaged; the caller counts those and says so, never hides them.
export function readEntry(id, d) {
  if (!d || !['expense', 'income', 'exchange'].includes(d.type) || !isDate(d.date) || typeof d.what !== 'string' || !d.what
    || !Number.isSafeInteger(d.amount) || d.amount < 0 || !isCurrency(d.currency)) return null;
  const swap = d.type === 'exchange';
  if (swap && (!Number.isSafeInteger(d.toAmount) || d.toAmount <= 0 || d.amount <= 0 || !isCurrency(d.toCurrency) || d.toCurrency === d.currency)) return null;
  return {
    id, type: d.type, date: d.date, what: d.what, amount: d.amount, currency: d.currency,
    ...(swap && { toAmount: d.toAmount, toCurrency: d.toCurrency }),
    category: !swap && typeof d.category === 'string' ? d.category : '',
    group: d.type !== 'expense' ? null : (GROUPS.includes(d.group) ? d.group : 'living'),
    note: typeof d.note === 'string' ? d.note : '', createdAt: Number(d.createdAt) || 0,
  };
}
export function readCategory(id, d) {
  if (!d || typeof d.name !== 'string' || !d.name.trim() || !['expense', 'income'].includes(d.type)) return null;
  return { id, name: d.name, type: d.type, group: d.type === 'income' ? null : (GROUPS.includes(d.group) ? d.group : 'living'), color: isColor(d.color) ? d.color : 'slate', sort: Number(d.sort) || 0 };
}
export function readBalance(id, d) {
  if (!d || !isMonth(d.month) || !isCurrency(d.currency) || !Number.isSafeInteger(d.amount) || d.amount < 0) return null;
  return { id, month: d.month, currency: d.currency, amount: d.amount };
}

const whole = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
export function readBox(id, d) {
  if (!d || typeof d.name !== 'string' || !d.name.trim() || !isCurrency(d.currency)) return null;
  return { id, name: d.name, currency: d.currency, goalAmount: whole(d.goalAmount), goalMonths: Math.min(LIMITS.months, whole(d.goalMonths)), goalGroup: d.goalGroup === 'surviving' ? 'surviving' : 'all',
    by: isDate(d.by) && !isMonth(d.by) ? d.by : '', sort: Number(d.sort) || 0 };
}
export function readMove(id, d) {
  if (!d || !['in', 'out'].includes(d.type) || typeof d.box !== 'string' || !d.box || !isDate(d.date) || !whole(d.amount) || !isCurrency(d.currency)) return null;
  return { id, box: d.box, type: d.type, date: d.date, amount: d.amount, currency: d.currency, note: typeof d.note === 'string' ? d.note : '', from: d.from === 'old' ? 'old' : '', createdAt: Number(d.createdAt) || 0 };
}

export function readRule(id, d) {
  if (!d || !['expense', 'income'].includes(d.type) || typeof d.match !== 'string' || !d.match || typeof d.category !== 'string' || !d.category) return null;
  return { id, type: d.type, match: d.match, label: typeof d.label === 'string' && d.label ? d.label : d.match, category: d.category, what: typeof d.what === 'string' ? d.what : '' };
}

// Newest first. Inside a month, entries without a day come last.
export const byNewest = (a, b) => monthOf(b.date).localeCompare(monthOf(a.date)) || b.date.localeCompare(a.date)
  || b.createdAt - a.createdAt || a.id.localeCompare(b.id);
export const byOrder = (a, b) => a.sort - b.sort || a.name.localeCompare(b.name);

// Sums for each currency, never mixed: Map(currency → { earned, spent, surviving, living, exchanged, count }).
// exchanged: received minus given in exchanges.
export function totals(entries) {
  const out = new Map();
  const of = (cur) => { if (!out.has(cur)) out.set(cur, { earned: 0, spent: 0, surviving: 0, living: 0, exchanged: 0, count: 0 }); return out.get(cur); };
  for (const e of entries) {
    const t = of(e.currency);
    t.count++;
    if (e.type === 'exchange') { t.exchanged -= e.amount; const to = of(e.toCurrency); to.exchanged += e.toAmount; to.count++; } else if (e.type === 'income') t.earned += e.amount;
    else { t.spent += e.amount; t[e.group] += e.amount; }
  }
  return new Map([...out].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])));
}

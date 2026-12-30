// Bank statements: from the rows of a file to entries. No screen, no database, and nothing leaves the device.
//   readPrivat()  the rows of a PrivatBank card statement → payments (MONETA: moneta.js)
//   prepare()     payments + what the app knows → one item per payment, with a category if it is recognised
//   statementOps() the items the person confirmed → the writes
// Rules ("Always like this") belong to a name from the bank and a direction: money out or money in.
import { isDate, monthOf } from './dates.js';
import { isCurrency, toMinor, formatMoney } from './money.js';
import { shortId, sameName, LIMITS } from './model.js';

export const SKIP = 'skip'; // instead of a category: do not add this
const DAY = 86400000;
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// The English names are from a real file of December 2026. The Ukrainian ones are not checked with a real file.
const COLUMNS = {
  date: /^(date|дата)/i, kind: /^(category|категорія)/i, card: /^(card|картка)$/i, text: /^(description|опис)/i,
  amount: /^(amount in card|сума [ву] валюті карт)/i, currency: /^(card currency|валюта карт)/i,
  shopAmount: /^(amount in transaction|сума [ву] валюті (транз|опер))/i, shopCurrency: /^(transaction currency|валюта (транз|опер))/i,
};
const NEEDED = ['date', 'text', 'amount', 'currency'];
const numberOf = (v) => (typeof v === 'number' ? v : /\d/.test(v ?? '') ? Number(String(v).replace(/\s/g, '').replace('−', '-').replace(',', '.')) : NaN);
const isPhone = (s) => /^\+?\d[\d\s()-]{7,}$/.test(s);
// The name PrivatBank uses for this is not checked with a real file
const isCash = (kind) => /cash withdrawal|withdrawal of cash|зняття готівки|видача готівки/i.test(kind);
const isMobile = (kind) => /mobile|мобільн/i.test(kind);

// "PHOTOLAB,LONG STREET 7, …" → "PHOTOLAB". A top-up has only the phone number, so it gets the bank's category.
export function nameOf(text, kind) {
  if (isPhone(text)) return kind || 'Phone top-up';
  return (text.split(',')[0].replace(/\s+\d{4,}$/, '').trim() || text || kind || 'Card payment').slice(0, LIMITS.what);
}
// What stays the same when the same shop or person comes again. Long numbers (shop, order) change, so they are left out.
export function keyOf(text, kind) {
  if (isPhone(text)) return text.replace(/\D/g, '');
  const name = nameOf(text, kind).toLowerCase();
  return clean(name.replace(/\d{3,}/g, ' ')) || name;
}
export const ruleId = (type, key) => 'r-' + shortId(`${type}|${key}`);

export function readPrivat(rows) {
  let head = -1, at = {};
  for (let i = 0; i < Math.min(rows.length, 20) && head < 0; i++) {
    at = Object.fromEntries(Object.entries(COLUMNS).map(([k, r]) => [k, rows[i].findIndex((c) => typeof c === 'string' && r.test(clean(c)))]));
    if (NEEDED.every((k) => at[k] >= 0)) head = i;
  }
  if (head < 0) throw new Error('This is not a card statement from PrivatBank. In Privat24, open the history of the card and download it as Excel.');
  const payments = [], problems = [], seen = new Map();
  rows.slice(head + 1).forEach((row, i) => {
    if (!row.some((c) => clean(c))) return;
    const get = (k) => (at[k] < 0 ? '' : clean(row[at[k]])), line = head + i + 2;
    const [, d, m, y, time = ''] = get('date').match(/^(\d\d)\.(\d\d)\.(\d{4})(?:\s+(\d\d:\d\d(?::\d\d)?))?/) || [];
    const date = `${y}-${m}-${d}`, currency = get('currency').toUpperCase(), number = numberOf(row[at.amount]);
    const amount = Math.abs(isCurrency(currency) ? toMinor(number, currency) : NaN);
    if (!y || !isDate(date) || !Number.isSafeInteger(amount) || !amount) { problems.push(`Row ${line} of the file could not be read${get('text') ? `: “${get('text')}”` : ''}.`); return; }
    const type = number < 0 ? 'expense' : 'income', kind = get('kind'), text = get('text');
    const shopCurrency = get('shopCurrency').toUpperCase(), shop = isCurrency(shopCurrency) && shopCurrency !== currency ? Math.abs(toMinor(numberOf(row[at.shopAmount]), shopCurrency)) : NaN;
    // The same payment has the same id in every file, so it is never added twice. Two equal payments in one second get a number.
    const base = shortId([date, time, get('card').replace(/\D/g, '').slice(-4), type, amount, currency].join('|')), n = seen.get(base) || 0;
    seen.set(base, n + 1);
    payments.push({ id: `pb-${base}${n ? `-${n}` : ''}`, type, date, time, amount, currency, kind, text, name: nameOf(text, kind), key: keyOf(text, kind),
      ...(Number.isSafeInteger(shop) && shop > 0 && { shopAmount: shop, shopCurrency }) });
  });
  if (!payments.length && !problems.length) throw new Error('There are no payments in this statement.');
  return { bank: 'PrivatBank', payments, problems };
}

const near = (a, b, days = 1) => (b.length === 7 ? monthOf(a) === b : Math.abs(Date.parse(a) - Date.parse(b)) <= days * DAY);

// Orders from Alza. The bank has one payment for a whole order. The id of each product holds the order and its total: al-<order>-<total>-<number>.
// Alza can send the invoice days after the payment, so a payment with its name may be further away.
const daysFor = (name) => (/alza/i.test(name) ? 10 : 1);
const ORDER = /^al-(\w+)-(\d+)-\d+$/;
function ordersOf(entries) {
  const out = new Map();
  for (const e of entries) { const m = e.id.match(ORDER); if (m) out.set(m[1], { total: +m[2], currency: e.currency, date: e.date, count: (out.get(m[1])?.count || 0) + 1 }); }
  return [...out.values()];
}
// The entry that is this whole order: from a bank statement, or written by hand as one sum. The products replace it.
export function paidAs(order, entries) {
  const price = `Paid ${formatMoney(order.total, order.currency)}`;
  return entries.filter((e) => e.type === 'expense' && !ORDER.test(e.id) && (/^(pb|mb)-/.test(e.id) || order.count > 1)
    && ((e.amount === order.total && e.currency === order.currency) || e.note === price || e.note.startsWith(price + ',')) && near(order.date, e.date, daysFor(e.what)))
    .sort((a, b) => /alza/i.test(b.what) - /alza/i.test(a.what) || Math.abs(Date.parse(a.date) - Date.parse(order.date)) - Math.abs(Date.parse(b.date) - Date.parse(order.date)))[0] || null;
}
// Did the person already write this payment down by hand?
function sameByHand(p, e) {
  if (/^(pb|mb|al)-/.test(e.id) || !near(p.date, e.date)) return false;
  const is = (amount, currency) => (p.amount === amount && p.currency === currency) || (p.shopAmount === amount && p.shopCurrency === currency);
  if (e.type === 'exchange') return p.type === 'expense' ? is(e.amount, e.currency) : is(e.toAmount, e.toCurrency);
  return e.type === p.type && is(e.amount, e.currency);
}

// state: 'open' = needs a category, 'filled' = recognised, 'out' = left out for a reason
// more: orders whose products are not entries yet, but in the same import
export function prepare(payments, here, more = []) {
  const mine = new Set(here.entries.map((e) => e.id)), orders = [...ordersOf(here.entries), ...more.map((o) => ({ ...o, now: true }))], rules = new Map(here.rules.map((r) => [r.id, r])), used = new Set();
  const has = (id, type) => here.categories.some((c) => c.id === id && c.type === type);
  // Paid and returned: the same name and amount, first out, then back, within 60 days
  const back = new Map(), oldest = [...payments].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  for (const p of oldest) if (p.type === 'income') {
    const paid = oldest.filter((x) => x.type === 'expense' && !back.has(x.id) && x.key === p.key && x.amount === p.amount && x.currency === p.currency
      && x.date + x.time <= p.date + p.time && Date.parse(p.date) - Date.parse(x.date) <= 60 * DAY).at(-1);
    if (paid) { back.set(paid.id, p); back.set(p.id, paid); }
  }
  const known = payments.filter((p) => mine.has(p.id)).length;
  const items = payments.filter((p) => !mine.has(p.id)).map((p) => {
    const it = { ...p, what: p.name, category: '', always: false, saved: false, state: 'open', why: '' };
    const rule = rules.get(ruleId(p.type, p.key)), other = back.get(p.id);
    if (rule && (rule.category === SKIP || has(rule.category, p.type))) it.saved = true;
    if (other) {
      if (!mine.has(other.id)) return { ...it, category: SKIP, state: 'out', why: 'Paid and then returned, so both are left out.' };
      return { ...it, why: p.type === 'income' ? 'This money came back for a payment that is already in your entries. You can delete that payment instead of adding this.' : 'This payment was returned later.' };
    }
    // Cash from an ATM is still the person's money. What they buy with it is the expense.
    if (p.type === 'expense' && (p.cash || isCash(p.kind))) return { ...it, category: SKIP, state: 'out', why: 'Cash from an ATM is not an expense. Add what you buy with it yourself.' };
    const bought = p.type === 'expense' && !ORDER.test(p.id) && orders.find((o) => ((o.total === p.amount && o.currency === p.currency) || (o.total === p.shopAmount && o.currency === p.shopCurrency)) && near(p.date, o.date, daysFor(p.text)));
    if (bought) { orders.splice(orders.indexOf(bought), 1); return { ...it, category: SKIP, state: 'out', why: `${bought.now ? 'This is the payment for an Alza order in this import, with' : 'Already in your entries as an Alza order with'} ${bought.count} ${bought.count === 1 ? 'product' : 'products'}.` }; }
    const twin = here.entries.find((e) => !used.has(e.id) && sameByHand(p, e));
    if (twin) { used.add(twin.id); return { ...it, category: SKIP, state: 'out', why: `You may have added this already: “${twin.what}”, ${formatMoney(twin.amount, twin.currency)}.` }; }
    if (it.saved) return { ...it, category: rule.category, what: rule.what || it.what, always: true, state: rule.category === SKIP ? 'out' : 'filled' };
    const last = here.entries.find((e) => e.type === p.type && sameName(e.what, p.name) && has(e.category, p.type));
    if (last) return { ...it, category: last.category, state: 'filled', why: 'The same category as last time. Please check.' };
    const sim = p.type === 'expense' && isMobile(p.kind) && here.categories.find((c) => c.type === 'expense' && /^(sim|phone|mobile)/i.test(c.name));
    if (sim) return { ...it, category: sim.id, state: 'filled', why: 'Suggested. Please check.' };
    return it;
  });
  return { items, known };
}

// Everything that was chosen together, as one import. files: what the readers gave back, one for each file.
// Each file gets: items (what is new in it), known (already entries), twice (also in a file before it) and old (the payment its products replace).
export function combine(files, here) {
  const mine = new Set(here.entries.map((e) => e.id)), seen = new Set(), olds = new Set();
  const list = files.map((data) => {
    const fresh = data.payments.filter((p) => !seen.has(p.id)), known = fresh.filter((p) => mine.has(p.id)).length, twice = data.payments.length - fresh.length;
    fresh.forEach((p) => seen.add(p.id));
    const old = data.order && fresh.length && !known && !twice ? paidAs(data.order, here.entries.filter((e) => !olds.has(e))) : null;
    if (old) olds.add(old);
    return { ...data, fresh, known, twice, old };
  });
  const waiting = list.filter((f) => f.order && !f.old && !f.known && !f.twice).map((f) => f.order);
  const { items } = prepare(list.flatMap((f) => f.fresh), olds.size ? { ...here, entries: here.entries.filter((e) => !olds.has(e)) } : here, waiting);
  for (const f of list) {
    const ids = new Set(f.fresh.map((p) => p.id)); delete f.fresh;
    f.items = items.filter((it) => ids.has(it.id));
    if (f.old && f.checked && here.categories.some((c) => c.id === f.old.category && c.type === 'expense')) for (const it of f.items) if (it.state === 'open') Object.assign(it, { category: f.old.category, state: 'filled', why: 'The category of the payment it replaces. Please check.' });
  }
  return { files: list, items };
}

// Which items change together with this one, because they are "always like this" too
export const alike = (items, it) => items.filter((x) => x !== it && x.type === it.type && x.key === it.key && x.state !== 'out');

// replaced: [{ old, items }], entries that some of these items take the place of
export function statementOps(items, here, now = Date.now(), replaced = []) {
  const catOf = (it) => here.categories.find((c) => c.id === it.category && c.type === it.type), ops = [], rules = new Map();
  const add = items.filter(catOf).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  add.forEach((it, i) => {
    const note = [it.shopAmount && `Paid ${formatMoney(it.shopAmount, it.shopCurrency)}`, it.message].filter(Boolean).join(', ').slice(0, LIMITS.note);
    ops.push({ do: 'set', col: 'entries', id: it.id, data: { type: it.type, date: it.date, what: clean(it.what).slice(0, LIMITS.what) || it.name, amount: it.amount, currency: it.currency,
      category: it.category, group: it.type === 'expense' ? catOf(it).group || 'living' : null, note, createdAt: now - add.length + i } });
  });
  for (const it of items) if (it.always && (it.category === SKIP || catOf(it))) {
    const what = clean(it.what).slice(0, LIMITS.what);
    rules.set(ruleId(it.type, it.key), { type: it.type, match: it.key, label: it.name, category: it.category, what: what === it.name ? '' : what });
  }
  for (const [id, data] of rules) {
    const old = here.rules.find((r) => r.id === id);
    if (!old || ['category', 'what'].some((f) => old[f] !== data[f])) ops.push({ do: 'set', col: 'rules', id, data });
  }
  for (const r of replaced) if (r.items.some((it) => add.includes(it))) ops.push({ do: 'delete', col: 'entries', id: r.old.id });
  return ops;
}

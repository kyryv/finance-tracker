// Reading files into the app. Two kinds:
//   version 1: "Download backup" of the old app (github.com/kyryv/finance_tracking), all amounts in CZK
//   version 2: "Download backup" of this app
// readFile() checks the file, makePlan() compares it with what is already here, planOps() gives the writes.
// Nothing is written before the person has seen the plan, and nothing in the app is ever deleted by an import.
import { isMonth, makeDate, daysIn, monthLabel } from './dates.js';
import { isCurrency, toMinor } from './money.js';
import { freeColor } from './colors.js';
import { categoryId, sameName, readEntry, readCategory, readBalance, readBox, readMove, readRule, LIMITS } from './model.js';

export const OLD_CURRENCY = 'CZK';
const FIELDS = ['type', 'date', 'what', 'amount', 'currency', 'toAmount', 'toCurrency', 'category', 'group', 'note'];
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const BOX = ['name', 'currency', 'goalAmount', 'goalMonths', 'goalGroup', 'by'];
const safeId = (v) => String(v).replace(/[^\w-]/g, '_').slice(0, 100);

export function readFile(source) {
  let json;
  try { json = JSON.parse(source.replace(/^\uFEFF/, '')); } catch { throw new Error('This file cannot be read. Choose a statement from PrivatBank (Excel) or MONETA (PDF), an invoice from Alza (PDF), or the .json file made by "Download backup".'); }
  if (json?.app !== 'finance-tracker') throw new Error('This is not a Finance Tracker backup. Choose the .json file made by "Download backup".');
  if (Array.isArray(json.transactions)) return readOld(json);
  if (json.version === 2 && Array.isArray(json.entries)) return readOwn(json);
  throw new Error('This backup is from a newer version of the app. Reload the page and try again.');
}

function readOld(json) {
  const problems = [], categories = [], entries = [], balances = [];
  const KIND = { Surviving: ['expense', 'surviving'], Living: ['expense', 'living'], Income: ['income', null] };
  const need = (name, type, group, sort) => {
    let c = categories.find((x) => x.type === type && sameName(x.name, name));
    if (!c) categories.push(c = { id: categoryId(type, name), name, type, group, sort: sort ?? categories.length });
    return c;
  };
  for (const c of Array.isArray(json.categories) ? json.categories : []) {
    const name = text(c?.name, LIMITS.category), kind = KIND[c?.kind];
    if (name && kind) need(name, kind[0], kind[1], Number.isFinite(c.sort) ? c.sort : undefined);
    else problems.push({ skipped: true, text: `A category could not be read${name ? `: "${name}"` : ''}.` });
  }
  const start = Date.parse(json.exportedAt) || 0;
  const used = new Set();
  json.transactions.forEach((t, i) => {
    const what = text(t?.what ?? t?.item, LIMITS.what);
    const name = `Entry ${i + 1}${what ? ` "${what}"` : ''}`;
    const skip = (why) => problems.push({ skipped: true, text: `${name}: ${why}` });
    const kind = KIND[t?.kind], amount = t?.amount === null || t?.amount === '' ? NaN : Number(t?.amount);
    if (!what) return skip('no description.');
    if (!isMonth(t.month)) return skip(`the month "${text(t.month, 20)}" is not valid.`);
    if (!kind) return skip(`the type "${text(t.kind, 20)}" is not known.`);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(toMinor(amount, OLD_CURRENCY))) return skip('the amount is not valid.');
    const [year, month] = t.month.split('-').map(Number);
    let day = t.day === null || t.day === undefined || t.day === '' ? null : Number(t.day);
    if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= daysIn(year, month))) {
      problems.push({ skipped: false, text: `${name}: ${monthLabel(t.month)} has no day ${text(t.day, 10)}. Imported without a day.` });
      day = null;
    }
    const [type, group] = kind;
    const category = need(text(t.category, LIMITS.category) || 'Other', type, group).id;
    let id = 'old-' + safeId(t.id ?? `row${i}`);
    while (used.has(id)) id += '_';
    used.add(id);
    entries.push({ id, type, date: makeDate(year, month, day), what, amount: toMinor(amount, OLD_CURRENCY), currency: OLD_CURRENCY,
      category, group, note: text(t.note, LIMITS.note), createdAt: Math.max(0, start - json.transactions.length + i) });
  });
  for (const s of Array.isArray(json.savings) ? json.savings : []) {
    const currency = text(s?.currency, 3).toUpperCase(), amount = Number(s?.amount);
    if (!isMonth(s?.month) || !isCurrency(currency) || !Number.isFinite(amount) || amount < 0) {
      problems.push({ skipped: true, text: `A savings balance could not be read (${text(s?.month, 10)} ${currency}).` });
    } else balances.push({ id: `${s.month}_${currency}`, month: s.month, currency, amount: toMinor(amount, currency) });
  }
  return { from: 'old', savedAt: json.exportedAt, entries, categories, balances, problems };
}

function readOwn(json) {
  const problems = [];
  const read = (list, reader, label) => (Array.isArray(list) ? list : []).flatMap((d, i) => {
    const item = typeof d?.id === 'string' && d.id && safeId(d.id) === d.id ? reader(d.id, d) : null;
    if (!item) problems.push({ skipped: true, text: `${label} ${i + 1} could not be read.` });
    return item ? [item] : [];
  });
  return { from: 'own', savedAt: json.exportedAt, problems,
    entries: read(json.entries, readEntry, 'Entry'), categories: read(json.categories, readCategory, 'Category'),
    balances: read(json.balances, readBalance, 'Savings balance'),
    boxes: read(json.boxes, readBox, 'Box'), moves: read(json.moves, readMove, 'Box entry'), rules: read(json.rules, readRule, 'Automatic choice'),
    currencies: Array.isArray(json.currencies) ? json.currencies.filter(isCurrency) : [] };
}

const differs = (a, b, fields) => fields.some((f) => a[f] !== b[f]);
const content = (e) => JSON.stringify([e.type, e.date, e.what.toLowerCase(), e.amount, e.currency, e.toAmount, e.toCurrency]);

export function makePlan(file, here) {
  // Categories: same id, else same name and type, else new.
  const target = new Map(), addCategories = [];
  for (const c of file.categories) {
    const found = here.categories.find((x) => x.id === c.id) || here.categories.find((x) => x.type === c.type && sameName(x.name, c.name));
    target.set(c.id, found ? found.id : c.id);
    // The old app had no colours
    if (!found) addCategories.push({ ...c, color: c.color ?? freeColor([...here.categories, ...addCategories]) });
  }
  const incoming = file.entries.map((e) => ({ ...e, category: target.get(e.category) ?? e.category }));

  // Entries: first by id. What is left is compared by content, one to one, because the old app gives
  // new ids to everything when a backup is restored in it.
  const mine = new Map(here.entries.map((e) => [e.id, e]));
  const same = [], changed = [], rest = [];
  for (const e of incoming) {
    const m = mine.get(e.id);
    if (!m) { rest.push(e); continue; }
    mine.delete(e.id);
    if (differs(m, e, FIELDS)) changed.push({ mine: m, file: e }); else same.push(e);
  }
  const twins = new Map();
  for (const m of mine.values()) twins.set(content(m), (twins.get(content(m)) || 0) + 1);
  const add = [];
  for (const e of rest) {
    const n = twins.get(content(e)) || 0;
    if (n) { twins.set(content(e), n - 1); same.push(e); } else add.push(e);
  }

  const have = new Map(here.balances.map((b) => [b.id, b]));
  const addBalances = file.balances.filter((b) => !have.has(b.id));
  const changedBalances = file.balances.filter((b) => have.has(b.id) && have.get(b.id).amount !== b.amount);
  const boxes = new Map((here.boxes || []).map((b) => [b.id, b])), moves = new Set((here.moves || []).map((m) => m.id));
  const addBoxes = (file.boxes || []).filter((b) => !boxes.has(b.id)), changedBoxes = (file.boxes || []).filter((b) => boxes.has(b.id) && differs(boxes.get(b.id), b, BOX));
  const known = new Set([...boxes.keys(), ...addBoxes.map((b) => b.id)]), addMoves = (file.moves || []).filter((m) => !moves.has(m.id) && known.has(m.box));
  const rules = new Set((here.rules || []).map((r) => r.id)), addRules = (file.rules || []).filter((r) => !rules.has(r.id)).map((r) => ({ ...r, category: target.get(r.category) ?? r.category }));
  const addCurrencies = (file.currencies || []).filter((c) => here.currencies && !here.currencies.includes(c));
  return { currencies: addCurrencies.length ? [...here.currencies, ...addCurrencies] : null, add, same, changed, addCategories, addBalances, changedBalances, addBoxes, changedBoxes, addMoves, addRules, problems: file.problems };
}

export function planOps(plan, { replace = false } = {}) {
  const set = (col) => ({ id, ...data }) => ({ do: 'set', col, id, data });
  const ops = [...plan.addCategories.map(set('categories')), ...plan.add.map(set('entries')), ...plan.addBalances.map(set('balances')), ...plan.addBoxes.map(set('boxes')), ...plan.addMoves.map(set('moves')), ...plan.addRules.map(set('rules'))];
  if (plan.currencies) ops.push({ do: 'set', col: 'settings', id: 'currencies', data: { codes: plan.currencies } });
  if (replace) {
    ops.push(...plan.changed.map(({ mine, file }) => set('entries')({ ...file, createdAt: mine.createdAt })));
    ops.push(...plan.changedBalances.map(set('balances')), ...plan.changedBoxes.map(set('boxes')));
  }
  return ops;
}

export const makeBackup = (here, now = new Date()) => ({
  app: 'finance-tracker', version: 2, exportedAt: now.toISOString(),
  entries: here.entries, categories: here.categories, balances: here.balances, boxes: here.boxes, moves: here.moves, rules: here.rules, currencies: here.currencies,
});

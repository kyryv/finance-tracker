import test from 'node:test';
import assert from 'node:assert/strict';
import { readAlza, isAlza, share } from '../docs/js/alza.js';
import { readPrivat, prepare, paidAs, statementOps, SKIP } from '../docs/js/statement.js';
import { DEFAULT_CATEGORIES, readEntry } from '../docs/js/model.js';
import { ORDER, place } from './tools/alza-page.mjs';
import { PAGES, place as moneta } from './tools/moneta-page.mjs';
import { statement } from './tools/make-xlsx.mjs';
const read = (more) => readAlza([place({ ...ORDER, ...more })]);
const FUN = DEFAULT_CATEGORIES.find((c) => c.name === 'Entertainment').id, base = { rules: [], categories: DEFAULT_CATEGORIES };
const entry = (id, date, amount, what, more) => ({ id, type: 'expense', date, what, amount, currency: 'CZK', category: FUN, group: 'living', note: '', createdAt: 0, ...more });
const added = (a) => statementOps(prepare(a.payments, { ...base, entries: [] }).items.map((i) => ({ ...i, category: FUN })), { ...base, entries: [] }).map((o) => readEntry(o.id, o.data));

test('Alza: products with names over two lines, quantity, discount and rounding shared', () => {
  const a = read();
  assert.deepEqual(a.payments.map((p) => [p.name, p.message]), [['Desk lamp EXAMPLE Bright 400 lm + bulb', undefined], ['USB cable EXAMPLE 2 m', '3 pieces'], ['Delivery to a box', undefined]]);
  assert.equal(a.payments.reduce((s, p) => s + p.amount, 0), 150000, 'exactly what was paid'); assert.equal(a.checked, true); assert.deepEqual(a.problems, []);
  assert.deepEqual(a.order, { total: 150000, currency: 'CZK', date: '2026-03-04', count: 3, cash: false }); assert.match(a.payments[0].kind, /900\sKč before the discount/);
  assert.ok(!/Surname|SECRET|9000000001/.test(JSON.stringify(a)), 'no buyer and no invoice number');
  assert.equal(new Set(a.payments.map((p) => p.id)).size, 3); assert.deepEqual(read().payments, a.payments); assert.notEqual(read({ number: '9000000002' }).payments[0].id, a.payments[0].id);
});
test('Alza: without a discount the prices stay as they are', () => {
  const a = read({ products: ORDER.products.slice(0, 2), rounding: '0,00', way: 'Hotově' });
  assert.deepEqual(a.payments.map((p) => [p.amount, p.kind]), [[90000, ''], [60050, '']]); assert.equal(a.order.cash, true);
});
test('Alza: what does not fit is said', () => {
  const wrong = read({ total: '1 700,50' }); assert.equal(wrong.checked, false); assert.match(wrong.check, /1.700\.50.*1.500\.50/);
  assert.throws(() => read({ kind: 'Zálohová faktura' }), /advance invoice/); assert.throws(() => read({ products: [['AB', ['Lamp'], '1', '- 900,00']], total: '- 900,00', rounding: '0,00' }), /money back/);
  const advance = read({ products: [...ORDER.products.slice(0, 2), ['Z', ['Uhrazená záloha'], '1', '- 1 500,50']], total: '0,00', rounding: '0,00' }); assert.equal(advance.checked, true); assert.equal(advance.order.total, 150050);
  assert.equal(isAlza([place()]), true); assert.equal(isAlza(PAGES.map((p, i) => moneta(p, !i))), false);
});
test('Alza: a table that goes on on the next page', () => {
  const all = place(), cut = all.find((t) => t.s === 'CD200').y - 2, two = [all.filter((t) => t.y < cut), all.filter((t) => t.y >= cut).map((t) => ({ ...t, y: t.y - cut + 30 }))];
  const a = readAlza(two); assert.equal(a.checked, true); assert.deepEqual(a.payments.map((p) => p.amount), read().payments.map((p) => p.amount));
});
test('share: always adds up', () => {
  for (const [p, t] of [[[1, 1, 1], 100], [[90000, 60050, 10000], 150000], [[5], 4], [[3, 3], 7]]) { const s = share(p, t); assert.equal(s.reduce((a, b) => a + b, 0), t); assert.ok(s.every((x) => x >= 0)); }
});
test('order and bank: the invoice finds the bank payment and replaces it', () => {
  const { order, payments } = read(), bank = entry('mb-1', '2026-02-27', 150000, 'ALZA.CZ');
  assert.equal(paidAs(order, [entry('mb-0', '2026-03-04', 1, 'x'), bank]), bank); assert.equal(paidAs(order, [entry('mb-1', '2026-02-01', 150000, 'ALZA.CZ')]), null, 'too long ago');
  assert.equal(paidAs(order, [entry('mb-1', '2026-02-27', 150000, 'OTHER SHOP')]), null); assert.ok(paidAs(order, [entry('mb-1', '2026-03-03', 150000, 'Renamed')]));
  assert.ok(paidAs(order, [entry('pb-1', '2026-03-04', 300000, 'ALZA', { currency: 'UAH', note: 'Paid 1\u00a0500\u00a0Kč' })]), 'paid with a card in hryvnias'); assert.equal(paidAs(order, [entry('al-x-150000-0', '2026-03-04', 150000, 'Alza')]), null);
  assert.ok(paidAs(order, [entry('hand', '2026-03-04', 150000, 'Things')])); assert.equal(paidAs({ ...order, count: 1 }, [entry('hand', '2026-03-04', 150000, 'Lamp')]), null, 'one product by hand: that is the same thing already');
  const here = { ...base, entries: [bank] }, items = prepare(payments, { ...here, entries: [] }).items.map((i) => ({ ...i, category: FUN })), ops = statementOps(items, here, 1, bank);
  assert.deepEqual(ops.map((o) => o.do), ['set', 'set', 'set', 'delete']); assert.equal(ops[3].id, 'mb-1'); assert.equal(statementOps(items.map((i) => ({ ...i, category: SKIP })), here, 1, bank).length, 0, 'nothing added: nothing is deleted');
});
test('order and bank: the statement finds the order, once, also when a product was changed or left out', () => {
  const entries = added(read()).slice(0, 2); entries[0].amount = 5; entries[0].what = 'Lamp';
  const pay = (list) => prepare(readPrivat(statement(list)).payments, { ...base, entries }).items;
  const [a, b] = pay([['01.03.2026 10:00:00', 'x', 'ALZA.CZ, Praha', -3000, 1500, 'CZK'], ['01.03.2026 11:00:00', 'x', 'ALZA.CZ, Praha', -3000, 1500, 'CZK']]);
  assert.equal(a.category, SKIP); assert.match(a.why, /Alza order with 2 products/); assert.equal(b.state, 'open');
  assert.equal(pay([['01.03.2026 10:00:00', 'x', 'OTHER', -3000, 1500, 'CZK']])[0].state, 'open');
  assert.equal(prepare(read().payments, { ...base, entries: added(read()) }).known, 3);
});

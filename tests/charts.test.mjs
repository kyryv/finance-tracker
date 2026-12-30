import test from 'node:test';
import assert from 'node:assert/strict';
import { spending, split, flow, windowOf, ticks, ringHtml, flowHtml, flowTable } from '../docs/js/charts.js';
import { overview } from '../docs/js/rates.js';

const rate = (from, to) => (from === to ? 1 : { 'UAH CZK': 0.5123, 'EUR CZK': 24.37 }[`${from} ${to}`] ?? null);
const e = (category, amount, o = {}) => ({ type: 'expense', date: '2026-12-10', what: 'x', amount, currency: 'CZK', category, group: 'living', ...o });
const sum = (list) => list.reduce((a, x) => a + x.amount, 0);

test('spending: only expenses, the biggest first, exact when nothing is converted', () => {
  const all = [e('food', 1050), e('rent', 900000), e('food', 25), e('pay', 5000000, { type: 'income', group: null }), e('', 700000, { type: 'exchange', toAmount: 1, toCurrency: 'UAH', group: null })];
  assert.deepEqual(spending(all, 'CZK', rate, overview(all, 'CZK', rate)), [{ category: 'rent', amount: 900000 }, { category: 'food', amount: 1075 }]);
});
test('rounded estimates still add up to the total', () => {
  let seed = 7; const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const all = Array.from({ length: 1 + random(25) }, () => e('c' + random(9), 1 + random(90000), { currency: ['CZK', 'UAH', 'EUR'][random(3)], group: random(2) ? 'living' : 'surviving' }));
    const o = overview(all, 'CZK', rate), list = spending(all, 'CZK', rate, o);
    assert.equal(sum(list), o.spent); assert.ok(list.every((x) => x.amount >= 0), JSON.stringify(list));
  }
});
test('an entry without a rate is left out, as in the total', () => {
  const all = [e('a', 1000), e('b', 1000, { currency: 'JPY' })], o = overview(all, 'CZK', rate);
  assert.deepEqual(spending(all, 'CZK', rate, o).map((x) => x.category), ['a']); assert.equal(o.missing.get('JPY'), 1);
});
test('seven slices at most, the small ones together', () => {
  const list = (n) => Array.from({ length: n }, (_, i) => ({ category: 'c' + i, amount: 100 - i }));
  assert.equal(split(list(7)).small.length, 0); assert.equal(split(list(8)).big.length, 6); assert.equal(split(list(8)).small.length, 2);
  const html = ringHtml(list(9), 'CZK', true, (id) => ({ name: id === 'c0' ? '<b>x' : id, color: 'navy' }));
  assert.equal(html.match(/<path/g).length, 7); assert.match(html, /Other, 3 small ones/); assert.ok(!html.includes('<b>x')); assert.ok(!html.includes('NaN'));
  assert.equal(ringHtml([], 'CZK', true, () => null), ''); assert.match(ringHtml(list(1), 'CZK', true, () => null), /No category/);
});
test('cash flow: each month its own sums, empty months stay', () => {
  const all = [e('a', 1000), e('p', 5000, { type: 'income', group: null, date: '2026-10' }), e('b', 1000, { currency: 'UAH', date: '2026-10-02' })];
  const f = flow(all, ['2026-10', '2026-11', '2026-12'], 'CZK', rate);
  assert.deepEqual([...f].map(([m, o]) => [m, o.earned, o.spent, o.exact]), [['2026-10', 5000, 500, false], ['2026-11', 0, 0, true], ['2026-12', 0, 1000, true]]);
  assert.match(flowHtml(f, '2026-11', 'CZK'), /data-m="2026-11" aria-current/); assert.match(flowTable(f, 'CZK'), /-10|−10/);
  assert.ok(!flowHtml(flow([], ['2026-12'], 'CZK', rate), 'all', 'CZK').includes('NaN'));
});
test('which months are shown', () => {
  const m = Array.from({ length: 20 }, (_, i) => `m${i}`);
  assert.deepEqual(windowOf(m, 'all', 6), m.slice(14)); assert.deepEqual(windowOf(m, 'm15', 6), m.slice(14));
  assert.deepEqual(windowOf(m, 'm0', 6), m.slice(0, 6)); assert.deepEqual(windowOf(m.slice(0, 3), 'm1', 6), m.slice(0, 3));
  for (const x of m) { const w = windowOf(m, x, 6); assert.ok(w.length === 6 && w.includes(x), x); }
});
test('the scale has round steps and covers the highest column', () => {
  assert.deepEqual(ticks(30500), [0, 10000, 20000, 30000, 40000]); assert.deepEqual(ticks(100), [0, 25, 50, 75, 100]); assert.deepEqual(ticks(0), [0, 1]);
  for (const x of [0.3, 1, 7, 99, 101, 1234567]) { const t = ticks(x); assert.ok(t.at(-1) >= x * 0.999999 && t.length <= 6 && t.length >= 3, `${x}: ${t}`); }
});

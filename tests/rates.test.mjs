import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRates, overview, shiftDay, convert } from '../docs/js/rates.js';
import { totals, readEntry } from '../docs/js/model.js';

const PER_EURO = { CZK: 25, UAH: 50, JPY: 175 };
// A pretend service: the rate grows by 0.01 each day of the month, so days can be told apart.
function world({ today = '2026-12-29', gap = () => false } = {}) {
  const w = { asked: [], saved: {}, down: false, time: 1e12, today };
  w.make = () => makeRates({ today: () => w.today, now: () => w.time,
    storage: { load: (c) => (w.saved[c] ? JSON.parse(w.saved[c]) : null), save: (c, d) => { w.saved[c] = JSON.stringify(d); } },
    get: async (url) => {
      const q = new URL(url).searchParams; w.asked.push(`${q.get('from')} ${q.get('to')} ${q.get('quotes')}`);
      if (w.down) throw new Error('offline');
      const list = q.get('quotes').split(','), bad = list.find((c) => !PER_EURO[c]);
      if (bad) return { status: 422, json: { message: `invalid currency: ${bad}` } };
      const json = [];
      for (let d = q.get('from'); d <= q.get('to') && d <= w.today; d = shiftDay(d, 1)) if (!gap(d)) for (const c of list) json.push({ date: d, quote: c, rate: PER_EURO[c] + +d.slice(8) / 100 });
      return { status: 200, json };
    } });
  return w;
}
const e = (o) => ({ type: 'expense', date: '2026-12-10', what: 'x', amount: 10000, currency: 'UAH', group: 'living', ...o });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);

test('each entry uses the rate of its own day', async () => {
  const w = world(), r = w.make();
  await r.ensure([e()], 'CZK');
  assert.deepEqual(w.asked, ['2025-12-22 2026-12-29 CZK,UAH']);
  near(r.rate('UAH', 'CZK', '2026-12-10'), 25.1 / 50.1);
  near(r.rate('UAH', 'CZK', '2026-03-01'), 25.01 / 50.01);
  near(r.rate('EUR', 'CZK', '2026-12-10'), 25.1); near(r.rate('CZK', 'EUR', '2026-12-10'), 1 / 25.1);
  assert.equal(r.rate('CZK', 'CZK', '1999-01-01'), 1);
});
test('no day: the average of the month; a future day: the newest rate; a gap: the day before', async () => {
  const w = world({ gap: (d) => d === '2026-11-15' || d === '2026-01-01' }), r = w.make();
  await r.ensure([e()], 'EUR');
  near(r.rate('EUR', 'UAH', '2026-10'), 50.16);
  near(r.rate('EUR', 'UAH', '2027-02-01'), 50.29);
  near(r.rate('EUR', 'UAH', '2026-11-15'), 50.14);
  near(r.rate('EUR', 'UAH', '2026-01-01'), 50.31);
  assert.equal(r.rate('EUR', 'UAH', '2024-05-05'), null);
});
test('rates are asked for once, kept on the device, and continued later', async () => {
  const w = world(); await w.make().ensure([e()], 'CZK');
  await w.make().ensure([e()], 'CZK'); assert.equal(w.asked.length, 1);
  w.today = '2026-12-31'; w.time += 2 * 86400e3; await w.make().ensure([e()], 'CZK');
  assert.equal(w.asked[1], '2026-12-24 2026-12-31 CZK,UAH');
});
test('nothing is asked for when there is nothing to convert', async () => {
  const w = world(); await w.make().ensure([e({ currency: 'CZK' })], 'CZK'); assert.equal(w.asked.length, 0);
});
test('on the first days of a year the last rates of the old year are used', async () => {
  const w = world({ today: '2027-01-02', gap: (d) => d >= '2027-01-01' }), r = w.make();
  await r.ensure([e({ date: '2027-01-02' })], 'CZK'); near(r.rate('EUR', 'UAH', '2027-01-02'), 50.31);
});
test('without a connection it says so, waits a minute, and tries again', async () => {
  const w = world(), r = w.make(); w.down = true;
  await r.ensure([e()], 'CZK'); assert.equal(r.status, 'failed');
  await r.ensure([e()], 'CZK'); assert.equal(w.asked.length, 1);
  w.down = false; w.time += 61e3; await r.ensure([e()], 'CZK'); assert.equal(r.status, 'ok'); assert.ok(r.rate('UAH', 'CZK', '2026-12-10'));
});
test('an unknown currency does not block the others', async () => {
  const w = world(), r = w.make();
  await r.ensure([e(), e({ currency: 'XXX' })], 'CZK');
  assert.ok(r.rate('UAH', 'CZK', '2026-12-10')); assert.equal(r.rate('XXX', 'CZK', '2026-12-10'), null); assert.equal(r.status, 'ok');
  const n = w.asked.length; await r.ensure([e({ currency: 'XXX' })], 'CZK'); assert.equal(w.asked.length, n);
});
test('amounts without a smaller unit', () => { near(convert(7000, 'JPY', 'CZK', 0.14), 98000); near(convert(98000, 'CZK', 'JPY', 50), 49000); });

const half = (a, b) => (a === b ? 1 : a === 'XXX' ? null : 0.5);
test('the overview: estimates in whole units that add up, exchanges left out, missing entries named', () => {
  const o = overview([e({ amount: 333 }), e({ amount: 555, group: 'surviving' }), e({ type: 'income', group: null, amount: 1000000 }),
    e({ type: 'exchange', group: null, toAmount: 5, toCurrency: 'CZK' }), e({ currency: 'XXX' })], 'CZK', half);
  assert.deepEqual([o.surviving, o.living, o.spent, o.earned, o.exact], [300, 200, 500, 500000, false]);
  assert.deepEqual([...o.missing], [['XXX', 1]]);
});
test('the overview of one currency is exact', () => {
  const o = overview([e({ currency: 'CZK', amount: 8995 }), e({ currency: 'CZK', amount: 1 })], 'CZK', half);
  assert.equal(o.spent, 8996); assert.equal(o.exact, true); assert.equal(o.missing.size, 0);
});
test('an exchange is neither spending nor income', () => {
  const x = { type: 'exchange', date: '2026-12-01', what: 'Exchange', amount: 1000000, currency: 'CZK', toAmount: 2010000, toCurrency: 'UAH', createdAt: 0 };
  const read = readEntry('1', x);
  assert.equal(read.toAmount, 2010000); assert.equal(read.group, null);
  assert.equal('toAmount' in readEntry('2', { ...x, type: 'expense' }), false);
  for (const bad of [{ toCurrency: 'CZK' }, { toAmount: 0 }, { toAmount: undefined }, { toCurrency: null }]) assert.equal(readEntry('1', { ...x, ...bad }), null);
  const t = totals([read]);
  assert.equal(t.get('CZK').exchanged, -1000000); assert.equal(t.get('UAH').exchanged, 2010000); assert.equal(t.get('CZK').spent + t.get('UAH').earned, 0);
});
test('euro is the base, so with only euro entries the other currency still needs rates', async () => {
  const w = world(), r = w.make(); await r.ensure([e({ currency: 'EUR' })], 'CZK');
  assert.deepEqual(w.asked, ['2025-12-22 2026-12-29 CZK']); near(r.rate('EUR', 'CZK', '2026-12-10'), 25.1);
});

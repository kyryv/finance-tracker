import test from 'node:test';
import assert from 'node:assert/strict';
import { readMoneta, shopName } from '../docs/js/moneta.js';
import { isCovered } from '../docs/js/pdf.js';
import { prepare, statementOps, SKIP } from '../docs/js/statement.js';
import { DEFAULT_CATEGORIES } from '../docs/js/model.js';
import { PAGES, place } from './tools/moneta-page.mjs';
const pages = () => PAGES.map((p, i) => place(p, !i));
const without = (test) => pages().map((p) => p.filter((t) => !test(t.s)));

test('MONETA: all payments of all pages, with sign, shop and message', () => {
  const s = readMoneta(pages());
  assert.deepEqual(s.payments.map((p) => [p.date, p.type, p.amount, p.currency, p.name]), [['2026-03-05', 'expense', 15000, 'CZK', 'TOPUP.EXAMPLE'], ['2026-03-06', 'expense', 2050, 'CZK', 'OBCHOD'], ['2026-03-09', 'income', 1200000, 'CZK', 'Example Company'],
    ['2026-03-10', 'expense', 150000, 'CZK', 'Cash withdrawal'], ['2026-03-11', 'expense', 9990, 'CZK', 'OBCHOD'], ['2026-03-12', 'expense', 64000, 'CZK', 'SECRET CLINIC']]);
  assert.equal(s.checked, true); assert.deepEqual(s.problems, []); assert.equal(s.payments[1].key, s.payments[4].key);
  assert.equal(s.payments[2].message, 'March 2026'); assert.equal(new Set(s.payments.map((p) => p.id)).size, 6);
  assert.ok(!/22334455|123456789|Surname/.test(JSON.stringify(s)), 'no account numbers and no name of the owner');
});
test('MONETA: something missing is noticed', () => {
  const lost = readMoneta(without((s) => s === '- 99,90')); assert.equal(lost.payments.length, 5); assert.equal(lost.checked, false); assert.match(lost.problems[0], /Page 2, 11\.03\.2026/); assert.match(lost.check, /says 6 payments.*read 5/);
  assert.match(readMoneta(without((s) => /^Celkový|^Součet/.test(s))).check, /could not check itself/);
  const cur = readMoneta(without((s) => /měny/.test(s))); assert.equal(cur.payments[0].currency, 'CZK'); assert.match(cur.problems[0], /currency/);
  assert.equal(readMoneta(without((s) => /SECRET/.test(s))).payments[5].name, 'PLATBA KARTOU V ČR');
  assert.equal(new Set(readMoneta(without((s) => /SECRET|EXAMPLE PRAHA/.test(s))).payments.map((p) => p.key)).size, 5, 'without a name: no shared choice');
  assert.throws(() => readMoneta([[]]), /not an account statement/); assert.throws(() => readMoneta([[{ s: 'Hello', x: 1, y: 1, w: 9, h: 9 }]]), /not an account statement/);
});
test('MONETA: into entries, cash is left out, again adds nothing', () => {
  const here = { entries: [], rules: [], categories: DEFAULT_CATEGORIES }, { items } = prepare(readMoneta(pages()).payments, here);
  assert.deepEqual([items[3].state, items[3].category], ['out', SKIP]); assert.match(items[3].why, /not an expense/); assert.equal(statementOps(items, here).length, 0); items[2].category = DEFAULT_CATEGORIES.find((c) => c.name === 'Earnings').id;
  const [op] = statementOps(items, here); assert.equal(op.data.note, 'March 2026'); assert.equal(op.data.amount, 1200000);
  assert.equal(prepare(readMoneta(pages()).payments, { ...here, entries: [{ id: op.id, ...op.data }] }).known, 1);
});
test('names of shops', () => {
  for (const [a, b] of [['OBCHOD 101 Brno - Sever CZ', 'OBCHOD'], ['Kavarna dekuje za nakup Brno 3 C', 'Kavarna'], ['EXAMPLE.CZ PRAHA 3 CZ', 'EXAMPLE.CZ'], ['MENSA EXAMPLE Praha 3 CZ', 'MENSA EXAMPLE'], ['99 Shop Brno CZ', '99 Shop Brno'], ['Praha CZ', 'Praha']]) assert.equal(shopName(a), b);
});
test('covered text is recognised in the picture', () => {
  const W = 100, H = 30, pic = (color) => { const p = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = color(x, y); if (c) p.set(c, (y * W + x) * 4); } return p; };
  const box = { x: 5, y: 22, w: 90, h: 16 }, ink = (x, y) => y > 10 && y < 22 && x % 5 < 2 && [0, 0, 0, 255];
  assert.equal(isCovered(pic(ink), W, H, box), false);
  for (const c of [[200, 30, 30, 255], [0, 0, 0, 255], [255, 255, 255, 255], [240, 240, 240, 255]]) assert.equal(isCovered(pic(() => c), W, H, box), true, c.join());
  assert.equal(isCovered(pic((x, y) => (x > 40 && x < 75 ? [200, 30, 30, 255] : ink(x, y))), W, H, box), true, 'only a part is covered'); assert.equal(isCovered(pic((x, y) => (x > 40 ? [255, 255, 255, 255] : ink(x, y))), W, H, box), true, 'half white');
});

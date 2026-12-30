import { dateText } from '../docs/js/daypick.js';
import { shiftDay } from '../docs/js/dates.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, formatMoney, formatNumber, toMinor, editable } from '../docs/js/money.js';
import { isDate, shiftMonth, daysIn, dayLabel, today } from '../docs/js/dates.js';
import { matches, usual } from '../docs/js/suggest.js';
import { totals, byNewest, readEntry, DEFAULT_CATEGORIES } from '../docs/js/model.js';

test('amounts are read the way people write them', () => {
  for (const [s, n] of [['85', 8500], ['85,5', 8550], ['85.50', 8550], ['1 250,50', 125050], ['1\u00a0250', 125000], ['1,250.50', 125050],
    ['1.250,50', 125050], ['1,250,000', 125000000], ['1.250.000,99', 125000099], ['0,01', 1], ['.5', 50], ['12.', 1200]]) assert.equal(parseAmount(s, 'CZK'), n, s);
  assert.equal(parseAmount('7000', 'JPY'), 7000);
  for (const s of ['', '0', '0.00', '-5', 'abc', '1.250', '1,250', '1.2.3', '1,2,3', '12,34,56.7', '.', '99999999999999']) assert.throws(() => parseAmount(s, 'CZK'), Error, s);
  assert.throws(() => parseAmount('70.5', 'JPY'), /no decimals/);
});
test('amounts are shown without losing anything', () => {
  assert.equal(formatMoney(125050, 'CZK'), '1\u00a0250.50\u00a0Kč');
  assert.equal(formatMoney(7000, 'JPY'), '7\u00a0000\u00a0¥');
  assert.equal(formatNumber(-100000000, 'CZK'), '−1\u00a0000\u00a0000');
  assert.equal(formatNumber(5, 'CZK'), '0.05');
  for (const n of [1, 99, 100, 101, 123456789]) assert.equal(parseAmount(editable(n, 'CZK'), 'CZK'), n);
});
test('decimal numbers become exact amounts', () => {
  assert.equal(toMinor(0.1 + 0.2, 'CZK'), 30);
  assert.equal(toMinor(1.005, 'CZK'), 101);
  assert.equal(toMinor(19.99, 'CZK'), 1999);
  assert.equal(toMinor(7000, 'JPY'), 7000);
});
test('dates', () => {
  assert.ok(isDate('2024-02-29')); assert.ok(isDate('2026-12'));
  for (const s of ['2026-02-29', '2026-11-31', '2026-13', '2026-1-1', '', null, '2026-12-00', '12.12.2026']) assert.equal(isDate(s), false, String(s));
  assert.equal(shiftMonth('2026-12', 1), '2027-01'); assert.equal(shiftMonth('2026-01', -1), '2025-12'); assert.equal(shiftMonth('2026-05', -17), '2024-12');
  assert.equal(daysIn(2026, 11), 30);
  assert.equal(dayLabel('2026-12-29'), 'Tuesday 29 December');
  assert.equal(today(new Date(2026, 0, 5, 0, 1)), '2026-01-05');
});
test('totals never mix currencies', () => {
  const e = (type, amount, currency, group) => ({ type, amount, currency, group });
  const t = totals([e('expense', 100, 'CZK', 'living'), e('expense', 50, 'CZK', 'surviving'), e('income', 500, 'CZK', null), e('expense', 7, 'UAH', 'living')]);
  assert.deepEqual(t.get('CZK'), { earned: 500, spent: 150, surviving: 50, living: 100, exchanged: 0, count: 3 });
  assert.equal(t.get('UAH').spent, 7);
});
test('entries without a day come last in their month', () => {
  const list = ['2026-11', '2026-12-01', '2026-12', '2026-11-30'].map((date, i) => ({ id: String(i), date, createdAt: 0 }));
  assert.deepEqual(list.sort(byNewest).map((e) => e.date), ['2026-12-01', '2026-12', '2026-11-30', '2026-11']);
});
test('damaged items are noticed', () => {
  const good = { type: 'expense', date: '2026-12-01', what: 'x', amount: 100, currency: 'CZK', category: 'c', group: 'living' };
  assert.ok(readEntry('1', good));
  for (const bad of [{ amount: 1.5 }, { amount: '100' }, { date: '2026-02-30' }, { currency: 'kc' }, { type: 'x' }, { what: '' }]) assert.equal(readEntry('1', { ...good, ...bad }), null);
});
test('default categories have different ids', () => assert.equal(new Set(DEFAULT_CATEGORIES.map((c) => c.id)).size, DEFAULT_CATEGORIES.length));
test('suggestions: the start of the name first, then the start of a word, then anywhere', () => {
  const names = ['To UKR father', 'Paul', 'Billa', 'Print paper Andrij', 'Litacka', 'Супермаркет'];
  assert.deepEqual(matches(names, 'pa'), ['Paul', 'Print paper Andrij']);
  assert.deepEqual(matches(names, 'il'), ['Billa']);
  assert.deepEqual(matches(names, 'СУП'), ['Супермаркет']);
  assert.deepEqual(matches(names, ' '), []); assert.deepEqual(matches(names, 'paul'), []);
  assert.equal(matches(Array.from({ length: 20 }, (_, i) => 'a' + i), 'a').length, 6);
});
test('suggestions are found without the marks on letters', () => {
  assert.deepEqual(matches(['Káva', 'Čaj'], 'kav'), ['Káva']); assert.deepEqual(matches(['Káva', 'Čaj'], 'ca'), ['Čaj']);
});
test('usual names: the most used lately first, with the details of the newest entry', () => {
  const e = (date, what, amount, more) => ({ type: 'expense', date, what, amount, currency: 'CZK', category: 'c1', ...more });
  const list = [e('2026-12-20', 'Tea', 4500), e('2026-12-10', 'Rent', 950000), e('2026-12-09', 'tea', 4000, { category: 'c2' }), e('2026-11-10', 'Rent', 950000), e('2026-11-09', 'Rent', 900000),
    e('2026-01-02', 'Skis', 1), e('2026-01-01', 'Skis', 1), e('2025-12-31', 'Skis', 1), e('2025-12-30', 'Skis', 1), e('2026-12-01', 'Salary', 1, { type: 'income' })];
  const got = usual(list, 'expense', '2026-12-30');
  assert.deepEqual(got.map((x) => x.name), ['Rent', 'Tea', 'Skis']);
  assert.deepEqual(got.map((x) => x.regular), [true, false, true]);
  assert.equal(got[1].category, 'c1'); assert.equal(got[1].amount, 4500);
  assert.equal(usual([e('2026-12-02', 'X', 100), e('2026-12-01', 'X', 100, { currency: 'UAH' })], 'expense', '2026-12-30')[0].regular, false);
});
test('the date button says the day in short words', () => {
  const now = '2026-01-01', says = (d) => dateText(d, now);
  assert.deepEqual(['2026-01-01', '2025-12-31', '2025-12-29', '2026-01-05', '2025-12', ''].map(says), ['Today', 'Yesterday', 'Mon 29 Dec 2025', 'Mon 5 Jan', 'No day, Dec 2025', 'Choose a day']);
  assert.equal(shiftDay('2028-02-28', 1), '2028-02-29'); assert.equal(shiftDay('2026-03-29', 1), '2026-03-30');
});

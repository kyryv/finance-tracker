import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, makePlan, planOps, makeBackup } from '../docs/js/importer.js';
import { DEFAULT_CATEGORIES, totals } from '../docs/js/model.js';

const old = (transactions, extra = {}) => JSON.stringify({ app: 'finance-tracker', version: 1, exportedAt: '2026-12-29T10:00:00.000Z',
  categories: [{ name: 'Rent', kind: 'Surviving', sort: 0 }, { name: 'Кава', kind: 'Living', sort: 1 }, { name: 'Earnings', kind: 'Income', sort: 2 }],
  transactions, savings: [{ month: '2026-11', currency: 'JPY', amount: 7000 }, { month: '2026-11', currency: 'CZK', amount: 25000.5 }], ...extra });
const row = (o = {}) => ({ id: 'a1', month: '2026-11', day: 3, item: 'Rent', category: 'Rent', kind: 'Surviving', amount: 12000, note: '', ...o });
const empty = () => ({ entries: [], categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })), balances: [] });
const apply = (here, ops) => {
  const out = { entries: [...here.entries], categories: [...here.categories], balances: [...here.balances] };
  for (const o of ops) out[o.col] = [...out[o.col].filter((x) => x.id !== o.id), { id: o.id, ...o.data }];
  return out;
};
const run = (here, text, opts) => apply(here, planOps(makePlan(readFile(text), here), opts));

test('an old backup comes in complete', () => {
  const here = run(empty(), old([row(), row({ id: 'a2', day: null, item: 'Latte', category: 'Кава', kind: 'Living', amount: 85.9, note: 'with Olha' }),
    row({ id: 'a3', item: 'Salary', category: 'Earnings', kind: 'Income', amount: 30000 })]));
  assert.equal(here.entries.length, 3);
  const latte = here.entries.find((e) => e.what === 'Latte');
  assert.equal(latte.date, '2026-11'); assert.equal(latte.amount, 8590); assert.equal(latte.currency, 'CZK'); assert.equal(latte.group, 'living'); assert.equal(latte.note, 'with Olha');
  assert.equal(here.categories.find((c) => c.id === latte.category).name, 'Кава');
  assert.equal(here.categories.length, DEFAULT_CATEGORIES.length + 1);
  assert.deepEqual(totals(here.entries).get('CZK'), { earned: 3000000, spent: 1208590, surviving: 1200000, living: 8590, exchanged: 0, count: 3 });
  assert.deepEqual(here.balances.map((b) => [b.id, b.amount]), [['2026-11_JPY', 7000], ['2026-11_CZK', 2500050]]);
});
test('a new category gets a colour that is not used yet', () => {
  const cats = run(empty(), old([])).categories;
  assert.equal(new Set(cats.map((c) => c.color)).size, cats.length);
});
test('importing the same file twice adds nothing', () => {
  const file = old([row(), row({ id: 'a2' })]);           // two equal rents are two entries
  const here = run(empty(), file);
  assert.equal(here.entries.length, 2);
  const plan = makePlan(readFile(file), here);
  assert.equal(plan.same.length, 2);
  assert.equal(planOps(plan, { replace: true }).length, 0);
});
test('a later backup adds only what is new', () => {
  const here = run(empty(), old([row()]));
  const plan = makePlan(readFile(old([row(), row({ id: 'b', item: 'Lamp' })])), here);
  assert.deepEqual(plan.add.map((e) => e.what), ['Lamp']);
});
test('new ids after a restore in the old app are recognised by content, one to one', () => {
  const here = run(empty(), old([row(), row({ id: 'a2' })]));
  const plan = makePlan(readFile(old([row({ id: 'x' }), row({ id: 'y' }), row({ id: 'z' })])), here);
  assert.equal(plan.same.length, 2); assert.equal(plan.add.length, 1);
});
test('a change is kept unless the person chooses the file', () => {
  const here = run(empty(), old([row()]));
  here.entries[0] = { ...here.entries[0], amount: 1, createdAt: 5 };
  assert.equal(run(here, old([row()])).entries[0].amount, 1);
  const replaced = run(here, old([row()]), { replace: true }).entries[0];
  assert.equal(replaced.amount, 1200000); assert.equal(replaced.createdAt, 5);
});
test('a renamed category is still recognised', () => {
  const here = run(empty(), old([row()]));
  here.categories = here.categories.map((c) => (c.name === 'Rent' ? { ...c, name: 'Flat' } : c));
  const plan = makePlan(readFile(old([row()])), here);
  assert.equal(plan.addCategories.filter((c) => c.name === 'Rent').length, 0); assert.equal(plan.same.length, 1);
});
test('a day that does not exist is reported and the entry is kept', () => {
  const file = readFile(old([row({ day: 31 })]));
  assert.equal(file.entries[0].date, '2026-11'); assert.equal(file.problems[0].skipped, false); assert.match(file.problems[0].text, /no day 31/);
});
test('unreadable rows are reported, the rest is imported', () => {
  const file = readFile(old([row(), row({ item: '' }), row({ month: '2026-13' }), row({ kind: '?' }), row({ amount: 'x' }), row({ amount: null }), row({ amount: -1 }), null]));
  assert.equal(file.entries.length, 1); assert.equal(file.problems.filter((p) => p.skipped).length, 7);
});
test('entries with the same or no id are all kept', () => {
  assert.equal(new Set(readFile(old([row(), row(), row({ id: undefined }), row({ id: 'a/b' })])).entries.map((e) => e.id)).size, 4);
});
test('an income entry in a spending category gets an income category', () => {
  const file = readFile(old([row({ kind: 'Income' })]));
  assert.equal(file.categories.find((c) => c.id === file.entries[0].category).type, 'income');
});
test('our own backup gives back exactly the same data', () => {
  const here = run(empty(), old([row(), row({ id: 'a2', day: null })]));
  const text = JSON.stringify(makeBackup(here));
  assert.deepEqual(run({ entries: [], categories: [], balances: [] }, text), here);
  assert.equal(planOps(makePlan(readFile(text), here), { replace: true }).length, 0);
});
test('other files are refused with a reason', () => {
  assert.throws(() => readFile('hello'), /cannot be read/);
  assert.throws(() => readFile('{"a":1}'), /not a Finance Tracker backup/);
  assert.throws(() => readFile('{"app":"finance-tracker","version":3}'), /newer version/);
});
test('a backup brings its currencies back and removes none', () => {
  const file = readFile(JSON.stringify(makeBackup({ ...empty(), currencies: ['CZK', 'PLN'] })));
  const ops = planOps(makePlan(file, { ...empty(), currencies: ['UAH', 'CZK'] }));
  assert.deepEqual(ops, [{ do: 'set', col: 'settings', id: 'currencies', data: { codes: ['UAH', 'CZK', 'PLN'] } }]);
  assert.deepEqual(planOps(makePlan(file, { ...empty(), currencies: ['PLN', 'CZK'] })), []);
});

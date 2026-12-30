import test from 'node:test';
import assert from 'node:assert/strict';
import { memory } from '../docs/js/memory.js';
import * as store from '../docs/js/store.js';
import { demoData } from '../docs/js/demo.js';
import { readEntry, DEFAULT_CATEGORIES } from '../docs/js/model.js';
const go = (s, fail = () => {}) => store.start(s, { change() {}, fail });
const none = () => ({ entries: [], categories: [], balances: [] });

test('the first start creates the categories, once', () => {
  go(memory(none()));
  assert.equal(store.state.categories.length, DEFAULT_CATEGORIES.length); assert.ok(store.state.ready);
});
test('an empty copy without a connection is not taken for a new account', () => {
  const writes = [];
  go({ watch: (c, cb) => { cb({ docs: [], fromServer: false, pending: false }); return () => {}; }, write: async (o) => writes.push(o) });
  assert.equal(writes.length, 0); assert.equal(store.state.ready, false);
});
test('add, change, delete and undo', () => {
  go(memory(none()));
  const e = store.addEntry({ type: 'expense', date: '2026-12-01', what: 'Tea', amount: 500, currency: 'CZK', category: 'c', group: 'living', note: '' });
  store.changeEntry(e.id, { ...e, amount: 600 });
  assert.equal(store.state.entries[0].amount, 600);
  const gone = store.removeEntry(e.id);
  assert.equal(store.state.entries.length, 0);
  store.restoreEntry(gone);
  assert.deepEqual(store.state.entries, [gone]);
});
test('a change sends only the changed fields', () => {
  const real = memory(none()), sent = [];
  go({ ...real, write: (o) => { sent.push(o); return real.write(o); } });
  const e = store.addEntry({ type: 'expense', date: '2026-12-01', what: 'Tea', amount: 500, currency: 'CZK', category: 'c', group: 'living', note: '' });
  sent.length = 0;
  store.changeEntry(e.id, { ...e, what: 'Green tea' });
  assert.deepEqual(sent[0][0].data, { what: 'Green tea' });
  store.changeEntry(e.id, { what: 'Green tea' });
  assert.equal(sent.length, 1);
});
test('a big import is cut into batches, and a refusal is reported', async () => {
  const sizes = [], errors = [];
  go({ ...memory(none()), write: async (o) => { sizes.push(o.length); throw new Error('no'); } }, (e, what) => errors.push(what));
  sizes.length = 0; errors.length = 0;
  assert.equal(await store.write(Array.from({ length: 950 }, () => ({}))), false);
  assert.deepEqual(sizes, [400, 400, 150]); assert.deepEqual(errors.at(-1), 'write');
});
test('damaged items are counted', () => {
  go(memory({ ...none(), entries: [{ id: 'x', what: 'broken' }] }));
  assert.equal(store.state.damaged, 1);
});
test('the demo data is valid on any day', () => {
  for (const day of ['2026-12-29', '2026-03-01', '2028-02-29', '2026-05-31']) for (const { id, ...d } of demoData(day).entries) assert.ok(readEntry(id, d), day + d.what);
});
test('the currencies: five at the start, then the list of the account; the app opens without the settings', () => {
  const real = memory(none());
  go({ ...real, watch: (c, cb) => (c === 'settings' ? () => {} : real.watch(c, cb)) });
  assert.ok(store.state.ready); assert.deepEqual(store.state.currencies, ['UAH', 'CZK', 'EUR', 'JPY', 'USD']);
  go(real); store.saveCurrencies(['CZK', 'PLN', 'PLN', 'bad']);
  assert.deepEqual(store.state.currencies, ['CZK', 'PLN']); assert.equal(store.state.damaged, 0);
});
test('a category with entries is deleted: they move, automatic choices too, and undo brings all back', () => {
  const [a, b, inc] = [{ id: 'a', name: 'A', type: 'expense', group: 'surviving', color: 'navy', sort: 0 }, { id: 'b', name: 'B', type: 'expense', group: 'living', color: 'green', sort: 1 }, { id: 'i', name: 'I', type: 'income', group: null, color: 'lime', sort: 2 }];
  const e = (id, category, group) => ({ id, type: 'expense', date: '2026-12-01', what: id, amount: 500, currency: 'CZK', category, group, note: '', createdAt: 1 });
  const sent = [], real = memory({ ...none(), categories: [a, b, inc], entries: [e('1', 'a', 'surviving'), e('2', 'a', 'living'), e('3', 'b', 'living'), e('4', 'a', 'surviving')], rules: [{ id: 'r', type: 'expense', match: 'shop', label: 'Shop', category: 'a', what: '' }] });
  go({ ...real, write: (o) => { sent.push(o); return real.write(o); } }); sent.length = 0;
  const all = () => Object.fromEntries(store.state.entries.map((x) => [x.id, `${x.category} ${x.group}`])), before = all();
  assert.equal(store.removeCategory('a'), null); assert.equal(store.removeCategory('a', inc), null); assert.equal(store.removeCategory('a', a), null); assert.equal(sent.length, 0);
  const gone = store.removeCategory('a', b);
  assert.deepEqual(all(), { 1: 'b living', 2: 'b living', 3: 'b living', 4: 'b living' });
  assert.deepEqual(store.state.categories.map((c) => c.id), ['b', 'i']); assert.equal(store.state.rules[0].category, 'b');
  store.removeEntry('4'); // deleted before the undo: must not be written again
  store.restoreCategory(gone);
  delete before[4]; assert.deepEqual(all(), before); assert.deepEqual(store.state.categories.map((c) => c.id), ['a', 'b', 'i']); assert.equal(store.state.rules[0].category, 'a');
  assert.ok(!sent.at(-1).some((o) => o.id === '4')); assert.equal(store.state.damaged, 0);
});
test('a category without entries takes its automatic choices along, and undo brings them back', () => {
  go(memory({ ...none(), categories: ['a', 'b'].map((id, sort) => ({ id, name: id, type: 'expense', group: 'living', color: 'navy', sort })), rules: [{ id: 'r', type: 'expense', match: 'shop', label: 'Shop', category: 'a', what: '' }] }));
  const gone = store.removeCategory('a'); assert.equal(store.state.rules.length, 0);
  store.restoreCategory(gone); assert.equal(store.state.rules.length, 1); assert.equal(store.state.categories.length, 2);
});

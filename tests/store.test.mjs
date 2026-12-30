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

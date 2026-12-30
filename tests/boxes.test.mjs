import test from 'node:test';
import assert from 'node:assert/strict';
import { START_BOXES, contents, worth, together, monthOfLiving, look, oldSavings, neededLater, neededRates } from '../docs/js/boxes.js';
import { readBox, readMove } from '../docs/js/model.js';
import { memory } from '../docs/js/memory.js';
import * as store from '../docs/js/store.js';
import { demoData } from '../docs/js/demo.js';
import { readFile, makePlan, planOps, makeBackup } from '../docs/js/importer.js';

const TODAY = '2026-12-30', RATE = { 'UAH CZK': 0.5, 'JPY CZK': 0.14, 'CZK UAH': 2 };
const rate = (a, b) => (a === b ? 1 : RATE[`${a} ${b}`] ?? null);
const mv = (box, type, amount, currency = 'CZK', o = {}) => ({ id: `${box}${type}${amount}${currency}`, box, type, amount, currency, date: '2026-12-01', note: '', from: '', createdAt: 0, ...o });
const box = (o = {}) => ({ id: 'a', name: 'A', currency: 'CZK', goalAmount: 0, goalMonths: 0, goalGroup: 'all', by: '', sort: 0, ...o });
const e = (date, amount, group = 'living', currency = 'CZK') => ({ type: 'expense', date, what: 'x', amount, currency, group, category: 'c' });

test('contents: in minus out, each currency and each box apart', () => {
  const m = [mv('a', 'in', 50000), mv('a', 'out', 20000), mv('a', 'in', 7000, 'JPY'), mv('a', 'in', 100, 'EUR'), mv('a', 'out', 100, 'EUR'), mv('b', 'in', 1)];
  assert.deepEqual([...contents(m, 'a')], [['CZK', 30000], ['JPY', 7000]]);
  assert.deepEqual(worth(contents(m, 'a'), 'CZK', rate), { amount: 128000, exact: false, missing: [] }); // 300 + 980 Kč
  assert.deepEqual(worth(contents(m, 'b'), 'CZK', rate), { amount: 1, exact: true, missing: [] });
  assert.deepEqual(together([contents(m, 'a'), contents(m, 'b')], 'CZK', rate).amount, 128000);
});
test('a currency without a rate is named, not counted as zero', () => {
  assert.deepEqual(worth(new Map([['CZK', 500], ['GEL', 100]]), 'CZK', rate).missing, ['GEL']);
});
test('a month of living: the average of the last three finished months with spending', () => {
  const list = [e('2026-07-01', 9000000), e('2026-09-03', 1000000, 'surviving'), e('2026-09-09', 200000), e('2026-10', 1000000, 'surviving', 'UAH'), e('2026-11-30', 1300000), e('2026-12-01', 7700000), e('2027-01-01', 5000000)];
  const all = monthOfLiving(list, 'CZK', rate, TODAY);
  assert.deepEqual(all, { amount: 1000000, months: ['2026-09', '2026-10', '2026-11'], missing: [] });
  assert.equal(monthOfLiving(list, 'CZK', rate, TODAY, 'surviving').amount, 500000);
  assert.deepEqual(monthOfLiving(list.slice(5), 'CZK', rate, TODAY).months, ['2026-12']);
  assert.equal(monthOfLiving([], 'CZK', rate, TODAY), null);
});
test('goal, share, and how much a month is needed', () => {
  const m = [mv('a', 'in', 150000)];
  const v = look(box({ goalAmount: 600000, by: '2027-05-30' }), m, [], rate, TODAY);
  assert.equal(v.share, 0.25); assert.equal(v.left, 450000); assert.equal(v.monthly, 90000);
  assert.ok(look(box({ goalAmount: 150000 }), m, [], rate, TODAY).reached);
  const late = look(box({ goalAmount: 600000, by: '2026-12-29' }), m, [], rate, TODAY); assert.ok(late.late); assert.equal(late.monthly, 0);
  assert.equal(look(box({ goalAmount: 600000, by: TODAY }), m, [], rate, TODAY).monthly, 450000);
  const live = look(box({ goalMonths: 3 }), m, [e('2026-11-02', 100000)], rate, TODAY); assert.equal(live.goal.amount, 300000); assert.equal(live.share, 0.5);
  assert.equal(look(box({ goalMonths: 3 }), m, [], rate, TODAY).goal, null); assert.equal(look(box(), m, [], rate, TODAY).goal, null);
});
test('which rates are needed, and no goal while they are missing', () => {
  const live = box({ currency: 'EUR', goalMonths: 3 }), list = [e('2025-11-02', 100), e('2026-11-02', 100000), e('2026-11-05', 100000)];
  assert.deepEqual(neededRates([live], [mv('a', 'in', 5, 'JPY')], list, TODAY).map((x) => `${x.currency}-${x.toCurrency} ${x.date}`), ['EUR-EUR 2026-12-30', 'JPY-EUR 2026-12-30', 'CZK-EUR 2025-11-02', 'CZK-EUR 2026-11-05']);
  const v = look(live, [], list, rate, TODAY); assert.equal(v.goal, null); assert.deepEqual(v.living.missing, ['CZK']);
});
test('old savings: what is not in a box yet', () => {
  const old = [{ id: 'x', month: '2026-11', currency: 'CZK', amount: 1000 }, { id: 'y', month: '2026-11', currency: 'JPY', amount: 7000 }];
  assert.deepEqual(oldSavings(old, [mv('a', 'in', 400, 'CZK', { from: 'old' }), mv('a', 'in', 7000, 'JPY', { from: 'old' }), mv('a', 'in', 300)]).map((b) => [b.currency, b.amount]), [['CZK', 600]]);
});
test('money that was taken out again cannot lose its beginning', () => {
  const first = mv('a', 'in', 500), more = mv('a', 'in', 300), out = mv('a', 'out', 400);
  assert.ok(neededLater([first, more, out], first)); assert.ok(!neededLater([first, more, out], more)); assert.ok(!neededLater([first, more, out], out));
});
test('damaged boxes and moves are refused', () => {
  assert.ok(readBox('a', box())); assert.equal(readBox('a', { name: ' ', currency: 'CZK' }), null); assert.equal(readBox('a', box({ by: '2026-13-01', goalAmount: -5 })).by, '');
  assert.ok(readMove('m', mv('a', 'in', 5))); for (const bad of [{ amount: 0 }, { amount: 1.5 }, { type: 'x' }, { date: '2026-02-30' }, { box: '' }, { currency: 'k' }]) assert.equal(readMove('m', { ...mv('a', 'in', 5), ...bad }), null);
  for (const day of ['2026-12-30', '2026-03-01', '2028-02-29']) { const d = demoData(day); d.boxes.forEach((b) => assert.deepEqual(readBox(b.id, b), b)); d.moves.forEach((m) => assert.ok(readMove(m.id, m) && m.date <= day, day)); }
});

const start = (s) => store.start(s, { change() {}, fail() {} });
const none = () => ({ entries: [], categories: [], balances: [] });
test('the first boxes are made once, also when all are deleted later', () => {
  const s = memory(none()); start(s);
  assert.deepEqual(store.state.boxes.map((b) => b.name), START_BOXES.map((b) => b.name));
  for (const b of [...store.state.boxes]) store.removeBox(b.id);
  start(s); assert.equal(store.state.boxes.length, 0); assert.equal(store.state.damaged, 0);
});
test('no boxes are made before the server has answered', () => {
  const writes = [];
  start({ watch: (c, cb) => { cb({ docs: [], fromServer: c !== 'settings', pending: false }); return () => {}; }, write: async (o) => writes.push(...o) });
  assert.ok(!writes.some((o) => o.col === 'boxes'));
});
test('box: create, change, put in, delete and undo', () => {
  start(memory(none()));
  const id = store.saveBox(null, { name: 'Bike', currency: 'EUR', goalAmount: 5, goalMonths: 0, goalGroup: 'all', by: '' });
  assert.equal(store.state.boxes.at(-1).id, id); store.saveBox(id, { name: 'Big bike' }); assert.equal(store.state.boxes.at(-1).goalAmount, 5);
  store.addMove({ box: id, type: 'in', amount: 5, currency: 'EUR', date: '2026-12-01' });
  const gone = store.removeBox(id); assert.equal(store.state.moves.length, 0); assert.equal(store.state.boxes.length, 4);
  store.restoreBox(gone); assert.equal(store.state.moves.length, 1); assert.equal(store.state.boxes.at(-1).name, 'Big bike');
});
test('the order of categories: only changed numbers are sent, and it stays', () => {
  const real = memory(none()), sent = []; start({ ...real, write: (o) => { sent.push(o); return real.write(o); } }); sent.length = 0;
  const ids = store.state.categories.map((c) => c.id); [ids[0], ids[1]] = [ids[1], ids[0]];
  store.saveOrder(ids); assert.equal(sent[0].length, 2); assert.deepEqual(sent[0].map((o) => Object.keys(o.data)), [['sort'], ['sort']]); assert.deepEqual(store.state.categories.map((c) => c.id), ids);
  store.saveOrder(ids); assert.equal(sent.length, 1);
});
test('backup and import bring boxes back, without doubles', () => {
  start(memory(demoData(TODAY)));
  const full = { ...store.state }, text = JSON.stringify(makeBackup(full));
  assert.equal(planOps(makePlan(readFile(text), full), { replace: true }).length, 0);
  start(memory(none())); const plan = makePlan(readFile(text), store.state);
  assert.equal(plan.addMoves.length, full.moves.length); assert.equal(plan.changedBoxes.length, 2); // the goals of two first boxes
  store.write(planOps(plan, { replace: true })); assert.deepEqual(store.state.moves, full.moves); assert.deepEqual(store.state.boxes, full.boxes);
});

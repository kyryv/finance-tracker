import test from 'node:test';
import assert from 'node:assert/strict';
import { lots, exchanged, buying, history, yearsNeeded, scale, percent } from '../docs/js/value.js';
import { makePrices, readPrices, COUNTRIES } from '../docs/js/prices.js';

const TODAY = '2026-12-30', CZ = COUNTRIES[0], JP = COUNTRIES[2];
let n = 0;
const mv = (type, amount, currency, date, box = 'a') => ({ id: `m${++n}`, box, type, amount, currency, date, note: '', from: '', createdAt: n });
// 1 yen: 0.1374 Kč until 1 December, 0.1413 after. 1 euro: 24, then 25.
const rate = (a, b, d) => { const late = d >= '2026-12-01', per = { CZK: 1, JPY: late ? 0.1413 : 0.1374, EUR: late ? 25 : 24 }; return a === b ? 1 : per[a] && per[b] ? per[a] / per[b] : null; };
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} ${b}`);

test('taken out money comes from the oldest deposits of the same box and currency', () => {
  const m = [mv('in', 500, 'CZK', '2026-10-02'), mv('in', 300, 'CZK', '2026-10-01'), mv('in', 9, 'CZK', '2026-09-01', 'b'), mv('in', 7, 'JPY', '2026-09-01'), mv('out', 400, 'CZK', '2026-11-01')];
  assert.deepEqual(lots(m).filter((l) => l.box === 'a' && l.currency === 'CZK').map((l) => [l.date, l.amount]), [['2026-10-02', 400]]);
  assert.equal(lots(m, '2026-10-31').length, 4); assert.equal(m[0].amount, 500, 'the stored moves are not touched'); assert.equal(lots(m).find((l) => l.box === 'b').amount, 9);
});
test('the example of the plan: 7 000 yen in koruna', () => {
  const x = exchanged(lots([mv('in', 7000, 'JPY', '2026-10-15')]), 'CZK', rate, TODAY);
  near(x.then, 96180); near(x.now, 98910); assert.equal(percent(x.change), '+2.8%');
});
test('a currency without a rate is named and left out of the sums', () => {
  const x = exchanged([mv('in', 100, 'GEL', '2026-10-15'), mv('in', 100, 'CZK', '2026-10-15')], 'CZK', rate, TODAY);
  assert.deepEqual(x.missing, ['GEL']); assert.equal(x.now, 100); assert.equal(x.items[0].change, null); assert.equal(x.change, 0);
});
test('buying power: prices alone, and prices with the exchange rate', () => {
  const jp = { '2026-10': 115.6, '2026-11': 116.2 }, cz = { '2026-10': 103, '2026-11': 102.7 }, yen = [mv('in', 7000, 'JPY', '2026-10-15')];
  assert.equal(percent(buying(yen, JP, jp, rate, TODAY).change), '−0.5%');
  near(buying(yen, CZ, cz, rate, TODAY).change, (0.1413 / 0.1374) * (103 / 102.7) - 1);
});
test('money newer than the price data is not compared, never shown as no change', () => {
  const cz = { '2026-10': 100, '2026-11': 101 }, list = [mv('in', 5, 'CZK', '2026-11-30'), mv('in', 5, 'CZK', '2026-12-30')];
  const x = buying(list, CZ, cz, rate, TODAY); assert.equal(x.change, null); assert.equal(x.early, 2); assert.equal(x.last, '2026-11');
  const y = buying([...list, mv('in', 5, 'CZK', '2026-10-01'), mv('in', 5, 'CZK', '2020-01-01')], CZ, cz, rate, TODAY); near(y.change, 100 / 101 - 1); assert.equal(y.unknown, 1);
});
test('the graph: worth that day and worth when saved, until today', () => {
  const m = [mv('in', 7000, 'JPY', '2026-11-20'), mv('out', 3500, 'JPY', '2026-12-10')], h = history(m, 'CZK', rate, TODAY);
  assert.equal(h.length, 41); assert.equal(h[0].date, '2026-11-20'); assert.equal(h.at(-1).date, TODAY);
  near(h[0].worth, h[0].saved); near(h[15].worth, 98910); near(h[15].saved, 96180); near(h.at(-1).saved, 48090);
  assert.deepEqual(history([mv('in', 1, 'CZK', TODAY)], 'EUR', rate, TODAY), []); assert.deepEqual(history([], 'EUR', rate, TODAY), []);
  assert.equal(history([mv('in', 1, 'GEL', '2026-12-01')], 'EUR', rate, TODAY), null);
  const long = history([mv('in', 1, 'CZK', '2020-03')], 'EUR', rate, TODAY); assert.ok(long.length <= 122 && long.at(-1).date === TODAY);
});
test('rates are asked for every year since the first deposit', () => {
  assert.deepEqual(yearsNeeded([mv('in', 1, 'JPY', '2025-05-01')], ['CZK', 'JPY'], TODAY).map((x) => `${x.currency} ${x.toCurrency} ${x.date}`), ['JPY CZK 2025-12-31', 'JPY CZK 2026-12-30']);
});
test('the scale is round, has zero, and covers everything', () => {
  assert.deepEqual(scale(-12, 27), [-20, 0, 20, 40]); assert.deepEqual(scale(0, 0), [-1, 0, 1]); assert.deepEqual(scale(0, 2, 1), [0, 1, 2]);
  for (const [a, b] of [[0, 1], [-5, -5], [38.2, 39.1], [-337, 0], [-0.4, 0.02], [-1249000, 1251000]]) { const s = scale(a, b); assert.ok(s[0] <= a && s.at(-1) >= b && s.includes(0) && s.length >= 2 && s.length <= 6, `${a} ${b}: ${s}`); }
});
test('percent', () => assert.deepEqual([0.028, -0.0052, 0.0001, -0.0001, 0, 1.5].map(percent), ['+2.8%', '−0.5%', '0%', '0%', '0%', '+150%']));

const XML = '<message:DataSet><Series COUNTRY="CZE"><Obs TIME_PERIOD="2026-M10" OBS_VALUE="103" X="1"/><Obs TIME_PERIOD="2026-M11" OBS_VALUE="102.7"/><Obs TIME_PERIOD="2026-Q4" OBS_VALUE="5"/><Obs TIME_PERIOD="2026-M12" OBS_VALUE="NaN"/></Series></message:DataSet>';
test('reading the prices: only whole months with a number', () => assert.deepEqual(readPrices(XML), { '2026-10': 103, '2026-11': 102.7 }));
test('prices are asked for once a day, kept on the device, and a failure keeps the old ones', async () => {
  const w = { asked: [], saved: {}, time: 1e12, answer: { status: 200, text: XML } };
  const make = () => makePrices({ now: () => w.time, storage: { load: (c) => w.saved[c] ?? null, save: (c, d) => { w.saved[c] = d; } }, get: async (u) => { w.asked.push(u); if (!w.answer) throw new Error('offline'); return w.answer; } });
  const p = make(); assert.equal(p.index('CZE'), null); await Promise.all([p.ensure('CZE', 2026), p.ensure('CZE', 2026)]);
  assert.deepEqual(w.asked, ['https://api.imf.org/external/sdmx/2.1/data/CPI/CZE.CPI._T.IX.M?startPeriod=2026-01']); assert.equal(p.index('CZE')['2026-11'], 102.7);
  await make().ensure('CZE', 2026); assert.equal(w.asked.length, 1);
  await make().ensure('CZE', 2024); assert.match(w.asked[1], /2024-01$/);
  w.time += 25 * 3600e3; w.answer = null; const q = make(); await q.ensure('CZE', 2026); assert.equal(q.status('CZE'), 'failed'); assert.equal(q.index('CZE')['2026-10'], 103); assert.match(w.asked[2], /2024-01$/);
  await q.ensure('CZE', 2026); assert.equal(w.asked.length, 3); w.time += 61e3; w.answer = { status: 500, text: '' }; await q.ensure('CZE', 2026); assert.equal(w.asked.length, 4);
});

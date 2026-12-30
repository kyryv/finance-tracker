import test from 'node:test';
import assert from 'node:assert/strict';
import { readXlsx } from '../docs/js/xlsx.js';
import { readPrivat, prepare, statementOps, alike, keyOf, nameOf, SKIP } from '../docs/js/statement.js';
import { DEFAULT_CATEGORIES, categoryId, readEntry, readRule } from '../docs/js/model.js';
import { makeBackup, readFile, makePlan, planOps } from '../docs/js/importer.js';
import { xlsx, zip, example, statement, HEAD } from './tools/make-xlsx.mjs';

const quiet = async (run) => { const old = console.error; console.error = () => {}; try { return await run(); } finally { console.error = old; } };
const empty = (more = {}) => ({ entries: [], rules: [], categories: DEFAULT_CATEGORIES, balances: [], boxes: [], moves: [], currencies: ['UAH'], ...more });
const SIM = categoryId('expense', 'SIM'), PAY = categoryId('income', 'Earnings'), FUN = categoryId('expense', 'Entertainment');
const read = () => readPrivat(example('2026-12-30')).payments;
const after = (here, ops) => { // what the database holds after these writes
  const out = { ...here, entries: [...here.entries], rules: [...here.rules] };
  for (const o of ops) { const item = (o.col === 'rules' ? readRule : readEntry)(o.id, o.data); assert.ok(item, 'readable'); assert.deepEqual(item, { id: o.id, ...o.data }); out[o.col] = [...out[o.col].filter((x) => x.id !== o.id), item]; }
  return out;
};

test('Excel: packed and unpacked files, special letters, empty cells', async () => {
  const rows = [['A & <b>', 'Їжа', 1.5], ['', -3]];
  for (const stored of [false, true]) assert.deepEqual(await readXlsx(xlsx(rows, { stored })), rows);
  const more = zip({ 'xl/workbook.xml': '<workbook/>', 'xl/sharedStrings.xml': '<sst><si/><si><r><t>a</t></r><r><t xml:space="preserve"> b&#1111;</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<sheetData><row r="1"/><row r="2"><c r="A2" s="1"/><c r="C2" t="s"><v>1</v></c><c r="AA2" t="inlineStr"><is><t>x</t></is></c></row></sheetData>' });
  const [none, row] = await readXlsx(more);
  assert.equal(none.length, 0); assert.equal(row[0], undefined); assert.equal(row[2], 'a bї'); assert.equal(row[26], 'x');
});
test('Excel: other and damaged files are refused with a sentence', () => quiet(async () => {
  const good = xlsx([['a']]);
  for (const b of [new ArrayBuffer(0), new TextEncoder().encode('PK nothing').buffer, good.slice(0, good.byteLength - 30), zip({ 'a.txt': 'x' })]) await assert.rejects(readXlsx(b), /cannot be read/);
}));

test('PrivatBank: every payment is read, with sign, shop currency and a short name', () => {
  const list = read();
  assert.equal(list.length, 8);
  assert.equal(list.map((p) => p.type[0]).join(''), 'eieieeei');
  const photo = list.find((p) => p.name === 'PHOTOLAB');
  assert.deepEqual([photo.date, photo.amount, photo.currency, photo.shopAmount, photo.shopCurrency], ['2026-12-26', 61040, 'UAH', 30000, 'CZK']);
  assert.equal(list[0].name, 'Mobile top-up'); assert.equal(list[0].shopAmount, undefined);
  assert.equal(new Set(list.map((p) => p.id)).size, 8);
});
test('PrivatBank: Ukrainian column names, broken rows, wrong files', () => {
  const uk = ['Дата', 'Категорія', 'Картка', 'Опис операції', 'Сума в валюті картки', 'Валюта картки', 'Сума в валюті транзакції', 'Валюта транзакції', 'Залишок на кінець періоду', 'Валюта залишку'];
  const line = ['30.12.2026 10:00:00', 'Поповнення мобільного', '+380000000001', -300];
  const a = readPrivat(statement([line], uk)), b = readPrivat(statement([line]));
  assert.deepEqual(a, b); assert.equal(prepare(a.payments, empty()).items[0].category, SIM);
  const bad = readPrivat(statement([line, ['31.11.2026 10:00:00', 'x', 'Shop', -3], ['30.12.2026 10:00:00', 'x', 'Shop', 0]]));
  assert.equal(bad.payments.length, 1); assert.equal(bad.problems.length, 2); assert.match(bad.problems[0], /Row 4/);
  assert.throws(() => readPrivat([['Name', 'Sum'], ['a', 1]]), /not a card statement/); assert.throws(() => readPrivat([[], HEAD]), /no payments/);
});
test('two equal payments in the same second are both kept', () => {
  const line = ['30.12.2026 10:00:00', 'x', 'Shop', -5], ids = readPrivat(statement([line, line])).payments.map((p) => p.id);
  assert.notEqual(ids[0], ids[1]); assert.deepEqual(readPrivat(statement([line, line])).payments.map((p) => p.id), ids);
});
test('names and keys: long numbers do not matter, phone numbers do', () => {
  assert.equal(nameOf('MARKET 123456', ''), 'MARKET'); assert.equal(keyOf('MARKET 1234', ''), keyOf('Market 98765, Praha', '')); assert.notEqual(keyOf('+380000000001', 'a'), keyOf('+380000000002', 'a'));
  assert.equal(keyOf('123456', ''), '123456'); assert.equal(nameOf('', ''), 'Card payment');
});

test('first statement: the phone is suggested, a returned payment is left out, the rest is open', () => {
  const { items, known } = prepare(read(), empty());
  assert.equal(known, 0);
  assert.deepEqual(items.map((i) => i.state), ['filled', 'out', 'out', 'open', 'open', 'open', 'open', 'open']);
  assert.equal(items[0].category, SIM); assert.ok(items.every((i) => !i.always));
  assert.equal(alike(items, items[3]).length, 1);
});
test('“Always like this” fills in the next statement, with the name', () => {
  const { items } = prepare(read(), empty());
  Object.assign(items[0], { what: ' My  phone ', always: true }); Object.assign(items[3], { category: PAY, always: true }); Object.assign(items[4], { category: FUN }); Object.assign(items[6], { category: SKIP, always: true });
  const ops = statementOps(items, empty(), 1000), here = after(empty(), ops);
  assert.equal(here.entries.length, 3); assert.equal(here.rules.length, 3);
  assert.deepEqual(here.entries.map((e) => e.what), ['Music Online', 'Example P.', 'My phone'], 'oldest first');
  const music = here.entries[0]; assert.equal(music.note.replace(/\u00a0/g, ' '), 'Paid 4.99 €'); assert.equal(music.group, 'living'); assert.equal(here.entries[2].group, 'surviving'); assert.equal(here.entries[1].group, null);
  // the same file again: nothing is added twice; the payments without a choice come back
  const again = prepare(read(), here); assert.equal(again.known, 3); assert.equal(statementOps(again.items.filter((i) => i.category === SKIP), here).length, 0, 'known choices are not written again');
  // next month
  const next = prepare(readPrivat(statement([['28.01.2027 09:00:00', 'Mobile top-up', '+380000000001', -350], ['27.01.2027 09:00:00', 'Transfer crediting', 'Example P.', 100], ['26.01.2027 09:00:00', 'Transfers', 'Example P.', -120], ['25.01.2027 09:00:00', 'Transfers', 'Sample O.', -10], ['24.01.2027 09:00:00', 'x', 'Music Online', -10]])).payments, here).items;
  assert.deepEqual(next.map((i) => [i.state, i.category, i.what, i.always]), [['filled', SIM, 'My phone', true], ['filled', PAY, 'Example P.', true], ['open', '', 'Example P.', false], ['out', SKIP, 'Sample O.', true], ['filled', FUN, 'Music Online', false]]);
});
test('a choice whose category was deleted is asked again', () => {
  const { items } = prepare(read(), empty()); Object.assign(items[4], { category: FUN, always: true });
  const here = after(empty(), statementOps(items.slice(4, 5), empty())); here.entries = []; here.categories = DEFAULT_CATEGORIES.filter((c) => c.id !== FUN);
  assert.equal(prepare(read(), here).items[4].state, 'open'); assert.equal(statementOps(items.slice(4, 5), here).length, 0);
});
test('a payment written down by hand is left out, also in the currency of the shop, but only once', () => {
  const hand = (id, date, amount, currency, more) => ({ id, type: 'expense', date, what: 'By hand', amount, currency, category: FUN, group: 'living', note: '', createdAt: 0, ...more });
  const out = (entries) => prepare(read(), empty({ entries })).items.filter((i) => /already/.test(i.why)).map((i) => i.name);
  assert.deepEqual(out([hand('a', '2026-12-25', 30000, 'CZK')]), ['PHOTOLAB']); assert.deepEqual(out([hand('a', '2026-12', 24950, 'UAH')]), ['Music Online']);
  assert.deepEqual(out([hand('a', '2026-12-20', 30000, 'CZK')]), []); assert.deepEqual(out([hand('pb-x', '2026-12-26', 61040, 'UAH')]), []);
  assert.deepEqual(out([hand('a', '2026-12-25', 80000, 'UAH', { type: 'exchange', toAmount: 100, toCurrency: 'CZK', category: '', group: null })]), ['Sample O.']);
  const line = ['30.12.2026 10:00:00', 'x', 'Shop', -5]; assert.equal(prepare(readPrivat(statement([line, line])).payments, empty({ entries: [hand('a', '2026-12-30', 500, 'UAH')] })).items.filter((i) => i.state === 'out').length, 1);
});
test('money back for a payment that is already an entry is not hidden', () => {
  const all = read(), paid = all.find((p) => p.name === 'GAMESHOP*AB' && p.type === 'expense');
  const { items } = prepare(all, empty({ entries: [{ id: paid.id, type: 'expense', date: paid.date, what: 'x', amount: paid.amount, currency: 'UAH', category: FUN, group: 'living', note: '', createdAt: 0 }] }));
  const back = items.find((i) => i.name === 'GAMESHOP*AB'); assert.equal(back.state, 'open'); assert.match(back.why, /came back/);
});
test('backup and import keep the choices', () => {
  const { items } = prepare(read(), empty()); Object.assign(items[3], { category: PAY, always: true });
  const here = after(empty(), statementOps(items, empty())), file = readFile(JSON.stringify(makeBackup(here)));
  assert.deepEqual(after(empty(), planOps(makePlan(file, empty())).filter((o) => ['rules', 'entries'].includes(o.col))).rules, here.rules); assert.equal(planOps(makePlan(file, here)).length, 0);
});
test('cash from an ATM is not an expense, also when a category was used before', () => {
  const list = readPrivat(statement([['28.12.2026 09:00:00', 'Cash withdrawal', 'ATM 1', -1000], ['27.12.2026 09:00:00', 'Зняття готівки', 'ATM 2', -500], ['26.12.2026 09:00:00', 'Cash crediting', 'ATM 2', 300]])).payments;
  const before = [{ id: 'a', type: 'expense', date: '2026-01-01', what: 'ATM 1', amount: 5, currency: 'UAH', category: FUN, group: 'living', note: '', createdAt: 0 }];
  assert.deepEqual(prepare(list, empty({ entries: before })).items.map((i) => i.state), ['out', 'out', 'open']);
});

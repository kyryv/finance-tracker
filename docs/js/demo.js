// Invented data for ?demo: four months, always up to today.
import { START_BOXES } from './boxes.js';
import { DEFAULT_CATEGORIES, categoryId } from './model.js';
import { today, monthOf, shiftMonth, daysIn } from './dates.js';

const cat = (name, type = 'expense') => categoryId(type, name);
export function demoData(now = today()) {
  const entries = [];
  let n = 0;
  const add = (date, what, category, amount, currency = 'CZK', group = 'living', type = 'expense', note = '') => {
    if (date <= now) entries.push({ id: `demo-${++n}`, type, date, what, amount: Math.round(amount * 100), currency, category: cat(category, type), group: type === 'income' ? null : group, note, createdAt: n });
  };
  for (let back = 3; back >= 0; back--) {
    const m = shiftMonth(monthOf(now), -back), d = (x) => `${m}-${String(Math.min(x, daysIn(+m.slice(0, 4), +m.slice(5)))).padStart(2, '0')}`;
    add(d(1), 'Room in Dejvice', 'Rent', 9500, 'CZK', 'surviving');
    add(d(2), 'Phone plan', 'SIM', 349, 'CZK', 'surviving');
    add(d(5), 'Salary', 'Earnings', 28400, 'CZK', null, 'income');
    for (const [x, shop, sum] of [[3, 'Lidl', 612.4], [9, 'Albert', 438], [16, 'Lidl', 705.9], [23, 'Billa', 389.5], [28, 'Lidl', 540]]) add(d(x), `Groceries at ${shop}`, 'Groceries', sum + back * 23, 'CZK', 'surviving');
    add(d(4), 'Tram pass', 'Transportation', 550, 'CZK', 'surviving');
    add(d(12), 'Coffee and medovník', 'Café/Restaurants', 185);
    add(d(18), 'Cinema', 'Entertainment', 239);
    add(d(8), 'Комуналка', 'Rent', 1840.5, 'UAH', 'surviving');
    add(d(20), 'Поповнення телефону', 'SIM', 250, 'UAH', 'surviving');
    if (back % 2) add(d(14), 'Winter shoes', 'Personal & Clothing', 1899);
    if (back === 2) add(d(21), 'Train to Vienna', 'Transportation', 38.8, 'EUR');
    if (back < 2) add(d(15), 'Tutoring', 'Other income', 4200, 'UAH', null, 'income');
    if (back === 2) entries.push({ id: 'demo-swap', type: 'exchange', date: d(10), what: 'Exchange', amount: 500000, currency: 'CZK', toAmount: 1008000, toCurrency: 'UAH', category: '', group: null, note: '', createdAt: ++n });
    if (back === 1) add(m, 'Small things from the hardware shop', 'Home & Tools', 460, 'CZK', 'living', 'expense', 'Day not written down');
  }
  const last = shiftMonth(monthOf(now), -1);
  const until = (n) => `${shiftMonth(monthOf(now), n)}-01`, day = (m, x) => `${shiftMonth(monthOf(now), -m)}-${x}`;
  const boxes = START_BOXES.map((b) => ({ ...b, ...({ 'b-english': { goalAmount: 600000, by: until(5) }, 'b-birthday': { goalAmount: 250000 } })[b.id] }));
  const moves = [['b-english', 'in', day(3, '06'), 200000, 'CZK'], ['b-english', 'in', day(1, '06'), 150000, 'CZK'], ['b-living', 'in', day(3, '07'), 1200000, 'CZK'], ['b-living', 'in', day(2, '15'), 1500000, 'UAH'],
    ['b-japanese', 'in', day(2, '15'), 7000, 'JPY'], ['b-birthday', 'in', day(2, '20'), 300000, 'CZK'], ['b-birthday', 'out', day(1, '25'), 50000, 'CZK', 'Cake']]
    .map(([box, type, date, amount, currency, note = ''], i) => ({ id: `demo-move-${i}`, box, type, date, amount, currency, note, from: '', createdAt: i }));
  return { entries, boxes, moves, categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    balances: [['CZK', 4200000], ['JPY', 7000], ['EUR', 32000]].map(([currency, amount]) => ({ id: `${last}_${currency}`, month: last, currency, amount })) };
}

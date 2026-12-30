// An invoice from Alza (PDF): from the visible text of its pages to one payment per product.
// Only the products, the totals, the dates, the way of payment and the invoice number are used, never the buyer.
import { isDate } from './dates.js';
import { toMinor, formatMoney } from './money.js';
import { shortId, LIMITS } from './model.js';
import { cells } from './moneta.js';

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const SUM = /^([-–−]?)\s*(\d[\d\s]*,\d\d)(?:\s*(Kč|CZK|€|EUR))?$/;
const sumOf = (s) => { const m = s.match(SUM); return m ? (m[1] ? -1 : 1) * Number(m[2].replace(/\s/g, '').replace(',', '.')) : NaN; };
const dateOf = (s) => { const [d, m, y] = s.split('.'); return `${y}-${m}-${d}`; };

export const isAlza = (pages) => pages.some((p) => cells(p).some((c) => /alza\.(cz|sk)/i.test(c.s))) && pages.some((p) => cells(p).some((c) => /^Doklad:?$/i.test(c.s)));

// Changes whole numbers so that they add up to total, each by the same share.
export function share(parts, total) {
  const all = parts.reduce((a, b) => a + b, 0), out = parts.map((p) => Math.floor((p * total) / all));
  let rest = total - out.reduce((a, b) => a + b, 0);
  for (const i of parts.map((_, n) => n).sort((a, b) => parts[b] - parts[a])) { if (!rest) break; out[i]++; rest--; }
  return out;
}

export function readAlza(pages) {
  const rows = [], problems = [];
  let col = null, total = NaN, rounding = 0, unit = '', number = '', kind = '', paid = '', issued = '', way = '';
  for (const items of pages) {
    const plain = cells(items), right = (label, of = plain) => { const l = of.find((c) => label.test(c.s)); return l ? of.filter((c) => Math.abs(c.y - l.y) < 2 && c.x > l.x).sort((a, b) => a.x - b.x) : []; };
    number ||= plain.map((c) => c.s.match(/^Faktura\s*[-–]?\s*(\d{6,})$/i)?.[1]).find(Boolean) || '';
    kind ||= right(/^Doklad:?$/i)[0]?.s || '';
    way ||= right(/^Způsob úhrady/i)[0]?.s || '';
    const day = (label) => { const s = right(label).find((c) => /^\d\d\.\d\d\.\d{4}$/.test(c.s))?.s; return s && isDate(dateOf(s)) ? dateOf(s) : ''; };
    issued ||= day(/^Datum vystavení/i); paid ||= day(/^Datum platby/i);
    const about = plain.find((c) => /^Popis$/i.test(c.s)), on = about ? plain.filter((c) => Math.abs(c.y - about.y) < 2) : [];
    const price = on.find((c) => /^Cena$/i.test(c.s)), code = on.find((c) => /^Kód$/i.test(c.s));
    if (about && price && code) col = { about, price, code, count: on.find((c) => /^Ks$/i.test(c.s)), top: about.y };
    else if (!col || !Number.isNaN(total)) continue; else col = { ...col, top: 0 }; // a long table goes on here
    // The code and the name of a product stand very close, so a new cell always starts where the names start
    const table = cells(items, col.about.x).filter((c) => c.y > col.top + 1), sum = table.find((c) => /^Celkem:?$/i.test(c.s) && Math.abs(c.x - col.code.x) < c.h);
    const body = table.filter((c) => c.y < (sum?.y ?? Infinity) - 1), starts = body.filter((c) => Math.abs(c.end - col.price.end) < c.h * 0.8 && SUM.test(c.s));
    starts.forEach((s, i) => {
      const next = starts[i + 1]?.y ?? Infinity, count = Number(col.count && body.find((c) => Math.abs(c.y - s.y) < 2 && Math.abs(c.end - col.count.end) < c.h)?.s) || 1;
      const name = clean(body.filter((c) => c.y > s.y - 2 && c.y < next - 2 && Math.abs(c.x - col.about.x) < 2 && !/^(S\/N|SN|IMEI|Sériov)/i.test(c.s)).map((c) => c.s).join(' '));
      rows.push({ name: name.slice(0, LIMITS.what), count, sum: sumOf(s.s) });
    });
    if (sum) {
      const t = table.find((c) => Math.abs(c.y - sum.y) < 2 && SUM.test(c.s)); total = t ? sumOf(t.s) : NaN;
      unit = t?.s.match(SUM)[3] || right(/^Celkem:?$/i, table).map((c) => c.s).find((s) => /^(Kč|CZK|€|EUR)$/.test(s)) || '';
      rounding = right(/^Zaokrouhlení/i, table).map((c) => sumOf(c.s)).find(Number.isFinite) || 0;
    }
  }
  if (/záloh|proforma/i.test(kind)) throw new Error('This is an advance invoice from Alza. Choose the final invoice of the order.');
  if (!rows.length) throw new Error('No products were found in this invoice from Alza. Tell your AI what the invoice looks like.');
  const currency = /€|EUR/.test(unit) ? 'EUR' : 'CZK', minor = (n) => toMinor(n, currency), date = paid || issued;
  if (!date) throw new Error('The date of this invoice from Alza could not be read.');
  // An advance that is taken off again is not a discount: the money was paid earlier
  const advance = rows.filter((r) => r.sum < 0 && /záloh|uhrazen/i.test(r.name)), goods = rows.filter((r) => !advance.includes(r)), add = (list) => list.reduce((s, r) => s + minor(r.sum), 0);
  const read = add(rows), right = Number.isFinite(total) && minor(total) === read, cost = add(goods) + minor(rounding), bought = goods.filter((r) => r.sum > 0);
  if (cost <= 0 || !bought.length) throw new Error('This looks like money back from Alza, not a purchase. Add it by hand as income.');
  const amounts = share(bought.map((r) => minor(r.sum)), cost), less = goods.some((r) => r.sum < 0);
  const order = shortId(number || [date, cost, ...rows.map((r) => r.name)].join('|'));
  if (!unit) problems.push('The currency could not be read, so Czech korunas were used.');
  const payments = bought.map((r, i) => {
    const name = r.name || 'Alza', before = less && amounts[i] !== minor(r.sum) ? `${formatMoney(minor(r.sum), currency)} before the discount` : '';
    return { id: `al-${order}-${cost}-${i}`, type: 'expense', date, time: '', amount: amounts[i], currency, kind: before, text: name, name, key: r.name ? clean(name.toLowerCase().replace(/\d{3,}/g, ' ')) : `? ${order}-${i}`, ...(r.count > 1 && { message: `${r.count} pieces` }) };
  });
  const check = right ? '' : Number.isFinite(total) ? `The invoice says ${formatMoney(minor(total), currency)}, but the products that were read cost ${formatMoney(read, currency)}.` : 'The total of the invoice could not be read, so the app could not check itself. Compare the products with your invoice.';
  return { bank: 'Alza', title: 'Alza invoice', payments, problems, check, checked: right, order: { total: cost, currency, date, count: payments.length, cash: /hotov/i.test(way) } };
}

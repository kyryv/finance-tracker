// A MONETA Money Bank account statement (PDF): from the visible text of its pages to payments, like readPrivat().
// Only the table of payments, its totals and the currency of the account are used. Name, address and account number are not.
import { isDate } from './dates.js';
import { isCurrency, toMinor, formatMoney } from './money.js';
import { shortId, LIMITS } from './model.js';

const clean = (s) => s.replace(/\s+/g, ' ').trim();
// Pieces of text next to each other → cells of the table. stop: a place where a new cell always starts.
export function cells(items, stop = null) {
  const lines = [];
  for (const it of [...items].sort((a, b) => a.y - b.y)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - it.y) < 2) line.all.push(it); else lines.push({ y: it.y, all: [it] });
  }
  return lines.flatMap(({ y, all }) => {
    const out = [];
    for (const it of all.sort((a, b) => a.x - b.x)) {
      const last = out.at(-1), gap = last ? it.x - last.end : 0;
      if (last && gap < it.h && !(stop !== null && Math.abs(it.x - stop) < 1.5)) { last.s += (gap > it.h * 0.12 ? ' ' : '') + it.s; last.end = Math.max(last.end, it.x + it.w); } else out.push({ s: it.s, x: it.x, end: it.x + it.w, y, h: it.h });
    }
    return out.map((c) => ({ ...c, s: clean(c.s) }));
  });
}
const sumOf = (s) => (/^[-–−]?\s*\d[\d\s]*,\d\d$/.test(s) ? Number(s.replace(/[^\d,]/g, '').replace(',', '.')) : NaN);
const CARD = /kartou|karty/i, CASH = /hotovost/i, ACCOUNT = /^(\d+-)?\d+\/\d{4}$/;

// "SHOP 101 Brno - Centrum CZ" → "SHOP"
export function shopName(text) {
  return clean(text.replace(/\s+[A-Z]{1,2}$/, '').replace(/\s+(děkuje|dekuje)\s.*$/i, '').replace(/(\S)\s+(\d{2,}\b|Praha\b).*$/i, '$1')) || text;
}

export function readMoneta(pages) {
  const payments = [], problems = [], seen = new Map();
  let found = false, currency = '', count = null, out = null, into = null;
  for (const [n, items] of pages.entries()) {
    const all = cells(items), on = (y) => all.filter((c) => Math.abs(c.y - y) < 2);
    const money = all.find((c) => /^Označení měny/i.test(c.s));
    currency ||= money ? [money.s.split(':')[1]?.trim(), ...on(money.y).map((c) => c.s)].find(isCurrency) || '' : '';
    const what = all.find((c) => /^Bankovní spojení$/i.test(c.s)), head = what && Object.fromEntries(Object.entries({ date: /^Datum/i, code: /^Kód transakce/i, debit: /^Debetní/i, credit: /^Kreditní/i }).map(([k, r]) => [k, on(what.y).find((c) => r.test(c.s))]));
    if (!head || Object.values(head).some((c) => !c)) continue;
    found = true;
    const body = all.filter((c) => c.y > what.y), at = (c, col) => Math.abs(c.x - col.x) < c.h, side = (c) => (Math.abs(c.end - head.debit.end) < c.h ? 'expense' : Math.abs(c.end - head.credit.end) < c.h ? 'income' : '');
    const total = body.find((c) => /^Celkový počet transakcí/i.test(c.s)), sums = body.find((c) => /^Součet obratů/i.test(c.s));
    if (total) count = Number(total.s.match(/(\d+)$/)?.[1] ?? on(total.y).find((c) => /^\d+$/.test(c.s))?.s ?? NaN);
    if (sums) for (const c of on(sums.y)) { if (side(c) === 'expense') out = sumOf(c.s); if (side(c) === 'income') into = sumOf(c.s); }
    const end = Math.min(...body.filter((c) => /^(Celkový počet|Součet obrat|Konečný zůstatek|výpis pokračuje)/i.test(c.s)).map((c) => c.y), Infinity);
    const table = body.filter((c) => c.y < end - 1), starts = table.filter((c) => at(c, head.date) && /^\d\d\.\d\d\.\d{4}$/.test(c.s) && on(c.y).some((x) => x.x > head.code.x - c.h));
    starts.forEach((start, i) => {
      const next = starts[i + 1]?.y ?? end, row = table.filter((c) => c.y > start.y - 2 && c.y < next - 2), first = row.filter((c) => Math.abs(c.y - start.y) < 2);
      const [d, m, y] = start.s.split('.'), date = `${y}-${m}-${d}`, sum = first.find(side), amount = sum ? sumOf(sum.s) : NaN;
      const about = row.filter((c) => at(c, what)).map((c) => c.s);
      if (!isDate(date) || !(amount > 0)) { problems.push(`Page ${n + 1}, ${start.s}: this payment could not be read.`); return; }
      const type = side(sum), code = first.find((c) => at(c, head.code))?.s || '';
      const message = clean(about.filter((s) => /^AV:/i.test(s)).join(' ').replace(/AV:\s*/gi, '')), rest = about.filter((s) => !/^AV:/i.test(s)), kindLine = rest[0] || '';
      // A payment by card: its kind, then the shop. A transfer: the other account, then the name. The account number is not kept.
      const transfer = !kindLine || ACCOUNT.test(kindLine), cash = CASH.test(kindLine), kind = transfer ? 'Bank transfer' : kindLine, text = clean(rest.slice(1).join(' '));
      const name = (cash ? (type === 'income' ? 'Cash deposit' : 'Cash withdrawal') : text ? (CARD.test(kind) ? shopName(text) : text) : kind).slice(0, LIMITS.what);
      const base = shortId(code || [date, type, amount, text].join('|')), k = seen.get(base) || 0;
      seen.set(base, k + 1);
      payments.push({ id: `mb-${base}${k ? `-${k}` : ''}`, type, date, time: '', number: amount, kind, text: text || kind, name,
        // Without a name (covered, or not printed) a saved choice must not fit other payments
        key: !text && !cash ? `? ${base}` : clean(name.toLowerCase().replace(/\d{3,}/g, ' ')) || name.toLowerCase(), ...(message && { message }), ...(cash && { cash: true }) });
    });
  }
  if (!found) throw new Error('This PDF is not an account statement from MONETA or an invoice from Alza. A scan or a photo saved as PDF cannot be read.');
  if (!payments.length && !problems.length) throw new Error('There are no payments in this statement.');
  if (!currency) { currency = 'CZK'; problems.push('The currency of the account could not be read, so Czech korunas were used.'); }
  for (const p of payments) { p.currency = currency; p.amount = toMinor(p.number, currency); delete p.number; }
  // The bank prints how many payments there are and both sums. They must be the same as what was read.
  const read = (type) => payments.reduce((s, p) => s + (p.type === type ? p.amount : 0), 0), known = [count, out, into].every(Number.isFinite);
  const right = known && count === payments.length && toMinor(out, currency) === read('expense') && toMinor(into, currency) === read('income');
  const check = right ? '' : known ? `The statement says ${count} payments, ${formatMoney(toMinor(out, currency), currency)} out and ${formatMoney(toMinor(into, currency), currency)} in. The app read ${payments.length} payments, ${formatMoney(read('expense'), currency)} out and ${formatMoney(read('income'), currency)} in.`
    : 'The totals of the statement could not be read, so the app could not check itself. Compare the payments with your statement.';
  return { bank: 'MONETA', payments, problems, check, checked: right };
}

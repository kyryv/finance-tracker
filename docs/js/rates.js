// Exchange rates of every day, from Frankfurter (central banks; free, no key). All rates are "for 1 euro".
// Only currency codes and whole years are asked for, never anything about the entries.
// Rates are kept on the device, so past months work without a connection.
import { digitsOf } from './money.js';
import { monthOf } from './dates.js';

const URL = 'https://api.frankfurter.dev/v2/rates';
const FRESH = 6 * 3600e3;  // today's rates are asked for again after 6 hours
const RETRY = 60e3;        // after a failure
const BACK = 10;           // a day without a rate uses the last one before it, at most this many days earlier

export function shiftDay(date, by) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

// get(url) → { status, json }. storage: load(cur), save(cur, data). today(): "2026-12-29". changed(): new rates or a new status.
export function makeRates({ get, storage, today, now = Date.now, changed = () => {} }) {
  const table = new Map(), unknown = new Set();
  let running = null, failedAt = -Infinity;
  const self = { status: 'ok', rate, ensure };

  const of = (cur) => {
    if (!table.has(cur)) {
      const d = storage.load(cur);
      table.set(cur, d?.days && d?.years ? d : { days: {}, years: {} });
    }
    return table.get(cur);
  };

  function perEuro(cur, date) {
    if (cur === 'EUR') return 1;
    const { days } = of(cur), last = today();
    if (date.length === 7) { // the day is not known: the average of the month
      const list = Object.keys(days).filter((d) => monthOf(d) === date && d <= last).map((d) => days[d]);
      if (list.length) return list.reduce((a, b) => a + b, 0) / list.length;
      date += '-01';
    }
    if (date > last) date = last; // nobody knows the rate of tomorrow
    for (let i = 0; i <= BACK; i++) { const r = days[shiftDay(date, -i)]; if (r) return r; }
    return null;
  }
  // How much of "to" is one unit of "from" on that day. null = not known.
  function rate(from, to, date) {
    if (from === to) return 1;
    const a = perEuro(from, date), b = perEuro(to, date);
    return a && b ? b / a : null;
  }

  // Downloads what is missing for these entries. Returns when it is done; most of the time there is nothing to do.
  function ensure(entries, target) {
    if (running) return running;
    if (now() - failedAt < RETRY) return Promise.resolve();
    const last = today(), jobs = new Map();
    for (const e of entries) {
      const all = [e.currency, e.toCurrency, target].filter(Boolean), list = all.filter((c) => c !== 'EUR' && !unknown.has(c));
      if (all.every((c) => c === target)) continue;
      const year = Math.min(+e.date.slice(0, 4), +last.slice(0, 4)), end = `${year}-12-31` < last ? `${year}-12-31` : last;
      for (const c of list) {
        const have = of(c).years[year];
        if (have && have.to >= end && !(end === last && now() - have.at > FRESH)) continue;
        const from = have ? shiftDay(have.to, -5) : shiftDay(`${year}-01-01`, -BACK), key = `${from} ${end}`;
        if (!jobs.has(key)) jobs.set(key, { year, from, end, list: new Set() });
        jobs.get(key).list.add(c);
      }
    }
    if (!jobs.size) return Promise.resolve();
    self.status = 'loading';
    running = Promise.all([...jobs.values()].map(download)).then(() => { self.status = 'ok'; failedAt = -Infinity; }, () => { self.status = 'failed'; failedAt = now(); })
      .then(() => { running = null; changed(); });
    return running;
  }
  async function download({ year, from, end, list }) {
    while (list.size) {
      const { status, json } = await get(`${URL}?from=${from}&to=${end}&base=EUR&quotes=${[...list].sort()}`);
      const bad = status === 422 && /invalid currency: (\w+)/.exec(json?.message || '')?.[1];
      if (bad && list.delete(bad)) { unknown.add(bad); continue; } // one unknown currency must not block the others
      if (status !== 200 || !Array.isArray(json)) throw new Error('rates: ' + status);
      for (const r of json) if (list.has(r.quote) && r.rate > 0 && /^\d{4}-\d\d-\d\d$/.test(r.date)) of(r.quote).days[r.date] = r.rate;
      for (const c of list) { of(c).years[year] = { to: end, at: now() }; storage.save(c, of(c)); }
      return;
    }
  }
  return self;
}

// Smallest units of one currency into smallest units of another, not rounded.
export const convert = (amount, from, to, rate) => (amount / 10 ** digitsOf(from)) * rate * 10 ** digitsOf(to);

// Everything in one currency, each entry with the rate of its day.
// exact: nothing had to be converted. missing: entries without a rate, by currency; they are not in the sums.
export function overview(entries, target, rate) {
  const sum = { earned: 0, surviving: 0, living: 0 }, missing = new Map();
  let exact = true;
  for (const e of entries) {
    if (e.type === 'exchange') continue;
    const r = rate(e.currency, target, e.date);
    if (e.currency !== target) exact = false;
    if (r === null) { missing.set(e.currency, (missing.get(e.currency) || 0) + 1); continue; }
    sum[e.type === 'income' ? 'earned' : e.group] += e.currency === target ? e.amount : convert(e.amount, e.currency, target, r);
  }
  // An estimate is shown in whole units, and the parts always add up.
  const unit = exact ? 1 : 10 ** digitsOf(target), tidy = (n) => Math.round(n / unit) * unit;
  const surviving = tidy(sum.surviving), living = tidy(sum.living);
  return { earned: tidy(sum.earned), surviving, living, spent: surviving + living, exact, missing };
}

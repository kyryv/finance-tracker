// Consumer prices of a country, month by month, from the International Monetary Fund (free, no key).
// Only the country and a year are asked for. They come out some weeks late, so the newest month is always shown.
export const COUNTRIES = [
  { id: 'CZE', name: 'Czechia', currency: 'CZK' }, { id: 'UKR', name: 'Ukraine', currency: 'UAH' }, { id: 'JPN', name: 'Japan', currency: 'JPY' },
];
const URL = 'https://api.imf.org/external/sdmx/2.1/data/CPI/';
const FRESH = 24 * 3600e3, RETRY = 60e3;

// The answer is XML with one <Obs TIME_PERIOD="2026-M11" OBS_VALUE="102.7" …/> for each month → { '2026-11': 102.7 }
export function readPrices(xml) {
  const out = {};
  for (const [tag] of String(xml).matchAll(/<(?:\w+:)?Obs\b[^>]*>/g)) {
    const month = /TIME_PERIOD="(\d{4})-M(0[1-9]|1[0-2])"/.exec(tag), value = Number(/OBS_VALUE="([^"]*)"/.exec(tag)?.[1]);
    if (month && value > 0 && Number.isFinite(value)) out[`${month[1]}-${month[2]}`] = value;
  }
  return out;
}
// get(url) → { status, text }. storage: load(country), save(country, data).
export function makePrices({ get, storage, now = Date.now, changed = () => {} }) {
  const table = new Map(), running = new Map(), failedAt = new Map();
  const of = (id) => { if (!table.has(id)) { const d = storage.load(id); table.set(id, d?.index && d.from ? d : null); } return table.get(id); };
  return {
    index: (id) => of(id)?.index ?? null,
    status: (id) => (running.has(id) ? 'loading' : failedAt.has(id) ? 'failed' : 'ok'),
    // The whole series is always replaced: the IMF sometimes starts counting from another year.
    ensure(id, year) {
      if (running.has(id)) return running.get(id);
      const have = of(id), from = Math.min(year, have?.from ?? year);
      if (have && have.from <= year && now() - have.at < FRESH) return Promise.resolve();
      if (now() - (failedAt.get(id) ?? -Infinity) < RETRY) return Promise.resolve();
      const job = get(`${URL}${id}.CPI._T.IX.M?startPeriod=${from}-01`).then(({ status, text }) => {
        const index = status === 200 ? readPrices(text) : {};
        if (!Object.keys(index).length) throw new Error('prices: ' + status);
        table.set(id, { at: now(), from, index }); storage.save(id, table.get(id)); failedAt.delete(id);
      }).catch(() => { failedAt.set(id, now()); }).then(() => { running.delete(id); changed(); });
      running.set(id, job);
      return job;
    },
  };
}

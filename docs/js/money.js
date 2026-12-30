// Money. Amounts are whole numbers of the smallest unit (haléř, kopiyka, cent), so sums are exact.
// Yen and won have no smaller unit.
export const CURRENCIES = [
  ['CZK', 'Czech koruna', 'Kč'], ['UAH', 'Ukrainian hryvnia', '₴'], ['EUR', 'Euro', '€'], ['USD', 'US dollar', '$'],
  ['JPY', 'Japanese yen', '¥'], ['GBP', 'British pound', '£'], ['PLN', 'Polish złoty', 'zł'], ['CHF', 'Swiss franc', 'CHF'],
  ['HUF', 'Hungarian forint', 'Ft'], ['RON', 'Romanian leu', 'lei'], ['BGN', 'Bulgarian lev', 'лв'], ['SEK', 'Swedish krona', 'SEK'],
  ['NOK', 'Norwegian krone', 'NOK'], ['DKK', 'Danish krone', 'DKK'], ['TRY', 'Turkish lira', '₺'], ['CAD', 'Canadian dollar', 'CA$'],
  ['AUD', 'Australian dollar', 'A$'], ['CNY', 'Chinese yuan', 'CN¥'], ['KRW', 'South Korean won', '₩'], ['GEL', 'Georgian lari', '₾'],
];
const symbols = new Map(CURRENCIES.map(([code, , sym]) => [code, sym]));
const NO_SMALL_UNIT = new Set(['JPY', 'KRW']);

// In the form until the person changes the list (Menu, Currencies)
export const START_CURRENCIES = ['UAH', 'CZK', 'EUR', 'JPY', 'USD'];

export const isCurrency = (c) => typeof c === 'string' && /^[A-Z]{3}$/.test(c);
export const digitsOf = (cur) => (NO_SMALL_UNIT.has(cur) ? 0 : 2);
export const symbolOf = (cur) => symbols.get(cur) || cur;
export const toMinor = (number, cur) => Math.round(Number((number * 10 ** digitsOf(cur)).toPrecision(15)));

// Biggest amount accepted: far above any real entry, far below where whole numbers stop being exact.
const MAX = 1e13;

// "1 250,50", "1250.5", "1,250.50" → minor units. Throws with a sentence for the person when it is unclear.
export function parseAmount(text, cur) {
  const s = String(text ?? '').replace(/[\s\u00a0\u202f']/g, '');
  if (!s) throw new Error('Enter the amount.');
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) throw new Error('The amount can only have digits and a decimal point.');
  const digits = digitsOf(cur);
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  let whole = s, part = '';
  if (last >= 0) {
    whole = s.slice(0, last); part = s.slice(last + 1);
    const other = s[last] === '.' ? ',' : '.';
    const grouped = whole.includes(other) && !whole.includes(s[last]);
    const manySame = whole.includes(s[last]) && !whole.includes(other);
    const groups = (str, sep) => new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(str);
    if (grouped && groups(whole, other)) whole = whole.split(other).join('');
    else if (manySame && groups(s, s[last])) { whole = s.split(s[last]).join(''); part = ''; }
    else if (/[.,]/.test(whole)) throw new Error('That amount is not clear. Write it like 1250.50');
  }
  if (part.length > digits) {
    throw new Error(digits ? 'That amount is not clear. Write it like 1250 or 1.25' : `${cur} has no decimals. Write it like 1250`);
  }
  const minor = Number((whole || '0') + part.padEnd(digits, '0'));
  if (!(minor > 0)) throw new Error('The amount must be more than 0.');
  if (minor > MAX) throw new Error('That amount is too big.');
  return minor;
}

// 125050, 'CZK' → "1 250.50" (whole amounts without decimals)
export function formatNumber(minor, cur) {
  const d = digitsOf(cur), unit = 10 ** d, abs = Math.abs(minor);
  const whole = String(Math.floor(abs / unit)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  const rest = abs % unit;
  return (minor < 0 ? '−' : '') + whole + (rest ? '.' + String(rest).padStart(d, '0') : '');
}
export const formatMoney = (minor, cur) => `${formatNumber(minor, cur)}\u00a0${symbolOf(cur)}`;

// For the amount field when an entry is edited: no spaces, so it can be typed over.
export const editable = (minor, cur) => formatNumber(minor, cur).replace(/\u00a0/g, '');

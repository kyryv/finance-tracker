// Dates are text: "2026-12-29", or "2026-12" when the day is not known. No time zones involved.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const two = (n) => String(n).padStart(2, '0');

export const monthNames = MONTHS;
export const daysIn = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const monthOf = (date) => date.slice(0, 7);
export const dayOf = (date) => (date.length > 7 ? Number(date.slice(8)) : null);
export const makeDate = (year, month, day) => `${year}-${two(month)}${day ? '-' + two(day) : ''}`;
export const today = (d = new Date()) => makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());

export const isMonth = (s) => typeof s === 'string' && /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(s);
export function isDate(s) {
  if (typeof s !== 'string') return false;
  if (isMonth(s)) return true;
  const m = /^(\d{4}-\d{2})-(\d{2})$/.exec(s);
  return !!m && isMonth(m[1]) && +m[2] >= 1 && +m[2] <= daysIn(+s.slice(0, 4), +s.slice(5, 7));
}
export const shiftDay = (date, by) => new Date(Date.parse(date) + by * 864e5).toISOString().slice(0, 10);
export function shiftMonth(month, by) {
  const n = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + by;
  return makeDate(Math.floor(n / 12), (n % 12) + 1);
}
export const monthLabel = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export function dayLabel(date) {
  if (date.length === 7) return 'Day not known';
  const [y, m, d] = date.split('-').map(Number);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

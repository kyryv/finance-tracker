// The screen: sign-in, month, form and list.
import { CURRENCIES, parseAmount, formatMoney, symbolOf, digitsOf, editable, isCurrency } from './money.js';
import { today, monthOf, dayOf, shiftMonth, monthLabel, dayLabel, monthNames } from './dates.js';
import { totals, categoryId, sameName, LIMITS } from './model.js';
import { COLORS, colorStyle, freeColor } from './colors.js';
import * as store from './store.js';
import { makeBackup } from './importer.js';
import { openImport } from './importview.js';
import { kindOf, openStatements, openRules } from './bankview.js';
import { noteHtml, totalHtml } from './notes.js';
import { sortable } from './order.js';
import { boxView } from './boxview.js';
import { makePicker } from './picker.js';
import { makeDayPicker } from './daypick.js';
import { windowTop, closable } from './window.js';
import { suggest, usual } from './suggest.js';
import { spending, flow, windowOf, ringHtml, pointRing, flowHtml, flowNow, flowTable } from './charts.js';
import { makeRates, overview, convert } from './rates.js';
import { makePrices } from './prices.js';
import { memory } from './memory.js';

const $ = (id) => document.getElementById(id);
const { state } = store;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const remember = (k, v) => { try { localStorage.setItem('ft2.' + k, v); } catch { /* private window */ } };
const recall = (k) => { try { return localStorage.getItem('ft2.' + k); } catch { return null; } };
const DEMO = new URLSearchParams(location.search).has('demo');
const PAGE = 150;

let month = monthOf(today()); // or 'all'
let filter = '', search = '', shown = PAGE;
let editing = null;           // id of the entry in the form
let type = 'expense';
let source = null;
let target = isCurrency(recall('target')) ? recall('target') : 'CZK'; // everything together is shown in this currency
const rates = makeRates({
  today, changed: () => draw(),
  get: async (url) => { const res = await fetch(url, { signal: AbortSignal.timeout(15000) }); return { status: res.status, json: await res.json().catch(() => null) }; },
  storage: { load: (c) => { try { return JSON.parse(recall('rates.' + c)); } catch { return null; } }, save: (c, d) => remember('rates.' + c, JSON.stringify(d)) },
});

// ---- small helpers ----
function toast(text, action) {
  const t = toast.box;
  (dialog.open ? dialog : document.body).append(t); // a window blocks everything outside it, also “Undo”
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 2600);
}
toast.box = $('toast');
const dialog = $('dialog');
dialog.addEventListener('close', () => document.body.append(toast.box));
closable(dialog);
const setHtml = (el, html) => { if (el.innerHTML !== html && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
const options = (list, chosen) => list.map(([v, label]) => `<option value="${esc(v)}"${String(v) === String(chosen) ? ' selected' : ''}>${esc(label)}</option>`).join('');
const press = (box, value) => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === value));
const catOf = (id) => state.categories.find((c) => c.id === id);
const catName = (id) => catOf(id)?.name || 'No category';
const isPhone = () => matchMedia('(max-width: 859px)').matches;

// ---- tabs, only on a phone: on a PC everything is on one page ----
let tab = 'overview';
function showTab(t, top = true) {
  tab = document.body.dataset.view = t;
  $('tabs').querySelectorAll('[data-tab]').forEach((b) => (b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (top) scrollTo({ top: 0, behavior: 'instant' });
}
$('tabs').onclick = (e) => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) showTab(t); };
showTab(tab, false);

// ---- month ----
function months() {
  const list = [monthOf(today()), ...state.entries.map((e) => monthOf(e.date))].sort();
  const out = [];
  for (let m = list.at(-1); m >= list[0]; m = shiftMonth(m, -1)) out.push(m);
  return out;
}
function showMonth(m) { if (tab === 'boxes') showTab('entries'); month = m; shown = PAGE; followMonth(); draw(); }
$('m-prev').onclick = () => showMonth(shiftMonth(month, -1));
$('m-next').onclick = () => showMonth(shiftMonth(month, 1));
$('m-pick').onchange = (e) => showMonth(e.target.value);

// ---- drawing ----
function draw() {
  if (!state.ready) return;
  const all = months();
  const known = month === 'all' || all.includes(month) ? all : [...all, month].sort().reverse();
  setHtml($('m-pick'), options([['all', 'All months'], ...known.map((m) => [m, monthLabel(m)])], month));
  $('m-pick').value = month;
  $('m-prev').disabled = month === 'all' || month <= all.at(-1);
  $('m-next').disabled = month === 'all' || month >= all[0];

  const here = month === 'all' ? state.entries : state.entries.filter((e) => monthOf(e.date) === month);
  setHtml($('notes'), here.length ? notesHtml(here) : `<p class="empty">${state.entries.length ? `Nothing in ${month === 'all' ? 'any month' : monthLabel(month)} yet.` : 'Add your first entry, or choose Menu, then “Import a file” to bring in a bank statement, an Alza invoice or a backup.'}</p>`);
  ensureRates();
  drawCharts(here, all);
  drawList(here);
  boxes.draw(setHtml);
  drawCategories();
  drawCurrencies();
  $('banner').hidden = !state.damaged && !DEMO;
  $('banner').textContent = DEMO ? 'This is a demo with invented data. Nothing you do here is saved.'
    : `${state.damaged} stored ${state.damaged === 1 ? 'item' : 'items'} could not be read and ${state.damaged === 1 ? 'is' : 'are'} missing from the totals.`;
  drawSync();
}
const missingText = (map) => [...map].map(([cur, n]) => `${n} in ${cur}`).join(', ');
function notesHtml(here) {
  const own = totals(here), all = overview(here, target, rates.rate);
  const used = [...new Set([target, ...totals(state.entries).keys(), ...state.currencies])];
  const choices = options([...state.currencies, ...used.filter((c) => !state.currencies.includes(c))].map((c) => [c, c]), target);
  const missing = missingText(all.missing);
  const info = all.exact ? '' : rates.status === 'loading' && missing ? 'Loading exchange rates…'
    : missing ? `Not included, because there is no exchange rate: ${esc(missing)}.${rates.status === 'failed' ? ' The rates could not be loaded. They are tried again when you are online.' : ''}`
      : '≈ uses the central bank rate of each day. Your bank’s differs a little.';
  const alone = own.size === 1 && own.has(target) && !own.get(target).exchanged;
  return totalHtml(target, all, choices, info, thanBefore(all)) + (alone ? '' : `<div class="each">${[...own].map(([cur, t]) => noteHtml(cur, t)).join('')}</div>`);
}
// "1 200 Kč less than by this day in November". Empty when there is nothing fair to compare with.
function thanBefore(all) {
  if (month === 'all' || all.missing.size || month > monthOf(today())) return '';
  const now = month === monthOf(today()), before = shiftMonth(month, -1), until = +today().slice(8);
  const o = overview(state.entries.filter((e) => monthOf(e.date) === before && (!now || !dayOf(e.date) || dayOf(e.date) <= until)), target, rates.rate);
  if (!o.spent || o.missing.size) return '';
  const diff = all.spent - o.spent, when = `${now ? 'by this day in' : 'in'} ${monthNames[+before.slice(5) - 1]}`;
  return diff ? `${all.exact && o.exact ? '' : '≈ '}${esc(formatMoney(Math.abs(diff), target))} ${diff < 0 ? 'less' : 'more'} than ${when}` : `The same as ${when}`;
}
// ---- charts ----
const narrow = matchMedia('(max-width: 1099px)'); // less room for months
let flowOf = new Map(), hereSum = null; // what the charts show now
function drawCharts(here, all) {
  $('charts').hidden = !state.entries.some((e) => e.type !== 'exchange');
  if ($('charts').hidden) return;
  hereSum = overview(here, target, rates.rate);
  const place = month === 'all' ? 'any month' : monthLabel(month);
  const list = spending(here, target, rates.rate, hereSum, (id) => (catOf(id) ? id : ''));
  setHtml($('ring'), ringHtml(list, target, hereSum.exact, catOf) || `<p class="empty">${hereSum.missing.size ? 'Waiting for exchange rates.' : `No spending in ${place}.`}</p>`);
  pointRing($('ring'), null, ringTotal());
  flowOf = flow(state.entries, [...new Set([...all, ...(month === 'all' ? [] : [month])])].sort(), target, rates.rate);
  const seen = windowOf([...flowOf.keys()], month, narrow.matches ? 6 : 12);
  setHtml($('flow'), flowHtml(new Map(seen.map((m) => [m, flowOf.get(m)])), month, target));
  setHtml($('flow-table'), flowTable(flowOf, target));
  showFlow(null);
  const missing = new Map();
  for (const o of flowOf.values()) for (const [cur, n] of o.missing) missing.set(cur, (missing.get(cur) || 0) + n);
  $('flow-info').hidden = !missing.size;
  $('flow-info').textContent = rates.status === 'loading' ? 'Loading exchange rates…' : `Not included, because there is no exchange rate: ${missingText(missing)}.`;
}
const ringTotal = () => `${hereSum.exact ? '' : '≈ '}${formatMoney(hereSum.spent, target)}`;
function showFlow(m) {
  const o = m ? flowOf.get(m) : month === 'all' ? hereSum : flowOf.get(month);
  if (o) setHtml($('flow-now'), flowNow(m || month !== 'all' ? monthLabel(m || month) : 'All months together', o, target));
}
const partOf = (e) => e.target.closest?.('[data-part]')?.dataset.part ?? null, monthAt = (e) => e.target.closest?.('[data-m]')?.dataset.m ?? null;
for (const ev of ['pointerover', 'focusin']) {
  $('ring').addEventListener(ev, (e) => pointRing($('ring'), partOf(e), ringTotal()));
  $('flow').addEventListener(ev, (e) => showFlow(monthAt(e)));
}
for (const ev of ['pointerleave', 'focusout']) {
  $('ring').addEventListener(ev, () => pointRing($('ring'), null, ringTotal()));
  $('flow').addEventListener(ev, () => showFlow(null));
}
// A click on a month opens it. The chart stays where it is on the screen, although the totals above it change.
$('flow').addEventListener('click', (e) => {
  const m = monthAt(e);
  if (!m) return;
  const before = $('flow').getBoundingClientRect().top;
  showMonth(m);
  $('flow').querySelector(`[data-m="${m}"]`)?.focus({ preventScroll: true });
  scrollBy({ top: $('flow').getBoundingClientRect().top - before, behavior: 'instant' });
});
narrow.addEventListener('change', () => draw());

$('notes').addEventListener('change', (e) => { if (e.target.id === 'target') { target = e.target.value; remember('target', target); draw(); $('target')?.focus({ preventScroll: true }); } });
const ensureRates = () => rates.ensure([...state.entries, ...boxes.needs()], target);
addEventListener('online', ensureRates);
// "1 € = 24.47 Kč", always with the bigger unit first so the number is easy to read
function rateText(from, to, rate) {
  if (rate < 1) [from, to, rate] = [to, from, 1 / rate];
  return `1 ${symbolOf(from)} = ${rate.toFixed(rate < 10 ? 3 : 2)} ${symbolOf(to)}`;
}
const paidRate = (x) => (x.toAmount / 10 ** digitsOf(x.toCurrency)) / (x.amount / 10 ** digitsOf(x.currency));
function estimate(e) {
  if (e.type === 'exchange' || e.currency === target) return '';
  const rate = rates.rate(e.currency, target, e.date);
  if (rate === null) return '';
  const minor = Math.round(convert(e.amount, e.currency, target, rate));
  return `<span class="conv">≈ ${esc(formatMoney(minor >= 100 * 10 ** digitsOf(target) ? Math.round(minor / 10 ** digitsOf(target)) * 10 ** digitsOf(target) : minor, target))}</span>`;
}
// "Mon 28 Dec" when the day stands at the side, else in full. The style sheet hides the ends of the words.
const dayHtml = (d) => dayLabel(d).replace(/^(\S{3})(\S*) (\d+) (\S{3})(\S*)$/, (_, a, b, n, c, e) => `${a}<span>${b}</span> ${n} ${c}<span>${e}</span>`);
function drawList(here) {
  const q = search.trim().toLowerCase();
  const list = here.filter((e) => (!filter || (filter === 'income' ? e.type === 'income' : e.group === filter))
    && (!q || [e.what, e.note, catName(e.category)].some((s) => s.toLowerCase().includes(q))));
  $('list-title').textContent = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;
  press($('l-filter'), filter);
  let html = '', day = null;
  for (const e of list.slice(0, shown)) {
    if (e.date !== day) {
      if (day !== null) html += '</ul></section>';
      day = e.date;
      html += `<section class="day-of"><h3>${dayHtml(day)}${month === 'all' ? (day.length === 7 ? `, ${monthLabel(day)}` : ` ${day.slice(0, 4)}`) : ''}</h3><ul>`;
    }
    html += `<li><button type="button" class="entry${e.id === editing ? ' on' : ''}" data-id="${esc(e.id)}">
      <span class="what">${esc(e.what)}</span><span class="sum${e.type === 'income' ? ' in' : ''}">${e.type === 'income' ? '+' : ''}${esc(formatMoney(e.amount, e.currency))}${e.type === 'exchange' ? ` <span class="to">to</span> ${esc(formatMoney(e.toAmount, e.toCurrency))}` : ''}</span>
      <span class="about">${e.type === 'exchange' ? `<i class="swap"></i>Exchange<em>${esc(rateText(e.currency, e.toCurrency, paidRate(e)))}</em>` : `<i style="${colorStyle(catOf(e.category)?.color)}"></i>${esc(catName(e.category))}`}${e.group ? `<em>${e.group === 'living' ? 'Living' : 'Surviving'}</em>` : ''}${e.note ? `<em>${esc(e.note)}</em>` : ''}</span>${estimate(e)}</button></li>`;
  }
  if (day !== null) html += '</ul></section>';
  if (!list.length) html = `<p class="empty">${here.length ? 'No entry matches. Change the search or the filter.' : 'No entries here.'}</p>`;
  if (list.length > shown) html += `<button type="button" class="quiet" id="more">Show ${Math.min(PAGE, list.length - shown)} more</button>`;
  setHtml($('list'), html);
}
function drawSync() {
  $('sync').textContent = DEMO ? '' : !navigator.onLine ? (state.pending ? 'No connection. Your changes are safe on this device and will be sent later.' : 'No connection. You can keep working.')
    : state.pending ? 'Saving…' : 'All changes are saved.';
}
addEventListener('online', drawSync); addEventListener('offline', drawSync);

// ---- form ----
let byHand = false; // the category was chosen by the person, so a suggestion does not change it
const category = makePicker($('f-cat'), 'Category', () => { byHand = true; error(''); }, undefined, 'Choose');
// The date. A new entry goes into the month shown at the top: today in this month, else the day has to be chosen.
const day = makeDayPicker($('f-date'), 'Date', () => { error(''); drawRate(); });
const startDay = () => (month === 'all' || month === monthOf(today()) ? day.set(today()) : day.set('', month));
function followMonth() { if (!editing && month !== 'all' && monthOf(day.value) !== month) startDay(); }
const drawCategories = (chosen) => category.draw(state.categories.filter((c) => c.type === type), chosen);
function setType(v) {
  if (type !== v) byHand = false;
  type = v; press($('f-type'), v);
  const swap = v === 'exchange';
  $('f-cat-row').hidden = swap; $('f-got').hidden = !swap;
  $('f-amount-label').textContent = swap ? 'You paid' : 'Amount';
  $('f-what').placeholder = swap ? 'Exchange' : '';
  drawRate();
  drawCategories(); drawOften();
}
function setCurrency(cur, field = 'f-cur') {
  const list = state.currencies.includes(cur) ? state.currencies : [...state.currencies, cur];
  $(field).innerHTML = options(list.map((c) => [c, c]), cur);
}
// The list of currencies changed, here or on another device: keep what is chosen in the form.
function drawCurrencies() {
  const now = state.currencies.join();
  if (now === drawCurrencies.last) return;
  drawCurrencies.last = now;
  for (const f of ['f-cur', 'f-to-cur']) if ($(f).value) setCurrency($(f).value, f);
}
// Under an exchange: the rate you got, next to the central bank rate of that day.
function drawRate() {
  const x = { currency: $('f-cur').value, toCurrency: $('f-to-cur').value }, date = day.value;
  $('f-rate').hidden = true;
  if (type !== 'exchange' || !x.currency || !x.toCurrency || !date) return;
  let text = '';
  try { x.amount = parseAmount($('f-amount').value, x.currency); x.toAmount = parseAmount($('f-to-amount').value, x.toCurrency); } catch { x.amount = 0; }
  if (x.currency !== x.toCurrency) {
    if (x.amount) text = `Your rate: ${rateText(x.currency, x.toCurrency, paidRate(x))}. `;
    const bank = rates.rate(x.currency, x.toCurrency, date);
    if (bank) text += `Central bank: ${rateText(x.currency, x.toCurrency, bank)}`;
    else rates.ensure([{ ...x, date }], x.toCurrency).then(() => { if (rates.rate(x.currency, x.toCurrency, date)) drawRate(); });
  }
  $('f-rate').textContent = text; $('f-rate').hidden = !text;
}
function error(text, field) { $('f-error').textContent = text || ''; $('f-error').hidden = !text; if (field) $(field).focus(); }

function showNote(on) { $('f-note').hidden = !on; $('f-note-open').hidden = on; }
$('f-note-open').onclick = () => { showNote(true); $('f-note').focus(); };

function fillForm(e) {
  editing = e?.id ?? null; byHand = !!e;
  $('form-title').textContent = e ? 'Edit entry' : 'New entry';
  $('f-save').textContent = e ? 'Save' : 'Add';
  $('f-delete').hidden = !e; $('f-close').setAttribute('aria-label', e ? 'Cancel editing' : 'Close');
  showNote(!!e?.note);
  $('f-what').value = e?.what ?? ''; $('f-note').value = e?.note ?? '';
  $('f-amount').value = e ? editable(e.amount, e.currency) : '';
  const last = recall('currency') ?? 'CZK';
  setCurrency(e?.currency ?? (state.currencies.includes(last) ? last : state.currencies[0]));
  $('f-to-amount').value = e?.toAmount ? editable(e.toAmount, e.toCurrency) : '';
  setCurrency(e?.toCurrency ?? (state.currencies.find((c) => c !== $('f-cur').value) || $('f-cur').value), 'f-to-cur');
  if (e) day.set(e.date);
  setType(e?.type ?? type);
  drawCategories(e?.category ?? '');
  error('');
  $('form').classList.toggle('editing', !!e);
  document.querySelectorAll('.entry').forEach((b) => b.classList.toggle('on', b.dataset.id === editing));
}
function openForm(e) {
  fillForm(e);
  if (!e && monthOf(day.value) !== month) startDay();
  if (isPhone()) { document.body.classList.add('sheet'); $('shade').hidden = false; $('form').scrollTop = 0; }
  $(isPhone() && e ? 'f-save' : 'f-what').focus({ preventScroll: true });
}
function closeForm() {
  document.body.classList.remove('sheet'); $('shade').hidden = true;
  if (editing) { type = 'expense'; fillForm(null); startDay(); }
}
$('f-type').onclick = (e) => { if (e.target.dataset.v) setType(e.target.dataset.v); };
$('form').addEventListener('input', () => { error(''); drawRate(); }); $('form').addEventListener('change', drawRate);
// Names used before, the most used first. A choice brings back the category and the currency, and the amount
// when the last two were the same. Then only the amount is left to write.
const habits = () => usual(state.entries, type, today()).map((x) => ({ ...x, color: catOf(x.category)?.color, about: type === 'exchange' ? '' : catName(x.category), price: `${x.regular ? '' : 'last '}${formatMoney(x.amount, x.currency)}` }));
let filled = ''; // the amount the app wrote itself: only that one may be replaced
function useHabit(x) {
  $('f-what').value = x.name;
  if (filled && $('f-amount').value === filled) $('f-amount').value = '';
  filled = '';
  if (!byHand) drawCategories(x.category);
  if (!editing && !$('f-amount').value) {
    setCurrency(x.currency);
    if (x.regular && type !== 'exchange') $('f-amount').value = filled = editable(x.amount, x.currency);
  }
  error(''); $('f-amount').focus(); $('f-amount').select(); // a new amount can be typed over it
}
suggest($('f-what'), habits, useHabit);
function knownName() {
  const same = !editing && !byHand && state.entries.find((e) => e.type === type && sameName(e.what, $('f-what').value));
  if (same) drawCategories(same.category);
}
$('f-what').addEventListener('change', knownName);
// Enter goes on to the amount while it is empty.
$('f-what').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.defaultPrevented && $('f-what').value.trim() && !$('f-amount').value) { e.preventDefault(); $('f-amount').focus(); } });
// On a phone the usual names are buttons under the field.
let often = [];
function drawOften() {
  often = editing || type === 'exchange' ? [] : habits().slice(0, 8);
  $('f-often').hidden = !often.length;
  setHtml($('f-often'), often.map((x, i) => `<button type="button" data-i="${i}"><i style="${colorStyle(x.color)}"></i>${esc(x.name)}</button>`).join(''));
}
$('f-often').onclick = (e) => { const x = often[e.target.closest('button')?.dataset.i]; if (x) useHabit(x); };
// Shows where the entry went in the list.
function pointOut(id) { const row = [...document.querySelectorAll('.entry')].find((b) => b.dataset.id === id); row?.classList.add('fresh'); row?.addEventListener('animationend', () => row.classList.remove('fresh'), { once: true }); }
$('f-close').onclick = $('shade').onclick = closeForm;
$('open-form').onclick = () => openForm(null);
$('form').onsubmit = (ev) => {
  ev.preventDefault();
  const swap = type === 'exchange', what = $('f-what').value.trim() || (swap ? 'Exchange' : ''), currency = $('f-cur').value;
  if (!what) return error('Write what it was.', 'f-what');
  let amount;
  try { amount = parseAmount($('f-amount').value, currency); } catch (e) { return error(e.message, 'f-amount'); }
  const more = {};
  if (swap) {
    more.toCurrency = $('f-to-cur').value;
    if (more.toCurrency === currency) return error('Choose two different currencies.', 'f-to-cur');
    try { more.toAmount = parseAmount($('f-to-amount').value, more.toCurrency); } catch (e) { return error(e.message.replace('the amount', 'the amount you got'), 'f-to-amount'); }
  }
  const cat = swap ? '' : category.value;
  if (!swap && !cat) return error('Choose a category.', 'f-cat');
  // Surviving or Living comes from the category. An entry that keeps its category keeps what it had.
  const old = editing && state.entries.find((e) => e.id === editing);
  const group = type !== 'expense' ? null : old && old.category === cat && old.group ? old.group : catOf(cat)?.group || 'living';
  const date = day.value;
  if (!date) return error(`Choose the day${month === 'all' ? '' : ` in ${monthLabel(month)}`}.`, 'f-date');
  const fields = { type, date, what, amount, currency, ...more, category: cat, group, note: $('f-note').value.trim() };
  remember('currency', currency);
  const m = monthOf(date), other = month !== 'all' && m !== month;
  const look = other ? { label: `Show ${monthLabel(m)}`, run: () => showMonth(m) } : null;
  if (editing) {
    if (!store.changeEntry(editing, fields)) return error('This entry was deleted on another device. Cancel, then add it again.');
    const id = editing;
    closeForm();
    toast('Saved', look);
    pointOut(id);
  } else {
    const made = store.addEntry(fields);
    if (swap) type = 'expense';
    fillForm(null);
    if (isPhone()) closeForm(); else $('f-what').focus();
    toast(`Added ${formatMoney(amount, currency)}`, look);
    pointOut(made.id);
  }
};
$('f-delete').onclick = () => {
  const gone = store.removeEntry(editing);
  closeForm();
  if (gone) toast(`Deleted “${gone.what}”`, { label: 'Undo', run: () => store.restoreEntry(gone) });
};

// ---- list ----
$('list').onclick = (ev) => {
  if (ev.target.id === 'more') { shown += PAGE; return draw(); }
  const e = state.entries.find((x) => x.id === ev.target.closest('.entry')?.dataset.id);
  if (e) openForm(e);
};
$('l-filter').onclick = (e) => { if (e.target.dataset.v !== undefined) { filter = e.target.dataset.v; draw(); } };
$('l-search').oninput = (e) => { search = e.target.value; shown = PAGE; draw(); };

// ---- boxes ----
const prices = makePrices({
  changed: () => draw(),
  get: async (url) => { const res = await fetch(url, { signal: AbortSignal.timeout(20000) }); return { status: res.status, text: await res.text() }; },
  storage: { load: (c) => { try { return JSON.parse(recall('prices.' + c)); } catch { return null; } }, save: (c, d) => remember('prices.' + c, JSON.stringify(d)) },
});
const boxes = boxView({ dialog, toast, rates, prices, target: () => target, refresh: () => draw(), memory: { load: () => recall('country'), save: (c) => remember('country', c) } });

// ---- categories ----
const kinds = [['surviving', 'Surviving'], ['living', 'Living'], ['income', 'Income']];
const fromKind = (k) => (k === 'income' ? { type: 'income', group: null } : { type: 'expense', group: k });
const nextSort = () => Math.max(-1, ...state.categories.map((c) => c.sort)) + 1;
// The usual id belongs to the name. After a rename it may be taken by the renamed category.
function freeId(t, name) { let id = categoryId(t, name); while (state.categories.some((c) => c.id === id)) id += 'x'; return id; }
const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"/></svg>';
const countText = (n) => (n === 1 ? '1 entry' : `${n} entries`);
// Deletes at once when nothing uses it. Else asks, in the same row, where the entries go.
function dropCategory(li, count) {
  const c = catOf(li.dataset.id), others = state.categories.filter((x) => x.type === c?.type && x.id !== c.id), open = li.querySelector('.c-move');
  dialog.querySelectorAll('.c-move').forEach((p) => { p.closest('li').querySelector('.c-gone').setAttribute('aria-expanded', 'false'); p.remove(); });
  if (open || !c) return;
  if (!others.length) return toast('The last category cannot be deleted. Add another one first.');
  const go = (to) => {
    const y = dialog.scrollTop, gone = store.removeCategory(c.id, to);
    if (!gone) return;
    const again = () => { draw(); if (dialog.open && dialog.querySelector('.cats')) { const at = dialog.scrollTop; openCategories(); dialog.scrollTop = at; } };
    again(); dialog.scrollTop = y;
    toast(to ? `Deleted “${c.name}”. ${countText(count)} moved to “${to.name}”` : `Deleted “${c.name}”`, { label: 'Undo', run: () => { store.restoreCategory(gone); again(); } });
  };
  if (!count) return go(null);
  li.querySelector('.c-gone').setAttribute('aria-expanded', 'true');
  li.insertAdjacentHTML('beforeend', `<div class="c-move"><label class="field">Move ${countText(count)} to<select>${options([['', 'Choose a category'], ...others.map((x) => [x.id, x.name])], '')}</select></label><button type="button" class="main" disabled>Move and delete</button></div>`);
  const pick = li.querySelector('.c-move select'), ok = li.querySelector('.c-move .main');
  pick.onchange = (e) => { e.stopPropagation(); ok.disabled = !pick.value; };
  ok.onclick = (e) => { e.stopPropagation(); go(catOf(pick.value)); };
  pick.focus(); li.querySelector('.c-move').scrollIntoView({ block: 'nearest' });
}
function openCategories(message = '') {
  const used = new Map();
  state.entries.forEach((e) => used.set(e.category, (used.get(e.category) || 0) + 1));
  dialog.innerHTML = `${windowTop('Categories')}
    <form class="adder" id="c-add"><label class="field grow">New category<input id="c-name" maxlength="${LIMITS.category}"></label><label class="field">Kind<select id="c-kind">${options(kinds, 'living')}</select></label><button class="main">Add</button></form>
    <p class="error" id="c-error" role="alert"${message ? '' : ' hidden'}>${esc(message)}</p>
    <p class="soft">Click a colour to change it, drag ⠿ to change the order. Surviving or Living is used for new entries. When you delete a category, you choose where its entries go.</p><p class="sr" role="status" id="c-moved"></p>
    ${[['expense', 'Spending'], ['income', 'Income']].map(([t, title]) => `<h3>${title}</h3><ul class="cats" aria-label="${title}">${state.categories.filter((c) => c.type === t).map((c) => `<li data-id="${esc(c.id)}"><button type="button" class="grip" aria-label="Move ${esc(c.name)}: drag, or use the arrow keys"><svg viewBox="0 0 12 20" aria-hidden="true"><path d="M3 4h.01M9 4h.01M3 10h.01M9 10h.01M3 16h.01M9 16h.01"/></svg></button><button type="button" class="swatch" style="${colorStyle(c.color)}" aria-label="Colour of ${esc(c.name)}" aria-expanded="false"></button><input value="${esc(c.name)}" maxlength="${LIMITS.category}" aria-label="Name of ${esc(c.name)}">
      ${c.type === 'income' ? '<span class="soft">Income</span>' : `<select aria-label="Kind of ${esc(c.name)}">${options(kinds.slice(0, 2), c.group)}</select>`}
      <span class="soft c-used">${countText(used.get(c.id) || 0)}</span><button type="button" class="icon danger c-gone" aria-label="Delete ${esc(c.name)}" aria-expanded="false">${BIN}</button></li>`).join('')}</ul>`).join('')}
    <form method="dialog" class="row end"><button class="main">Done</button></form>`;
  $('c-add').onsubmit = (e) => {
    e.preventDefault();
    const name = $('c-name').value.trim(), kind = fromKind($('c-kind').value);
    const no = !name ? 'Write a name.' : state.categories.some((c) => c.type === kind.type && sameName(c.name, name)) ? `There is already a category “${name}”.` : '';
    if (no) { $('c-error').textContent = no; $('c-error').hidden = false; $('c-name').focus(); return; }
    const made = { id: freeId(kind.type, name), ...kind, name, color: freeColor(state.categories), sort: nextSort() };
    store.saveCategory(made);
    if (!catOf(made.id)) { state.categories.push(made); draw(); }
    openCategories(); $('c-name').focus();
    toast(`Added “${name}”`);
  };
  const lists = [...dialog.querySelectorAll('.cats')], each = (name, run) => lists.forEach((l) => { l[name] = run; });
  lists.forEach((l) => sortable(l, (name, at, of) => {
    store.saveOrder(lists.flatMap((x) => [...x.children].map((li) => li.dataset.id)));
    $('c-moved').textContent = `${name} is now ${at} of ${of}`;
  }));
  each('onchange', (e) => {
    const li = e.target.closest('li'), c = state.categories.find((x) => x.id === li.dataset.id);
    if (!c) return;
    const name = li.querySelector('input').value.trim(), g = li.querySelector('select')?.value ?? null;
    const twin = state.categories.some((x) => x.id !== c.id && x.type === c.type && sameName(x.name, name));
    if (!name || twin) { li.querySelector('input').value = c.name; if (twin) toast(`There is already a category “${name}”`); return; }
    store.saveCategory({ ...catOf(c.id), name, group: g });
  });
  each('onclick', (e) => {
    const li = e.target.closest('li'), name = e.target.dataset.color;
    if (e.target.closest('.c-gone')) return dropCategory(li, used.get(li.dataset.id) || 0);
    if (e.target.matches('.swatch')) {
      const open = li.querySelector('.palette'), c = catOf(li.dataset.id);
      dialog.querySelectorAll('.palette').forEach((p) => { p.parentNode.querySelector('.swatch').setAttribute('aria-expanded', 'false'); p.remove(); });
      if (open || !c) return;
      e.target.setAttribute('aria-expanded', 'true');
      li.insertAdjacentHTML('beforeend', `<div class="palette" role="group" aria-label="Colours">${Object.keys(COLORS).map((n) => `<button type="button" data-color="${n}" style="${colorStyle(n)}" aria-label="${n}" aria-pressed="${n === c.color}"></button>`).join('')}</div>`);
    }
    if (name) { store.saveCategory({ ...catOf(li.dataset.id), color: name }); const b = li.querySelector('.swatch'); b.style.cssText = colorStyle(name); b.setAttribute('aria-expanded', 'false'); li.querySelector('.palette').remove(); b.focus(); }
  });
  if (!dialog.open) dialog.showModal();
}
$('do-cats').onclick = () => openCategories();

// ---- currencies ----
function openCurrencies() {
  const mine = state.currencies, nameOf = (c) => CURRENCIES.find(([code]) => code === c)?.[1] || c, rest = CURRENCIES.filter(([c]) => !mine.includes(c));
  const save = (codes) => { store.saveCurrencies(codes); state.currencies = codes; draw(); openCurrencies(); };
  dialog.innerHTML = `${windowTop('Currencies')}
    ${rest.length ? `<form class="adder" id="u-add"><label class="field grow">New currency<select id="u-code">${options(rest.map(([c, n]) => [c, `${c}, ${n}`]), '')}</select></label><button class="main">Add</button></form>` : ''}
    <p class="soft">These are offered when you add an entry. Removing one here does not change your entries.</p>
    <ul class="curs">${mine.map((c) => `<li><b>${esc(c)}</b><span>${esc(nameOf(c))}</span>${mine.length > 2 ? `<button type="button" class="quiet danger" data-code="${esc(c)}" aria-label="Remove ${esc(nameOf(c))}">Remove</button>` : ''}</li>`).join('')}</ul>
    <form method="dialog" class="row end"><button class="main">Done</button></form>`;
  if (rest.length) $('u-add').onsubmit = (e) => { e.preventDefault(); const c = $('u-code').value; save([...mine, c]); toast(`Added ${nameOf(c)}`); };
  dialog.querySelector('.curs').onclick = (e) => { const c = e.target.dataset.code; if (c) save(mine.filter((x) => x !== c)); };
  if (!dialog.open) dialog.showModal();
}
$('do-curs').onclick = openCurrencies;

// ---- menu, files ----
const menu = (open) => { $('menu').hidden = !open; $('menu-btn').setAttribute('aria-expanded', open); };
$('menu-btn').onclick = () => menu($('menu').hidden);
document.addEventListener('click', (e) => { if (!e.target.closest('.menu') || e.target.closest('#menu')) menu(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dialog.open) { if (!$('menu').hidden) menu(false); else closeForm(); } });
$('do-import').onclick = () => { $('file').value = ''; $('file').click(); };
// Statements and invoices are shown together in one window, which also says when a file cannot be read. A backup has its own window, after that.
$('file').onchange = async () => {
  const files = await Promise.all([...$('file').files].map(async (file) => ({ file, kind: await kindOf(file).catch(() => 'pdf') }))), papers = files.filter((f) => f.kind);
  const done = (text, m, undo) => { toast(text, undo && { label: 'Undo', run: undo }); if (m) showMonth(m); };
  const closed = async () => { if (dialog.open) await new Promise((r) => dialog.addEventListener('close', r, { once: true })); };
  if (papers.length) { await openStatements(dialog, papers, done); await closed(); }
  for (const { file } of files.filter((f) => !f.kind)) {
    await openImport(dialog, file, done);
    if (dialog.open && !toast.box.hidden) dialog.append(toast.box); // “Undo” of the window before
    await closed();
  }
};
$('do-rules').onclick = () => openRules(dialog);
$('do-backup').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(makeBackup(state), null, 1)], { type: 'application/json' }));
  a.download = `finance-backup-${today()}${DEMO ? '-demo' : ''}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`Backup with ${state.entries.length} entries downloaded`);
};
$('do-out').onclick = () => {
  if (state.pending && !confirm('Some changes are not sent yet. They stay on this device and are sent after you sign in here again. Sign out?')) return;
  source.signOut();
};

// ---- start ----
function gate(html) { $('app').hidden = true; $('gate').hidden = false; $('gate-text').innerHTML = html; }
function failed(e, what) {
  console.error(e);
  if (e.code === 'permission-denied') {
    if (what === 'read') { store.stop(); gate('<h1>No access</h1><p>This account is not on the list of people who can use this app.</p><button type="button" class="main" id="g-out">Use another account</button>'); $('g-out').onclick = () => source.signOut(); } else toast('The database refused this change, so it was not saved.');
  } else toast(what === 'read' ? 'The data could not be loaded. Reload the page.' : 'This change could not be saved. Check it and try again.');
}
function onUser(user) {
  if (!user) {
    store.stop();
    gate('<h1>Finance Tracker</h1><p>Your spending, income and savings in every currency you use.</p><button type="button" class="main" id="g-in">Sign in with Google</button><p class="error" id="g-error" role="alert"></p>');
    $('g-in').onclick = () => source.signIn().catch((e) => { console.error(e); $('g-error').textContent = navigator.onLine ? 'Signing in did not work. Try again.' : 'You need a connection to sign in.'; });
    return;
  }
  $('who').textContent = DEMO ? '' : user.email;
  gate('<p>Loading your entries…</p>');
  let first = true;
  store.start(source, { fail: failed, change() {
    if (!state.ready) return;
    if (first) { first = false; $('gate').hidden = true; $('app').hidden = false; fillForm(null); startDay(); if (!isPhone()) $('f-what').focus(); }
    draw();
  } });
}
async function begin() {
  if (DEMO) { $('do-out').hidden = true; source = memory((await import('./demo.js')).demoData()); return source.onUser(onUser); }
  const { configured, connect } = await import('./firebase.js');
  if (!configured) return gate('<h1>Not connected yet</h1><p>The database is not set up. You can look around in the demo; nothing is saved there.</p><a class="main" href="?demo">Open the demo</a>');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((r) => r.active.postMessage('refill')).catch(console.error);
  try { source = await connect(); } catch (e) { console.error(e); return gate('<h1>The app could not start</h1><p>Check the connection and reload the page.</p>'); }
  source.onUser(onUser);
}
begin();

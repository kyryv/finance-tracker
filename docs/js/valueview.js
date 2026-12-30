// The window “Value over time”: for one box or all of them, what the saved money is worth now compared with the day it was saved.
import { windowTop } from './window.js';
import * as store from './store.js';
import { lots, exchanged, buying, history, yearsNeeded, scale, percent } from './value.js';
import { COUNTRIES } from './prices.js';
import { CURRENCIES, formatMoney, formatNumber, digitsOf } from './money.js';
import { today, monthLabel, monthNames } from './dates.js';

const $ = (id) => document.getElementById(id);
const { state } = store;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const options = (list, chosen) => list.map(([v, label]) => `<option value="${esc(v)}"${v === chosen ? ' selected' : ''}>${esc(label)}</option>`).join('');
const day = (d) => `${d.length === 7 ? '' : `${+d.slice(8)} `}${monthNames[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
const nameOf = (cur) => CURRENCIES.find(([c]) => c === cur)?.[1] || cur;
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
// An estimate: whole units, small amounts with cents
const about = (n, cur, same = false) => { const unit = 10 ** digitsOf(cur), whole = same || Math.abs(n) < 100 * unit ? 1 : unit; return `${same ? '' : '≈\u00a0'}${formatMoney(Math.round(n / whole) * whole, cur)}`; };

// back(boxId): opens that box again. refresh(): draws the page, which also asks for missing rates.
export function valueView({ dialog, rates, prices, target, refresh, back, memory }) {
  const rate = (a, b, d) => rates.rate(a, b, d);
  let box = '', chosen = null, country = COUNTRIES.find((c) => c.id === memory.load()) || COUNTRIES[0], points = [];
  const isOpen = () => dialog.open && !!$('val-body');
  const moves = () => state.moves.filter((m) => (box ? m.box === box : state.boxes.some((b) => b.id === m.box)));
  // Without a choice: the currency of the overview, or another one when all the money is already in it
  function currency() {
    const inside = new Set(lots(moves()).map((l) => l.currency));
    if (chosen) return chosen;
    return inside.size === 1 && inside.has(target()) ? ['EUR', 'USD', ...state.currencies].find((c) => !inside.has(c)) || target() : target();
  }

  function open(id = '') {
    const from = id; box = id; chosen = null;
    const cur = currency(), codes = [...new Set([...state.currencies, 'EUR', 'USD', cur])];
    dialog.innerHTML = `${windowTop('Value over time')}
      <div class="row mover val-pick"><label class="field grow">Money in<select id="val-box">${options([['', 'All boxes'], ...state.boxes.map((b) => [b.id, b.name])], box)}</select></label>
        <label class="field">Compared with<select id="val-cur">${options(codes.map((c) => [c, c]), cur)}</select></label><label class="field">Prices in<select id="val-country">${options(COUNTRIES.map((c) => [c.id, c.name]), country.id)}</select></label></div>
      <div id="val-body"></div>
      <form method="dialog" class="row end">${from ? '<button type="button" class="quiet" id="val-back">Back to the box</button>' : ''}<button class="main">Done</button></form>`;
    $('val-box').onchange = (e) => { box = e.target.value; chosen = null; $('val-cur').value = currency(); ask(); };
    $('val-cur').onchange = (e) => { chosen = e.target.value; ask(); };
    $('val-country').onchange = (e) => { country = COUNTRIES.find((c) => c.id === e.target.value); memory.save(country.id); ask(); };
    if (from) $('val-back').onclick = () => back(from);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    ask();
  }
  function ask() {
    const list = moves();
    if (list.length) prices.ensure(country.id, Math.min(...list.map((m) => +m.date.slice(0, 4))));
    refresh(); draw();
  }
  const needs = () => (isOpen() && moves().length ? yearsNeeded(moves(), [currency(), country.currency], today()) : []);

  // ---- drawing ----
  function draw() {
    if (!isOpen()) return;
    const html = body(), el = $('val-body');
    if (el.dataset.html === html) return;
    el.innerHTML = html; el.dataset.html = html;
    const r = $('val-day');
    if (r) { r.oninput = () => point(+r.value); r.onpointermove = (e) => { const b = r.getBoundingClientRect(); point(Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (points.length - 1))); }; r.onpointerleave = r.onblur = () => point(points.length - 1); point(points.length - 1); }
  }
  const wait = (what) => (what === 'loading' ? 'Loading…' : 'This could not be loaded. It is tried again when you are online and open this window.');
  const block = (title, figure, text) => `<section class="val"><h3>${title}</h3>${figure ? `<p class="figure">${figure}</p>` : ''}${text}</section>`;

  function body() {
    const list = lots(moves()), cur = currency(), now = today();
    if (!list.length) { points = []; return '<p class="empty">There is no money here yet. Put some in a box first.</p>'; }
    const x = exchanged(list, cur, rate, now), index = prices.index(country.id), b = index && buying(list, country, index, rate, now);
    const same = list.every((l) => l.currency === cur), diff = x.now - x.then;
    let money, real;
    if (x.missing.length) money = block(`In ${esc(nameOf(cur))}`, '', `<p>${rates.status === 'loading' ? 'Loading exchange rates…' : `There is no exchange rate for ${x.missing.map(esc).join(', ')}.`}</p>`);
    else if (same) money = block(`In ${esc(nameOf(cur))}`, '', `<p>All this money is in ${cur}, so exchange rates do not change it. Choose another currency above.</p>`);
    else money = block(`In ${esc(nameOf(cur))}`, percent(x.change), `<p>${esc(about(x.then, cur))} when you saved it, ${esc(about(x.now, cur))} now.</p>${percent(x.change) === '0%' ? '' : `<p class="soft">${esc(about(Math.abs(diff), cur))} ${diff > 0 ? 'more' : 'less'}.</p>`}`);
    const title = `What it buys in ${country.name}`;
    if (!b) real = block(title, '', `<p>${wait(prices.status(country.id))}</p>`);
    else if (b.change === null) real = block(title, '', `<p>${b.early ? `No result yet. The newest prices are from ${monthLabel(b.last)}, and this money was saved in that month or later.` : rates.status === 'loading' ? 'Loading exchange rates…' : 'There are no prices or exchange rates for these dates.'}</p>`);
    else real = block(title, percent(b.change), `<p>${percent(b.change) === '0%' ? 'It buys as much as when you saved it.' : `It buys ${percent(b.change).slice(1)} ${b.change > 0 ? 'more' : 'less'} than when you saved it.`}</p><p class="soft">Prices until ${monthLabel(b.last)}${list.every((l) => l.currency === country.currency) ? '' : ', together with the exchange rate'}.${b.early ? ` Not included: ${many(b.early, 'deposit', 'deposits')}, because there are no newer prices yet.` : ''}${b.unknown ? ` Not included, because data is missing: ${many(b.unknown, 'deposit', 'deposits')}.` : ''}</p>`);

    const h = same || x.missing.length ? [] : history(moves(), cur, rate, now); points = h || [];
    const boxName = (id) => state.boxes.find((o) => o.id === id)?.name;
    const rows = x.items.map(({ lot, then, now: worth, change }, i) => {
      const p = b?.items[i], own = lot.currency === cur;
      const words = [then === null ? '' : own ? '' : `${about(then, cur)} then, ${about(worth, cur)} now`, !p ? '' : p.early ? `no newer prices in ${country.name} yet` : p.change === null ? '' : percent(p.change) === '0%' ? `buys the same in ${country.name}` : `buys ${percent(p.change).slice(1)} ${p.change > 0 ? 'more' : 'less'} in ${country.name}`].filter(Boolean);
      return `<li><span><b>${esc(formatMoney(lot.amount, lot.currency))}</b> <span class="soft">${day(lot.date)}${box ? '' : `, ${esc(boxName(lot.box))}`}</span></span><b>${own || change === null ? '' : percent(change)}</b><span class="soft">${esc(words.join('; ').replace(/^./, (c) => c.toUpperCase()))}</span></li>`;
    }).reverse().join('');
    return `<div class="vals">${money}${real}</div>${points.length > 1 ? graph(cur) : same || x.missing.length ? '' : '<p class="soft">The graph appears one day after the first deposit.</p>'}
      <h3>Each deposit</h3><ul class="lots">${rows}</ul>
      <p class="soft">${moves().some((m) => m.type === 'out') ? 'Money you took out is subtracted from the oldest deposits first. ' : ''}Exchange rates: central banks. Prices: International Monetary Fund, all goods and services together. They come out some weeks late.</p>`;
  }

  // One line: how much the money gained or lost since it was saved. Zero is the day of saving.
  function graph(cur) {
    const unit = 10 ** digitsOf(cur), all = points.map((p) => (p.worth - p.saved) / unit), marks = scale(Math.min(...all), Math.max(...all), 1 / unit), low = marks[0], top = marks.at(-1), big = Math.max(top, -low) >= 1e6;
    const x = (i) => (i / (points.length - 1)) * 1000, y = (n) => 100 - ((n - low) / (top - low)) * 100;
    const line = all.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(2)}`).join(''), back = [...marks].reverse();
    points.forEach((p, i) => { p.y = y(all[i]); p.cur = cur; });
    return `<h3>Gained or lost, in ${cur}</h3><div class="flow-now" id="val-now"></div>
      <div class="plot line-plot"><div class="scale" aria-hidden="true">${back.map((n) => `<span>${big ? `${+(n / 1e6).toFixed(2)}M` : formatNumber(Math.round(n * unit), cur)}</span>`).join('')}</div>
        <div class="area"><div class="grid" aria-hidden="true">${back.map((n) => `<i${n ? '' : ' class="zero"'}></i>`).join('')}</div>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="wash" d="${line}L1000 ${y(0).toFixed(2)}L0 ${y(0).toFixed(2)}Z"/><path class="line" d="${line}"/></svg>
          <div id="val-at" aria-hidden="true"><i></i></div>
          <input type="range" id="val-day" min="0" max="${points.length - 1}" value="${points.length - 1}" aria-label="Day"></div>
        <span></span><div class="ends"><span>${day(points[0].date)}</span><span>Today</span></div></div>`;
  }
  // One day of the graph: its line, its dot and its numbers
  function point(i) {
    const p = points[i], at = $('val-at');
    if (!p || !at) return;
    const diff = p.worth - p.saved, gain = Math.round(diff) ? about(diff, p.cur).replace('\u00a0', `\u00a0${diff > 0 ? '+' : ''}`) : formatMoney(0, p.cur);
    at.style.left = `${(i / (points.length - 1)) * 100}%`; at.firstElementChild.style.top = `${p.y}%`;
    $('val-now').innerHTML = `<p>${i === points.length - 1 ? 'Today' : day(p.date)}</p><dl><div><dt>Worth</dt><dd>${esc(about(p.worth, p.cur))}</dd></div><div><dt>Change</dt><dd>${esc(gain)}</dd></div></dl>`;
    $('val-day').value = i; $('val-day').setAttribute('aria-valuetext', `${day(p.date)}: worth ${about(p.worth, p.cur)}, change ${gain}`);
  }
  return { open, draw, needs };
}

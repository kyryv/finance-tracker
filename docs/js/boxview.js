// The boxes on the screen: the panel, the window of one box, its settings, and the savings of the old app.
import * as store from './store.js';
import { look, contents, together, oldSavings, neededLater, neededRates, monthOfLiving } from './boxes.js';
import { latestBalances, sameName, LIMITS } from './model.js';
import { parseAmount, formatMoney, formatNumber, digitsOf, editable, symbolOf } from './money.js';
import { today, monthLabel, dayLabel, daysIn, monthNames, isDate, isMonth } from './dates.js';

const $ = (id) => document.getElementById(id);
const { state } = store;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n, cur, exact = true) => `${exact ? '' : '≈ '}${formatMoney(n, cur)}`;
const options = (list, chosen) => list.map(([v, label]) => `<option value="${esc(v)}"${String(v) === String(chosen) ? ' selected' : ''}>${esc(label)}</option>`).join('');
const dateText = (d) => (d.length === 7 ? monthLabel(d) : `${dayLabel(d).replace(/^\S+ /, '')} ${d.slice(0, 4)}`);
const percent = (share) => (share > 0 && share < 0.01 ? '<1%' : `${Math.floor(share * 100 + 1e-9)}%`);
const listed = (held) => [...held].map(([c, n]) => formatMoney(n, c)).join(' and ').replace(/ and (?=.* and )/g, ', ');
const short = (m) => monthNames[+m.slice(5, 7) - 1].slice(0, 3);
const shortDate = (d) => `${d.length === 7 ? '' : `${+d.slice(8)} `}${short(d)} ${d.slice(0, 4)}`;
const noRate = (list) => (list.length ? `<p class="soft">Not included, because there is no exchange rate: ${list.map(esc).join(', ')}.</p>` : '');
const currencies = (more, chosen) => options([...new Set([...state.currencies, ...more])].map((c) => [c, c]), chosen);

// app: { dialog, toast(text, action), rates, target() }
export function boxView({ dialog, toast, rates, target }) {
  const rate = (a, b, d) => rates.rate(a, b, d);
  const see = (box) => look(box, state.moves, state.entries, rate, today());
  const show = (html) => { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); };
  const boxOf = (id) => state.boxes.find((b) => b.id === id);

  const bar = (v) => (v.goal ? `<div class="meter${v.reached ? ' full' : ''}" aria-hidden="true"><i style="width:${(v.share * 100).toFixed(1)}%"></i></div>` : '');
  function goalText(b, v) {
    if (v.goal) return v.reached ? `Goal reached: ${money(v.goal.amount, b.currency, v.goal.exact)}` : `${percent(v.share)} of ${money(v.goal.amount, b.currency, v.goal.exact)}`;
    if (v.living?.missing.length) return rates.status === 'loading' ? 'Loading exchange rates…' : 'The goal needs exchange rates, which could not be loaded';
    return b.goalMonths ? 'The goal appears when there is spending to count from' : 'No goal yet';
  }

  // ---- panel ----
  function draw(setHtml) {
    $('boxes').hidden = !state.boxesReady;
    const old = state.boxesReady ? oldSavings(latestBalances(state.balances), state.moves) : [];
    $('savings').hidden = !old.length;
    if (!state.boxesReady) return;
    const all = together(state.boxes.map((b) => contents(state.moves, b.id)), target(), (a, b) => rate(a, b, today()));
    setHtml($('boxes'), `<div class="boxes-head"><h2>Boxes</h2><button type="button" class="quiet" data-new>New box</button></div>
      ${state.boxes.length ? `<p class="boxes-sum"><b>${esc(money(all.amount, target(), all.exact))}</b> in all boxes</p>${rates.status === 'loading' && all.missing.length ? '<p class="soft">Loading exchange rates…</p>' : noRate(all.missing)}
      <ul>${state.boxes.map((b) => {
        const v = see(b), mixed = v.held.size > 1 || (v.held.size && !v.held.has(b.currency));
        return `<li><button type="button" class="crate" data-box="${esc(b.id)}"><span class="crate-name">${esc(b.name)}</span><b>${esc(money(v.now.amount, b.currency, v.now.exact))}</b>${bar(v)}<span class="soft">${esc(goalText(b, v))}</span>${b.by && !v.reached ? `<span class="soft by">by ${esc(dateText(b.by))}</span>` : ''}${mixed ? `<span class="soft holds">${esc(listed(v.held))}</span>` : ''}</button></li>`;
      }).join('')}</ul>` : '<p class="empty">A box is money you put aside for something. Choose “New box” to make one.</p>'}`);
    if (old.length) setHtml($('savings'), `<h2>Savings from the old app</h2><ul>${old.map((b) => `<li><span><b>${esc(formatMoney(b.amount, b.currency))}</b> <span class="soft">${shortDate(b.month)}</span></span><button type="button" class="quiet" data-old="${esc(b.currency)}" aria-label="Put ${esc(formatMoney(b.amount, b.currency))} in a box">Put in a box</button></li>`).join('')}</ul><p class="soft">Not in any box yet. You can divide an amount between boxes.</p>`);
  }
  $('boxes').addEventListener('click', (e) => {
    if (e.target.closest('[data-new]')) return edit(null);
    const b = boxOf(e.target.closest('[data-box]')?.dataset.box);
    if (b) open(b.id);
  });
  $('savings').addEventListener('click', (e) => { const cur = e.target.dataset.old; if (cur) fromOld(cur); });

  // The fields of money going in or out, and reading them. Throws a sentence with the field it is about.
  const moneyFields = (curs, amount, date) => `<label class="field v-amount">Amount<input id="v-amount" inputmode="decimal" autocomplete="off" value="${esc(amount)}"></label><label class="field v-cur">Currency<select id="v-cur">${curs}</select></label><label class="field v-date">Date<input id="v-date" type="date" value="${date}" max="${today()}"></label>`;
  function readMoney() {
    const no = (text, field) => Object.assign(new Error(text), { field });
    const currency = $('v-cur').value, date = $('v-date').value;
    let amount;
    try { amount = parseAmount($('v-amount').value, currency); } catch (e) { throw no(e.message, 'v-amount'); }
    if (!isDate(date) || isMonth(date)) throw no('Choose the date.', 'v-date');
    if (date > today()) throw no('The date is in the future.', 'v-date');
    return { amount, currency, date };
  }
  const wrong = (e) => { $('v-error').textContent = e.message; $('v-error').hidden = false; if (e.field) $(e.field).focus(); };
  const error = '<p class="error" id="v-error" role="alert" hidden></p>';

  // ---- one box ----
  function open(id, way = 'in') {
    const b = boxOf(id);
    if (!b) return dialog.close();
    const v = see(b), list = state.moves.filter((m) => m.box === id);
    const how = !v.living || v.living.missing.length ? '' : `One month is ${money(v.living.amount, b.currency, false)}: your average ${b.goalGroup === 'surviving' ? 'Surviving spending' : 'spending'} in ${v.living.months.map(short).join(', ')}. The goal follows your spending.`;
    const plan = v.reached || !v.goal ? '' : `${money(v.left, b.currency, v.goal.exact && v.now.exact)} to go${b.by ? (v.late ? `. The date, ${dateText(b.by)}, has passed` : ` by ${dateText(b.by)}, about ${money(v.monthly, b.currency)} a month`) : ''}.`;
    show(`<h2>${esc(b.name)}</h2>
      <div class="box-now"><p class="figure">${esc(money(v.now.amount, b.currency, v.now.exact))}</p>${v.now.exact ? '' : `<p class="soft">${esc(listed(v.held))}, at today’s rate</p>`}${noRate(v.now.missing)}
      ${bar(v)}<p>${esc(goalText(b, v))}${plan ? `. ${esc(plan)}` : ''}</p>${how ? `<p class="soft">${esc(how)}</p>` : ''}</div>
      <form class="row mover" id="v-form" novalidate>
        <div class="pick" role="group" aria-label="In or out" id="v-way"><button type="button" data-v="in">Put in</button><button type="button" data-v="out"${v.held.size ? '' : ' disabled'}>Take out</button></div>
        ${moneyFields('', '', today())}<label class="field grow">Note<input id="v-note" maxlength="${LIMITS.note}" autocomplete="off"></label><button class="main" id="v-save"></button>
      </form>${error}
      <p class="soft">Money in a box is not counted as spent. When you pay with it, take it out here and add the expense too.</p>
      ${list.length ? `<h3>History</h3><ul class="moves">${list.map((m) => `<li><span>${esc(shortDate(m.date))}${m.note || m.from ? ` <span class="soft">${esc(m.note || 'From the old app')}</span>` : ''}</span><b${m.type === 'in' ? ' class="in"' : ''}>${m.type === 'in' ? '+' : '−'}${esc(formatMoney(m.amount, m.currency))}</b><button type="button" class="quiet danger" data-gone="${esc(m.id)}" aria-label="Delete ${esc(formatMoney(m.amount, m.currency))}, ${esc(dateText(m.date))}">Delete</button></li>`).join('')}</ul>` : ''}
      <form method="dialog" class="row end"><button type="button" class="quiet" id="v-edit">Edit box</button><button class="main">Done</button></form>`);
    const turn = (to) => {
      way = to;
      $('v-way').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === to));
      $('v-cur').innerHTML = to === 'out' ? options([...v.held.keys()].map((c) => [c, c]), v.held.has(b.currency) ? b.currency : '') : currencies([b.currency], b.currency);
      $('v-save').textContent = to === 'out' ? 'Take out' : 'Put in';
      $('v-error').hidden = true;
    };
    turn(v.held.size ? way : 'in');
    $('v-way').onclick = (e) => { if (e.target.dataset.v) turn(e.target.dataset.v); };
    $('v-form').oninput = () => { $('v-error').hidden = true; };
    $('v-form').onsubmit = (e) => {
      e.preventDefault();
      let x;
      try {
        x = readMoney();
        const has = contents(state.moves, id).get(x.currency) || 0;
        if (way === 'out' && x.amount > has) throw Object.assign(new Error(`There is only ${formatMoney(Math.max(0, has), x.currency)} in this box.`), { field: 'v-amount' });
      } catch (no) { return wrong(no); }
      store.addMove({ box: id, type: way, ...x, note: $('v-note').value.trim() });
      open(id); $('v-amount').focus();
      toast(`${way === 'in' ? 'Put in' : 'Took out'} ${formatMoney(x.amount, x.currency)}`);
    };
    const past = dialog.querySelector('.moves');
    if (past) past.onclick = (e) => {
      const m = state.moves.find((x) => x.id === e.target.dataset.gone);
      if (!m) return;
      if (neededLater(state.moves, m)) return wrong(new Error('Some of this money was taken out again. Delete that first.'));
      store.removeMove(m.id); open(id);
      toast(`Deleted ${formatMoney(m.amount, m.currency)}`, { label: 'Undo', run: () => { store.restoreMove(m); if (dialog.open) open(id); } });
    };
    $('v-edit').onclick = () => edit(id);
  }

  // ---- name, goal, date ----
  function edit(id) {
    const b = id ? boxOf(id) : { name: '', currency: target(), goalAmount: 0, goalMonths: 0, goalGroup: 'all', by: '' };
    if (!b) return dialog.close();
    const kind = b.goalMonths ? b.goalGroup : b.goalAmount ? 'amount' : 'none', empty = id && !contents(state.moves, id).size;
    show(`<h2>${id ? 'Edit box' : 'New box'}</h2><form id="b-form" novalidate>
      <label class="field">Name<input id="b-name" maxlength="${LIMITS.box}" value="${esc(b.name)}" autocomplete="off"></label>
      <div class="row"><label class="field grow">Goal<select id="b-kind">${options([['none', 'No goal'], ['amount', 'An amount'], ['all', 'Months of living, all spending'], ['surviving', 'Months of living, only Surviving']], kind)}</select></label>
        <label class="field v-cur">Currency<select id="b-cur">${currencies([b.currency], b.currency)}</select></label></div>
      <label class="field" id="b-amount-row">Goal amount<input id="b-amount" inputmode="decimal" autocomplete="off" value="${b.goalAmount ? esc(editable(b.goalAmount, b.currency)) : ''}"></label>
      <label class="field" id="b-months-row">How many months<input id="b-months" inputmode="numeric" autocomplete="off" value="${b.goalMonths || 3}"></label>
      <p class="soft" id="b-hint" hidden></p>
      <label class="field" id="b-by-row">Until when, if you have a date<input id="b-by" type="date" value="${b.by}"></label>
      ${error}
      <div class="row end">${id ? `<button type="button" class="quiet danger" id="b-delete"${empty ? '' : ' disabled title="Take the money out first"'}>Delete box</button>` : ''}<button type="button" class="quiet" id="b-cancel">Cancel</button><button class="main">${id ? 'Save' : 'Create'}</button></div>
      ${id && !empty ? '<p class="soft">A box can be deleted when it is empty.</p>' : ''}</form>`);
    const turn = () => {
      const k = $('b-kind').value, cur = $('b-cur').value, live = k === 'all' || k === 'surviving', m = live ? monthOfLiving(state.entries, cur, rate, today(), k) : null;
      $('b-amount-row').hidden = k !== 'amount'; $('b-months-row').hidden = !live; $('b-by-row').hidden = k === 'none';
      $('b-hint').hidden = !live; $('b-hint').textContent = m?.missing.length ? 'The goal appears after saving, when the exchange rates are loaded.' : m ? `One month is now ${money(m.amount, cur, false)}, the average of ${m.months.map(short).join(', ')}.` : 'There is no spending to count from yet.';
      $('v-error').hidden = true;
    };
    turn(); $('b-form').oninput = turn;
    $('b-name').focus();
    const back = () => (id ? open(id) : dialog.close());
    $('b-cancel').onclick = back;
    if (id) $('b-delete').onclick = () => {
      const gone = store.removeBox(id);
      dialog.close();
      toast(`Deleted “${b.name}”`, { label: 'Undo', run: () => store.restoreBox(gone) });
    };
    $('b-form').onsubmit = (e) => {
      e.preventDefault();
      const no = (text, field) => wrong(Object.assign(new Error(text), { field })), k = $('b-kind').value, currency = $('b-cur').value, name = $('b-name').value.trim();
      const fields = { name, currency, goalAmount: 0, goalMonths: 0, goalGroup: k === 'surviving' ? k : 'all', by: k === 'none' ? '' : $('b-by').value };
      if (!name) return no('Write a name.', 'b-name');
      if (state.boxes.some((x) => x.id !== id && sameName(x.name, name))) return no(`There is already a box “${name}”.`, 'b-name');
      if (k === 'amount') try { fields.goalAmount = parseAmount($('b-amount').value, currency); } catch (x) { return no(x.message, 'b-amount'); }
      if (k === 'all' || k === 'surviving') {
        const n = $('b-months').value.trim();
        if (!/^\d+$/.test(n) || +n < 1 || +n > LIMITS.months) return no(`Write a whole number of months, from 1 to ${LIMITS.months}.`, 'b-months');
        fields.goalMonths = +n;
      }
      const made = store.saveBox(id, fields);
      if (boxOf(made)) open(made); else dialog.close();
      toast(id ? 'Saved' : `Created “${name}”`);
    };
  }

  // ---- savings of the old app ----
  function fromOld(cur) {
    const old = () => oldSavings(latestBalances(state.balances), state.moves).find((b) => b.currency === cur), b = old();
    if (!b) return;
    if (!state.boxes.length) { edit(null); return; }
    const end = `${b.month}-${String(daysIn(+b.month.slice(0, 4), +b.month.slice(5))).padStart(2, '0')}`;
    show(`<h2>Put old savings in a box</h2><p>${esc(formatMoney(b.amount, cur))} saved in the old app, ${monthLabel(b.month)}.</p>
      <form id="v-form" novalidate><label class="field">Box<select id="v-box">${options([['', 'Choose a box'], ...state.boxes.map((x) => [x.id, x.name])], '')}</select></label>
      <div class="row mover">${moneyFields(options([[cur, cur]], cur), editable(b.amount, cur), end > today() ? today() : end)}</div>
      <p class="soft">The date is when you had this money. Later the app compares its value from that day.</p>${error}
      <div class="row end"><button type="button" class="quiet" id="v-cancel">Cancel</button><button class="main">Put in</button></div></form>`);
    $('v-cancel').onclick = () => dialog.close();
    $('v-form').oninput = () => { $('v-error').hidden = true; };
    $('v-form').onsubmit = (e) => {
      e.preventDefault();
      const box = boxOf($('v-box').value), left = old()?.amount || 0;
      let x;
      try {
        if (!box) throw Object.assign(new Error('Choose a box.'), { field: 'v-box' });
        x = readMoney();
        if (x.amount > left) throw Object.assign(new Error(`Only ${formatMoney(left, cur)} is left.`), { field: 'v-amount' });
      } catch (no) { return wrong(no); }
      store.addMove({ box: box.id, type: 'in', ...x, from: 'old' });
      dialog.close();
      toast(`Put ${formatMoney(x.amount, cur)} in “${box.name}”`);
    };
  }

  const needs = () => neededRates(state.boxes, state.moves, state.entries, today());
  return { draw, needs };
}

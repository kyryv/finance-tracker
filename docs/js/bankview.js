// The window for a bank statement: every payment gets a category, or is left out. Nothing is saved before “Add”.
import { state, write, removeRule } from './store.js';
import { readXlsx } from './xlsx.js';
import { readPdf } from './pdf.js';
import { readMoneta } from './moneta.js';
import { readPrivat, prepare, statementOps, alike, SKIP } from './statement.js';
import { makePicker } from './picker.js';
import { colorStyle } from './colors.js';
import { formatMoney } from './money.js';
import { totals, LIMITS } from './model.js';
import { monthNames, monthOf } from './dates.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const NO = { id: SKIP, name: 'Don’t add', color: 'slate' };

// The first bytes tell what a file is: a zip (.xlsx), an old .xls, a PDF, or something else ('')
export async function kindOf(file) {
  const [a, b, c, d] = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return a === 0x50 && b === 0x4b ? 'xlsx' : a === 0xd0 && b === 0xcf ? 'xls' : a === 0x25 && b === 0x50 && c === 0x44 && d === 0x46 ? 'pdf' : '';
}

// done(text, month, undo) after the payments were added
export async function openStatement(dialog, file, kind, done) {
  const show = (html) => { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; };
  let data;
  try {
    if (kind === 'xls') throw new Error('This is an old Excel file (.xls). Open it in Excel, save it as .xlsx, and choose that file.');
    if (kind === 'pdf') show('<h2>Reading the statement…</h2>');
    data = kind === 'pdf' ? readMoneta(await readPdf(await file.arrayBuffer())) : readPrivat(await readXlsx(await file.arrayBuffer()));
    if (kind === 'pdf' && !dialog.open) return; // closed while reading
  } catch (e) {
    show(`<form method="dialog"><h2>This file was not imported</h2><p>${esc(e.message)}</p><div class="row end"><button class="main">Close</button></div></form>`);
    return;
  }
  const { items, known } = prepare(data.payments, state), stop = new AbortController();
  const row = (it) => `<li data-i="${items.indexOf(it)}">
      <div class="pay-top"><span class="pay-day">${+it.date.slice(8)} ${monthNames[it.date.slice(5, 7) - 1].slice(0, 3)}</span><input class="pay-name" value="${esc(it.what)}" maxlength="${LIMITS.what}" aria-label="Name of this payment"><b class="sum${it.type === 'income' ? ' in' : ''}">${it.type === 'income' ? '+' : '−'}${esc(formatMoney(it.amount, it.currency))}</b></div>
      <p class="soft">${[it.kind, it.text !== it.what && it.text !== it.kind && it.text, it.message, it.shopAmount && `paid as ${formatMoney(it.shopAmount, it.shopCurrency)}`].filter(Boolean).map(esc).join(' – ')}</p>
      ${it.why ? `<p class="pay-why">${esc(it.why)}</p>` : ''}
      <div class="pay-pick"><button type="button" class="picker"></button><button type="button" class="always" aria-pressed="false">Always like this</button></div>
      <p class="soft pay-once" hidden>Only this payment is different. To forget the saved choice, open Menu, then Automatic choices.</p></li>`;
  const part = (kind, title, about) => { const list = items.filter((it) => it.state === kind); return list.length ? `<h3>${title} <span class="soft">${list.length}</span></h3>${about ? `<p class="soft">${about}</p>` : ''}<ul class="pays" aria-label="${title}">${list.map(row).join('')}</ul>` : ''; };
  show(`<h2>${esc(data.bank)} statement</h2>
    ${known ? `<p class="soft">${many(known, 'payment is', 'payments are')} already in your entries and not shown.</p>` : ''}
    ${data.checked ? `<p class="soft">All ${data.payments.length} payments were read. The sums are the same as in the statement.</p>` : ''}
    ${data.check ? `<div class="warn"><b>Something may be missing</b><p>${esc(data.check)}</p></div>` : ''}
    ${data.problems.length ? `<div class="warn"><b>${data.bank === 'MONETA' ? 'Please check' : `${many(data.problems.length, 'row', 'rows')} could not be read`}</b><ul>${data.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    ${items.length ? '<p class="soft">Press “Always like this” and the next statement fills in the same name and category by itself.</p>' : '<p>There is nothing new in this statement.</p>'}
    ${part('open', 'Choose a category')}${part('filled', 'Filled in for you')}${part('out', 'Left out', 'Choose a category if you want to add one of these.')}
    <div class="pay-end"><p id="pay-sum" role="status"></p><div class="row end"><button type="button" class="quiet" id="pay-no">${items.length ? 'Cancel' : 'Close'}</button>${items.length ? '<button type="button" class="main" id="pay-go">Add</button>' : ''}</div></div>`);
  dialog.classList.add('wide');
  let touched = false;

  const views = new Map([...dialog.querySelectorAll('.pays > li')].map((li) => {
    const it = items[li.dataset.i], name = li.querySelector('.pay-name'), always = li.querySelector('.always'), once = li.querySelector('.pay-once');
    const picker = makePicker(li.querySelector('.picker'), 'Category', (id) => { it.category = id; changed(it); }, stop.signal);
    const choices = [...state.categories.filter((c) => c.type === it.type), NO];
    name.oninput = () => { it.what = name.value; changed(it); };
    name.onblur = () => { if (!name.value.trim()) { it.what = it.name; changed(it); } };
    always.onclick = () => {
      it.always = !it.always;
      // Switching on fills in the others without a choice. Switching off a choice made now switches it off for all of them.
      for (const x of alike(items, it)) if (it.always ? !x.category : !it.saved) x.always = it.always;
      changed(it);
    };
    return [it, () => {
      picker.draw(choices, it.category);
      if (name !== document.activeElement) name.value = it.what;
      always.disabled = !it.category; always.setAttribute('aria-pressed', it.always);
      once.hidden = !it.saved || it.always;
      li.classList.toggle('no', it.category === SKIP);
    }];
  }));
  function changed(it) {
    touched = true;
    if (it.always) for (const x of alike(items, it)) if (x.always) { x.category = it.category; x.what = it.what; }
    draw();
  }
  function draw() {
    views.forEach((run) => run());
    if (!items.length) return;
    const add = items.filter((it) => it.category && it.category !== SKIP), open = items.filter((it) => !it.category).length, rules = statementOps(items, state).filter((o) => o.col === 'rules').length;
    const sums = [...totals(add)].flatMap(([cur, t]) => [t.spent && `spent ${formatMoney(t.spent, cur)}`, t.earned && `earned ${formatMoney(t.earned, cur)}`]).filter(Boolean).join(', ');
    dialog.querySelector('#pay-sum').textContent = [sums && `Will be added: ${sums}.`, open && `${many(open, 'payment', 'payments')} without a category will not be added.`].filter(Boolean).join(' ');
    const go = dialog.querySelector('#pay-go');
    go.textContent = add.length ? `Add ${many(add.length, 'entry', 'entries')}` : rules ? 'Save choices' : 'Add'; go.disabled = !add.length && !rules;
  }
  draw(); touched = false;

  const sure = () => !touched || confirm('Close this window? Your choices for this statement will be lost.');
  dialog.addEventListener('cancel', (e) => { if (!sure()) e.preventDefault(); }, { signal: stop.signal });
  dialog.addEventListener('close', () => { stop.abort(); dialog.classList.remove('wide'); }, { once: true });
  dialog.querySelector('#pay-no').onclick = () => { if (sure()) dialog.close(); };
  if (items.length) dialog.querySelector('#pay-go').onclick = () => {
    const ops = statementOps(items, state), added = ops.filter((o) => o.col === 'entries'), before = new Map(state.rules.map((r) => [r.id, r]));
    const undo = ops.map(({ col, id }) => { const { id: _, ...old } = (col === 'rules' && before.get(id)) || {}; return Object.keys(old).length ? { do: 'set', col, id, data: old } : { do: 'delete', col, id }; });
    dialog.close(); write(ops);
    done(added.length ? `Added ${many(added.length, 'entry', 'entries')}` : 'Choices saved', added.length ? monthOf(added.map((o) => o.data.date).sort().at(-1)) : null, () => write(undo));
  };
}

// Menu, Automatic choices: what “Always like this” has saved
export function openRules(dialog) {
  const catOf = (r) => state.categories.find((c) => c.id === r.category);
  dialog.innerHTML = `<h2>Automatic choices</h2>
    <p class="soft">${state.rules.length ? 'Payments from these names get this category by themselves when you import a bank statement. Removing one does not change your entries.' : 'Nothing here yet. When you import a bank statement, press “Always like this” next to a payment.'}</p>
    <ul class="rules">${state.rules.map((r) => { const c = r.category === SKIP ? NO : catOf(r); return `<li><span><b>${esc(r.what || r.label)}</b>${r.what ? `<br><span class="soft">${esc(r.label)}</span>` : ''}</span><span class="about"><i style="${colorStyle(c?.color)}"></i>${esc(c?.name || 'Deleted category')}</span><button type="button" class="quiet danger" data-rule="${esc(r.id)}" aria-label="Remove ${esc(r.what || r.label)}">Remove</button></li>`; }).join('')}</ul>
    <form method="dialog" class="row end"><button class="main">Done</button></form>`;
  dialog.querySelector('.rules').onclick = (e) => { const id = e.target.dataset.rule; if (id) { removeRule(id); state.rules = state.rules.filter((r) => r.id !== id); openRules(dialog); } };
  if (!dialog.open) dialog.showModal();
}

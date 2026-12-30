// The window for a bank statement: every payment gets a category, or is left out. Nothing is saved before “Add”.
import { windowTop } from './window.js';
import { state, write, removeRule } from './store.js';
import { readXlsx } from './xlsx.js';
import { readPdf } from './pdf.js';
import { readMoneta } from './moneta.js';
import { readAlza, isAlza } from './alza.js';
import { readPrivat, combine, statementOps, alike, SKIP } from './statement.js';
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

async function read(file, kind) {
  if (kind === 'xls') throw new Error('This is an old Excel file (.xls). Open it in Excel, save it as .xlsx, and choose that file.');
  if (kind === 'xlsx') return readPrivat(await readXlsx(await file.arrayBuffer()));
  const pages = await readPdf(await file.arrayBuffer());
  return isAlza(pages) ? readAlza(pages) : readMoneta(pages);
}

// chosen: [{ file, kind }], all shown in one window. done(text, month, undo) after the payments were added
export async function openStatements(dialog, chosen, done) {
  const show = (html) => { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; };
  const data = [], failed = [], several = chosen.length > 1;
  for (const [i, { file, kind }] of chosen.entries()) {
    show(windowTop(several ? `Reading file ${i + 1} of ${chosen.length}…` : 'Reading the file…'));
    try { data.push({ ...await read(file, kind), kind }); } catch (e) { failed.push({ name: file.name, text: /^Not(Readable|Found)Error$/.test(e.name) ? 'This file could not be opened. It was changed or moved. Choose it again.' : e.message }); }
    if (!dialog.open) return; // closed while reading
  }
  if (!data.length) {
    show(`<form method="dialog">${windowTop(`${several ? 'These files were' : 'This file was'} not imported`)}${failed.map((f) => `<p>${several ? `<b>${esc(f.name)}</b><br>` : ''}${esc(f.text)}</p>`).join('')}<div class="row end"><button class="main">Close</button></div></form>`);
    return;
  }
  const { files, items } = combine(data, state), stop = new AbortController();
  const wordsOf = (f) => (f.order ? ['product', 'products'] : ['payment', 'payments']);
  const [one, more] = files.every((f) => !f.order === !files[0].order) ? wordsOf(files[0]) : ['item', 'items'];
  const day = (date) => (date.length === 7 ? monthNames[date.slice(5) - 1] : `${+date.slice(8)} ${monthNames[date.slice(5, 7) - 1].slice(0, 3)}`);
  const row = (it) => `<li data-i="${items.indexOf(it)}">
      <div class="pay-top"><span class="pay-day">${day(it.date)}</span><input class="pay-name" value="${esc(it.what)}" maxlength="${LIMITS.what}" aria-label="Name"><b class="sum${it.type === 'income' ? ' in' : ''}">${it.type === 'income' ? '+' : '−'}${esc(formatMoney(it.amount, it.currency))}</b></div>
      <p class="soft">${[it.kind, it.text !== it.what && it.text !== it.kind && it.text, it.message, it.shopAmount && `paid as ${formatMoney(it.shopAmount, it.shopCurrency)}`].filter(Boolean).map(esc).join(' – ')}</p>
      ${it.why ? `<p class="pay-why">${esc(it.why)}</p>` : ''}
      <div class="pay-pick"><button type="button" class="picker"></button><button type="button" class="always" aria-pressed="false">Always like this</button></div>
      <p class="soft pay-once" hidden>Only this one is different. To forget the saved choice, open Menu, then Automatic choices.</p></li>`;
  const list = (f, state, title, about = '') => {
    const some = f.items.filter((it) => state.includes(it.state)), h = several ? 'h4' : 'h3';
    return some.length ? `${title ? `<${h}>${title} <span class="soft">${some.length}</span></${h}>` : ''}${about ? `<p class="soft">${about}</p>` : ''}<ul class="pays${f.order ? ' goods' : ''}" aria-label="${title || 'To add'}">${some.map(row).join('')}</ul>` : '';
  };
  const part = (f, n) => {
    const [a, b] = wordsOf(f), title = esc(f.title || `${f.bank} statement`), about = f.order && `${day(f.order.date)} ${f.order.date.slice(0, 4)}, ${esc(formatMoney(f.order.total, f.order.currency))}${f.order.cash ? ', paid in cash' : ''}`;
    return `${several ? `<h3 class="pay-file">${title}${about ? `<span class="soft">${about}</span>` : ''}</h3>` : about ? `<p>${about}</p>` : ''}
    ${f.known ? `<p class="soft">${many(f.known, `${a} is`, `${b} are`)} already in your entries and not shown.</p>` : ''}
    ${f.twice ? `<p class="soft">${many(f.twice, `${a} is`, `${b} are`)} also in another file you chose, and only shown there.</p>` : ''}
    ${f.checked ? `<p class="soft">${f.order ? 'All products were read. The total is the same as in the invoice.' : `All ${f.payments.length} payments were read. The sums are the same as in the statement.`}</p>` : ''}
    ${f.check ? `<div class="warn"><b>Something may be missing</b><p>${esc(f.check)}</p></div>` : ''}
    ${f.problems.length ? `<div class="warn"><b>${f.kind === 'pdf' ? 'Please check' : `${many(f.problems.length, 'row', 'rows')} could not be read`}</b><ul>${f.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    ${f.old ? `<label class="check"><input type="checkbox" class="pay-old" data-f="${n}"${f.checked ? ' checked' : ''}><span><b>Replace “${esc(f.old.what)}”, ${day(f.old.date)}, ${esc(formatMoney(f.old.amount, f.old.currency))}.</b> It looks like the payment for this order. If you keep both, the money counts twice.</span></label>` : ''}
    ${f.items.length ? '' : `<p>There is nothing new in this ${f.order ? 'invoice' : 'statement'}.</p>`}
    ${several ? list(f, ['open', 'filled'], '') : `${items.length ? tip : ''}${list(f, ['open'], 'Choose a category')}${list(f, ['filled'], 'Filled in for you')}`}${list(f, ['out'], 'Left out', 'Choose a category if you want to add one of these.')}`;
  };
  const tip = `<p class="soft">Press “Always like this” and next time the same ${one} gets this name and category by itself.</p>`;
  show(`${windowTop(several ? `Import ${many(files.length, 'file', 'files')}` : files[0].title || `${files[0].bank} statement`)}
    ${failed.length ? `<div class="warn"><b>${many(failed.length, 'file was', 'files were')} not imported</b><ul>${failed.map((f) => `<li>${esc(f.name)}: ${esc(f.text)}</li>`).join('')}</ul></div>` : ''}
    ${several && items.length ? tip : ''}${files.map(part).join('')}
    <div class="pay-end"><p id="pay-sum" role="status"></p><div class="row end"><button type="button" class="quiet" id="pay-no">${items.length ? 'Cancel' : 'Close'}</button>${items.length ? '<button type="button" class="main" id="pay-go">Add</button>' : ''}</div></div>`);
  dialog.classList.add('wide');
  let touched = false;
  // The files whose products take the place of a payment
  const replacing = () => [...dialog.querySelectorAll('.pay-old:checked')].map((box) => files[box.dataset.f]);
  dialog.querySelectorAll('.pay-old').forEach((box) => box.addEventListener('change', () => { touched = true; draw(); }));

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
    const add = items.filter((it) => it.category && it.category !== SKIP), open = items.filter((it) => !it.category), first = replacing().flatMap((f) => f.items).filter((it) => !it.category).length, later = open.length - first, rules = statementOps(items, state).filter((o) => o.col === 'rules').length;
    const sums = [...totals(add)].flatMap(([cur, t]) => [t.spent && `spent ${formatMoney(t.spent, cur)}`, t.earned && `earned ${formatMoney(t.earned, cur)}`]).filter(Boolean).join(', ');
    dialog.querySelector('#pay-sum').textContent = [sums && `Will be added: ${sums}.`, first && `First choose a category for ${many(first, 'product', 'products')}, because ${first === 1 ? 'it replaces' : 'they replace'} a payment.`, later && `${many(later, one, more)} without a category will not be added.`].filter(Boolean).join(' ');
    const go = dialog.querySelector('#pay-go');
    go.textContent = add.length ? `Add ${many(add.length, 'entry', 'entries')}` : rules ? 'Save choices' : 'Add'; go.disabled = (!add.length && !rules) || !!first;
  }
  draw(); touched = false;

  const sure = () => !touched || confirm('Close this window? Your choices will be lost.');
  dialog.addEventListener('cancel', (e) => { if (!sure()) e.preventDefault(); }, { signal: stop.signal });
  dialog.addEventListener('close', () => { stop.abort(); dialog.classList.remove('wide'); }, { once: true });
  dialog.querySelector('#pay-no').onclick = () => { if (sure()) dialog.close(); };
  if (items.length) dialog.querySelector('#pay-go').onclick = () => {
    const ops = statementOps(items, state, Date.now(), replacing()), added = ops.filter((o) => o.col === 'entries' && o.do === 'set');
    const undo = ops.map(({ col, id }) => { const { id: _, ...was } = state[col].find((x) => x.id === id) || {}; return Object.keys(was).length ? { do: 'set', col, id, data: was } : { do: 'delete', col, id }; });
    dialog.close(); write(ops);
    done(added.length ? `Added ${many(added.length, 'entry', 'entries')}` : 'Choices saved', added.length ? monthOf(added.map((o) => o.data.date).sort().at(-1)) : null, () => write(undo));
  };
}

// Menu, Automatic choices: what “Always like this” has saved
export function openRules(dialog) {
  const catOf = (r) => state.categories.find((c) => c.id === r.category);
  dialog.innerHTML = `${windowTop('Automatic choices')}
    <p class="soft">${state.rules.length ? 'Payments from these names get this category by themselves when you import a file. Removing one does not change your entries.' : 'Nothing here yet. When you import a bank statement or an invoice, press “Always like this”.'}</p>
    <ul class="rules">${state.rules.map((r) => { const c = r.category === SKIP ? NO : catOf(r); return `<li><span><b>${esc(r.what || r.label)}</b>${r.what ? `<br><span class="soft">${esc(r.label)}</span>` : ''}</span><span class="about"><i style="${colorStyle(c?.color)}"></i>${esc(c?.name || 'Deleted category')}</span><button type="button" class="quiet danger" data-rule="${esc(r.id)}" aria-label="Remove ${esc(r.what || r.label)}">Remove</button></li>`; }).join('')}</ul>
    <form method="dialog" class="row end"><button class="main">Done</button></form>`;
  dialog.querySelector('.rules').onclick = (e) => { const id = e.target.dataset.rule; if (id) { removeRule(id); state.rules = state.rules.filter((r) => r.id !== id); openRules(dialog); } };
  if (!dialog.open) dialog.showModal();
}

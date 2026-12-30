// The window that shows what a file would add, before anything is saved.
import { windowTop } from './window.js';
import { state, write } from './store.js';
import { readFile, makePlan, planOps } from './importer.js';
import { totals } from './model.js';
import { formatMoney } from './money.js';
import { monthLabel, monthOf, dayLabel } from './dates.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const when = (e) => `${dayLabel(e.date)}${e.date.length === 7 ? `, ${monthLabel(e.date)}` : ` ${e.date.slice(0, 4)}`}`;

export async function openImport(dialog, file, done) {
  const show = (html) => { dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); };
  let data;
  try { data = readFile(await file.text()); } catch (e) {
    show(`<form method="dialog">${windowTop('This file was not imported')}<p>${esc(e.message)}</p><div class="row end"><button class="main">Close</button></div></form>`);
    return;
  }
  const plan = makePlan(data, state);
  const { add, same, changed, addCategories, addBalances, changedBalances, changedBoxes, problems } = plan, different = changed.length + changedBalances.length + changedBoxes.length;
  const plain = planOps(plan).length, full = planOps(plan, { replace: true }).length;
  const months = [...new Set(data.entries.map((e) => monthOf(e.date)))].sort().reverse();
  const cell = (list, field) => [...totals(list)].filter(([, t]) => t[field]).map(([c, t]) => esc(formatMoney(t[field], c))).join('<br>') || '–';
  const lines = [
    add.length && `<li><b>${many(add.length, 'new entry', 'new entries')}</b></li>`,
    same.length && `<li>${many(same.length, 'entry is', 'entries are')} already here and will not be added again</li>`,
    addCategories.length && `<li>${many(addCategories.length, 'new category', 'new categories')}: ${addCategories.map((c) => esc(c.name)).join(', ')}</li>`,
    plan.currencies && `<li>Currencies: ${plan.currencies.map(esc).join(', ')}</li>`,
    addBalances.length && `<li>${many(addBalances.length, 'old savings balance', 'old savings balances')}, only kept for the backup. Your savings are in the boxes.</li>`,
    plan.addBoxes.length && `<li>${many(plan.addBoxes.length, 'box', 'boxes')}: ${plan.addBoxes.map((b) => esc(b.name)).join(', ')}</li>`,
    plan.addMoves.length && `<li>${many(plan.addMoves.length, 'time', 'times')} money was put in or taken out of a box</li>`,
    plan.addRules.length && `<li>${many(plan.addRules.length, 'automatic choice', 'automatic choices')} for bank statements</li>`,
  ].filter(Boolean).join('');
  const skipped = problems.filter((p) => p.skipped).length;

  show(`<form method="dialog" id="import">
    ${windowTop(data.from === 'old' ? 'Import from the old app' : 'Import a backup')}
    ${Date.parse(data.savedAt) ? `<p class="soft">File saved on ${new Date(data.savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : ''}
    ${lines ? `<ul>${lines}</ul>` : '<p>There is nothing in this file to add.</p>'}
    ${different ? `<label class="check"><input type="checkbox" id="i-replace"><span><b>${many(different, 'item is', 'items are')} different here and in the file.</b> Your version stays. Tick this to use the version in the file.</span></label>
      ${changed.length ? `<details><summary>See the differences</summary><ul>${changed.map(({ mine, file: f }) => `<li>${esc(mine.what)}, ${when(mine)}, ${esc(formatMoney(mine.amount, mine.currency))}<br>In the file: ${esc(f.what)}, ${when(f)}, ${esc(formatMoney(f.amount, f.currency))}</li>`).join('')}</ul></details>` : ''}` : ''}
    ${problems.length ? `<div class="warn"><b>${skipped ? `${many(skipped, 'item', 'items')} cannot be imported` : 'Imported with a small change'}</b><ul>${problems.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul></div>` : ''}
    ${months.length ? `<h3>Everything in the file</h3><p class="soft">Compare these sums with the old app.</p>
    <div class="scroll"><table><thead><tr><th>Month</th><th>Entries</th><th>Spent</th><th>Earned</th></tr></thead><tbody>${months.map((m) => {
      const list = data.entries.filter((e) => monthOf(e.date) === m);
      return `<tr><td>${monthLabel(m).replace(/^(...)\S*/, '$1')}</td><td>${list.length}</td><td>${cell(list, 'spent')}</td><td>${cell(list, 'earned')}</td></tr>`;
    }).join('')}</tbody><tfoot><tr><td>Total</td><td>${data.entries.length}</td><td>${cell(data.entries, 'spent')}</td><td>${cell(data.entries, 'earned')}</td></tr></tfoot></table></div>` : ''}
    <div class="row end"><button class="quiet" value="">${full ? 'Cancel' : 'Close'}</button>${full ? '<button class="main" value="go" id="i-go">Import</button>' : ''}</div>
  </form>`);
  dialog.scrollTop = 0;

  const go = dialog.querySelector('#i-go'), box = dialog.querySelector('#i-replace');
  const label = () => { if (go) { go.disabled = !(box?.checked ? full : plain); go.textContent = add.length ? `Import ${many(add.length, 'entry', 'entries')}` : 'Import'; } };
  box?.addEventListener('change', label); label();
  // Escape must not count as an earlier answer
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'go') return;
    write(planOps(plan, { replace: !!box?.checked }));
    done(add.length ? `Imported ${many(add.length, 'entry', 'entries')}` : 'Imported', months[0]);
  }, { once: true });
}

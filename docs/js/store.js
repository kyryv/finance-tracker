// The data the screen shows, and every change to it.
import { isCurrency, START_CURRENCIES } from './money.js';
import { readEntry, readCategory, readBalance, byNewest, byOrder, DEFAULT_CATEGORIES } from './model.js';

const COLS = { entries: [readEntry, byNewest], categories: [readCategory, byOrder], balances: [readBalance, null], settings: [(id, d) => ({ id, ...d }), null] };
const NEEDED = ['entries', 'categories', 'balances']; // the app opens without the settings, for example offline after an update
const EMPTY = () => ({ entries: [], categories: [], balances: [], settings: [], currencies: [...START_CURRENCIES], ready: false, pending: false, damaged: 0 });
const BATCH = 400; // Firestore takes 500 writes at once

export const state = EMPTY();
let storage, stops = [], onChange = () => {}, onFail = () => {};

export function start(source, { change, fail }) {
  stop();
  storage = source; onChange = change; onFail = fail;
  const seen = {}, pending = {}, damaged = {};
  let seeded = false;
  stops = Object.entries(COLS).map(([col, [read, order]]) => storage.watch(col, ({ docs, fromServer, pending: waiting }) => {
    const items = docs.map((d) => read(d.id, d.data));
    damaged[col] = items.filter((x) => !x).length;
    state[col] = items.filter(Boolean);
    if (order) state[col].sort(order);
    if (col === 'settings') {
      const codes = state.settings.find((s) => s.id === 'currencies')?.codes, good = Array.isArray(codes) ? [...new Set(codes.filter(isCurrency))] : [];
      state.currencies = good.length ? good : [...START_CURRENCIES];
    }
    pending[col] = waiting;
    // A new device without a connection has an empty copy. Wait for the server before believing it.
    seen[col] = seen[col] || docs.length > 0 || fromServer;
    if (col === 'categories' && fromServer && !docs.length && !seeded) { seeded = true; write(DEFAULT_CATEGORIES.map(put('categories'))); }
    state.ready = NEEDED.every((c) => seen[c]);
    state.pending = Object.values(pending).some(Boolean);
    state.damaged = Object.values(damaged).reduce((a, b) => a + b, 0);
    onChange();
  }, (e) => onFail(e, 'read')));
}
export function stop() {
  stops.forEach((s) => s()); stops = [];
  Object.assign(state, EMPTY());
}

const put = (col) => ({ id, ...data }) => ({ do: 'set', col, id, data });
const newId = () => crypto.randomUUID();

// Resolves when the server has everything. The screen does not wait for it.
export async function write(ops) {
  const jobs = [];
  for (let i = 0; i < ops.length; i += BATCH) jobs.push(storage.write(ops.slice(i, i + BATCH)));
  try { await Promise.all(jobs); return true; } catch (e) { onFail(e, 'write'); return false; }
}

export function addEntry(fields) {
  const e = { id: newId(), ...fields, createdAt: Date.now() };
  write([put('entries')(e)]);
  return e;
}
// Sends only what changed, so a change of another field on another device stays.
export function changeEntry(id, fields) {
  const old = state.entries.find((e) => e.id === id);
  if (!old) return false;
  const data = Object.fromEntries(Object.entries(fields).filter(([k, v]) => old[k] !== v));
  if (Object.keys(data).length) write([{ do: 'update', col: 'entries', id, data }]);
  return true;
}
export function removeEntry(id) {
  const old = state.entries.find((e) => e.id === id);
  if (old) write([{ do: 'delete', col: 'entries', id }]);
  return old;
}
export const restoreEntry = (e) => write([put('entries')(e)]);
export const saveCategory = (c) => write([put('categories')(c)]);
export const saveCurrencies = (codes) => write([{ do: 'set', col: 'settings', id: 'currencies', data: { codes } }]);
export const removeCategory = (id) => write([{ do: 'delete', col: 'categories', id }]);

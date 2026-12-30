// The data the screen shows, and every change to it.
import { isCurrency, START_CURRENCIES } from './money.js';
import { START_BOXES } from './boxes.js';
import { readEntry, readCategory, readBalance, readBox, readMove, readRule, byNewest, byOrder, DEFAULT_CATEGORIES } from './model.js';

const COLS = { entries: [readEntry, byNewest], categories: [readCategory, byOrder], balances: [readBalance, null], boxes: [readBox, byOrder], moves: [readMove, byNewest], rules: [readRule, (a, b) => a.label.localeCompare(b.label)], settings: [(id, d) => ({ id, ...d }), null] };
const NEEDED = ['entries', 'categories', 'balances']; // the app opens without the rest, for example offline after an update
const EMPTY = () => ({ entries: [], categories: [], balances: [], boxes: [], moves: [], rules: [], boxesReady: false, settings: [], currencies: [...START_CURRENCIES], ready: false, pending: false, damaged: 0 });
const BATCH = 400; // Firestore takes 500 writes at once

export const state = EMPTY();
let storage, stops = [], onChange = () => {}, onFail = () => {};

export function start(source, { change, fail }) {
  stop();
  storage = source; onChange = change; onFail = fail;
  const seen = {}, pending = {}, damaged = {}, sure = {}; // sure: the server has answered
  let seeded = false, boxed = false;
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
    if (fromServer) sure[col] = true;
    state.boxesReady = !!(seen.boxes && seen.moves);
    if (col === 'boxes') boxed = boxed || docs.length > 0;
    if (!boxed && sure.boxes && sure.settings && !state.settings.some((s) => s.id === 'boxes')) {
      boxed = true;
      write([...START_BOXES.map(put('boxes')), { do: 'set', col: 'settings', id: 'boxes', data: { started: true } }]);
    }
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
// The new order, as a list of ids. Only the numbers that change are sent.
export function saveOrder(ids) {
  const ops = ids.flatMap((id, sort) => { const c = state.categories.find((x) => x.id === id); return c && c.sort !== sort ? [{ do: 'update', col: 'categories', id, data: { sort } }] : []; });
  if (ops.length) write(ops);
}
export function saveBox(id, fields) {
  const old = state.boxes.find((b) => b.id === id);
  if (old) write([{ do: 'update', col: 'boxes', id, data: fields }]);
  else { id = newId(); write([put('boxes')({ id, ...fields, sort: Math.max(-1, ...state.boxes.map((b) => b.sort)) + 1 })]); }
  return id;
}
export function removeBox(id) {
  const gone = { box: state.boxes.find((b) => b.id === id), moves: state.moves.filter((m) => m.box === id) };
  if (gone.box) write([...gone.moves.map((m) => ({ do: 'delete', col: 'moves', id: m.id })), { do: 'delete', col: 'boxes', id }]);
  return gone;
}
export const restoreBox = ({ box, moves }) => write([put('boxes')(box), ...moves.map(put('moves'))]);
export const addMove = (fields) => write([put('moves')({ id: newId(), note: '', from: '', ...fields, createdAt: Date.now() })]);
export const removeMove = (id) => write([{ do: 'delete', col: 'moves', id }]);
export const restoreMove = (m) => write([put('moves')(m)]);
export const removeRule = (id) => write([{ do: 'delete', col: 'rules', id }]);
export const saveCurrencies = (codes) => write([{ do: 'set', col: 'settings', id: 'currencies', data: { codes } }]);
export const removeCategory = (id) => write([{ do: 'delete', col: 'categories', id }]);

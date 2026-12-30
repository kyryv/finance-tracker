// An invented account statement that is built like the ones from MONETA.
// place(): the text pieces with their places, for the unit tests. html(): the same as a page, to print as a PDF.
// As a program: node moneta-page.mjs <file.html>
import { writeFileSync } from 'node:fs';
export const PAGES = [
  { rows: [['05.03.2026', ['PLATBA KARTOU ONLINE', 'TOPUP.EXAMPLE PRAHA 9 CZ'], 'T1', '- 150,00', ''], ['06.03.2026', ['PLATBA KARTOU V ČR', 'OBCHOD 101 Brno - Sever CZ'], 'T2', '- 20,50', ''],
    ['09.03.2026', ['11-22334455/0100', 'Example Company', '', 'AV: March 2026'], 'T3', '', '12 000,00']], more: true },
  { rows: [['10.03.2026', ['VÝBĚR HOTOVOSTI', 'ATM EXAMPLE Praha CZ'], 'T4', '- 1 500,00', ''], ['11.03.2026', ['PLATBA KARTOU V ČR', 'OBCHOD 202 Ostrava CZ'], 'T5', '- 99,90', ''], ['12.03.2026', ['PLATBA KARTOU V ČR', 'SECRET CLINIC Praha CZ'], 'T6', '- 640,00', '']], count: 6, out: '2 410,40', into: '12 000,00' },
];
const W = 595, wide = (s, h) => s.length * h * 0.5;
export function place({ rows, more, count, out, into }, first) {
  const all = [], H = 7.5, add = (s, x, y) => s && all.push({ s, x, y, w: wide(s, H), h: H }), right = (s, x, y) => add(s, x - wide(s, H), y);
  add('Name Surname', 340, 150); if (first) { add('Číslo účtu:', 48, 270); add('123456789/0600', 122, 270); add('Označení měny:', 48, 300); add('CZK', 122, 300); }
  let y = 370;
  add('Datum', 48, y); add('Bankovní spojení', 113, y); add('Kód transakce', 255, y); right('VS', 396, y); right('Debetní obrat', 476, y); right('Kreditní obrat', 550, y); add('zpracování /', 48, y + 9); add('Popis', 113, y + 9); right('Částka', 476, y + 9); right('Částka', 550, y + 9); add('Valuta', 48, y + 18);
  y += 29;
  for (const [date, about, code, debit, credit] of rows) {
    add(date, 48, y); about.forEach((s, i) => add(s, 113, y + i * 8.5)); add(code, 255, y); add(date, 255, y + 8.5); add(date, 255, y + 17); right('0000001111', 396, y); right(debit, 476, y); right(credit, 550, y);
    y += Math.max(3, about.length) * 8.5 + 2;
  }
  if (more) add('výpis pokračuje na další stránce', 233, y); else { add(`Celkový počet transakcí: ${count}`, 48, y); right('Součet obratů na výpisu:', 396, y); right(out, 476, y); right(into, 550, y); right('Konečný zůstatek', 476, y + 16); right('9 999,00', 550, y + 16); }
  return all;
}
// marks: [page, x, y, width, height, colour]
export const html = (marks = []) => `<!doctype html><meta charset="utf-8"><style>@page{size:595pt 842pt;margin:0}body{margin:0;font-family:Arial,"Liberation Sans",sans-serif}div{position:relative;width:595pt;height:841pt;overflow:hidden;break-after:page}span,i{position:absolute;white-space:pre;line-height:1}</style>${PAGES.map((p, n) => `<div>${place(p, !n).map((t) => {
  const end = [396, 476, 550].find((x) => Math.abs(t.x + t.w - x) < 0.01);
  return `<span style="font-size:${t.h}pt;top:${t.y - t.h * 0.9}pt;${end ? `right:${W - end}pt` : `left:${t.x}pt`}">${t.s}</span>`;
}).join('')}${marks.filter((m) => m[0] === n).map(([, x, y, w, h, c]) => `<i style="left:${x}pt;top:${y}pt;width:${w}pt;height:${h}pt;background:${c}"></i>`).join('')}</div>`).join('')}`;
// Over the name, the account number, and one shop inside the table (red); over another shop (white)
export const MARKS = [[0, 330, 140, 90, 16, '#c9211e'], [0, 118, 262, 80, 11, '#c9211e'], [1, 110, 454, 120, 9, '#c9211e']];
if (process.argv[1]?.endsWith('moneta-page.mjs')) writeFileSync(process.argv[2], html(process.argv[3] ? JSON.parse(process.argv[3]) : MARKS));

// An invented invoice that is built like the ones from Alza. As a program: node alza-page.mjs <file.html> <date, DD.MM.YYYY> [invoice number]
import { writeFileSync } from 'node:fs';
const H = 9, wide = (s) => s.length * H * 0.5, RIGHT = { count: 259, price: 528 };
export const ORDER = { number: '9000000001', date: '04.03.2026', way: 'Kartou online', total: '1 500,50', rounding: '- 0,50', final: '1 500,00', products: [
  ['AB100', ['Desk lamp EXAMPLE Bright', '400 lm + bulb'], '1', '900,00'], ['CD200', ['USB cable EXAMPLE 2 m'], '3', '600,50'], ['EF300', ['Delivery to a box'], '1', '100,00'], ['SL', ['Discount code'], '1', '- 100,00']] };
export function place(o = ORDER) {
  const all = [], add = (s, x, y) => s && all.push({ s, x, y, w: wide(s), h: H }), right = (s, end, y) => all.push({ s, x: end - wide(s), y, w: wide(s), h: H, end });
  add(`Faktura - ${o.number}`, 230, 30); add('Prodávající:', 17, 60); add('Alza.cz a.s.', 90, 60); add(o.kind || 'Faktura', 145, 110); add('Doklad:', 17, 110); add('Kupující:', 300, 110); add('Name Surname', 300, 122); add('SECRET STREET 5', 300, 134);
  add('Datum vystavení:', 17, 122); add('01.03.2026', 145, 122); add('Způsob úhrady:', 17, 146); add(o.way, 145, 146);
  let y = 210; add('Kód', 17, y); add('Popis', 57, y); right('Ks', RIGHT.count, y); right('Cena ks', 319, y); right('bez DPH', 378, y); right('DPH', 437, y); right('DPH%', 469, y); right('Cena', RIGHT.price, y); right('Záruka', 580, y);
  y += 14;
  for (const [code, about, count, price] of o.products) { add(code, 17, y); about.forEach((s, i) => add(s, 57, y + i * 11)); right(count, RIGHT.count, y); right('1,00', 319, y); right('1,00', 378, y); right('0,21', 437, y); right('21', 469, y); right(price, RIGHT.price, y); right('24', 580, y); y += about.length * 11 + 1; }
  y += 14; add('Celkem:', 17, y); right(o.total, RIGHT.price, y); add('Kč', 534, y);
  y += 40; add('Zaokrouhlení:', 407, y); right(o.rounding, 551, y); add('Kč', 558, y); add('Celkem:', 407, y + 14); right(o.final, 551, y + 14); add('Kč', 558, y + 14);
  add('Datum platby:', 246, y + 60); add(o.date, 360, y + 60); add('Přijato / Vydáno: Hotově', 246, y + 72); add(`${o.final} Kč`, 380, y + 72);
  return all;
}
export const html = (o) => `<!doctype html><meta charset="utf-8"><style>@page{size:595pt 842pt;margin:0}body{margin:0;position:relative;font-family:Arial,"Liberation Sans",sans-serif}span{position:absolute;white-space:pre;line-height:1;font-size:${H}pt}</style>${place(o).map((t) => `<span style="top:${t.y - H * 0.9}pt;${t.end ? `right:${595 - t.end}pt` : `left:${t.x}pt`}">${t.s}</span>`).join('')}`;
if (process.argv[1]?.endsWith('alza-page.mjs')) writeFileSync(process.argv[2], html({ ...ORDER, date: process.argv[3] || ORDER.date, number: process.argv[4] || ORDER.number }));

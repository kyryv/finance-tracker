// Makes an Excel file built like a PrivatBank card statement, with invented payments, for the tests.
// As a program: node make-xlsx.mjs <file> <today, YYYY-MM-DD>
import { deflateRawSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

export function zip(files, { stored = false } = {}) {
  const parts = [], list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = stored ? raw : deflateRawSync(raw), n = Buffer.from(name), local = Buffer.alloc(30), dir = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(stored ? 0 : 8, 8); local.writeUInt16LE(n.length, 26);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(stored ? 0 : 8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(raw.length, 24); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(local, n, data); list.push(dir, n); at += 30 + n.length + data.length;
  }
  const end = Buffer.alloc(22), size = list.reduce((a, b) => a + b.length, 0), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  const all = Buffer.concat([...parts, ...list, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function xlsx(rows, options) {
  const shared = [''];
  const cell = (v, r, c) => { const ref = String.fromCharCode(65 + c) + (r + 1); if (typeof v === 'number') return `<c r="${ref}" t="n" s="0"><v>${v}</v></c>`; if (!shared.includes(v)) shared.push(v); return `<c r="${ref}" t="s" s="0"><v>${shared.indexOf(v)}</v></c>`; };
  const sheet = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('');
  return zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Statement" r:id="rId3" sheetId="1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="sharedStrings.xml"/><Relationship Id="rId3" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${shared.map((s) => (s ? `<si><t>${esc(s)}</t></si>` : '<si><t/></si>')).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
  }, options);
}
export const HEAD = ['Date', 'Category', 'Card', 'Description', 'Amount in card currency', 'Card currency', 'Amount in transaction currency', 'Transaction currency', 'Rest at the end of the period', 'Rest currency'];
// [date and time, category, description, amount, amount in the shop, currency in the shop]
export const statement = (list, head = HEAD) => [['Transaction history for the period'], head, ...list.map(([when, kind, text, sum, shop = Math.abs(sum), cur = 'UAH'], i) => [when, kind, '1111 **** **** 2222', text, sum, 'UAH', shop, cur, 9000 + i, 'UAH'])];
export function example(today) {
  const day = (back) => new Date(Date.parse(today) - back * 86400000).toISOString().slice(0, 10).split('-').reverse().join('.');
  return statement([
    [`${day(0)} 08:15:00`, 'Mobile top-up', '+380000000001', -300],
    [`${day(1)} 19:30:10`, 'Digital goods', 'GAMESHOP*AB 100200, MAIN STREET', 84.2, 45, 'CZK'],
    [`${day(1)} 15:20:05`, 'Digital goods', 'GAMESHOP*AB 100200, MAIN STREET', -84.2, 45, 'CZK'],
    [`${day(2)} 09:05:00`, 'Transfer crediting', 'Example P.', 1500],
    [`${day(3)} 18:45:00`, 'Digital goods', 'Music Online', -249.5, 4.99, 'EUR'],
    [`${day(4)} 13:10:00`, 'Digital goods', 'PHOTOLAB,LONG STREET 7, LONG STREET 12/3', -610.4, 300, 'CZK'],
    [`${day(5)} 12:00:30`, 'Transfers', 'Sample O.', -800],
    [`${day(6)} 10:00:00`, 'Transfer crediting', 'Example P.', 1700],
  ]);
}
if (process.argv[1]?.endsWith('make-xlsx.mjs')) writeFileSync(process.argv[2], Buffer.from(xlsx(example(process.argv[3]))));

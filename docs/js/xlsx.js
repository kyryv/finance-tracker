// Reads the first sheet of an Excel file (.xlsx) on the device, without a library. An .xlsx is a zip of XML files.
// Result: rows of cells; a cell is a text, a number, or undefined when empty.
const MOST = 40e6; // bytes of one unpacked part; a year of card payments is far below that
const bad = () => new Error('This Excel file cannot be read. Download it from the bank again.');

async function unpack(bytes, method, size) {
  if (method === 0) return bytes;
  if (method !== 8 || size > MOST) throw bad();
  const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await out.read();
    if (done) break;
    if ((n += value.length) > MOST) { out.cancel(); throw bad(); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// name → function that gives the text of that file
function openZip(buffer) {
  const v = new DataView(buffer), all = new Uint8Array(buffer), files = new Map();
  let end = buffer.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw bad();
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const name = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true), note = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
    files.set(new TextDecoder().decode(all.subarray(at + 46, at + 46 + name)), async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      return new TextDecoder().decode(await unpack(all.subarray(start, start + packed), method, size));
    });
    at += 46 + name + extra + note;
  }
  return files;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : NAMED[name] ?? all));
const textOf = (xml = '') => plain([...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
const attr = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const column = (ref) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export async function readXlsx(buffer) {
  try {
    const zip = openZip(buffer), get = async (name) => (zip.has(name) ? zip.get(name)() : '');
    const first = (await get('xl/workbook.xml')).match(/<sheet\s([^>]*)>/)?.[1] ?? '', id = attr(first, 'r:id');
    const link = [...(await get('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s([^>]*)>/g)].find((m) => attr(m[1], 'Id') === id)?.[1];
    const target = (link && attr(link, 'Target')) || 'worksheets/sheet1.xml';
    const sheet = await get(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    if (!sheet) throw bad();
    const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1]));
    return [...sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, inside = '']) => {
      const row = [];
      for (const [, tag, body = ''] of inside.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const kind = attr(tag, 't') || 'n', value = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1], ref = attr(tag, 'r');
        row[ref ? column(ref) : row.length] = kind === 'inlineStr' ? textOf(body) : value === undefined ? undefined : kind === 's' ? shared[+value] : kind === 'n' ? Number(value) : plain(value);
      }
      return row;
    });
  } catch (e) { console.error(e); throw bad(); }
}

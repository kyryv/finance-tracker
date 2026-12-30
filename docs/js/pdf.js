// The visible text of a PDF, on the device. Text that is covered in the picture of the page (a drawn mark, a black or
// white box) is thrown away here, although it is still inside the file. Nothing else in the app sees it.
// Result: pages → [{ s, x, y, w, h }] in points from the top left corner; y is the line the letters stand on.
const LIB = '../vendor/pdfjs/';
const SCALE = 3, MOST = 60; // pages

// Looks at the picture where the text should be. Letters on paper are dark on a mostly light ground.
export function isCovered(px, width, height, box) {
  const y0 = Math.max(0, Math.round(box.y - box.h * 0.72)), y1 = Math.min(height, Math.round(box.y)), step = box.h * 1.2;
  let blank = 0;
  for (let from = box.x; from < box.x + box.w - 1; from += step) {
    const x0 = Math.max(0, Math.round(from)), x1 = Math.min(width, Math.round(Math.min(from + step, box.x + box.w)));
    let light = 0, dark = 0, all = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4, l = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
      all++; if (l > 200) light++; else if (l < 150) dark++;
    }
    if (!all || light / all < 0.3) return true;      // a mark over the letters
    blank = dark ? 0 : blank + x1 - x0;
    if (blank > step * 1.5) return true;              // no letters to see: a white box
  }
  return blank >= box.w - 2;
}

export async function readPdf(buffer) {
  const L = await import(LIB + 'pdf.min.mjs');
  L.GlobalWorkerOptions.workerSrc = new URL(LIB + 'pdf.worker.min.mjs', import.meta.url).href;
  const task = L.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, verbosity: 0 });
  try {
    const doc = await task.promise, pages = [];
    if (doc.numPages > MOST) throw new Error('This PDF has too many pages for a bank statement.');
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: SCALE }), canvas = document.createElement('canvas');
      canvas.width = Math.ceil(view.width); canvas.height = Math.ceil(view.height);
      const pen = canvas.getContext('2d', { willReadFrequently: true });
      await page.render({ canvasContext: pen, viewport: view }).promise;
      const px = pen.getImageData(0, 0, canvas.width, canvas.height).data, seen = [];
      for (const it of (await page.getTextContent()).items) {
        if (!it.str?.trim() || it.transform[1] || it.transform[2]) continue; // empty or turned
        const [x, y] = view.convertToViewportPoint(it.transform[4], it.transform[5]), box = { x, y, w: it.width * SCALE, h: Math.abs(it.transform[3]) * SCALE };
        if (!isCovered(px, canvas.width, canvas.height, box)) seen.push({ s: it.str.normalize('NFC'), x: x / SCALE, y: y / SCALE, w: box.w / SCALE, h: box.h / SCALE });
      }
      canvas.width = 0; page.cleanup(); pages.push(seen);
    }
    return pages;
  } catch (e) {
    if (e.name === 'PasswordException') throw new Error('This PDF is locked with a password. Save a copy without the password and choose that file.');
    if (e.message?.startsWith('This PDF')) throw e;
    console.error(e); throw new Error('This PDF cannot be read. Download it from the bank again.');
  } finally { task.destroy(); }
}

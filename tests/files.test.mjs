import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
const docs = new URL('../docs/', import.meta.url);
test('the offline copy contains every file of the app, and only files that exist', async () => {
  const src = readFileSync(new URL('sw.js', docs), 'utf8');
  const listed = new Function(src.split('const SDK')[0] + 'return SHELL')();
  for (const f of listed) assert.ok(f === './' || existsSync(new URL(f, docs)), f);
  for (const f of readdirSync(new URL('js/', docs))) assert.ok(listed.includes('js/' + f), f);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shipped, listed } from '../tools/release.mjs';

test('the offline list names every shipped file, and nothing that is not there', () => {
  assert.deepEqual(listed(), shipped(), 'a file was added, removed or renamed under game/: run node tools/release.mjs');
});
test('everything the page and the modules ask for is on that list', () => {
  const have = new Set(listed()), missing = [], ask = (from, path) => { const u = new URL(path, 'http://x/' + from).pathname.slice(1); if (!have.has(u)) missing.push(`${from} asks for ${u}`); };
  for (const f of have) {
    if (!/\.(js|css|html|webmanifest)$/.test(f)) continue;
    const text = readFileSync(new URL('../game/' + f, import.meta.url), 'utf8');
    if (/\.js$/.test(f)) for (const m of text.matchAll(/(?:from|import)\s*\(?['"](\.[^'"]+)['"]/g)) ask(f, m[1]);
    if (/\.css$/.test(f)) for (const m of text.matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!/^(data:|#)/.test(m[1])) ask(f, m[1]);
    if (/\.html$/.test(f)) for (const m of text.matchAll(/(?:href|src)="([^"#:]+)"/g)) ask(f, m[1]);
    if (/\.webmanifest$/.test(f)) for (const m of text.matchAll(/"src": "([^"]+)"/g)) ask(f, m[1]);
  }
  assert.deepEqual(missing, []);
});

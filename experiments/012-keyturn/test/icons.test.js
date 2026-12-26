import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ICON_NAMES } from '../game/src/ui/icons.js';
import { UNITS, COMMANDERS } from '../game/src/sim/data.js';
import { RIVALS } from '../game/src/meta/campaign.js';

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir + f.name + '/') : f.name.endsWith('.js') ? [dir + f.name] : []));
test('every icon that is asked for exists, and none is there for nothing', () => {
  // Names in the code (the first thing icon() and ico() are given), and names put together from ids. A missing one would show as a question mark.
  const code = files(new URL('../game/src/', import.meta.url).pathname).filter((f) => !f.endsWith('/icons.js')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const asked = [...code.matchAll(/\bico(?:n)?\(((?:[^,()]|\([^()]*\))*)/g)].flatMap(([, name]) => [...name.replace(/=== '\w+'/g, '').matchAll(/'([a-z]+)'/g)].map((m) => m[1])).filter((n) => n !== 'howto'); // the title's own word for 'help'
  const made = [...Object.keys(UNITS).map((t) => 'unit-' + t), ...Object.keys(COMMANDERS).map((c) => 'cmd-' + c), ...Object.keys(RIVALS).map((r) => 'rival-' + r), 'inf', 'veh', 'air'];
  assert.deepEqual([...new Set([...asked, ...made])].sort(), [...ICON_NAMES].sort());
});

// Offline deterministic checks. Run with node test/check.mjs from any directory.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const files = ['base', 'ocean', 'fishing'].map(name => read('../src/' + name + '.js'));
const build = read('../index.html');
for (const src of files) assert(build.includes(src.trimEnd()), 'Rebuild index.html first');

// A drawing stub suffices to load the small fish sprites. The game rules,
// physics, timer, upgrades, entry and exit conditions are the shipping code.
const canvas = () => ({ getContext: () => ({ fillRect() {} }) });
const localMath = Object.create(Math);
const harness = new Function('document', 'matchMedia', 'Math', 'assert', 'localStorage',
  "'use strict';\n" + files.join('\n') + '\n' + read('./model.js'));
harness({ getElementById:canvas, createElement:canvas }, () => ({ matches:true }), localMath, assert,
  { getItem: () => null });

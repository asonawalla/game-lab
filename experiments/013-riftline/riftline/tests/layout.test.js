import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitFor } from '../src/layout.js';

test('the outer display and split windows always retain the compact controls', () => {
  for (const [w, h] of [
    [382, 580],
    [382, 618],
    [594, 368],
    [594, 406],
    [385, 571],
    [385, 609],
  ]) {
    for (const choice of ['Auto', 'Flat', 'Folded']) assert.equal(splitFor(w, h, choice, [], 'folded'), null);
  }
});
test('the flat inner display uses the full map, and a manual fold needs no platform API', () => {
  for (const [w, h] of [
    [951, 585],
    [951, 620],
    [669, 867],
    [669, 902],
  ]) {
    assert.equal(splitFor(w, h, 'Auto'), null);
    assert.equal(splitFor(w, h, 'Flat', [], 'folded'), null);
    const expected = { style: w > h ? 'book' : 'table', first: Math.max(w, h) / 2 - 6, gap: 12 };
    assert.deepEqual(splitFor(w, h, 'Folded'), expected);
    assert.deepEqual(splitFor(w, h, 'Auto', [], 'folded'), expected);
  }
});
test('segment positions are respected even if reported out of order', () => {
  const side = [
    { x: 480, width: 471, y: 0, height: 585 },
    { x: 0, width: 469, y: 0, height: 585 },
  ];
  const top = [
    { y: 0, height: 417, x: 0, width: 669 },
    { y: 428, height: 439, x: 0, width: 669 },
  ];
  assert.deepEqual(splitFor(951, 585, 'Auto', side, 'folded'), { style: 'book', first: 463, gap: 23 });
  assert.deepEqual(splitFor(669, 867, 'Auto', top), { style: 'table', first: 411, gap: 23 });
  assert.equal(splitFor(951, 585, 'Auto', side, 'continuous'), null);
  assert.equal(splitFor(669, 867, 'Auto', side), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../game/src/sim/sim.js';
import { OPS, opConfig } from '../game/src/meta/campaign.js';
import { newProfile } from '../game/src/meta/save.js';

test('the after-match record adds up on every op', () => {
  const p = newProfile(), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  for (const op of OPS.slice(1)) {
    const c = opConfig(op, 'veteran', p, 11); c.ai[0] = { skill: 0.6, persona: c.ai[1].persona }; const s = new Sim(c); s.run(600);
    assert.ok(s.s.over, op.id + ' ends inside ten minutes');
    for (const i of [0, 1]) { const st = s.s.sides[i].stats; assert.equal(sum(st.lostTo), st.lost, op.id); assert.ok(sum(st.fielded) >= st.lost + st.harvestersLost + s.army(i).length); }
    const L = s.s.log; assert.ok(L.length < 400 && L.every((e, i) => !i || e[1] >= L[i - 1][1])); assert.equal(L.filter((e) => e[0] === 'hit').length, s.s.sides[0].stats.missiles + s.s.sides[1].stats.missiles);
    const last = L.filter((e) => e[0] === 'keys').at(-1); assert.deepEqual(last.slice(2), [s.keyCount(0), s.keyCount(1)]);
  }
});

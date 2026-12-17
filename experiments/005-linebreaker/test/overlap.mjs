import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
for (const f of ['core.js', 'sim.js', 'ai.js', 'run.js']) vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const LB = globalThis.LB;
const spec = (types) => types.map((t, i) => ({ uid: i + 1, type: t }));
let worst = 0, worstInfo = '', hist = [0, 0, 0, 0, 0];
for (let seed = 1; seed <= 12; seed++) {
  const b = LB.createBattle({ seed, W: 760, H: 870, terrain: { hills: [], forests: [], river: null }, player: spec(['blades', 'blades', 'pikes', 'bows', 'horse']), enemy: spec(['blades', 'blades', 'guards']), playerAI: { style: 'aggro', hold: 0 }, enemyAI: { style: 'aggro', hold: 0 } });
  b.started = true;
  while (!b.over && b.t < 200) {
    LB.step(b, LB.STEP); b.events.length = 0;
    const U = b.units.filter((u) => u.alive && !u.gone && !u.routing);
    for (let i = 0; i < U.length; i++) for (let j = i + 1; j < U.length; j++) {
      const a = U[i], c = U[j];
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      // centre distance relative to the smallest sensible spacing (block depth)
      const bin = d < 8 ? 0 : d < 16 ? 1 : d < 24 ? 2 : d < 28 ? 3 : 4;
      hist[bin]++;
      if (d < 20 && 28 - d > worst) { worst = 28 - d; worstInfo = `seed ${seed} t=${b.t.toFixed(1)} ${a.side}${a.type}(melee ${a.inMelee}, mv ${a.moving}) vs ${c.side}${c.type}(melee ${c.inMelee}, mv ${c.moving}) centre dist ${d.toFixed(1)}`; }
    }
  }
}
console.log('centre-distance histogram [<8, <16, <24, <28, ok]:', hist.join(' '));
console.log('worst:', worstInfo);

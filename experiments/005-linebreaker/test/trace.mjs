import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
for (const f of ['core.js', 'sim.js', 'ai.js', 'run.js']) vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const LB = globalThis.LB;
const seed = +(process.argv[2] || 5);
const A = (process.argv[3] || 'blades,blades,pikes,bows,horse').split(','), B = (process.argv[4] || 'blades,blades,pikes,bows,horse').split(',');
const spec = (types) => types.map((t, i) => ({ uid: i + 1, type: t }));
const b = LB.createBattle({ seed, W: 760, H: 870, terrain: { hills: [], forests: [], river: null }, player: spec(A), enemy: spec(B), playerAI: { style: 'line', hold: 2 }, enemyAI: { style: 'line', hold: 2 } });
b.started = true; let firstContact = -1; let nextPrint = 0;
const nm = (id) => { const u = LB.unitById(b, id); return u ? (u.side ? 'R' : 'B') + '-' + u.type + '#' + u.id : '?'; };
while (!b.over && b.t < 300) {
  LB.step(b, LB.STEP);
  if (firstContact < 0 && b.units.some((u) => u.inMelee)) { firstContact = b.t; console.log(b.t.toFixed(1), 'FIRST CONTACT'); }
  for (const e of b.events) if (['rout', 'destroyed', 'charge', 'impaled', 'broken', 'cast', 'promoted'].includes(e.k)) console.log(b.t.toFixed(1), e.k, e.id ? nm(e.id) : '', e.arc != null ? 'arc' + e.arc : '', e.a || '', 'side' + e.side);
  b.events.length = 0;
  if (b.t >= nextPrint) { nextPrint += 5; console.log(b.t.toFixed(0).padStart(3) + 's  ' + b.units.map((u) => (u.side ? 'R' : 'B') + u.type.slice(0, 2) + ':' + (u.alive ? Math.round(u.men) + '/' + Math.round(u.morale) + (u.routing ? 'r' : u.inMelee ? '*' : '') : 'X')).join(' ')); }
}
console.log('END', b.t.toFixed(1), 'winner', b.winner, 'str', LB.strength(b, 0).toFixed(2), LB.strength(b, 1).toFixed(2));

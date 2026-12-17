// Headless balance harness. Usage: node test/sim.mjs [duels|runs|battle] [n]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
for (const f of ['core.js', 'sim.js', 'ai.js', 'run.js']) vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const LB = globalThis.LB;

function fight(cfg, maxT = 300) {
  const b = LB.createBattle(cfg);
  b.started = true;
  let steps = 0;
  while (!b.over && b.t < maxT) {
    LB.step(b, LB.STEP);
    b.events.length = 0;
    steps++;
  }
  // let the rout play out a little, as the game does
  for (let i = 0; i < 60; i++) { LB.step(b, LB.STEP); b.events.length = 0; }
  return b;
}
const spec = (types, vet = 0) => types.map((t, i) => ({ uid: i + 1, type: t, vet }));
const flat = (W, H) => ({ hills: [], forests: [], river: null, tags: {} });
const pct = (x) => (100 * x).toFixed(0).padStart(3) + '%';
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0; };

const mode = process.argv[2] || 'duels';
const N = +(process.argv[3] || 40);

if (mode === 'duels') {
  // every regiment type against every other, 2v2, both sides AI-driven, on open ground
  const ids = LB.TYPE_IDS;
  console.log('row beats column (win% over ' + N + ' fights, 2 regiments each)');
  console.log(''.padEnd(9) + ids.map((i) => i.slice(0, 6).padStart(7)).join(''));
  for (const a of ids) {
    let line = a.padEnd(9);
    for (const c of ids) {
      let w = 0;
      for (let s = 0; s < N; s++) {
        const b = fight({ seed: 1000 + s * 17, W: 760, H: 870, terrain: flat(), player: spec([a, a]), enemy: spec([c, c]), playerAI: { style: 'aggro', hold: 0 }, enemyAI: { style: 'aggro', hold: 0 } });
        if (b.winner === 0) w++;
      }
      line += pct(w / N).padStart(7);
    }
    console.log(line);
  }
} else if (mode === 'battle') {
  // mirrored standard armies: duration and closeness
  const armies = { tactician: LB.COMMANDERS.tactician.army, outrider: LB.COMMANDERS.outrider.army, gunner: LB.COMMANDERS.gunner.army };
  for (const [an, A] of Object.entries(armies)) for (const [bn, B] of Object.entries(armies)) {
    let w = 0; const ts = [], rem = [];
    for (let s = 0; s < N; s++) {
      const R = LB.makeRng({ s: s * 31 + 5 });
      const terrain = LB.genTerrain(R, 760, 870, { hills: R.int(0, 1), forests: R.int(0, 2), river: R.chance(0.3) });
      const b = fight({ seed: s * 13 + 1, W: 760, H: 870, terrain, player: spec(A), enemy: spec(B), abil: [], enemyAbil: [], playerAI: { style: 'line', hold: 3 }, enemyAI: { style: 'line', hold: 3 } });
      if (b.winner === 0) w++;
      ts.push(b.t); rem.push(LB.strength(b, b.winner));
    }
    console.log(`${an.padEnd(10)} vs ${bn.padEnd(10)} blue wins ${pct(w / N)}  time med ${q(ts, 0.5).toFixed(0)}s (p10 ${q(ts, 0.1).toFixed(0)} p90 ${q(ts, 0.9).toFixed(0)})  winner left ${pct(avg(rem))}`);
  }
} else if (mode === 'runs') {
  // whole campaigns with the AI standing in for the player
  const aspect = +(process.argv[4] || 0.82);
  for (const diff of ['cadet', 'captain', 'marshal']) for (const com of LB.COMMANDER_IDS) {
    const reached = [0, 0, 0, 0, 0, 0]; const times = [[], [], [], [], []]; const wr = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
    const total = [], scores = [], sizes = [[], [], [], [], []], esizes = [[], [], [], [], []];
    for (let s = 0; s < N; s++) {
      const run = LB.newRun(7000 + s * 97, com, diff);
      const R = LB.makeRng({ s: s * 7 + 3 });
      let t = 0;
      while (!run.over) {
        const opts = LB.genEncounters(run);
        const enc = R.pick(opts);
        const { W, H } = LB.fieldSize(aspect);
        const st = run.stage;
        sizes[st].push(run.army.length); esizes[st].push(enc.army.length);
        const b = fight(LB.battleCfg(run, enc, W, H, { playerAI: com === 'gunner' ? { style: 'hold', hold: 45, dodge: true } : { style: 'line', hold: 2, dodge: true } }));
        times[st].push(b.t); t += b.t + 35;
        wr[st][1]++;
        const rep = LB.applyResult(run, b, enc);
        if (rep.won) {
          wr[st][0]++;
          if (!run.over) { LB.genSpoils(run, enc); let guard = 0; while (run.drafts.length && guard++ < 20) { const open = run.drafts[0].cards.map((c, i) => (c.taken ? -1 : i)).filter((i) => i >= 0); if (!LB.applySpoil(run, R.pick(open))) break; } }
        } else if (rep.canReprint) LB.useReprint(run);
      }
      reached[run.won ? 5 : run.stage]++;
      total.push(t); scores.push(run.score);
    }
    console.log(`${diff.padEnd(8)} ${com.padEnd(10)} ended at stage ${reached.map((n, i) => (i === 5 ? 'WON ' : i + 1 + ':') + pct(n / N)).join(' ')} | run med ${(q(total, 0.5) / 60).toFixed(1)}min | score med ${q(scores, 0.5)}`);
    console.log('   per stage: ' + wr.map((w, i) => `${i + 1} win ${w[1] ? pct(w[0] / w[1]) : '  - '} ${avg(times[i]).toFixed(0)}s ${avg(sizes[i]).toFixed(1)}v${avg(esizes[i]).toFixed(1)}`).join(' | '));
  }
}

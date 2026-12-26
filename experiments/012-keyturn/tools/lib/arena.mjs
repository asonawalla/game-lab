// Runs lists of matches on worker threads and returns compact results. Used by tools/balance.mjs.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { Sim } from '../../game/src/sim/sim.js';
import { UNITS, RULES, STRUCTURES, COMMANDERS } from '../../game/src/sim/data.js';
import { dist } from '../../game/src/sim/hex.js';
import { makeBot } from '../bots.mjs';

const LIMIT = 780;
// WHATIF="RULES.nextTimer = 70; UNITS.wasp.hp = 280" tries numbers without touching data.js.
if (process.env.WHATIF) new Function('RULES', 'UNITS', 'STRUCTURES', 'COMMANDERS', process.env.WHATIF)(RULES, UNITS, STRUCTURES, COMMANDERS);

// job: {map, seed, sides:[{deck, commander, mods}], ctrl:[{skill, persona}|{bot}], rules, tag, detail}
export function playMatch(job) {
  const ai = job.ctrl.map((c) => (c.bot ? null : { skill: c.skill, persona: c.persona, tune: c.tune, level: c.level }));
  const sim = new Sim({ map: job.map, seed: job.seed, sides: job.sides, ai, rules: job.rules });
  const bots = job.ctrl.map((c, i) => (c.bot ? makeBot(c.bot, sim, i, job.seed * 31 + i * 977 + 5) : null)).filter(Boolean);
  const typeOf = new Map(), value = {}, spent = [{}, {}], first = [];
  const add = (type, v) => { if (type) value[type] = (value[type] || 0) + v; };
  const hurt = sim.hurt.bind(sim);
  sim.hurt = (v, raw, by, src) => {
    const before = v.hp; hurt(v, raw, by, src);
    const d = Math.max(0, before - Math.max(0, v.hp)), c = (d / v.maxHp) * UNITS[v.type].cost;
    add(typeOf.get(src), c);
    if (v.type !== 'aegis' && sim.s.units.some((w) => w.type === 'aegis' && w.side === v.side && w.hp > 0 && w.stun <= 0 && dist(w.cell, v.cell) <= 1)) add('aegis', (c * (1 - RULES.aegis)) / RULES.aegis);
  };
  let deadlock = 0, trail = [0, 0], timing = 0;
  const t0 = performance.now();
  while (!sim.s.over && sim.time < LIMIT) {
    for (const b of bots) b.tick();
    sim.step();
    for (const e of sim.events) {
      if (e.type === 'deploy') { typeOf.set(e.id, e.unit); spent[e.side][e.unit] = (spent[e.side][e.unit] || 0) + UNITS[e.unit].cost; }
      else if (e.type === 'key') add(typeOf.get(e.id), 20);
      else if (e.type === 'heal') { const u = sim.unit(e.target); if (u) add('tender', (UNITS.tender.heal / u.maxHp) * UNITS[u.type].cost); }
      else if (e.type === 'hit' && e.target === -1) add(e.unit, UNITS[e.unit].dmg * (UNITS[e.unit].vs.base || 0) * 0.13);
      else if (e.type === 'impact') { first.push(1 - e.side); trail[e.side]++; }
    }
    sim.events.length = 0;
    if (sim.s.silo.phase === 'deadlock') deadlock++;
  }
  timing = performance.now() - t0;
  const o = sim.s.over;
  return {
    tag: job.tag, map: job.map, winner: o ? o.winner : -1, reason: o ? (o.reason === 'units' ? 'siege' : o.reason) : 'none', time: +sim.time.toFixed(1), first: first[0] ?? -1,
    missiles: sim.s.sides.map((d) => d.stats.missiles), base: sim.s.sides.map((d) => Math.round(d.baseHp)), stats: sim.s.sides.map((d) => d.stats),
    deadlock: deadlock / Math.max(1, sim.s.tick), value, spent, ms: +(timing / sim.s.tick).toFixed(4),
    acts: job.ctrl.map((c, i) => Math.round(((c.bot ? bots.find((b) => b.side === i).acts : sim.s.aiMem[i].acts) / sim.time) * 60)),
    decks: job.sides.map((d) => d.deck), commanders: job.sides.map((d) => d.commander),
  };
}

export function runAll(jobs, workers = 3) {
  return new Promise((resolve, reject) => {
    const out = new Array(jobs.length); let i = 0, done = 0, live = 0;
    if (!jobs.length) return resolve(out);
    for (let w = 0; w < Math.min(workers, jobs.length); w++) {
      const t = new Worker(new URL(import.meta.url)); live++;
      const next = () => { if (i < jobs.length) { const k = i++; t.postMessage({ k, job: jobs[k] }); } else { t.terminate(); live--; } };
      t.on('message', ({ k, r, error }) => { if (error) return reject(new Error(error)); out[k] = r; done++; if (done === jobs.length) resolve(out); next(); });
      t.on('error', reject);
      next();
    }
  });
}
if (!isMainThread && parentPort) parentPort.on('message', ({ k, job }) => { try { parentPort.postMessage({ k, r: playMatch(job) }); } catch (e) { parentPort.postMessage({ k, error: e.stack }); } });

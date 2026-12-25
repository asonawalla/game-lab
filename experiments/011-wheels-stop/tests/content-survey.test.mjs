// Who gets a star? A few hundred flights by the bots of pilots.mjs, spread over some workers. SURVEY_RUNS=260 for numbers to tune with: at 30 a flight a rate is
// good to about nine points, which is why this looks at the trend over all missions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { MISSIONS, missionById, prepareMission } from '../src/game/missions.js';
import { scoreRun } from '../src/game/scoring.js';
import { Sim, DT } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';
import { HumanPilot } from './pilots.mjs';

const RUNS = Number(process.env.SURVEY_RUNS) || 30, WORKERS = 4;
function fly({ id, seed, skill }) {
  const m = prepareMission(missionById(id), seed), sim = new Sim(m, { seed, assist: 'pilot' }), c = createControls(), pilot = new HumanPilot(skill, seed * 7919 + 13);
  while (!sim.over) { pilot.step(DT, sim.state, c); if (id === 'drill-speed') { c.speedbrakeAuto = false; c.speedbrake = sim.state.guid.sbAuto; } sim.step(c); sim.events.length = 0; }   // the bots never touch the speedbrake, and there it is the exercise
  const card = scoreRun(sim.record, m, 'pilot'); return { id, skill, medal: card.medal, crash: sim.record.outcome === 'crash' };
}
const survey = (jobs) => new Promise((done, fail) => {
  const out = []; let next = 0;
  for (let w = 0; w < WORKERS; w++) { const worker = new Worker(new URL(import.meta.url)), more = () => { if (next < jobs.length) worker.postMessage(jobs[next++]); else worker.terminate(); }; worker.on('message', (r) => { out.push(r); if (out.length === jobs.length) done(out); more(); }); worker.on('error', fail); more(); }
});

if (!isMainThread) parentPort.on('message', (job) => parentPort.postMessage(fly(job)));
else {
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, rate = (list) => 100 * list.filter((r) => r.medal).length / list.length, seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);
  test('stars do not get easier for the missions that open later', async () => {
    const runs = await survey(MISSIONS.flatMap((m) => seeds(RUNS).map((seed) => ({ id: m.id, seed, skill: 'average' })))), rates = MISSIONS.map((m) => [m.unlock.credit, rate(runs.filter((r) => r.id === m.id)), m.id]);
    const x = mean(rates.map((r) => r[0])), y = mean(rates.map((r) => r[1])), slope = rates.reduce((a, r) => a + (r[0] - x) * (r[1] - y), 0) / rates.reduce((a, r) => a + (r[0] - x) ** 2, 0), table = rates.map((r) => `${r[2]} (${r[0]}) ${r[1].toFixed(0)}%`).join(', '), last = Math.max(...rates.map((r) => r[0]));
    assert.ok(slope * last <= 5, `from the first mission to the last the rate changes by ${(slope * last).toFixed(1)} points: ${table}`); assert.ok(y > 50 && y < 80, `an average pilot earns a star in ${y.toFixed(0)}% of all flights`);
  });
  test('the first practice mission is for beginners: most who stop on the runway get a star, and hardly any get three', async () => {
    const runs = await survey(seeds(RUNS * 4).map((seed) => ({ id: 'drill-flare', seed, skill: 'novice' }))), down = runs.filter((r) => !r.crash); assert.ok(down.length > RUNS / 2, `${down.length} of ${runs.length} landed`);
    assert.ok(rate(down) >= 55, `${rate(down).toFixed(0)}% of the landings earn a star`); assert.ok(runs.filter((r) => r.medal === 'gold').length <= runs.length * 0.05);
  });
}

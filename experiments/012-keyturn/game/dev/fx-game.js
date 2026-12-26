// The real view playing a real sim with two crude bots: how the effects read in an actual battle.
//   game/dev/fx.html?game=1&map=flats&seed=3   then   __kt.step(ms), fxgame.find('death', 'colossus')
import { GameView } from '../src/view/view.js';
import { Sim } from '../src/sim/sim.js';
import { TICK, UNITS, COMMANDERS } from '../src/sim/data.js';
import { CELLS } from '../src/sim/hex.js';

const DECKS = [['rifle', 'rocket', 'bastion', 'longbow', 'kestrel', 'scorcher'], ['marksman', 'dingo', 'hailstorm', 'colossus', 'anvil', 'wasp']];
export function playGame(q, canvas) {
  canvas.style.cssText = 'width:100%;height:100%';
  const view = new GameView(canvas, { quality: q.get('quality') || 'high' });
  const sim = new Sim({ map: q.get('map') || 'flats', seed: +q.get('seed') || 3, rules: { income: 26, firstTimer: 40, nextTimer: 25 },
    sides: [{ deck: DECKS[0], commander: q.get('a') || 'voss', baseHp: +q.get('hp') || 2000 }, { deck: DECKS[1], commander: q.get('b') || 'halloran', baseHp: +q.get('hp') || 2000 }] });
  let seed = 5, acc = 0; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), log = [];
  const bot = (side) => {
    const s = sim.s, sd = s.sides[side], own = sim.army(side), foes = sim.army(1 - side), pick = (l) => l[Math.floor(rnd() * l.length)];
    if (own.length < 11) { const u = pick(sd.deck), from = UNITS[u].from; if (!sd.structures[from]) sim.issue(side, { t: 'build', structure: from }); else sim.issue(side, { t: 'deploy', unit: u }); }
    for (const u of own) if (u.order.k === 'idle' && rnd() < 0.5) { const k = pick(s.keys); if (UNITS[u.type].layer === 'ground' && rnd() < 0.6) sim.issue(side, { t: 'move', ids: [u.id], cell: k.cell }); else sim.issue(side, { t: 'attack', ids: [u.id], target: foes.length && rnd() < 0.8 ? pick(foes).id : 'base' }); }
    if (foes.length > 1 && sd.abilityCd <= 0) sim.issue(side, { t: 'ability', cell: COMMANDERS[sd.commander].radius < 0 ? -1 : pick(foes).cell });
  };
  const size = () => { const r = innerWidth / innerHeight; view.setViewport({ w: innerWidth, h: innerHeight, dpr: +q.get('dpr') || devicePixelRatio, insets: r > 1 ? { top: 56, right: 0, bottom: 84, left: 0 } : { top: 90, right: 0, bottom: 170, left: 0 }, snap: true }); };
  size(); addEventListener('resize', size); view.load(sim);
  const none = []; let last = [];
  const step = (dt, draw) => {
    acc += dt; while (acc >= TICK && !sim.s.over) { if (sim.s.tick % 6 === 0) bot(0); if (sim.s.tick % 6 === 3) bot(1); sim.step(); acc -= TICK; }
    const events = sim.events.length ? sim.events : none; sim.events = []; last = events;
    for (const e of events) { log.push([+sim.time.toFixed(2), e.type, e.unit || e.ability || '']); if (e.type === 'over') view.finale(e.winner); }
    const render = view.renderer.render; if (!draw) view.renderer.render = () => {};
    view.frame(sim, dt, { events, alpha: Math.min(1, acc / TICK) }); view.renderer.render = render;
  };
  const stats = () => ({ t: +sim.time.toFixed(2), ...view.stats(), puffs: view.fx.puffs.high, specks: view.fx.specks.high, chips: view.fx.chips.high, sprites: view.fx.sprites.high, marks: view.fx.marks.high, units: sim.s.units.length, over: !!sim.s.over });
  const run = (ms) => { const n = Math.max(1, Math.round(ms / 25)); for (let i = 0; i < n; i++) step(ms / n / 1000, i === n - 1); return stats(); };
  // Runs until an event happens, then `after` ms more.
  const find = (type, what = '', after = 150, limit = 120) => { for (let i = 0; i < limit * 40 && !sim.s.over; i++) { step(0.025, false); if (last.some((e) => e.type === type && (!what || e.unit === what || e.ability === what))) { run(after); return { found: type + ' ' + what, ...stats() }; } } run(25); return { found: null, ...stats() }; };
  window.fxgame = { view, sim, run, find, log, stats };
  window.__kt = { render: () => step(0, true), step: run, state: stats, cellXY: (id) => { const p = view.project(Math.min(CELLS - 1, id)); return [p.x, p.y]; } };
  if (q.has('live')) { let t0 = 0; const loop = (t) => { requestAnimationFrame(loop); step(Math.min(0.05, (t - t0) / 1000), true); t0 = t; }; requestAnimationFrame(loop); } else step(0, true);
}

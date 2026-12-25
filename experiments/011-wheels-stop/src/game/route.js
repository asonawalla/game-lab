// The way down of a mission, for the map in the menu: flown by the computer in the real simulator and thinned to what the eye sees.
//
//   routeOf(mission)    Route | null      the ready-made one of a mission in the catalogue (src/data/routes.js, written by tools/routes.mjs). null for the daily mission and free flight
//   flyRoute(mission)   generator         flies it now. Yields every few milliseconds, so that a page stays alive meanwhile; returns the Route
//
//   Route = { pts: [[x, y, z], ...]                        whole metres in the world frame, from the farthest start to where the wheels stop
//             touchdown                                    index into pts
//             marks: [{ id: 'long' | 'turn' | 'final' | 'only', at }] }        farthest start first
//
// All starts of a mission share one way: the one from the farthest of them. A mark sits where that way has as far to go as its start has (at = index into pts), so that the minutes on its
// plate are true. A few missions have a "turn" start that enters another turn than the long flight does: the start itself is then some kilometres beside its mark.
import { ROUTES } from '../data/routes.js';
import { createControls } from '../shared/state.js';
import { Sim } from '../sim/sim.js';
import { flownFrom, fullMission, prepareMission, runSeed, startsFor } from './missions.js';

const ROUTE = {
  slice: 4,              // ms of work between two yields
  every: 30,             // steps of the simulator between two points on record: a quarter of a second
  fine: 1 / 7000,        // how far the straight pieces may stray from what was flown: this share of the size of the whole way...
  far: 1 / 1400,         // ...or, farther out, this share of the distance to the runway. The eye is near the runway, and the turn has to look round
};

/** Any version of a mission leads to the same route. */
export function routeOf(mission) { const m = fullMission(mission); return (m && Object.hasOwn(ROUTES, m.id) && ROUTES[m.id]) || null; }

const begin = (mission) => { const seed = runSeed(mission); return new Sim(prepareMission(mission, seed), { seed }); };
const place = (sim) => { const p = sim.state.pos; return [p.x, p.y, p.z]; };
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far a start has to go to the runway along its way, m. */
const toGo = (mission) => { const sim = begin(mission); sim.step(createControls()); return sim.state.guid.rangeToGo; };

/** The computer flies until it stands. Returns { path, left: how far it has to go at each point, touchdown }. */
function* fly(mission) {
  const sim = begin(mission), controls = createControls(), path = [place(sim)], left = [Infinity]; let touchdown = -1, until = performance.now() + ROUTE.slice; controls.autopilot = true;
  for (let n = 1; !sim.over; n++) {
    sim.step(controls); sim.events.length = 0;
    const down = touchdown < 0 && sim.record.td !== null; if (!down && n % ROUTE.every) continue;
    path.push(place(sim)); left.push(sim.state.guid.rangeToGo); if (down) touchdown = path.length - 1;
    if (performance.now() > until) { yield; until = performance.now() + ROUTE.slice; }
  }
  return { path, left, touchdown };
}

/** Do the points between i and j lie close enough to the straight piece from i to j? */
function straight(path, i, j, room) {
  const a = path[i], b = path[j], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1;
  for (let k = i + 1; k < j; k++) {
    const p = path[k], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] + (p[2] - a[2]) * u[2]) / uu));
    if (Math.hypot(p[0] - a[0] - u[0] * t, p[1] - a[1] - u[1] * t, p[2] - a[2] - u[2] * t) > room(p)) return false;
  }
  return true;
}
/**
 * Few points with straight pieces between them: each piece reaches as far as it can without leaving the tolerance. Unlike Douglas and Peucker, who cut in halves, this makes the pieces
 * of a turn equally long, and that is what looks round. keep = indices that have to stay. Returns the indices.
 */
function thin(path, keep) {
  const size = Math.max(...path.map((p) => Math.hypot(...p))), room = (p) => Math.max(size * ROUTE.fine, Math.hypot(...p) * ROUTE.far), ends = [...new Set(keep)].sort((a, b) => a - b), stay = [ends[0]];
  for (let n = 1; n < ends.length; n++) for (let i = ends[n - 1]; i < ends[n];) {
    let good = i + 1, bad = ends[n] + 1; while (bad - good > 1) { const j = (good + bad) >> 1; if (straight(path, i, j, room)) good = j; else bad = j; }
    stay.push(i = good);
  }
  return stay;
}
const whole = (p) => p.map((v) => Math.round(v) + 0);   // + 0: no minus zero

export function* flyRoute(mission) {
  const m = fullMission(mission), starts = startsFor(m).map((s) => s.id).reverse();       // [] when there is no choice
  const { path, left, touchdown } = yield* fly(starts.length ? flownFrom(m, starts[0]) : m);
  const marks = (starts.length ? starts : ['only']).map((id, i) => { const far = i ? toGo(flownFrom(m, id)) : Infinity; return { id, at: left.findLastIndex((d) => d >= far) }; });
  // The wheels stand before the simulator says so: the last points are all the same.
  let last = path.length - 1; while (last > touchdown + 1 && apart(path[last - 1], path[last]) < 1) last--;
  const kept = thin(path.slice(0, last + 1), [0, touchdown, last, ...marks.map((k) => k.at)]);
  return { pts: kept.map((i) => whole(path[i])), touchdown: kept.indexOf(touchdown), marks: marks.map((k) => ({ ...k, at: kept.indexOf(k.at) })) };
}

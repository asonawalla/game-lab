// Shared by the sim tests: a flat world that depends on nobody else's module, and short ways to fly.
import { Sim, DT } from '../src/sim/sim.js';
import { createControls } from '../src/shared/state.js';
import { KT2MS, DEG } from '../src/shared/units.js';

export { Sim, DT };

/** Endless flat field with one runway. `off` is what lies beside it. */
export function flatGround({ length = 4572, width = 91.4, overrun = 305, off = 'grass', elevation = 3, headingTrue = 0, structure = null, trees = null } = {}) {
  return {
    site: { id: 'flat', elevation }, runway: { id: '36', headingTrue, length, width, overrun },
    heightAt: () => 0,
    surfaceAt(x, z) {
      const d = -z, a = Math.abs(x);
      if (trees && trees(x, z)) return 'trees';
      if (a <= width / 2) { if (d >= 0 && d <= length) return 'runway'; if (d >= -overrun && d <= length + overrun) return 'overrun'; }
      return a <= width / 2 + 15 && d >= -overrun && d <= length + overrun ? 'shoulder' : off;
    },
    hitsStructure: structure || (() => null),
  };
}

export const calm = (o = {}) => ({ site: 'ksc', runway: '33', massKg: 93000, chute: true, ogsDeg: 20, start: { preset: 'final' }, wind: { kt: 0, fromDeg: 0, gust: 0 }, turbulence: 0, failures: [], ...o });

/** Fly to the end. pilot(controls, state, sim) edits the controls each step; default is hands off. */
export function fly(mission, { seed = 1, assist = 'pilot', ground = flatGround(), pilot = null, auto = false, onStep = null, onEvent = null, maxT = 2500 } = {}) {
  const sim = new Sim(mission, { seed, assist, ground }), c = createControls(), s = sim.state;
  c.autopilot = auto;
  while (!sim.over && s.t < maxT) {
    if (pilot) pilot(c, s, sim);
    sim.step(c);
    if (onStep) onStep(s, sim);
    if (onEvent) sim.drainEvents(onEvent); else sim.events.length = 0;
  }
  return sim;
}

/** Hands that do exactly what the diamond and the bank cue say, and look after gear, nose, chute and brakes. */
export function obey(c, s) {
  const lim = (x) => Math.max(-1, Math.min(1, x));
  c.pitch = lim((s.guid.gammaCmd - s.gamma) * DEG * 0.9 - s.q * DEG * 0.32); c.roll = lim((s.guid.bankCmd - s.roll) * DEG * 0.09 - s.p * DEG * 0.03);
  if (s.radAlt < 91) c.gear = true;
  if (!s.wowMain) return;
  c.pitch = !s.wowNose && s.eas < 185 * KT2MS ? -0.3 : 0; c.roll = lim(-s.pos.x * 0.03 - s.track * DEG * 0.5); c.chute = true; c.brake = s.wowNose && s.gs < 125 * KT2MS ? 0.6 : 0;
}

/** A sim placed just above the runway, about to touch: gear down, wings and path as asked. */
export function overRunway({ sink = 1, kt = 195, down = 800, pitchDeg = 8, rollDeg = 0, crabDeg = 0, massKg = 93000, assist = 'pilot', seed = 1, gear = true, height = 0.05, x = 0, ground = flatGround(), ...m } = {}) {
  const sim = new Sim(calm({ massKg, start: { preset: 'flare' }, ...m }), { seed, assist, ground }), s = sim.state, v = sim.veh, D = Math.PI / 180, V = kt * KT2MS;
  s.pos.x = x; s.pos.y = height; s.pos.z = -down;
  s.vel.x = 0; s.vel.y = -sink; s.vel.z = -V;
  v.setAttitude(pitchDeg * D, rollDeg * D, crabDeg * D);
  v.thetaDot = v.phiDot = v.psiDot = 0; v.thetaRef = v.theta; v.thetaCmd = 0;
  if (gear) { sim.gearCmd = true; s.gear = 2; s.gearPos = 1; }
  s.speedbrake = 0.2; sim.guid.smartSet = 2; sim.guid.smart = 0.2;
  sim.altIdx = 99;
  sim.derive(true); sim.guid.fresh = true; sim.savePrev();
  return sim;
}

/** Every number the screen, the audio or the score will read. NaN anywhere shows up here. */
export function finite(s) {
  const g = s.guid;
  const sum = s.pos.x + s.pos.y + s.pos.z + s.vel.x + s.vel.y + s.vel.z + s.quat.x + s.quat.y + s.quat.z + s.quat.w + s.pitch + s.roll + s.hdg + s.p + s.q + s.r
    + s.alpha + s.beta + s.gamma + s.track + s.eas + s.tas + s.gs + s.mach + s.qbar + s.rho + s.nz + s.accelX + s.alt + s.radAlt + s.vs + s.wind.x + s.wind.y + s.wind.z
    + s.speedbrake + s.speedbrakeCmd + s.elevon + s.aileron + s.rudder + s.bodyFlap + s.gearPos + s.strutL + s.strutR + s.strutN + s.wheelSpeed + s.chutePos + s.brake + s.buffet + s.scrape
    + g.gammaCmd + g.trackCmd + g.bankCmd + g.hRef + g.hErr + g.gammaRef + g.xtrack + g.rangeToGo + g.easRef + g.sbAuto + g.energy + g.sTurn + g.flareCue + g.hac.x + g.hac.z + g.hac.r + g.hac.turnRemaining;
  return sum - sum === 0;
}

export const quantile = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
export const OUTCOMES = ['landed', 'excursion', 'crash'];

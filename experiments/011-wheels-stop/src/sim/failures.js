// Injected malfunctions. Each one is decided completely at construction from the seed, so the same mission and seed always
// fail the same way at the same place, whatever the pilot does. Every one of them is meant to be landable.
import { FT2M, KT2MS } from '../shared/units.js';
import { clamp } from '../shared/math.js';

/** What the player reads about each: the choices of a free flight, and the plate that appears when it happens. note = what to do about it. */
export const FAILURES = Object.freeze({
  SB_STUCK:   { code: 'SB_STUCK',   title: 'Jammed speedbrake',        note: 'The speedbrake no longer moves. Lower the landing gear early to slow down.' },
  NO_CHUTE:   { code: 'NO_CHUTE',   title: 'No drag chute',            note: 'The drag chute does not open. Stop with the brakes.' },
  HYD_SLOW:   { code: 'HYD_SLOW',   title: 'Slow controls',            note: 'The shuttle responds half as fast. Move the stick earlier.' },
  HUD_FAIL:   { code: 'HUD_FAIL',   title: 'No display',               note: 'The display is dark. Aim at the runway you can see.' },
  TIRE_SOFT:  { code: 'TIRE_SOFT',  title: 'Tire failure',             note: 'The shuttle pulls to one side on the runway. Steer against it.' },
  ASYM_BRAKE: { code: 'ASYM_BRAKE', title: 'Weak brakes on one side',  note: 'Braking pulls the shuttle to one side. Brake gently and steer against it.' },
  GUST_FRONT: { code: 'GUST_FRONT', title: 'Sudden wind change',       note: 'The wind changes at about 1,500 ft.' },
  NAV_BIAS:   { code: 'NAV_BIAS',   title: 'Wrong diamond',            note: 'The diamond is off to one side until 3,000 ft. Aim at the runway you can see.' },
  GEAR_LATE:  { code: 'GEAR_LATE',  title: 'Slow landing gear',        note: 'The landing gear takes twice as long to come down. Lower it early.' },
});

export class Failures {
  /**
   * @param list mission.failures: codes or {code, altM, value, side}  @param active the array published as state.failures
   * @param startAlt height of the mission's own start, m. @param farther it was begun farther out than that: nothing breaks before she is down there
   */
  constructor(list, rng, startAlt, active, farther = false) {
    this.active = active;
    this.items = [];
    this.jam = -1;              // speedbrake jam position, -1 = healthy
    this.bias = 0;              // metres
    this.gearFactor = 1; this.brakeSide = 0; this.tyreSide = 0; this.noChute = false;
    const src = Array.isArray(list) ? list : [];
    // One private draw per known code, in table order: adding a failure to a mission never reshuffles the others.
    const draws = {};
    for (const code in FAILURES) draws[code] = { a: rng(), b: rng(), side: rng() < 0.5 ? -1 : 1 };
    for (const f of src) {
      const code = typeof f === 'string' ? f : f && f.code;
      if (!FAILURES[code] || this.items.some((i) => i.code === code)) continue;
      const d = draws[code], o = typeof f === 'object' ? f : {};
      const side = o.side === 'L' || o.side < 0 ? -1 : o.side === 'R' || o.side > 0 ? 1 : d.side;
      const top = startAlt;
      let altM = 0;
      switch (code) {
        case 'SB_STUCK': altM = Math.max(1150, top * (0.45 + 0.35 * d.a)); break;
        case 'HYD_SLOW': altM = top * (0.75 + 0.2 * d.a); break;
        case 'HUD_FAIL': altM = Math.min(top - 60, 1000 + 900 * d.a); break;
        case 'GUST_FRONT': altM = Math.min(top - 100, (1500 + 300 * (d.a - 0.5)) * FT2M); break;
        case 'NAV_BIAS': altM = farther ? top : 1e9; break;
        default: altM = -1e9;                       // armed by an event (gear, chute, touchdown, brakes)
      }
      if (Number.isFinite(o.altM)) altM = o.altM;
      const value = Number.isFinite(o.value) ? o.value : NaN;
      this.items.push({ code, altM, side, a: d.a, b: d.b, value, on: false });
    }
  }

  has(code) { for (let i = 0; i < this.items.length; i++) if (this.items[i].code === code) return this.items[i]; return null; }

  activate(item, sim) {
    if (item.on) return;
    item.on = true;
    this.active.push(item.code);
    sim.emit('failure', { code: item.code });
  }

  /** Altitude-triggered failures. Called every step; cheap when nothing is pending. */
  step(sim) {
    const s = sim.state;
    for (let i = 0; i < this.items.length; i++) {
      const f = this.items[i];
      if (f.on || s.pos.y > f.altM || s.wowMain) continue;
      if (f.altM < -1e8) continue;
      this.activate(f, sim);
      if (f.code === 'SB_STUCK') this.jam = Number.isFinite(f.value) ? clamp(f.value, 0, 1) : 0.08 + 0.28 * f.b;
      else if (f.code === 'HYD_SLOW') sim.veh.hyd = 0.55;
      else if (f.code === 'NAV_BIAS') this.bias = f.side * (Number.isFinite(f.value) ? f.value : 65 + 55 * f.b);
      else if (f.code === 'GUST_FRONT') {
        // Mostly a crosswind shift with some headwind change: 9-15 kt, never enough on its own to make landing impossible.
        const kt = Number.isFinite(f.value) ? f.value : 9 + 6 * f.b;
        const cross = f.side * kt * 0.8 * KT2MS, along = (f.a < 0.5 ? -0.45 : 0.55) * kt * KT2MS;
        sim.atm.triggerFront(cross, along);
      }
    }
  }

  onGear(sim) { const f = this.has('GEAR_LATE'); if (f) { this.gearFactor = 2; this.activate(f, sim); } }
  onChute(sim) { const f = this.has('NO_CHUTE'); if (f) { this.noChute = true; this.activate(f, sim); } return this.noChute; }
  onTouchdown(sim) { const f = this.has('TIRE_SOFT'); if (f && !f.on) { this.tyreSide = f.side; this.activate(f, sim); return true; } return false; }
  onBrake(sim) { const f = this.has('ASYM_BRAKE'); if (f && !f.on) { this.brakeSide = f.side; this.activate(f, sim); } }
}

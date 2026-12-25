// Everything that puffs, sprays, sparks or condenses around the orbiter.
//
//   const fx = createEffects({ quality });  scene.add(fx.group);
//   fx.update(viewState, dt, t, camera, env)  every frame, after the camera has its final place
//   fx.onEvent(ev, viewState)  sim events;  fx.reset()  on restart;  fx.setQuality(q);  fx.dispose()
//
// Emitters read the view state, not the events, so a replay smokes exactly as the flight did. Events only add what the state cannot tell
// (why a run ended). At most five draw calls: ground marks, mirage, tip vortices, body vapour, particles.
import * as THREE from 'three';
import { PHASE, CHUTE, EV } from '../shared/state.js';
import { clamp, smoothstep } from '../shared/math.js';
import { floodAt } from '../world/shade.js';
import { SITES } from '../world/sites.js';
import { ORBITER_ANCHORS as A } from './orbiter.js';
import { createParticles, createFxUniforms, acquirePuff, releasePuff, STYLE } from './effects-particles.js';
import { createBodyVapour, createTipTrails } from './effects-attached.js';
import { createMarks, createMirage } from './effects-ground.js';

export { createFreezeEffect } from './effects-freeze.js';

const EFFECTS_TUNE = {
  // particles alive at once, screens of overdraw before thinning starts
  limits: { low: [220, 1.8], medium: [420, 3], high: [760, 5], ultra: [1200, 8] },
  smoke: { burst: 20, perSlip: 210, slipFrom: 0.05, drag: 0.42, size: [0.45, 4.6], life: [1.5, 3.4], alpha: 0.78 }, // drag: share of the vehicle's speed the smoke starts with
  dust: { life: [13, 24], size: [1.5, 15], alpha: 0.62, share: 0.74, minGap: 1.3, rise: 4.6, from: 9, full: 62 },    // share of the pool a long roll-out may fill; m/s where it starts and is full
  wake: { below: 11, alpha: 0.16 },                    // the wings' own downwash lifting dust just before the wheels do
  sparks: { rate: 300, life: [0.35, 1.0], hot: [5.2, 1.75, 0.22] },
  chute: { puffs: 13 },
  apu: { hz: 1.15, below: 45, alpha: 0.5 },           // hydrazine units pulse; you see it once she is slow
  brakes: { after: 9, alpha: 0.13, glow: [2.6, 0.62, 0.07] }, // the glow is for night landings: carbon discs, dull red through the wheels
  humidity: { ksc: 1, wsh: 0.34, edw: 0.24 },
  vortex: { nz: [1.10, 1.50], qbar: [3500, 10000] }, sheet: { nz: [1.28, 1.95], qbar: [4500, 12000], rate: 130 },
  shock: { time: 1.15, least: 0.55 },                  // s; even dry air gets this much, it happens once per run
  heat: { edw: 1, wsh: 0.85, ksc: 0.7 },
};
const T = EFFECTS_TUNE, WHEELS = [A.mainWheelL, A.mainWheelR, A.noseWheel], XENON = [2.15, 2.5, 2.98], HEAD = 0.26;
// what the ground gives up when a wheel runs over it: linear albedo, how much of it
const DUST = { edw: [0.76, 0.625, 0.47, 1], wsh: [0.95, 0.93, 0.89, 1], ksc: [0.36, 0.33, 0.24, 0.42] };
const SMOKE = [0.80, 0.81, 0.84], WHITE = [0.93, 0.95, 0.97], RUBBER = [0.16, 0.15, 0.15], METAL = [0.45, 0.44, 0.44];
const num = (x, d = 0) => (x - x === 0 ? x : d);
/** Surfaces without pavement. */
const loose = (s) => s === 'lakebed' || s === 'sand' || s === 'grass' || s === 'trees';

export function createEffects({ quality = 'high' } = {}) {
  const group = new THREE.Group(); group.name = 'effects'; group.matrixAutoUpdate = false;
  const fx = createFxUniforms(); fx.uPuff.value = acquirePuff();
  const parts = createParticles(fx, { max: T.limits.ultra[0], cover: 4 }), vapour = createBodyVapour(fx), trails = createTipTrails(fx), marks = createMarks(512), mirage = createMirage(fx);
  group.add(marks.mesh, mirage.mesh, trails.mesh, vapour.mesh, parts.mesh);
  const rand = parts.rand, spawn = parts.spawn, between = (r) => r[0] + (r[1] - r[0]) * rand(), side = () => rand() * 2 - 1;

  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), v = new THREE.Vector3(), tipL = new THREE.Vector3(), tipR = new THREE.Vector3(), sunV = new THREE.Vector3(), at = new THREE.Vector3();
  const wheel = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], was = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], down = [false, false, false], owed = [0, 0, 0], gap = [0, 0, 0];
  let q = 'high', first = true, lastT = 0, lastMach = 0, lastChute = CHUTE.STOWED, shock = -1, shockAmp = 1, tip = 0, sheet = 0, sparkOwed = 0, tailOwed = 0, mistOwed = 0, wakeGap = 0, apuT = 0, brakeWarm = 0, brakeOwed = 0, crashed = false, blownSeen = 0, blownSide = 0, ground = 0, clock = 0, runway = null, bed = '', envSeen = null, site = 'ksc', dust = DUST.ksc, humid = 1, heat = 0, night = 0;

  function setQuality(k) { q = T.limits[k] ? k : 'high'; parts.setLimits(T.limits[q][0], T.limits[q][1]); if (q === 'low') mirage.mesh.visible = false; }
  setQuality(quality);

  function reset() {
    first = true; crashed = false; shock = -1; tip = sheet = sparkOwed = tailOwed = mistOwed = wakeGap = brakeWarm = brakeOwed = 0; blownSeen = 0; blownSide = 0; lastChute = CHUTE.STOWED; down[0] = down[1] = down[2] = false; owed.fill(0); gap.fill(0);
    parts.clear(); trails.clear(); marks.clear(); vapour.mesh.visible = false; mirage.mesh.visible = false;
  }

  /** Things that change only with the site or the hour. */
  function readEnv(env) {
    envSeen = env; site = DUST[env.siteId] ? env.siteId : 'ksc'; dust = DUST[site];
    const s = env.lightColor, a = env.ambientSky, g = env.ambientGround; if (s) fx.uSunC.value.set(s.r, s.g, s.b); if (a) fx.uSkyC.value.set(a.r, a.g, a.b); if (g) fx.uGndC.value.set(g.r, g.g, g.b);
    // Low cloud and poor visibility mean damp air: more vapour. Hot ground needs a high sun and no overcast.
    humid = clamp(T.humidity[site] * (1 + 0.35 * num(env.clouds?.cover)) * (0.8 + 0.4 * smoothstep(60000, 12000, num(env.visibility, 30000))), 0, 1.15);
    night = num(env.night); heat = T.heat[site] * smoothstep(0.42, 0.85, num(env.sunDir?.y)) * (1 - num(env.clouds?.deck)) * (1 - num(env.night));
    let r = runway; if (!r) { const list = SITES[site]?.runways; for (const k in list) if (Math.abs(list[k].headingTrue - num(env.heading, 99)) < 1e-6) r = list[k]; }
    bed = r && loose(r.surface) ? r.surface : r?.surface === 'gypsum' ? 'sand' : '';
    mirage.setRunway(0, -(r?.length ?? 4572) / 2, bed ? 1600 : (r?.width ?? 91) + 30, (r?.length ?? 4572) + 600);
  }

  /** The sim calls every strip 'runway'; on a dry lake the strip is only paint on dirt. */
  const surfaceOf = (vs) => { const s = vs.surface; return bed && (s === 'runway' || s === 'overrun' || s === 'shoulder') ? bed : s; };

  const place = (o, p) => o.set(p[0], p[1], p[2]).applyQuaternion(quat).add(pos);

  function tyreSmoke(i, k, slip, vs, n) {
    const S = T.smoke, a = was[i], b = wheel[i], nose = i === 2 ? 0.62 : 1, vx = num(vs.vel.x), vz = num(vs.vel.z);
    for (let j = 0; j < n; j++) {
      const f = rand(), c = S.drag * (0.35 + 0.9 * rand()), out = i === 0 ? -1 : i === 1 ? 1 : side(), s = between(S.life);
      spawn(STYLE.SMOKE, a.x + (b.x - a.x) * f + side() * 0.5 * nose, ground + 0.25 + 0.3 * rand(), a.z + (b.z - a.z) * f + side() * 0.4, vx * c + out * 2.6 * rand() + side() * 2.2, 1.2 + 4.2 * rand() * nose, vz * c + side() * 2.5,
        S.size[0] * nose * (0.7 + 0.6 * rand()), S.size[1] * nose * (0.6 + 0.7 * rand()), s, S.alpha * k * (0.6 + 0.4 * slip), SMOKE[0], SMOKE[1], SMOKE[2]);
    }
  }
  function dustPuff(x, y, z, vx, vz, k, scale, strength) {
    const D = T.dust, l = between(D.life) * (0.45 + 0.55 * k), warm = 0.93 + 0.12 * rand();
    spawn(STYLE.DUST, x + side() * 0.9, y + 0.4, z + side() * 1.2, vx * (0.10 + 0.22 * rand()) + side() * 3.0, D.rise * (0.35 + 1.1 * rand()) * k, vz * (0.10 + 0.22 * rand()) + side() * 2.4,
      D.size[0] * (0.8 + 0.7 * rand()), D.size[1] * scale * (0.5 + 0.75 * rand()), l, D.alpha * strength * (0.7 + 0.6 * rand()), dust[0] * warm, dust[1] * warm, dust[2] * warm);
  }
  function spark(x, y, z, vx, vy, vz, fan) {
    const h = T.sparks.hot, c = 0.35 + 0.5 * rand(), b = 0.5 + 0.9 * rand();
    spawn(STYLE.SPARK, x, y, z, vx * c + side() * fan, vy + rand() * fan * 0.75, vz * c + side() * fan * 0.6, 0.016 + 0.02 * rand(), 0, between(T.sparks.life), 1, h[0] * b, h[1] * b * (0.75 + 0.4 * rand()), h[2] * b);
  }
  function clod(x, z, vx, vz) { const d = 0.35 + 0.25 * rand(); spawn(STYLE.CLOD, x + side() * 0.6, ground + 0.15, z, vx * 0.45 + side() * 5, 3 + 7 * rand(), vz * 0.45 + side() * 4, 0.05 + 0.09 * rand(), 0, 0.8 + 0.8 * rand(), 1, dust[0] * d, dust[1] * d, dust[2] * d); }
  function chutePuff(vs) {
    at.set(0, 12.6, 12.0).applyQuaternion(quat).add(pos); v.set(0, 7, 24).applyQuaternion(quat); const vx = num(vs.vel.x), vz = num(vs.vel.z);
    for (let i = 0; i < T.chute.puffs; i++) { const c = 0.55 + 0.4 * rand(); spawn(STYLE.SMOKE, at.x + side() * 0.4, at.y + side() * 0.4, at.z + side() * 0.4, vx * c + v.x * rand() + side() * 3, v.y * rand() + side() * 2.5, vz * c + v.z * rand(), 0.4, 2.2 + 2.6 * rand(), 0.7 + 1.1 * rand(), 0.5, WHITE[0], WHITE[1], WHITE[2]); }
    for (let i = 0; i < 4; i++) spawn(STYLE.CLOD, at.x, at.y, at.z, vx * 0.9 + side() * 5, 4 + 6 * rand(), vz * 0.9 + 12 + side() * 5, 0.13, 0, 2.2, 1, METAL[0], METAL[1], METAL[2]); // the door and the sabot tumble away
  }

  /** The last thing before the picture freezes. No fireball: dust, spray or sparks, and only where something touched. */
  function impact(reason, vs) {
    if (crashed) return; crashed = true; const vx = num(vs.vel.x), vz = num(vs.vel.z), bx = -vx * HEAD, bz = -vz * HEAD, n = Math.round(T.limits[q][0] * 0.42), surf = surfaceOf(vs), hard = !loose(surf) && surf !== 'water';
    if (reason === 'OVERSTRESS' || reason === 'OVERSPEED' || reason === 'OUT_OF_BOUNDS' || num(vs.radAlt) > 25) return;
    if (reason === 'WATER' || surf === 'water') {
      for (let i = 0; i < n; i++) { const w = wheel[i % 3], c = rand(), out = (i & 1 ? 1 : -1) * (4 + 15 * rand()); if (i % 4) spawn(STYLE.SPRAY, w.x + bx + side() * 2.5, ground + 0.4, w.z + bz + side() * 5 + 3, vx * 0.55 * c + out, 5 + 17 * rand() * (1 - 0.4 * c), vz * 0.55 * c + side() * 4, 0.5, 2.2 + 3.4 * rand(), 1.5 + 1.4 * rand(), 0.62, WHITE[0], WHITE[1], WHITE[2]); else spawn(STYLE.CLOD, w.x + bx + side() * 2, ground + 0.4, w.z + bz + side() * 3, vx * 0.6 * c + out * 1.2, 7 + 14 * rand(), vz * 0.6 * c, 0.05 + 0.06 * rand(), 0, 1.8, 0.85, WHITE[0], WHITE[1], WHITE[2]); }
    } else if (!hard) { for (let i = 0; i < n; i++) { const w = wheel[i % 3]; if (i % 3) dustPuff(w.x + bx + side() * 5, ground + rand() * 2, w.z + bz + side() * 7, vx * 1.6, vz * 1.6, 1, 0.75, 1.25); else clod(w.x + bx + side() * 3, w.z + bz + side() * 5, vx, vz); } }
    else {
      const w = reason === 'NOSE_COLLAPSE' ? wheel[2] : reason === 'WING_STRIKE' ? (num(vs.roll) > 0 ? tipR : tipL) : reason === 'TAIL_STRIKE' ? place(at, A.flapTrailingEdge) : null;
      for (let i = 0; i < n; i++) { const p = w || wheel[i & 1]; if (i % 3) spark(p.x + bx * rand() + side() * (w ? 0.5 : 1.5), ground + 0.1, p.z + bz * rand() + side() * 1.5, vx, 1, vz, 7); else { const c = 0.25 + 0.5 * rand(); spawn(STYLE.SMOKE, p.x + bx + side(), ground + 0.4, p.z + bz + side() * 2, vx * c + side() * 4, 1 + 4 * rand(), vz * c + side() * 3, 0.6, 3.2 + 2.6 * rand(), 1.6 + rand(), 0.5, SMOKE[0], SMOKE[1], SMOKE[2]); } }
    }
    // The run is over this instant and the vehicle stands still from now on, so start the burst HEAD seconds back along its path and let it
    // catch up: the held picture shows it in full bloom, streaming from where it began.
    for (let i = 0; i < 9; i++) parts.step(HEAD / 9, num(vs.wind?.x), num(vs.wind?.z), ground, clock + i * 0.03);
  }

  function readPose(vs) {
    const p = vs.pos, o = vs.quat, sum = num(p.x, NaN) + num(p.y, NaN) + num(p.z, NaN) + num(o.x, NaN) + num(o.y, NaN) + num(o.z, NaN) + num(o.w, NaN); if (sum - sum !== 0) return false; // a bad state draws nothing new
    pos.set(p.x, p.y, p.z); quat.set(o.x, o.y, o.z, o.w); const l = quat.length(); if (l < 0.5) return false; quat.normalize();
    const ra = num(vs.radAlt, p.y); ground = ra > 0.05 ? p.y - ra : Math.abs(p.y) < 5 ? 0 : p.y; if (Math.abs(ground) < 0.6) ground = 0; // the sim reports 0 while the struts, or the belly, are pressed below their free height
    for (let i = 0; i < 3; i++) { was[i].copy(wheel[i]); place(wheel[i], WHEELS[i]); wheel[i].y = Math.max(ground, wheel[i].y); } place(tipL, A.wingTipL); place(tipR, A.wingTipR); return true;
  }

  function emit(vs, dt) {
    const gs = Math.max(0, num(vs.gs)), vx = num(vs.vel.x), vz = num(vs.vel.z), surf = surfaceOf(vs), soft = loose(surf), wet = surf === 'water', rolling = gs > 0.5, locked = num(vs.gearPos) > 0.98, uz = vz / Math.max(gs, 1), ux = vx / Math.max(gs, 1);
    const slip = clamp((gs - num(vs.wheelSpeed, gs)) / Math.max(gs, 20), 0, 1), D = T.dust, dustK = smoothstep(D.from, D.full, gs), budget = T.limits[q][0] * D.share;
    for (let i = 0; i < 3; i++) {
      const strut = num(i === 0 ? vs.strutL : i === 1 ? vs.strutR : vs.strutN), on = locked && strut > 0.003 && !crashed, w = wheel[i], hit = on && !down[i]; down[i] = on;
      let ink = 0;
      if (on && rolling && !soft && !wet) {
        const sl = i === 2 ? 0 : slip; // wheelSpeed is the mains'; the nose tyres spin up within the first puff
        if (hit && gs > 25) tyreSmoke(i, i === 2 ? 0.8 : 1, 1, vs, Math.round(T.smoke.burst * (i === 2 ? 0.6 : 1) * smoothstep(20, 90, gs)));
        if (sl > T.smoke.slipFrom && gs > 25) { owed[i] += T.smoke.perSlip * sl * dt; const n = Math.min(12, owed[i] | 0); owed[i] = Math.min(1, owed[i] - n); if (n > 0) tyreSmoke(i, 1, sl, vs, n); }
        ink = i === 2 ? 0 : sl > 0.04 ? 0.25 + 0.5 * sl : num(vs.brake) > 0.7 ? 0.10 : 0;
      }
      if (on && rolling && soft) {
        ink = surf === 'lakebed' ? 0.20 : 0.30; gap[i] -= gs * dt; const step = Math.max(D.minGap, gs * 17 / Math.max(1, budget) * 1.6) / Math.max(0.15, dustK);
        if (hit) for (let j = 0; j < 9; j++) dustPuff(w.x, ground, w.z, vx * 1.3, vz * 1.3, dustK, 0.8, dust[3]);
        let guard = 0; while (gap[i] <= 0 && guard++ < 6) { gap[i] += step * (0.7 + 0.6 * rand()); if (dustK > 0.02) { const f = rand(); dustPuff(was[i].x + (w.x - was[i].x) * f, ground, was[i].z + (w.z - was[i].z) * f, vx, vz, dustK, i === 2 ? 0.7 : 1, dust[3] * dustK); if (surf !== 'lakebed' && rand() < 0.6 && gs > 14) clod(w.x, w.z, vx, vz); } }
        if (gap[i] < 0) gap[i] = 0;
      }
      if (on && rolling && wet) for (let j = 0; j < 3; j++) spawn(STYLE.SPRAY, w.x + side(), ground + 0.2, w.z, vx * 0.5 + (i === 0 ? -1 : 1) * (3 + 9 * rand()), 4 + 9 * rand(), vz * 0.5, 0.4, 2.6, 1.3 + rand(), 0.5, WHITE[0], WHITE[1], WHITE[2]);
      marks.lay(i, w.x, ground + 0.015, w.z, ux, uz, i === 2 ? 0.42 : 0.62, ink, Math.max(1.5, gs * (soft ? 0.055 : 0.03)));
    }
    // --- a blown tyre rides on its rim
    const blown = num(vs.tireBlown); if (blown > blownSeen) { blownSide = num(vs.strutL) > num(vs.strutR) ? 0 : 1; const w = wheel[blownSide]; blownSeen = blown; for (let i = 0; i < 10; i++) spawn(STYLE.CLOD, w.x, ground + 0.4, w.z, vx * 0.7 + side() * 9, 3 + 9 * rand(), vz * 0.7 + side() * 8, 0.07 + 0.10 * rand(), 0, 1.6, 1, RUBBER[0], RUBBER[1], RUBBER[2]); tyreSmoke(blownSide, 1, 1, vs, 12); } else if (blown < blownSeen) blownSeen = blown;
    let rate = 0, x = 0, z = 0, span = 0.4;
    if (blown > 0 && down[blownSide] && !soft && gs > 8) { rate = T.sparks.rate * 0.55 * smoothstep(8, 60, gs); x = wheel[blownSide].x; z = wheel[blownSide].z; brakeOwed += dt * 9 * smoothstep(8, 50, gs); }
    // --- belly on the ground
    const belly = !locked && num(vs.radAlt, 9) < 0.2 && pos.y - ground < 0.5 && gs > 6; if (belly) { at.set(0, 0, 3).applyQuaternion(quat); rate = T.sparks.rate * (soft ? 0 : 1.6); x = pos.x + at.x; z = pos.z + at.z; span = 3.4; if (soft) { gap[0] = Math.max(-8, gap[0] - gs * dt); while (gap[0] <= 0) { gap[0] += 1.6; dustPuff(x + side() * 4, ground, z + side() * 6, vx, vz, 1, 0.9, 1); } } else brakeOwed += dt * 26; }
    if (rate > 0) { sparkOwed += rate * dt * (q === 'low' ? 0.5 : 1); const n = Math.min(24, sparkOwed | 0); sparkOwed = Math.min(1, sparkOwed - n); for (let i = 0; i < n; i++) spark(x + side() * span, ground + 0.06, z + side() * (0.3 + span * 1.6) - vz * dt * rand(), vx, 0.5, vz, 3 + span); }
    if (num(vs.scrape) > 0 && gs > 20 && locked && !crashed) { tailOwed += T.sparks.rate * vs.scrape * dt; const n = Math.min(16, tailOwed | 0); tailOwed = Math.min(1, tailOwed - n); place(at, A.flapTrailingEdge); for (let i = 0; i < n; i++) spark(at.x + side() * 2.6, ground + 0.08, at.z - vz * dt * rand(), vx, 0.5, vz, 4); }
    // --- downwash over loose ground just before touchdown: the wake arrives first
    const ra = num(vs.radAlt, 99); if (ra < T.wake.below && !down[0] && !down[1] && gs > 40 && soft && dust[3] > 0.6 && !crashed) { wakeGap -= gs * dt; if (wakeGap <= 0) { wakeGap = 5; const s = rand() < 0.5 ? tipL : tipR; spawn(STYLE.DUST, s.x + side() * 4, ground + 0.5, s.z + 26, side() * 4, 0.7, vz * 0.05, 2, 9 + 4 * rand(), 7 + 4 * rand(), T.wake.alpha * (1 - ra / T.wake.below), dust[0], dust[1], dust[2]); } }
    // --- drag chute mortar
    const ch = vs.chute; if (ch !== lastChute) { if (ch === CHUTE.REEFED && lastChute === CHUTE.STOWED) chutePuff(vs); lastChute = ch; }
    // --- hot brakes smoke a little once she is slow; the rim or the belly shares this emitter
    if (num(vs.brake) > 0.3 && gs > 10) brakeWarm = Math.min(1, brakeWarm + dt * 0.12); else if (gs < 1) brakeWarm = Math.max(0, brakeWarm - dt / T.brakes.after); if (brakeWarm > 0.05 && gs < 22) brakeOwed += dt * 3.2 * brakeWarm;
    if (brakeOwed >= 1) { const n = Math.min(4, brakeOwed | 0), hot = rate > 0; brakeOwed = Math.min(1, brakeOwed - n); for (let i = 0; i < n; i++) { const w = belly ? at.set(x + side() * 3, ground, z + side() * 5) : wheel[hot ? blownSide : i & 1 ? (rand() * 2) | 0 : (rand() * 2) | 0]; spawn(STYLE.STEAM, w.x + side() * 0.7, ground + 0.6, w.z + side() * 0.4, vx * 0.35, 0.8 + rand(), vz * 0.35, 0.3, hot ? 3.4 : 1.7, 1.6 + 1.4 * rand(), hot ? 0.34 : T.brakes.alpha * (0.4 + brakeWarm), SMOKE[0], SMOKE[1], SMOKE[2]); } }
    if (night > 0.3 && brakeWarm > 0.2 && locked) for (let i = 0; i < 2; i++) { const g = T.brakes.glow, k = night * (brakeWarm - 0.2) * (0.9 + 0.2 * rand()), w = wheel[i]; spawn(STYLE.SPARK, w.x + ux * 0.2, ground + 0.62, w.z + uz * 0.2, vx * 0.4, 0, vz * 0.4, 0.42, 0, dt * 2.4, 1, g[0] * k, g[1] * k, g[2] * k); }
    // --- auxiliary power units breathing at the root of the fin
    if (gs < T.apu.below && !crashed && (down[0] || vs.phase === PHASE.STOPPED)) { apuT += dt * T.apu.hz; if (apuT >= 1) { apuT %= 1; place(at, A.apuExhaust); const k = 1 - 0.6 * gs / T.apu.below; for (let i = 0; i < 4; i++) spawn(STYLE.STEAM, at.x + side() * 0.12, at.y + 0.15 * i, at.z + side() * 0.12, vx * 0.8 + side() * 0.4, 4.5 + 1.4 * i, vz * 0.8 + side() * 0.4, 0.2, 1.7 + 0.55 * i, 1.5 + 0.6 * rand(), T.apu.alpha * k, WHITE[0], WHITE[1], WHITE[2]); } }
  }

  /** Condensation: tip ropes and wing sheets with load factor, the collar at Mach 1. */
  function condense(vs, dt, wx, wz) {
    const alt = Math.max(0, num(vs.alt)), damp = humid * (1 - 0.8 * smoothstep(2500, 8500, alt)), nz = num(vs.nz, 1), qb = num(vs.qbar), air = num(vs.radAlt, 99) > 1.5 && !crashed ? 1 : 0;
    const wantTip = air * damp * smoothstep(T.vortex.nz[0], T.vortex.nz[1], nz) * smoothstep(T.vortex.qbar[0], T.vortex.qbar[1], qb), wantSheet = air * damp * smoothstep(T.sheet.nz[0], T.sheet.nz[1], nz) * smoothstep(T.sheet.qbar[0], T.sheet.qbar[1], qb);
    tip += (wantTip - tip) * Math.min(1, dt * (wantTip > tip ? 5 : 2.2)); sheet += (wantSheet - sheet) * Math.min(1, dt * (wantSheet > sheet ? 6 : 3)); if (tip < 0.004) tip = 0; if (sheet < 0.004) sheet = 0;
    if (sheet > 0.03) { // wisps that form over the wing and tear off behind it
      mistOwed += sheet * T.sheet.rate * dt; const n = Math.min(6, mistOwed | 0), vx = num(vs.vel.x), vy = num(vs.vel.y), vz = num(vs.vel.z); mistOwed -= n;
      for (let i = 0; i < n; i++) { const y = 3.6 + 6.6 * rand(), s = rand() < 0.5 ? -1 : 1; at.set(s * y, 4.7 + 1.1 * rand() - 0.05 * y, -3 + 0.45 * y + 7 * rand()).applyQuaternion(quat).add(pos); spawn(STYLE.STEAM, at.x, at.y, at.z, vx, vy, vz, 0.7, 2.0 + 0.8 * rand(), 0.22 + 0.16 * rand(), 0.55 * Math.min(1, sheet), WHITE[0], WHITE[1], WHITE[2]); }
    }
    const m = num(vs.mach); if (!first && (lastMach >= 1) !== (m >= 1) && Math.abs(m - lastMach) < 0.1 && shock < 0) { shock = 0; shockAmp = clamp(T.shock.least + 0.5 * humid, 0, 1); } lastMach = m;
    let s = 0, z = 0; if (shock >= 0) { shock += dt / T.shock.time; if (shock >= 1) shock = -1; else { s = smoothstep(0, 0.10, shock) * (1 - smoothstep(0.42, 1, shock)) * shockAmp * (0.86 + 0.14 * Math.sin(clock * 47)); z = 2.5 * shock; } }
    vapour.update(pos, quat, s, sheet, z); trails.update(tipL, tipR, tip, num(vs.tas) * dt, dt, wx, wz);
  }

  const api = {
    group, reset, setQuality,
    /** Optional: the runway of the current site (length, width), for the mirage. Without it the site and heading of env decide. */
    setRunway(r) { runway = r || null; envSeen = null; },
    update(vs, dt = 0, t = 0, camera = null, env = null) {
      dt = clamp(num(dt), 0, 0.1); clock = num(t) % 3600; fx.uTime.value = clock; if (env && env !== envSeen) readEnv(env); if (!vs || !readPose(vs)) return;
      const now = num(vs.t); if (!first && (now < lastT - 0.02 || now > lastT + 2)) reset(); lastT = now;   // restart or a jump in the replay: no smoke from another life
      const wx = num(vs.wind?.x), wz = num(vs.wind?.z);
      if (first) { for (let i = 0; i < 3; i++) { was[i].copy(wheel[i]); down[i] = num(i === 0 ? vs.strutL : i === 1 ? vs.strutR : vs.strutN) > 0.003; } blownSeen = num(vs.tireBlown); lastChute = vs.chute; lastMach = num(vs.mach); crashed = vs.phase === PHASE.CRASHED; }
      if (dt > 0) { if (!crashed && !first) emit(vs, dt); condense(vs, dt, wx, wz); parts.step(dt, wx, wz, ground, clock); }
      first = false; if (vs.phase === PHASE.CRASHED && !crashed) impact('', vs);
      fx.uGroundY.value = ground; const fl = floodAt(pos.x, 3, pos.z); fx.uFloodC.value.set(XENON[0] * fl, XENON[1] * fl, XENON[2] * fl);
      if (!camera) return; camera.updateMatrixWorld(); const l = env?.lightDir || env?.sunDir; if (l) sunV.set(l.x, l.y, l.z).normalize().transformDirection(camera.matrixWorldInverse); fx.uSunV.value.copy(sunV);
      if (q !== 'low' && env) mirage.update(heat, camera.matrixWorld.elements[13], ground); parts.write(camera);
    },
    onEvent(ev, vs) { if (ev && ev.type === EV.CRASH && vs && readPose(vs)) impact(ev.data?.reason || '', vs); },
    get stats() { return { particles: parts.alive, max: parts.max, coverage: parts.coverage, tip, sheet, shock }; },
    dispose() { parts.dispose(); vapour.dispose(); trails.dispose(); marks.dispose(); mirage.dispose(); releasePuff(); group.removeFromParent(); group.clear(); },
  };
  return api;
}

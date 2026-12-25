// The orbiter as the rest of the game sees it: createOrbiter() -> { group, eye, update, setGhost, setLod, dispose, ... }.
//
//   orbiter-shape.js     tables and curves (no three)          orbiter-material.js  shader paint, lettering, ghost
//   orbiter-mesh.js      triangles, parts, levels of detail    orbiter-shadow.js    shadow on the ground
//   orbiter-chute.js     drag chute
//
// Draw calls: 1 for the whole airframe, 1 for the ground shadow, 3 more while the chute is out (canopy, lines, shadow). Ghost: 2.
import * as THREE from 'three';
import { CHUTE, PHASE } from '../shared/state.js';
import { clamp, smoothstep } from '../shared/math.js';
import { floodAt, shadeUniforms } from '../world/shade.js';
import { buildOrbiterGeometry, LOD_COUNT, NOSE_CONTACT_H, PART as P, PART_COUNT, toBody } from './orbiter-mesh.js';
import { createHullUniforms, createHullMaterial, createGhostMaterials } from './orbiter-material.js';
import { createShadow } from './orbiter-shadow.js';
import { createChute } from './orbiter-chute.js';
import * as S from './orbiter-shape.js';

export const ORBITER_TUNE = {
  elevonUp: 24, elevonDown: 15, aileron: 13,      // deg
  flapUp: 11.7, flapDown: 22.5,
  brakeOpen: 43.6, rudder: 22,                    // deg per half panel / rudder travel
  noseSteer: 9,
  surfaceTau: 0.045,                              // s, actuator smoothing so 0/1 inputs never snap
  lodPx: [150, 34],                               // on-screen radius in pixels below which the next level takes over
  doorMain: 95, doorNose: 82,
  // At night the lamps alone leave every side that faces a camera black. What fills it in, scaled by the xenon wash where she is; colours linear.
  night: {
    xenon: [2.15, 2.50, 2.98],                    // the colour the runway is lit with, see world/shade.js
    concrete: [0.62, 0.51, 0.38], full: 45, gone: 130, // light coming back up from the pavement: its colour, the height (m) where it starts to go and where it is gone
    side: 0.30, out: 0.95, up: 0.30,              // the lamps as wide sources: share of the wash from each, pulled this far outboard and up so that the flanks catch it
    // ... and at wheels stop two of the convoy's floodlights come up: one by the crew hatch, one behind the starboard wing. Body frame, m: right, up, aft.
    fade: 2, still: 0.5, reach: 20,               // s, m/s, m
    key: [-25, 9, -24], keyCol: [2.9, 2.45, 1.8], fill: [24, 11, 14], fillCol: [1.9, 2.0, 2.15], below: [0.17, 0.155, 0.13], rim: [0.075, 0.088, 0.105],
  },
};
const T = ORBITER_TUNE, RAD = Math.PI / 180, G = S.GEAR_DIMS;

// Geometry is identical for every orbiter: share it, and free it when the last one goes.
const geo = new Array(LOD_COUNT).fill(null); let users = 0;
const geometry = (l) => geo[l] || (geo[l] = buildOrbiterGeometry(l));

/** Writes a rotation by `ang` about the axis (ux,uy,uz) through (px,py,pz), then a shift, into row triple `part`. */
function pose(m, part, px, py, pz, ux, uy, uz, ang, tx = 0, ty = 0, tz = 0) {
  const c = Math.cos(ang), s = Math.sin(ang), k = 1 - c, o = part * 12;
  const a = c + ux * ux * k, b = ux * uy * k - uz * s, d = ux * uz * k + uy * s, e = uy * ux * k + uz * s, f = c + uy * uy * k, g = uy * uz * k - ux * s, h = uz * ux * k - uy * s, i = uz * uy * k + ux * s, j = c + uz * uz * k;
  m[o] = a; m[o + 1] = b; m[o + 2] = d; m[o + 3] = px - (a * px + b * py + d * pz) + tx;
  m[o + 4] = e; m[o + 5] = f; m[o + 6] = g; m[o + 7] = py - (e * px + f * py + g * pz) + ty;
  m[o + 8] = h; m[o + 9] = i; m[o + 10] = j; m[o + 11] = pz - (h * px + i * py + j * pz) + tz;
}
function hide(m, part) { m.fill(0, part * 12, part * 12 + 12); }
/** a = a * b for affine row triples: part b happens inside part a. */
const _t = new Float64Array(12);
function under(m, a, b) {
  const A = a * 12, B = b * 12;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) _t[r * 4 + c] = m[A + r * 4] * m[B + c] + m[A + r * 4 + 1] * m[B + 4 + c] + m[A + r * 4 + 2] * m[B + 8 + c] + (c === 3 ? m[A + r * 4 + 3] : 0);
  for (let i = 0; i < 12; i++) m[B + i] = _t[i];
}
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

/**
 * name     lettering on the cabin and the starboard wing
 * quality  'low' | 'medium' | 'high' | 'ultra'
 * chute    vehicle has a drag chute (from 1992)
 * ghost    start as a hologram; such an instance never builds a shadow or a chute
 */
export function createOrbiter({ name = 'Discovery', quality = 'high', chute = true, ghost = false } = {}) {
  users++;
  const group = new THREE.Group(); group.name = 'orbiter';
  const U = createHullUniforms(name), parts = U.uPart.value;
  let hull = null, holo = null, holoSkin = null, isGhost = false; // materials are made when first needed
  const hullMaterial = () => (hull || (hull = createHullMaterial(name, U))).material;
  const body = new THREE.Mesh(geometry(1), ghost ? undefined : hullMaterial()); body.name = 'orbiter-hull'; group.add(body);
  const shadow = ghost ? null : createShadow(); if (shadow) group.add(shadow.mesh);
  const canopy = chute && !ghost ? createChute() : null; if (canopy) group.add(canopy.root);

  const floor = quality === 'low' ? 1 : 0, bias = quality === 'medium' ? 1.7 : quality === 'ultra' ? 0.7 : 1;
  const eye = new THREE.Object3D(); eye.name = 'commander-eye'; toBody(S.EYE.y, S.EYE.h, S.EYE.s, eye.position); group.add(eye);

  if (!ghost) for (let l = floor; l < LOD_COUNT; l++) geometry(l); // build every level now, not in the middle of an approach

  // --- hinges in the body frame
  const v = (y, h, s) => toBody(y, h, s);
  const elevon = [P.EL_LI, P.EL_LO, P.EL_RI, P.EL_RO].map((part, i) => {
    const sd = i < 2 ? -1 : 1, e = S.ELEVONS[i % 2], mid = (y) => (S.wingH(y, S.HINGE_S, true) + S.wingH(y, S.HINGE_S, false)) / 2;
    const a = v(sd * e.h0, mid(e.h0), S.HINGE_S), b = v(sd * e.h1, mid(e.h1), S.HINGE_S), u = b.clone().sub(a).normalize().multiplyScalar(sd);
    return { part, sd, a, u };
  });
  const R = S.RUDDER, rudder = [-1, 1].map((sd) => { const a = v(sd * (S.finHalf(R.a[1]) * 0.9), R.a[1], R.a[0] + 0.02), b = v(sd * (S.finHalf(R.c[1]) * 0.9), R.c[1], R.c[0] + 0.02); return { part: sd < 0 ? P.RUD_L : P.RUD_R, sd, a, u: b.clone().sub(a).normalize() }; });
  const flapAt = v(0, 3.08, 32.72);
  const legs = [-1, 1].map((sd) => ({ sd, leg: sd < 0 ? P.LEG_L : P.LEG_R, pis: sd < 0 ? P.PIS_L : P.PIS_R, wh: sd < 0 ? P.WH_L : P.WH_R, door: sd < 0 ? P.DOOR_L : P.DOOR_R, nd: sd < 0 ? P.NDOOR_L : P.NDOOR_R,
    piv: v(sd * G.track / 2, G.mainPivot.h, G.mainPivot.s), hub: v(sd * G.track / 2, G.mainRadius - S.REF.h, S.REF.s) }));
  const nosePiv = v(0, G.nosePivot.h, G.nosePivot.s), noseHub = v(0, NOSE_CONTACT_H + G.noseRadius, G.noseS);
  const W = S.WELL_MAIN, doorH0 = v(W.y1, S.wingH(W.y1, W.s0, false), W.s0), doorH1 = v(W.y1, S.wingH(W.y1, W.s1, false), W.s1), doorU = doorH1.clone().sub(doorH0).normalize();
  const N = S.WELL_NOSE, nd0 = v(N.y1, S.botH(N.s0, N.y1), N.s0), nd1 = v(N.y1, S.botH(N.s1, N.y1), N.s1), ndU = nd1.clone().sub(nd0).normalize();
  const attach = v(0, S.CHUTE_ATTACH.h, S.CHUTE_ATTACH.s);
  for (let i = 0; i < PART_COUNT; i++) pose(parts, i, 0, 0, 0, 0, 1, 0, 0);

  // --- animation state
  let convoy = 0; // 0..1, how far the floodlights have come up
  const cur = { ele: 0, ail: 0, rud: 0, sb: 0, flap: 0, gear: 0, l: 0, r: 0, n: 0, steer: 0 }; let spinM = 0, spinN = 0, first = true, bodyVisible = true;
  let forced = -1, want = 1, lodNow = 1;
  const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), L = new THREE.Vector3(0.4, 0.8, 0.45).normalize(), Lb = new THREE.Vector3(), L1 = new THREE.Vector3(), at = new THREE.Vector3(), air = new THREE.Vector3(), gv = new THREE.Vector3();

  // Pick the level of detail from how big the orbiter is on screen; applied at the next update so a frame never changes midway.
  const size = new THREE.Vector2(), port = new THREE.Vector4();
  body.onBeforeRender = (renderer, scene, camera) => {
    if (!camera.isPerspectiveCamera) { want = 0; return; }
    renderer.getDrawingBufferSize(size); size.y = Math.min(size.y, renderer.getCurrentViewport(port).w);   // on a phone the world may have only a part of the canvas
    const e = camera.matrixWorld.elements, p = group.matrixWorld.elements, d = Math.max(1, Math.hypot(e[12] - p[12], e[13] - p[13], e[14] - p[14]) - 12);
    const px = 18 / (d * Math.tan(camera.fov * Math.PI / 360)) * size.y * 0.5 / bias, hyst = 1.12;
    want = px > T.lodPx[0] * (lodNow === 0 ? 1 / hyst : hyst) ? 0 : px > T.lodPx[1] * (lodNow <= 1 ? 1 / hyst : hyst) ? 1 : 2;
  };
  function applyLod() {
    const l = Math.min(LOD_COUNT - 1, Math.max(floor, forced >= 0 ? forced : isGhost ? Math.max(1, want) : want));
    if (l !== lodNow || first) { lodNow = l; const g = geometry(l); body.geometry = g; if (holoSkin) holoSkin.geometry = g; }
  }

  function animate(vs, dt) {
    const k = first ? 1 : 1 - Math.exp(-dt / T.surfaceTau);
    cur.ele += (clamp(num(vs.elevon), -1, 1) - cur.ele) * k; cur.ail += (clamp(num(vs.aileron), -1, 1) - cur.ail) * k; cur.rud += (clamp(num(vs.rudder), -1, 1) - cur.rud) * k;
    cur.sb += (clamp(num(vs.speedbrake), 0, 1) - cur.sb) * k; cur.flap += (clamp(num(vs.bodyFlap), -1, 1) - cur.flap) * k; cur.gear = clamp(num(vs.gearPos), 0, 1);
    cur.l += (clamp(num(vs.strutL), 0, 1) - cur.l) * (first ? 1 : Math.min(1, dt * 40)); cur.r += (clamp(num(vs.strutR), 0, 1) - cur.r) * (first ? 1 : Math.min(1, dt * 40)); cur.n += (clamp(num(vs.strutN), 0, 1) - cur.n) * (first ? 1 : Math.min(1, dt * 40));

    for (const e of elevon) { // trailing edge up = negative turn about +x
      const x = cur.ele + e.sd * cur.ail * (T.aileron / T.elevonUp), deg = x > 0 ? x * T.elevonUp : x * T.elevonDown;
      pose(parts, e.part, e.a.x, e.a.y, e.a.z, e.u.x, e.u.y, e.u.z, -clamp(deg, -20, 35) * RAD);
    }
    pose(parts, P.FLAP, 0, flapAt.y, flapAt.z, 1, 0, 0, -(cur.flap > 0 ? cur.flap * T.flapUp : cur.flap * T.flapDown) * RAD);
    for (const r of rudder) pose(parts, r.part, r.a.x, r.a.y, r.a.z, r.u.x, r.u.y, r.u.z, (r.sd * cur.sb * T.brakeOpen + cur.rud * T.rudder) * RAD);

    const g = cur.gear, doors = smoothstep(0, 0.28, g), fall = clamp((g - 0.16) / 0.74, 0, 1), ext = fall * fall * (3 - 2 * fall), up = g < 0.002;
    const sp = num(vs.wheelSpeed), nsp = vs.wowNose ? Math.abs(num(vs.gs)) : sp * 0.6;
    spinM = (spinM - sp / G.mainRadius * dt) % (Math.PI * 2); spinN = (spinN - nsp / G.noseRadius * dt) % (Math.PI * 2);
    U.uSpinBlur.value = smoothstep(9, 32, Math.max(sp, nsp * 0.8));
    cur.steer += ((vs.wowNose ? clamp(num(vs.rudder), -1, 1) * smoothstep(70, 15, num(vs.gs)) : 0) - cur.steer) * Math.min(1, dt * 5);
    for (const l of legs) {
      if (up) { hide(parts, l.leg); hide(parts, l.pis); hide(parts, l.wh); } else {
        const c = l.sd < 0 ? cur.l : cur.r;
        pose(parts, l.leg, l.piv.x, l.piv.y, l.piv.z, 1, 0, 0, (1 - ext) * 90 * RAD);
        pose(parts, l.pis, 0, 0, 0, 1, 0, 0, 0, 0, c * G.strokeMain, 0); pose(parts, l.wh, l.hub.x, l.hub.y, l.hub.z, 1, 0, 0, spinM, 0, c * G.strokeMain, 0);
        under(parts, l.leg, l.pis); under(parts, l.leg, l.wh);
      }
      pose(parts, l.door, l.sd * doorH0.x, doorH0.y, doorH0.z, l.sd * doorU.x, doorU.y, doorU.z, l.sd * doors * T.doorMain * RAD);
      pose(parts, l.nd, l.sd * nd0.x, nd0.y, nd0.z, l.sd * ndU.x, ndU.y, ndU.z, l.sd * doors * T.doorNose * RAD);
    }
    if (up) { hide(parts, P.LEG_N); hide(parts, P.PIS_N); hide(parts, P.WH_N); hide(parts, P.WELL_M); hide(parts, P.WELL_N); } else {
      pose(parts, P.LEG_N, 0, nosePiv.y, nosePiv.z, 1, 0, 0, (1 - ext) * 90 * RAD);
      pose(parts, P.WH_N, 0, noseHub.y, noseHub.z, 1, 0, 0, spinN); pose(parts, P.PIS_N, 0, noseHub.y, noseHub.z, 0, 1, 0, -cur.steer * T.noseSteer * RAD, 0, cur.n * G.strokeNose, 0);
      under(parts, P.PIS_N, P.WH_N); under(parts, P.LEG_N, P.PIS_N); under(parts, P.LEG_N, P.WH_N);
      pose(parts, P.WELL_M, 0, 0, 0, 1, 0, 0, 0); pose(parts, P.WELL_N, 0, 0, 0, 1, 0, 0, 0);
    }
    if (vs.chute === CHUTE.STOWED || vs.chute === CHUTE.FAILED || !canopy) pose(parts, P.CDOOR, 0, 0, 0, 1, 0, 0, 0); else hide(parts, P.CDOOR);
  }

  /** Direction (world) and strength of the two xenon trailers behind the threshold; zero by day. */
  function lampLight(p) {
    const lamps = U.uLamp.value, x = shadeUniforms.uXenon.value, total = x.w > 0 ? floodAt(p.x, p.y + 5, p.z) : 0;
    if (total < 0.002) { lamps[0].w = lamps[1].w = 0; return 0; }
    const dz = Math.max(1, x.z - p.z), a = (p.x - x.x) / dz, b = (p.x - x.y) / dz, wa = Math.exp(-a * a * 9), wb = Math.exp(-b * b * 9), k = total / Math.max(1e-6, wa + wb);
    lamps[0].set(x.x - p.x, 5 - p.y, dz, 0).normalize(); lamps[0].w = wa * k;
    lamps[1].set(x.y - p.x, 5 - p.y, dz, 0).normalize(); lamps[1].w = wb * k;
    return total;
  }

  /** Everything else that lights her at night: concrete below, lamps as wide sources, convoy at wheels stop. All off by day, and then the shader skips it. */
  function nightLight(vs, gy, night, dt) {
    const p = group.position, x = shadeUniforms.uXenon.value, N = T.night, dark = smoothstep(0.35, 0.8, night), up = U.uBounce.value, at = U.uFillAt.value, col = U.uFillCol.value;
    convoy = dark > 0 && vs.wowMain && num(vs.gs, 99) < N.still && vs.phase !== PHASE.CRASHED ? Math.min(1, convoy + dt / N.fade) : 0;
    const wash = x.w > 0 ? floodAt(p.x, gy + 3, p.z) * (1 - smoothstep(N.full, N.gone, p.y - gy)) : 0, k = smoothstep(0, 1, convoy) * dark;
    U.uDark.value = wash > 0.002 || k > 0 ? 1 : 0; if (!U.uDark.value) return;
    up.set(N.xenon[0] * N.concrete[0] * wash + N.below[0] * k, N.xenon[1] * N.concrete[1] * wash + N.below[1] * k, N.xenon[2] * N.concrete[2] * wash + N.below[2] * k);
    U.uGroundRad.value.addScaledVector(up, 1 / Math.PI); // panes and glossy tiles mirror the lit concrete
    for (let i = 0; i < 2; i++) {
      L1.set((i ? x.y : x.x) - p.x, 0, Math.max(1, x.z - p.z)).normalize(); L1.x += (i ? 1 : -1) * N.out; L1.y = N.up; L1.multiplyScalar(2000).add(p); at[i].set(L1.x, L1.y, L1.z, 0); col[i].fromArray(N.xenon).multiplyScalar(wash * N.side);
      L1.fromArray(i ? N.fill : N.key).applyQuaternion(q).add(p); at[i + 2].set(L1.x, L1.y, L1.z, 1 / (N.reach * N.reach)); col[i + 2].fromArray(i ? N.fillCol : N.keyCol).multiplyScalar(k);
    }
    U.uRim.value.fromArray(N.rim).multiplyScalar(k);
  }

  function update(vs, dt = 0, t = 0, env = null) {
    dt = clamp(num(dt), 0, 0.1);
    const p = vs.pos, o = vs.quat;
    if (Number.isFinite(p.x + p.y + p.z)) group.position.set(p.x, p.y, p.z);
    if (Number.isFinite(o.x + o.y + o.z + o.w)) q.set(o.x, o.y, o.z, o.w).normalize();
    group.quaternion.copy(q); group.updateMatrixWorld(); qi.copy(q).invert();
    if (first && canopy) canopy.reset();
    applyLod(); animate(vs, dt); first = false;
    const ld = env?.lightDir || env?.sunDir; if (ld) L.set(ld.x, ld.y, ld.z).normalize();
    Lb.copy(L).applyQuaternion(qi); U.uSunB.value.copy(Lb);
    // Ground height straight below, from the sim's radar altitude (0 on the flat field).
    let gy = num(p.y) - num(vs.radAlt, num(p.y)); if (Math.abs(gy) < 0.6 || !Number.isFinite(gy) || (num(vs.radAlt, 1) <= 0.05 && Math.abs(p.y) < 5)) gy = 0; // on her belly the origin is 2.7 m under the runway and the altimeter says 0
    if (env) {
      const g = env.air?.groundColor, a = env.ambientGround;
      if (g) U.uGroundRad.value.set(g[0], g[1], g[2]); else if (a) U.uGroundRad.value.set(a.r, a.g, a.b).multiplyScalar(0.32);
      if (env.zenithColor) U.uSkyRad.value.set(env.zenithColor.r, env.zenithColor.g, env.zenithColor.b);
      U.uNightGlow.value = num(env.night); if (!isGhost) nightLight(vs, gy, num(env.night), dt);
    }
    const flood = lampLight(group.position);
    U.uNear.value = 1 - smoothstep(1, 16, p.y - gy);
    if (holo) holo.uniforms.uTime.value = t % 1000;
    if (shadow && !isGhost) shadow.update(group.position, gy, qi, L, env, cur.gear, cur.sb, flood);
    if (canopy && !isGhost) {
      at.copy(attach).applyQuaternion(q).add(group.position); gv.set(num(vs.vel.x), num(vs.vel.y), num(vs.vel.z)); air.set(gv.x - num(vs.wind?.x), gv.y - num(vs.wind?.y), gv.z - num(vs.wind?.z));
      canopy.update(vs.chute === CHUTE.REEFED || vs.chute === CHUTE.FULL, vs.chute === CHUTE.JETTISONED, num(vs.chutePos), at, air, gv, gy, dt, env, L, shadow);
    }
  }

  function setGhost(on) {
    on = !!on; if (on === isGhost) return; isGhost = on;
    if (on && !holo) { holo = createGhostMaterials(U); holoSkin = new THREE.Mesh(body.geometry, holo.skin); holoSkin.name = 'orbiter-ghost'; holoSkin.renderOrder = 21; group.add(holoSkin); }
    body.material = on ? holo.depth : hullMaterial(); body.renderOrder = on ? 20 : 0; if (holoSkin) holoSkin.visible = on && bodyVisible;
    if (shadow) shadow.mesh.visible = false; if (canopy) { canopy.reset(); }
    first = true;
  }
  const api = {
    group, eye, update, setGhost,
    /** Force a level of detail (0 best .. 2), or -1 for automatic by size on screen (default). */
    setLod(n) { forced = Number.isFinite(n) ? n : -1; },
    get lod() { return lodNow; },
    /** Cockpit view: hide the airframe but keep its shadow and chute in the world. */
    setBodyVisible(on) { bodyVisible = !!on; body.visible = on; if (holoSkin) holoSkin.visible = on && isGhost; },
    /** Ghost tint and overall opacity (fade it out when it overlaps the player). */
    setGhostStyle({ color, opacity } = {}) { if (!holo) return; if (color !== undefined) holo.uniforms.uColor.value.set(color); if (opacity !== undefined) holo.uniforms.uAlpha.value = opacity; },
    /** Call on restart so nothing carries over from the last run. */
    /** The convoy's lamps all the way up at once, for a picture of what it will be. They go out again by themselves when she is not standing there at night. */
    lampsUp() { convoy = 1; },
    reset() { first = true; spinM = spinN = convoy = 0; if (canopy) canopy.reset(); },
    dispose() {
      group.removeFromParent(); hull?.dispose(); holo?.dispose(); shadow?.dispose(); canopy?.dispose();
      if (--users <= 0) { users = 0; for (let i = 0; i < LOD_COUNT; i++) { geo[i]?.dispose(); geo[i] = null; } }
    },
  };
  if (ghost) setGhost(true);
  return api;
}

/** Body-frame anchors other modules may want (effects, cameras). Metres; x right, y up, z aft; origin at state.pos. */
export const ORBITER_ANCHORS = Object.freeze({
  mainWheelL: [-G.track / 2, 0, 0], mainWheelR: [G.track / 2, 0, 0], noseWheel: [0, NOSE_CONTACT_H + S.REF.h, G.noseS - S.REF.s],
  wingTipL: [-11.9, 3.86, 29.5 - S.REF.s], wingTipR: [11.9, 3.86, 29.5 - S.REF.s], nose: [0, 4.67, -S.REF.s],
  apuExhaust: [0.62, 9.6, 30.2 - S.REF.s], flapTrailingEdge: [0, 3.4, 34.7 - S.REF.s], eye: [S.EYE.y, S.EYE.h + S.REF.h, S.EYE.s - S.REF.s],
});

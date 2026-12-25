// The flight deck: createCockpit() -> { scene, camera, update, ... }.
//
//   cockpit-layout.js    eye, framing, the six windows as geometry      cockpit-shaders.js   light through windows, deck material
//   cockpit-interior.js  everything solid, one buffer                   cockpit-light.js     env + state -> light uniforms
//   cockpit-atlas.js     everything printed                             cockpit-displays.js  live screens
//   cockpit-glass.js     panes and HUD combiner                         cockpit-mascot.js    Gus
//   cockpit-head.js      how the commander's head moves
//
// Draw it as a second pass: clear depth, render(cockpit.scene, cockpit.camera). The scene is in body axes with the origin at the
// nominal eye. The world camera must sit at COCKPIT_EYE in the orbiter's frame with the same pitch, field of view and head offset;
// cockpit.applyTo(worldCamera, viewState) after update() does all of that. 4 draw calls, 5 with the sun ahead.
// Before the world, render(cockpit.depthScene, cockpit.camera) into the cleared buffer: it draws nothing but claims the pixels behind which
// the world need not be shaded (a third of the picture). Then the world, clear depth, and the cockpit as above. 1 more draw call.
// Between the two, drawing is confined to the rectangle round the panes, for the chips that shade first and look at the depth afterwards.
import * as THREE from 'three';
import { clamp, damp } from '../shared/math.js';
import { CHUTE, GEAR } from '../shared/state.js';
import { LAYOUT, WINDOWS, frame } from './cockpit-layout.js';
import { buildInterior, LAMP } from './cockpit-interior.js';
import { createAtlas, createDetail } from './cockpit-atlas.js';
import { createLightUniforms, createDeckMaterial, createDeckMask } from './cockpit-shaders.js';
import { createDeckLight } from './cockpit-light.js';
import { createDisplays } from './cockpit-displays.js';
import { createGlass } from './cockpit-glass.js';
import { createMascot } from './cockpit-mascot.js';
import { createHead, headOffset } from './cockpit-head.js';

/** Nominal eye in the orbiter's body frame (m, origin at state.pos). */
export const COCKPIT_EYE = Object.freeze([...LAYOUT.eye]);

const WHITE = [0.95, 0.95, 0.88], GREEN = [0.20, 1.0, 0.38], AMBER = [1.0, 0.52, 0.06], RED = [1.0, 0.07, 0.03], BLUE = [0.45, 0.72, 1.0];
const num = (x, d = 0) => (Number.isFinite(x) ? x : d);

const PANES = WINDOWS.map((w) => w.outer2.map((p) => w.at(p, -w.depth))), SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], _m = new THREE.Matrix4(), _v = new THREE.Vector4(); let _a = new Float64Array(30), _b = new Float64Array(30);
/** The smallest rectangle of the picture with everything in it that can be seen of the panes: [left, bottom, right, top] from -1 to 1, left > right without any. */
export function paneBounds(camera, out = [0, 0, 0, 0]) {
  const e = _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements; out[0] = out[1] = 1; out[2] = out[3] = -1;
  for (const q of PANES) {
    let n = 4; for (let i = 0; i < 4; i++) { const p = q[i], o = i * 3; _a[o] = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]; _a[o + 1] = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]; _a[o + 2] = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15]; }
    for (const [sx, sy] of SIDES) { // cut off what is beyond one edge of the picture after the other
      let m = 0; for (let i = 0; i < n; i++) {
        const a = i * 3, b = (i + 1) % n * 3, da = _a[a + 2] + sx * _a[a] + sy * _a[a + 1], db = _a[b + 2] + sx * _a[b] + sy * _a[b + 1]; if (da >= 0) { _b[m++] = _a[a]; _b[m++] = _a[a + 1]; _b[m++] = _a[a + 2]; }
        if (da >= 0 !== db >= 0) { const t = da / (da - db); for (let k = 0; k < 3; k++) _b[m++] = _a[a + k] + (_a[b + k] - _a[a + k]) * t; }
      }
      const s = _a; _a = _b; _b = s; n = m / 3;
    }
    for (let i = 0; i < n; i++) { const w = Math.max(1e-6, _a[i * 3 + 2]), x = _a[i * 3] / w, y = _a[i * 3 + 1] / w; out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], y); out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], y); }
  }
  return out;
}

/**
 * quality  'low' | 'medium' | 'high' | 'ultra'    name   orbiter name printed on the card
 * chute    this vehicle has a drag chute          reducedMotion   true, false or 0..1
 */
export function createCockpit({ quality = 'high', chute = true, name = '', reducedMotion = false } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 8); scene.name = 'cockpit'; camera.rotation.order = 'YXZ'; scene.matrixWorldAutoUpdate = false;
  const low = quality === 'low', light = createLightUniforms(), detail = createDetail({ anisotropy: low ? 1 : 4 }), atlas = createAtlas({ scale: low ? 0.75 : 1, chute, name, anisotropy: low ? 2 : 8 }); light.uDetail.value = detail;
  const room = buildInterior(), deckMat = createDeckMaterial(light, atlas, LAYOUT, quality), deck = new THREE.Mesh(room.geometry, deckMat); deck.frustumCulled = false; deck.name = 'cockpit-deck';
  const screens = createDisplays(light, LAYOUT, { quality, chute }), glass = createGlass(light, LAYOUT, { quality }), gus = createMascot(light, LAYOUT), rig = createDeckLight(light), head = createHead();
  gus.mesh.renderOrder = 0; screens.mesh.renderOrder = 1; deck.renderOrder = 2; scene.add(gus.mesh, deck, screens.mesh, glass.mesh);
  // Shares the deck's buffers. Everything sits at the origin of the body frame and only the camera moves, so there are no matrices to update either.
  const maskMat = createDeckMask(), mask = new THREE.Mesh(room.geometry, [maskMat]), depthScene = new THREE.Scene(); mask.frustumCulled = false; mask.matrixAutoUpdate = false; mask.name = depthScene.name = 'cockpit-mask'; depthScene.matrixWorldAutoUpdate = false; depthScene.add(mask);

  // The mask is confined as well: outside, the depth stays as the frame cleared it, so clearing it before the cockpit may be confined too.
  // The next setRenderTarget() of anybody undoes this, so a frame that breaks off in the middle leaves nothing behind.
  const open = [0, 0, 0, 0]; depthScene.onBeforeRender = (renderer, _, cam) => {
    paneBounds(cam, open); if (open[2] <= open[0] || open[3] <= open[1]) return; const { x, y, z: w, w: h } = renderer.getCurrentViewport(_v), px = (f, size, up) => (up ? Math.min(size, Math.ceil((f * 0.5 + 0.5) * size) + 2) : Math.max(0, Math.floor((f * 0.5 + 0.5) * size) - 2)), l = px(open[0], w), b = px(open[1], h);
    renderer.state.scissor(_v.set(x + l, y + b, px(open[2], w, 1) - l, px(open[3], h, 1) - b)); renderer.state.setScissorTest(true);
  };
  scene.onBeforeRender = (renderer) => renderer.state.setScissorTest(false);

  const view = { fov: LAYOUT.fov, pitch: LAYOUT.pitch * Math.PI / 180 }, look = { x: 0, y: 0, tx: 0, ty: 0 }, lamps = deckMat.uniforms.uLampCol.value, part = deckMat.uniforms.uPart.value;
  const hand = { p: 0, r: 0, sb: 0 }, e = new THREE.Euler(), q = new THREE.Quaternion(), qw = new THREE.Quaternion(), eye = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), pivot = new THREE.Vector3(); let aspect = 0, how = '', seated = '', blink = 0, lastT = NaN;

  /** Lay everything out for this seat: '', 'held', 'wide', 'wideSmall', 'deck' or 'deckSmall'. */
  function furnish(now) { if (now === seated) return; const from = LAYOUT.room[seated], to = LAYOUT.room[now]; seated = now; screens.strip(how === 'deck'); if (from !== to) { room.arrange(to); glass.arrange(to); } }
  function reframe() { if (camera.aspect === aspect) return; aspect = camera.aspect; frame(aspect, view, how); camera.fov = view.fov; camera.updateProjectionMatrix(); }
  function lamp(id, colour, level) { lamps[id].set(colour[0] * level, colour[1] * level, colour[2] * level); }

  function indicators(vs, night) {
    const on = 0.55 - 0.34 * night, idle = 0.010 + 0.012 * night, flash = blink % 0.5 < 0.28 ? 1 : 0.1, auto = !!vs.autopilot;
    lamp(LAMP.pitchCss, WHITE, auto ? idle : on); lamp(LAMP.rollCss, WHITE, auto ? idle : on); lamp(LAMP.auto, GREEN, auto ? on : idle * 0.6); lamp(LAMP.flap, WHITE, on * 0.8);
    lamp(LAMP.sbAuto, WHITE, vs.speedbrakeAuto ? on : idle); lamp(LAMP.sbMan, AMBER, vs.speedbrakeAuto ? idle * 0.6 : on);
    lamp(LAMP.alarm, RED, vs.caution ? on * 1.5 * flash : idle * 0.7);
    const g = vs.gear, low = num(vs.radAlt) < 620, dn = g === GEAR.DOWN; lamp(LAMP.lgArm, AMBER, g === GEAR.UP && !low ? idle * 0.6 : on); lamp(LAMP.lgDn, GREEN, g === GEAR.UP ? idle * 0.6 : dn ? on : on * flash);
    const tk = g === GEAR.FAILED ? RED : dn ? GREEN : AMBER, tl = g === GEAR.UP ? idle * 0.5 : dn ? on * 0.8 : on * 0.6 * flash; lamp(LAMP.talkL, tk, tl); lamp(LAMP.talkN, tk, tl); lamp(LAMP.talkR, tk, tl);
    const c = vs.chute, fail = c === CHUTE.FAILED; if (chute) { lamp(LAMP.chArm, AMBER, vs.wowMain || c !== CHUTE.STOWED ? on : idle * 0.6); lamp(LAMP.chDply, fail ? RED : GREEN, c === CHUTE.REEFED || c === CHUTE.FULL ? on : fail ? on * flash : idle * 0.6); lamp(LAMP.chJett, BLUE, c === CHUTE.JETTISONED ? on : idle * 0.5); } // without a chute the three caps are blank and stay dark
    lamp(LAMP.brake, BLUE, idle + on * clamp(num(vs.brake), 0, 1)); lamp(LAMP.engraved, WHITE, 1);
  }
  function controls(vs, dt) { // stick and speedbrake lever follow what the vehicle is being told to do
    const k = 14; hand.p = damp(hand.p, clamp(num(vs.elevon), -1, 1), k, dt); hand.r = damp(hand.r, clamp(num(vs.aileron), -1, 1), k, dt); hand.sb = damp(hand.sb, clamp(num(vs.speedbrakeCmd), 0, 1), 6, dt);
    e.set(0.30 + hand.p * 0.30, 0, -hand.r * 0.32); q.setFromEuler(e); part[0].compose(pivot.set(0, -0.372, -0.515), q, one);
    e.set(-0.55 + hand.sb * 0.9, 0.35, 0); q.setFromEuler(e); part[1].compose(pivot.set(-0.600, -0.462, -0.44), q, one);
  }

  /** viewState, env from computeEnv (env.reducedMotion is honoured if present), frame time, clock. */
  function update(vs, env, dt = 0, t = 0) {
    dt = clamp(num(dt), 0, 0.1); reframe(); if (env && env.reducedMotion !== undefined) setReducedMotion(env.reducedMotion);
    if (num(vs.t) < lastT - 1e-6) reset(); lastT = num(vs.t); blink = num(t) % 100;
    head.update(vs, dt); const night = rig.update(vs, env, dt, t);
    look.x = damp(look.x, look.tx, 7, dt); look.y = damp(look.y, look.ty, 7, dt);
    camera.position.set(headOffset.x, headOffset.y, headOffset.z); camera.rotation.set(view.pitch + look.y + headOffset.pitch, -(look.x + headOffset.yaw), -headOffset.roll); camera.updateMatrixWorld(true);
    indicators(vs, night); controls(vs, dt); screens.update(vs, dt, night); gus.update(vs, dt); glass.update(camera, num(env?.exposure, 1));
  }
  function reset() { head.reset(); gus.reset(); screens.reset(); rig.reset(); lastT = NaN; hand.p = hand.r = 0; }
  function setReducedMotion(v) { head.setMotion(v === true ? 0.12 : v === false ? 1 : clamp(1 - num(v), 0, 1)); }
  setReducedMotion(reducedMotion);
  return {
    scene, depthScene, camera, update, reset, setReducedMotion,
    /** Tell it the viewport; setting camera.aspect works too. Field of view and tilt follow the aspect ratio. seat = 'wide' or 'deck' with thumbs on the glass, 'held' on a phone without, '' on a desk. small: a closed phone. */
    resize(w, h, seat = '', small = false) { camera.aspect = w / Math.max(1, h); if (seat !== how) { how = seat; aspect = 0; } furnish(small && (how === 'wide' || how === 'deck') ? `${how}Small` : how); gus.hang(how === 'wide' || (how === 'held' && w > h) ? 'wide' : seated); reframe(); },
    /** Put the world camera exactly where the commander's eyes are. Call after update(). */
    applyTo(cam, vs) {
      qw.set(num(vs.quat.x), num(vs.quat.y), num(vs.quat.z), num(vs.quat.w, 1)).normalize(); eye.set(LAYOUT.eye[0] + headOffset.x, LAYOUT.eye[1] + headOffset.y, LAYOUT.eye[2] + headOffset.z).applyQuaternion(qw);
      cam.position.set(num(vs.pos.x) + eye.x, num(vs.pos.y) + eye.y, num(vs.pos.z) + eye.z); cam.quaternion.copy(qw).multiply(camera.quaternion);
      if (cam.fov !== camera.fov || cam.aspect !== camera.aspect) { cam.fov = camera.fov; cam.aspect = camera.aspect; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(true); return cam;
    },
    /** Look around: yaw right and pitch up in radians, limited to where there is a cockpit to see. now = no easing. */
    setLook(yaw, pitch, now = false) { look.tx = clamp(num(yaw), -1.25, 1.25); look.ty = clamp(num(pitch), -0.55, 0.45); if (now) { look.x = look.tx; look.y = look.ty; } },
    view, room, light, mascot: gus,
    dispose() { room.geometry.dispose(); deckMat.dispose(); maskMat.dispose(); depthScene.clear(); atlas.dispose(); detail.dispose(); screens.dispose(); glass.dispose(); gus.dispose(); scene.clear(); },
  };
}

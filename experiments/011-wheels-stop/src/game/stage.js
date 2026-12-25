// Everything the graphics card holds: renderer, the current place, the orbiter, flight deck, effects, HUD. The app tells it which view state to
// draw and from where; it never decides anything. Building a place is a generator, so it can be spread over frames behind a page.
import * as THREE from 'three';
import { computeEnv } from '../world/env.js';
import { SITES, geoToWorld } from '../world/sites.js';
import { createWorld, prepareWorld } from '../world/world.js';
import { setHaze } from '../world/atmosphere.js';
import { buildStructures } from '../world/structures.js';
import { createOrbiter } from '../render/orbiter.js';
import { createCockpit } from '../render/cockpit.js';
import { createEffects, createFreezeEffect } from '../render/effects.js';
import { barOf, createHud } from '../hud/hud.js';
import { clamp, lerp, smoothstep } from '../shared/math.js';
import { createState } from '../shared/state.js';
import { CameraRig, CAM, EARS } from './cameras.js';
import { luminances, share } from './legible.js';
import { handheld } from './phone.js';
import { pixelRatio, usefulLevels } from './quality.js';

export const STAGE = {
  ghostLead: 2,                          // s that the ghost of your best run flies ahead of the clock: a lead ship to follow, not a shadow on top of you. It
                                         // shows just below the flight path symbol and pulls up a moment before you should; at 4 s it is a speck behind the symbol
  ghostNear: 28, ghostFar: 85,           // m: it fades out as you fly into it...
  ghostNearIn: 30, ghostFarIn: 60,       // ...a little later in the cockpit, where it is what you are looking at
  ghostLow: [31, 55],                    // m of your own height: below this the runway belongs to you alone
  ghostRoll: [200, 300],                 // m of its own rollout after which it is gone
  ghostAlpha: 1,
  glance: [0.08, 0.3],                  // rad of free look over which the HUD goes out of sight
  mapClouds: 12000,                      // m: the map in the menu shows none that are nearer than the runway. This much at the most, so from high above all of them are there
  mapAir: 0.22,                          // how much of the haze is left on the map in the menu: from so high one looks through all of it twice, and the ground would be milk
  mapEdge: 220000,                       // m: where the ground of the map dissolves for good. The map looks at runways from up to 100 km away, and in flight that is where nothing is left of them; the ground itself ends at 320 km
  gauge: { scale: 0.5, share: 0.04 },    // of a CSS px in the small picture that is only measured, see gauge(); and how much of it may be brighter or darker than what it says
  lines: 7,                              // of pixels that are read to see how bright the sky behind the name is
  open: 0.45,                            // s in which the window opens over the flight deck of a phone, once she stands and is looked at from outside
};
export const PERF = ['input', 'sim', 'hud', 'world', 'submit', 'ui', 'audio'];
const placeKey = (m) => JSON.stringify([m.site, m.runway, m.timeOfDay, m.dayOfYear, m.visibilityM, m.clouds, m.wind?.kt, m.wind?.fromDeg]);
const craftKey = (m) => `${m.orbiter}|${m.chute !== false}`;
const DARK = 0x0c0f14;                       // where nothing is drawn: the colour of the page
const RELEASE = typeof __RELEASE__ !== 'undefined' && __RELEASE__;   // set by tools/build.mjs
const DELETES = ['deleteBuffer', 'deleteTexture', 'deleteProgram', 'deleteShader', 'deleteVertexArray', 'deleteFramebuffer', 'deleteRenderbuffer', 'deleteQuery', 'deleteSampler', 'deleteSync'];

/** Everything on the graphics card that a group holds, handed to fn(kind, object). */
function holdings(group, fn) {
  group.traverse((o) => {
    if (o.geometry) fn('geometry', o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      if (m.map) fn('texture', m.map);
      for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (v?.isTexture) fn('texture', v); }
    }
  });
}
/**
 * Buffers and pictures of a place that is no longer shown, except what the next one uses too, go at once, so that never two whole places are in memory.
 * Its materials stay until the new ones have found their shader programs: the driver forgets a program with its last user, and linking it again takes seconds on some machines.
 */
function shed(old, next) {
  const keep = new Set(), gone = new Set(); holdings(next, (kind, x) => keep.add(x)); holdings(old, (kind, x) => { if (!keep.has(x)) gone.add(x); }); for (const x of gone) x.dispose();
}

export function createStage(canvas, { quality = 'high', perf } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.autoClear = false; renderer.info.autoReset = false; renderer.setClearColor(DARK, 1);
  renderer.debug.checkShaderErrors = !RELEASE;                 // asking a shader how it went makes the browser wait for it
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 16 / 9, CAM.near, CAM.far), rig = new CameraRig(cam);
  const effects = createEffects({ quality }), freeze = createFreezeEffect(), hud = createHud();
  scene.add(effects.group);
  let w = 1, h = 1, ratio = 1, device = 1, scale = 1, preset = quality;
  let touch = handheld(), hands = null, view = null;           // a thing held in the hands; its layout while thumbs fly (shared/layout.js); what is left of the window for the world when a deck stands below it
  let sill = 0, opened = 1, foot = 0, light = 1;                          // the deck goes: where its upper edge was, and how much of the way down it has come, 0..1. foot: see setHands. light: times what the hour gives, for a picture with words on it
  const bar = () => (touch && !hands ? (barOf(w, h) + foot) / h : 0);                             // the part of the window under the replay bar
  const vw = () => (view ? view.w : w), vh = () => (view ? view.h : opened < 1 ? Math.round(lerp(sill, h, opened * opened * (3 - 2 * opened))) : h);
  let place = null, craft = null, ghostCraft = null, ghost = null, ghostHeld = false, ghostDown = 0, mask = true, inside = true, clock = 0, calm = false, shake = 1, warmed = false;
  const hudOpts = { mode: 'off', declutter: 0, map: true, night: 0, brightness: 1, glance: 1, runway: null, ogsDeg: 20 };
  const stats = { calls: 0, triangles: 0, points: 0 };
  let due = false, fresh = false, seen = null, seenFrom = '';  // the governor has another size in mind; the cockpit has another shape; what was drawn last, and from where

  function size(force) {
    due = false; const r = pixelRatio(preset, w, h, device, scale, touch);
    if (!force && Math.abs(r - ratio) < 1e-4) return false;
    ratio = r; renderer.setDrawingBufferSize(w, h, r);
    hud.resize(w, h, r); seat(); return true;
  }

  /** The window of the cockpit has this shape now, with thumbs on it, with a deck below it, or neither. */
  function seat() { fresh = false; craft?.cockpit.resize(vw(), vh(), touch ? (hands ? hands.mode : 'held') : '', !!hands?.small); }

  // ---------------------------------------------------------------------------------------------- places
  /** The camera crew's spot: on the control tower if there is one beside this runway, otherwise on a truck by midfield. */
  function towerSpot(site, runway) {
    const t = buildStructures(site).find((b) => b.kind === 'tower'); if (!t) return null;
    const p = geoToWorld(site, runway, t.e, t.n, {}), out = Math.hypot(p.x, p.z + Math.min(runway.length, 4600) / 2); if (out > 1500 || Math.abs(p.x) < runway.width) return null;
    return { x: p.x - Math.sign(p.x) * 11, y: t.h + 4, z: p.z };
  }

  /** Steps through building everything a mission needs. Yields {f: 0..1, what} between slices; may be dropped at any yield. */
  function* build(m, { fast = false } = {}) {
    const site = SITES[m.site] || SITES.ksc, runway = site.runways[m.runway] || Object.values(site.runways)[0], pk = placeKey(m), ck = craftKey(m), old = [], dead = [];   // what is replaced goes last, see shed()
    let touched = false, half = null;
    try {
      if (!place || place.key !== pk || place.stale || place.quality !== preset) {
        const prep = prepareWorld({ siteId: site.id, runwayId: runway.id, quality: preset, mission: m });
        for (let i = 0; !prep.step(fast ? 1e9 : 10); i++) yield { f: 0.05 + 0.5 * Math.min(1, i / 44), what: 'ground' };
        yield { f: 0.56, what: 'sky' };
        const env = computeEnv(m, site, runway);
        yield { f: 0.62, what: 'sky' };
        const world = createWorld({ siteId: site.id, runwayId: runway.id, env, quality: preset, renderer }), was = place;
        place = { key: pk, site, runway, env, world, ground: world.ground, night: env.night, quality: preset, stale: false };
        scene.add(world.group);
        if (was) { scene.remove(was.world.group); (was.stale ? dead : old).push(was.world); if (!was.stale) shed(was.world.group, world.group); }
        renderer.toneMappingExposure = env.exposure; effects.setRunway(runway);
        rig.setPlace({ ground: world.ground, runway, tower: towerSpot(site, runway), env });
        hudOpts.runway = runway; hudOpts.night = env.night; touched = true;
        yield { f: 0.8, what: 'orbiter' };
      }
      if (!craft || craft.key !== ck || craft.quality !== preset || craft.stale) {
        const was = craft, chute = m.chute !== false, orbiter = createOrbiter({ name: m.orbiter, quality: preset, chute }); half = orbiter;
        yield { f: 0.86, what: 'cockpit' };
        const cockpit = createCockpit({ quality: preset, chute, name: m.orbiter }); cockpit.setReducedMotion(calm ? true : 1 - shake);
        craft = { key: ck, orbiter, cockpit, quality: preset }; seat(); half = null; scene.add(orbiter.group);
        if (was) { scene.remove(was.orbiter.group); (was.stale ? dead : old).push(was.orbiter, was.cockpit); }
        touched = true;
      }
      if (touched) {
        yield { f: 0.92, what: 'light' };
        hudOpts.ogsDeg = m.ogsDeg || 20; let ready = fast;
        const done = () => { ready = true; };
        if (fast) { renderer.compile(scene, cam); renderer.compile(craft.cockpit.scene, craft.cockpit.camera); renderer.compile(hud.scene, hud.camera); }
        else Promise.all([renderer.compileAsync(scene, cam), renderer.compileAsync(craft.cockpit.scene, craft.cockpit.camera), ...(craft.cockpit.depthScene ? [renderer.compileAsync(craft.cockpit.depthScene, craft.cockpit.camera)] : []), renderer.compileAsync(hud.scene, hud.camera)]).then(done, done);
        for (let i = 0; !ready && i < 600; i++) yield { f: 0.92 + 0.06 * Math.min(1, i / 60), what: 'light' };
        warm(m);
      }
    } finally { half?.dispose(); for (const x of old) x.dispose(); bury(dead); }        // also when the player has changed his mind
    if (touched) yield { f: 1, what: 'light' };
    hudOpts.ogsDeg = m.ogsDeg || 20;
  }
  /** Things of a context that is lost: their owners put their books in order, the driver, who has forgotten them long ago, hears nothing. */
  function bury(list) {
    if (!list.length) return; const gl = renderer.getContext(); for (const k of DELETES) gl[k] = () => {};
    try { for (const x of list) x.dispose(); } finally { for (const k of DELETES) delete gl[k]; }
  }
  /** Everything has to be built again. Pictures that several places share live on, but not what the old context knew about them. */
  function lost() {
    const all = new Set(), add = (kind, x) => all.add(x); for (const g of [scene, craft?.cockpit.scene, hud.scene]) if (g) holdings(g, add);
    bury([...all]); if (place) place.stale = true; if (craft) craft.stale = true; warmed = false; renderer.setClearColor(DARK, 1);   // three.js starts with black again
  }

  /** Draw once behind the curtain from both seats: textures go up and the driver finishes its shaders now, not in the first second of a flight. */
  function warm() {
    const s = createState(); s.pos.y = s.alt = s.radAlt = 900; s.pos.z = 4700; s.gs = s.tas = s.eas = 150; s.vel.z = -140; s.vel.y = -50; s.gamma = -0.35; s.failures = [];
    const was = inside;
    rig.cut('chase'); craft.orbiter.reset(); update(s, 1 / 60, 'chase'); draw();
    update(s, 1 / 60, 'cockpit'); draw();
    if (!warmed) { warmed = true; try { freeze.start(renderer); freeze.render(renderer); } finally { freeze.clear(); } }
    inside = was; reset();
  }

  // ---------------------------------------------------------------------------------------------- frames
  /** Forget everything about the last run. Cheap: nothing is allocated on the graphics card. */
  function reset() { craft?.orbiter.reset(); craft?.cockpit.reset(); effects.reset(); freeze.clear(); hud.reset(); ghostDown = 0; light = 1; if (ghostCraft) ghostCraft.group.visible = false; }

  /**
   * s = view state, view = 'cockpit' or a shot of the rig (which must have been cut to already), hudMode = 'cockpit' | 'chase' | 'off'
   * look = {x, y} free look, ghostState = view state of the ghost or null, camDt = time for the camera when the world runs in slow motion
   */
  function update(s, dt, view, hudMode = 'off', look = null, ghostState = null, camDt = dt) {
    if (!place || !craft) return;
    if (fresh) seat(); seen = s; seenFrom = view; if (opened < 1) opened = view === 'rest' && !calm ? Math.min(1, opened + camDt / STAGE.open) : 1;   // any other picture wants the whole window at once
    clock += dt; const env = place.env, { orbiter, cockpit } = craft; orbiter.group.visible = effects.group.visible = true; renderer.toneMappingExposure = env.exposure * light;   // the map has hidden them, and has a light of its own
    inside = view === 'cockpit';
    if (inside) {
      if (look) cockpit.setLook(look.x, look.y * 0.7, true); else cockpit.setLook(0, 0, true);
      cockpit.update(s, env, dt, clock); cam.near = CAM.near; cockpit.applyTo(cam, s);
    } else { rig.lookX = look ? look.x : 0; rig.lookY = look ? look.y : 0; rig.bar = bar(); rig.update(s, camDt, vw() / (opened < 1 ? h : vh()));
      if (opened < 1) { cam.fov = 2 * Math.atan(Math.tan(cam.fov * Math.PI / 360) * vh() / h) * 180 / Math.PI; cam.aspect = w / vh(); cam.updateProjectionMatrix(); }   // the picture that the whole window will show, as much of it as is open: she keeps her size
    }
    orbiter.setBodyVisible(!inside); orbiter.update(s, dt, clock, env);
    if (ghostCraft) showGhost(s, ghostState, dt);
    effects.update(s, dt, clock, cam, env);
    place.world.clouds.keepOff(0); place.world.update(cam, s, dt, clock, touch ? vh() * ratio : 0);
    if (perf) perf.lap(3);
    // The combiner glass is bolted to the dashboard: turn your head and the symbols stay behind.
    hudOpts.glance = inside && look ? 1 - smoothstep(STAGE.glance[0], STAGE.glance[1], Math.max(Math.abs(look.x), Math.abs(look.y))) : 1;
    hudOpts.mode = hudMode; hud.update(s, cam, hudOpts, dt);
    if (perf) perf.lap(2);
  }

  /** The menu's map instead of a flight: the place alone, from where eye (a SteadyCamera) is. Nobody flies there, and nothing else is drawn. light: times what the hour gives */
  function survey(eye, dt, light = 1) {
    if (!place) return; clock += dt; inside = false; opened = 1; craft.orbiter.group.visible = effects.group.visible = false; if (ghostCraft) ghostCraft.group.visible = false; hudOpts.mode = 'off';
    eye.apply(cam, w / h); place.world.clouds.keepOff(Math.min(STAGE.mapClouds, cam.position.length())); place.world.update(cam, null, dt, clock, touch ? h * ratio : 0); setHaze(STAGE.mapAir, 0, STAGE.mapEdge); renderer.toneMappingExposure = place.env.exposure * light;
  }

  /** The luminances of the picture in some rectangles of the canvas [x, y, w, h] (px, from its lower left corner), in order. Only right after drawing, in the same task: the drawing buffer is not kept. It waits for the graphics card, so once per picture that stands still and not in a glide. */
  function measure(rects) { const gl = renderer.getContext(); return luminances(...rects.map(([x, y, wide, high]) => { const px = new Uint8Array(wide * high * 4); gl.readPixels(x, y, wide, high, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; })); }
  /** How bright the picture is inside a box of the window, as { low, high }, with the odd star left out. */
  function brightness({ x0, y0, x1, y1 }) {
    const gl = renderer.getContext(), X0 = Math.max(0, Math.round(x0 * ratio)), wide = Math.min(gl.drawingBufferWidth, Math.round(x1 * ratio)) - X0, n = STAGE.lines;
    const all = measure(Array.from({ length: n }, (_, i) => [X0, clamp(Math.round(gl.drawingBufferHeight - lerp(y0, y1, i / (n - 1)) * ratio), 0, gl.drawingBufferHeight - 1), wide, 1])); return { low: share(all, 0.01), high: share(all, 0.99) };
  }
  /** Gets everything ready for the picture that will be seen from where the camera of the rig is: the whole window, all lamps up. Nothing is drawn. stay: the window stays open. */
  function rehearse(s, stay = false) { const was = opened; opened = 1; craft.orbiter.lampsUp(); place.world.lampsUp(); update(s, 0, 'rest'); if (!stay) opened = was; }
  /**
   * How bright that picture is behind some boxes of the window, in this light: { low, high, mid } for each, leaving out T.share of it at either end. drawing: that of the freeze and not the world. It is drawn small, into a corner of the canvas,
   * and only to be measured: whoever asks has to draw the real one in the same task.
   */
  function gauge(boxes, k = 1, drawing = false) {
    const T = STAGE.gauge, f = T.scale / ratio, wide = Math.floor(w * T.scale), high = Math.floor(h * T.scale), at = (v, most) => clamp(Math.round(v * T.scale), 0, most);
    renderer.setRenderTarget(null); renderer.setViewport(0, 0, w * f, h * f); renderer.clear();
    if (drawing) { freeze.light = k; freeze.finished(() => freeze.render(renderer)); } else { renderer.toneMappingExposure = place.env.exposure * k; renderer.render(scene, cam); }
    const gl = renderer.getContext(), px = new Uint8Array(wide * high * 4); gl.readPixels(0, 0, wide, high, gl.RGBA, gl.UNSIGNED_BYTE, px); renderer.setViewport(0, 0, w, h);      // all of it at once: every question waits for the graphics card
    return boxes.map((b) => {
      const x = at(b.x0, wide - 1), y = at(h - b.y1, high - 1), X = Math.max(x + 1, at(b.x1, wide)), Y = Math.max(y + 1, at(h - b.y0, high)), l = luminances(...Array.from({ length: Y - y }, (_, i) => px.subarray(((y + i) * wide + x) * 4, ((y + i) * wide + X) * 4)));
      return { low: share(l, T.share), high: share(l, 1 - T.share), mid: share(l, 0.5) };
    });
  }

  function showGhost(s, g, dt) {
    if (!g || !ghostHeld) { ghostCraft.group.visible = false; return; }
    if (!ghostDown && g.radAlt < 0.8 && g.vs > -3 && g.pos.z < 0) ghostDown = g.pos.z;                // its wheels are on the runway: from here it rolls out of the picture
    const T = STAGE, d = Math.hypot(g.pos.x - s.pos.x, g.pos.y - s.pos.y, g.pos.z - s.pos.z), near = inside ? smoothstep(T.ghostNearIn, T.ghostFarIn, d) : smoothstep(T.ghostNear, T.ghostFar, d);
    const a = T.ghostAlpha * near * smoothstep(T.ghostLow[0], T.ghostLow[1], s.radAlt) * (ghostDown ? 1 - smoothstep(T.ghostRoll[0], T.ghostRoll[1], ghostDown - g.pos.z) : 1);
    ghostCraft.group.visible = a > 0.01; if (!ghostCraft.group.visible) return;
    ghostCraft.setGhostStyle({ opacity: a }); ghostCraft.update(g, dt, clock, place.env);
  }

  function draw() {
    if (!place || !craft || renderer.getContext().isContextLost()) return false;
    if (due) size(false);                                      // here and not when it was decided: another size empties the canvas, and somebody would see it empty
    const top = vh();
    renderer.info.reset(); renderer.setRenderTarget(null); renderer.setViewport(0, h - top, w, top);
    if (top === h) renderer.setRenderTarget(null);             // three.js rounds a viewport up and a canvas down: this rounds it down as well, or the picture is a pixel wider than the canvas
    renderer.clear();
    // First the outline of the flight deck, into the depth buffer only: what lies behind it (a third of the picture) need not be shaded by the world.
    // That is up to the hardware: the software renderer of the test browser shades it all the same and only throws it away, so no gain can be measured there.
    if (inside && mask && craft.cockpit.depthScene) renderer.render(craft.cockpit.depthScene, craft.cockpit.camera);
    renderer.render(scene, cam);
    // The mask leaves the scissor on, and some Mesa drivers tear the edge of a depth clear that is confined to it: a dark line across the cockpit.
    if (inside) { renderer.state.setScissorTest(false); renderer.clearDepth(); renderer.render(craft.cockpit.scene, craft.cockpit.camera); }
    if (top < h) { // the deck below the window: its colour, over whatever the passes above have spilled there (points and lines are not cut off at the edge). The controls on it are the page's
      renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h - top); renderer.setScissorTest(true); renderer.clear(); renderer.setScissorTest(false);
    }
    if (hudOpts.mode !== 'off' || view) renderer.render(hud.scene, hud.camera);   // the screen in the deck is a part of it, and stays on
    const r = renderer.info.render; stats.calls = r.calls; stats.triangles = r.triangles; stats.points = r.points;
    return true;
  }

  /** The picture of this moment without HUD, as a PNG blob for then(). The drawing buffer is only good until this task ends, so it is copied at once. */
  function snapshot(then) {
    const was = hudOpts.mode, deck = hands; if (deck) { setHands(null); opened = 1; if (seen) update(seen, 0, seenFrom); }          // a picture has no deck in it
    hudOpts.mode = 'off'; try { if (draw()) canvas.toBlob(then, 'image/png'); else then(null); } finally { hudOpts.mode = was; if (deck) { setHands(deck); if (seen) update(seen, 0, seenFrom, was); draw(); } }
  }

  /**
   * Thumbs fly: the world gets the view of this touch layout, the symbols its field. null = the whole window, for everything one only looks at. held = is this a thing to be touched at all. under = px at the foot of the window that belong to the phone.
   * Nothing is allocated for it. When she stands and the camera goes outside, the window opens over the deck instead of jumping (see update).
   */
  function setHands(layout, held = layout ? true : touch, under = foot) {
    foot = under;
    const deck = view ? vh() : 0; if (held !== touch) { touch = held; size(false); }
    hands = layout; view = layout && layout.panel ? layout.view : null; if (deck && !view) { sill = deck; opened = calm ? 1 : 0; } else opened = 1;
    hud.setLayout(hands, touch, foot); fresh = true;                 // with the next picture: the one at hand has been worked out for the old shape
  }

  return {
    renderer, scene, cam, rig, effects, freeze, hud, hudOpts, stats,
    get place() { return place; }, get craft() { return craft; }, get preset() { return preset; }, get ratio() { return ratio; }, get inside() { return inside; }, get width() { return w; }, get height() { return h; }, get clock() { return clock; },
    /** Listening place for the audio engine. */
    get ears() { return inside ? 'cockpit' : EARS[rig.shot] || 'chase'; },
    matches: (m) => !!place && !!craft && !place.stale && !craft.stale && place.key === placeKey(m) && craft.key === craftKey(m) && craft.quality === preset && place.quality === preset,
    /** Do two missions need the very same place and shuttle? */
    same: (a, b) => placeKey(a) === placeKey(b) && craftKey(a) === craftKey(b),
    build, reset, update, survey, brightness, rehearse, gauge, draw, snapshot,
    /** The light of the picture, times what the hour gives, from the next update on. 1 again after reset(). */
    get light() { return light; }, set light(k) { light = k; },
    /** Off for comparison only: draws the world behind the instrument panel too. */
    get mask() { return mask; }, set mask(on) { mask = !!on; },
    resize(W, H, dpr) { W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H)); if (W === w && H === h && dpr === device) return false; w = W; h = H; device = dpr; opened = 1; size(true); return true; },
    /** Another level of the governor. The drawing buffer follows with the next picture. */
    setScale(k) { scale = k; return due = Math.abs(pixelRatio(preset, w, h, device, k, touch) - ratio) >= 1e-4; },
    setHands, get hands() { return hands; }, get touch() { return touch; },
    /** Height of the window onto the world, CSS px: all of it, or the part above the flight deck. */
    get sight() { return vh(); },
    /** How far the flight deck has gone down while the window opens, CSS px. -1: none is on its way. */
    get sunk() { return opened < 1 ? vh() - sill : -1; },
    /** The governor's steps that make a difference in this window. */
    levels: () => usefulLevels(preset, w, h, device, touch),
    /** Presets change what is built, so the place is rebuilt at the next chance; sizes and densities follow at once. */
    setPreset(q) { if (q === preset) return; preset = q; effects.setQuality(q); size(false); },
    setCalm(on, k) { calm = on; shake = clamp(k, 0, 1); craft?.cockpit.setReducedMotion(calm ? true : 1 - shake); freeze.setReducedMotion(calm); rig.shake = calm ? 0 : shake; rig.calm = calm; },
    /** Show or hide the ghost of a best run; its hologram is built when it is first needed. */
    setGhost(g) { ghost = g; ghostHeld = !!g; if (g && !ghostCraft) { ghostCraft = createOrbiter({ name: 'Discovery', quality: 'medium', chute: false, ghost: true }); ghostCraft.group.visible = false; scene.add(ghostCraft.group); renderer.compile(scene, cam); } if (!g && ghostCraft) ghostCraft.group.visible = false; },
    get ghost() { return ghost; }, get ghostSeen() { return !!ghostCraft?.group.visible; },
    /** The driver took everything and gave it back: textures and buffers come again by themselves, but rebuild the place to be sure. */
    lost,
    memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0 }),
    dispose() { place?.world.dispose(); craft?.orbiter.dispose(); craft?.cockpit.dispose(); ghostCraft?.dispose(); effects.dispose(); freeze.dispose(); hud.dispose(); renderer.dispose(); place = craft = ghostCraft = null; },
  };
}

// The world: composes ground, sky, runway, lights and props of one landing site into a single group.
//
//   const world = createWorld({ siteId, runwayId, env, quality, renderer })
//   scene.add(world.group);  world.update(camera, viewState, dt, t, tall) every frame;  world.setQuality(q);  world.dispose()
//   Optional: const p = prepareWorld({ siteId, runwayId, quality }); call p.step() each menu frame until it returns true,
//   and createWorld for that place has the slow part of its work done already. Hand it the mission too and computeEnv for it is instant as well.
import * as THREE from 'three';
import { SITES } from './sites.js';
import { createGround } from './ground.js';
import { createTerrain, prepareGround } from './terrain.js';
import { detailWork, waveWork } from './detail.js';
import { noiseTile, puffAtlas } from './skynoise.js';
import { floraAtlas, floraWork } from './flora.js';
import { createRunway } from './runway.js';
import { createLights } from './lights.js';
import { createProps, solidWork, structureLights } from './props.js';
import { lifeWork } from './life.js';
import { createSky } from './sky.js';
import { createClouds, cloudWork } from './clouds.js';
import { envSteps } from './env.js';
import { setHaze, lensHaze, lensGrey, heightHaze } from './atmosphere.js';
import { setShade, shadeUniforms, floodAt } from './shade.js';
import { ORBITER_TUNE } from '../render/orbiter.js';
import { PHASE } from '../shared/state.js';
import { smoothstep } from '../shared/math.js';

/** Wheels stop at night: the convoy's floodlights also light the concrete. When and how fast is the orbiter's own business (ORBITER_TUNE.night). */
const POOL = { reach: 32 /* m to 1/e */, col: [2.35, 2.05, 1.60] };

const placeOf = (siteId, runwayId) => { const site = SITES[siteId] || SITES.ksc; return { site, runway: site.runways[runwayId] || Object.values(site.runways)[0] }; };

export function prepareWorld({ siteId = 'ksc', runwayId, quality = 'high', mission = null }) {
  const { site, runway } = placeOf(siteId, runwayId), ground = prepareGround(site, runway, quality);
  const works = [waveWork, noiseTile, puffAtlas, detailWork(site.id), floraAtlas(site.id), solidWork(site, runway)]; let k = 0, sky = mission && envSteps(mission, site, runway), day = null;
  return {
    step(ms = 8) {
      const end = performance.now() + ms;
      for (; k < works.length; k++) while (!works[k].step()) if (performance.now() >= end) return false;
      if (!ground.step(Math.max(0, end - performance.now()))) return false;
      const plants = floraWork(site, runway, ground.maps(), quality);
      while (!plants.step()) if (performance.now() >= end) return false;
      while (sky) { const r = sky.next(); if (r.done) { sky = null; day = [cloudWork(r.value), lifeWork(site, runway, r.value)]; } if (performance.now() >= end) return false; }
      while (day?.length) { if (day[0].step()) day.shift(); if (performance.now() >= end) return !day.length; }
      return true;
    },
  };
}

export function createWorld({ siteId = 'ksc', runwayId, env, quality = 'high', renderer = null }) {
  const t0 = performance.now(), timing = [];
  const { site, runway } = placeOf(siteId, runwayId);
  const group = new THREE.Group(), ground = createGround(site.id, runway.id);
  group.name = `world ${site.id}/${runway.id}`;
  const parts = [];
  const add = (name, make) => { const t = performance.now(), p = make(); timing.push([name, performance.now() - t]); parts.push(p); group.add(p.group || p.mesh); return p; };

  const xenon = env.night > 0.35 ? env.lights : 0;
  setShade(env, xenon);
  const sky = add('sky', () => createSky({ env, quality, renderer }));
  const clouds = add('clouds', () => createClouds({ env, quality, renderer }));
  const terrain = add('terrain', () => createTerrain({ site, runway, quality, renderer, timing }));
  const pavement = add('runway', () => createRunway({ site, runway, quality }));
  const lights = add('lights', () => createLights({ site, runway, quality, extra: structureLights(site, runway), year: env.year }));
  const props = add('props', () => createProps({ site, runway, env, quality, maps: terrain.maps }));

  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  sun.position.copy(env.lightDir); sun.color.copy(env.lightColor);
  hemi.color.copy(env.ambientSky); hemi.groundColor.copy(env.ambientGround);
  group.add(sun, hemi);
  timing.push(['total', performance.now() - t0]);

  const N = ORBITER_TUNE.night, dark = smoothstep(0.35, 0.8, env.night), pool = shadeUniforms.uPool.value; let convoy = 0;
  shadeUniforms.uPoolCol.value.fromArray(POOL.col); pool.set(0, 0, 1 / (POOL.reach * POOL.reach), 0);
  /** Same conditions, same clock as nightLight() in render/orbiter.js, so hull and ground come up together. */
  function floodlights(vs, dt) {
    convoy = dark > 0 && vs && vs.wowMain && vs.gs < N.still && vs.phase !== PHASE.CRASHED ? Math.min(1, convoy + Math.min(Math.max(dt, 0), 0.1) / N.fade) : 0;
    pool.w = smoothstep(0, 1, convoy) * dark; if (pool.w > 0) { pool.x = vs.pos.x; pool.y = vs.pos.z; }
  }

  const last = new THREE.Vector3(1e9, 0, 0), still = { x: 0, y: 0, z: 0 }, size = new THREE.Vector2(1280, 720);
  return {
    group, env, site, runway, ground, timing, sky, clouds, terrain, props, lights, sun, hemi, floodAt,
    /** Rubber the player left here on earlier landings: up to ten {x, z} (world m) of main gear touchdowns, newest first; [] wipes them away. */
    setMarks: pavement.setMarks,
    /** Before every run, a retry too: what differs from run to run. n = any number that changes. true if an alligator turned up. */
    startRun: props.life.startRun,
    /** Is there an alligator in this camera's picture, near enough to tell? */
    gatorInView: props.life.gatorInView,
    /** tall = height of the picture in pixels, for things that keep a size in it. 0: the renderer's, in CSS px. */
    update(camera, viewState, dt, t, tall = 0) {
      shadeUniforms.uTime.value = t % 3600;
      const snap = last.distanceToSquared(camera.position) > 250000;
      last.copy(camera.position);
      setHaze(lensHaze(camera.fov, env.visibility) * heightHaze(camera.position.y, env.visibility), lensGrey(camera.fov, env.visibility));
      floodlights(viewState, dt);
      if (tall) size.y = tall; else if (renderer) renderer.getSize(size);
      pavement.update(camera, size.y); lights.update(camera, size.y, env.clouds.kind === 'deck' ? 1 - smoothstep(0.3, 0.95, env.clouds.deck) * smoothstep(env.clouds.baseM, env.clouds.topM, camera.position.y) : 1); props.update(camera, viewState, dt, t);
      sky.update(camera, dt, t);
      clouds.update(camera, dt, t, viewState ? viewState.vel : still, snap);
    },
    /** The convoy's lamps all the way up at once, see createOrbiter(). */
    lampsUp() { convoy = 1; },
    setQuality(q) { for (const p of parts) p.setQuality?.(q); },
    dispose() { for (const p of parts) p.dispose(); group.removeFromParent(); group.clear(); sun.dispose(); hemi.dispose(); },
  };
}

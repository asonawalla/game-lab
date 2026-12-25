// Turns env + flight state into the light uniforms of the flight deck: sun through the panes, sky and ground seen outside,
// warm bounce when the sun is in the cabin, display glow and flood lights at night, xenon wash over the threshold.
import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../shared/math.js';
import { floodAt } from '../world/shade.js';
import { WINDOWS, apertureOf } from './cockpit-layout.js';

const LIGHT_TUNE = {
  day: 4.6,            // daylight gain: the eye adapts, a truthful cabin would be black against that ground
  sun: 3.4, bounce: 0.26,
  fill: 0.17,          // sky light that has already been round the cabin once: keeps the cue cards readable against a bright window
  glow: 0.60,         // displays on their surroundings
  flood: 0.21,        // dim flood lights, night only
  xenon: 0.34, edgeLights: 0.09,
};
const T = LIGHT_TUNE, OPEN = WINDOWS.map(apertureOf), num = (x, d = 0) => (Number.isFinite(x) ? x : d);
const AREA = OPEN.map((a) => { const [p, q, r, s] = a.corners, e = new THREE.Vector3().subVectors(r, p), f = new THREE.Vector3().subVectors(s, q); return e.cross(f).length() / 2; });
const EDGE = OPEN.map((a) => a.edges.map(([ex, ey]) => new THREE.Vector3().addScaledVector(a.U, ex).addScaledVector(a.W, ey)));

export function createDeckLight(u) {
  const s = new THREE.Vector3(), up = new THREE.Vector3(), qi = new THREE.Quaternion(), sunC = new THREE.Vector3(); let shade = 1, primed = false;

  /** Fill the per-window matrices: distance of the exit point to each edge as a linear function of the start point. */
  function windows() {
    let n = 0, lit = 0;
    for (let i = 0; i < OPEN.length; i++) {
      const a = OPEN[i], ns = a.n.dot(s); if (ns > -0.015) continue; // the sun is not on this side
      const e = u.uWin.value[n].elements; u.uWinR.value[n] = a.r; n++; lit += AREA[i] * -ns;
      for (let k = 0; k < 4; k++) { const g = EDGE[i][k], c = g.dot(s) / ns; e[k] = g.x - a.n.x * c; e[k + 4] = g.y - a.n.y * c; e[k + 8] = g.z - a.n.z * c; e[k + 12] = a.d * c - a.edges[k][2]; }
    }
    u.uWinN.value = n; return lit;
  }

  return {
    sun: s, up, reset() { primed = false; },
    /** env from computeEnv, vs a view state, brightness 0..1 of the displays. */
    update(vs, env, dt, t) {
      const q = vs.quat; qi.set(-num(q.x), -num(q.y), -num(q.z), num(q.w, 1)).normalize();
      const alt = Math.max(0, num(vs.pos.y)), night = clamp(num(env?.night), 0, 1), high = clamp(alt / 24000, 0, 1);
      up.set(0, 1, 0).applyQuaternion(qi); u.uUp.value.copy(up);
      const ld = env?.lightDir, lc = env?.lightColor; if (ld) s.set(ld.x, ld.y, ld.z).normalize(); else s.set(0.4, 0.75, -0.5).normalize();
      const below = ld && ld.y < -0.01; s.applyQuaternion(qi); u.uSun.value.copy(s);
      if (lc) sunC.set(lc.r, lc.g, lc.b); else sunC.set(3.4, 3.2, 2.9);
      const hs = env?.air?.sunHigh; if (hs && night < 0.5) { sunC.x = lerp(sunC.x, hs[0], high); sunC.y = lerp(sunC.y, hs[1], high); sunC.z = lerp(sunC.z, hs[2], high); }
      // an overcast takes the sun away below it; ease, so punching through the deck is an event but not a pop
      const cl = env?.clouds, deck = cl ? num(cl.deck) : 0, want = below ? 0 : 1 - 0.93 * deck * (1 - smoothstep(num(cl?.baseM, 1e4), num(cl?.topM, 1.1e4), alt));
      shade = primed ? damp(shade, want, 3, dt) : want; primed = true;
      u.uSunCol.value.copy(sunC).multiplyScalar(T.sun * shade);
      const lit = shade > 0.01 && sunC.x + sunC.y > 0.004 ? windows() : (u.uWinN.value = 0, 0), day = T.day;
      const sky = env?.ambientSky, gr = env?.ambientGround, k = day * (1 - 0.55 * high);
      if (sky) u.uSky.value.set(sky.r, sky.g, sky.b).multiplyScalar(k); else u.uSky.value.set(0.55, 0.7, 0.95).multiplyScalar(k);
      if (gr) u.uGround.value.set(gr.r, gr.g, gr.b).multiplyScalar(day); else u.uGround.value.set(0.3, 0.3, 0.26).multiplyScalar(day);
      u.uBounce.value.set(1.0, 0.93, 0.82).multiply(u.uSunCol.value).multiplyScalar(lit * T.bounce * 0.12);
      u.uBounce.value.x += u.uSky.value.x * T.fill; u.uBounce.value.y += u.uSky.value.y * T.fill * 0.95; u.uBounce.value.z += u.uSky.value.z * T.fill * 0.88;
      // --- night
      const agl = Math.max(0, num(vs.radAlt, alt));
      if (night > 0.05) {
        const f = floodAt(vs.pos.x, 3, num(vs.pos.z) - 140) * smoothstep(260, 40, agl), g = u.uGround.value, z = T.xenon * f; g.x += 2.55 * z; g.y += 2.95 * z; g.z += 3.5 * z;
        const near = smoothstep(45, 12, agl) * smoothstep(120, 40, Math.abs(num(vs.pos.x))) * num(env?.lights, night), pulse = 0.5 + 0.5 * Math.cos(num(vs.pos.z) * (Math.PI * 2 / 61)); const m = near * T.edgeLights * (0.35 + 0.65 * pulse * pulse * pulse);
        g.x += 1.0 * m; g.y += 0.80 * m; g.z += 0.52 * m;
      }
      const fl = T.flood * smoothstep(0.35, 0.9, night); u.uFlood.value.set(1.0, 0.40, 0.24).multiplyScalar(fl);   // red floods keep the eyes dark-adapted
      const gl = T.glow * lerp(0.55, 1, night); u.uGlow.value.set(0.42, 1.0, 0.62).multiplyScalar(gl);
      u.uPanel.value = 0.16 * smoothstep(0.25, 0.8, night) + 0.02;
      return night;
    },
  };
}

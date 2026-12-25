// The orbiter's shadow on the flat ground: one quad, no shadow map. Every pixel casts a ray toward the sun and tests it against
// the same primitives the hull shader uses for self-shadowing, so the shadow has the true shape for any attitude and sun,
// razor sharp under the wheels and soft-edged from 200 m up (the sun is half a degree wide). A second, wide term darkens the
// ground under the belly when the orbiter is low: that contact is what makes it sit on the runway instead of floating.
import * as THREE from 'three';
import { OCCLUSION_GLSL } from './orbiter-material.js';
import { NOSE_CONTACT_H } from './orbiter-mesh.js';
import { GEAR_DIMS as G, REF } from './orbiter-shape.js';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../world/atmosphere.js';

export const SHADOW = {
  maxHeight: 1500,      // m, above this it has dissolved anyway
  sunSize: 0.0093,      // penumbra growth per metre of height (angular diameter of the sun)
  strength: 0.94,
  lit: 0.55,            // how much of the dark below her belly there is where moonlight still reaches the ground. In sunshine it counts only by the sky's share of the light, or she has a second,
                        // false shadow on her bright side (the share in red, of which the sky has least: taken colour by colour, the ground there turns yellow)
  overcast: 0.85, soft: [0.5, 0.25, 6], lean: 0.75, // under a closed deck: share of the shadow that goes; extra blur (m, per metre of height, at most); how far the light swings to straight down
  rise: [0.005, 0.03],  // sines of the sun's height between which it gets strong enough to cast one: from the disc on the horizon up
  grain: [0.12, 0.35],  // by Lambert so low a sun would hardly light level ground, but concrete and grass are rough and their grains catch it: the least height for how
                        // much light the shadow takes away, and how far its blue is toned down there (the one is all red, what is left all sky)
  flat: 0.045,          // lower than this (2.6 degrees) the shadow is drawn as if the sun stood here: 380 m from the wheels to the tip of the fin are plenty
  far: [0.10, 0.06, 0.30], // under a low sun (fully from the second value down) it thins out along its way, starting at this share of its length
  reach: [14, 150, 600],   // and in flight it is lost when a sun lower than 1 in [0] throws it more than [1] to [1]+[2] metres further than that one would
  renderOrder: 0.5,     // after ground and markings, before clouds seen from above, lamps, smoke and glows
};

const f = (x) => { const s = String(+x.toFixed(4)); return /[.e]/.test(s) ? s : s + '.0'; };

export function createShadow() {
  const u = {
    uToBody: { value: new THREE.Matrix3() }, uSunB: { value: new THREE.Vector3(0, 1, 0) }, uAxis: { value: new THREE.Vector4(1, 0, 0, 0) }, // horizontal direction the shadow runs, near and far end
    uFar: { value: new THREE.Vector2() }, uHeight: { value: 0 }, uSoft: { value: 0 }, uSplit: { value: 0 }, uSun: { value: 1 }, uLit: { value: 1 }, uGear: { value: 0 }, uTint: { value: new THREE.Vector3(0.3, 0.32, 0.4) }, ...atmosphereUniforms,
  };
  const mat = new THREE.ShaderMaterial({
    name: 'orbiter-shadow', uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      uniform vec4 uAxis; varying vec2 vP; varying vec3 vW;
      void main() {
        vec2 a = uAxis.xy; vec2 p = a * mix(uAxis.z, uAxis.w, position.x * 0.5 + 0.5) + vec2(-a.y, a.x) * position.y * 25.5;
        vP = p; vec4 w = modelMatrix * vec4(p.x, 0.0, p.y, 1.0); vW = w.xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0.0, p.y, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform mat3 uToBody; uniform vec4 uAxis; uniform vec3 uSunB, uTint; uniform vec2 uFar; uniform float uHeight, uSoft, uSplit, uSun, uLit, uGear; varying vec2 vP; varying vec3 vW;
      ${OCCLUSION_GLSL}
      ${ATMOSPHERE_GLSL}
      // soft occlusion of the ray p + t L by an ellipsoid (a pair of wheels, a strut)
      float blob(vec3 p, vec3 L, vec3 c, vec3 r) { vec3 o = (p - c) / r, l = L / r; float b = dot(o, l), e = dot(l, l); return b < 0.0 ? smoothstep(1.12, 0.85, sqrt(max(dot(o, o) - b * b / e, 0.0))) : 0.0; }
      // the same for something big and high up, with the penumbra of orbShadow
      float solid(vec3 p, vec3 L, vec3 c, vec3 r, float base) { vec3 o = (p - c) / r, l = L / r; float t = -dot(o, l) / dot(l, l), w = base + t * ${f(SHADOW.sunSize)}; o += l * t; float k = length(o), d = k * (k - 1.0) / max(length(o / r), 1e-4); return t > 0.0 ? smoothstep(w, -w, d) : 0.0; }
      float contact(vec2 p, vec2 c, vec2 r) { vec2 q = (p - c) / r; return exp(-dot(q, q) * 1.6); }
      void main() {
        vec3 p = uToBody * vec3(vP.x, -uHeight, vP.y);
        vec3 fp = fwidth(p); float base = 0.03 + uHeight * 0.002 + 0.3 * min(length(fp.xz), 3.0) + uSoft, sun = orbShadow(p, uSunB, ${f(SHADOW.sunSize)}, base, min(fp.x, 6.0), false);
        // aft of what orbShadow knows: the block of pods and small engines, the upper bell, the lower pair; then the rudder, split open as a speedbrake (sheared, because it leans)
        sun = max(sun, max(solid(p, uSunB, vec3(0.0, 8.05, 9.3), vec3(1.2, 1.25, 1.65), base), max(solid(p, uSunB, vec3(0.0, 5.2, 9.8), vec3(2.75, 1.2, 1.75), base), solid(p, uSunB, vec3(0.0, 7.9, 7.1), vec3(3.7, 2.05, 3.1), base))));
        if (uSplit > 0.02) sun = max(sun, solid(vec3(p.xy, p.z - 0.56 * p.y), vec3(uSunB.xy, uSunB.z - 0.56 * uSunB.y), vec3(0.0, 13.38, 3.57), vec3(0.25 + 0.9 * uSplit, 2.75, 0.85), base));
        float low = exp(-max(uHeight, 0.0) * 0.45) * uGear, a = abs(p.x);
        if (low > 0.01) {
          vec3 L = uSunB; vec3 q = vec3(a, p.yz), Lm = vec3(p.x < 0.0 ? -L.x : L.x, L.yz);
          for (int i = 0; i < 2; i++) { float x = i == 0 ? ${f(G.track / 2 - G.mainHalf)} : ${f(G.track / 2 + G.mainHalf)}; sun = max(sun, blob(q, Lm, vec3(x, 0.56, 0.0), vec3(0.23, 0.57, 0.57))); }
          sun = max(sun, blob(q, Lm, vec3(${f(G.track / 2)}, 1.6, 0.0), vec3(0.17, 1.5, 0.2)));
          sun = max(sun, blob(q, Lm, vec3(4.35, 2.0, -1.4), vec3(0.12, 1.0, 2.2)) * 0.9);
          vec3 nw = vec3(${f(G.noseHalf)}, ${f(NOSE_CONTACT_H + REF.h + G.noseRadius)}, ${f(G.noseS - REF.s)});
          sun = max(sun, max(blob(q, Lm, nw, vec3(0.13, 0.41, 0.41)), blob(q, Lm, nw + vec3(-0.27, 1.1, 0.0), vec3(0.11, 1.2, 0.12))));
        }
        sun *= 1.0 - uFar.y * smoothstep(${f(SHADOW.far[2])}, 1.0, (dot(vP, uAxis.xy) - uFar.x) / (uAxis.w - uFar.x));                 // a long way out: more sky, more dust, no hard end
        float s = p.z + 23.81, d = min(orbWing(a, s), max(a - 2.4, max(1.5 - s, s - 33.5)));
        float belly = smoothstep(2.6 + uHeight * 0.8, -3.2 - uHeight * 0.5, d) * 0.62 * exp(-max(uHeight, 0.0) * 0.11);
        float touch = max(contact(vec2(a, p.z), vec2(${f(G.track / 2)}, 0.0), vec2(0.82, 0.62)), contact(vec2(a, p.z), vec2(${f(G.noseHalf)}, ${f(G.noseS - REF.s)}), vec2(0.36, 0.42))) * low;
        // two independent lights go missing: the sun, and part of the sky. Where the sun gets in under her it still lights the ground, see SHADOW.lit
        vec3 k = mix(vec3(1.0), uTint, sun * uSun) * (1.0 - belly * mix(uLit, 1.0, sun)) * (1.0 - 0.75 * touch);
        k = pow(k, vec3(0.62));                                             // the frame buffer is display-referred
        float t = dot(atmTransmit(vW), vec3(0.3333));
        gl_FragColor = vec4(mix(vec3(1.0), k, t), 1.0);
      }`,
  });
  const g = new THREE.PlaneGeometry(2, 2), mesh = new THREE.Mesh(g, mat);
  mesh.name = 'orbiter-shadow'; mesh.frustumCulled = false; mesh.renderOrder = SHADOW.renderOrder; mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false;

  return {
    mesh, tint: u.uTint.value,
    /** Unit vector to the sun as this shadow has it (world), valid after update(). */
    sun: _l,
    /** 0..1: how much sun there is to block. */
    get sunLeft() { return u.uSun.value; },
    /** pos: reference point, qInv: world -> body, toSun: unit vector to the sun (world), brake: 0..1 how far the rudder is split, flood: xenon wash on the ground here. */
    update(pos, groundY, qInv, toSun, env, gearPos, brake = 0, flood = 0) {
      const H = pos.y - groundY, deck = clamp01(env?.clouds?.deck || 0), L = _l.copy(toSun); if (deck > 0) L.lerp(UP, SHADOW.lean * deck).normalize(); // light through a closed deck comes from everywhere, mostly from above
      const fade = clamp01((L.y - SHADOW.rise[0]) / (SHADOW.rise[1] - SHADOW.rise[0])), high = 1 - clamp01((H - SHADOW.maxHeight * 0.4) / (SHADOW.maxHeight * 0.6)), low = clamp01((SHADOW.far[0] - L.y) / (SHADOW.far[0] - SHADOW.far[1]));
      const on = H > -3 && H < SHADOW.maxHeight && (fade > 0 || H < 25);
      mesh.visible = on; if (!on) return;
      if (L.y < SHADOW.flat) { L.y = SHADOW.flat; L.normalize(); }
      const hl = Math.hypot(L.x, L.z) || 1e-6, cot = hl / L.y, run = H * cot, lost = clamp01((H * (cot - SHADOW.reach[0]) - SHADOW.reach[1]) / SHADOW.reach[2]);
      u.uAxis.value.set(-L.x / hl, -L.z / hl, H < 14 ? Math.min(-24, run - 24) : run - 24 - H * 0.02, run + 25 + 17 * cot + H * 0.02); u.uFar.value.set(run, low);
      const m = u.uToBody.value; m.setFromMatrix4(_m.makeRotationFromQuaternion(qInv));
      u.uSunB.value.copy(L).applyQuaternion(qInv); u.uHeight.value = H; u.uSoft.value = deck * Math.min(SHADOW.soft[2], SHADOW.soft[0] + SHADOW.soft[1] * Math.max(0, H)); u.uSplit.value = brake; u.uGear.value = gearPos > 0.98 ? 1 : 0;
      // what is left of the light where the sun (or moon) is blocked: the sky, and at night the floodlights, which drown a moon shadow
      const d = env?.lightColor, a = env?.ambientSky;
      if (d && a) { const T = u.uTint.value, y = Math.max(L.y, SHADOW.grain[0]); T.set(left(d.r, y, a.r + 2.55 * flood), left(d.g, y, a.g + 2.95 * flood), left(d.b, y, a.b + 3.5 * flood)); if (low > 0) { const m = 0.3 * T.x + 0.5 * T.y + 0.2 * T.z, k = SHADOW.grain[1] * low; T.x += (m - T.x) * k; T.y += (m - T.y) * k; T.z += (m - T.z) * k; } }
      const T = u.uTint.value, k = u.uSun.value = fade * high * (1 - lost) * (1 - SHADOW.overcast * deck), sky = Math.min(T.x, T.y, T.z);
      u.uLit.value = 1 - k * (1 - SHADOW.lit * (sky + (1 - sky) * Math.max(deck, clamp01(env?.night || 0))));
      const e = mesh.matrixWorld.elements; e[0] = e[5] = e[10] = e[15] = 1; e[12] = pos.x; e[13] = groundY + 0.03; e[14] = pos.z;
    },
    dispose() { g.dispose(); mat.dispose(); },
  };
}
/** Share of the light that is left on the ground without a sun of strength x at height y, w = everything else. */
const left = (x, y, w) => 1 - SHADOW.strength * (x * y / (x * y + w + 1e-4));
const clamp01 = (x) => Math.min(1, Math.max(0, x)), _m = new THREE.Matrix4(), _l = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

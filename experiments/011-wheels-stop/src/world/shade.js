// Light shared by every ground-like surface: sun or moon, sky, cloud shadow, and the xenon floodlights at night.
// One uniform object by reference, one GLSL chunk, so grass, concrete, roads and buildings always match at their edges.
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './atmosphere.js';

export const shadeUniforms = {
  uSun: { value: new THREE.Vector3(0, 1, 0) },        // direction to the brighter of sun and moon
  uSunCol: { value: new THREE.Vector3(3, 3, 3) },
  uSkyCol: { value: new THREE.Vector3(0.6, 0.8, 1) },
  uGndCol: { value: new THREE.Vector3(0.3, 0.3, 0.3) },
  uNight: { value: 0 },                               // 0..1, town lights
  uLights: { value: 0 },                              // 0..1, field lighting
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(3, 0) },
  // xenon banks: x, z of the left and right trailer, distance they reach, strength
  uXenon: { value: new THREE.Vector4(-78, 78, 40, 0) },
  // the convoy's floodlights round a stopped orbiter at night: x, z of the middle, 1 / reach^2, strength (0 = not there)
  uPool: { value: new THREE.Vector4(0, 0, 1, 0) },
  uPoolCol: { value: new THREE.Vector3() },
};

export function setShade(env, xenon) {
  const u = shadeUniforms, v = (t, c) => t.value.set(c.r, c.g, c.b);
  u.uSun.value.set(env.lightDir.x, env.lightDir.y, env.lightDir.z).normalize();
  v(u.uSunCol, env.lightColor); v(u.uSkyCol, env.ambientSky); v(u.uGndCol, env.ambientGround);
  u.uNight.value = env.night; u.uLights.value = env.lights;
  u.uWind.value.set(env.wind?.x ?? 3, env.wind?.z ?? 0);
  u.uXenon.value.w = xenon; u.uPool.value.w = 0;
}

/** Xenon wash in plain JS, the same shape as floodAt() in GLSL: 0..~1.2 at a point, for lighting the orbiter. */
export function floodAt(x, y, z) {
  const q = shadeUniforms.uXenon.value;
  if (q.w <= 0) return 0;
  let s = 0;
  for (let k = 0; k < 2; k++) {
    const dx = x - (k ? q.y : q.x), dz = q.z - z; // dz + = down the runway from the lamps
    const r = Math.hypot(dx, dz); if (dz < 1) continue;
    const a = (dx + (k ? 0.05 : -0.05) * dz) / dz;
    const t1 = Math.min(1, Math.max(0, (r - 25) / 170));
    s += Math.exp(-a * a * 9) * (t1 * t1 * (3 - 2 * t1)) / (1 + (r / 500) ** 2) * Math.exp(-(Math.max(0, y - 14 - r * 0.05) ** 2) / (60 + r * r * 0.004));
  }
  return s * q.w;
}

export const SHADE_GLSL = /* glsl */`
#ifndef SHADE_GLSL
#define SHADE_GLSL
${ATMOSPHERE_GLSL}
uniform vec3 uSun, uSunCol, uSkyCol, uGndCol;
uniform float uNight, uLights, uTime;
uniform vec2 uWind;
uniform vec4 uXenon, uPool;
uniform vec3 uPoolCol;
#define XENON_COL vec3(2.15, 2.50, 2.98)

// Wash of the xenon trailers: from behind the landing threshold down the runway, spilling over the grass on both sides.
float floodOne(vec2 d, float toe, float y) {
  if (d.y < 1.0) return 0.0;
  float a = (d.x + toe * d.y) / d.y, r2 = dot(d, d), r = sqrt(r2), up = max(y - 14.0 - r * 0.05, 0.0);
  return exp(-a * a * 9.0) * smoothstep(25.0, 195.0, r) / (1.0 + r2 * 4.0e-6) * exp(-up * up / (60.0 + r2 * 0.004));
}
float floodAt(vec3 p) {
  if (uXenon.w <= 0.0 || p.z > uXenon.z || p.z < -3200.0) return 0.0;
  return uXenon.w * (floodOne(vec2(p.x - uXenon.x, uXenon.z - p.z), -0.05, p.y) + floodOne(vec2(p.x - uXenon.y, uXenon.z - p.z), 0.05, p.y));
}

// Matt surface. occ = how much sun reaches it (crown shadows etc.)
vec3 shadeMatt(vec3 albedo, vec3 n, vec3 p, float occ) {
  float nl = max(dot(n, uSun), 0.0);
  vec3 light = uSunCol * (nl * occ * atmCloudShadow(p)) + mix(uGndCol, uSkyCol, 0.5 + 0.5 * n.y) * (0.45 + 0.55 * occ);
  light += XENON_COL * floodAt(p);
  if (uPool.w > 0.0) { vec2 q = p.xz - uPool.xy; light += uPoolCol * (uPool.w * exp(-dot(q, q) * uPool.z)); }
  return albedo * light * 0.31831;
}
#endif
`;

/** Uniform block for a ShaderMaterial: shared ones by reference plus its own. */
export const shadedUniforms = (own = {}) => ({ ...atmosphereUniforms, ...shadeUniforms, ...own });

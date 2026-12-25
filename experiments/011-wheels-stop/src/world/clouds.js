// Clouds: scattered cumulus or a stratus deck. Three draw calls, four while inside a cloud.
//
//   const clouds = createClouds({ env, quality })          setAtmosphere(env) must have been called first (createSky does)
//   scene.add(clouds.group);  clouds.update(camera, dt, t, velocity, snap) every frame
//        velocity {x,y,z} m/s of the camera (optional) drives the streaks inside cloud; snap = true after a camera cut
//   clouds.inCloud            0..1 how thick the cloud around the camera is right now (audio, shake)
//   clouds.densityAt(x,y,z)   the same for any point
//   clouds.keepOff(m)         none that is nearer to the camera than this: the map in the menu looks at what lies under them. 0 = all of them
//   clouds.setEnv(env), clouds.setQuality(q), clouds.dispose()
//
// How it stays cheap and pretty:
//   near   soft billboards ("puffs"), 5-14 per cloud, drawn from a baked atlas with six-way lighting, so they relight for any sun and
//          their rims glow against it. Sorted back to front by a counting sort, only when the camera has moved ~40 m; the only per-sort upload
//          is one small index buffer, everything else sits in a data texture.
//   far    clouds lose puffs with distance: skirts first, then towers, until one puff, grown a little, stands for the whole cloud, out to 90 km.
//          Behind that, and for an overcast, a flat sheet shows a top-down picture of the very same clouds.
//   ground the same picture is the cloud-shadow map every applyAtmosphere() material reads.
//   inside puffs fade out before they can slice the camera, and a depth-tested veil at 95 m whites out everything behind the orbiter.
// Transparent draw order: clouds use renderOrder -20..-18 when the camera is below them and 5..7 above. Things that must draw over clouds
// near the camera (smoke, vapour, chute) should use renderOrder >= 10.
import * as THREE from 'three';
import { makeRng } from '../shared/rng.js';
import { clamp, lerp, smoothstep } from '../shared/math.js';
import { ATMOSPHERE_GLSL, atmosphereUniforms, cloudMask, setCloudOffset, setCloudShadow, cloudShadowIs } from './atmosphere.js';
import { bakeNoiseTile, bakePuffAtlas } from './skynoise.js';
import { sliced } from './sliced.js';

export const CLOUDS = {
  tile: 48000,        // m, the field repeats with this period (broken up by cloudMask)
  mapSize: 768,       // texels across the tile
  veilDist: 95,       // m from the camera: further than the orbiter in chase view
  drift: 0.35,        // share of the true wind that moves the field: enough to live, not enough to wander over the approach
  resort: 40,         // m of camera travel between sorts; more when the clouds are far below or above
  reach: 90000,       // m, no billboard is drawn beyond
  small: 170,         // a cloud of radius r is drawn out to r times this: about where it is five pixels tall
  sheet: [50000, 82000], // m over which the picture of the scattered clouds fades in under the last billboards
  // How dark a cumulus shades the ground, and the mip of the map that gives its edge. On bright dry ground the full shade is lit by nothing but blue sky and
  // read as a pond of slate; and out there the clouds hang two miles up, too high for a sharp edge.
  shadow: { ksc: { dark: 0.72, soft: 0 }, edw: { dark: 0.52, soft: 1.3 }, wsh: { dark: 0.52, soft: 1.3 } },
  quality: {          // far = radius (m) within which clouds have all their detail, max = billboards
    low: { far: 7000, max: 3000 }, medium: { far: 11500, max: 4500 }, high: { far: 18000, max: 7000 }, ultra: { far: 22500, max: 10000 },
  },
};
const L = CLOUDS.tile, ROW = 64, TEX = 3, COPIES = 5, MID = 2.4; // MID: the towers of a cloud are drawn this many times further than its skirts; the tile is laid COPIES x COPIES times round the camera
const setRgb = (v, c, k) => v.set(c.r * k, c.g * k, c.b * k);

// Shared start of both puff programs: fetch the instance, wrap it round the camera, build the billboard.
const PUFF_PLACE = /* glsl */`
attribute float aId;
uniform highp sampler2D uPuffs;
uniform vec2 uDrift;
uniform float uFar, uClear;
vec4 a, b, c; vec3 p, n, r2, u2; float R, dist, fade;
bool place() {
  int k = int(aId + 0.5), id = k / ${COPIES ** 2}, x = (id % ${ROW}) * ${TEX}, y = id / ${ROW}; k -= id * ${COPIES ** 2}; // billboard, and which copy of the tile
  a = texelFetch(uPuffs, ivec2(x, y), 0); b = texelFetch(uPuffs, ivec2(x + 1, y), 0); c = texelFetch(uPuffs, ivec2(x + 2, y), 0);
  vec2 d = a.xy + uDrift - cameraPosition.xz;
  d += ${L.toFixed(1)} * (vec2(k % ${COPIES}, k / ${COPIES}) - ${(COPIES - 1) / 2}.0 - floor(d / ${L.toFixed(1)} + 0.5));
  p = vec3(cameraPosition.x + d.x + a.z, b.x, cameraPosition.z + d.y + a.w);
  float grow = b.w > 100.0 ? smoothstep(${MID.toFixed(1)} * 0.7, ${MID.toFixed(1)}, distance(p, cameraPosition) / uFar) : 0.0;  // the last one left fills in for the others, and sinks so that the flat base cuts it
  R = b.y * (1.0 + 0.36 * grow); p.y -= b.y * 0.3 * grow;
  vec4 eye = viewMatrix * vec4(p, 1.0); vec2 edge = abs(vec2(projectionMatrix[0][0] * eye.x + projectionMatrix[2][0] * eye.z, projectionMatrix[1][1] * eye.y + projectionMatrix[2][1] * eye.z));
  if (max(edge.x + eye.z - R * 1.3 * (projectionMatrix[0][0] + 1.0), edge.y + eye.z - R * 1.3 * (projectionMatrix[1][1] + 1.0)) > 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return false; } // out of the picture, as most are
  n = cameraPosition - p; dist = max(length(n), 1.0); n /= dist;
  float reach = min(b.w > 100.0 ? b.w : b.w * uFar, uClear);
  fade = c.z * smoothstep(0.55, 1.6, dist / R) * (1.0 - smoothstep(0.76, 1.0, dist / reach));
  if (fade < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return false; }
  // Billboard frame hung on the camera's own horizontal right axis: no spin overhead or underfoot, and no roll when the wings bank.
  vec3 side = normalize(vec3(viewMatrix[0][0], 1e-5, viewMatrix[2][0]));
  vec3 up = normalize(cross(n, side)), right = cross(up, n);
  float cs = cos(b.z), sn = sin(b.z);
  r2 = right * cs + up * sn; u2 = up * cs - right * sn;
  return true;
}
`;

// Depth only: the fully opaque heart of each puff, drawn before everything else so nothing behind it is ever shaded.
const CORE_VERT = /* glsl */`
uniform float uCore[32];
${PUFF_PLACE}
void main() {
  if (!place()) return;
  if (fade < 0.995 || dist > uFar) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int v = int(fract(c.w) * 4.0);
  vec2 q = position.z < 0.0 ? vec2(0.0) : position.xy * uCore[v * 8 + int(position.z)];
  vec2 g = vec2(r2.y, u2.y) * R * 1.12;
  float room = p.y + dot(q, g) - (floor(c.w) + 95.0);        // stay clear of the frayed cloud base
  if (p.y < floor(c.w) + 100.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (room < 0.0) q -= g * room / max(dot(g, g), 1e-3);
  vec3 w = p + (r2 * q.x + u2 * q.y) * R * 1.12 - n * (R * 0.03 + dist * dist * 1.2e-7);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const PUFF_VERT = /* glsl */`
uniform vec3 uLight, uSunCol, uSkyCol, uGroundCol;
varying vec2 vUv;
varying vec3 vSunP, vSunN, vUpP, vUpN, vSun, vSky, vBase, vT, vS;
varying vec4 vFade; // opacity, height above cloud base, detail offset, closeness
${ATMOSPHERE_GLSL}
${PUFF_PLACE}
void main() {
  if (!place()) return;
  vec2 q = position.xy;
  vec3 w = p + (r2 * q.x + u2 * q.y) * R * 1.12;
  float v = floor(fract(c.w) * 4.0);
  vUv = (q * 0.495 + 0.5 + vec2(mod(v, 2.0), floor(v * 0.5))) * 0.5;
  // Light and sky direction in sprite space, squared so the six weights sum to one.
  vec3 l = vec3(dot(uLight, r2), dot(uLight, u2), -dot(uLight, n)), s = vec3(r2.y, u2.y, -n.y);
  vSunP = max(l, 0.0); vSunP *= vSunP; vSunN = max(-l, 0.0); vSunN *= vSunN;
  vUpP = max(s, 0.0); vUpP *= vUpP; vUpN = max(-s, 0.0); vUpN *= vUpN;
  float mu = max(l.z, 0.0), rim = mu * mu * mu; rim *= rim;
  vSun = uSunCol * c.x * (1.0 + 2.6 * rim);
  vSky = uSkyCol * c.y; vBase = uSkyCol * (0.20 + 0.12 * c.y) + uGroundCol * (0.35 + 0.35 * (1.0 - c.y)) + uSunCol * 0.085;
  vT = atmTransmit(w); vec3 vd = w - cameraPosition;
  vS = atmSky(normalize(vd), cameraPosition.y) * (1.0 - vT);
  vFade = vec4(fade, w.y - floor(c.w), fract(c.w * 17.0), 1.0 - smoothstep(1.2, 3.2, dist / R));
  // Same pixel, but on the sphere of radius dist: the sprite then never lies behind it, while its core (a tangent plane) never lies in
  // front of it. So depth agrees with the sort order and a core can only hide puffs that are drawn before it.
  // Only depth is replaced; x, y and w stay those of the flat sprite so its texture is not warped.
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  vec4 s4 = projectionMatrix * viewMatrix * vec4(cameraPosition + vd * (dist / max(length(vd), 1.0)), 1.0);
  if (gl_Position.w > 1.0) gl_Position.z = s4.z / s4.w * gl_Position.w;
}`;

const PUFF_FRAG = /* glsl */`
uniform sampler2D uLitA, uLitB, uNoise;
varying vec2 vUv;
varying vec3 vSunP, vSunN, vUpP, vUpN, vSun, vSky, vBase, vT, vS;
varying vec4 vFade;
void main() {
  float bias = vFade.w * 3.5;                               // up close go to a softer mip: no hard outlines sweeping past
  vec4 a = texture2D(uLitA, vUv, bias); vec3 b = texture2D(uLitB, vUv, bias).rgb; // both before the discard: afterwards the mip level would be anybody's guess
  float n = texture2D(uNoise, vUv * 3.0 + vFade.z).g;
  float al = clamp(a.a * 1.45 - (1.0 - n) * 0.42 * (1.6 - a.a), 0.0, 1.0);
  al = mix(al, al * al * (3.0 - 2.0 * al), vFade.w) * vFade.x; // exactly 1 from a.a = 0.93 up, see core
  al *= smoothstep(-25.0, 45.0, vFade.y + (n - 0.5) * 80.0); // every cloud of the day shares one flat base
  if (al < 0.006) discard;
  float sun = dot(a.rgb, vSunP) + dot(b, vSunN), sky = dot(a.rgb, vUpP) + dot(b, vUpN);
  float belly = 0.66 + 0.34 * smoothstep(0.0, 420.0, vFade.y);
  vec3 col = (vSun * sun * (0.86 + 0.28 * n) + vSky * sky + vBase) * belly;
  gl_FragColor = vec4(col * vT + vS, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * al, al);
}`;

const SHEET_VERT = /* glsl */`
uniform float uY;
varying vec3 vP, vT, vS;
${ATMOSPHERE_GLSL}
void main() {
  vP = vec3(cameraPosition.x + position.x, uY, cameraPosition.z + position.z);
  vec3 v = vP - cameraPosition; vT = atmTransmit(vP); vS = atmSky(v / max(length(v), 1.0), cameraPosition.y) * (1.0 - vT); // the rings are narrow enough for the air to be worked out here
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
const SHEET_FRAG = /* glsl */`
varying vec3 vP, vT, vS;
uniform sampler2D uMap, uNoise;
uniform vec3 uLight, uSunCol, uSkyCol, uGroundCol;
uniform vec2 uDrift;
uniform vec4 uSheet;  // near fade start, end, 1 = deck, -
${ATMOSPHERE_GLSL}
// Billowy detail finer than the map. The caller names the mip, so this may stand in branches.
#define BIG(q) textureLod(uNoise, (q) * ${(11 / L).toExponential(6)}, nl).g
void main() {
  vec3 v = vP - cameraPosition; float d = length(v); v /= d;
  float reach = (1.0 - smoothstep(85000.0, 128000.0, d)) * smoothstep(uSheet.x, uSheet.y, d);
  reach *= mix(smoothstep(0.02, 0.13, abs(v.y)), smoothstep(0.0, 0.006, abs(v.y)) * smoothstep(70.0, 150.0, d), uSheet.z); // a deck never slices the orbiter in chase view
  if (reach < 0.005) discard;
  // The layer is seen flat, so a pixel covers more of it lengthwise. Scattered clouds are far away here: one soft white patch each, never a sparkle.
  vec2 q = vP.xz - uDrift; float flat_ = 1.0 / max(abs(v.y), 0.01), px = d * 1.1e-3 * mix(2.0 * flat_, sqrt(flat_), uSheet.z);
  vec4 m = textureLod(uMap, q * ${(1 / L).toExponential(6)}, max(log2(px * ${(CLOUDS.mapSize / L).toExponential(4)}), 0.0));
  float n = 0.5, relief = 0.0, broad = 0.0, dens = min(m.r * atmCloudMask(q) * 1.25, 1.0), lit = m.g, hgt = m.b, shade = dens;
  if (uSheet.z > 0.5) {
    float nl = max(log2(px * ${(256 * 11 / L).toExponential(4)}), 0.0), fine = max(1.12 * exp(-d * 5e-5) - 0.12, 0.0), n1 = BIG(q); n = n1;
    if (fine > 0.0) n = mix(n1, 0.5 * n1 + 0.5 * textureLod(uNoise, q * ${(53 / L).toExponential(6)} + 0.31, nl + 2.27).g, fine);
    dens = clamp(m.r * 1.5 - (1.0 - n) * 0.35 * (1.0 - m.r), 0.0, 1.0); shade = m.a; if (v.y < 0.0) relief = n1 - BIG(q + uLight.xz * 200.0); // m.a = density before the holes were closed: where the light comes through
    // From twenty kilometres up so much of the deck is in sight that the billows show how often they repeat. A second look at them, turned and three times as wide, breaks the pattern up.
    float up = smoothstep(6000.0, 14000.0, cameraPosition.y); if (up > 0.0) broad = up * (textureLod(uNoise, mat2(0.8, -0.6, 0.6, 0.8) * q * ${(3.7 / L).toExponential(6)} + 0.17, max(nl - 1.57, 0.0)).g - 0.5);
  }
  float a = dens * reach;
  if (a < 0.006) discard;
  vec3 col;
  if (v.y < 0.0) {        // tops, from above
    float l2 = clamp(lit * mix(0.56 + 0.44 * n, 0.44 + 0.40 * n, uSheet.z) + relief * 0.62, 0.06, 1.0) * (1.0 + 0.45 * broad);
    col = uSunCol * l2 + uSkyCol * (0.30 + 0.35 * hgt) + uGroundCol * 0.1;
  } else {                // bellies, from below: light leaks through the thin parts, most of all round the sun
    float mu = max(dot(v, uLight), 0.0), g = 1.0 / (1.0 + 14.0 * (1.0 - mu)), thin = 1.0 - shade * (0.62 + 0.38 * n);
    vec3 sunIn = mix(uSunCol, vec3(dot(uSunCol, vec3(0.3, 0.6, 0.1))), 0.6);  // light that has bounced through a cloud loses its tint
    col = sunIn * (0.08 + 0.26 * thin + 1.1 * g * g * thin) + uSkyCol * (0.28 + 0.26 * thin) + uGroundCol * 0.35;
    // Low over the horizon it is the flank of a heap cloud that shows, not its floor, and that is white or grey like the puffs nearby.
    float flank = (1.0 - uSheet.z) * smoothstep(0.45, 0.12, v.y), facing = 0.5 - 0.5 * dot(v.xz, uLight.xz) / max(length(v.xz) * length(uLight.xz), 1e-3);
    col = mix(col, mix(sunIn, uSunCol, smoothstep(0.5, 0.15, uLight.y)) * (0.38 + 0.24 * facing) + uSkyCol * 0.42, 0.88 * flank);
  }
  gl_FragColor = vec4(col * vT + vS, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

const VEIL_VERT = /* glsl */`
varying vec3 vRay;
void main() {
  vec3 v = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * v;
  vec4 c = projectionMatrix * vec4(0.0, 0.0, -${CLOUDS.veilDist.toFixed(1)}, 1.0);
  gl_Position = vec4(position.xy, c.z / c.w, 1.0);
}`;
const VEIL_FRAG = /* glsl */`
varying vec3 vRay;
uniform sampler2D uNoise;
uniform vec3 uLight, uSunCol, uSkyCol, uVelDir;
uniform vec3 uVeil; // thickness, streak phase, streak strength
void main() {
  vec3 d = normalize(vRay);
  // Polar coordinates about the direction of flight: noise that slides outward along log(radius) reads as rushing past wisps.
  float c = dot(d, uVelDir);
  vec3 ax = normalize(cross(uVelDir, vec3(0.13, 1.0, 0.07))), ay = cross(ax, uVelDir);
  float rad = log(sqrt(max(1.0 - c * c, 1e-5)) / (1.001 + c));
  float ang = atan(dot(d, ay), dot(d, ax)) * 0.3183099; // -1..1 round the axis; integer multiples keep the seam closed
  float s1 = textureLod(uNoise, vec2(rad * 0.16 - uVeil.y, ang * 1.5), 0.0).r, s2 = textureLod(uNoise, vec2(rad * 0.10 - uVeil.y * 1.9 + 0.4, ang * 3.0), 0.0).g; // the finest level is fine enough; derivatives would jump at the seam
  float s = (s1 * 0.6 + s2 * 0.4 - 0.5) * uVeil.z * smoothstep(0.0, 0.25, 1.0 - abs(c));
  float a = clamp(uVeil.x * (1.04 + s * 0.9 * (1.3 - uVeil.x)), 0.0, 1.0);
  float mu = max(dot(d, uLight), 0.0);
  vec3 col = uSunCol * (0.44 + 0.18 * d.y + 0.35 * mu * mu * mu) + uSkyCol * (0.60 + 0.25 * d.y);
  col *= 1.0 + s * 0.55;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

/**
 * A thinly covered sky (cover below LOOSE.below). Every cloud stands alone against the ground here, so it has to look like one by itself: the recipe for
 * crowded skies in growField, a heap of balls about a middle, scattered hundreds of separate popcorn over the coast. These are longer than wide, lie
 * along the wind, are flat unless they are big, and grow into each other instead of side by side. High thin layers become stretched patches.
 */
const LOOSE = { below: 0.19, deep: 1200, deepBelow: 0.24 /* a deep layer has big clouds, so more sky between them: it counts as thin up to here */, min: 450, row: 54, one: 130 /* a cloud of radius r is a row of three puffs out to r times 54, twelve pixels tall by then, and one puff to r times 130 */ };
function growLoose(env, rng, clouds, P) {
  const { cover, baseM, topM } = env.clouds, thick = topM - baseM, want = cover * 1.05 * L * L, veil = baseM > 2800 && thick < 700, wind = Math.atan2(env.wind.z, env.wind.x);
  let area = 0, guard = 0;
  while (area < want && guard++ < 4000 && clouds.length < 900) {
    const r = veil ? 560 + 620 * rng() ** 1.6 : LOOSE.min + 850 * rng() ** 1.7 * clamp(thick / 900, 0.75, 1.2); let x, z;
    if (clouds.length > 5 && rng() < 0.6) { const c = rng.pick(clouds), a = wind + rng.range(-0.9, 0.9) + (rng() < 0.5 ? Math.PI : 0), d = (c.r + r) * rng.range(0.45, 0.9); x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } else { x = rng() * L; z = rng() * L; }
    x = ((x % L) + L) % L; z = ((z % L) + L) % L;
    if (inTheWay(x, z, r) && rng() < 0.72 - cover * 0.5) { area += Math.PI * r * r * 0.4; continue; }
    const tall = Math.min(thick, r * (veil ? 0.56 : lerp(0.58, 1.05, smoothstep(500, 1000, r)) * rng.range(0.9, 1.1))), big = Math.min(r * 0.5, tall * 0.88), first = P.length / 6, n = Math.round(clamp(6 + r / 110, 10, 15));
    const ax = wind + rng.range(-0.55, 0.55), ca = Math.cos(ax), sa = Math.sin(ax), wide = veil ? rng.range(0.4, 0.62) : rng.range(0.5, 0.78), long = veil ? 1.05 : 1.2;
    for (let i = 0; i < n; i++) {
      // The middle, one to each side of it, then the filling and the ragged rim. u, w = place along and across in halves of the outline.
      const a = i * 2.4 + rng() * 1.1, q = i === 0 ? 0 : i < 3 ? 0.5 : Math.sqrt(lerp(0.12, 0.92, (i - 2) / (n - 2))) * rng.range(0.85, 1.05), u = i === 0 ? 0 : i < 3 ? (i * 2 - 3) * rng.range(0.42, 0.54) : Math.cos(a) * q, w = i === 0 ? 0 : i < 3 ? rng.range(-0.35, 0.35) : Math.sin(a) * q;
      const pr = big * (i === 0 ? 1 : i < 3 ? rng.range(0.74, 0.92) : lerp(0.88, 0.54, q)) * (i < 3 ? 1 : rng.range(0.85, 1.15));
      const y = baseM + pr * 0.26 + Math.max(0, tall - pr * 1.12) * Math.max(0, 1 - q * q * 1.25) * (i < 3 ? 0.62 : rng.range(0.15, 1));
      const du = u * r * long, dw = w * r * wide; P.push(x, z, du * ca - dw * sa, du * sa + dw * ca, y, pr);
    }
    clouds.push({ x, z, r, first, count: n, row: r * LOOSE.row, one: r * LOOSE.one }); area += Math.PI * r * r * long * wide;
  }
}
/** Would a cloud here sit between the pilot and the runway on final? */
const inTheWay = (x, z, r) => { const wx = x - L * Math.round(x / L), wz = z - L * Math.round(z / L); return Math.abs(wx) < 500 + r && wz > -1500 - r && wz < 9500 + r; };

/** Places clouds and their puffs in one tile. Returns flat arrays; pure and deterministic per seed. */
function growField(env) {
  const { cover, baseM, topM, kind } = env.clouds, rng = makeRng(env.seed || 1), thick = topM - baseM;
  const clouds = []; // {x, z, r, first, count, row = m out to which its first three puffs are drawn, 0 = as the quality says, one = the same for the last one left}
  const P = [];      // per puff: cloudX, cloudZ, dx, dz, y, r
  const addPuff = (cx, cz, dx, dz, y, r) => P.push(cx, cz, dx, dz, y, r);
  if (kind === 'cumulus' && cover < (thick > LOOSE.deep ? LOOSE.deepBelow : LOOSE.below)) growLoose(env, rng, clouds, P);
  else if (kind === 'cumulus') {
    let area = 0; const want = cover * 0.95 * L * L; let guard = 0;
    while (area < want && guard++ < 4000 && clouds.length < 900) {
      // Clusters: most clouds are born beside another one, with clear lanes between groups.
      let x, z;
      const r = 230 + 900 * Math.pow(rng(), 2.1) * clamp(thick / 900, 0.6, 1.3);
      if (clouds.length > 8 && rng() < 0.62) { const c = rng.pick(clouds), a = rng() * 6.2832, d = (c.r + r) * rng.range(0.85, 1.7); x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } else { x = rng() * L; z = rng() * L; }
      x = ((x % L) + L) % L; z = ((z % L) + L) % L;
      // Weather minimums, more or less: with scattered cloud most of what would sit between the pilot and the runway on final is left out.
      // Every so often one stays, because punching through it is half the fun.
      if (inTheWay(x, z, r) && rng() < 0.72 - cover * 0.5) { area += Math.PI * r * r * 0.4; continue; }
      const tall = Math.min(thick, r * rng.range(0.9, 1.7)), first = P.length / 6, n = Math.round(clamp(6 + r / 85, 6, 15)), ax = rng() * 3.1416, ex = rng.range(0.62, 1);
      // Core towers first (largest), then the skirt that makes the flat base; order is also the order in which detail is dropped with distance.
      for (let i = 0; i < n; i++) {
        const f = i / n, a = i * 2.4 + rng() * 1.2, core = i < 3 || rng() < 0.32, rad = i === 0 ? 0 : r * (core ? 0.45 : 0.98) * Math.sqrt(0.25 + 0.75 * f) * rng.range(0.75, 1.05);
        const pr = r * (core ? lerp(0.60, 0.36, f) : lerp(0.46, 0.27, f)) * rng.range(0.85, 1.15);
        const room = Math.max(0, tall * (1 - 0.45 * f) - pr * 0.7), y = baseM + pr * (core ? 0.45 : 0.24) + (core ? room * (i === 0 ? 0.8 : rng.range(0.25, 0.95)) : room * 0.12 * rng());
        const ca = Math.cos(a) * rad, sa = Math.sin(a) * rad * ex; // stretched along one axis, so clouds are not all round
        addPuff(x, z, ca * Math.cos(ax) - sa * Math.sin(ax), ca * Math.sin(ax) + sa * Math.cos(ax), y, pr);
      }
      clouds.push({ x, z, r, first, count: n, row: 0, one: r * CLOUDS.small }); area += Math.PI * r * r * 0.8;
    }
  }
  return { clouds, P, baseM, topM };
}

/** Overcast: the map is a thresholded noise sheet; puffs become swells breaking through its top. */
function addDeck(f, e) {
  if (e.clouds.kind !== 'deck') return;
  const rng = makeRng(e.seed + 5), th = f.topM - f.baseM;
  for (let i = 0; i < 2600; i++) { const r = (220 + 480 * rng() ** 2) * clamp(th / 500, 0.7, 1.5); f.P.push(rng() * L, rng() * L, 0, 0, f.topM - 90 - r * rng.range(0.25, 0.7), r); }
}

const N = CLOUDS.mapSize;
/** Bilinear density lookup in field coordinates. */
function densityMap(map, x, z) {
  const u = ((x / L) % 1 + 1) % 1 * N, v = ((z / L) % 1 + 1) % 1 * N, ix = u | 0, iz = v | 0, fx = u - ix, fz = v - iz, x1 = (ix + 1) % N, z1 = (iz + 1) % N;
  return ((map[(iz * N + ix) * 4] * (1 - fx) + map[(iz * N + x1) * 4] * fx) * (1 - fz) + (map[(z1 * N + ix) * 4] * (1 - fx) + map[(z1 * N + x1) * 4] * fx) * fz) / 255;
}

/** From this cover on an overcast has no holes left. */
const CLOSED = [0.80, 0.88];

/** Top-down picture of the tile, RGBA: density, sunlight on the tops, height, and in a deck the density before its holes were closed. */
function* bakeMap(e, dir, P, count) {
  const { baseM, topM, kind, cover } = e.clouds, th = Math.max(topM - baseM, 100), m = N / L, noise = bakeNoiseTile(), M = noise.size, nd = noise.data;
  const map = new Uint8Array(N * N * 4), den = new Uint8Array(N * N), hgt = new Float32Array(N * N), deck = kind === 'deck', breath = 64;
  if (kind === 'none') return map;
  if (deck) {
    const hist = new Uint32Array(256), o3 = M / N; let i = 0;
    const smp = (x, y, f, c) => { const u = x * o3 * f, v = y * o3 * f, ix = u | 0, iy = v | 0, fx = u - ix, fy = v - iy, a = ((iy % M) * M), b = (((iy + 1) % M) * M), x0 = ix % M, x1 = (ix + 1) % M;
      return ((nd[(a + x0) * 4 + c] * (1 - fx) + nd[(a + x1) * 4 + c] * fx) * (1 - fy) + (nd[(b + x0) * 4 + c] * (1 - fx) + nd[(b + x1) * 4 + c] * fx) * fy) / 255; };
    for (let y = 0; y < N; y++) { if (y % breath === 0) yield; for (let x = 0; x < N; x++, i++) { const v = 0.5 * smp(x, y, 1, 0) + 0.3 * smp(x + 37, y, 2, 1) + 0.2 * smp(x, y + 91, 5, 1); hgt[i] = v; hist[Math.min(255, v * 255) | 0]++; } }
    let acc = 0, t = 255; while (t > 0 && acc < cover * N * N) acc += hist[t--];
    const cut = cover >= 0.985 ? -0.3 : t / 255, shut = smoothstep(CLOSED[0], CLOSED[1], cover);
    for (i = 0; i < N * N; i++) { const v = hgt[i], d = smoothstep(cut - 0.05, cut + 0.09, v); map[i * 4] = den[i] = Math.max(d, shut) * 255; map[i * 4 + 3] = d * 255; hgt[i] = d * th * (0.45 + 0.9 * clamp(v, 0, 1) - 0.1); }
  } else {
    for (let p = 0; p < count; p++) {
      if (p % 400 === 0) yield;
      const o = p * 6, cx = (P[o] + P[o + 2]) * m, cz = (P[o + 1] + P[o + 3]) * m, R = P[o + 5] * m * 1.02, top = P[o + 4] - baseM, R2 = R * R, rr = Math.ceil(R);
      for (let y = Math.floor(cz) - rr; y <= cz + rr; y++) for (let x = Math.floor(cx) - rr; x <= cx + rr; x++) {
        const dx = x + 0.5 - cx, dz = y + 0.5 - cz, xi = ((x % N) + N) % N, yi = ((y % N) + N) % N, i = yi * N + xi;
        const n = nd[(((yi * 2) % M) * M + ((xi * 2) % M)) * 4 + 1] / 255, s = 1 - (dx * dx + dz * dz) / R2 - (1 - n) * 0.45;
        if (s <= 0) continue;
        const h = top + P[o + 5] * 0.85 * Math.sqrt(s), d = den[i];
        den[i] = d + (255 - d) * Math.min(0.94, s * 1.9); if (h > hgt[i]) hgt[i] = h;
      }
    }
    yield; for (let i = 0; i < N * N; i++) map[i * 4] = den[i];
  }
  // Light the tops: slope toward the light, and an eight-step shadow march over the height field.
  const cell = L / N, hl = Math.hypot(dir.x, dir.z) || 1e-3, lx = dir.x / hl, lz = dir.z / hl, tan = Math.max(dir.y, 0.06) / hl;
  for (let y = 0, i = 0; y < N; y++) { if (y % breath === 0) yield; for (let x = 0; x < N; x++, i++) {
    if (den[i] === 0) { map[i * 4 + 1] = 200; continue; }
    const h = hgt[i], hx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N], hz = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
    const gx = -hx / (2 * cell) * 0.7, gz = -hz / (2 * cell) * 0.7, il = 1 / Math.sqrt(gx * gx + gz * gz + 1), nl = (gx * dir.x + dir.y + gz * dir.z) * il;
    let occ = 0;
    for (let s = 1; s <= 8; s++) { const st = s * 1.3, xi = (((x + lx * st) | 0) + N) % N, zi = (((y + lz * st) | 0) + N) % N, over = hgt[zi * N + xi] - h - st * cell * tan; if (over > occ) occ = over; }
    const lit = clamp(0.34 + 0.72 * nl, 0.12, 1) * (1 - 0.62 * clamp(occ / 260, 0, 1));
    map[i * 4 + 1] = lit * 255; map[i * 4 + 2] = clamp(h / th, 0, 1) * 255;
  } }
  return map;
}

/** Per-puff constants incl. how much sun and sky reach it through the rest of its cloud (static: the sun does not move during a mission). */
function* puffData(e, dir, field, P, count, lod, map) {
  const rows = Math.max(1, Math.ceil(count / ROW)), data = new Float32Array(rows * ROW * TEX * 4), rng = makeRng(e.seed + 99), base = e.clouds.baseM;
  const through = (o, a, b, dx, dy, dz) => { // optical depth from puff o through puffs a..b along a direction
    let tau = 0;
    for (let k = a; k < b; k++) { const p = k * 6; if (p === o) continue;
      const ex = P[p + 2] - P[o + 2], ey = P[p + 4] - P[o + 4], ez = P[p + 3] - P[o + 3], s = ex * dx + ey * dy + ez * dz; if (s < 0) continue;
      const m2 = ex * ex + ey * ey + ez * ez - s * s, r2 = P[p + 5] * P[p + 5]; if (m2 < r2) tau += 2 * Math.sqrt(r2 - m2) / 420; }
    return tau; };
  const deck = e.clouds.kind === 'deck';
  const put = (i, a, b, idx, at) => {
    const o = i * 6, t = i * TEX * 4, sun = deck ? 1 : 0.30 + 0.70 * Math.exp(-0.75 * through(o, a, b, dir.x, dir.y, dir.z)), sky = deck ? 1 : 0.45 + 0.55 * Math.exp(-0.6 * through(o, a, b, 0, 1, 0));
    data[t] = P[o]; data[t + 1] = P[o + 1]; data[t + 2] = P[o + 2]; data[t + 3] = P[o + 3];
    data[t + 4] = P[o + 4]; data[t + 5] = P[o + 5]; data[t + 6] = (rng() - 0.5) * 6.28; data[t + 7] = lod[i] = deck ? 0.5 : idx === 0 ? Math.min(CLOUDS.reach, field.clouds[at].one) : idx < 3 ? field.clouds[at].row || MID : idx < 6 ? 1 : 0.5; // how far it is drawn: m, or below 100 a share of q.far
    data[t + 8] = sun; data[t + 9] = sky; data[t + 10] = deck ? densityMap(map, P[o], P[o + 1]) : 1; data[t + 11] = Math.floor(deck ? e.clouds.topM - 130 : base) + rng() * 0.999;
  };
  if (deck) for (let i = 0; i < count; i++) put(i, 0, 0, 0);
  else for (let j = 0; j < field.clouds.length; j++) { const c = field.clouds[j]; if (j % 128 === 127) yield; for (let k = 0; k < c.count; k++) if (c.first + k < count) put(c.first + k, c.first, c.first + c.count, k, j); }
  return { data, rows };
}

/** Which light falls on the clouds: often still the sun when the ground has lost it. */
const litBySun = (e) => e.air.sunCloud[1] > e.lightColor.g * 0.5;

const works = new WeakMap();
/** Everything the clouds of an environment need, worked out in slices ahead of time; createClouds picks it up, or does it in one go. */
export function cloudWork(env) {
  let w = works.get(env);
  if (!w) works.set(env, w = sliced(function* () {
    const dir = litBySun(env) ? env.sunDir : env.lightDir, field = growField(env); addDeck(field, env); yield;
    const count = Math.min(field.P.length / 6, 65535), P = new Float32Array(field.P), lod = new Float32Array(count); field.P = null;
    const map = yield* bakeMap(env, dir, P, count), puffs = yield* puffData(env, dir, field, P, count, lod, map);
    return { field, count, P, lod, map, puffs };
  }));
  return w;
}

export function createClouds({ env, quality = 'high' }) {
  const group = new THREE.Group(); group.name = 'clouds';
  const atlas = bakePuffAtlas(), noise = bakeNoiseTile();
  const mk = (data, size, wrap) => { const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  const texA = mk(atlas.a, atlas.size, THREE.ClampToEdgeWrapping), texB = mk(atlas.b, atlas.size, THREE.ClampToEdgeWrapping), texN = mk(noise.data, noise.size, THREE.RepeatWrapping);
  const map = mk(new Uint8Array(N * N * 4), N, THREE.RepeatWrapping);

  const shared = {
    uLight: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() }, uSkyCol: { value: new THREE.Vector3() }, uGroundCol: { value: new THREE.Vector3() },
    uDrift: { value: new THREE.Vector2() }, uNoise: { value: texN },
  };
  const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

  // --- puffs
  // An octagon hugs the round sprites: a third less overdraw than a square.
  const OCT = 0.94, CUT = 0.42, quad = new Float32Array([-CUT, -OCT, 0, CUT, -OCT, 0, OCT, -CUT, 0, OCT, CUT, 0, CUT, OCT, 0, -CUT, OCT, 0, -OCT, CUT, 0, -OCT, -CUT, 0]);
  const pu = { ...atmosphereUniforms, ...shared, uPuffs: { value: null }, uFar: { value: 18000 }, uClear: { value: 9e4 }, uLitA: { value: texA }, uLitB: { value: texB } };
  const puffMat = new THREE.ShaderMaterial({ name: 'CloudPuffs', uniforms: pu, vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, ...premul });
  const MAX = CLOUDS.quality.ultra.max, CORES = 3000;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(quad, 3)); geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  const order = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); order.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aId', order); geo.instanceCount = 0;
  const puffs = new THREE.Mesh(geo, puffMat); puffs.frustumCulled = false; puffs.visible = false; group.add(puffs);
  const coreMat = new THREE.ShaderMaterial({ name: 'CloudCores', uniforms: { ...pu, uCore: { value: atlas.core } }, vertexShader: CORE_VERT, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false, side: THREE.DoubleSide });
  const coreGeo = new THREE.InstancedBufferGeometry(), cp = [0, 0, -1], ci = [];
  for (let i = 0; i < 8; i++) { cp.push(Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4), i); ci.push(0, 1 + i, 1 + ((i + 1) & 7)); }
  coreGeo.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); coreGeo.setIndex(ci); const front = new THREE.InstancedBufferAttribute(new Float32Array(CORES), 1); front.setUsage(THREE.DynamicDrawUsage); coreGeo.setAttribute('aId', front); coreGeo.instanceCount = 0;
  const cores = new THREE.Mesh(coreGeo, coreMat); cores.frustumCulled = false; cores.visible = false; cores.renderOrder = -1000; group.add(cores);

  // --- sheet
  const su = { ...atmosphereUniforms, ...shared, uMap: { value: map }, uY: { value: 0 }, uSheet: { value: new THREE.Vector4(0, 1, 0, 0) } };
  const sheetMat = new THREE.ShaderMaterial({ name: 'CloudSheet', uniforms: su, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, side: THREE.DoubleSide, ...premul });
  const sheetGeo = new THREE.BufferGeometry(), sp = [0, 0, 0], si = [], RINGS = 40, SEG = 96; // rings round the camera, each a tenth wider than the last: the air is worked out at their corners
  for (let r = 0; r < RINGS; r++) { const R = 131000 * 1.105 ** (r - RINGS + 1); for (let k = 0; k < SEG; k++) sp.push(Math.sin(k / SEG * 6.283185307) * R, 0, Math.cos(k / SEG * 6.283185307) * R); }
  for (let k = 0; k < SEG; k++) si.push(0, 1 + k, 1 + (k + 1) % SEG);
  for (let r = 0; r + 1 < RINGS; r++) for (let k = 0; k < SEG; k++) { const n = (k + 1) % SEG, a = 1 + r * SEG; si.push(a + k, a + SEG + k, a + SEG + n, a + k, a + SEG + n, a + n); }
  sheetGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sheetGeo.setIndex(si);
  const outer = SEG * 3 + SEG * 6 * Math.max(0, Math.floor(RINGS - 1 - Math.log(131000 / CLOUDS.sheet[0]) / Math.log(1.105))); // first index of the rings that matter for scattered clouds
  const sheet = new THREE.Mesh(sheetGeo, sheetMat); sheet.frustumCulled = false; group.add(sheet);

  // --- veil
  const vu = { ...shared, uVelDir: { value: new THREE.Vector3(0, 0, -1) }, uVeil: { value: new THREE.Vector3() } };
  const veilMat = new THREE.ShaderMaterial({ name: 'CloudVeil', uniforms: vu, vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG, ...premul });
  const veilGeo = new THREE.BufferGeometry(); veilGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const veil = new THREE.Mesh(veilGeo, veilMat); veil.frustumCulled = false; veil.visible = false; group.add(veil);

  let q = CLOUDS.quality[quality] || CLOUDS.quality.high;
  let cur = null, field = null, tex = null, count = 0;
  let P = null, lod = null;                                      // P: cloudX, cloudZ, dx, dz, y, r per puff; lod: how far it is drawn, m or as a share of q.far
  const BINS = 2048, bins = new Uint32Array(BINS + 1), key = new Uint16Array(32768), sel = new Float32Array(32768);
  // Numbers that change every frame live in a typed array: a closure variable holding a double is a fresh heap object on every write.
  const st = new Float64Array(8), LX = 0, LY = 1, LZ = 2, DX = 3, DZ = 4, THICK = 5, PHASE = 6, OFF = 7; st[LX] = 1e12;
  const range = { start: 0, count: 0 }, range2 = { start: 0, count: 0 };

  const wrap = (d) => d - L * Math.floor(d / L + 0.5);

  function setEnv(e) {
    cur = e;
    const useSun = litBySun(e), k = 1 / Math.PI, c = e.air.sunCloud;
    const dir = useSun ? e.sunDir : e.lightDir;
    shared.uLight.value.copy(dir);
    if (useSun) shared.uSunCol.value.set(c[0], c[1], c[2]).multiplyScalar(k * 0.98); else setRgb(shared.uSunCol.value, e.lightColor, k * 1.05);
    setRgb(shared.uSkyCol.value, e.ambientSky, k); setRgb(shared.uGroundCol.value, e.ambientGround, k);
    st[DX] = st[DZ] = 0; shared.uDrift.value.set(0, 0);

    const work = cloudWork(e).get(), pd = work.puffs; ({ field, count, P, lod } = work);
    map.image.data = work.map; map.needsUpdate = true;
    tex?.dispose();
    tex = new THREE.DataTexture(pd.data, ROW * TEX, pd.rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    pu.uPuffs.value = tex;
    const none = e.clouds.kind === 'none';
    sheet.visible = !none; puffs.visible = cores.visible = !none && count > 0;
    const shadow = CLOUDS.shadow[e.siteId] || CLOUDS.shadow.ksc;
    if (none) setCloudShadow(null); else setCloudShadow(map, L, e.clouds.baseM, e.clouds.topM - e.clouds.baseM, lerp(shadow.dark, 0.9, e.clouds.deck), dir, shadow.soft * (1 - e.clouds.deck));
    setCloudOffset(0, 0);
    st[LX] = 1e12; st[THICK] = 0; veil.visible = false;
  }

  function densityAt(x, y, z) {
    const c = cur.clouds, driftX = st[DX], driftZ = st[DZ]; if (c.kind === 'none' || y < c.baseM - 60 || y > c.topM + 500) return 0;
    if (c.kind === 'deck') return densityMap(map.image.data, x - driftX, z - driftZ) * smoothstep(c.baseM - 60, c.baseM + 60, y) * (1 - smoothstep(c.topM - 120, c.topM + 10, y));
    let s = 0;
    for (let i = 0; i < field.clouds.length; i++) {
      const k = field.clouds[i], dx = wrap(k.x + driftX - x), dz = wrap(k.z + driftZ - z); if (dx * dx + dz * dz > 4 * k.r * k.r) continue;
      if (cloudMask(x + dx - driftX, z + dz - driftZ) < 0.5) continue;
      for (let j = k.first; j < k.first + k.count && j < count; j++) { const o = j * 6, ax = dx + P[o + 2], ay = P[o + 4] - y, az = dz + P[o + 3], r = P[o + 5] * 0.92, d = 1 - (ax * ax + ay * ay + az * az) / (r * r); if (d > 0) s += d; }
    }
    return (1 - Math.exp(-2.6 * s)) * smoothstep(c.baseM - 40, c.baseM + 40, y);
  }

  /** How far (m) a cloud can still be told from the sky from this height: where three hundredths of its light are left. */
  function clearance(y) {
    const u = atmosphereUniforms, thick = (h) => { const x = Math.max(y, 10) * h; return (1 - Math.exp(-x)) / x; }; // mean density of the air between here and the ground
    return Math.min(CLOUDS.reach, 3.5 / (u.atmBetaR.value.y * thick(u.atmScale.value.x) + u.atmBetaM.value.y * thick(u.atmScale.value.y)));
  }

  /** Choose visible puffs, each in every copy of the tile that is near enough, and order them far to near with a counting sort. No allocation. */
  function sortPuffs(cx, cy, cz) {
    const far = q.far, clear = pu.uClear.value = clearance(cy), inv = BINS / Math.sqrt(CLOUDS.reach), driftX = st[DX], driftZ = st[DZ], deck = cur.clouds.kind === 'deck', mid = (COPIES - 1) / 2, down = cy - cur.clouds.baseM, off2 = st[OFF] * st[OFF] - down * down; let n = 0;
    bins.fill(0);
    if (!(deck && cy < cur.clouds.baseM + 80)) for (let i = 0; i < count; i++) {
      const o = i * 6, l = lod[i], reach = Math.min(clear, l > 100 ? l : l * far), r2 = reach * reach, x0 = wrap(P[o] + driftX - cx), z0 = wrap(P[o + 1] + driftZ - cz), ay = P[o + 4] - cy, e = reach > L / 2 - 3000 ? reach > L * 1.5 - 3000 ? 2 : 1 : 0;
      for (let tz = -e; tz <= e; tz++) { const dz = z0 + tz * L, az = dz + P[o + 3]; if (az * az > r2) continue; for (let tx = -e; tx <= e; tx++) {
        const dx = x0 + tx * L, ax = dx + P[o + 2], d2 = ax * ax + ay * ay + az * az; if (d2 >= r2 || n >= key.length || dx * dx + dz * dz < off2) continue;
        if (!deck && cloudMask(cx + dx - driftX, cz + dz - driftZ) < 0.5) continue;
        const b = BINS - 1 - Math.min(BINS - 1, (Math.sqrt(Math.sqrt(d2)) * inv) | 0); // bins grow with distance: 20 m wide near by, 90 m at the far end
        sel[n] = i * COPIES * COPIES + (tz + mid) * COPIES + tx + mid; key[n++] = b; bins[b + 1]++;
      } }
    }
    for (let b = 0; b < BINS; b++) bins[b + 1] += bins[b];
    // When over budget drop the farthest: they are first.
    const out = order.array, cut = Math.max(0, n - Math.min(q.max, out.length));
    for (let i = 0; i < n; i++) { const at = bins[key[i]]++ - cut; if (at >= 0) out[at] = sel[i]; }
    n -= cut;
    // The solid hearts are only worth it near by: the last ones in line, nearest first, so that they hide each other too.
    const m = Math.min(CORES, n - Math.max(0, bins[BINS - 1 - Math.min(BINS - 1, (Math.sqrt(far) * inv) | 0)] - cut)), hearts = front.array;
    for (let i = 0; i < m; i++) hearts[i] = out[n - 1 - i];
    coreGeo.instanceCount = m; range2.count = m; front.updateRanges.length = 0; front.updateRanges.push(range2); front.needsUpdate = true;
    geo.instanceCount = n; range.count = n; order.updateRanges.length = 0; order.updateRanges.push(range); order.needsUpdate = true;
    api.puffCount = n;
  }

  function update(camera, dt = 0, t = 0, vel = null, snap = false) {
    if (!cur || cur.clouds.kind === 'none') { api.inCloud = 0; return; }
    const m = camera.matrixWorld.elements, x = m[12], y = m[13], z = m[14], c = cur.clouds;
    st[DX] = (st[DX] + cur.wind.x * CLOUDS.drift * dt) % L; st[DZ] = (st[DZ] + cur.wind.z * CLOUDS.drift * dt) % L;
    shared.uDrift.value.set(st[DX], st[DZ]); setCloudOffset(st[DX], st[DZ]);
    const deck = c.kind === 'deck', above = y > (c.baseM + c.topM) * 0.5;

    const mx = x - st[LX], my = y - st[LY], mz = z - st[LZ], stale = Math.max(CLOUDS.resort, Math.abs(y - c.topM) * 0.02);
    if (snap || mx * mx + my * my + mz * mz > stale * stale) { sortPuffs(x, y, z); st[LX] = x; st[LY] = y; st[LZ] = z; }
    puffs.visible = geo.instanceCount > 0; cores.visible = coreGeo.instanceCount > 0;
    pu.uFar.value = q.far;

    // The sheet slides through the layer with the camera, so it is always seen from the correct side.
    su.uY.value = deck ? lerp(c.baseM, c.topM - 90, smoothstep(c.baseM - 50, c.topM + 50, y)) : lerp(c.baseM, c.topM, 0.35);
    su.uSheet.value.set(deck ? 0 : CLOUDS.sheet[0], deck ? 1 : CLOUDS.sheet[1], deck ? 1 : 0, 0);
    sheet.visible = deck || Math.abs(y - su.uY.value) > CLOUDS.sheet[0] * 0.025; sheetGeo.setDrawRange(deck ? 0 : outer, Infinity); // level with them they are but a line on the horizon
    const o = above ? 5 : -20; sheet.renderOrder = o; puffs.renderOrder = o + 1; veil.renderOrder = o + 2;

    const want = densityAt(x, y, z);
    const thick = st[THICK] = snap ? want : st[THICK] + (want - st[THICK]) * Math.min(1, dt * 5);
    api.inCloud = thick;
    veil.visible = thick > 0.01;
    if (veil.visible) {
      let sp = 0;
      if (vel) { sp = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z); if (sp > 1) vu.uVelDir.value.set(vel.x / sp, vel.y / sp, vel.z / sp); }
      st[PHASE] = (st[PHASE] + Math.min(sp, 260) * 0.0042 * dt) % 1000;
      vu.uVeil.value.set(thick, st[PHASE], smoothstep(5, 90, sp) * 0.75 + 0.25);
    }
  }

  const api = {
    group, update, setEnv, densityAt, inCloud: 0, puffCount: 0,
    keepOff(m) { if (m !== st[OFF]) { st[OFF] = m; st[LX] = 1e12; } },
    setQuality(name) {
      const next = CLOUDS.quality[name] || CLOUDS.quality.high; if (next === q) return;
      q = next;
      st[LX] = 1e12;
    },
    dispose() {
      if (cloudShadowIs(map)) setCloudShadow(null); // the next world may already have put up its own
      for (const d of [geo, puffMat, coreGeo, coreMat, sheetGeo, sheetMat, veilGeo, veilMat, texA, texB, texN, map, tex]) d?.dispose();
      group.removeFromParent();
    },
  };
  setEnv(env);
  return api;
}

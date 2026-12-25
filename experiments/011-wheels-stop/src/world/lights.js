// Field, town and obstruction lights as one point batch, plus the xenon beams. Two draw calls.
// Every lamp is a real position with a real beam, so the PAPI turns red and white and the ball rides the bar by geometry alone.
import * as THREE from 'three';
import { geoToWorld } from './sites.js';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from './atmosphere.js';
import { shadeUniforms } from './shade.js';
import { makeRng, hashSeed } from '../shared/rng.js';
import { polyDistance } from './bake.js';

const FT = 0.3048;
export const LIGHTS = {
  papiDistance: 7500 * FT,      // m before the threshold
  papiAngles: [23, 21, 19, 17], // deg, left to right as the pilot sees them
  papiSpacing: 26,              // m. The real units stand 12 m apart; wider so four lights resolve on a monitor from 6 km
  bar: { along: 2200 * FT, x: -200 * FT, h: 0.7 }, ball: { along: 1700 * FT, x: -200 * FT, h: 4.65 },
  xenon: { x: 78, z: 40 },      // trailers either side, just behind the threshold
  centreline: 1990,             // from this year on there are lamps in Kennedy's centreline; Edwards 04/22 never had any
};

// lamp kinds, the shader switches on them
const OMNI = 0, BEAM = 1, PAPI = 2, FLASH = 3, BEACON = 4, TOWN = 5, BLINK = 6;
const WHITE = [1, 0.93, 0.80], COOL = [0.92, 0.97, 1.0], RED = [1, 0.07, 0.03], GREEN = [0.10, 1, 0.42], BLUE = [0.12, 0.30, 1], YELLOW = [1, 0.72, 0.18], SODIUM = [1, 0.58, 0.22];

const VERT = /* glsl */`
attribute vec3 aCol; attribute vec4 aL; attribute vec4 aD; // aL = kind, power, daylight share, parameter;  aD = beam direction, sharpness
uniform float uLights, uTime, uPx, uNight, uClear; // uClear: 0 = there is a closed cloud deck between us and every lamp
varying vec4 vC; varying float vCore;
${ATMOSPHERE_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 to = cameraPosition - w.xyz; float d = length(to); to /= d;
  float kind = floor(aL.x + 0.5), on = mix(aL.z, 1.0, uLights), I = aL.y; vec3 col = aCol;
  if (kind == 1.0) I *= mix(0.05, 1.0, smoothstep(aD.w, 1.0, dot(to, aD.xyz)));
  else if (kind == 2.0) { // white above the set angle, red below, a sliver of pink between; seen only from the approach side
    float el = degrees(asin(clamp(to.y, -1.0, 1.0)));
    col = mix(vec3(1.0, 0.045, 0.02), vec3(1.0, 0.97, 0.90), smoothstep(aL.w - 0.05, aL.w + 0.05, el));
    I *= smoothstep(0.55, 0.85, dot(normalize(to.xz + 1e-6), aD.xz)) * smoothstep(1.0, 4.0, el);
  }
  else if (kind == 3.0) { float t = fract(uTime * 2.0 - aL.w); I *= (t < 0.07 ? 1.0 : 0.0) * smoothstep(-0.2, 0.5, dot(to, aD.xyz)); }
  else if (kind == 4.0) { float a = uTime * 0.7 + aL.w; vec2 h = normalize(to.xz + 1e-6), b = vec2(cos(a), sin(a)); float k = dot(h, b); col = k > 0.0 ? vec3(1.0) : vec3(0.15, 1.0, 0.45); I *= pow(abs(k), 90.0); }
  else if (kind == 5.0) { // a street is many lamps, so from far up it fades slower than one: faint clusters, and no glare
    on = uNight; I *= 1.0 + d * d / 2.0e7 * smoothstep(5000.0, 14000.0, cameraPosition.y);
    I *= 0.88 + 0.12 * sin(uTime * (1.3 + aL.w * 2.0) + aL.w * 40.0);
  }
  else if (kind == 6.0) I *= smoothstep(-0.2, 0.6, sin(uTime * 3.1416 * aL.w));
  I *= on * uClear;
  vec3 T = atmTransmit(w.xyz);
  float E = I * 1.0e6 / (d * d + 25.0);                   // illuminance at the eye, arbitrary units
  float bright = E * dot(T, vec3(0.333));
  // A glow grows as you come closer, but only a blaze may fill the view: small lamps stop at a size that shrinks again on the last 200 m.
  float most = min((5.2 + 0.05 * d) * mix(1.0, 7.0, smoothstep(2.0, 20.0, aL.y)), 46.0);
  float px = clamp(1.7 + 3.0 * log2(1.0 + bright * 0.55), 1.7, most) * uPx;
  px = max(px, uPx * 120.0 / d);                           // and the lamp itself when you taxi past it
  vC = vec4(col * T / max(max(T.r, T.g), max(T.b, 0.02)), clamp(bright * 2.4, 0.0, 1.0));
  vCore = 1.7 * uPx / px;
  vec3 pull = w.xyz + to * min(d * 0.05 + 1.5, 60.0);     // stand clear of the ground so halos are not sliced
  gl_Position = projectionMatrix * viewMatrix * vec4(pull, 1.0);
  gl_PointSize = px * 2.0;
  if (vC.a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAG = /* glsl */`
varying vec4 vC; varying float vCore;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  float core = smoothstep(vCore * 1.15 + 0.05, vCore * 0.45, r), halo = pow(1.0 - r, 3.0) * 0.42;
  vec3 c = mix(vC.rgb, vec3(1.0), core * 0.55) * core * 1.6 + vC.rgb * halo;
  gl_FragColor = vec4(c * vC.a, 1.0);
  #include <colorspace_fragment>
}`;

const BEAM_VERT = /* glsl */`
attribute vec2 aB; varying vec3 vW, vN; varying vec2 vB; varying float vFade;
${ATMOSPHERE_GLSL}
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vB = aB; vFade = dot(atmTransmit(w.xyz), vec3(0.333)); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BEAM_FRAG = /* glsl */`
varying vec3 vW, vN; varying vec2 vB; varying float vFade; uniform float uTime; uniform vec4 uXenon;
void main() {
  vec3 V = normalize(cameraPosition - vW); float f = abs(dot(normalize(vN), V));
  float a = pow(f, 1.6) * pow(1.0 - vB.x, 1.7) * smoothstep(0.0, 0.02, vB.x);
  a *= 0.82 + 0.18 * sin(vB.x * 60.0 - uTime * 0.35 + sin(vB.x * 23.0 + uTime * 0.2) * 2.0); // slow drifting humidity
  a *= smoothstep(2.0, 40.0, distance(cameraPosition, vW));
  gl_FragColor = vec4(vec3(0.72, 0.84, 1.0) * a * 0.085 * uXenon.w * vFade, 1.0);
  #include <colorspace_fragment>
}`;

/** Collects lamps, then freezes them into one geometry. Structures add theirs through this too (props.js). */
class Lamps {
  constructor() { this.p = []; this.c = []; this.l = []; this.d = []; }
  add(x, y, z, col, kind, power, day = 0, param = 0, dx = 0, dy = 0, dz = 1, sharp = 0) { this.p.push(x, y, z); this.c.push(col[0], col[1], col[2]); this.l.push(kind, power, day, param); this.d.push(dx, dy, dz, sharp); }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.p, 3); f('aCol', this.c, 3); f('aL', this.l, 4); f('aD', this.d, 4);
    return g;
  }
}

function runwayLights(L, site, runway, year) {
  const len = runway.length, hw = runway.width / 2, X = hw + (runway.style === 'concrete' ? 17 : 6), concrete = runway.style === 'concrete', step = concrete ? 200 * FT : 1000 * FT;
  // edges: white, amber over the last 2000 ft, both ways visible
  const n = Math.round(len / step);
  for (let k = 0; k <= n; k++) for (const s of [-1, 1]) { const d = k / n * len, amber = len - d < 610 && d > 0; L.add(s * X, 0.4, -d, amber ? YELLOW : WHITE, OMNI, concrete ? 0.55 : 0.4); }
  // threshold green toward the approach, red bar at the far end
  const m = concrete ? 24 : 6;
  for (let i = -m; i <= m; i++) { const x = i / m * (hw + 6); L.add(x, 0.3, 3, GREEN, BEAM, 0.75, 0, 0, 0, 0.05, 1, 0.1); if (i % 2 === 0) L.add(x, 0.3, -len - 3, RED, BEAM, 0.6, 0, 0, 0, 0.05, 1, 0.1); }
  if (site.id === 'ksc' && !(year > 0 && year < LIGHTS.centreline)) for (let d = 750; d <= len - 750; d += 200 * FT) L.add(0, 0.1, -d, WHITE, BEAM, 0.18, 0, 0, 0, 0.06, 1, 0.2);
  // PAPI on the centreline in front of the runway
  LIGHTS.papiAngles.forEach((a, i) => L.add((i - 1.5) * LIGHTS.papiSpacing, 1.2, LIGHTS.papiDistance, WHITE, PAPI, 26, 0.42, a, 0, 0, 1));
  // ball-bar
  const { bar, ball } = LIGHTS;
  for (let a = 0; a < 6; a++) for (let j = 0; j < 4; j++) L.add(bar.x - a * 4.6 - j * 0.62, bar.h, -bar.along, RED, BEAM, 1.5, 0.40, 0, 0, 0.03, 1, 0.55);
  for (let j = 0; j < 3; j++) L.add(ball.x - j * 0.7, ball.h, -ball.along, COOL, BEAM, 5.5, 0.42, 0, 0, 0.03, 1, 0.55);
  // xenon heads: a white blaze from in front, a glow from behind
  const q = LIGHTS.xenon;
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) L.add(s * (q.x + (j - 1.5) * 1.6), 5.2, q.z, COOL, BEAM, 60, 0, 0, -s * 0.05, -0.01, -1, 0.62);
  if (site.id === 'ksc') { // ALSF-2 with its running rabbit
    for (let d = 100; d <= 2400; d += 100) {
      const z = d * FT;
      for (let i = -2; i <= 2; i++) L.add(i * 1.05, 0.6, z, WHITE, BEAM, 0.30, 0.02, 0, 0, 0.06, 1, 0.25);
      if (d <= 1000) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) L.add(s * (11 + i * 1.5), 0.6, z, d <= 900 ? RED : WHITE, BEAM, 0.30, 0.02, 0, 0, 0.06, 1, 0.25);
      if (d === 500 || d === 1000) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) L.add(s * (5 + i * 1.6), 0.6, z, WHITE, BEAM, 0.30, 0.02, 0, 0, 0.06, 1, 0.25);
      if (d >= 1000) L.add(0, 1.4, z, COOL, FLASH, 9, 0.10, (2400 - d) / 1400 * 0.55, 0, 0.1, 1);
    }
  } else for (const s of [-1, 1]) L.add(s * (hw + 14), 1, 6, COOL, FLASH, 9, 0.12, 0, 0, 0.1, 1); // runway end strobes
}

/** Street and house lights scattered over the urban polygons, denser and brighter toward their middles. */
function townLights(L, site, runway, budget) {
  const rng = makeRng(hashSeed(site.id + 'town')), o = { x: 0, z: 0 }, towns = site.land.filter((l) => l.cls === 'urban');
  const boxes = towns.map((t) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [e, n] of t.poly) { a = Math.min(a, e); b = Math.max(b, e); c = Math.min(c, n); d = Math.max(d, n); } const far = Math.hypot((a + b) / 2, (c + d) / 2); return { t, a, b, c, d, w: Math.sqrt((b - a) * (d - c)) * t.dens / (12000 + far) }; });
  const sum = boxes.reduce((s, b) => s + b.w, 0) || 1;
  for (const b of boxes) {
    const n = Math.round(budget * b.w / sum);
    for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
      const e = b.a + rng() * (b.b - b.a), m = b.c + rng() * (b.d - b.c); if (polyDistance(b.t.poly, e, m) < 0) continue;
      // snap most of them to a street grid
      const G = 240, onStreet = rng() < 0.75, E = onStreet && rng() < 0.5 ? Math.round(e / G) * G : e, N = onStreet && E === e ? Math.round(m / G) * G : m;
      geoToWorld(site, runway, E, N, o); if (Math.abs(o.x) < 400 && o.z < 3000 && o.z > -6000) continue;
      const r = rng(); L.add(o.x, 7, o.z, r < 0.72 ? SODIUM : r < 0.92 ? COOL : r < 0.96 ? RED : GREEN, TOWN, 0.5 + 5 * rng() ** 5 * (1 + Math.hypot(o.x, o.z) / 30000), 0, rng()); k++;
    }
  }
  for (const r of site.roads) if (r.w >= 12 && r.kind === 'road') { // lamps and the odd headlight along the main roads
    let carry = 0; const gap = r.w > 20 ? 260 : 420;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], len = Math.hypot(bx - ax, by - ay); if (Math.hypot(ax, ay) > 26000) continue;
      for (let s = carry; s < len; s += gap * (0.8 + rng() * 0.4)) { const t = s / len; geoToWorld(site, runway, ax + (bx - ax) * t, ay + (by - ay) * t, o); L.add(o.x, 8, o.z, SODIUM, TOWN, 0.55, 0, rng()); carry = s + gap - len; }
      carry = Math.max(0, carry);
    }
  }
}

function beamGeometry() {
  const pos = [], nor = [], b = [], idx = [], q = LIGHTS.xenon, LEN = 900, RINGS = 10, SEG = 14;
  for (const s of [-1, 1]) for (const toe of [0.02, -0.13]) {
    const base = pos.length / 3;
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS, z = q.z - t * LEN, cx = s * q.x + s * toe * t * LEN, rx = 1.6 + t * 62, ry = 0.9 + t * 15, cy = 5.2 + t * 6;
      for (let j = 0; j <= SEG; j++) { const a = j / SEG * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a); pos.push(cx + c * rx, Math.max(0.3, cy + d * ry), z); nor.push(c * ry, d * rx, 0); b.push(t, j / SEG); }
    }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const a = base + i * (SEG + 1) + j; idx.push(a, a + 1, a + SEG + 1, a + SEG + 1, a + 1, a + SEG + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 2)); g.setIndex(idx);
  return g;
}

const TOWN_BUDGET = { low: 900, medium: 1600, high: 2600, ultra: 3600 };

/** @param extra (lamps) => void, lets props add obstruction lights and the like
 *  @param year of the flight; 0 = today */
export function createLights({ site, runway, quality = 'high', extra = null, year = 0 }) {
  const group = new THREE.Group(), lamps = new Lamps();
  group.name = 'lights';
  runwayLights(lamps, site, runway, year);
  townLights(lamps, site, runway, TOWN_BUDGET[quality] ?? 2600);
  extra?.(lamps);
  const uniforms = { ...atmosphereUniforms, uLights: shadeUniforms.uLights, uNight: shadeUniforms.uNight, uTime: shadeUniforms.uTime, uXenon: shadeUniforms.uXenon, uPx: { value: 1 }, uClear: { value: 1 } };
  const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false };
  const points = new THREE.Points(lamps.geometry(), new THREE.ShaderMaterial({ name: 'lights', vertexShader: VERT, fragmentShader: FRAG, uniforms, ...glow }));
  points.frustumCulled = false; points.renderOrder = 8; points.matrixAutoUpdate = false; points.name = 'lamps';
  const beams = new THREE.Mesh(beamGeometry(), new THREE.ShaderMaterial({ name: 'xenon beams', vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, uniforms, ...glow, side: THREE.DoubleSide }));
  beams.renderOrder = 7; beams.matrixAutoUpdate = false; beams.name = 'xenon beams';
  const q = LIGHTS.xenon; shadeUniforms.uXenon.value.set(-q.x, q.x, q.z, shadeUniforms.uXenon.value.w);
  group.add(points, beams);
  return {
    group, count: lamps.p.length / 3,
    /** clear = how much of the lamps' light gets through the clouds between them and the camera, 0..1 */
    update(camera, height, clear = 1) {
      uniforms.uClear.value = clear;
      uniforms.uPx.value = height / 1080 * Math.min(1.6, 55 / camera.fov);
      beams.visible = shadeUniforms.uXenon.value.w > 0.01 && camera.position.z > -4000 && camera.position.y < 5000;
    },
    dispose() { for (const m of [points, beams]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
export { OMNI, BEAM, BEACON, BLINK, WHITE, COOL, RED, BLUE, SODIUM };

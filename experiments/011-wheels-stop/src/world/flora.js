// Trees, palms and desert shrubs near the runway: instanced billboards from an atlas painted here, a handful of draw calls.
// They stand exactly where the painted map says there is cover, so the crowns seen from above become trees at eye level.
import * as THREE from 'three';
import { SHADE_GLSL, shadedUniforms } from './shade.js';
import { LAYERS, laneDistance } from './bake.js';
import { createGround, WOODS } from './ground.js';
import { worldToGeo } from './sites.js';
import { guestSite } from './life.js';
import { sliced } from './sliced.js';
import { makeRng, hashSeed } from '../shared/rng.js';

const FLORA = {
  count: { low: 2200, medium: 6500, high: 14000, ultra: 24000 },
  range: { low: 1500, medium: 2600, high: 3800, ultra: 5000 }, // m, plants shrink into the ground texture at this distance
};
const CW = 128, CH = 128, COLS = 4, ROWS = 2;
const atlases = new Map();
/** The atlas of a site, painted once per page; step through it ahead of time or just get() it. */
export function floraAtlas(siteId) { let a = atlases.get(siteId); if (!a) atlases.set(siteId, a = sliced(() => paintAtlas(siteId))); return a; }

function* paintAtlas(siteId) {
  const c = document.createElement('canvas'); c.width = CW * COLS; c.height = CH * ROWS;
  const g = c.getContext('2d', { willReadFrequently: true }), rng = makeRng(hashSeed('flora' + siteId)), R = (a, b) => a + (b - a) * rng();
  const col = (r, gg, b, v = 0) => `rgb(${r + R(-v, v) | 0},${gg + R(-v, v) | 0},${b + R(-v, v) | 0})`;
  const line = (x0, y0, x1, y1, w, s) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const lumpy = siteId === 'ksc';
  /** Leafy mass: many small dabs, dark at the bottom and in the middle, sunlit toward the top left. Kennedy's big crowns bulge and gape a little, no two alike. */
  const mass = (cx, cy, rx, ry, n, base, size) => { const p = lumpy ? [R(0, 6.3), R(0, 6.3), R(0, 6.3)] : null; for (let i = 0; i < n; i++) { const a = R(0, 6.283), q = Math.sqrt(rng()) * (p ? 0.92 + 0.13 * Math.sin(3 * a + p[0]) + 0.09 * Math.sin(5 * a + p[1]) + 0.06 * Math.sin(9 * a + p[2]) : 1), x = cx + Math.cos(a) * rx * q, y = cy + Math.sin(a) * ry * q, l = 0.62 + 0.55 * (1 - (y - cy + ry) / (2 * ry)) + 0.12 * R(-1, 1); g.fillStyle = `rgb(${base[0] * l | 0},${base[1] * l | 0},${base[2] * l | 0})`; g.beginPath(); g.ellipse(x, Math.min(y, CH - 1), size * R(0.6, 1.3), size * R(0.4, 0.9), R(0, 3), 0, 7); g.fill(); } };
  const frond = (x, y, a, len, w, s, droop) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * len * 0.6, y + Math.sin(a) * len * 0.6, x + Math.cos(a) * len, y + Math.sin(a) * len + droop); g.stroke(); };
  const palm = (x, top, s) => { // cabbage palm: straight booted trunk, ball of fans
    line(x, CH, x + R(-3, 3), top, 3.6 * s, col(118, 104, 84, 8)); g.strokeStyle = 'rgba(70,60,46,.6)'; for (let y = top + 6; y < CH; y += 4) line(x - 2 * s, y, x + 2 * s, y - 1.5, 0.8, 'rgba(74,62,48,.55)');
    for (let i = 0; i < 6; i++) frond(x, top, R(0.6, 2.5), 11 * s, 1.4, col(108, 102, 72, 10), 5 * s); // dead skirt
    for (let i = 0; i < 74; i++) { const a = R(-3.6, 0.5), l = R(12, 23) * s; frond(x, top - 2, a, l, 1.5, col(58 + 30 * -Math.sin(a), 86 + 30 * -Math.sin(a), 46, 10), R(1, 6) * s); }
  };
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % COLS) * CW + 1, Math.floor(i / COLS) * CH + 1, CW - 2, CH - 1); g.clip(); g.translate((i % COLS) * CW, Math.floor(i / COLS) * CH); f(); g.restore(); };
  g.lineCap = 'round';
  if (siteId === 'ksc') {
    const oak = [66, 88, 44], myrtle = [78, 100, 50], palmetto = [84, 112, 62];
    cell(0, () => palm(64, 30, 1.25)); yield;
    cell(1, () => { palm(34, 48, 0.9); palm(92, 36, 1.0); palm(66, 22, 1.05); mass(64, 116, 58, 13, 330, palmetto, 3.6); }); yield;
    cell(2, () => { line(60, CH, 56, 70, 6, '#5b5042'); line(62, 100, 88, 62, 4, '#5b5042'); line(58, 96, 30, 66, 4, '#5b5042'); mass(64, 58, 60, 36, 820, oak, 4.2); mass(38, 74, 32, 22, 260, oak, 4); mass(94, 72, 30, 22, 260, oak, 4); }); yield;
    cell(3, () => { for (const [x, t] of [[46, 14], [86, 30]]) { line(x, CH, x + 1, t + 6, 3, '#6d5646'); for (let k = 0; k < 6; k++) { const y = t + k * 8; mass(x + R(-12, 12), y, 15 - k, 6, 60, [70, 92, 52], 3); line(x, y + 4, x + R(-14, 14), y, 1.2, '#6d5646'); } } }); yield;
    cell(4, () => { for (let k = 0; k < 9; k++) { const x = 12 + k * 13, y = CH - R(4, 24); for (let i = 0; i < 26; i++) frond(x, y + 18, R(-3.0, -0.14), R(14, 30), 1.5, col(88, 116, 66, 16), R(0, 5)); } mass(64, 114, 62, 13, 220, palmetto, 3); }); yield;
    cell(5, () => { palm(62, 26, 0.85); mass(64, 88, 50, 32, 760, oak, 4.4); mass(30, 72, 24, 26, 330, [72, 94, 50], 4); mass(92, 62, 27, 28, 360, oak, 4.2); mass(18, 100, 14, 18, 130, myrtle, 3.6); mass(108, 100, 16, 20, 150, palmetto, 3.6); mass(62, 116, 44, 11, 240, [54, 74, 40], 4); }); yield;
    cell(6, () => { for (let i = 0; i < 230; i++) { const u = R(-1, 1) * R(0.5, 1); frond(64 + u * 44, CH, -1.57 + u * 0.55 + R(-0.2, 0.2), R(46, 116) * (1 - 0.72 * u * u), 1.5, col(74, 96, 52, 16), R(0, 4)); } }); yield; // sawgrass: a tussock, high in the middle. Cut off square and straw yellow it was an orange crate under a low sun
    cell(7, () => { mass(60, 80, 44, 38, 640, myrtle, 4.2); mass(92, 94, 28, 28, 300, [84, 106, 54], 4); mass(28, 98, 22, 24, 220, oak, 3.8); mass(62, 116, 42, 10, 200, [58, 78, 42], 4); }); yield;
  } else {
    const wsh = siteId === 'wsh', creo = wsh ? [112, 118, 78] : [104, 104, 62], salt = wsh ? [150, 148, 116] : [142, 134, 100];
    const yucca = (x, base, h, s) => { line(x, base, x, base - h, 4.2 * s, '#7a6a52'); for (let i = 0; i < 70; i++) { const a = R(-3.5, 0.36); frond(x, base - h, a, R(13, 21) * s, 1.3, col(126, 138, 90, 16), R(0, 3)); } line(x, base - h, x + 2, base - h - 36 * s, 1.6, '#a08e62'); mass(x + 2, base - h - 34 * s, 3.4 * s, 9 * s, 40, [206, 194, 150], 2); };
    if (wsh) { cell(0, () => yucca(64, CH, 56, 1.2)); cell(1, () => { mass(64, 122, 60, 13, 420, [226, 220, 206], 5); yucca(48, 114, 30, 0.95); yucca(78, 112, 42, 1.0); }); yield; } else {
      const joshua = (x, base, s) => { const arm = (x0, y0, a, l, w, n) => { const x1 = x0 + Math.cos(a) * l, y1 = y0 + Math.sin(a) * l; line(x0, y0, x1, y1, w, '#6b5c49'); if (n > 0) { arm(x1, y1, a - R(0.3, 0.75), l * 0.72, w * 0.74, n - 1); arm(x1, y1, a + R(0.3, 0.75), l * 0.72, w * 0.74, n - 1); } else for (let i = 0; i < 34; i++) frond(x1, y1, a + R(-1.9, 1.9), R(5, 10) * s, 1.4, col(112, 118, 76, 14), 0); }; arm(x, base, -1.57 + R(-0.1, 0.1), 36 * s, 7 * s, 3); };
      cell(0, () => joshua(62, CH, 1.0)); cell(1, () => { joshua(40, CH, 0.86); joshua(92, CH, 0.66); }); yield;
    }
    const bush = (cx, w, h, n, base) => { for (let i = 0; i < n; i++) { const a = -1.57 + R(-1.15, 1.15); frond(cx + R(-w * 0.16, w * 0.16), CH, a, R(h * 0.4, h), 1.1, col(base[0] * 0.8, base[1] * 0.76, base[2] * 0.76, 12), 0); } mass(cx, CH - h * 0.5, w * 0.5, h * 0.44, n * 4, base, 2.3); };
    cell(2, () => bush(64, 118, 92, 60, creo)); cell(3, () => { bush(34, 62, 62, 34, creo); bush(92, 66, 84, 40, creo); }); yield;
    cell(4, () => bush(64, 120, 66, 70, salt)); cell(5, () => { for (let k = 0; k < 6; k++) bush(12 + k * 21, 32, R(26, 56), 16, k % 2 ? creo : salt); }); yield;
    cell(6, () => { for (let i = 0; i < 190; i++) frond(R(20, 108), CH, -1.57 + R(-0.5, 0.5), R(24, 78), 1.1, col(190, 168, 116, 18), 0); }); yield;
    cell(7, () => { line(64, CH, 64, 70, 6, '#6a5d4c'); mass(64, 56, 48, 42, 800, [92, 108, 62], 4.2); mass(64, 88, 40, 16, 200, [80, 96, 54], 4); }); yield;
  }
  const px = g.getImageData(0, 0, c.width, c.height), d = px.data; let r = 0, gr = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; n++; }
  r /= n; gr /= n; b /= n;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 20) { d[i] = r; d[i + 1] = gr; d[i + 2] = b; } // no dark fringes when filtered
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), c.width, c.height, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
attribute vec4 aI;            // x, z, height, cell + random fraction; the same for all four corners
uniform float uRange; uniform vec4 uAspect[2];
varying vec2 vU; varying vec3 vLight, vT, vS;
${SHADE_GLSL}
void main() {
  int corner = gl_VertexID & 3; vec2 position = vec2(corner == 1 || corner == 2 ? 0.5 : -0.5, corner > 1 ? 1.0 : 0.0);
  float cell = floor(aI.w), rnd = fract(aI.w); vec3 at = vec3(aI.x, 0.0, aI.y), to = cameraPosition - at; float d = length(to); to /= d;
  float h = aI.z * smoothstep(1.0, 0.82, d / uRange * (0.86 + 0.14 * rnd) + smoothstep(260.0, 900.0, cameraPosition.y)); // from high up the crowns painted on the ground tell it better than cards do
  // Most plants of a chunk are out of range or well behind the camera: nothing below can show, so spare them the light and the air.
  if (h < 0.05 || dot(vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z), to) * d < -40.0) { vU = vec2(0.0); vLight = vT = vS = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float asp = cell < 4.0 ? uAspect[0][int(cell)] : uAspect[1][int(cell) - 4];
  vec3 right = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0)), up = vec3(0.0, 1.0, 0.0), camUp = cross(to, right);
  up = normalize(mix(up, camUp, smoothstep(0.15, 0.75, to.y) * 0.85));
  float mirror = step(0.5, fract(rnd * 7.0)) * 2.0 - 1.0;
  vec3 w = at + right * (position.x * h * asp) + up * (position.y * h - 0.12);
  w.xz += normalize(uWind + 1e-4) * position.y * position.y * h * 0.012 * sin(uTime * (1.1 + rnd) + at.x * 0.05 + rnd * 40.0) * min(length(uWind) * 0.2, 1.6);
  vec2 c = vec2(mod(cell, 4.0), floor(cell / 4.0));
  vU = vec2((c.x + 0.5 + position.x * mirror * 0.985) / 4.0, (c.y + 1.0 - position.y * 0.985 - 0.006) / 2.0);
  vec3 n = normalize(right * position.x * 1.5 + vec3(0.0, position.y * 0.9 + 0.12, 0.0) + to * 0.35);
  float nl = max(dot(n, uSun), 0.0), back = max(dot(-to, uSun), 0.0);
  vec3 l = uSunCol * (0.16 + 0.84 * nl + 0.22 * back * back * back) * atmCloudShadow(at) * mix(0.42, 1.0, position.y) + mix(uGndCol, uSkyCol, 0.35 + 0.5 * position.y) * (0.55 + 0.45 * position.y);
  l += XENON_COL * floodAt(w) * 2.6;
  vLight = l * 0.31831 * (0.80 + 0.40 * fract(rnd * 13.0));
  vT = atmTransmit(w); vS = atmSky(normalize(w - cameraPosition), cameraPosition.y) * (1.0 - vT);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */`
uniform sampler2D uAtlas; varying vec2 vU; varying vec3 vLight, vT, vS;
void main() {
  vec4 t = texture2D(uAtlas, vU); vec2 s = vU * vec2(${(CW * COLS).toFixed(1)}, ${(CH * ROWS).toFixed(1)});
  float lod = max(0.0, 0.5 * log2(max(dot(dFdx(s), dFdx(s)), dot(dFdy(s), dFdy(s)))));
  float a = t.a * (1.0 + lod * 0.28);                                   // keep thin crowns from dissolving with distance
  a = (a - 0.42) / max(fwidth(a), 0.02) + 0.5; if (a < 0.3) discard;
  gl_FragColor = vec4(t.rgb * vLight * vT + vS, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// width/height of each atlas cell, and [cell, min height, max height, weight] by habitat
const SPECIES = {
  ksc: { aspect: [0.85, 1.0, 1.5, 0.8, 2.3, 1.7, 1.8, 1.45], woods: [[0, 7, 12, 0.9], [1, 9, 13, 1.2], [2, 8, 12, 2.2], [3, 13, 19, 1.0], [5, 9, 13, 3.2], [7, 4, 7, 1.6]], open: [[4, 1.6, 3, 4], [0, 6, 10, 0.8], [7, 2.5, 5, 2], [1, 7, 11, 0.5]], bank: [[6, 1.4, 2.4, 3], [7, 2, 4, 1.2], [4, 1.5, 2.5, 1]], low: [[4, 1.1, 2.0, 2], [6, 0.9, 1.6, 3]] },
  edw: { aspect: [1.0, 1.1, 1.4, 1.5, 1.7, 2.6, 1.3, 1.0], woods: [[0, 4, 8, 1]], open: [[2, 0.9, 1.9, 4], [3, 0.9, 1.8, 3], [4, 0.5, 1.1, 3], [5, 0.7, 1.2, 3], [0, 3, 6.5, 0.28], [1, 3, 5.5, 0.18], [6, 0.4, 0.8, 1]], bank: [] },
  wsh: { aspect: [0.9, 1.2, 1.4, 1.5, 1.7, 2.6, 1.3, 1.0], woods: [[2, 1, 2, 1]], open: [[0, 1.6, 3.4, 0.7], [1, 1.6, 3.2, 0.9], [2, 0.7, 1.5, 2], [4, 0.4, 1.0, 3], [5, 0.5, 0.9, 2], [6, 0.4, 0.8, 3]], bank: [] },
};

const pick = (list, r) => { let s = 0; for (const e of list) s += e[3]; r *= s; for (const e of list) { r -= e[3]; if (r <= 0) return e; } return list[0]; };

/** Where every plant stands: chunks of [x, z, height, cell + random fraction], four times over for the corners of its quad. */
function* plantSteps(site, runway, maps, q) {
  const sp = SPECIES[site.id], target = FLORA.count[q] ?? FLORA.count.high, rng = makeRng(hashSeed(site.id + runway.id)), ground = createGround(site.id, runway.id), N = (maps?.size ?? 0) / 2, S = LAYERS[0].size, ctl = maps?.ctl;
  yield;
  const cells = new Map(), LEN = 1300;
  const guests = site.id === 'ksc' ? guestSite(runway) : null; // nobody plants a tree in front of a grandstand
  const L = runway.length, geo = { e: 0, n: 0 };
  const put = (x, z, kind) => {
    if (guests && x * guests.side > 199 && x * guests.side < 262 && z < guests.z + 45 && z > guests.z - 125) return false;
    if (Math.abs(x) >= S / 2 - 20 || Math.abs(z) >= S / 2 - 20) return false;
    const o = (Math.floor((z + S / 2) / S * N) * N + Math.floor((x + S / 2) / S * N)) * 4, veg = ctl ? ctl[o + 1] / 255 : 0.3, dry = ctl ? ctl[o] < 124 : true, town = ctl ? ctl[o + 3] : 0;
    if (!dry || town > 90 || ground.hitsStructure(x, 1, z, 9)) return false;
    if (kind === 'bank' ? veg < 0.1 : rng() > veg * (site.id === 'ksc' ? 1.15 : 2.2)) return false;
    let lane = false; if (sp.low && (z > 0 || z < -L)) { worldToGeo(site, runway, x, z, geo); lane = laneDistance(site, geo.e, geo.n) > -10; } // nothing tall under a glideslope
    const e = pick(lane ? sp.low : kind === 'bank' ? sp.bank : site.id === 'ksc' && veg > WOODS && rng() < 0.75 ? sp.woods : sp.open, rng());
    const h = e[1] + (e[2] - e[1]) * rng() ** 1.3, key = `${x < 0 ? 0 : 1}|${Math.floor((z + S / 2) / LEN)}`;
    let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(x, z, h, e[0] + Math.min(0.999, rng())); return true;
  };
  let n = 0;
  if (site.id === 'ksc') { // the edge of the woods behind the moat, and reeds along both banks: what you see from the cockpit
    const step = 9000 / target * 11;
    for (let z = 700; z > -L - 700; z -= step) for (const s of [-1, 1]) { if (put(s * (207 + rng() * 16), z + rng() * 8, 'edge')) n++; if (put(s * (224 + rng() * 40), z + rng() * 8, 'edge')) n++; if (rng() < 0.7 && put(s * (201.5 + rng() * 2), z + rng() * 8, 'bank')) n++; }
  }
  yield;
  const x0 = site.id === 'ksc' ? 215 : runway.width / 2 * (runway.strip.lanes || 1) + (site.id === 'wsh' ? 150 : 32);
  for (let k = 0; n < target && k < target * 5; k++) {
    if (k % 4000 === 3999) yield;
    const x = (x0 + (rng() ** 1.7) * 1900) * (rng() < 0.5 ? -1 : 1), z = 3600 - rng() * (L + 5200); // denser near the runway
    if (put(z > 800 && rng() < 0.6 ? (rng() - 0.5) * 2400 : x, z, 'wild')) n++;
  }
  const chunks = [];
  for (const a of cells.values()) { yield; chunks.push(chunkOf(new Float32Array(a))); }
  return chunks;
}
const CORNERS = [0, 1, 2, 0, 2, 3];
/** One draw call's worth of plants as plain quads, not instances: drivers start every instance afresh, which costs far more than four vertices do. */
function chunkOf(arr) {
  const plants = arr.length / 4, all = new Float32Array(arr.length * 4), idx = new (plants > 16383 ? Uint32Array : Uint16Array)(plants * 6); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < arr.length; i += 4) { x0 = Math.min(x0, arr[i]); x1 = Math.max(x1, arr[i]); z0 = Math.min(z0, arr[i + 1]); z1 = Math.max(z1, arr[i + 1]); }
  for (let i = 0; i < plants; i++) { for (let k = 0; k < 16; k++) all[i * 16 + k] = arr[i * 4 + (k & 3)]; for (let k = 0; k < 6; k++) idx[i * 6 + k] = i * 4 + CORNERS[k]; }
  return { plants, all, idx, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 + 20 };
}
const plans = []; // the last few places: {key, step, get}
export function floraWork(site, runway, maps, quality) {
  const key = `${site.id}/${runway.id}/${maps?.size ?? 0}/${quality}`; let p = plans.find((x) => x.key === key);
  if (!p) { plans.unshift(p = { key, ...sliced(() => plantSteps(site, runway, maps, quality)) }); plans.length = Math.min(plans.length, 3); }
  return p;
}

export function createFlora({ site, runway, quality = 'high', maps = null }) {
  const group = new THREE.Group(); group.name = 'flora';
  const atlas = floraAtlas(site.id).get();
  const sp = SPECIES[site.id], uRange = { value: FLORA.range[quality] ?? 3600 };
  const material = new THREE.ShaderMaterial({
    name: 'flora', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: shadedUniforms({ uAtlas: { value: atlas }, uRange, uAspect: { value: [new THREE.Vector4(...sp.aspect.slice(0, 4)), new THREE.Vector4(...sp.aspect.slice(4))] } }),
  });
  let chunks = [];

  function build(q) {
    for (const c of chunks) { group.remove(c); c.geometry.dispose(); }
    chunks = [];
    let n = 0;
    for (const { plants, all, idx, x, z, r } of floraWork(site, runway, maps, q).get()) {
      n += plants; const g = new THREE.BufferGeometry();
      g.setAttribute('aI', new THREE.BufferAttribute(all, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 6, z), r);
      const m = new THREE.Mesh(g, material); m.matrixAutoUpdate = false; m.renderOrder = 1; m.name = 'flora'; chunks.push(m); group.add(m);
    }
    uRange.value = FLORA.range[q] ?? 3600;
    return n;
  }
  let current = quality, count = build(quality);
  return {
    group, get count() { return count; },
    /** The plants higher than a man within r meters of a place, [[x, z, height], ...]: what might stand between a camera and the shuttle. */
    near(x, z, r) { const out = []; for (const { geometry } of chunks) { const a = geometry.attributes.aI.array; for (let i = 0; i < a.length; i += 16) if (a[i + 2] > 2 && Math.hypot(a[i] - x, a[i + 1] - z) < r) out.push([a[i], a[i + 1], a[i + 2]]); } return out; },
    update(camera) { // whole chunks out of range cost nothing
      const p = camera.position, r = uRange.value;
      for (let i = 0; i < chunks.length; i++) { const s = chunks[i].geometry.boundingSphere, reach = r + s.radius; chunks[i].visible = s.center.distanceToSquared(p) < reach * reach; }
    },
    setQuality(q) { if (q !== current) { current = q; count = build(q); } },
    dispose() { for (const c of chunks) c.geometry.dispose(); material.dispose(); },
  };
}

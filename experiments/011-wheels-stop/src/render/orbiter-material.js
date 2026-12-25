// What the orbiter is made of. One MeshStandardMaterial, patched: the fragment shader knows from the zone number and the
// rest position whether a pixel is black tile, white blanket, reinforced carbon, glass, engine bell or rubber, and paints
// tile grids, seams, markings and wear analytically. Lines stay crisp at two metres and melt into their average at two
// kilometres, with no big textures: only a 1024x512 lettering atlas and a 128 px noise tile.
import * as THREE from 'three';
import { PART_COUNT, ZONE } from './orbiter-mesh.js';
import { HINGES } from './orbiter-shape.js';
import { makeRng } from '../shared/rng.js';
import { applyAtmosphere } from '../world/atmosphere.js';

/** Paint shop. Linear albedo unless noted. */
const PAINT = {
  white: [0.80, 0.79, 0.765], tile: [0.040, 0.041, 0.045], tileAged: [0.255, 0.250, 0.242], rcc: [0.120, 0.123, 0.128],
  tileSize: 0.152, // m, the real six inches
};

// ------------------------------------------------------------------------------------------------ textures
const ATLAS_W = 1024, ATLAS_H = 512;
/** Atlas cells in pixels: x, y, w, h. */
const CELL = { us: [4, 4, 1016, 148], name: [4, 164, 620, 112], flag: [640, 164, 380, 200], usa: [4, 292, 440, 160] };

let noiseTex = null; // shared for the life of the page, 64 kB
function noise() {
  if (noiseTex) return noiseTex;
  const N = 128, d = new Uint8Array(N * N * 4), rnd = makeRng(0x5715);
  const layer = (cells) => { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => { const u = x / N * cells, v = y / N * cells, a = Math.floor(u), b = Math.floor(v), f = u - a, h = v - b, s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), q = (i, j) => g[(j % cells) * cells + (i % cells)]; return (q(a, b) * (1 - s) + q(a + 1, b) * s) * (1 - t) + (q(a, b + 1) * (1 - s) + q(a + 1, b + 1) * s) * t; }; };
  const a = layer(8), b = layer(16), c = layer(32), e = layer(64);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4;
    d[o] = rnd() * 255; d[o + 3] = rnd() * 255;                                          // r, a: one random number per texel, read with texelFetch
    d[o + 1] = (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2) * 255;                    // g: soft clouds
    d[o + 2] = (b(x, y) * 0.25 + c(x, y) * 0.35 + e(x, y) * 0.4) * 255;                  // b: grit
  }
  noiseTex = new THREE.DataTexture(d, N, N); noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter; noiseTex.magFilter = THREE.LinearFilter; noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}

function decalAtlas(name) {
  const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H;
  const g = c.getContext('2d'), font = (w, px) => { g.font = `${w} ${px}px "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif`; };
  g.textBaseline = 'alphabetic';
  const line = (text, [x, y, w, h], weight, colour) => { // fit the text to the cell: full width, natural proportions kept by choosing the cell
    font(weight, 100); const m = g.measureText(text), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, up = m.actualBoundingBoxAscent, dn = m.actualBoundingBoxDescent;
    g.save(); g.translate(x, y); g.scale(w / tw, h / (up + dn)); g.fillStyle = colour; g.fillText(text, m.actualBoundingBoxLeft, up); g.restore();
  };
  line('United States', CELL.us, 700, '#101114'); line(name, CELL.name, 600, '#101114'); line('USA', CELL.usa, 700, '#101114');
  const [fx, fy, fw, fh] = CELL.flag, sh = fh / 13;
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#e9e6df' : '#a3202f'; g.fillRect(fx, fy + i * sh, fw, sh + 0.5); }
  const cw = fw * 0.4, ch = sh * 7; g.fillStyle = '#25346b'; g.fillRect(fx, fy, cw, ch); g.fillStyle = '#e9e6df';
  for (let r = 0; r < 9; r++) for (let q = 0; q < (r % 2 ? 5 : 6); q++) {
    const sx = fx + cw * (r % 2 ? q + 1 : q + 0.5) / 6, sy = fy + ch * (r + 1) / 10, R = fh * 0.031;
    g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? R * 0.4 : R; g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = 8; t.flipY = false;
  return t;
}

/** How much of the lettering cell width a given name should take, so that all names have the same letter height. */
const nameLength = (name) => 1.98 * Math.max(0.6, Math.min(1.35, name.length / 9));

// ------------------------------------------------------------------------------------------------ analytic sun occlusion
// The airframe as a handful of primitives (elliptic tube, delta plate, fin plate). A ray toward the sun against these costs a
// few dozen instructions and replaces a shadow map, both for the airframe shadowing itself and for the shadow on the ground.
export const OCCLUSION_GLSL = /* glsl */`
float orbWing(float a, float s) { // signed distance to the planform, a = |x|, s = aft of nose
  float te = s - (32.06 - (a - 3.93) * 0.178);
  float d1 = max(max((15.21 + a - s) * 0.7071, a - 11.9), te);
  float d2 = max(max((a * 6.0 - 8.8 - s) * 0.164, max(a - 5.0, 5.5 - s)), te);
  return min(d1, d2);
}
float orbFin(float s, float h) { return max(max((17.97 + h - s) * 0.7071, h - 16.5), (s - 29.1 - h * 0.496) * 0.894); }
// 1 = fully in the shadow of the airframe. p, L in the body frame, spread = penumbra growth per metre, base = its minimum,
// px = width of a pixel across the airframe, so that the thin shadow of the fin fades instead of breaking up.
float orbShadow(vec3 p, vec3 L, float spread, float base, float px, bool self) {
  float sh = 0.0;
  vec3 iL = 1.0 / (L + vec3(1e-5));
  float t = (3.8 - p.y) * iL.y;
  if (t > 0.0) {
    vec3 q = p + L * t; float w = base + t * spread, d = orbWing(abs(q.x), q.z + 23.81);
    if (!self) d = min(d, max(max(abs(q.x) - 3.05, q.z - 10.9), 8.0 - q.z)); // the body flap lies in the same plane, near enough
    float on = self ? smoothstep(0.5, 1.0, abs(3.8 - p.y)) : 1.0;
    sh = on * smoothstep(w, -w, d);
  }
  { // the fin is a slab: inside its thickness take the point of the ray nearest the middle of the fin, which also handles edge-on sun.
    // Its root goes on down into the fuselage: far enough that nothing floats on the ground, and fading in at the crown so that no line is drawn on the skin.
    float hw = (0.28 + px * 0.6) * abs(iL.x); t = clamp(dot(vec2(12.2, 9.2) - p.yz, L.yz) / max(dot(L.yz, L.yz), 1e-4), -p.x * iL.x - hw, -p.x * iL.x + hw);
    vec3 q = p + L * t; float w = base + t * spread, d = orbFin(q.z + 23.81, q.y - 0.22), on = self ? smoothstep(0.42, 0.75, abs(p.x)) : 1.0;
    if (t > 0.0) sh = max(sh, on * smoothstep(w, -w, d) * (self ? smoothstep(7.2, 8.8, q.y) : smoothstep(5.6, 6.6, q.y)) * mix(1.0, 0.28 / (0.28 + px * 0.6), exp(-abs(L.x) * 12.0)));
  }
  { // fuselage: ellipse in the cross plane, swelling into the pods aft, tapering to the nose
    float a = dot(L.xy, L.xy); t = -dot(p.xy - vec2(0.0, 5.8), L.xy) / max(a, 1e-4);
    float s = p.z + L.z * t + 23.81, aft = smoothstep(27.3, 28.6, s), k = sqrt(clamp((s + 0.1) / 7.2, 0.0, 1.0));
    vec2 R = mix(vec2(2.68, 3.0), vec2(3.75, 3.7), aft), C = vec2(0.0, mix(mix(4.7, 5.8, k), 6.2, aft)); R *= mix(k, 1.0, step(7.0, s));
    vec2 o = (p.xy - C) / R, l = L.xy / R; float b = dot(o, l), e = dot(l, l); t = -b / max(e, 1e-4);
    float d = (sqrt(max(dot(o, o) - b * b / max(e, 1e-4), 0.0)) - 1.0) * min(R.x, R.y);
    d = max(d, max(-s, s - 32.6));
    float w = base + t * spread, on = self ? smoothstep(1.10, 1.32, length(o)) : 1.0;
    if (t > 0.0) sh = max(sh, on * smoothstep(w, -w, d));
  }
  return sh;
}
`;

// ------------------------------------------------------------------------------------------------ hull shader
const f = (x) => { const s = String(+x.toFixed(5)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(',')})`;
const cellUV = ([x, y, w, h]) => `vec4(${f(x / ATLAS_W)},${f(y / ATLAS_H)},${f((x + w) / ATLAS_W)},${f((y + h) / ATLAS_H)})`;
const zoneDefs = Object.entries(ZONE).map(([k, v]) => `#define Z_${k} ${v}`).join('\n');

const VERT_PARS = /* glsl */`
attribute vec4 aInfo; attribute vec2 aUv;
uniform vec4 uPart[${PART_COUNT * 3}];
varying vec3 vRest, vBody, vRestN, vViewB; varying vec2 vUv2; varying float vAO;
flat varying int vZone; flat varying float vMisc;
`;
const PART_GLSL = /* glsl */`
int partRow = int(aInfo.x + 0.5) * 3; vec4 pm0 = uPart[partRow], pm1 = uPart[partRow + 1], pm2 = uPart[partRow + 2];
`;
const FRAG_PARS = /* glsl */`
${zoneDefs}
varying vec3 vRest, vBody, vRestN, vViewB; varying vec2 vUv2; varying float vAO;
flat varying int vZone; flat varying float vMisc;
uniform sampler2D uNoise, uDecal;
uniform vec3 uSunB, uGroundRad; uniform vec4 uLamp[2]; uniform float uNear, uSpinBlur, uChine, uNameLen, uNightGlow;
uniform vec4 uFillAt[4]; uniform vec3 uBounce, uFillCol[4], uRim; uniform float uDark;
${OCCLUSION_GLSL}
float oRough, oMetal, oAO, oGloss; vec3 oEmit;

float aaStep(float d) { float w = max(fwidth(d), 1e-5) * 0.7; return smoothstep(-w, w, d); }      // 1 where d > 0
float band(float d, float half_) { float w = max(fwidth(d), 1e-5); return clamp((half_ + w * 0.5 - abs(d)) / w, 0.0, 1.0) * min(1.0, half_ * 2.0 / w + 0.15); } // thin line, keeps its weight when small
// Grid lines on the integers; w = half width in cells. Fades to its own average once cells get smaller than a pixel or two.
float grid(vec2 q, vec2 fw, float w) {
  vec2 d = abs(fract(q - 0.5) - 0.5), l = clamp((w + fw * 0.5 - d) / fw, 0.0, 1.0);
  l = mix(l, vec2(2.0 * w), smoothstep(0.35, 1.0, fw)); return 1.0 - (1.0 - l.x) * (1.0 - l.y);
}
float cellRnd(vec2 c) { ivec2 i = ivec2(floor(c)) & 127; return texelFetch(uNoise, i, 0).r; }
// Plain reads, though they stand in branches on the zone (which is the same for a whole triangle). textureGrad was tried for the sake of Direct3D's compiler: a hull that fills the view
// takes the software renderer a third longer, single pixels change on Mesa, and what Direct3D would gain nobody has measured.
float cloud(vec2 p) { return texture2D(uNoise, p).g; }
float grit(vec2 p) { return texture2D(uNoise, p).b; }

// Black tile: brick-laid six inch tiles, every one with its own tone, old ones greyer, a few replaced ones jet black.
vec3 blackTile(vec2 m, float aged) {
  vec2 q = m / ${f(PAINT.tileSize)}, fw = max(fwidth(q), vec2(1e-4));
  float row = floor(q.y); q.x += 0.5 * mod(row, 2.0);
  float far = smoothstep(0.35, 1.1, max(fw.x, fw.y));
  float r = mix(cellRnd(q), 0.5, far), big = cloud(m * 0.045) , mid = grit(m * 0.11);
  float g = clamp(aged * (0.25 + 1.1 * big) + ((r - 0.5) * 0.34 + (mid - 0.5) * 0.5) * min(1.0, 0.22 + aged * 1.3), 0.0, 1.0);
  g *= 1.0 - 0.6 * (1.0 - far) * step(r, 0.055) * step(0.2, aged);
  vec3 c = mix(${v3(PAINT.tile)}, ${v3(PAINT.tileAged)}, g);
  float ln = grid(q, fw, 0.022); oRough = mix(0.50, 0.72, g) + 0.2 * ln; oGloss = 1.0 - 0.6 * ln;
  return c * (1.0 - 0.62 * ln);
}
// White blanket: quilted rectangles, slightly different whites, yellowing, and streaks of re-entry soot running aft.
vec3 whiteCloth(vec2 m, float soot) {
  vec2 q = m / vec2(0.86, 0.62), fw = max(fwidth(q), vec2(1e-4)); q.x += 0.37 * mod(floor(q.y), 3.0);
  float far = smoothstep(0.35, 1.1, max(fw.x, fw.y)), r = mix(cellRnd(q + 31.0), 0.5, far);
  vec3 c = ${v3(PAINT.white)} * (0.96 + 0.07 * r) * (1.0 - 0.06 * soot * (1.0 - far) * step(r, 0.16));
  c *= mix(vec3(1.0), vec3(0.985, 0.955, 0.90), clamp(cloud(m * vec2(0.03, 0.07) + 0.3) * 1.5 - 0.35 + (r - 0.5) * 0.35, 0.0, 1.0));
  float streak = grit(m * vec2(0.022, 0.42) + 0.17) * 0.65 + cloud(m * vec2(0.05, 0.16)) * 0.55;
  c *= 1.0 - soot * 0.42 * smoothstep(0.60, 0.92, streak) * vec3(0.86, 0.95, 1.05);
  c *= 1.0 - 0.13 * smoothstep(0.62, 0.8, grit(m * 0.31)) * soot;
  c *= 1.0 - 0.16 * grid(q, fw, 0.011);
  oRough = 0.78; oGloss = 0.35; return c;
}
vec4 decalAt(vec2 p, vec4 phys, vec4 cell) { // phys: a0, b0, a1, b1 in metres mapped onto an atlas cell
  vec2 sz = phys.zw - phys.xy, t = (p - phys.xy) / sz;
  if (t.x <= 0.0 || t.y <= 0.0 || t.x >= 1.0 || t.y >= 1.0) return vec4(0.0);
  vec2 k = (cell.zw - cell.xy) / sz; return textureGrad(uDecal, mix(cell.xy, cell.zw, t), dFdx(p) * k * 0.6, dFdy(p) * k * 0.6); // sharper mip: lettering must read from far
}
vec3 ink(vec3 c, vec4 d) { return c * (1.0 - d.a) + d.rgb * mix(1.0, 0.93, c.g); }

vec3 paintFuse(float s, float h, float y, bool port, vec3 n) {
  bool belly = n.y < -0.62 || h < 3.2;
  float px = fwidth(s) + fwidth(h);
  // borders run along tile edges when you can see tiles, along the true curve when you cannot
  vec2 snap = (floor(vec2(s, h) / 0.152) + 0.5) * 0.152; snap = mix(snap, vec2(s, h), smoothstep(0.05, 0.12, px));
  float k = (y < 0.78 ? 2.41 : 2.24) - s;
  k = max(k, min(3.45 - s, 5.53 - h));
  k = max(k, min(6.66 - s, 5.41 + 0.129 * (snap.x - 3.54) - h));
  k = max(k, 4.03 + 0.115 * max(0.0, s - 29.3) - h);
  k = max(k, 0.055 - abs(s - 3.42 - (6.55 - h) * 0.083));
  if (h > 5.9) {
    k = max(k, min(min(s - 2.64, 3.11 - s), 0.60 - y));
    k = max(k, min(min(s - 5.04 - y * 0.42, 6.26 - s), 0.86 - y - max(0.0, 5.75 - s) * -0.1));
    k = max(k, min(min(min(s - 5.78, 6.16 - s), min(h - 6.62, 7.0 - h)), y - 1.6)); // tab below the side windows
  }
  float hatch = 9.0;
  if (port && s > 5.5 && s < 8.5) { vec2 c = vec2(6.98, 5.20); hatch = length(vec2(s, h) - c); k = max(k, 0.70 - length(snap - c)); k = min(k, max(hatch - 0.505, c.y - 0.44 - h)); }
  float black = aaStep(k);
  vec2 side = vec2(s, h), under = vec2(s + vRest.x, s - vRest.x) * 0.7071;
  float arc = atan(y, max(h - 5.4, 0.02)) * 3.0; if (h < 5.4) arc = 4.712 + (5.4 - h);
  vec3 dark = blackTile(belly ? under : s < 2.45 ? vec2(s, atan(vRest.x, h - 4.4) * 1.2) : h > 5.55 ? vec2(s, arc) : side, belly ? 0.62 : 0.10);
  float dr = oRough, dg = oGloss;
  float soot = 0.55 + 0.45 * smoothstep(12.0, 28.0, s) + 0.35 * smoothstep(6.9, 6.3, h) * smoothstep(8.0, 12.0, s);
  vec3 lite = whiteCloth(vec2(s, arc), soot);
  float fan = grit(vec2(s * 0.03, h * 0.9)); // for the soot below. Read out here: the level of detail comes from the neighbours, and at the edge of the branch some have not been in it
  // payload bay doors: centre seam, four joints, hinge line
  if (s > 8.4 && s < 27.4) {
    float s0 = 8.62 + (8.56 - h) * 0.06, inD = step(6.51, h);
    float ln = band(min(min(abs(s - s0), abs(s - 13.29)), min(min(abs(s - 17.94), abs(s - 22.59)), abs(s - 27.12))), 0.011) * inD;
    ln = max(ln, band(h - 6.51, 0.012) * step(s0, s)); ln = max(ln, band(y, 0.013) * step(8.0, h));
    ln = max(ln, 0.45 * band(min(min(abs(s - 13.42), abs(s - 18.07)), abs(s - 22.72)), 0.007) * inD);
    lite *= 1.0 - 0.72 * ln;
    lite *= 1.0 - 0.12 * smoothstep(0.55, 0.0, h - 6.51) * step(6.4, h);
    // hinge covers: real plates close up, but the lower levels of detail only have this paint, so the dotted line never pops
    if (abs(h - 6.51) < 0.30) {
      float e = 9.0; ${HINGES.map(([s, l]) => `e = min(e, abs(s - ${f(s)}) - ${f(l)});`).join(' ')}
      e = max(e, abs(h - 6.51) - 0.09); lite *= 1.0 - 0.93 * smoothstep(px * 0.5 + 0.004, -px * 0.5 - 0.004, e);
    }
    // soot fans trailing the hinge covers
    lite *= 1.0 - 0.22 * smoothstep(0.55, 0.85, fan) * smoothstep(1.3, 0.0, abs(h - 6.2));
  }
  lite *= 1.0 - 0.9 * band(s - 27.24, 0.045) * smoothstep(6.7, 7.1, h) * step(0.45, y); // dark gap ahead of the pods
  lite *= 1.0 - 0.30 * band(s - 7.92 + (h - 5.5) * 0.02, 0.008) * step(4.1, h);
  // markings
  float a = port ? s : -s; vec2 q = vec2(a, -h); vec4 d = vec4(0.0);
  if (n.x * vRest.x > 0.0 && h > 4.2 && h < 7.2) {
    if (s > 21.0) d = decalAt(q, port ? vec4(21.25, -5.50, 26.65, -4.66) : vec4(-26.65, -5.50, -21.25, -4.66), ${cellUV(CELL.us)});
    else if (s > 19.0) d = decalAt(vec2(s, -h), vec4(19.46, -5.48, 20.80, -4.78), ${cellUV(CELL.flag)});
    else if (s < 9.0) { float t = h + (s - 7.4) * 0.03; d = decalAt(vec2(a, -t), port ? vec4(6.45, -6.80, 6.45 + uNameLen, -6.45) : vec4(-6.45 - uNameLen, -6.80, -6.45, -6.45), ${cellUV(CELL.name)}); }
  }
  lite = ink(lite, d);
  vec3 c = mix(lite, dark, black); oRough = mix(oRough, dr, black); oGloss = mix(oGloss, dg, black);
  if (hatch < 0.6) { // side hatch with its little round window
    c = mix(c, c * 0.35, band(hatch - 0.505, 0.012) * step(h, 9.0)); c = mix(c, vec3(0.012), aaStep(0.135 - hatch)); c *= 1.0 - 0.6 * band(hatch - 0.21, 0.01);
    if (hatch < 0.135) { oRough = 0.08; oGloss = 1.2; }
  }
  if (port && s < 5.2 && s > 4.3) { float st = min(abs(length(vec2(s - 4.70, h - 6.19)) - 0.17), abs(length(vec2((s - 4.85) * 0.7, h - 6.93)) - 0.13)); c *= 1.0 - 0.65 * band(st, 0.014); } // star tracker doors
  // nose cap: smooth grey carbon, a black gap, and the bleached halo behind it
  float cap = 0.44 + (5.08 - h) * 0.19 - s;
  float rc = aaStep(cap); vec3 car = ${v3(PAINT.rcc)} * (0.72 + 0.5 * cloud(vec2(atan(vRest.x, h - 4.4) * 0.16, s * 0.35)) + 0.25 * smoothstep(0.0, 0.4, s));
  c = mix(c, car, rc); oRough = mix(oRough, 0.44, rc); oGloss = mix(oGloss, 0.9, rc);
  c *= 1.0 - 0.8 * band(cap, 0.012);
  c += vec3(0.10, 0.10, 0.095) * smoothstep(0.42, 0.05, -cap) * (1.0 - rc) * smoothstep(0.45, 0.8, grit(vec2(atan(vRest.x, h - 4.4) * 0.9, s * 0.25)));
  if (belly) c *= 1.0 - 0.6 * band(max(abs(s - 27.6) - 0.62, abs(y - 1.02) - 0.68), 0.012); // umbilical doors
  return c;
}

vec3 paintWing(float s, float h, float y) {
  float d = vUv2.x, ad = abs(d), top = aaStep(d);
  float w = 0.33 + 0.30 * smoothstep(17.6, 20.8, s) - 0.10 * smoothstep(27.4, 28.7, s);
  float rcc = aaStep(min(w - ad, min(s - 17.35, 28.62 - s)));
  float edge = s > 17.35 ? w + 0.11 : 0.24; edge = mix(edge, max(edge, min(1.6, y - 2.62)), uChine * step(s, 18.9));
  float black = aaStep(max(edge - d, s - 28.98));
  black = max(black, aaStep(0.02 - abs(s - 28.56)) * top);
  if (d > 0.0 && s > 28.56) black = max(black, aaStep(0.035 - abs(fract((y + 0.1) / 0.72) - 0.5) * 0.72));
  vec3 dark = blackTile(d > 0.0 ? vec2(vUv2.y, d) : vec2(s + vRest.x, s - vRest.x) * 0.7071, d > 0.0 ? 0.08 : 0.62); float dr = oRough, dg = oGloss;
  vec3 lite = whiteCloth(vec2(s, y) + 7.0, 0.42 + 0.3 * smoothstep(26.0, 29.0, s));
  if (d > edge && s > 25.0) {
    float b = vRest.x; vec4 k = vec4(0.0);
    if (b > 0.0) { k = decalAt(vec2(s, b), vec4(0.0), vec4(0.0)); // starboard: flag over the name, tops toward the nose
      if (s < 27.3) k = decalAt(vec2(b, s), vec4(4.00, 26.08, 6.10, 27.20), ${cellUV(CELL.flag)});
      else k = decalAt(vec2(b, s), vec4(4.00, 27.46, 4.00 + uNameLen * 1.80, 28.08), ${cellUV(CELL.name)});
    } else k = decalAt(vec2(b, s), vec4(-7.55, 26.60, -4.10, 27.86), ${cellUV(CELL.usa)});
    lite = ink(lite, k);
  }
  vec3 c = mix(lite, dark, black); oRough = mix(oRough, dr, black); oGloss = mix(oGloss, dg, black);
  // carbon leading edge: 22 panels, each a little different, thin dark seals between them
  float pn = (vUv2.y - 11.45) / 0.665, id = floor(pn), seam = band((fract(pn + 0.5) - 0.5) * 0.665, 0.014);
  vec3 car = ${v3(PAINT.rcc)} * (0.80 + 0.30 * cellRnd(vec2(id + 0.5, y * 0.0 + (vRest.x > 0.0 ? 3.5 : 9.5))) + 0.35 * (cloud(vec2(vUv2.y * 0.07, d * 0.4)) - 0.4));
  car *= 1.0 - 0.55 * seam; car *= 1.0 + 0.35 * smoothstep(0.18, 0.0, ad);
  c = mix(c, car, rcc); oRough = mix(oRough, 0.46, rcc); oGloss = mix(oGloss, 0.85, rcc);
  c *= 1.0 - 0.55 * band(ad - w, 0.010) * step(17.35, s) * step(s, 28.62);
  // main gear door outline
  if (d < 0.0) c *= 1.0 - 0.7 * band(max(abs(s - 22.34) - 1.94, abs(y - 3.47) - 0.81), 0.014);
  return c;
}

vec3 surface() {
  float s = vRest.z + 23.81, h = vRest.y - 0.22, y = abs(vRest.x); vec3 n = normalize(vRestN);
  oRough = 0.6; oMetal = 0.0; oAO = vAO; oGloss = 1.0; oEmit = vec3(0.0);
  if (vZone == Z_FUSE) return paintFuse(s, h, y, vRest.x < 0.0, n);
  if (vZone == Z_WING) return paintWing(s, h, y);
  if (vZone == Z_TILE) { vec3 c = blackTile(abs(n.y) > 0.6 ? vec2(s + vRest.x, s - vRest.x) * 0.7071 : abs(n.x) > 0.6 ? vec2(s, h) : vec2(vRest.x, h), n.y < -0.5 ? 0.6 : 0.12); return c; }
  if (vZone == Z_ELEVON) {
    float k = aaStep(max(max(0.09 - vUv2.x, 0.17 - vUv2.y), 29.64 - s)); vec3 dk = blackTile(vec2(y, s), 0.1); float r = oRough;
    vec3 c = mix(whiteCloth(vec2(s, y) + 3.0, 0.5), dk, k); oRough = mix(oRough, r, k); return c;
  }
  if (vZone == Z_FIN) {
    vec2 q = vec2(s + h, s - h) * 0.7071; float w = mix(0.58, 0.17, smoothstep(34.2, 34.9, s));
    float k = max(w - vUv2.x, min(min(vUv2.y + 0.05, 0.33 - vUv2.y), min(h - 10.95, 15.72 - h)));
    if (h > 15.6) k = max(k, s - (36.83 + (h - 15.6) * 0.42) + 0.17);
    if (h > 15.3) k = max(k, min(15.74 - h, vUv2.y + 0.4) * step(0.0, 0.4 - vUv2.y));
    float b = aaStep(k); vec3 dk = blackTile(q, 0.10); float r = oRough, gl = oGloss;
    vec3 c = whiteCloth(q * vec2(0.8, 1.0) + 11.0, 0.55); c = mix(c, dk, b); oRough = mix(oRough, r, b); oGloss = mix(oGloss, gl, b); return c;
  }
  if (vZone == Z_RUDDER) {
    if (vMisc > 0.5) { float b = aaStep(max(max(0.12 - vUv2.x, 0.10 - vUv2.y), max(vUv2.y - 4.9, 0.035 - abs(vUv2.y - 2.46)))); vec3 dk = blackTile(vec2(vUv2.x, vUv2.y), 0.1); float r = oRough; vec3 c = whiteCloth(vUv2 + 5.0, 0.35); c = mix(c, dk, b); oRough = mix(oRough, r, b); return c; }
    vec2 q = vUv2 / vec2(0.8, 0.62), fw = max(fwidth(q), vec2(1e-4)); float g = grid(q, fw, 0.05); oRough = 0.55; oMetal = 0.2; return vec3(0.27, 0.262, 0.245) * (1.0 - 0.5 * g) * (0.8 + 0.4 * cloud(vUv2 * 0.2));
  }
  if (vZone == Z_POD) {
    float ang = atan(y - 2.3, h - 7.6) * 1.8; vec3 c = whiteCloth(vec2(s + 0.4, ang) + 17.0, 0.85);
    c *= 1.0 - 0.20 * band(s - 27.90, 0.012) - 0.22 * band(s - 30.1, 0.007); c *= 1.0 - 0.85 * aaStep(27.30 - s);
    if (vMisc < 0.5 && y > 2.2 && s < 29.2) { vec2 q = (floor(vec2(s, h) / 0.17) + 0.5) * 0.17; q = mix(q, vec2(s, h), smoothstep(0.05, 0.12, fwidth(s) + fwidth(h)));
      float b = aaStep(0.44 - length((q - vec2(28.12, 7.62)) * vec2(0.95, 0.85))); vec3 dk = blackTile(vec2(s, h), 0.05); c = mix(c, dk, b); oGloss = mix(0.35, 0.8, b); oRough = mix(0.78, 0.5, b); }
    return c;
  }
  if (vZone == Z_GLASS) { oRough = 0.06; oGloss = 1.9; oEmit = uNightGlow * vec3(0.030, 0.036, 0.034) * (0.6 + 0.8 * smoothstep(0.3, -0.3, vUv2.x)); return vec3(0.010, 0.012, 0.014); }
  if (vZone == Z_FRAME) { vec2 q = vec2(vUv2.x, (vUv2.y - 0.5) * 2.2); vec2 e = vec2(fract(q.x) - 0.5, q.y); float r = length(e), fw = max(fwidth(q.x), 1e-3); oRough = 0.5; return mix(vec3(0.022), vec3(0.5), 0.55 * smoothstep(0.17 + fw, 0.17 - fw, r) * smoothstep(0.9, 0.3, fw)); }
  if (vZone == Z_BASE) { if (vMisc > 100.0) { oRough = 0.9; oGloss = 0.2; return vec3(0.42, 0.41, 0.385) * (0.75 + 0.4 * cloud(vRest.xy * 0.2)); } vec3 c = blackTile(vec2(vRest.x, h), 0.22); c *= 0.85 + 0.5 * cloud(vRest.xy * 0.09); oRough = 0.75; oGloss = 0.7; return c; }
  if (vZone == Z_BELL) {
    float q = vUv2.x * 210.0, fw = fwidth(q), tube = mix(0.5 + 0.5 * cos(6.2832 * q), 0.5, smoothstep(0.3, 0.8, fw)); oMetal = 0.55; oRough = 0.50;
    if (vMisc > 1.5) { oRough = 0.35; return vec3(0.36, 0.33, 0.30); }
    vec3 c = vMisc > 0.5 ? vec3(0.17, 0.165, 0.16) : mix(vec3(0.105, 0.098, 0.092), vec3(0.17, 0.145, 0.12), vUv2.y * vUv2.y); return c * (0.78 + 0.34 * tube) * (0.75 + 0.5 * cloud(vec2(vUv2.x * 2.0, vUv2.y * 0.6)));
  }
  if (vZone == Z_BELLIN) {
    float q = vUv2.x * 170.0, fw = fwidth(q), tube = mix(0.5 + 0.5 * cos(6.2832 * q), 0.5, smoothstep(0.3, 0.8, fw)); oMetal = 0.6; oRough = 0.42;
    float t = vUv2.y; vec3 c = mix(vec3(0.21, 0.185, 0.16), vec3(0.045, 0.042, 0.042), smoothstep(0.0, 0.75, t)); return c * (0.75 + 0.4 * tube) * (0.8 + 0.4 * cloud(vec2(vUv2.x * 3.0, t * 0.4)));
  }
  if (vZone == Z_TIRE) { float u = vUv2.x, tread = step(0.9, vUv2.y); float g = band(fract(u * 2.5 + 0.5) - 0.5, 0.05) * tread; oRough = 0.88; oGloss = 0.35; vec3 c = vec3(0.021, 0.021, 0.022) * (0.8 + 0.5 * grit(vec2(vUv2.x * 0.6, atan(vRest.y - 0.6, vRest.z) * 0.2))); return c * (1.0 - 0.6 * g) + vec3(0.012) * tread; }
  if (vZone == Z_HUB) {
    float R = h < 0.5 && s > 10.0 ? 0.288 : 0.206, r = length(vUv2) / R, a = atan(vUv2.y, vUv2.x) * 1.5915; // ten holes
    float hole = smoothstep(0.62, 0.52, length(vec2((fract(a) - 0.5) * 2.2 * r, (r - 0.66) * 3.0))); hole = mix(hole, 0.30 * smoothstep(0.30, 0.1, abs(r - 0.66)), uSpinBlur);
    oRough = 0.4; vec3 c = vec3(0.62, 0.62, 0.60) * (0.85 + 0.2 * smoothstep(0.9, 0.2, r)); c = mix(c, vec3(0.03), hole * 0.92); c *= 1.0 - 0.55 * band(r - 0.93, 0.03) - 0.4 * band(r - 0.33, 0.03); return vMisc > 0.5 ? c : c * 0.5;
  }
  if (vZone == Z_PAINT) { oRough = 0.38; return vec3(0.74, 0.74, 0.725) * (0.80 + 0.28 * cloud(vRest.yz * 0.31 + vRest.x)) ; }
  if (vZone == Z_CHROME) { oRough = 0.24; oMetal = 0.9; if (vMisc > 0.5) { oRough = 0.6; return vec3(0.16, 0.15, 0.145); } return vec3(0.62, 0.63, 0.65); }
  if (vZone == Z_DOORIN) { if (vMisc > 0.5) { oRough = 0.8; return vec3(0.20, 0.10, 0.075); } vec2 q = vUv2 / vec2(0.54, 0.78), fw = max(fwidth(q), vec2(1e-4)); oRough = 0.42; oMetal = 0.25; return vec3(0.52, 0.52, 0.49) * (1.0 - 0.55 * grid(q, fw, 0.03)) * (0.8 + 0.3 * cellRnd(q + 60.0)); }
  if (vZone == Z_WELL) { // a real box seen through the opening: find where the view ray meets its walls
    vec3 v = normalize(vViewB); vec2 lim = vMisc > 1.5 ? vec2(0.56, 2.88) : vec2(1.62, 3.88); float sx = vRest.x < 0.0 ? -1.0 : 1.0;
    vec3 rd = vec3(v.x * sx, v.z, max(v.y, 0.02)); vec2 tw = (step(vec2(0.0), rd.xy) * lim - vUv2) / (rd.xy + vec2(1e-5)); float t = min(min(tw.x, tw.y), 1.15 / rd.z);
    vec3 p = vec3(vUv2, 0.0) + rd * t; vec2 g = t == tw.x ? p.yz : t == tw.y ? p.xz : p.xy; vec2 q = g / 0.42, fw = max(fwidth(q), vec2(1e-3));
    float dp = p.z / 1.15; oAO = mix(0.75, 0.16, sqrt(dp)); oRough = 0.8; oGloss = 0.1; return vec3(0.20, 0.215, 0.18) * (0.7 + 0.5 * cellRnd(q)) * (1.0 - 0.5 * grid(q, min(fw, vec2(0.6)), 0.07)) * mix(0.9, 0.25, dp);
  }
  if (vZone == Z_PORT) { float r = length(vUv2); float w = fwidth(r); oRough = 0.5; oMetal = 0.4; vec3 c = mix(vec3(0.006) + vec3(0.05, 0.047, 0.043) * smoothstep(0.0, 0.9, r) * (0.6 + 0.6 * vUv2.x), vec3(0.17, 0.165, 0.155), smoothstep(0.84 - w, 0.84 + w, r)); oAO *= 0.8; return c; }
  // access panel: white plate, dark gap; vents are dark, the umbilical plate is freckled with connectors
  vec2 e = 1.0 - abs(vUv2); vec2 fw2 = max(fwidth(vUv2), vec2(1e-4)); float brd = 1.0 - min(smoothstep(0.0, fw2.x * 1.5 + 0.035, e.x), smoothstep(0.0, fw2.y * 1.5 + 0.035, e.y));
  vec3 c = whiteCloth(vec2(s, h) + 2.0, 0.5) * vec3(0.98, 0.975, 0.96); if (vMisc > 0.5 && vMisc < 1.5) { oRough = 0.6; return vec3(0.035); }
  if (vMisc > 1.5) { vec2 q = vUv2 * 4.5, fq = max(fwidth(q), vec2(1e-3)); vec2 u = fract(q) - 0.5; float dt = smoothstep(0.28, 0.18, length(u)) * step(cellRnd(q + 9.0), 0.72) * smoothstep(0.7, 0.3, max(fq.x, fq.y)); c = mix(c * vec3(0.97, 0.93, 0.80), vec3(0.09), dt * 0.8); }
  return c * (1.0 - 0.6 * brd);
}
`;

const SUN_PATCH = /* glsl */`
		directLight.color *= hullSun;
		#ifdef ATMOSPHERE_GLSL
		directLight.color *= atmCloudShadow(vAtmPos);
		#endif`;

/** Everything the shaders read. Cheap: textures are only made by createHullMaterial, so a ghost never pays for them. */
export function createHullUniforms(name) {
  return {
    uPart: { value: new Float32Array(PART_COUNT * 12) }, uNoise: { value: null }, uDecal: { value: null },
    uSunB: { value: new THREE.Vector3(0.4, 0.8, 0.2) }, uGroundRad: { value: new THREE.Vector3(0.12, 0.12, 0.11) }, uSkyRad: { value: new THREE.Vector3(0.3, 0.45, 0.7) },
    uLamp: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uNear: { value: 0 }, uSpinBlur: { value: 0 }, uChine: { value: /columbia/i.test(name) ? 1 : 0 }, uNameLen: { value: nameLength(name) }, uNightGlow: { value: 0 },
    // night only: light from the lit concrete below, four wide sources (two lamps, two convoy floodlights; position in the world, 1 / reach squared), a rim; uDark = any of it is on
    uDark: { value: 0 }, uBounce: { value: new THREE.Vector3() }, uFillAt: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uFillCol: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uRim: { value: new THREE.Vector3() },
  };
}

export function createHullMaterial(name, uniforms) {
  uniforms.uNoise.value = noise(); uniforms.uDecal.value = decalAtlas(name);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.name = 'orbiter';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_PARS + sh.vertexShader
      .replace('#include <beginnormal_vertex>', PART_GLSL + 'vec3 objectNormal = vec3(dot(pm0.xyz, normal), dot(pm1.xyz, normal), dot(pm2.xyz, normal)) + vec3(0.0, 1e-6, 0.0);')
      .replace('#include <begin_vertex>', /* glsl */`
        vec4 restP = vec4(position, 1.0); vec3 transformed = vec3(dot(pm0, restP), dot(pm1, restP), dot(pm2, restP));
        vRest = position; vRestN = normal; vBody = transformed; vUv2 = aUv; vAO = aInfo.z / 255.0; vZone = int(aInfo.y + 0.5); vMisc = aInfo.w;`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n vViewB = mvPosition.xyz * mat3(modelViewMatrix);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + 'uniform vec3 uSkyRad;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb = surface();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = oRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = oMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = oEmit;')
      .replace('#include <lights_fragment_begin>', 'float hullSun = 1.0 - 0.94 * orbShadow(vBody, uSunB, 0.012, 0.05, 0.0, true);\n'
        + THREE.ShaderChunk.lights_fragment_begin.replace(/getDirectionalLightInfo\(\s*directionalLight,\s*directLight\s*\);/, (q) => q + SUN_PATCH))
      // Xenon trailers either side of the threshold at night: two more lights, only paid for when they are on.
      .replace('#include <lights_fragment_maps>', /* glsl */`
        for (int k = 0; k < 2; k++) if (uLamp[k].w > 0.002) {
          IncidentLight lamp; lamp.direction = normalize((viewMatrix * vec4(uLamp[k].xyz, 0.0)).xyz); lamp.color = vec3(2.55, 2.95, 3.5) * uLamp[k].w; lamp.visible = true;
          RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        }
        // What the lamps light first and she second: soft light with no edge to it, so it goes in with the ambient and is dimmed by the same occlusion.
        if (uDark > 0.0) {
          vec3 wn = inverseTransformDirection(geometryNormal, viewMatrix); irradiance += uBounce * (0.5 - 0.5 * wn.y);
          for (int k = 0; k < 4; k++) { vec3 to = uFillAt[k].xyz - vAtmPos; float d2 = dot(to, to); irradiance += uFillCol[k] * (max(0.0, dot(wn, to) * inversesqrt(d2) * 0.8 + 0.2) / (1.0 + d2 * uFillAt[k].w)); }
          float edge = 1.0 - saturate(dot(geometryNormal, geometryViewDir)); reflectedLight.directSpecular += uRim * (edge * edge * edge * (0.65 + 0.35 * wn.y));
        }
        #include <lights_fragment_maps>`)
      // Reflections of the very sky the dome draws, and of the ground below: cheap, and it makes glass, carbon and tile read as such.
      .replace('#include <lights_fragment_maps>', /* glsl */`
        { vec3 rv = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
          float up = smoothstep(-0.12 - 0.5 * oRough, 0.10 + 0.5 * oRough, rv.y);
          vec3 skyR;
          #ifdef ATMOSPHERE_GLSL
            skyR = atmSky(normalize(vec3(rv.x, max(rv.y, 0.02) + 0.35 * oRough, rv.z)), cameraPosition.y);
          #else
            skyR = uSkyRad;
          #endif
          vec3 env = mix(uGroundRad * (1.0 - 0.6 * uNear * step(vBody.y, 4.0)), skyR, up);
          radiance += env * oGloss * mix(1.0, oAO, 0.7) * mix(1.0, 0.45, step(vBody.y, 3.6) * uNear); }`)
      .replace('#include <aomap_fragment>', /* glsl */`
        float amb = oAO * (1.0 - 0.55 * uNear * smoothstep(0.1, -0.8, normalize(vRestN).y) * smoothstep(4.6, 3.0, vBody.y));
        reflectedLight.indirectDiffuse *= amb;`);
  };
  m.customProgramCacheKey = () => 'orbiter-hull-2';
  applyAtmosphere(m, { cloudShadow: false }); // cloud shadows are applied above, together with the airframe's own
  return { material: m, dispose() { m.dispose(); uniforms.uDecal.value.dispose(); uniforms.uDecal.value = null; } };
}

// ------------------------------------------------------------------------------------------------ ghost
/** Your best run as a hologram: depth first, then one translucent skin with a bright rim and slow scan lines. */
export function createGhostMaterials(uniforms) {
  const u = { uPart: uniforms.uPart, uTime: { value: 0 }, uColor: { value: new THREE.Color(0.10, 0.62, 0.85) }, uAlpha: { value: 1 } };
  const vs = /* glsl */`
    attribute vec4 aInfo; attribute vec2 aUv; uniform vec4 uPart[${PART_COUNT * 3}];
    varying vec3 vN, vV, vB; varying float vAO;
    void main() { ${PART_GLSL}
      vec4 rp = vec4(position, 1.0); vec3 p = vec3(dot(pm0, rp), dot(pm1, rp), dot(pm2, rp));
      vec3 n = vec3(dot(pm0.xyz, normal), dot(pm1.xyz, normal), dot(pm2.xyz, normal)) + vec3(0.0, 1e-6, 0.0);
      vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalMatrix * n; vV = -mv.xyz; vB = p; vAO = aInfo.z / 255.0;
      gl_Position = projectionMatrix * mv; }`;
  const depth = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false, depthWrite: true, transparent: true }); // "transparent" only to be sorted after the sky
  const skin = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: vs, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, blending: THREE.NormalBlending,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha; uniform vec3 uColor; varying vec3 vN, vV, vB; varying float vAO;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV); float f = 1.0 - abs(dot(n, v)); float rim = f * f * f;
        float q = vB.z * 1.6 - uTime * 1.3, w = fwidth(q); float line = mix(smoothstep(0.42, 0.5, abs(fract(q) - 0.5)), 0.12, smoothstep(0.25, 0.7, w));
        float sweep = exp(-pow((fract(uTime * 0.11) * 60.0 - 32.0 - vB.z) * 0.35, 2.0));
        float a = 0.20 + 0.72 * smoothstep(0.35, 0.95, f) + 0.12 * line + 0.25 * sweep;
        vec3 c = mix(uColor, vec3(0.75, 0.97, 1.0), rim * 0.85 + sweep * 0.35);
        gl_FragColor = vec4(c, a * uAlpha * mix(0.6, 1.0, vAO));
        #include <colorspace_fragment>
      }`,
  });
  return { depth, skin, uniforms: u, dispose() { depth.dispose(); skin.dispose(); } };
}

// The ground, sea included: one adaptive mesh, one draw call, one shader that reads three nested painted maps (bake.js)
// and adds tiling grain (detail.js) that appears as you descend. Water lives in the same shader, so no shoreline can z-fight.
import * as THREE from 'three';
import { bakeSteps, BAND, MAP_N, SLOPE_MAX } from './bake.js';
import { siteRelief, MOAT, SHOULDER_W } from './ground.js';
import { worldToGeo } from './sites.js';
import { detailTexture, waveTexture } from './detail.js';
import { sliced } from './sliced.js';
import { SHADE_GLSL, shadedUniforms } from './shade.js';

/** Half the edge of the ground square (m). Haze has swallowed everything well before this for any camera on the approach. */
const HALF = 320000, GRID = 2048, CELL = HALF * 2 / GRID;
/** Allowed height error of the mesh as a fraction of the distance from the runway, by quality. */
const TOLERANCE = { low: 0.0042, medium: 0.0028, high: 0.0019, ultra: 0.0013 };

/**
 * Crack-free adaptive mesh by longest-edge bisection on a virtual grid: a vertex switched on switches on the two vertices it
 * depends on, so neighbouring triangles always agree about their shared edge.
 */
function* meshSteps(site, runway, relief, quality) {
  const S = GRID, W = S + 1, on = new Uint8Array(W * W), H = relief ? new Float32Array(W * W).fill(NaN) : null, g = { e: 0, n: 0 };
  const tol = TOLERANCE[quality] ?? TOLERANCE.high;
  const X = (i) => i * CELL - HALF;
  const height = (i, j) => {
    if (!H) return 0;
    const o = j * W + i; let h = H[o];
    if (h !== h) { worldToGeo(site, runway, X(i), X(j), g); H[o] = h = relief(g.e, g.n); }
    return h;
  };
  const activate = (i, j) => {
    if (i < 0 || j < 0 || i > S || j > S || on[j * W + i]) return;
    on[j * W + i] = 1;
    if ((i === 0 || i === S) && (j === 0 || j === S)) return;
    const s = Math.min(i ? i & -i : S, j ? j & -j : S); // step of this vertex' level
    if (s >= S / 2 && i === S / 2 && j === S / 2) return;
    const io = (i / s) & 1, jo = (j / s) & 1;
    if (io && !jo) { activate(i, j - s); activate(i, j + s); } else if (jo && !io) { activate(i - s, j); activate(i + s, j); } else {
      if (((i - s) / (2 * s) + (j - s) / (2 * s)) & 1) { activate(i - s, j - s); activate(i + s, j + s); } else { activate(i - s, j + s); activate(i + s, j - s); }
    }
  };
  const minCell = 2;
  // a, b = ends of the hypotenuse, c = right angle
  const divide = (ai, aj, bi, bj) => { // true if this triangle has to be cut in two
    const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1, len = Math.max(Math.abs(ai - bi), Math.abs(aj - bj));
    if (len < minCell) return false;
    const x = X(mi), z = X(mj), L = len * CELL, d = Math.hypot(x, z);
    let want = L > 1500 + d * 0.42; // plain size limit: keeps interpolation accurate under the camera
    // Under the runway much finer still: a triangle that runs a kilometre past the camera loses its depth to rounding, and then the ground covers the pavement (see NUDGE in runway.js).
    if (!want && L > 260 && Math.abs(x) < 120 + L * 0.5 && z < runway.overrun + 200 + L * 0.5 && z > -runway.length - runway.overrun - 200 - L * 0.5) want = true;
    if (!want && relief) {
      worldToGeo(site, runway, x, z, g);
      const hilly = relief.near(g.e, g.n, L * 0.7);
      if (hilly) {
        const far = Math.max(0, d - 9000);
        want = L > 900 + far * 0.05 || Math.abs(height(mi, mj) - (height(ai, aj) + height(bi, bj)) / 2) > 5 + far * tol;
      }
    }
    if (want) activate(mi, mj);
    return on[mj * W + mi] === 1;
  };
  const refine = (ai, aj, bi, bj, ci, cj) => {
    if (!divide(ai, aj, bi, bj)) return;
    const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1; refine(ci, cj, ai, aj, mi, mj); refine(bi, bj, ci, cj, mi, mj);
  };
  function* walk(ai, aj, bi, bj, ci, cj, depth) { // the first few cuts, with a breath after each piece
    if (!divide(ai, aj, bi, bj)) return;
    const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1;
    if (depth) { yield* walk(ci, cj, ai, aj, mi, mj, depth - 1); yield* walk(bi, bj, ci, cj, mi, mj, depth - 1); } else { refine(ci, cj, ai, aj, mi, mj); refine(bi, bj, ci, cj, mi, mj); yield; }
  }
  on[(S / 2) * W + S / 2] = 1;
  yield* walk(0, 0, S, S, S, 0, 5); yield* walk(S, S, 0, 0, 0, S, 5);
  const pos = [], idx = [], ref = new Int32Array(W * W).fill(-1);
  const vertex = (i, j) => { const o = j * W + i; let k = ref[o]; if (k < 0) { ref[o] = k = pos.length / 3; pos.push(X(i), height(i, j), X(j)); } return k; };
  const emit = (ai, aj, bi, bj, ci, cj) => {
    const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1;
    if (Math.max(Math.abs(ai - bi), Math.abs(aj - bj)) >= minCell && on[mj * W + mi]) { emit(ci, cj, ai, aj, mi, mj); emit(bi, bj, ci, cj, mi, mj); return; }
    idx.push(vertex(ai, aj), vertex(bi, bj), vertex(ci, cj));
  };
  emit(0, 0, S, S, S, 0); emit(S, S, 0, 0, 0, S);
  return { pos: new Float32Array(pos), idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
const shapes = []; // the last few meshes as plain arrays: {key, step, get}
export function meshWork(site, runway, quality) {
  const key = `${site.id}/${runway.id}/${quality}`; let s = shapes.find((x) => x.key === key);
  if (!s) { shapes.unshift(s = { key, ...sliced(() => meshSteps(site, runway, siteRelief(site), quality)) }); shapes.length = Math.min(shapes.length, 3); }
  return s;
}
function buildMesh(site, runway, quality) {
  const { pos, idx } = meshWork(site, runway, quality).get(), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), HALF * 1.6);
  return geo;
}

function arrayTexture(data, size, depth, format, srgb, aniso) {
  const t = new THREE.DataArrayTexture(data, size, size, depth);
  t.format = format; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
precision highp sampler2DArray;
varying vec3 vW;
uniform sampler2DArray uMap, uCtl, uSlope;
uniform sampler2D uDet, uWave;
uniform vec4 uLay[3];     // centre x, centre z, 1/size, metres per texel
uniform vec4 uMoat;       // inner, outer, z near end, z far end
uniform vec3 uPaved;      // half width, z near end, z far end of the solid concrete that will be painted over all this; 0 = none
uniform vec3 uCrown;      // foliage tint relative to the painted colour
uniform vec2 uGrid;       // cos, sin of the site grid in the world frame
${SHADE_GLSL}

vec4 det(vec2 p, float s, vec2 dx, vec2 dy) { return textureGrad(uDet, p * s, dx * s, dy * s); }
// The same on a turned grid. Gradients are always given: after the early way out below the automatic ones are not defined.
vec4 turned(vec2 p, float c, float n, float s, float o, vec2 dx, vec2 dy) { mat2 M = mat2(c, n, -n, c) * s; return textureGrad(uDet, M * p + o, M * dx, M * dy); }

void main() {
  vec2 p = vW.xz, dx = dFdx(p), dy = dFdy(p);
  vec2 px = abs(dx) + abs(dy);
  if (abs(p.x) + px.x < uPaved.x && p.y + px.y < uPaved.y && p.y - px.y > uPaved.z) {
    // Under the runway decal: nobody will see this pixel, so say "concrete" and go home. A quarter of the ground's cost during a rollout.
    gl_FragColor = vec4(vec3(0.137, 0.131, 0.117) * (uSunCol * max(uSun.y, 0.0) + uSkyCol), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  float foot = sqrt(max(dot(dx, dx), dot(dy, dy)));                 // metres per pixel along the long axis of the footprint
  float fine = sqrt(abs(dx.x * dy.y - dx.y * dy.x));                // geometric mean footprint: what isotropic grain sees

  // ---- painted maps
  vec2 q0 = abs(p - uLay[0].xy) * uLay[0].z, q1 = abs(p - uLay[1].xy) * uLay[1].z;
  float w0 = 1.0 - smoothstep(0.44, 0.495, max(q0.x, q0.y)), w1 = 1.0 - smoothstep(0.44, 0.495, max(q1.x, q1.y));
  vec4 map = vec4(0.0), ctl = vec4(0.0); vec2 slope = vec2(0.0);
  if (w0 > 0.0) {
    vec3 uv = vec3((p - uLay[0].xy) * uLay[0].z + 0.5, 0.0);
    map = textureGrad(uMap, uv, dx * uLay[0].z, dy * uLay[0].z) * w0; ctl = textureGrad(uCtl, uv, dx * uLay[0].z, dy * uLay[0].z);
    ctl.r = (ctl.r - 0.498) * uLay[0].w; ctl *= w0;
  }
  float w = (1.0 - w0) * w1;
  if (w > 0.0) {
    vec3 uv = vec3((p - uLay[1].xy) * uLay[1].z + 0.5, 1.0);
    vec4 c = textureGrad(uCtl, uv, dx * uLay[1].z, dy * uLay[1].z); c.r = (c.r - 0.498) * uLay[1].w;
    map += textureGrad(uMap, uv, dx * uLay[1].z, dy * uLay[1].z) * w; ctl += c * w;
    #ifdef RELIEF
      slope += (textureGrad(uSlope, vec3(uv.xy, 0.0), dx * uLay[1].z, dy * uLay[1].z).rg - 0.498) * w;
    #endif
  }
  w = (1.0 - w0) * (1.0 - w1);
  if (w > 0.0) {
    vec3 uv = vec3((p - uLay[2].xy) * uLay[2].z + 0.5, 2.0);
    vec4 c = textureGrad(uCtl, uv, dx * uLay[2].z, dy * uLay[2].z); c.r = (c.r - 0.498) * uLay[2].w;
    map += textureGrad(uMap, uv, dx * uLay[2].z, dy * uLay[2].z) * w; ctl += c * w;
    #ifdef RELIEF
      slope += (textureGrad(uSlope, vec3(uv.xy, 1.0), dx * uLay[2].z, dy * uLay[2].z).rg - 0.498) * w;
    #endif
  }
  slope *= ${(2 * SLOPE_MAX).toFixed(2)};

  // ---- grain, large to small. Each scale is turned so no two repeats line up; mip maps take each one to its mean as it gets too small.
  vec4 n1 = turned(p, 0.88, 0.47, 1.0 / 2310.0, 0.0, dx, dy), n2 = turned(p, 0.36, -0.93, 1.0 / 317.0, 0.0, dx, dy);
  #if DETAIL > 1 // a second copy at an unrelated scale and angle: the pair takes a hundred times longer to repeat
    n1 = 0.5 + 0.72 * (n1 + turned(p, 0.29, -0.96, 1.0 / 3770.0, 0.37, dx, dy) - 1.0);
  #endif
  #if DETAIL > 0
    n2 = 0.5 + 0.72 * (n2 + turned(p, 0.97, 0.24, 1.0 / 541.0, 0.61, dx, dy) - 1.0);
  #endif
  float broad = 1.0 - 0.75 * smoothstep(8.0, 45.0, fine), mid = 1.0 - 0.6 * smoothstep(2.5, 10.0, fine); // from high up the painted maps say it all
  vec4 n3 = vec4(0.5), n4 = vec4(0.5), n5 = vec4(0.5);
  #if DETAIL > 1
    n3 = turned(p, 0.71, 0.70, 1.0 / 43.0, 0.0, dx, dy);
  #elif DETAIL > 0 // hardly there any more by the time a pixel is three metres wide
    if (fine < 4.0) n3 = mix(turned(p, 0.71, 0.70, 1.0 / 43.0, 0.0, dx, dy), n3, smoothstep(2.0, 4.0, fine));
  #endif
  if (fine < 0.25) {
    n4 = turned(p, 0.95, -0.31, 1.0 / 6.7, 0.0, dx, dy);
    #if DETAIL > 1
      if (fine < 0.04) n5 = det(p, 1.0 / 1.13, dx, dy);
    #endif
  }

  // ---- where is the water
  float shore = ctl.r + ((n2.r - 0.5) * 26.0 + (n3.r - 0.5) * 7.0) * (1.0 - map.a) * smoothstep(-60.0, 0.0, ctl.r);
  vec2 moat = vec2(abs(p.x), p.y);
  float inField = step(uMoat.w, p.y) * step(p.y, uMoat.z);
  if (uMoat.y > 0.0 && inField > 0.0) {
    float bank = (n3.r - 0.5) * 2.6;
    shore = max(moat.x < uMoat.y + 30.0 ? -50.0 : shore, min(min(moat.x - uMoat.x, uMoat.y - moat.x) + bank, min(uMoat.z - p.y, p.y - uMoat.w)));
  }

  float veg = ctl.g, pat = ctl.b, town = ctl.a;
  vec3 base = map.rgb, N = vec3(0.0, 1.0, 0.0), rgb = vec3(0.0);
  // How far the waterline moves within this pixel. Every edge along it is as soft as that, so it cannot crawl from afar, and sharp when you stand beside it.
  float edge = clamp(fwidth(shore), 0.35 * foot, 60.0), blur = smoothstep(5.0, 20.0, edge);
  float wet = smoothstep(-0.7 * edge - 0.4, 0.7 * edge + 0.4, shore), occ = 1.0, pool = 0.0;

  // ---- land
  if (wet < 0.999) {
    float slopeLen = length(slope);
    N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 land = base * (1.0 + broad * 0.50 * (n1.r - 0.5) + mid * 0.42 * (n2.r - 0.5) + 0.34 * (n3.b - 0.5) + 0.50 * (n4.r - 0.5) + 0.42 * (n5.b - 0.5));

    #ifdef SITE_KSC
      // Stands of oak and pine in the scrub, 100 m across: the grain of the island between a crown and a burn unit. They are in the lookup we already have.
      float stand = smoothstep(0.34, 0.66, n1.g) * 0.6 + smoothstep(0.38, 0.62, n2.r) * 0.4;
      land *= mix(vec3(1.0), mix(vec3(1.20, 1.17, 1.10), vec3(0.76, 0.80, 0.78), stand), (0.35 + 0.65 * veg) * (1.0 - smoothstep(12.0, 60.0, fine)) * (1.0 - inField * (1.0 - smoothstep(uMoat.y, uMoat.y + 40.0, moat.x))));
      // marsh: reeds round dark pools
      if (pat > 0.02) {
        mat2 Q = mat2(0.57, 0.82, -0.82, 0.57);
        #if DETAIL > 1
          vec4 m = 0.5 + 0.74 * (det(p, 1.0 / 263.0, dx, dy) + det(Q * p, 1.0 / 419.0, Q * dx, Q * dy) - 1.0);
        #else
          vec4 m = 0.5 + 0.74 * (det(Q * p, 1.0 / 311.0, Q * dx, Q * dy) + n2 - 1.0); // n2 holds the same pattern, turned: without it every pool comes back 311 m on
        #endif
        float k = m.a + 0.35 * (n3.r - 0.5);
        float soft = 0.05 + foot * 0.016; pool = smoothstep(-0.4 * soft, 0.6 * soft, k - (1.02 - 0.36 * pat)) * smoothstep(0.24, 0.36, pat) * smoothstep(12.0, 2.0, fine);
        land = mix(land, land * mix(vec3(0.72, 0.80, 0.66), vec3(1.22, 1.16, 1.02), smoothstep(0.25, 0.75, m.a)), pat);
      }
      // mown grass between the runway and the moat: swathes left by the gang mower, drier toward the concrete
      float mown = inField * (1.0 - smoothstep(uMoat.x - 26.0, uMoat.x - 8.0, moat.x + (n2.r - 0.5) * 14.0));
      if (mown > 0.0) {
        float swath = p.x / 11.0, sf = 11.0 / max(length(vec2(dx.x, dy.x)), 1e-4), st = smoothstep(-0.12, 0.12, sin(swath * 3.14159)) * 2.0 - 1.0;
        vec3 cut = base * (1.0 + 0.045 * st * smoothstep(2.0, 6.0, sf) + 0.6 * (n2.r - 0.5) + 0.42 * (n1.r - 0.5) + 0.55 * (n4.b - 0.5) + 0.5 * (n5.b - 0.5));
        cut *= mix(vec3(1.16, 1.08, 0.86), vec3(1.0), smoothstep(46.0, 105.0, moat.x + (n3.r - 0.5) * 60.0));
        land = mix(land, cut, mown); veg *= 1.0 - mown;
      }
    #endif

    #ifdef SITE_EDW
      if (pat > 0.02) {
        // Clay. Hand-sized cracks underfoot, and the giant fissure polygons that show from the air.
        float big = det(p, 1.0 / 1870.0, dx, dy).a, poly = det(mat2(0.6, 0.8, -0.8, 0.6) * p, 1.0 / 171.0, mat2(0.6, 0.8, -0.8, 0.6) * dx, mat2(0.6, 0.8, -0.8, 0.6) * dy).a;
        float crack = fine < 0.12 ? mix(uCrown.z, det(p, 1.0 / 7.9, dx, dy).a, smoothstep(0.12, 0.05, fine)) : uCrown.z;
        vec3 clay = base * (1.0 + 0.20 * broad * (n1.r - 0.5) + 0.16 * mid * (n2.r - 0.5) + 0.10 * (n3.b - 0.5) + 0.10 * (n5.b - 0.5));
        clay *= mix(0.915, 1.0, big) * mix(0.93, 1.0, poly) * mix(0.60, 1.045, crack);
        // mineral tide lines where the last winter's water dried back
        clay *= 1.0 + 0.035 * sin(n1.r * 64.0) * smoothstep(9.0, 2.0, fine);
        land = mix(land, clay, pat);
      }
    #endif

    #ifdef SITE_WSH
      // gypsum: wind-packed flats everywhere, real transverse dunes in the dune field
      float hum = smoothstep(0.03, 0.25, pat);
      if (hum > 0.0) {
        float bend = textureLod(uDet, p / 3300.0, 4.5).r - 0.5;
        mat2 R = mat2(0.80, 0.60, -0.60, 0.80); vec2 P = R * (p + bend * vec2(420.0, 300.0)), Dx = R * dx, Dy = R * dy; // bent, so the crests never repeat
        // From a mile or two up one sees dozens of tiles at once and they stood in rows. So up there every other stretch of the field is taken from larger dunes on a
        // turned grid (one set of reads or the other, both only where they meet), and what is left of the relief sinks towards its mean.
        float dune = smoothstep(0.35, 0.8, pat), e = max(2.0, fine * 1.2), other = smoothstep(1.4, 3.5, fine) * smoothstep(-0.035, 0.035, bend), sunk = smoothstep(2.5, 13.0, fine), h = 0.0;
        vec2 g = vec2(0.0);
        if (other < 1.0) { float s = 1.0 / 1080.0, a = det(P, s, Dx, Dy).a; g = vec2(det(P + vec2(e, 0.0), s, Dx, Dy).a - a, det(P + vec2(0.0, e), s, Dx, Dy).a - a) * (1.0 - other); h = a * (1.0 - other); }
        if (other > 0.0) {
          mat2 T = mat2(0.927, 0.375, -0.375, 0.927); vec2 Q = T * P + 317.0, Qx = T * Dx, Qy = T * Dy; float s = 1.0 / 1613.0, a = det(Q, s, Qx, Qy).a;
          g += vec2(det(Q + vec2(e, 0.0), s, Qx, Qy).a - a, det(Q + vec2(0.0, e), s, Qx, Qy).a - a) * T * 1.3 * other; h += a * other;
        }
        g *= (13.0 * dune * (1.0 - 0.6 * sunk) + 1.1 * hum * smoothstep(3.0, 0.8, fine)) / e * mix(0.35, 1.0, smoothstep(0.05, 0.4, uSun.y)); // raking light exaggerates enough by itself
        if (fine < 0.3) { // ankle-high ripples
          float t = 1.0 / 8.5, r = det(P, t, Dx, Dy).a; vec2 rr = vec2(det(P + vec2(0.05, 0.0), t, Dx, Dy).a - r, det(P + vec2(0.0, 0.05), t, Dx, Dy).a - r) / 0.05;
          g += rr * 0.028 * hum * smoothstep(0.3, 0.05, fine);
        }
        g = g * R; // back to the world frame
        N = normalize(vec3(N.x - g.x, N.y, N.z - g.y));
        vec3 sand = base * (1.0 + 0.10 * (n1.r - 0.5) + 0.08 * (n3.b - 0.5) + 0.10 * (n5.b - 0.5));
        sand *= mix(1.0, mix(0.80 + 0.14 * sunk, 1.03 - 0.03 * sunk, smoothstep(0.08, 0.42, h)), dune); // damp interdune floors
        land = mix(land, sand, hum); veg *= mix(1.0, 1.0 - smoothstep(0.1, 0.3, h), dune);
      }
    #endif

    #ifdef RELIEF
      if (slopeLen > 0.015) { // rock: two scales of broken relief lit from the true sun
        float k = smoothstep(0.015, 0.22, slopeLen), s = 1.0 / 1130.0, e = max(5.0, fine);
        vec2 sd = normalize(uSun.xz + 1e-5) * e;
        float a = det(p, s, dx, dy).r - det(p + sd, s, dx, dy).r;
        float b = det(p, s * 5.3, dx, dy).r - det(p + sd * 0.5, s * 5.3, dx, dy).r;
        float lit = clamp((a * 41.0 * (1.0 - smoothstep(18.0, 60.0, fine)) + b * 9.0 * (1.0 - smoothstep(3.0, 11.0, fine))) / e * 1.6, -0.75, 0.75);
        N = normalize(N + vec3(uSun.x, 0.0, uSun.z) * lit * k);
        land *= 1.0 + 0.5 * k * (n1.r - 0.5);
      }
    #endif

    // trees and shrubs as individual crowns, blending to their average as they shrink below a pixel
    #if DETAIL > 0
    // Seen flat along the ground a crown is squashed into a dash long before it is small, and a field of dashes shimmers: the long side of the pixel counts too.
    float far = max(smoothstep(uCrown.y * 0.18, uCrown.y * 0.75, fine), smoothstep(uCrown.y * 0.25, uCrown.y * 1.0, foot));
    if (veg > 0.02 && far < 0.995) { // beyond that the painted colour is the average already
      float s = uCrown.x;
      vec2 pc = p + (n3.rb - 0.5) * uCrown.y * BEND;                                          // bent lookup: no two crowns alike
      float lump = (n4.r - 0.5) * 0.55, soften = 0.07 + 0.16 * smoothstep(0.12, 0.02, fine) * step(0.1, CLOSE);
      float c = det(pc, s, dx, dy).g + lump, thr = 1.0 - veg, clump = (n2.r - 0.5) * CLUMP + (n1.g - 0.5) * CLUMP * 0.6; // two sizes of thicket: nothing repeats that you could see
      float cov = mix(smoothstep(-soften, soften, c + clump - thr), veg, far);
      float close = CLOSE * smoothstep(0.35, 0.06, fine); cov = mix(cov, veg, close);           // underfoot it is undergrowth, the billboards are the trees
      float reach = min(uSun.y > 0.05 ? 0.35 / uSun.y : 7.0, 2.2);
      float c2 = det(pc + normalize(uSun.xz + 1e-5) * reach * uCrown.y * 0.45, s, dx, dy).g + lump;
      float side = clamp((c - c2) * 1.5, -0.5, 0.5) * (1.0 - far);                             // sunny and shady flanks
      float under = smoothstep(0.0, 0.12, c2 + clump - thr) * (1.0 - far) * (1.0 - cov) * (1.0 - close); // shadow on the ground between them
      vec3 lo = vec3(LEAF), hi = vec3(GAP);
      land *= mix(hi, lo * (0.62 + 0.76 * c), cov) / mix(hi, lo, veg);
      occ = (1.0 - 0.62 * under) * (1.0 + side * cov * 1.3);
    }
    #endif

    if (town > 0.01) { // streets, roofs, yards
      vec2 g = vec2(p.x * uGrid.x - p.y * uGrid.y, p.x * uGrid.y + p.y * uGrid.x) / 118.0, gw = vec2(fine / 118.0);
      vec2 f = abs(fract(g) - 0.5), line = smoothstep(0.5 - 0.055 - gw, vec2(0.5 - 0.05), f);
      float street = max(line.x, line.y) * smoothstep(0.22, 0.05, gw.x), roof = smoothstep(0.60, 0.72, n2.b + (n1.r - 0.5) * 0.3) * smoothstep(9.0, 2.0, fine);
      land = mix(land, mix(land * 1.06, vec3(0.60, 0.58, 0.55), roof * 0.75), town);
      land = mix(land, vec3(0.16, 0.16, 0.165), street * town * 0.7);
    }

    if (beachLine(shore) > 0.0) land *= mix(1.0, 0.72, beachLine(shore) * (1.0 - 0.7 * blur)); // wet sand and mud at the edge
    rgb = shadeMatt(land, N, vW, occ);
    float glow = uNight * town;
    if (glow > 0.01) { // street lamps: points close up, a carpet of light from altitude
      float d = smoothstep(0.80, 0.97, det(p, 1.0 / 900.0, dx, dy).g) * 13.0;
      rgb += vec3(1.0, 0.60, 0.26) * mix(d, 1.0, smoothstep(3.5, 11.0, fine)) * glow * glow * 0.15 * (0.4 + 1.2 * n1.r);
    }
  }

  // ---- water
  wet = max(wet, pool);
  if (wet > 0.001) {
    float open = map.a * (1.0 - pool), T = uTime;
    vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
    vec2 wind = normalize(uWind + 1e-3); mat2 A = mat2(wind.x, -wind.y, wind.y, wind.x); // wave texture runs along +x
    vec2 P = A * p, Dx = A * dx, Dy = A * dy;
    float sea = mix(0.42, 1.0, open) * (0.55 + 0.45 * clamp(length(uWind) / 7.0, 0.0, 1.6));
    #define WAVE(L, sp, o) (textureGrad(uWave, (P - vec2(sp * T, 0.0)) / L + o, Dx / L, Dy / L))
    vec4 a = WAVE(71.0, 6.2, 0.0), b = vec4(0.5);
    #if DETAIL > 1
      b = WAVE(23.0, 3.6, 0.37);
    #else // the short waves only where they are big enough to be seen
      if (fine < 1.4) b = mix(WAVE(23.0, 3.6, 0.37), b, smoothstep(0.7, 1.4, fine));
    #endif
    vec2 s = (a.xy - 0.5) * 0.42 * (0.35 + 0.65 * open) + (b.xy - 0.5) * 0.44;
    #if DETAIL > 1
      if (fine < 0.8) s += (WAVE(6.1, 1.7, 0.61).xy - 0.5) * 0.46;
    #endif
    vec2 gust = vec2(n1.r, n2.r) - 0.5; if (fine > 9.0) gust = mix(gust, vec2(turned(p, 0.6, 0.8, 1.0 / 17300.0, 0.23, dx, dy).r - 0.5, 0.0), smoothstep(9.0, 22.0, fine)); // from high up larger ones, or their tile shows
     float cat = clamp(1.0 + gust.x * 2.6 + gust.y * 0.9, 0.25, 1.9);  // cat's paws
    float calm = 1.0 - 0.72 * smoothstep(0.7, 4.0, fine);                                    // let go before the tile can be seen
    s = (s * sea * cat * calm) * A;
    N = normalize(vec3(-s.x, 1.0, -s.y));
    // slope variance that the mip maps have averaged away comes back as roughness: near sparkles, far a broad sheen
    float lost = clamp(smoothstep(0.02, 6.0, fine) * 0.9 + 0.1, 0.0, 1.0), var = (0.0016 + 0.021 * lost * sea * cat);
    vec3 body = base;
    if (pool > 0.0) body = mix(body, vec3(0.045, 0.050, 0.030), pool);
    float shadow = atmCloudShadow(vW);
    vec3 up = uSunCol * max(uSun.y, 0.0) * shadow + uSkyCol;
    vec3 deep = body * up * 0.24 * (1.0 + 0.2 * calm * (a.b - 0.5));
    float nv = max(dot(N, V), 0.02);
    float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 26.0 * var);
    vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02 + var * 3.0;
    vec3 refl = atmSky(normalize(R), 0.0);
    vec3 hv = normalize(uSun + V); vec2 hs = hv.xz / max(hv.y, 0.05) + s;
    float D = exp(-dot(hs, hs) / (2.0 * var)) / (6.2832 * var * pow(max(hv.y, 0.1), 4.0));
    float fh = 0.02 + 0.98 * pow(1.0 - max(dot(hv, V), 0.0), 5.0);
    vec3 glint = uSunCol * min(fh * D / (4.0 * max(V.y, 0.03)), 60.0) * shadow * smoothstep(-0.02, 0.05, uSun.y);
    vec3 water = mix(deep, refl, fres) + glint;
    // surf: three broken lines rolling in, breaking on the bar, plus the swash on the sand; still water just laps
    float off = shore, foam = 0.0;
    if (open > 0.3 && off < 260.0) {
      float ph = off / 46.0 + T * 0.085 + (n1.r - 0.5) * 3.0 + (n2.r - 0.5) * 1.5, k = fract(ph);
      float crest = smoothstep(0.0, 0.10, k) * (1.0 - smoothstep(0.10, 0.62, k)), lace = mix(0.45, WAVE(19.0, 1.0, 0.2).a, smoothstep(1.4, 0.3, fine));
      float zone = smoothstep(190.0, 40.0, off + (n2.r - 0.5) * 60.0);
      foam = mix(crest * smoothstep(0.25, 0.75, lace + crest * 0.5), 0.20, blur) * zone; // three lines, or the white they add up to once a pixel holds more than one
      foam += (1.0 - smoothstep(2.0 - edge, 16.0 + edge, off + sin(T * 0.6 + n1.r * 30.0) * 4.0 * (1.0 - blur))) * mix(0.8, 0.6, blur);
    } else if (open <= 0.3) foam = (1.0 - smoothstep(0.0, 1.2 + edge * 0.5, off)) * 0.14 * (1.0 - pool) * (1.0 - smoothstep(0.6, 4.0, edge));
    foam += open * smoothstep(0.80, 0.93, a.b + (b.b - 0.5) * 0.5) * 0.55 * smoothstep(5.0, 1.0, fine) * smoothstep(3.0, 9.0, length(uWind)); // whitecaps
    water = mix(water, vec3(0.86, 0.89, 0.90) * up * 0.3183, clamp(foam, 0.0, 1.0));
    water += body * XENON_COL * floodAt(vW) * 0.12;
    rgb = mix(rgb, water, wet);
  }

  gl_FragColor = vec4(atmApply(rgb, vW), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Per-site look. crown = [1/tile m, crown spacing m, mean of the pattern channel], leaf/gap = colour of foliage and of the ground between, relative
const LOOK = {
  ksc: { def: 'SITE_KSC', crown: [1 / 148, 5.7], leaf: 'vec3(0.63, 0.66, 0.54)', gap: 'vec3(1.42, 1.36, 1.22)', clump: '0.70', bend: '2.4', close: '0.55' },
  edw: { def: 'SITE_EDW', crown: [1 / 61, 2.35], leaf: 'vec3(0.33, 0.38, 0.30)', gap: 'vec3(1.10, 1.09, 1.07)', clump: '0.22', bend: '1.0', close: '0.45' },
  wsh: { def: 'SITE_WSH', crown: [1 / 58, 2.25], leaf: 'vec3(0.38, 0.44, 0.34)', gap: 'vec3(1.10, 1.09, 1.07)', clump: '0.22', bend: '1.0', close: '0.45' },
};
const DETAIL = { low: 0, medium: 1, high: 2, ultra: 2 };
const ANISO = { low: 2, medium: 2, high: 4, ultra: 16 }; // of the painted maps; the grain has its own in detail.js

/** Painted maps are pure functions of site and runway. The last two stay, so a new time of day at the same place is instant. */
const baked = []; // {key, res, color, ctl, slope, layers}
let pending = null; // {key, job}
const resolution = (quality) => (quality === 'low' ? MAP_N / 2 : MAP_N);

/**
 * Paint the ground of a place ahead of time. Call step() while a menu is up; each call works for about `ms` milliseconds
 * (one slice is 10-40 ms) and returns true once everything is ready. createTerrain finishes whatever is left.
 */
export function prepareGround(site, runway, quality = 'high') {
  const res = resolution(quality), key = `${site.id}/${runway.id}/${res}`, mesh = meshWork(site, runway, quality);
  return {
    maps: () => baked.find((b) => b.key === key),
    step(ms = 8) {
      const end = performance.now() + ms;
      while (!mesh.step()) if (performance.now() >= end) return false;
      if (baked.some((b) => b.key === key)) return true;
      if (pending?.key !== key) pending = { key, job: bakeSteps(site, runway, siteRelief(site), null, res) };
      const mine = pending;
      do { const r = mine.job.next(); if (r.done) { baked.unshift({ key, res, ...r.value }); baked.length = Math.min(baked.length, 2); pending = null; return true; } } while (performance.now() < end);
      return false;
    },
  };
}

export function createTerrain({ site, runway, quality = 'high', renderer = null, timing = null }) {
  const relief = siteRelief(site), res = resolution(quality), key = `${site.id}/${runway.id}/${res}`;
  const mark = (name, t) => { if (timing) timing.push([name, performance.now() - t]); };
  let t = performance.now();
  prepareGround(site, runway, quality).step(Infinity);
  const ground = baked.find((b) => b.key === key); baked.sort((a, b) => (b === ground) - (a === ground)); // most recent first
  mark('bake', t); t = performance.now();
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 8, an = (q) => Math.min(maxAniso, ANISO[q] ?? 8);
  const map = arrayTexture(ground.color, res, 3, THREE.RGBAFormat, true, an(quality));
  const ctl = arrayTexture(ground.ctl, res / 2, 3, THREE.RGBAFormat, false, an(quality));
  const slope = arrayTexture(ground.slope || new Uint8Array([127, 127, 127, 127]), ground.slope ? res / 2 : 1, 2, THREE.RGFormat, false, 4);
  const det = detailTexture(site.id, quality), look = LOOK[site.id];
  mark('textures', t); t = performance.now();
  let geometry = buildMesh(site, runway, quality);
  mark('mesh', t);
  const moat = site.id === 'ksc';
  const material = new THREE.ShaderMaterial({
    name: 'terrain', vertexShader: VERT, fragmentShader: FRAG.replace('void main() {', 'float beachLine(float d) { return smoothstep(-9.0, -0.5, d) * step(-9.0, d); }\nvoid main() {'),
    defines: { [look.def]: 1, DETAIL: DETAIL[quality] ?? 2, LEAF: look.leaf, GAP: look.gap, CLUMP: look.clump, BEND: look.bend, CLOSE: look.close, ...(relief ? { RELIEF: 1 } : {}) },
    uniforms: shadedUniforms({
      uMap: { value: map }, uCtl: { value: ctl }, uSlope: { value: slope }, uDet: { value: det }, uWave: { value: waveTexture(quality) },
      uLay: { value: ground.layers.map((l) => new THREE.Vector4(l.cx, l.cz, 1 / l.size, 2 * BAND * l.size / res)) },
      uMoat: { value: new THREE.Vector4(moat ? MOAT.inner : 0, moat ? MOAT.outer : 0, MOAT.past, -runway.length - MOAT.past) },
      uPaved: { value: runway.style === 'concrete' ? new THREE.Vector3(runway.width / 2 + SHOULDER_W - 3.4, runway.overrun - 3, -runway.length - runway.overrun + 3) : new THREE.Vector3() },
      uCrown: { value: new THREE.Vector3(look.crown[0], look.crown[1], det.userData.patMean) },
      uGrid: { value: new THREE.Vector2(runway.cos, runway.sin) },
    }),
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'terrain'; mesh.renderOrder = -20; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
  let current = quality;
  return {
    mesh, material, maps: ground,
    setQuality(q) {
      if (q === current) return;
      material.defines.DETAIL = DETAIL[q] ?? 2; material.needsUpdate = true;
      if (map.anisotropy !== an(q)) { map.anisotropy = ctl.anisotropy = an(q); map.needsUpdate = ctl.needsUpdate = true; }
      detailTexture(site.id, q); waveTexture(q); // shared by the runway and the buildings, so once is enough for all
      if (relief) { mesh.geometry = buildMesh(site, runway, q); geometry.dispose(); geometry = mesh.geometry; }
      current = q;
    },
    dispose() { geometry.dispose(); material.dispose(); map.dispose(); ctl.dispose(); slope.dispose(); },
  };
}

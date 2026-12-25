// Everything painted or paved: runways, lakebed lines, aim points, compass rose, taxiways, roads, aprons, your own tyre marks, and the
// distance boards. The decal meshes lie on the ground, drawn right after the terrain with no depth writes and pulled a little toward the
// eye (see NUDGE), so they can never fight with it and buildings drawn later always win. All markings are analytic: box-filtered over the pixel footprint, so they are
// crisp from 2 m and correctly faint, not flickering, from 10 km.
import * as THREE from 'three';
import { geoToWorld } from './sites.js';
import { SHADE_GLSL, shadedUniforms } from './shade.js';
import { detailTexture } from './detail.js';
import { convoy, VEHICLE_SIZE } from './structures.js';

const FT = 0.3048;

// ---- numerals --------------------------------------------------------------------------------------------------------
const CELL_W = 64, CELL_H = 96;
let digits = null;
/** Block numerals 0-9 in a 5 x 2 atlas, blurred a little so the shader can recover a sharp edge at any scale. */
function digitTexture() {
  if (digits) return digits;
  const c = document.createElement('canvas'); c.width = CELL_W * 5; c.height = CELL_H * 2;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#fff'; g.lineWidth = 11; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.filter = 'blur(1.6px)';
  const L = 14, R = 50, T = 12, B = 84, M = 47, r = 15;
  const P = {
    0: () => { g.moveTo(L + r, T); g.arcTo(R, T, R, T + r, r); g.lineTo(R, B - r); g.arcTo(R, B, R - r, B, r); g.lineTo(L + r, B); g.arcTo(L, B, L, B - r, r); g.lineTo(L, T + r); g.arcTo(L, T, L + r, T, r); g.closePath(); },
    1: () => { g.moveTo(20, T + 14); g.lineTo(34, T + 4); g.lineTo(34, B + 5); },
    2: () => { g.moveTo(L, T + 20); g.lineTo(L, T + r); g.arcTo(L, T, L + r, T, r); g.lineTo(R - r, T); g.arcTo(R, T, R, T + r, r); g.lineTo(R, 34); g.lineTo(L, B - 8); g.lineTo(L, B); g.lineTo(R + 5, B); },
    3: () => { g.moveTo(L - 5, T); g.lineTo(R - 2, T); g.lineTo(28, 40); g.lineTo(R - r, 40); g.arcTo(R, 40, R, 40 + r, r); g.lineTo(R, B - r); g.arcTo(R, B, R - r, B, r); g.lineTo(L + r, B); g.arcTo(L, B, L, B - r, r); g.lineTo(L, B - 18); },
    4: () => { g.moveTo(40, B + 5); g.lineTo(40, T + 4); g.lineTo(L, 64); g.lineTo(R + 6, 64); },
    5: () => { g.moveTo(R + 3, T); g.lineTo(L + 1, T); g.lineTo(L + 1, 42); g.lineTo(R - r, 42); g.arcTo(R, 42, R, 42 + r, r); g.lineTo(R, B - r); g.arcTo(R, B, R - r, B, r); g.lineTo(L + r, B); g.arcTo(L, B, L, B - r, r); g.lineTo(L, B - 14); },
    6: () => { g.moveTo(R, T + 18); g.arcTo(R, T, R - r, T, r); g.lineTo(L + r, T); g.arcTo(L, T, L, T + r, r); g.lineTo(L, B - r); g.arcTo(L, B, L + r, B, r); g.lineTo(R - r, B); g.arcTo(R, B, R, B - r, r); g.lineTo(R, M + 10); g.arcTo(R, M, R - 8, M, 9); g.lineTo(L, M); },
    7: () => { g.moveTo(L - 5, T); g.lineTo(R, T); g.lineTo(R, T + 8); g.lineTo(26, B + 5); },
    8: () => { g.rect(L + 2, T, R - L - 4, M - T - 1); g.rect(L, M, R - L, B - M); },
    9: () => { g.moveTo(L, B - 18); g.arcTo(L, B, L + r, B, r); g.lineTo(R - r, B); g.arcTo(R, B, R, B - r, r); g.lineTo(R, T + r); g.arcTo(R, T, R - r, T, r); g.lineTo(L + r, T); g.arcTo(L, T, L, T + r, r); g.lineTo(L, M - 10); g.arcTo(L, M, L + 8, M, 9); g.lineTo(R, M); },
  };
  for (let d = 0; d < 10; d++) { g.save(); g.translate((d % 5) * CELL_W, Math.floor(d / 5) * CELL_H); g.beginPath(); P[d](); g.stroke(); g.restore(); }
  const px = g.getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4];
  digits = new THREE.DataTexture(a, c.width, c.height, THREE.RedFormat); // row 0 = top of the glyphs
  digits.minFilter = THREE.LinearMipmapLinearFilter; digits.magFilter = THREE.LinearFilter; digits.generateMipmaps = true; digits.anisotropy = 8;
  digits.unpackAlignment = 1; digits.needsUpdate = true;
  return digits;
}

const DECAL = { transparent: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

// The terrain below is made of triangles hundreds of metres long. Where the near plane cuts one, rounding puts its depth centimetres off,
// more than any polygon offset is sure to cover: whole patches of desert flashed through the runway in front of the nose. So the triangles near the
// runway are kept short (terrain.js), and decals are drawn 1 % of their distance nearer than they are. They write no depth, so nothing else can notice.
const NUDGE = 'gl_Position.z += projectionMatrix[3][2] * 0.012;';

const LINE_GLSL = /* glsl */`
// Share of the pixel covered by a stripe of half width h at distance d from its axis, footprint f.
float stripe(float d, float h, float f) { f = max(f, 0.015); return clamp((h - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * h / f); }
// Share covered by x inside [a, b].
float span(float x, float a, float b, float f) { return stripe(x - 0.5 * (a + b), 0.5 * (b - a), f); }
// Box-filtered pulse train: period 1, on for the first 'duty'.
float train(float x, float duty, float f) { f = clamp(f, 1e-3, 40.0); vec2 e = vec2(x - 0.5 * f, x + 0.5 * f); vec2 i = floor(e) * duty + min(fract(e), duty); return clamp((i.y - i.x) / f, 0.0, 1.0); }
float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// ---- runway strips ---------------------------------------------------------------------------------------------------
/**
 * Old touchdowns on the concrete, no two alike: six per end, each a pair of bogies. [where, how long, how far from the middle, how hard], all 0..1.
 * The shader used to dice these out again in every pixel, with a sine that every driver rounds in its own way; now everybody sees the same ones.
 */
const RUBBER = {
  each: 6,
  dice: [
    [0.4414, 0.2852, 0.1055, 0.3867], [0.3711, 0.8594, 0.9258, 0.2832], [0.9551, 0.9224, 0.1445, 0.8594], [0.5684, 0.6465, 0.2578, 0.4849], [0.2588, 0.9102, 0.1563, 0.6860], [0.7930, 0.1484, 0.8203, 0.5605],
    [0.5508, 0.8086, 0.5234, 0.9297], [0.6602, 0.8008, 0.3906, 0.9180], [0.3906, 0.2031, 0.6563, 0.1484], [0.2969, 0.8892, 0.7227, 0.3203], [0.6230, 0.7500, 0.8711, 0.8066], [0.1348, 0.1885, 0.6641, 0.4131],
  ],
};
/** Two vec4 per mark: [start (m past the threshold), 1/length, axis at the start (m right), its drift per metre], [strength, side: -1e9 both or 0 right only, place in the grain, 0]. */
export const rubberMarks = () => RUBBER.dice.flatMap(([a, l, c, power], i) => [
  new THREE.Vector4(330 + 900 * a * a, 1 / (70 + 420 * l * l), (c - 0.5) * 15, (l - 0.5) * 0.012),
  new THREE.Vector4(0.15 + 0.6 * power, power >= 0.72 ? 0 : -1e9, (i % RUBBER.each + (i < RUBBER.each ? 0 : 11)) * 0.17, 0),
]);
// attributes: aP = metres (across, along) from the strip centre; aS = half length, half width, overrun, style; aD = numerals (end 0 *100 + end 1), lanes
const STRIP_VERT = /* glsl */`
attribute vec2 aP; attribute vec4 aS; attribute vec2 aD;
varying vec3 vW; varying vec2 vP; varying vec4 vS; varying vec2 vD;
void main() { vP = aP; vS = aS; vD = aD; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; ${NUDGE} }`;

const STRIP_FRAG = /* glsl */`
varying vec3 vW; varying vec2 vP; varying vec4 vS; varying vec2 vD;
uniform sampler2D uDet, uDigits; uniform vec4 uRubber[${RUBBER.each * 4}];
${SHADE_GLSL}
${LINE_GLSL}
float digit(float d, vec2 q, float f) { // q in 0..1 of the glyph cell, y up
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  vec2 cell = vec2(mod(d, 5.0), floor(d / 5.0));
  float t = textureGrad(uDigits, vec2((cell.x + q.x) / 5.0, (cell.y + 1.0 - q.y) / 2.0), vec2(f / 5.0, 0.0), vec2(0.0, f / 2.0)).r;
  float s = clamp(f * 10.0, 0.12, 0.5);
  return smoothstep(0.5 - s, 0.5 + s, t);
}
void main() {
  float u = vP.x, v = vP.y, H = vS.x, W = vS.y, O = vS.z, style = floor(vS.w + 0.5);
  vec2 du = vec2(dFdx(u), dFdy(u)), dv = vec2(dFdx(v), dFdy(v));
  float fu = length(du) * 0.85, fv = length(dv) * 0.85, fine = sqrt(abs(du.x * dv.y - du.y * dv.x));
  float end = step(0.0, v), sgn = 1.0 - 2.0 * end;   // which end is nearer; 0 = the end you land on toward +along
  float s = H - abs(v), x = u * sgn, ax = abs(u);     // s = metres past the nearer threshold, x = right of centre for its pilot
  vec4 n1 = texture2D(uDet, vP / 211.0), n2 = texture2D(uDet, vP.yx / 37.0), n3 = texture2D(uDet, vP / 5.3), g1 = texture2D(uDet, vec2(u / 9.0, v / 0.61));

  float inside = span(u, -W, W, fu), onRun = clamp(s / fv + 0.5, 0.0, 1.0);
  float paint = 0.0, alpha = 1.0, sheen = 0.0; vec3 surf = vec3(0.0), ink = vec3(0.78);

  if (style < 1.5) {
    // ---- full set of precision markings, white on concrete or asphalt-black on gypsum
    float wear = 0.80 + 0.45 * (n2.b - 0.5) + 0.35 * (n3.r - 0.5);
    float bold = style > 0.5 ? max(0.46, min(0.36 * fu, 1.6)) : 0.46, edges = stripe(ax - (W - 1.4), bold, fu) * onRun; // sprayed asphalt on gypsum: drawn bolder from afar
    float centre = stripe(u, 0.46, fu) * train((s - 116.0) / 61.0, 0.6, fv / 61.0) * clamp((s - 116.0) / fv, 0.0, 1.0);
    float bars = 0.0;
    if (s < 60.0) { // threshold: a cross bar, then sixteen piano keys
      float k = (ax - 3.4) / 4.9; bars = train(k, 0.56, fu / 4.9) * span(ax, 3.4, 3.4 + 4.9 * 7.56, fu) * span(s, 9.0, 54.7, fv);
      bars = max(bars, span(s, 0.0, 3.0, fv) * step(ax, W - 0.9));
    }
    float num = 0.0;
    if (s > 60.0 && s < 100.0 && ax < 16.0) {
      float id = end < 0.5 ? floor(vD.x / 100.0) : mod(vD.x, 100.0), gh = 27.0, gw = 11.0; vec2 f = vec2(fu / gw, fv / gh);
      vec2 q = vec2(x / gw, (s - 66.0) / gh); float f1 = max(f.x, f.y) * 0.7;
      num = max(digit(floor(id / 10.0), q + vec2(0.93, 0.0), f1), digit(mod(id, 10.0), q + vec2(0.07, 0.0), f1));
    }
    // touchdown zone: 3-2-2-2-1 bars every 500 ft, broad aim blocks at 1000 ft, and the shuttle's own mark at 2500 ft
    float tz = 0.0;
    if (s > 140.0 && s < 1000.0) {
      float g = ax - 11.0;
      tz = span(s, 152.4, 175.3, fv) * train(g / 3.4, 0.54, fu / 3.4) * span(g, 0.0, 8.7, fu);
      tz = max(tz, span(s, 304.8, 350.5, fv) * span(ax, 11.0, 20.0, fu));
      tz = max(tz, (span(s, 457.2, 480.0, fv) + span(s, 609.6, 632.5, fv)) * train(g / 3.4, 0.54, fu / 3.4) * span(g, 0.0, 5.3, fu));
      tz = max(tz, span(s, 762.0, 823.0, fv) * span(ax, 14.0, 26.0, fu));
      tz = max(tz, span(s, 914.4, 937.3, fv) * span(g, 0.0, 1.85, fu));
    }
    paint = clamp(max(max(edges, centre), max(max(bars, num), tz)), 0.0, 1.0) * inside * wear;

    if (style < 0.5) {
      // concrete: paving lanes, slabs, joints, stains
      vec2 slab = vec2(u / 7.62, v / 6.1); float lane = hash1(floor(slab.x) + 3.0) - 0.5, plate = hash2(floor(slab)) - 0.5;
      float jf = smoothstep(2.4, 0.5, fu) , pf = smoothstep(3.0, 0.8, max(fu, fv));
      surf = vec3(0.430, 0.412, 0.366) * (1.0 + 0.10 * lane * smoothstep(9.0, 3.0, fu) + 0.07 * plate * pf + 0.26 * (n1.r - 0.5) + 0.16 * (n2.r - 0.5) + 0.14 * (n3.b - 0.5));
      float joint = max(stripe((fract(slab.x) - 0.5) * 7.62 + (fract(slab.x) < 0.5 ? 3.81 : -3.81), 0.03, fu), stripe((fract(slab.y) - 0.5) * 6.1 + (fract(slab.y) < 0.5 ? 3.05 : -3.05), 0.02, fv));
      surf *= 1.0 - 0.42 * joint;
      // transverse texture: grooves where they still exist, corduroy grain where they were ground off
      float groove = smoothstep(1060.0, 1080.0, s);
      surf *= 1.0 + (g1.b - 0.5) * mix(0.16, 0.34, groove) * smoothstep(0.25, 0.03, fv);
      #if DETAIL > 0
      if (s > 250.0 && s < 1900.0 && ax < 24.0) { // rubber: a grey haze plus individual touchdowns, each a pair of bogies
        float haze = smoothstep(300.0, 700.0, s) * smoothstep(1700.0, 900.0, s) * exp(-ax * ax / 95.0);
        float marks = 0.0;
        int first = end > 0.5 ? ${RUBBER.each * 2} : 0;
        for (int i = 0; i < ${RUBBER.each * 2}; i += 2) { // where each starts, how long, its axis, how hard and on which side: rubberMarks()
          vec4 a = uRubber[first + i], b = uRubber[first + i + 1]; float t = (s - a.x) * a.y;
          if (t > 0.0 && t < 1.0) {
            float c = x - a.z - (s - a.x) * a.w, q = abs(abs(c) - 3.45);
            marks += stripe(q - 0.36, 0.17, fu) * (1.0 - t) * b.x * step(b.y, c) * smoothstep(0.0, 0.03, t) * (0.55 + 0.9 * textureGrad(uDet, vec2(b.z, v / 90.0), vec2(0.0, dv.x / 90.0), vec2(0.0, dv.y / 90.0)).r);
          }
        }
        float rub = clamp(haze * (0.22 + 0.5 * (g1.r - 0.35)) + marks * 0.7, 0.0, 0.8);
        surf *= 1.0 - 0.62 * rub; paint *= 1.0 - 0.45 * rub;
      }
      #endif
      // overrun: weathered asphalt with yellow chevrons
      if (s < 1.0) {
        vec3 tar = vec3(0.112, 0.109, 0.104) * (1.0 + 0.30 * (n2.b - 0.5) + 0.45 * (n1.r - 0.5));
        float chev = train((-s + ax * 0.9) / 30.0, 0.09, (fv + fu) / 30.0) * step(ax, W - 2.0);
        surf = mix(tar, surf, onRun); paint = max(paint * onRun, chev * 0.75 * (1.0 - onRun) * wear); ink = mix(vec3(0.62, 0.44, 0.07), ink, onRun);
        paint = max(paint, stripe(ax - (W - 0.8), 0.46, fu) * (1.0 - onRun) * 0.7 * wear);
      }
      // asphalt shoulders, ragged where the grass creeps in
      float sh = 1.0 - inside; vec3 tar = vec3(0.128, 0.124, 0.116) * (1.0 + 0.30 * (n2.b - 0.5) + 0.45 * (n1.r - 0.5));
      surf = mix(surf, tar, sh);
      // Seen along the edge every wiggle turns into a saw tooth, and across the runway into a torn streak: a hand's breadth to either side is all there is,
      // and they calm down as a pixel reaches over more of it in whichever direction. Tufts do the fraying, for
      // a camera that looks down on them (down): in a flat view across the edge they only comb it into streaks.
      float reach = max(fu, fv), ragged = clamp((n1.b - 0.5) * 0.8 * smoothstep(3.0, 0.6, reach) + (n2.r - 0.5) * 0.7 * smoothstep(0.7, 0.1, reach), -0.3, 0.3), down = (cameraPosition.y - vW.y) / distance(cameraPosition, vW), tuft = (n3.b - 0.5) * 1.3 * smoothstep(0.3, 0.04, reach) * smoothstep(0.2, 0.6, down);
      alpha = clamp((W + 15.0 + ragged - ax) / max(fu, 1.1) + 0.5 + tuft, 0.0, 1.0) * clamp((s + O + ragged) / max(fv, 1.1) + 0.5, 0.0, 1.0);
      sheen = 0.20;
    } else {
      // gypsum: graded, compacted, swept. The strip is a little smoother and greyer than the flats; markings are sprayed asphalt
      float drag = textureGrad(uDet, vec2(u / 6.0, v / 260.0), vec2(du.x / 6.0, dv.x / 260.0), vec2(du.y / 6.0, dv.y / 260.0)).b - 0.5;
      surf = vec3(0.730, 0.705, 0.640) * mix(1.0, 0.86, inside) * (1.0 + 0.26 * (n1.r - 0.5) + 0.18 * (n2.r - 0.5) + 0.22 * drag * smoothstep(1.2, 0.3, fu) + 0.16 * (n3.b - 0.5));
      float tracks = 0.0;
      #if DETAIL > 0
      if (ax < 30.0 && s > 0.0) for (int i = 0; i < 5; i++) { float fi = float(i) + end * 5.0, c = (hash1(fi + 2.2) - 0.5) * 34.0 + sin(v * 0.004 + fi) * 2.5; tracks += stripe(abs(u - c) - 1.1, 0.17, fu) * 0.5; }
      #endif
      surf *= 1.0 - 0.24 * min(tracks, 1.0);
      ink = vec3(0.070, 0.067, 0.063) * (1.0 + 0.4 * (n3.b - 0.5)); paint = min(paint / max(wear, 0.3), 1.0) * (0.93 + 0.22 * (n2.b - 0.5));
      if (W < 40.0) paint = clamp(max(edges, max(centre, max(bars, num))) * inside * wear, 0.0, 1.0);
      float reach = W * (W > 40.0 ? 3.0 : 1.15), rag = (n2.r - 0.5) * 9.0 + (n1.r - 0.5) * 10.0;
      alpha = max(paint, 0.86 * smoothstep(reach, reach - 14.0, ax + rag) * smoothstep(-O - 20.0, -O + 20.0, s + rag));
      alpha = max(alpha, stripe(ax - W, 0.35, fu) * step(-O, s) * 0.4 * step(s, 0.0)); // edge of the graded extension
      paint = max(paint, stripe(ax - W, 0.35, fu) * step(-O, s) * step(s, 0.0) * 0.5 * train(s / 61.0, 0.3, fv / 61.0));
      sheen = 0.10;
    }
  } else if (style < 2.5) {
    // ---- lakebed: tar lines on clay, renewed over the years and slightly unsteady
    float lanes = vD.y, wob = (n1.r - 0.5) * 1.6 + (n3.r - 0.5) * 0.22, LW = max(1.25, min(0.42 * max(fu, fv), 4.5)), half_ = W * lanes; // drawn a touch bolder from afar, or a monitor would lose them
    float line = 0.0, along = clamp(s / fv + 0.5, 0.0, 1.0);
    line = stripe(ax + wob - half_, LW, fu);
    if (lanes > 2.5) line = max(line, stripe(ax + wob - W, LW, fu));
    else if (lanes > 1.5) line = max(line, stripe(u + wob, LW, fu) * train(v / 90.0, 0.5, fv / 90.0));
    line *= along;
    line = max(line, stripe(s + wob, LW, fv) * step(ax, half_ + LW));
    if (lanes < 1.5 || lanes > 2.5) line = max(line, stripe(u + wob, max(0.55, LW * 0.5), fu) * train(s / 122.0, 0.4, fv / 122.0) * along * clamp((s - 150.0) / fv, 0.0, 1.0));
    if (s > 40.0 && s < 130.0 && ax < 30.0) {
      float id = end < 0.5 ? floor(vD.x / 100.0) : mod(vD.x, 100.0), gh = 62.0, gw = 23.0; float f1 = max(fu / gw, fv / gh) * 0.7; vec2 q = vec2(x / gw, (s - 55.0) / gh);
      line = max(line, max(digit(floor(id / 10.0), q + vec2(0.93, 0.0), f1), digit(mod(id, 10.0), q + vec2(0.07, 0.0), f1)));
    }
    paint = line * (0.80 + 0.6 * (n2.b - 0.5) + 0.25 * (n3.b - 0.5));
    // old wheel tracks and scraped lanes
    float scrape = 0.0;
    #if DETAIL > 0
    if (ax < 40.0) for (int i = 0; i < 6; i++) { float fi = float(i) + vD.x, h = hash1(fi), c = (h - 0.5) * 60.0 + (v * (hash1(fi + 4.0) - 0.5)) * 0.012; scrape += stripe(abs(u - c) - 2.0 - 2.0 * h, 0.22, fu) * smoothstep(0.2, 0.5, textureGrad(uDet, vec2(fi * 0.13, v / 1900.0), vec2(0.0, dv.x / 1900.0), vec2(0.0, dv.y / 1900.0)).r); }
    #endif
    ink = vec3(0.052, 0.049, 0.045); surf = vec3(0.50, 0.43, 0.32);
    alpha = max(clamp(paint, 0.0, 1.0), scrape * 0.16 + 0.05 * step(ax, half_) * along); paint = clamp(paint, 0.0, 1.0) / max(alpha, 1e-3);
  } else if (style < 3.5) { // ---- glideslope aim point: rectangle (half length H, half width W); triangle when lanes = 3
    float w = vD.y > 2.5 ? W * clamp((H - v) / (2.0 * H), 0.0, 1.0) : W, f = max(fu, fv);
    alpha = clamp((w - ax) / f + 0.5, 0.0, 1.0) * clamp((H - abs(v)) / f + 0.5, 0.0, 1.0) * (0.82 + 0.5 * (n2.b - 0.5)) * min(1.0, 2.0 * W / f);
    paint = 1.0; ink = vD.x > 0.5 ? vec3(0.055, 0.052, 0.048) : vec3(0.72);
  } else { // ---- compass rose, 4000 ft across
    float r = length(vP), f = max(fu, fv), a = atan(vP.x, vP.y) / 6.2831853, R = H; float ring = max(stripe(r - R * 0.96, 2.4, f), stripe(r - R * 0.80, 1.6, f));
    float deg = a * 36.0, d10 = abs(fract(deg + 0.5) - 0.5) / 36.0 * 6.2831853 * r, quarter = abs(fract(a * 4.0 + 0.5) - 0.5) / 4.0 * 6.2831853 * r, eighth = abs(fract(a * 8.0 + 0.5) - 0.5) / 8.0 * 6.2831853 * r;
    float t = stripe(d10, 1.5, f) * span(r, R * 0.80, R * 0.96, f);
    t = max(t, clamp(((1.0 - r / (R * 0.78)) * R * 0.085 - quarter) / f + 0.5, 0.0, 1.0) * step(r, R * 0.78));
    t = max(t, clamp(((1.0 - r / (R * 0.5)) * R * 0.05 - eighth) / f + 0.5, 0.0, 1.0) * step(r, R * 0.5));
    paint = 1.0; ink = vec3(0.060, 0.056, 0.050); alpha = max(ring, t) * (0.62 + 0.9 * (n2.b - 0.5) + 0.5 * (n1.r - 0.5));
  }
  if (alpha < 0.004) discard;
  vec3 c = mix(surf, ink, clamp(paint, 0.0, 1.0));
  vec3 rgb = shadeMatt(c, vec3(0.0, 1.0, 0.0), vW, 1.0);
  if (sheen > 0.0) { // at grazing angles even dry concrete mirrors the sky
    vec3 V = normalize(cameraPosition - vW); float k = pow(1.0 - clamp(V.y, 0.0, 1.0), 9.0) * sheen;
    rgb = mix(rgb, atmSky(vec3(-V.x, V.y + 0.01, -V.z), 0.0), k);
    vec3 h = normalize(V + uSun); rgb += min(uSunCol * pow(max(h.y, 0.0), 90.0) * k * 0.30, vec3(0.9));
  }
  gl_FragColor = vec4(atmApply(rgb, vW), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const STYLE = { concrete: 0, gypsum: 1, lakebed: 2, aim: 3, rose: 4 };

function stripGeometry(site, runway) {
  const pos = [], P = [], S = [], D = [], idx = [], o = { x: 0, z: 0 };
  /** Rectangle in a strip frame: centre (site m), heading, half sizes incl. margin, cut into n cells along. */
  const rect = (e, n, heading, halfU, halfV, s, d, cells) => {
    const sn = Math.sin(heading), cs = Math.cos(heading), base = pos.length / 3;
    for (let j = 0; j <= cells; j++) for (let i = 0; i <= 2; i++) {
      const u = (i - 1) * halfU, v = (j / cells * 2 - 1) * halfV;
      geoToWorld(site, runway, e + u * cs + v * sn, n - u * sn + v * cs, o);
      pos.push(o.x, 0, o.z); P.push(u, v); S.push(...s); D.push(...d);
    }
    for (let j = 0; j < cells; j++) for (let i = 0; i < 2; i++) { const a = base + j * 3 + i; idx.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); }
  };
  const order = { lakebed: 0, gypsum: 1, concrete: 2 }; // dark lines first, paving over them, the active runway last
  const strips = [...site.strips].sort((a, b) => (a === runway.strip) - (b === runway.strip) || order[a.style] - order[b.style]);
  if (site.compassRose) { const c = site.compassRose; rect(c.e, c.n, c.twist, c.r, c.r, [c.r, c.r, 0, STYLE.rose], [0, 0], 4); }
  for (const s of strips) {
    const hv = s.length / 2 + s.overrun + 12, wide = s.style === 'gypsum' ? s.width / 2 * (s.width > 80 ? 3 : 1.15) + 14 : s.style === 'lakebed' ? s.width / 2 * s.lanes + 6 : s.width / 2 + 20;
    rect(s.e, s.n, s.heading, wide, hv, [s.length / 2, s.width / 2, s.overrun, STYLE[s.style]], [Number(s.ids[0]) * 100 + Number(s.ids[1]), s.lanes || 1], Math.max(8, Math.round(hv / 60)));
  }
  if (site.id !== 'ksc') for (const id in site.runways) { // Kennedy has no painted aim points
    const r = site.runways[id]; if (site.id === 'edw' && !['22', '04', '17', '35', '23', '05'].includes(id)) continue;
    if (id === '20' || id === '02') continue;
    const back = (m) => [r.threshold.e - r.sin * m, r.threshold.n - r.cos * m], dark = site.id === 'wsh' || id === '22' || r.surface === 'lakebed' ? 1 : 0;
    let c = back(7500 * FT); rect(c[0], c[1], r.headingTrue, 17, 32, [30.5, 15.25, 0, STYLE.aim], [dark, 0], 1);
    c = back(6500 * FT); rect(c[0], c[1], r.headingTrue, 18, 38, [36.5, 17, 0, STYLE.aim], [dark, 3], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(P, 2));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 2)); g.setIndex(idx);
  return g;
}

// ---- roads, taxiways, aprons -----------------------------------------------------------------------------------------
const FLAT_VERT = /* glsl */`
attribute vec4 aR;  // across (-1..1), along (m), half width (m, 0 = polygon), kind
attribute vec2 aN;  // direction to the edge in the world plane
varying vec3 vW; varying vec4 vR; varying float vThin;
uniform float uPix;  // radians per pixel
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float d = distance(w.xyz, cameraPosition), h = aR.z, wide = max(h, d * uPix * 0.9);
  vThin = h > 0.0 ? h / wide : 1.0;             // never thinner than a pixel, fainter instead
  if (h > 0.0) w.xz += aN * (wide * 1.12);
  vR = vec4(h > 0.0 ? aR.x * wide * 1.12 : aR.x, aR.y, h > 0.0 ? wide : 0.0, aR.w); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w; ${NUDGE}
}`;
const FLAT_FRAG = /* glsl */`
varying vec3 vW; varying vec4 vR; varying float vThin;
uniform sampler2D uDet;
${SHADE_GLSL}
${LINE_GLSL}
void main() {
  float u = vR.x, v = vR.y, h = vR.z, kind = floor(vR.w + 0.5); vec2 p = vW.xz;
  float fu = max(fwidth(u), 1e-4), fv = max(fwidth(v), 1e-4);
  vec4 n1 = texture2D(uDet, p / 157.0), n2 = texture2D(uDet, p.yx / 19.0);
  float a = 1.0, yel = 0.0, whi = 0.0; vec3 c;
  float ragged = (n2.r - 0.5) * (kind < 1.5 ? 0.8 : 0.3);
  if (h > 0.0) a = clamp((h + ragged - abs(u)) / fu + 0.5, 0.0, 1.0);
  float near = smoothstep(1.2, 0.4, fu);
  if (kind < 0.5) { // two-lane road
    c = vec3(0.150, 0.147, 0.142) * (1.0 + 0.5 * (n1.r - 0.5) + 0.4 * (n2.b - 0.5));
    yel = (stripe(abs(u) - 0.16, 0.06, fu)) * near; whi = stripe(abs(u) - (h - 0.5), 0.07, fu) * near;
  } else if (kind < 1.5) { // dirt track: two wheel ruts, weeds between them
    c = GROUND_DIRT * (1.0 + 0.7 * (n1.r - 0.5) + 0.5 * (n2.b - 0.5)); a *= 0.62 + 0.38 * smoothstep(0.5, 1.1, abs(u)); a *= 0.55 + 0.9 * n1.b;
  } else if (kind < 2.5) { // concrete taxiway or apron
    vec2 s = h > 0.0 ? vec2(u, v) / 7.62 : vec2(u, v) / 7.62; vec2 f = abs(fract(s) - 0.5) * 7.62;
    c = vec3(0.400, 0.386, 0.348) * (1.0 + 0.10 * (hash2(floor(s)) - 0.5) * smoothstep(3.0, 1.0, fu) + 0.36 * (n1.r - 0.5) + 0.25 * (n2.b - 0.5));
    c *= 1.0 - 0.38 * max(stripe(f.x - 3.81, 0.035, fu), stripe(f.y - 3.81, 0.035, fv));
    if (h > 0.0) yel = stripe(u, 0.10, fu) * smoothstep(1.5, 0.4, fu);
    else c *= 1.0 - 0.13 * smoothstep(0.62, 0.8, n2.g) * smoothstep(0.55, 0.75, n1.b); // oil spots
  } else if (kind < 3.5) { // asphalt pads, with parked-car speckle and stall lines
    c = vec3(0.165, 0.163, 0.158) * (1.0 + 0.45 * (n1.r - 0.5) + 0.35 * (n2.b - 0.5));
    if (h == 0.0) { float row = train(v / 34.0, 0.32, fv / 34.0), stall = train(u / 2.8, 0.05, fu / 2.8); whi = stall * row * smoothstep(1.0, 0.3, fu); }
    else { whi = max(stripe(u, 0.45, fu) * train(v / 61.0, 0.6, fv / 61.0), stripe(abs(u) - h + 1.2, 0.45, fu)); }
  } else if (kind < 4.5) { // crawlerway: two lanes of pale river rock either side of a grass median
    float lane = clamp((6.6 - abs(abs(u) - 13.4)) / max(fu, 0.5) + 0.5, 0.0, 1.0);
    c = mix(vec3(0.20, 0.22, 0.10), vec3(0.560, 0.500, 0.390), lane) * (1.0 + 0.4 * (n1.r - 0.5) + 0.5 * (n2.b - 0.5)); a *= mix(0.55, 1.0, lane);
    c *= 1.0 - 0.16 * stripe(abs(abs(u) - 13.4) - 3.4, 1.2, fu) * lane;
  } else if (kind < 5.5) c = GROUND_DIRT * 0.95 * (1.0 + 0.5 * (n1.r - 0.5) + 0.5 * (n2.b - 0.5));
  else { c = vec3(0.0); a = 0.72 * smoothstep(1.0, 0.45, abs(u)) * smoothstep(1.0, 0.62, abs(v)); } // the soft dark patch under something parked
  c = mix(c, vec3(0.62, 0.46, 0.08), yel * 0.8); c = mix(c, vec3(0.66), clamp(whi, 0.0, 1.0) * 0.75);
  a *= vThin * vThin;
  if (a < 0.004) discard;
  vec3 rgb = shadeMatt(c, vec3(0.0, 1.0, 0.0), vW, 1.0);
  gl_FragColor = vec4(atmApply(rgb, vW), clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const KIND = { road: 0, dirt: 1, concrete: 2, asphalt: 3, crawler: 4, gravel: 5, shade: 6 };

function flatGeometry(site, runway) {
  const pos = [], R = [], NN = [], idx = [], o = { x: 0, z: 0 };
  const world = ([e, n]) => { geoToWorld(site, runway, e, n, o); return [o.x, o.z]; };
  const pads = [...site.pads].sort((a, b) => KIND[a.kind] - KIND[b.kind]);
  for (const r of [...site.roads].sort((a, b) => a.w - b.w)) { // ribbons, wide ones on top
    const p = r.pts.map(world), k = KIND[r.kind], base = pos.length / 3; let run = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], c = p[i], q = p[Math.max(0, i - 1)];
      const l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, l2 = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1;
      let tx = (c[0] - a[0]) / l1 + (b[0] - c[0]) / l2, ty = (c[1] - a[1]) / l1 + (b[1] - c[1]) / l2; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const d1 = i ? [(c[0] - a[0]) / l1, (c[1] - a[1]) / l1] : [tx, ty], miter = Math.min(1.6, 1 / Math.max(0.5, tx * d1[0] + ty * d1[1]));
      run += Math.hypot(c[0] - q[0], c[1] - q[1]);
      for (const side of [-1, 1]) { pos.push(c[0], 0, c[1]); R.push(side, run, r.w / 2, k); NN.push(-ty * side * miter, tx * side * miter); }
      if (i) { const v = base + i * 2; idx.push(v - 2, v - 1, v, v - 1, v + 1, v); }
    }
  }
  for (const pad of pads) {
    const p = pad.poly.map(world), base = pos.length / 3, e = [p[1][0] - p[0][0], p[1][1] - p[0][1]], l = Math.hypot(...e), ux = e[0] / l, uy = e[1] / l;
    const strip = !!pad.strip, w2 = strip ? pad.strip[2] / 2 : 0;
    for (const [x, z] of p) { const dx = x - p[0][0], dz = z - p[0][1], along = dx * ux + dz * uy, ac = dz * ux - dx * uy; pos.push(x, 0, z); R.push(strip ? Math.abs(ac) - w2 : along, strip ? along : ac, 0, KIND[pad.kind]); NN.push(0, 0); }
    for (const t of THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), [])) {
      const [a, b, c] = t, cr = (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
      if (cr > 0) idx.push(base + a, base + c, base + b); else idx.push(base + a, base + b, base + c);
    }
  }
  const shade = (x, z, yaw, w, d) => { // half sizes w, d of something standing on the ground
    const b = pos.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + u * w * c + v * d * s, 0, z - u * w * s + v * d * c); R.push(u, v, 0, KIND.shade); NN.push(0, 0); }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  for (const [kind, x, z, yaw] of convoy(runway)) { const [w, d, off] = VEHICLE_SIZE[kind]; shade(x + Math.sin(yaw) * off, z + Math.cos(yaw) * off, yaw, w / 2 + 0.9, d / 2 + 1.0); }
  if (runway.style !== 'lakebed') for (const [x, z] of boardSpots(runway)) shade(x, z, 0, 2.2, 0.8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setAttribute('aN', new THREE.Float32BufferAttribute(NN, 2)); g.setIndex(idx);
  return g;
}

// ---- distance-remaining boards ---------------------------------------------------------------------------------------
/**
 * [x, z, thousands of feet left, which way it faces]. When the length is not a whole number of thousands the two directions belong some metres apart,
 * and each would hide behind the blank back of the other: up to `BACKS` they stand back to back in the middle instead, like the real ones.
 */
const BACKS = 15;
export function boardSpots(runway) {
  const n = Math.floor(runway.length / (1000 * FT) + 1e-6), X = runway.width / 2 + 23, rest = runway.length - n * 1000 * FT, one = rest < BACKS, out = [];
  for (let k = 1; k < n; k++) for (const side of [-1, 1]) for (const face of [1, -1]) out.push([side * X, -(face > 0 ? k : n - k) * 1000 * FT - rest * (one ? 0.5 : face > 0 ? 1 : 0), n - k, face]);
  return out;
}
/** Lighted black boxes on two legs with the thousands of feet left, both sides, readable from both directions. */
function boardMesh(runway) {
  const pos = [], uv = [], col = [], nor = [], idx = [], Y = 0.8, H = 2.9, T = 0.17; // height of the lower edge, of the board, half its thickness
  const face4 = (p, n, c, t = [0, 0, 0, 0]) => { // corners counter-clockwise from outside, starting at the lower left
    const b = pos.length / 3; pos.push(...p); uv.push(t[0], t[3], t[1], t[3], t[1], t[2], t[0], t[2]);
    for (let i = 0; i < 4; i++) { nor.push(...n); col.push(c); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const quad = (x, y, z, w, h, face, c, t) => { const s = w / 2 * face; face4([x - s, y, z, x + s, y, z, x + s, y + h, z, x - s, y + h, z], [0, 0, face], c, t); }; // face +1 looks back at the landing pilot (+z)
  const box = (x, y, z, w, h, d, c) => {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y + h; quad(x, y, f, w, h, 1, c); quad(x, y, e, w, h, -1, c);
    face4([b, y, f, b, y, e, b, t, e, b, t, f], [1, 0, 0], c); face4([a, y, e, a, y, f, a, t, f, a, t, e], [-1, 0, 0], c); face4([a, t, f, b, t, f, b, t, e, a, t, e], [0, 1, 0], c);
  };
  for (const [x, z, left, face] of boardSpots(runway)) {
    const two = left > 9, W = two ? 3.6 : 2.5, at = z + T * face, front = z + 2 * T * face; // one box per direction: where both stand at one spot they are back to back
    box(x, Y, at, W, H, 2 * T, 0); quad(x, Y + H - 0.07, front + 0.03 * face, W, 0.07, face, 0.3); quad(x, Y, front + 0.03 * face, W, 0.07, face, 0.3); // a thin frame catches the light
    for (const s of [-1, 1]) box(x + s * 0.9, 0, z, 0.16, Y, 0.16, 0.4); // the pair of boxes shares its legs
    const digit = (d, dx) => { const cx = d % 5, cy = Math.floor(d / 5); quad(x + dx * face, Y + 0.2, front + 0.06 * face, 1.65, 2.5, face, 1, [(cx + 0.02) / 5, (cx + 0.98) / 5, (cy + 0.02) / 2, (cy + 0.98) / 2]); };
    if (two) { digit(Math.floor(left / 10), -0.78); digit(left % 10, 0.78); } else digit(left, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(col, 1)); g.setIndex(idx);
  const u = shadedUniforms({ uDigits: { value: digitTexture() } });
  const m = new THREE.ShaderMaterial({
    name: 'boards', uniforms: u, side: THREE.FrontSide,
    vertexShader: 'varying vec3 vW; varying vec2 vU; varying float vC; varying vec3 vN; attribute float aC; void main() { vU = uv; vC = aC; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; varying vec2 vU; varying float vC; varying vec3 vN; uniform sampler2D uDigits; ${SHADE_GLSL}
      void main() { float t = texture2D(uDigits, vU).r, f = clamp(fwidth(t), 0.05, 0.5), a = vC > 0.5 ? smoothstep(0.5 - f, 0.5 + f, t) : 1.0; if (a < 0.02) discard;
        vec3 c = mix(vec3(0.02), vec3(0.85), vC); vec3 rgb = shadeMatt(c, vN, vW, 1.0) + c * uLights * vec3(1.9, 1.75, 1.45) * step(0.5, vC);
        gl_FragColor = vec4(atmApply(rgb, vW), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'distance boards'; mesh.renderOrder = 2;
  return mesh;
}

// ---- your own tyre marks ---------------------------------------------------------------------------------------------
const MARKS = { most: 10, length: 62 /* m */, fresh: 0.86, old: 0.26 };
const MARK_VERT = /* glsl */`
attribute vec4 aM; varying vec3 vW; varying vec4 vM; // aM = metres across and along from the touchdown point, strength, seed
void main() { vM = aM; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; ${NUDGE} }`;
const MARK_FRAG = /* glsl */`
varying vec3 vW; varying vec4 vM; uniform sampler2D uDet;
${SHADE_GLSL}
${LINE_GLSL}
void main() {
  float u = vM.x - (fract(vM.w * 7.31) - 0.5) * 0.02 * vM.y, fu = max(length(vec2(dFdx(vM.x), dFdy(vM.x))) * 0.85, 1e-4);
  float side = sign(u), t = (vM.y - step(0.0, side * (vM.w - 0.5)) * 3.5 * fract(vM.w * 3.7)) / ${MARKS.length.toFixed(1)}; // one bogie always gets there first
  float tyre = abs(abs(abs(u) - 3.45) - 0.37), grain = texture2D(uDet, vec2(u / 1.7, vM.y / 60.0)).b, patchy = texture2D(uDet, vec2(vM.w, vM.y / 41.0)).r;
  if (t <= 0.0 || t >= 1.0) discard; // only now: after a discard the neighbours a texture read compares itself with may be gone
  float a = stripe(tyre, 0.17, fu) * smoothstep(0.0, 0.015, t) * pow(1.0 - t, 1.25) * (0.62 + 0.9 * (patchy - 0.4)) * mix(1.0, 0.55 + 0.9 * grain, smoothstep(0.25, 0.06, fu));
  a = clamp(a * 1.35, 0.0, 1.0) * vM.z; if (a < 0.004) discard;
  gl_FragColor = vec4(atmApply(shadeMatt(vec3(0.030, 0.029, 0.028), vec3(0.0, 1.0, 0.0), vW, 1.0), vW), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** One mesh for up to ten touchdowns; nothing is drawn, updated or allocated while there are none. */
export function createMarks(runway, det) {
  const N = MARKS.most, pos = new THREE.BufferAttribute(new Float32Array(N * 12), 3), aM = new THREE.BufferAttribute(new Float32Array(N * 16), 4), g = new THREE.BufferGeometry(), idx = [];
  for (let i = 0; i < N; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  g.setAttribute('position', pos); g.setAttribute('aM', aM); g.setIndex(idx); g.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'tyre marks', vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, ...DECAL, polygonOffsetUnits: -16, uniforms: shadedUniforms({ uDet: { value: det } }) }));
  mesh.name = 'tyre marks'; mesh.renderOrder = -9; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
  const reach = runway.width / 2 * (runway.strip.lanes || 1) + 12;
  /** list = [{x, z}, ...] of main gear touchdowns in world metres, newest first. Anything else in there is skipped. */
  mesh.userData.set = (list) => {
    let n = 0; const all = Array.isArray(list) ? Math.min(list.length, 500) : 0;
    for (let i = 0; i < all && n < N; i++) {
      const x = list[i]?.x, z = list[i]?.z; if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > reach || z > runway.overrun || z < -runway.length - runway.overrun) continue;
      const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, power = MARKS.fresh + (MARKS.old - MARKS.fresh) * n / (N - 1);
      [[-5, -1], [5, -1], [5, MARKS.length + 4], [-5, MARKS.length + 4]].forEach(([u, v], k) => { pos.setXYZ(n * 4 + k, x + u, 0, z - v); aM.setXYZW(n * 4 + k, u, v, power, seed); });
      n++;
    }
    pos.needsUpdate = aM.needsUpdate = true; g.setDrawRange(0, n * 6); mesh.visible = n > 0; return n;
  };
  return mesh;
}

export function createRunway({ site, runway, quality = 'high' }) {
  const group = new THREE.Group(), det = detailTexture(site.id), D = { low: 0, medium: 1, high: 2, ultra: 2 }, digitsTex = digitTexture();
  group.name = 'pavement';
  const flat = new THREE.Mesh(flatGeometry(site, runway), new THREE.ShaderMaterial({
    name: 'flatwork', vertexShader: FLAT_VERT, fragmentShader: FLAT_FRAG, ...DECAL,
    defines: { GROUND_DIRT: site.id === 'ksc' ? 'vec3(0.40, 0.35, 0.24)' : site.id === 'edw' ? 'vec3(0.52, 0.41, 0.27)' : 'vec3(0.70, 0.66, 0.57)' },
    uniforms: shadedUniforms({ uDet: { value: det }, uPix: { value: 0.001 } }),
  }));
  flat.renderOrder = -12; flat.name = 'roads and aprons';
  const strips = new THREE.Mesh(stripGeometry(site, runway), new THREE.ShaderMaterial({
    name: 'runways', vertexShader: STRIP_VERT, fragmentShader: STRIP_FRAG, ...DECAL, polygonOffsetUnits: -16,
    defines: { DETAIL: D[quality] ?? 2 }, uniforms: shadedUniforms({ uDet: { value: det }, uDigits: { value: digitsTex }, uRubber: { value: rubberMarks() } }),
  }));
  strips.renderOrder = -10; strips.name = 'runways';
  const marks = createMarks(runway, det);
  for (const m of [flat, strips, marks]) { m.frustumCulled = false; m.matrixAutoUpdate = false; group.add(m); }
  let boards = null;
  if (runway.style !== 'lakebed') { boards = boardMesh(runway); group.add(boards); }
  return {
    group, setMarks: marks.userData.set,
    update(camera, height) { flat.material.uniforms.uPix.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, height); },
    setQuality(q) { strips.material.defines.DETAIL = D[q] ?? 2; strips.material.needsUpdate = true; },
    dispose() { for (const m of [flat, strips, marks, boards]) if (m) { m.geometry.dispose(); m.material.dispose(); } },
  };
}

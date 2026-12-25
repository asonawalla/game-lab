// The stroke engine: everything the HUD shows is one instanced batch of capsules, rings, bars and wedges.
// Two draw calls share the same instances:
//   1. "under": a soft dark edge (keeps strokes readable on white sand or sun haze) plus the additive phosphor halo
//   2. "core":  the antialiased bright line itself
// Two passes instead of one so that the dark edge of one stroke never notches the bright core of its neighbour,
// which is what makes single-pass outlined line text look broken at the joints.
// Coordinates are CSS pixels, origin top left, y down.
import * as THREE from 'three';
import { lerp, smoothstep } from '../shared/math.js';
import { ADVANCE, COUNT, GLYPH_H, SEGS, START, glyphCode } from './font.js';

const FLOATS = 8; // x0 y0 x1 y1 | halfWidth intensity colour kind
const LINE = 0, RING = 1, BAR = 2, WEDGE = 3, SHADE = 4, PLATE = 5, RIM = 6; // the last two only on a phone

export const COLOR = Object.freeze({ GREEN: 0, HOT: 1, AMBER: 2, STANDBY: 3, BEZEL: 4, GLASS: 5, LIGHT: 6 });
const GLSL = (v) => v.toFixed(2), KEY = { corner: 7, rim: 1.4, line: 2.6, dark: 0.3 }; // the frame of a glass key in CSS px, as .t-key in ui/touch.css has it: corners, light rim, dark hairline around that
const EDGE = 0.74, EDGE_W = 3.6;    // dark outline of a stroke: strength by day, width in layout px
const KEEP = 32;                    // text boxes per frame, see reserve()

const VERT = /* glsl */ `
attribute vec4 aSeg;
attribute vec4 aPen;
uniform vec2 uRes;
uniform float uPad;
uniform vec4 uWarp; // centre x, centre y, vertical squeeze, horizontal shear: the dying-tube effect
uniform vec3 uPalette[7];
varying vec2 vP;    // position in stroke space: x along, y across
varying vec4 vS;    // length or radius, half width, intensity, kind
varying vec3 vC;
void main() {
  vec2 a = aSeg.xy, b = aSeg.zw;
  float kind = aPen.w, hw = aPen.x;
  float pad = kind > 5.5 ? ${GLSL(KEY.line + 1.5)} : kind > 3.5 ? 1.5 : uPad;
  vec2 q;
  float len;
  vec2 dir = vec2(1.0, 0.0);
  if (kind > 0.5 && kind < 1.5) {
    len = b.x;                                  // ring radius travels in x1
    vP = (vec2(position.x * 2.0 - 1.0, position.y)) * (len + hw + pad);
    q = a + vP;
  } else {
    vec2 d = b - a;
    len = length(d);
    if (len > 1e-4) dir = d / len;
    float ext = hw + pad;
    vP = vec2(position.x < 0.5 ? -ext : len + ext, position.y * ext);
    q = a + dir * vP.x + vec2(-dir.y, dir.x) * vP.y;
  }
  vS = vec4(len, hw, aPen.y, kind);
  vC = uPalette[int(mod(aPen.z, 8.0) + 0.5)];
  if (aPen.z < 7.5) { vec2 r = q - uWarp.xy; q = uWarp.xy + vec2(r.x + r.y * uWarp.w, r.y * uWarp.z); }
  gl_Position = vec4(q.x / uRes.x * 2.0 - 1.0, 1.0 - q.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uPx;      // CSS px per device px
uniform float uPad;
uniform float uHalo;
uniform float uEdge;
uniform float uEdgeW;
uniform float uWhite;
varying vec2 vP;
varying vec4 vS;
varying vec3 vC;
float dist() {
  float len = vS.x, hw = vS.y, kind = vS.w;
  if (kind < 0.5) return length(vec2(vP.x - clamp(vP.x, 0.0, len), vP.y)) - hw;
  if (kind < 1.5) return abs(length(vP) - len) - hw;
  if (kind > 2.5 && kind < 3.5) {               // wedge: base half width hw at x = 0, tip at x = len
    float side = (abs(vP.y) * len - hw * (len - vP.x)) / sqrt(len * len + hw * hw);
    return max(side, -vP.x);
  }
  float r = kind > 4.5 ? ${GLSL(KEY.corner)} : 0.0;
  vec2 q = vec2(abs(vP.x - 0.5 * len) - 0.5 * len, abs(vP.y) - hw) + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float d = dist();
  float aa = 0.5 * uPx + 0.0001;
#ifdef UNDER
  if (vS.w > 5.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, ${GLSL(KEY.dark)} * min(vS.z * 2.0, 1.0) * smoothstep(-aa, aa, d) * (1.0 - smoothstep(-aa, aa, d - ${GLSL(KEY.line)}))); return; }
  if (vS.w > 4.5) { float a = vS.z * (1.0 - smoothstep(-aa, aa, d)); gl_FragColor = vec4(vC * a, a); return; }
  if (vS.w > 3.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, vS.z * (1.0 - smoothstep(-aa, aa, d))); return; }
  float o = max(d, 0.0);
  float t = clamp(1.0 - o / uPad, 0.0, 1.0);
  float halo = t * t * t * uHalo * vS.z;
  float e = max(1.0 - o / uEdgeW, 0.0);
  float edge = e * e * uEdge * min(vS.z * 1.4, 1.0);
  gl_FragColor = vec4(vC * halo, edge);
#else
  if (vS.w > 5.5) { float a = vS.z * smoothstep(-aa, aa, d) * (1.0 - smoothstep(-aa, aa, d - ${GLSL(KEY.rim)})); gl_FragColor = vec4(vC * a, a); return; }
  if (vS.w > 3.5) discard;
  float cov = 1.0 - smoothstep(-aa, aa, d);
  if (cov * vS.z < 0.004) discard;
  // the beam is hottest along its middle: a touch of white there reads as light instead of paint
  float hot = clamp(-d / max(vS.y, 0.5), 0.0, 1.0);
  vec3 c = mix(vC, vec3(1.0), uWhite * hot * vS.z);
  float a = cov * vS.z;
  gl_FragColor = vec4(c * a, a * 0.94);
#endif
}`;

/** Display-referred (already sRGB) colours: the HUD bypasses tone mapping so its green never shifts with exposure. */
const PALETTE = [
  new THREE.Color().setRGB(0.16, 0.93, 0.36, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(0.34, 1.0, 0.47, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(1.0, 0.74, 0.2, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(0.80, 0.93, 1.0, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(0.20, 0.22, 0.23, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(0.05, 0.057, 0.063, THREE.LinearSRGBColorSpace),
  new THREE.Color().setRGB(1.0, 1.0, 1.0, THREE.LinearSRGBColorSpace),
];

export class Strokes {
  constructor(max = 1536) {
    this.max = max;
    this.n = 0;
    this.peak = 0;
    this.gain = 1;                 // multiplies every pen, used for global fades
    this.unit = 1;                 // CSS px of a width-1 line
    this.minHalf = 0.5;
    this.half = 0.5; this.ink = 1; this.color = 0;
    this.steady = 0;               // 8 = this stroke ignores uWarp (another instrument than the dying HUD)
    this.clipping = false; this.cx0 = 0; this.cy0 = 0; this.cx1 = 0; this.cy1 = 0;
    this.data = new Float32Array(max * FLOATS);
    this.kept = new Float32Array(KEEP * 4); this.keptN = 0;   // text of the last frame, x0 y0 x1 y1 each
    this.text4 = new Float32Array(KEEP * 4); this.textN = 0;  // text of this frame
    this.keptBare = new Uint8Array(KEEP); this.textBare = new Uint8Array(KEEP); // and which of it wants nothing at all behind it
    this.bare = false;             // whatever is reserved from now on does
    this.edgeW = EDGE_W;

    const geo = this.geometry = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const buf = this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS, 1);
    buf.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSeg', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    geo.setAttribute('aPen', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    this.range = { start: 0, count: 0 }; // reused each frame: addUpdateRange() would allocate one per call

    this.uniforms = {
      uRes: { value: new THREE.Vector2(1280, 720) }, uPx: { value: 1 }, uPad: { value: 6 },
      uHalo: { value: 0.25 }, uEdge: { value: 0.5 }, uEdgeW: { value: 2 }, uWhite: { value: 0.1 },
      uWarp: { value: new THREE.Vector4(0, 0, 1, 0) }, uPalette: { value: PALETTE },
    };
    const mat = (under) => new THREE.ShaderMaterial({
      name: under ? 'hud-under' : 'hud-core', defines: under ? { UNDER: 1 } : {},
      vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.group = new THREE.Group();
    this.meshes = [new THREE.Mesh(geo, mat(true)), new THREE.Mesh(geo, mat(false))];
    this.meshes.forEach((m, i) => { m.frustumCulled = false; m.renderOrder = 1000 + i; m.matrixAutoUpdate = false; this.group.add(m); });
  }

  /** scale: layout scale; unit line width, halo and edge all follow it so 4K looks like 720p, only sharper. */
  /** hand: on a phone. The scale is about the same there, but the dots are so small that a line needs a width in CSS px, whatever the ratio. */
  setSize(w, h, dpr, scale, hand = false) {
    const u = this.uniforms, px = 1 / Math.max(dpr, 0.25);
    u.uRes.value.set(w, h); u.uPx.value = px;
    u.uPad.value = 5.5 * scale + px;
    u.uEdgeW.value = this.edgeW = EDGE_W * scale + 0.5 * px;
    this.unit = 1.75 * scale;
    this.minHalf = 0.56 * px;      // never thinner than ~1.1 device px, or strokes shimmer
    if (hand) { this.unit = Math.max(1.72, 1.75 * scale); this.minHalf = Math.max(this.minHalf, 0.62); }
  }

  /** How the strokes stand out from what is behind them. night 0..1; glare 0..1 = it is bright behind the glass although it is night: floodlit concrete, a dawn. */
  contrast(night, glare) {
    const u = this.uniforms, dark = night * (1 - glare);
    u.uHalo.value = lerp(0.26, 0.42, dark);
    u.uEdge.value = lerp(EDGE + 0.14 * glare, 0.36, dark);
    u.uEdgeW.value = this.edgeW * (1 + 0.4 * glare * night);
    u.uWhite.value = lerp(0.12, 0.4, dark);  // white-hot strokes glow on black but wash out on sand
  }

  begin() {
    this.n = 0; this.gain = 1; this.clipping = false; this.steady = 0; this.bare = false;
    const t = this.kept, b = this.keptBare; this.kept = this.text4; this.keptN = this.textN; this.text4 = t; this.textN = 0; this.keptBare = this.textBare; this.textBare = b;
  }

  end() {
    const n = this.n, show = n > 0;
    this.geometry.instanceCount = n;
    this.meshes[0].visible = this.meshes[1].visible = show;
    if (n > this.peak) this.peak = n;
    if (!show) return;
    this.range.start = 0; this.range.count = n * FLOATS;
    this.buffer.updateRanges.length = 0;
    this.buffer.updateRanges.push(this.range);
    this.buffer.needsUpdate = true;
  }

  // --- pen
  pen(width, ink, color) {
    const h = 0.5 * width * this.unit;
    this.half = h > this.minHalf ? h : this.minHalf;
    this.ink = ink * this.gain;
    this.color = color;
  }
  clip(x0, y0, x1, y1) { this.clipping = true; this.cx0 = x0; this.cy0 = y0; this.cx1 = x1; this.cy1 = y1; }
  noClip() { this.clipping = false; }

  put(x0, y0, x1, y1, half, kind) {
    // non-finite input would poison the whole quad on some drivers, so it stops here
    if (this.n >= this.max || !(this.ink > 0.004) || !(Math.abs(x0) + Math.abs(y0) + Math.abs(x1) + Math.abs(y1) < 1e6)) return;
    const d = this.data, i = this.n++ * FLOATS;
    d[i] = x0; d[i + 1] = y0; d[i + 2] = x1; d[i + 3] = y1;
    d[i + 4] = half; d[i + 5] = this.ink; d[i + 6] = this.color + this.steady; d[i + 7] = kind;
  }

  // --- primitives
  line(x0, y0, x1, y1) {
    if (this.clipping) {           // Liang-Barsky
      const dx = x1 - x0, dy = y1 - y0;
      let t0 = 0, t1 = 1;
      for (let e = 0; e < 4; e++) {
        const p = e === 0 ? -dx : e === 1 ? dx : e === 2 ? -dy : dy;
        const q = e === 0 ? x0 - this.cx0 : e === 1 ? this.cx1 - x0 : e === 2 ? y0 - this.cy0 : this.cy1 - y0;
        if (p === 0) { if (q < 0) return; continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) return; if (r > t0) t0 = r; } else { if (r < t0) return; if (r < t1) t1 = r; }
      }
      x1 = x0 + t1 * dx; y1 = y0 + t1 * dy; x0 += t0 * dx; y0 += t0 * dy;
    }
    this.put(x0, y0, x1, y1, this.half, LINE);
  }
  // --- readable text. Whoever writes something that must stay legible reserves its box; symbols that roam over the glass then
  // step behind it. They look at the boxes of the last frame, so the drawing order does not matter and nobody can see the delay.
  /** Text of width w (as returned by text() and num()) and cap height h at (x, y), aligned like text(). */
  reserve(x, y, w, h, align) {
    if (this.textN >= KEEP || !(this.gain > 0.2)) return;
    this.textBare[this.textN] = this.bare ? 1 : 0;
    const b = this.text4, i = this.textN++ * 4, l = align < 0 ? x : align > 0 ? x - w : x - w / 2, m = (this.bare ? 2.6 : 1.6) * this.unit;
    b[i] = l - m; b[i + 1] = y - h / 2 - m; b[i + 2] = l + w + m; b[i + 3] = y + h / 2 + m;
  }
  /** 0 where a mark with half extents (hw, hh) at (x, y) would touch text, 1 a few px away from it. bare: only the text that was reserved so counts. */
  room(x, y, hw, hh, bare = false) {
    const b = this.kept, soft = 5 * this.unit; let gap = soft;
    for (let i = this.keptN * 4 - 4; i >= 0; i -= 4) {
      if (bare && !this.keptBare[i >> 2]) continue;
      const gx = Math.max(b[i] - x, x - b[i + 2]) - hw; if (gx >= gap) continue;
      const gy = Math.max(b[i + 1] - y, y - b[i + 3]) - hh; if (gy < gap) gap = gx > gy ? gx : gy;
    }
    return gap >= soft ? 1 : smoothstep(0, soft, gap);
  }
  /** A line that passes behind text: only `rest` (0..1) of its ink is left there, and `none` where the text was reserved as bare. */
  behind(x0, y0, x1, y1, rest, none = rest) {
    const b = this.kept, n = this.keptN * 4, l = Math.min(x0, x1), r = Math.max(x0, x1), u = Math.min(y0, y1), d = Math.max(y0, y1);
    let i = 0; while (i < n && !(b[i] < r && b[i + 2] > l && b[i + 1] < d && b[i + 3] > u)) i += 4;
    if (i >= n) { this.line(x0, y0, x1, y1); return; }  // nearly always
    const dx = x1 - x0, dy = y1 - y0, ink = this.ink, near = 1e-6;
    let from = 0, was = -1;                          // the piece at hand: where it starts, and how much of its ink it keeps
    for (let t = 0, guard = 0; t < 1 && guard <= 2 * KEEP; guard++) {
      let to = 1, left = 1;                          // from t on, up to the next edge of a box
      for (let i = 0; i < n; i += 4) {
        let p = 0, q = 1;
        if (dx !== 0) { const e = (b[i] - x0) / dx, f = (b[i + 2] - x0) / dx; p = Math.max(p, Math.min(e, f)); q = Math.min(q, Math.max(e, f)); } else if (x0 < b[i] || x0 > b[i + 2]) continue;
        if (dy !== 0) { const e = (b[i + 1] - y0) / dy, f = (b[i + 3] - y0) / dy; p = Math.max(p, Math.min(e, f)); q = Math.min(q, Math.max(e, f)); } else if (y0 < b[i + 1] || y0 > b[i + 3]) continue;
        if (q - p <= near || q <= t + near) continue;
        if (p > t + near) to = Math.min(to, p); else { to = Math.min(to, q); left = Math.min(left, this.keptBare[i >> 2] ? none : rest); }
      }
      if (left !== was) { if (was > 0) this.piece(x0, y0, dx, dy, from, t, ink * was); from = t; was = left; }
      t = to;
    }
    if (was > 0) this.piece(x0, y0, dx, dy, from, 1, ink * was);
    this.ink = ink;
  }
  piece(x0, y0, dx, dy, a, b, ink) { this.ink = ink; this.line(x0 + dx * a, y0 + dy * a, x0 + dx * b, y0 + dy * b); }
  /** All of it or nothing: takes back every stroke since there were n of them when one is a line of less than so many px. */
  whole(n, least) { const d = this.data; for (let i = n * FLOATS, end = this.n * FLOATS; i < end; i += FLOATS) if (Math.hypot(d[i + 2] - d[i], d[i + 3] - d[i + 1]) < least) { this.n = n; return; } }
  dashed(x0, y0, x1, y1, on, off) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (!(len > 0.01) || len > 20000) return;
    const step = (on + off) / len, w = on / len;
    for (let t = 0, k = 0; t < 1 && k < 80; t += step, k++) {
      const e = t + w < 1 ? t + w : 1;
      this.line(x0 + dx * t, y0 + dy * t, x0 + dx * e, y0 + dy * e);
    }
  }
  inside(x, y, m) { return !this.clipping || (x > this.cx0 + m && x < this.cx1 - m && y > this.cy0 + m && y < this.cy1 - m); }
  ring(x, y, r) { if (this.inside(x, y, r)) this.put(x, y, r, 0, this.half, RING); }
  dot(x, y, r) { if (this.inside(x, y, r)) this.put(x, y, x, y, r, LINE); }
  /** Filled bar from a to b. */
  bar(x0, y0, x1, y1, half) { this.put(x0, y0, x1, y1, half, BAR); }
  /** Filled triangle: base centred on (x0,y0) with half width hw, tip at (x1,y1). */
  wedge(x0, y0, x1, y1, hw) { this.put(x0, y0, x1, y1, hw, WEDGE); }
  /** Dark translucent backing plate. */
  shade(x, y, w, h, alpha) {
    const ink = this.ink; this.ink = alpha * this.gain;
    this.put(x, y + h / 2, x + w, y + h / 2, h / 2, SHADE);
    this.ink = ink;
  }
  /** A piece of dark glass in the frame that the keys beside it have. ink: of its rim. */
  plate(x, y, w, h, alpha, ink) {
    this.ink = alpha * this.gain; this.color = COLOR.GLASS; this.put(x, y + h / 2, x + w, y + h / 2, h / 2, PLATE);
    this.ink = ink * this.gain; this.color = COLOR.LIGHT; this.put(x, y + h / 2, x + w, y + h / 2, h / 2, RIM);
  }
  /** Arc as chords; clips correctly, unlike ring(). Angles in screen sense (y down). */
  arc(x, y, r, a0, a1, steps) {
    let px = x + r * Math.cos(a0), py = y + r * Math.sin(a0);
    const k = (a1 - a0) / steps;
    for (let i = 1; i <= steps; i++) {
      const a = a0 + k * i, qx = x + r * Math.cos(a), qy = y + r * Math.sin(a);
      this.line(px, py, qx, qy); px = qx; py = qy;
    }
  }
  box(x, y, w, h) {
    this.line(x, y, x + w, y); this.line(x + w, y, x + w, y + h);
    this.line(x + w, y + h, x, y + h); this.line(x, y + h, x, y);
  }
  triangle(ax, ay, bx, by, cx, cy) { this.line(ax, ay, bx, by); this.line(bx, by, cx, cy); this.line(cx, cy, ax, ay); }

  // --- text. (x, y) is the vertical middle of the caps; align -1 left, 0 centre, 1 right. h = cap height in px.
  glyph(code, x, top, k) {
    const c = glyphCode(code);
    let s = START[c] * 4;
    if (c === 46) { this.put(x + 2 * k, top + 5.7 * k, x + 2 * k, top + 5.7 * k, this.half * 1.55, LINE); return; } // a decimal point must survive small sizes
    // letters are most of what is drawn, so they go straight into the buffer: one check for the whole glyph, same rules as put()
    if (!(this.ink > 0.004) || !(Math.abs(x) + Math.abs(top) + k < 1e6)) return;
    const d = this.data, half = this.half, ink = this.ink, colour = this.color + this.steady, n = Math.min(COUNT[c], this.max - this.n);
    let i = this.n * FLOATS; this.n += n;
    for (const end = i + n * FLOATS; i < end; i += FLOATS, s += 4) {
      d[i] = x + SEGS[s] * k; d[i + 1] = top + SEGS[s + 1] * k; d[i + 2] = x + SEGS[s + 2] * k; d[i + 3] = top + SEGS[s + 3] * k;
      d[i + 4] = half; d[i + 5] = ink; d[i + 6] = colour; d[i + 7] = LINE;
    }
  }
  text(str, x, y, h, align) {
    const k = h / GLYPH_H, adv = ADVANCE * k, w = str.length * adv - (ADVANCE - 4) * k;
    let px = align < 0 ? x : align > 0 ? x - w : x - w / 2;
    const top = y - h / 2;
    for (let i = 0; i < str.length; i++, px += adv) this.glyph(str.charCodeAt(i), px, top, k);
    return w;
  }
  textWidth(chars, h) { return (chars * ADVANCE - (ADVANCE - 4)) * h / GLYPH_H; }
  /** Integer (or fixed-point with `decimals`) without building a string. minDigits pads with zeros. Returns the width drawn. */
  num(value, x, y, h, align, decimals, minDigits) {
    if (!(Math.abs(value) < 1e9)) value = 0;
    const neg = value < 0;
    let v = Math.round(Math.abs(value) * (decimals === 1 ? 10 : decimals === 2 ? 100 : 1));
    const showNeg = neg && v > 0;
    let digits = 1;
    for (let q = v; q >= 10; q = Math.floor(q / 10)) digits++;
    if (digits < minDigits) digits = minDigits;
    if (digits <= decimals) digits = decimals + 1;
    const k = h / GLYPH_H, adv = ADVANCE * k, top = y - h / 2;
    const chars = digits + (showNeg ? 1 : 0), dotW = decimals > 0 ? adv * 0.42 : 0;
    const w = chars * adv - (ADVANCE - 4) * k + dotW;
    let px = (align < 0 ? x + w : align > 0 ? x : x + w / 2) - 4 * k; // left edge of the last digit, written right to left
    for (let i = 0; i < digits; i++) {
      this.glyph(48 + (v % 10), px, top, k);
      v = Math.floor(v / 10);
      px -= adv;
      if (decimals > 0 && i === decimals - 1) { this.glyph(46, px + 1.62 * k, top, k); px -= dotW; }
    }
    if (showNeg) this.glyph(45, px, top, k);
    return w;
  }

  dispose() { this.geometry.dispose(); this.meshes[0].material.dispose(); this.meshes[1].material.dispose(); }
}

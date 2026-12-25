// The solid parts of the flight deck, all in one buffer. Read together with cockpit-layout.js (where the windows are).
import * as THREE from 'three';
import { MeshBuilder } from './cockpit-mesh.js';
import { LAYOUT as L, WINDOWS, windowLoop, facetLoop } from './cockpit-layout.js';
import { uvOf } from './cockpit-atlas.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180, mir = (x) => 2 * L.centre - x;

// Paints: linear albedo. Kept dark so that the light coming in does the talking.
const PAINT = {
  wall: { rgb: [0.074, 0.078, 0.074], gloss: 0.22 }, trim: { rgb: [0.050, 0.052, 0.052], gloss: 0.42 }, bevel: { rgb: [0.085, 0.085, 0.082], gloss: 0.80 },
  tunnel: { rgb: [0.040, 0.043, 0.044], gloss: 0.30 }, gasket: { rgb: [0.012, 0.012, 0.012], gloss: 0.5 }, shield: { rgb: [0.078, 0.078, 0.075], gloss: 0.12 }, pad: { rgb: [0.024, 0.024, 0.026], gloss: 0.36 },
  panel: { rgb: [0.100, 0.106, 0.102], gloss: 0.26 }, bezel: { rgb: [0.030, 0.030, 0.032], gloss: 0.5 }, black: { rgb: [0.012, 0.012, 0.013], gloss: 0.45 }, metal: { rgb: [0.24, 0.24, 0.23], gloss: 0.9 }, knob: { rgb: [0.020, 0.020, 0.022], gloss: 0.6 },
  paper: { rgb: [0.62, 0.61, 0.58], gloss: 0.10 }, velcro: { rgb: [0.05, 0.055, 0.075], gloss: 0.02 }, button: { rgb: [0.10, 0.10, 0.10], gloss: 0.4 }, housing: { rgb: [0.060, 0.063, 0.064], gloss: 0.4 }, yellow: { rgb: [0.45, 0.30, 0.03], gloss: 0.4 },
};
const P = PAINT, plus = (p, o) => ({ ...p, ...o });

/** Live displays: centre x, 0 = commander's flight display ... order used by cockpit-displays.js. Right-hand ones mirror the left. */
export const DISPLAYS = [-0.108, 0.108, 0.395, 0.605, 0.892, 1.108].map((x, i) => ({ x, i }));
const panelDir = V(0, L.panel.y1 - L.panel.y0, L.panel.z1 - L.panel.z0).normalize(), panelN = V(0, 0, 0).crossVectors(V(1, 0, 0), panelDir.clone().negate()).normalize();
/** Point on the main panel: x across, s metres down from its top edge, h out of it. */
const onPanel = (x, s, h = 0) => V(x, L.panel.y0, L.panel.z0).addScaledVector(panelDir, s).addScaledVector(panelN, h);
export const PANEL = { dir: panelDir, n: panelN, top: 0.012 };
export function displayQuad(i, h = 0.003) { const d = L.display / 2, x = DISPLAYS[i].x, s = PANEL.top; return [onPanel(x - d, s + 2 * d, h), onPanel(x + d, s + 2 * d, h), onPanel(x + d, s, h), onPanel(x - d, s, h)]; }

// Lamps of the push-button row under the glareshield. id -> index in uLampCol.
export const LAMP = { alarm: 1, pitchCss: 2, rollCss: 3, flap: 4, sbAuto: 5, sbMan: 6, lgArm: 7, lgDn: 8, chArm: 9, chDply: 10, chJett: 11, talkL: 12, talkN: 13, talkR: 14, auto: 15, brake: 16, engraved: 31 };
const ROW = [ // [x, legend index, lamp]
  [-0.300, 0, LAMP.alarm], [-0.235, 1, LAMP.pitchCss], [-0.192, 2, LAMP.rollCss], [-0.149, 3, LAMP.flap], [-0.106, 4, LAMP.sbAuto], [-0.063, 5, LAMP.sbMan],
  [0.063, 8, LAMP.chArm], [0.106, 9, LAMP.chDply], [0.149, 10, LAMP.chJett], [0.215, 6, LAMP.lgArm], [0.258, 7, LAMP.lgDn], [0.323, 14, LAMP.talkL], [0.366, 12, LAMP.talkN], [0.409, 15, LAMP.talkR], [0.475, 18, LAMP.brake], [0.518, 13, LAMP.auto],
  [0.600, 23, 0], [0.643, 16, 0], [0.735, 22, 0], [0.80, 20, 0], [0.843, 19, 0],
];

export const COMBINER = (() => { // glass plates of the head-up display in front of the commander: lower rectangle, upper trapezoid with cut corners
  const z0 = -0.592, y0 = -0.2660, lean = 13 * RAD, at = (x, h, o = 0) => V(x, y0 + h * Math.cos(lean) + o * Math.sin(lean), z0 - h * Math.sin(lean) + o * Math.cos(lean));
  return { at, y0, z0, lean, half: 0.263, h1: 0.186, top: 0.363, half2: 0.258, cut: 0.070, cutH: 0.052 };
})();
/** Pieces that a seat may move or leave out (LAYOUT.room). While the buffer is built each has a part number of its own; the shaders never see it. */
const LOOSE = { frame: 3, landing: 4, energy: 5, note: 6 }, UPPER = COMBINER.h1 + 0.02;
const tagPart = (b, from, part) => { for (let i = from; i < b.count; i++) b.aux[i * 4] += part * 32; };

function windows(b) {
  for (const w of WINDOWS) {
    const lp = (m, e, h) => windowLoop(w, m, e, h), D = w.depth, t = 0.030, near = w.i === 2 || w.i === 3;
    b.loft([
      facetLoop(w), lp(0, t + 0.0016, 0), lp(0, t, 0.0105), lp(0, t - 0.0035, 0.0135), lp(0, 0.0075, 0.0135), lp(0, 0.002, 0.010), lp(0.02, 0, -0.004), lp(0.86, 0.0015, -D * 0.86), lp(0.90, -0.002, -D * 0.875), lp(1, 0.001, -D * 0.93), lp(1, 0, -D),
    ], [
      { flat: true, mat: P.wall, ao: [0.75, 0.62] }, { flat: true, mat: P.trim, ao: [0.45, 0.9] }, { mat: P.bevel }, { flat: true, mat: P.trim }, { mat: P.bevel }, { flat: true, mat: P.trim, ao: [1, 0.85] },
      { flat: true, mat: P.tunnel, ao: [0.9, 0.62] }, { mat: plus(P.bevel, { gloss: 0.6 }), ao: [0.8, 0.8] }, { flat: true, mat: P.gasket, ao: [0.6, 0.6] }, { flat: true, mat: P.gasket, ao: [0.6, 0.6] },
    ]);
    // fasteners round the retaining ring
    const ring = lp(0, 0.0185, 0.0135), step = near ? 3 : 5; b.paint(P.metal);
    for (let i = 1; i < ring.length; i += step) { b.at(ring[i], w.U.toArray(), w.W.toArray()); b.lathe(near ? [[0.0052, -0.001], [0.0052, 0.0012], [0.0038, 0.0024], [0.0016, 0.0024], [0.0016, 0.0024], [0.0010, 0.0010]] : [[0.0052, 0], [0.0050, 0.0014], [0.0036, 0.0024]], near ? 8 : 6); b.pop(); }
  }
}

function posts(b) {
  // soft mouldings over the folds between neighbouring panes
  const fold = (i, r) => { const w = WINDOWS[i], a = w.corners[1], c = w.corners[2], n = V().addVectors(w.n, WINDOWS[i + 1].n).normalize(), side = V().crossVectors(V().subVectors(c, a).normalize(), n).normalize(); return { a, c, n, side, r }; };
  for (const [i, hw, hh] of [[0, 0.030, 0.014], [1, 0.026, 0.017], [3, 0.026, 0.017], [4, 0.030, 0.014]]) {
    const f = fold(i), prof = [[-1, -0.6], [-1, 0.35], [-0.82, 0.86], [-0.5, 1], [0.5, 1], [0.82, 0.86], [1, 0.35], [1, -0.6]], rows = [];
    for (let k = 0; k <= 8; k++) { const p = V().lerpVectors(f.a, f.c, -0.02 + 1.04 * k / 8); rows.push(prof.map(([x, h]) => p.clone().addScaledVector(f.side, x * hw).addScaledVector(f.n, h * hh))); }
    const loops = prof.map((_, j) => rows.map((r) => r[j]));
    b.loft(loops, [{ flat: true, mat: P.trim, ao: [0.4, 1] }, { mat: P.bevel }, { mat: plus(P.wall, { gloss: 0.5 }) }, { flat: true, mat: P.wall }, { mat: plus(P.wall, { gloss: 0.5 }) }, { mat: P.bevel }, { flat: true, mat: P.trim, ao: [1, 0.4] }], { closed: false, flip: true });
    b.paint(P.metal); for (const k of [0.12, 0.37, 0.63, 0.88]) { const p = V().lerpVectors(f.a, f.c, k).addScaledVector(f.n, hh); b.at(p, f.side.toArray(), V().subVectors(f.c, f.a).toArray()); b.lathe([[0.0058, -0.001], [0.0058, 0.0014], [0.0042, 0.0026], [0.0018, 0.0026], [0.0018, 0.0026], [0.0011, 0.0010]], 8); b.pop(); }
  }
  // F1: the broad panel between the two front panes
  const w = WINDOWS[2], a = w.corners[1], c = w.corners[2], up = V().subVectors(c, a), len = up.length(), n = V().crossVectors(V(1, 0, 0), up).normalize(), mid = V().lerpVectors(a, c, 0.5);
  b.at(mid.clone().addScaledVector(n, 0.012), [1, 0, 0], up.toArray());
  b.paint(plus(P.wall, { rgb: [0.10, 0.104, 0.100] })).box(0.084, len * 1.02, 0.030, 0.006, { segs: 6 });
  b.paint(plus(P.trim, { rgb: [0.066, 0.069, 0.068] })); b.at([0, len * 0.30, 0.017]).box(0.066, 0.10, 0.008, 0.002).pop(); b.at([0, -len * 0.36, 0.017]).box(0.066, 0.085, 0.008, 0.002).pop();
  b.paint(P.metal); for (const x of [-1, 1]) for (const y of [-0.46, -0.27, 0.02, 0.20, 0.40]) { b.at([x * 0.0372, len * y, 0.015]).lathe([[0.0046, -0.001], [0.0046, 0.0012], [0.0032, 0.0024], [0.0014, 0.0024], [0.0014, 0.0024], [0.0009, 0.0010]], 8).pop(); }
  b.paint(plus(P.black, { lamp: 0 })); b.at([0, len * 0.415, 0.0165]).quad(V(-0.034, -0.0065, 0), V(0.034, -0.0065, 0), V(0.034, 0.0065, 0), V(-0.034, 0.0065, 0), uvOf('tag14')); b.pop();
  // handhold low on the post
  b.paint(plus(P.metal, { rgb: [0.13, 0.13, 0.125] })); b.tube([V(0.026, len * 0.17, 0.014), V(0.026, len * 0.17, 0.034), V(0.026, len * 0.19, 0.042), V(0.026, len * 0.37, 0.042), V(0.026, len * 0.39, 0.034), V(0.026, len * 0.39, 0.014)], 0.0052, 8);
  b.pop();
  return { mid, n, up: up.normalize(), len };
}

function brow(b) {
  // roll of padding above the panes, then the overhead panels climbing back over the crew's heads
  const tops = []; WINDOWS.forEach((w, i) => { const a = w.corners[3], c = w.corners[2]; for (let k = 0; k < 6; k++) tops.push(V().lerpVectors(a, c, k / 6)); if (i === 5) tops.push(c.clone()); });
  const cen = V(L.centre, 0.2, 0.5), back = (p, d, h) => { const o = V(cen.x - p.x, 0, cen.z - p.z).normalize(); return p.clone().addScaledVector(o, d).add(V(0, h, 0)); };
  const prof = [[-0.004, -0.010], [0.016, -0.014], [0.028, -0.008], [0.032, 0.004], [0.026, 0.016], [0.020, 0.020], [0.20, 0.110], [0.46, 0.175], [0.95, 0.20]];
  b.loft(prof.map(([d, h]) => tops.map((p) => back(p, d, h))), [{ mat: P.pad, ao: [0.5, 0.9] }, { mat: P.pad }, { mat: plus(P.pad, { gloss: 0.5 }) }, { mat: P.pad }, { mat: P.pad, ao: [0.9, 0.4] }, { flat: true, mat: P.wall, ao: [0.55, 1] }, { flat: true, mat: P.wall }, { flat: true, mat: P.wall }], { closed: false });
  // overhead switch panels O1..O3
  for (const [x0, x1, cell] of [[-0.20, 0.42, 'overhead'], [0.58, 1.20, 'overhead']]) {
    const f = (x, s) => { const z = -0.43 + s * 0.42; return V(x, 0.325 + s * 0.095, z); };
    b.paint(plus(P.panel, { gloss: 0.2, sky: 0.8 })); b.grid(f(x0, 0), f(x1, 0), f(x1, 1), f(x0, 1), 5, 4, { uv: (([u0, v0, u1, v1]) => [u0, v0, u1, v1])(uvOf(cell)) });
  }
  b.paint(P.knob); for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) { const s = 0.16 + j * 0.3, x = -0.17 + i * 0.069; b.at([x, 0.323 + s * 0.095, -0.43 + s * 0.42], [1, 0, 0], [0, 0.22, 1]); b.lathe([[0.0065, 0], [0.0065, 0.003], [0.0026, 0.0035], [0.0020, 0.016], [0.0022, 0.021]], 5); b.pop(); }
}

/** Front edge of the glareshield in plan: hugs the panel in front of each seat, bulges over the centre pedestal. */
function lipZ(x) { const u = Math.abs(x - L.centre), c = Math.exp(-((u / 0.23) ** 4)) * 0.022, s = Math.max(0, u - 0.86); return L.lip.z + c - s * s * 3.2; }
function sill(x) { // the foot of the window wall
  const u = Math.abs(x - L.centre), s = u < 1.05 ? u / 1.05 : 1, a = WINDOWS[2].corners; return V(x, -0.3205 - 0.004 * s, a[1].z + 0.018 + (a[0].z - a[1].z) * s + 0.004);
}

function glareshield(b) {
  const N = 40, xs = Array.from({ length: N + 1 }, (_, i) => -0.56 + 2.12 * i / N), y = L.lip.y;
  const cs = [ // cross-section: [t from sill to lip, dy]; negative t handled as offsets from the lip
    (x) => sill(x).add(V(0, -0.010, -0.02)), (x) => sill(x).add(V(0, 0.004, 0.004)), (x) => { const s = sill(x); return V(x, s.y * 0.55 + y * 0.45 + 0.002, s.z * 0.55 + lipZ(x) * 0.45); }, (x) => V(x, y, lipZ(x) - 0.018),
    (x) => V(x, y - 0.0012, lipZ(x) - 0.008), (x) => V(x, y - 0.0050, lipZ(x) - 0.0015), (x) => V(x, y - 0.0100, lipZ(x)), (x) => V(x, y - 0.0150, lipZ(x) - 0.0025), (x) => V(x, y - 0.0175, lipZ(x) - 0.008), (x) => V(x, y - 0.0180, lipZ(x) - 0.030),
  ];
  b.loft(cs.map((f) => xs.map(f)), [{ mat: P.shield, ao: [0.35, 0.65] }, { flat: true, mat: P.shield, ao: [0.65, 1] }, { flat: true, mat: P.shield }, { mat: P.pad }, { mat: P.pad }, { mat: P.pad }, { mat: P.pad, ao: [1, 0.8] }, { mat: P.pad, ao: [0.8, 0.5] }, { flat: true, mat: P.pad, ao: [0.4, 0.2] }], { closed: false, flip: true });
  // stitching along the padded roll
  b.paint({ rgb: [0.11, 0.105, 0.09], gloss: 0.1 }); for (let x = -0.52; x < 1.52; x += 0.0125) { const p = V(x, y + 0.0006, lipZ(x) - 0.0165), q = V(x + 0.0075, y + 0.0006, lipZ(x + 0.0075) - 0.0165); b.quad(p.clone().add(V(0, 0, 0.0011)), q.clone().add(V(0, 0, 0.0011)), q, p); }
  // defogging slot at the foot of the glass
  b.paint(P.black); for (const [a, c] of [[-0.44, 0.36], [0.64, 1.44]]) for (let i = 0; i < 26; i++) { const x = a + (c - a) * (i + 0.5) / 26, s = sill(x), q = sill(x + 0.012); s.add(V(0, 0.0052, 0.016)); q.add(V(0, 0.0052, 0.016)); b.quad(s.clone().add(V(0, 0.0006, 0.010)), q.clone().add(V(0, 0.0006, 0.010)), q, s, null, 0.6); }
  // button strip under the lip
  const yT = y - 0.0165, yB = yT - L.pbi.h, zf = (x) => lipZ(x) - 0.012;
  const strip = xs.map((x) => V(x, yT, zf(x))), strip2 = xs.map((x) => V(x, yB, zf(x) + 0.0015)), strip3 = xs.map((x) => V(x, yB - 0.002, zf(x) - 0.022));
  b.loft([strip, strip2, strip3], [{ flat: true, mat: plus(P.panel, { rgb: [0.072, 0.076, 0.074], sky: 0.30 }), ao: [0.35, 0.9] }, { flat: true, mat: plus(P.bezel, { sky: 0.15 }), ao: [0.7, 0.2] }], { closed: false, flip: true });
  for (const [x, leg, lamp] of ROW) {
    const z = zf(x), sl = (zf(x + 0.01) - zf(x - 0.01)) / 0.02; b.at([x, (yT + yB) / 2 - 0.001, z + 0.004], [1, 0, sl], [0, 1, -0.05]);
    b.paint(plus(P.black, { sky: 0.35 })).box(0.0385, 0.0215, 0.009, 0.0018);
    b.paint(plus(P.button, { sky: 0.4, lamp })); b.at([0, 0, 0.0052]).box(0.0335, 0.0172, 0.004, 0.0012, { uv: uvOf('pb' + leg, 3) }).pop(); b.pop();
  }
  // captions between the groups
  for (const [x, c] of [[-0.3445, 'tag9'], [0.0, 'tag5'], [0.69, 'tag11']]) { b.paint(plus(P.black, { rgb: [0.4, 0.4, 0.4], sky: 0.4, lamp: LAMP.engraved })); b.at([x, (yT + yB) / 2, zf(x) + 0.0022]).quad(V(-0.0225, -0.0042, 0), V(0.0225, -0.0042, 0), V(0.0225, 0.0042, 0), V(-0.0225, 0.0042, 0), uvOf(c)); b.pop(); }
}

function toggles(b, x, s, n, dx) { for (let i = 0; i < n; i++) { const p = onPanel(x + i * dx, s, 0); b.at(p, [1, 0, 0], panelDir.clone().negate().toArray()); b.paint(plus(P.metal, { sky: 0.35 })).lathe([[0.0075, 0], [0.0075, 0.003], [0.0050, 0.0045], [0.0032, 0.0048]], 8); b.push(new THREE.Matrix4().makeRotationX((i * 7) % 3 ? 0.42 : -0.42)); b.lathe([[0.0022, 0.002], [0.0026, 0.016], [0.0034, 0.019], [0.0030, 0.0225], [0.0012, 0.024]], 6); b.pop(); b.pop(); } }

function mainPanel(b) {
  const x0 = -0.70, x1 = 1.70, H = 0.30, d = L.display;
  b.paint(plus(P.panel, { sky: 0.34 })); b.grid(onPanel(x0, H), onPanel(x1, H), onPanel(x1, -0.012), onPanel(x0, -0.012), 44, 6, { ao: (s, t) => 0.25 + 0.75 * Math.min(1, (1 - t) * 5) });
  b.grid(onPanel(x0, -0.008, -0.001), onPanel(x1, -0.008, -0.001), onPanel(x1, -0.017, -0.001), onPanel(x0, -0.017, -0.001), 8, 1, { ao: 0.25 }); // on up behind the button strip: past its ends the ground shone through between panel and window wall
  DISPLAYS.forEach(({ x }) => {
    const s = PANEL.top, w = 0.013, hh = 0.012, fr = (cx, cs, ww, hhh) => { b.at(onPanel(cx, cs, hh / 2 - 0.001), [1, 0, 0], panelDir.clone().negate().toArray()); b.box(ww, hhh, hh, 0.0028, { omit: 'k' }); b.pop(); };
    b.paint(plus(P.bezel, { sky: 0.34 })); fr(x - d / 2 - w / 2, s + d / 2, w, d + 2 * w); fr(x + d / 2 + w / 2, s + d / 2, w, d + 2 * w); fr(x, s - w / 2, d, w); fr(x, s + d + w / 2 + 0.006, d, w + 0.012);
    b.paint(plus(P.button, { sky: 0.3 })); for (let i = 0; i < 6; i++) { b.at(onPanel(x + (i - 2.5) * 0.024, s + d + 0.013, hh), [1, 0, 0], panelDir.clone().negate().toArray()); b.box(0.016, 0.009, 0.006, 0.0014, { omit: 'k' }); b.pop(); }
    b.paint(P.metal); for (const sx of [-1, 1]) for (const e of [0, 1]) { b.at(onPanel(x + sx * (d / 2 + w / 2), s + (e ? d + w * 0.4 : -w * 0.4), hh), [1, 0, 0], panelDir.clone().negate().toArray()); b.lathe([[0.0034, -0.001], [0.0034, 0.0008], [0.0022, 0.0016]], 7); b.pop(); }
  });
  toggles(b, 0.232, 0.045, 3, 0.022); toggles(b, 0.232, 0.095, 3, 0.022); toggles(b, 0.722, 0.045, 3, 0.022); toggles(b, 0.722, 0.095, 3, 0.022); toggles(b, -0.335, 0.150, 5, 0.024);
  const plateAt = (x, s, w, h, c) => { b.at(onPanel(x, s, 0.0012), [1, 0, 0], panelDir.clone().negate().toArray()); b.quad(V(-w / 2, -h / 2, 0), V(w / 2, -h / 2, 0), V(w / 2, h / 2, 0), V(-w / 2, h / 2, 0), uvOf(c)); b.pop(); };
  b.paint({ rgb: [0.4, 0.4, 0.4], gloss: 0.2, sky: 0.34, lamp: LAMP.engraved }); plateAt(0.254, 0.022, 0.062, 0.0105, 'tag13'); plateAt(0.254, 0.074, 0.062, 0.0105, 'tag12'); plateAt(0.744, 0.022, 0.062, 0.0105, 'tag8'); plateAt(0.744, 0.074, 0.062, 0.0105, 'tag6'); plateAt(-0.287, 0.120, 0.07, 0.012, 'tag7');
}

function sides(b) {
  // Side walls below the quarter windows, consoles, and enough of a room behind to never see a hole.
  for (const m of [0, 1]) {
    const X = (x) => (m ? mir(x) : x), q = (a, c, d, e, o, n = [4, 3]) => { const k = [a, c, d, e].map(([x, y, z]) => V(X(x), y, z)); b.grid(m ? k[1] : k[0], m ? k[0] : k[1], m ? k[3] : k[2], m ? k[2] : k[3], n[0], n[1], o); };
    const f0 = WINDOWS[0].corners, f1 = WINDOWS[1].corners, over = 0.009; // m above the foot of the windows, so that the eye sees no slit between the two
    b.paint(plus(P.wall, { sky: 0.9 }));
    q([-0.88, -0.62, 0.36], [-0.84, -0.62, -0.30], [f1[0].x + 0.012, f1[0].y + over, f1[0].z], [f0[0].x + 0.012, f0[0].y + over, f0[0].z], { ao: (s, t) => 0.45 + 0.55 * t });
    q([-0.84, -0.62, -0.30], [-0.54, -0.62, -0.60], [f1[1].x + 0.004, f1[1].y + 0.004, f1[1].z + 0.004], [f1[0].x + 0.012, f1[0].y + over, f1[0].z], { ao: (s, t) => 0.45 + 0.55 * t });
    // console with its switch panel
    b.paint(plus(P.panel, { gloss: 0.2, sky: 0.7 })); q([-0.70, -0.50, 0.36], [-0.60, -0.50, -0.36], [-0.86, -0.455, -0.30], [-0.90, -0.455, 0.36], { uv: uvOf('side') }, [6, 4]);
    b.paint(plus(P.wall, { sky: 0.4 })); q([-0.66, -0.80, 0.36], [-0.56, -0.80, -0.36], [-0.60, -0.50, -0.36], [-0.70, -0.50, 0.36], { ao: 0.6 });
    // Back wall. With the head turned all the way it has to close the gap behind the last window without showing through its glass, so its edge
    // follows that of the window as seen from the commander's eye (the origin): lower corner, upper corner, then wide of everything above.
    const z = 0.45, seen = (x, y, pz) => { const k = z / pz, e = X(x) * k; return [(m ? mir(e) : e) - 0.02, y * k]; };
    const foot = seen(-0.88, -0.62, 0.36), edge = [[foot[0], -1.1], foot, seen(f0[0].x, f0[0].y, f0[0].z), seen(f0[3].x, f0[3].y, f0[3].z), [m ? -1.8 : -1.4, 0.46], [m ? -1.8 : -1.4, 1.20]];
    for (let i = 0; i < edge.length - 1; i++) { const [xa, ya] = edge[i], [xb, yb] = edge[i + 1]; q([xa, ya, z], [xb, yb, z], [L.centre, yb, z], [L.centre, ya, z], { ao: 0.5 }, [1, 2]); }
  }
  b.paint(plus(P.pad, { sky: 0.2 })); b.grid(V(-1.0, -0.70, 0.4), V(2.0, -0.70, 0.4), V(2.0, -0.60, -0.66), V(-1.0, -0.60, -0.66), 8, 3, { ao: 0.5 });
}

function hud(b) {
  const C = COMBINER, y = L.lip.y;
  // projector housing sunk in the glareshield, control box in front of it
  b.at([0, y + 0.010, L.lip.z - 0.050], [1, 0, 0], [0, 1, 0.10]); b.paint(P.housing).box(0.200, 0.036, 0.075, 0.005); b.paint(P.black); b.at([0, 0.0185, 0.004]).box(0.120, 0.004, 0.044, 0.0015).pop(); b.pop();
  b.at([0, y + 0.010, L.lip.z + 0.004], [1, 0, 0], [0, 1, -0.16]); b.paint(P.housing).box(0.150, 0.0290, 0.034, 0.0035);
  b.paint({ rgb: [0.35, 0.35, 0.35], gloss: 0.2, lamp: LAMP.engraved }); b.at([0, 0.0072, 0.0174]).quad(V(-0.046, -0.0055, 0), V(0.046, -0.0055, 0), V(0.046, 0.0055, 0), V(-0.046, 0.0055, 0), uvOf('hud')).pop();
  b.paint(P.knob); b.at([0, -0.0050, 0.017]).lathe([[0.0098, 0], [0.0098, 0.008], [0.0086, 0.0098], [0.0030, 0.0100]], 16).pop(); b.paint(P.metal); for (const x of [-0.050, 0.050]) b.at([x, -0.0050, 0.017]).lathe([[0.0050, 0], [0.0050, 0.002], [0.0022, 0.0026], [0.0024, 0.0110], [0.0014, 0.0125]], 9).pop();
  b.pop();
  // frame of the two glass plates: slim posts, sill bar, joint between the plates, arms down to the housing
  const bar = (p, q, w, t) => { const u = V().subVectors(q, p), len = u.length(); b.at(V().lerpVectors(p, q, 0.5), u.toArray(), V(0, Math.cos(0.22), -Math.sin(0.22)).toArray()); b.box(len, w, t, Math.min(w, t) * 0.3); b.pop(); };
  const post = (p, q, w, t) => { const u = V().subVectors(q, p), len = u.length(); b.at(V().lerpVectors(p, q, 0.5), [1, 0, 0], u.toArray()); b.box(w, len, t, Math.min(w, t) * 0.3); b.pop(); };
  b.paint(plus(P.housing, { rgb: [0.05, 0.052, 0.054], gloss: 0.62 }));
  let k = b.count; const loose = () => { tagPart(b, k, LOOSE.frame); k = b.count; };
  bar(C.at(-C.half - 0.004, -0.004), C.at(C.half + 0.004, -0.004), 0.0085, 0.013); loose(); for (const s of [-1, 1]) { k = b.count; post(C.at(s * (C.half + 0.0020), -0.004), C.at(s * (C.half + 0.0020), C.h1 + 0.004), 0.0042, 0.011); post(C.at(s * (C.half2 + 0.0018), C.h1 - 0.004), C.at(s * (C.half2 + 0.0018), C.top - C.cutH), 0.0036, 0.009); loose(); post(V(s * 0.120, L.lip.y + 0.002, L.lip.z - 0.016), C.at(s * 0.120, -0.004), 0.010, 0.010); }
  k = b.count; bar(C.at(-C.half, C.h1), C.at(-C.half + 0.030, C.h1), 0.006, 0.012); bar(C.at(C.half - 0.030, C.h1), C.at(C.half, C.h1), 0.006, 0.012); loose();
}

/** A card held by hook-and-loop squares. Slightly bent, because every card in a cockpit is. */
function card(b, o, x, y, w, h, cell, { bend = 0.004, paint = P.paper, velcro = true } = {}) {
  b.at(o, x, y);
  if (velcro) { b.paint(P.velcro); for (const sx of [-1, 1]) for (const sy of [-1, 1]) b.at([sx * w * 0.36, sy * h * 0.42, -0.0012]).box(0.016, 0.014, 0.0024, 0.0006).pop(); }
  const f = (p, s, t) => { p.z += 0.0014 + bend * (4 * (s - 0.5) ** 2) * (0.4 + 0.6 * t); }; b.paint(paint); b.grid(V(-w / 2, -h / 2, 0), V(w / 2, -h / 2, 0), V(w / 2, h / 2, 0), V(-w / 2, h / 2, 0), 6, 6, { uv: uvOf(cell, 1.5), bend: f });
  b.paint(plus(paint, { rgb: paint.rgb.map((c) => c * 0.8) })); const e = 0.0011; // edge of the card stock
  b.grid(V(-w / 2, h / 2, -e), V(-w / 2, h / 2, 0), V(w / 2, h / 2, 0), V(w / 2, h / 2, -e), 1, 6, { bend: (p) => { const s = p.x / w + 0.5; p.z += 0.0014 + bend * 4 * (s - 0.5) ** 2; } });
  b.pop();
}

/** Moving parts carry a part number in aux.x: 1 = rotational hand controller, 2 = speedbrake lever. Built about their pivots. */
function controls(b) {
  let k = b.count; // grip of the hand controller: pivot at the origin of its own frame
  b.paint(plus(P.knob, { sky: 0.5, gloss: 0.5 })); const st = [[0.013, 0.016, 0.000, 0.000], [0.0145, 0.018, 0.030, 0.000], [0.0135, 0.019, 0.052, -0.001], [0.0155, 0.021, 0.074, -0.002], [0.0165, 0.0225, 0.094, -0.005], [0.0165, 0.0220, 0.106, -0.008], [0.0135, 0.0175, 0.116, -0.010], [0.006, 0.008, 0.1205, -0.011], [0.0004, 0.0005, 0.1212, -0.011]];
  b.loft(st.map(([rx, rz, y, z]) => Array.from({ length: 16 }, (_, i) => { const t = -i / 16 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return V(Math.sign(c) * Math.abs(c) ** 0.8 * rx, y, z + Math.sign(s) * Math.abs(s) ** 0.8 * rz); })), st.slice(1).map(() => ({ mat: plus(P.knob, { sky: 0.5, gloss: 0.55 }) })), { closed: true });
  b.paint({ rgb: [0.30, 0.035, 0.02], gloss: 0.5, sky: 0.5 }); b.at([0.004, 0.112, 0.006], [1, 0, 0], [0, 0.4, -1]).lathe([[0.0048, 0.000], [0.0048, 0.0042], [0.0036, 0.0055]], 10).pop();
  b.paint({ rgb: [0.12, 0.12, 0.12], gloss: 0.6, sky: 0.5 }); b.at([-0.006, 0.1135, 0.002], [1, 0, 0], [0, 0.4, -1]).lathe([[0.0036, 0], [0.0036, 0.005], [0.0044, 0.006], [0.0030, 0.0085]], 8).pop();
  tagPart(b, k, 1); k = b.count;
  b.paint(plus(P.metal, { sky: 0.6 })).box(0.007, 0.13, 0.012, 0.002); b.paint(plus(P.knob, { sky: 0.6 })); b.at([0.014, 0.066, 0]).box(0.052, 0.026, 0.034, 0.008).pop(); b.paint({ rgb: [0.5, 0.5, 0.48], gloss: 0.4, sky: 0.6 }); b.at([0.0405, 0.066, 0], [0, 0, -1], [0, 1, 0]).box(0.02, 0.006, 0.001, 0.0002).pop();
  tagPart(b, k, 2);
}

/** Daylight and display glow, once per vertex: the light leaving a polygon that reaches a surface element (Lambert's formula, unclipped). */
function makeBake() {
  const polys = WINDOWS.map((w) => ({ c: w.outer2.map((p) => w.at(p, -w.depth)), n: w.n })), scr = [0, 1, 2, 3, 4].map((i) => ({ c: displayQuad(i, 0.004), n: panelN }));
  const u = Array.from({ length: 4 }, () => [0, 0, 0]), F = [0, 0, 0];
  const flux = (P, x, y, z) => { // vector irradiance of polygon P at a point, per unit radiance / pi
    F[0] = F[1] = F[2] = 0; const c = P.c; if ((x - c[0].x) * P.n.x + (y - c[0].y) * P.n.y + (z - c[0].z) * P.n.z < 1e-4) return false;
    for (let i = 0; i < 4; i++) { const a = c[i].x - x, b = c[i].y - y, d = c[i].z - z, l = 1 / Math.max(1e-6, Math.sqrt(a * a + b * b + d * d)); u[i][0] = a * l; u[i][1] = b * l; u[i][2] = d * l; }
    for (let i = 0; i < 4; i++) { const a = u[i], b = u[(i + 1) & 3], cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = a[0] * b[1] - a[1] * b[0], s = Math.sqrt(cx * cx + cy * cy + cz * cz), dt = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = s > 1e-6 ? Math.atan2(s, dt) / s * 0.15915 : 0; F[0] -= cx * k; F[1] -= cy * k; F[2] -= cz * k; }
    return true;
  };
  // The light vectors depend on position only, and most corners are shared by several faces: remember them (half millimetre grid).
  const out = { glow: 0, sky: 0, dir: 0 }, lipY = L.lip.y - 0.012, seen = new Map(), sum = (list, x, y, z, v, o) => { for (const p of list) if (flux(p, x, y, z)) { v[o] += F[0]; v[o + 1] += F[1]; v[o + 2] += F[2]; } };
  return (x, y, z, nx, ny, nz) => {
    const key = (Math.round(x * 2000) + 8192) * 268435456 + (Math.round(y * 2000) + 8192) * 16384 + Math.round(z * 2000) + 8192; let v = seen.get(key);
    if (!v) {
      v = [0, 0, 0, 0, 0, 0, 0]; seen.set(key, v); sum(polys, x, y, z, v, 0);
      if (y < lipY + 0.004 || z > L.lip.z + 0.01) sum(scr, x, y, z, v, 3);
      // coplanar neighbours get nothing from Lambert, but light creeps over a scratched panel and out of the bezels
      if (y < lipY + 0.004 && z < L.lip.z + 0.14) for (const d of DISPLAYS) { const s = (y - L.panel.y0) / panelDir.y - PANEL.top - L.display / 2, ex = Math.max(0, Math.abs(x - d.x) - L.display / 2), es = Math.max(0, Math.abs(s) - L.display / 2); v[6] += 0.20 * Math.exp(-(ex * ex + es * es) / 0.0016); }
    }
    const l = Math.hypot(v[0], v[1], v[2]), g = Math.hypot(v[3], v[4], v[5]);
    out.sky = Math.min(1, Math.max(0, v[0] * nx + v[1] * ny + v[2] * nz + 0.24 * l) * 1.5); out.dir = v[1] / (l || 1); out.glow = Math.min(1, (Math.max(0, v[3] * nx + v[4] * ny + v[5] * nz + 0.12 * g) + v[6]) * 2.4); return out;
  };
}

export function buildInterior() {
  const b = new MeshBuilder(), card3 = (name, ...a) => { const k = b.count; card(b, ...a); tagPart(b, k, LOOSE[name]); }; b.white = [6 / 1024, 6 / 1024];
  const tally = {}; let last = 0; const step = (n) => { tally[n] = (b.idx.length - last) / 3; last = b.idx.length; };
  windows(b); step('windows'); const post = posts(b); step('posts'); brow(b); step('brow'); glareshield(b); step('glareshield'); mainPanel(b); step('panel'); sides(b); step('sides'); hud(b); step('hud');
  // cue cards: one on the shelf against the left post, one on the broad centre post, one low on the panel, one yellow note
  card3('landing', V(-0.412, -0.250, -0.668), [1, 0, -0.34], [0, 1, -0.38], 0.090, 0.1245, 'landing');
  card3('energy', post.mid.clone().addScaledVector(post.up, -0.060).addScaledVector(post.n, 0.044).add(V(-0.004, 0, 0)), [1, 0, 0.42], post.up.toArray(), 0.086, 0.120, 'energy');
  card3('note', onPanel(-0.268, 0.050, 0.004), [1, 0, 0], panelDir.clone().negate().toArray(), 0.066, 0.054, 'note', { paint: plus(P.paper, { rgb: [0.8, 0.8, 0.8], sky: 0.4 }), velcro: false, bend: 0.002 });
  step('cards'); const large = b.dropBacks(0.08).sortPieces(b.idx.length, 3e-4), loose = gather(b); controls(b); step('controls'); const geo = b.geometry(makeBake());
  geo.addGroup(0, large, 0); // for the depth mask: what never moves and is worth it, a third of the triangles with all but 0.2 % of the area. The deck itself has a single material and ignores groups
  return { geometry: geo, tally, triangles: b.idx.length / 3, vertices: b.count, loose, arrange: (seat) => arrange(geo.getAttribute('position'), loose, seat) };
}
/** Which corners belong to which loose piece, and where they were built: {name: {at: [corner], home: xyz}}. Takes the part numbers out again. */
function gather(b) {
  const out = {}; for (const name in LOOSE) {
    const at = []; for (let i = 0; i < b.count; i++) if (b.aux[i * 4] >> 5 === LOOSE[name]) { at.push(i); b.aux[i * 4] &= 31; }
    out[name] = { at, home: Float32Array.from(at.flatMap((i) => [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]])) };
  } return out;
}
/** Furnish the seat: seat = an entry of LAYOUT.room, or nothing for the desk. In the buffer itself, which the picture and the depth mask share, so that both always agree; only when somebody changes seats. */
function arrange(pos, loose, seat) {
  const P = pos.array, C = COMBINER, spread = seat?.spread || 0, rise = seat?.rise || 0, out = seat?.without || [], up = rise * Math.cos(C.lean), away = rise * Math.sin(C.lean);
  for (const name in loose) {
    const { at, home } = loose[name], gone = out.includes(name); at.forEach((v, i) => {
      const o = gone ? 0 : i * 3, x = home[o], y = home[o + 1], z = home[o + 2], upper = name === 'frame' && (y - C.y0) * Math.cos(C.lean) - (z - C.z0) * Math.sin(C.lean) > UPPER; // what is left out shrinks to a point: no triangle has a face any more
      P[v * 3] = name === 'frame' ? x + Math.sign(x) * spread : x; P[v * 3 + 1] = upper ? y + up : y; P[v * 3 + 2] = upper ? z - away : z;
    });
    if (at.length) pos.addUpdateRange(at[0] * 3, (at[at.length - 1] - at[0] + 1) * 3);
  }
  pos.needsUpdate = true;
}

// Gus. A plush alligator in an orange pressure suit, hung from the window frame on a piece of string, as crews have always done.
// He is also the best accelerometer in the vehicle: he hangs along the true plumb line, so he leans with drag, brakes and sideslip,
// stands still in a well flown turn, and kicks at touchdown.
import * as THREE from 'three';
import { clamp } from '../shared/math.js';
import { MeshBuilder } from './cockpit-mesh.js';
import { lightChunk } from './cockpit-shaders.js';

const MASCOT_TUNE = {
  hook: [0.262, 0.178, -0.535], string: 0.090, length: 0.150, aside: { wide: [0.030, 0.020, 0], deck: [0.062, 0.073, 0], deckSmall: [0.012, 0.045, 0] },  // m; length = hook to centre of mass. aside: from there on a phone, where the symbols need more of the window. On an open one held upright the altitude is written right below him
  damping: 0.50, maxSwing: 1.05,                              // 1/s, rad
  twist: 5.0, twistDamping: 0.55, limbs: 0.35, limbFreq: 4.2,
};
const T = MASCOT_TUNE, V = (x, y, z) => new THREE.Vector3(x, y, z), num = (x, d = 0) => (Number.isFinite(x) ? x : d);

function build() {
  const b = new MeshBuilder(), suit = { rgb: [0.68, 0.135, 0.018], gloss: 0.10 }, skin = { rgb: [0.115, 0.235, 0.060], gloss: 0.12 }, pale = { rgb: [0.52, 0.50, 0.25], gloss: 0.10 }, dark = { rgb: [0.012, 0.012, 0.012], gloss: 0.7 }, white = { rgb: [0.72, 0.72, 0.68], gloss: 0.4 }, boot = { rgb: [0.025, 0.025, 0.028], gloss: 0.3 }, steel = { rgb: [0.34, 0.35, 0.36], gloss: 0.8 };
  const limb = (from, k) => { for (let i = from; i < b.count; i++) { const y = b.pos[i * 3 + 1], x = b.pos[i * 3], z = b.pos[i * 3 + 2]; b.aux[i * 4 + 1] = Math.round(255 * clamp(k(x, y, z), 0, 1)); } }; // aux.y = how floppy
  const S = -T.string; // top of the head
  b.paint({ rgb: [0.52, 0.50, 0.44], gloss: 0.05 }); b.tube([V(0, 0.002, 0), V(0, S * 0.5, 0), V(0, S + 0.002, 0)], 0.00085, 5); b.at([0, 0, 0], [1, 0, 0], [0, 0, 1]).paint(steel).lathe([[0.0040, -0.0015], [0.0040, 0.0015], [0.0024, 0.0026]], 9).pop(); b.paint(suit).at([0, S + 0.001, 0]).ball(0.0024, 0.0024, 0.0024, 7, 5).pop();
  // head: skull, muzzle, jaw, eyes on top like the real animal
  const H = S - 0.0135; const belly = (n) => (n.y < -0.25 ? pale.rgb : skin.rgb);
  b.paint(skin).at([0, H, 0]).ball(0.0158, 0.0132, 0.0150, 16, 11).pop();
  b.paint(skin).at([0, H - 0.0020, 0.0165], [1, 0, 0], [0, 1, 0.12]).ball(0.0100, 0.0056, 0.0205, 14, 9).pop(); b.paint(pale).at([0, H - 0.0068, 0.0145], [1, 0, 0], [0, 1, 0.16]).ball(0.0090, 0.0034, 0.0190, 14, 6).pop();
  b.paint({ rgb: [0.10, 0.012, 0.010], gloss: 0.2 }).at([0, H - 0.0050, 0.0165], [1, 0, 0], [0, 1, 0.14]).ball(0.0093, 0.0016, 0.0192, 12, 4).pop();
  for (const s of [-1, 1]) { b.paint(skin).at([s * 0.0072, H + 0.0115, 0.0052]).ball(0.0052, 0.0054, 0.0050, 9, 6).pop(); b.paint(white).at([s * 0.0074, H + 0.0124, 0.0074]).ball(0.0038, 0.0040, 0.0032, 9, 6).pop(); b.paint(dark).at([s * 0.0070, H + 0.0124, 0.0098]).ball(0.0018, 0.0024, 0.0012, 7, 4).pop(); b.paint(dark).at([s * 0.0036, H + 0.0012, 0.0318]).ball(0.0012, 0.0008, 0.0010, 6, 4).pop(); for (let i = 0; i < 3; i++) b.paint(white).at([s * (0.0062 - i * 0.0012), H - 0.0058, 0.0200 + i * 0.0050]).ball(0.0009, 0.0018, 0.0009, 5, 4).pop(); }
  // suit: neck ring, body, name tag, hoses' connectors
  const B = H - 0.0290; b.paint(steel).at([0, H - 0.0118, 0], [1, 0, 0], [0, 0, -1]).lathe([[0.0120, -0.0018], [0.0136, -0.0012], [0.0136, 0.0012], [0.0120, 0.0018]], 20).pop();
  b.paint(suit).at([0, B, 0]).ball(0.0160, 0.0185, 0.0138, 16, 11, { ao: (n) => 0.72 + 0.28 * Math.max(0, 1 - n.y * n.y) }).pop();
  b.paint(white).at([0.0058, B + 0.0062, 0.0119], [1, 0, -0.42], [0, 1, -0.28]).box(0.0082, 0.0034, 0.0008, 0.0002).pop(); b.paint({ rgb: [0.03, 0.10, 0.36], gloss: 0.3 }).at([-0.0064, B + 0.0060, 0.0120], [1, 0, 0.46], [0, 1, -0.28]).lathe([[0.0030, 0], [0.0030, 0.0006]], 12).pop(); b.paint(steel).at([0.0052, B - 0.0040, 0.0128]).lathe([[0.0024, 0], [0.0024, 0.0016], [0.0014, 0.0022]], 10).pop();
  b.paint({ rgb: [0.40, 0.080, 0.012], gloss: 0.1 }).tube([V(-0.0002, B + 0.0150, 0.0085), V(0, B + 0.0060, 0.0136), V(0, B - 0.0060, 0.0133), V(0, B - 0.0150, 0.0080)], 0.0006, 4); // zip
  for (const s of [-1, 1]) {
    let k = b.count; const sh = V(s * 0.0125, B + 0.0100, 0.0010), wrist = V(s * 0.0270, B - 0.0010, 0.0050);
    b.paint(suit).tube([sh, V(s * 0.0190, B + 0.0065, 0.0022), wrist], (t) => 0.0058 - 0.0010 * t, 8); b.paint(steel).at(wrist, [0, 0, 1], [0, 1, 0]).ball(0.0050, 0.0050, 0.0022, 8, 4).pop(); b.paint(skin).at(V(s * 0.0305, B - 0.0034, 0.0064)).ball(0.0052, 0.0050, 0.0046, 9, 6).pop();
    limb(k, (x) => (Math.abs(x) - 0.012) / 0.022); k = b.count;
    const hip = V(s * 0.0072, B - 0.0140, 0.0018), ankle = V(s * 0.0104, B - 0.0285, 0.0052); b.paint(suit).tube([hip, V(s * 0.0092, B - 0.0215, 0.0040), ankle], (t) => 0.0068 - 0.0012 * t, 8); b.paint(boot).at([s * 0.0110, B - 0.0318, 0.0086]).ball(0.0064, 0.0050, 0.0098, 10, 6).pop();
    limb(k, (x, y) => (B - 0.013 - y) / 0.030);
  }
  const k = b.count; b.paint(skin).tube([V(0, B - 0.0110, -0.0110), V(0.0020, B - 0.0170, -0.0190), V(0.0060, B - 0.0200, -0.0270), V(0.0130, B - 0.0190, -0.0330)], (t) => 0.0070 * (1 - t) + 0.0008, 8); limb(k, (x, y, z) => (-z - 0.010) / 0.026);
  b.paint({ rgb: [0.075, 0.165, 0.040], gloss: 0.1 }); for (let i = 0; i < 4; i++) b.at([0, H + 0.0105 - i * 0.0062, -0.0095 - 0.0030 * Math.sin(i)], [1, 0, 0], [0, 0.55, 1]).lathe([[0.0026, -0.001], [0.0002, 0.0052]], 4).pop();
  return b.geometry(null);
}

export function createMascot(light, layout) {
  const geo = build(), u = { ...light, uSwing: { value: new THREE.Matrix4() }, uLag: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    name: 'cockpit-mascot', uniforms: u,
    vertexShader: /* glsl */`in vec4 nrm, tint, aux; uniform mat4 uSwing; uniform vec3 uLag; out vec3 vP, vN; out vec4 vC; out float vG;
      void main() { vec3 p = position; float k = aux.y / 255.0; p += uLag * k * k * 0.02; p = (uSwing * vec4(p, 1.0)).xyz; vP = p; vN = mat3(uSwing) * nrm.xyz; vG = nrm.w; vC = vec4(tint.rgb * tint.rgb, tint.a); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: lightChunk(layout) + /* glsl */`in vec3 vP, vN; in vec4 vC; in float vG;
      void main() {
        vec3 N = normalize(vN), E = normalize(cameraPosition - vP); float nv = max(dot(N, E), 0.0), plush = (1.0 - smoothstep(0.10, 0.35, vG)), g = texture(uDetail, vP.xy * 23.0 + vP.z * 9.0).r;
        float nl = dot(N, uSun), wrap = mix(max(nl, 0.0), max((nl + 0.35) / 1.35, 0.0), plush), sun = 0.0;
        vec4 keep = uShade; if (uWinN > 0 && wrap > 0.0) { vec3 q = vP; float s = 0.0; for (int i = 0; i < ${6}; i++) { if (i >= uWinN) break; float r = uWinR[i]; vec4 d = uWin[i] * vec4(q, 1.0), m = max(d + r, 0.0); s += (1.0 - smoothstep(-0.0055, 0.0055, length(m) - r)); } sun = min(s, 1.0); }
        // hangs in the window: sky or ground behind him wraps round the edges, the cabin lights his front
        float up = dot(N, uUp); vec3 out1 = mix(uGround, uSky, smoothstep(-0.7, 0.7, up)); float front = 0.5 + 0.5 * N.z;
        vec3 L = out1 * (0.10 + 0.34 * (1.0 - front)) + uBounce * 1.1 + uFlood * (0.6 + 0.4 * N.y) + uGlow * (0.20 * front * (0.7 - 0.3 * N.y)) + uSunCol * wrap * sun;
        vec3 alb = vC.rgb * mix(1.0, 0.70 + 0.6 * g, plush); vec3 col = alb * L * vC.a * 0.31831;
        col += (alb + 0.02) * out1 * pow(1.0 - nv, 3.0) * plush * 0.20;                      // fuzz against the light
        col += uSunCol * sun * pow(max(dot(N, normalize(E + uSun)), 0.0), 40.0) * vG * vG * 0.12 + windowGlint(vP, reflect(-E, N), 0.4) * vG * vG * 0.06;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  // --- physics: unit vector from the hook to the bob in body axes, and its rate
  const d = V(0, -1, 0), w = V(0, 0, 0), g = V(), a = V(), last = V(), acc = V(), qi = new THREE.Quaternion(), X = V(), Y = V(), Z = V(), lag = V(), lagV = V(), tmp = V(), hook = V(...T.hook);
  let lastT = NaN, spin = 0, spinV = 0, yawRate = 0;
  const plumb = (vs) => { // gravity minus acceleration, in body axes: what a string feels
    qi.set(-num(vs.quat.x), -num(vs.quat.y), -num(vs.quat.z), num(vs.quat.w, 1)).normalize(); return g.set(-acc.x, -9.81 - acc.y, -acc.z).applyQuaternion(qi);
  };
  const reset = (vs) => { acc.set(0, 0, 0); w.set(0, 0, 0); lag.set(0, 0, 0); lagV.set(0, 0, 0); spin = spinV = 0; if (vs) { d.copy(plumb(vs)).normalize(); last.set(num(vs.vel.x), num(vs.vel.y), num(vs.vel.z)); } else d.set(0, -1, 0); };
  return {
    mesh, get direction() { return d; },
    reset() { lastT = NaN; },
    /** how = one of T.aside, or '' */
    hang(how) { hook.set(...T.hook); if (T.aside[how]) hook.add(tmp.set(...T.aside[how])); },
    update(vs, dt) {
      const t = num(vs.t), step = t - lastT; if (!(step >= 0) || step > 1) reset(vs); lastT = t;
      if (step > 1e-6 && step <= 1) { // the vehicle's acceleration from its velocity; capped, because a hard touchdown is an impulse
        a.set(num(vs.vel.x) - last.x, num(vs.vel.y) - last.y, num(vs.vel.z) - last.z).multiplyScalar(1 / Math.max(step, 1 / 240)); if (a.lengthSq() > 3600) a.setLength(60); acc.lerp(a, 1 - Math.exp(-step / 0.035)); last.set(num(vs.vel.x), num(vs.vel.y), num(vs.vel.z));
        const G = plumb(vs); G.x += Math.sin(t * 31.7) * num(vs.buffet) * 3.0; G.z += Math.sin(t * 27.1 + 1) * num(vs.buffet) * 3.0;
        for (let left = Math.min(step, 0.1); left > 1e-6; left -= 1 / 120) {
          const h = Math.min(left, 1 / 120), before = tmp.copy(w); const along = G.dot(d); w.addScaledVector(X.copy(G).addScaledVector(d, -along), h / T.length).multiplyScalar(Math.exp(-T.damping * h));
          d.addScaledVector(w, h); d.normalize(); w.addScaledVector(d, -w.dot(d));
          if (d.y > -Math.cos(T.maxSwing)) { const hz = Math.hypot(d.x, d.z) || 1, sn = Math.sin(T.maxSwing); d.set(d.x / hz * sn, -Math.cos(T.maxSwing), d.z / hz * sn); w.multiplyScalar(-0.35); w.addScaledVector(d, -w.dot(d)); } // the string has met the window frame
          // arms, legs and tail trail behind the body; the string winds up a little when he swings sideways
          const k = 6.2832 * T.limbFreq; X.subVectors(before, w).multiplyScalar(T.limbs / h * 0.01).addScaledVector(lag, -k * k * 0.2).addScaledVector(lagV, -2.4); lagV.addScaledVector(X, h * 6); lag.addScaledVector(lagV, h); if (lag.lengthSq() > 1) lag.setLength(1);
          yawRate = num(vs.r); spinV += (-T.twist * spin - T.twistDamping * spinV + w.x * 1.6 - yawRate * 2.0) * h; spin = clamp(spin + spinV * h, -1.2, 1.2);
        }
        if (d.x - d.x !== 0 || w.x - w.x !== 0 || lag.x - lag.x !== 0 || spin - spin !== 0) reset(null);
      }
      // frame: -y along the string, face toward the commander with a lazy twist
      Y.copy(d).negate(); const f = -0.95 + spin; Z.set(Math.sin(f), 0, Math.cos(f)); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); u.uSwing.value.makeBasis(X, Y, Z).setPosition(hook); u.uLag.value.copy(lag);
      tmp.copy(hook).addScaledVector(d, T.string + 0.032); light.uShade.value.set(tmp.x, tmp.y, tmp.z, 0.021);
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

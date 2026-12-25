// The drag chute: a 40-gore conical ribbon canopy that shoots out on its riser, sits reefed for three seconds, blooms, breathes,
// and after jettison folds up and falls on the runway. Shape and motion live in the vertex shader; the CPU only steers one
// frame (where the riser points) with a spring, so it lags and sways like something with air in it.
// Real colours are rings, not wedges: blue crown, white, then a red skirt with two white bands, on gold lines.
import * as THREE from 'three';
import { applyAtmosphere, ATMOSPHERE_GLSL, atmosphereUniforms } from '../world/atmosphere.js';

const CHUTE_TUNE = {
  gores: 40,
  radius: 4.75,          // m, inflated mouth (12.2 m is the canopy laid flat)
  riser: 14.0,           // m, single riser to where the lines gather
  lines: 11.8,           // m, from there to the skirt
  payout: 0.75,          // s, mortar to line stretch
  swayTau: 0.45,         // s, how lazily the canopy follows the relative wind
  fallTime: 2.6, lieTime: 25, // s after jettison
};
const T = CHUTE_TUNE, f = (x) => { const s = String(+x.toFixed(4)); return /[.e]/.test(s) ? s : s + '.0'; };

// Chute frame: origin where the lines gather, +z downstream. uFill: 0 streamer, ~0.36 reefed, 1 open.
const SHAPE_GLSL = /* glsl */`
uniform float uFill, uTime, uSlack;
vec3 chuteShape(float g, float v) { // g = turns round the canopy, v = 0 vent .. 1 skirt
  float open = smoothstep(0.02, 1.0, uFill), reef = smoothstep(0.0, 0.30, uFill), a = g * 6.28318;
  float th = v * 1.72;                                                         // a little past a hemisphere: the skirt curls in
  float full = sin(th), bulb = 0.42 * sin(v * 2.75) + 0.05;                    // the reefed skirt is held, the crown balloons
  float r = mix(mix(0.07 + 0.04 * v, bulb, reef), full, open * open * (3.0 - 2.0 * open)) * ${f(T.radius)};
  float depth = mix(mix(9.0, 7.6, reef), 4.1, open);
  float z = ${f(T.lines)} * mix(1.05, 0.985, open) + depth * mix(1.0 - v, (cos(th) + 0.15) / 1.15, open);
  float seam = abs(sin(g * ${f(T.gores * Math.PI)}));                          // 0 on a radial line, 1 mid-gore
  float puff = (0.03 + 0.042 * v * v) * mix(1.6, 1.0, open);
  r *= 1.0 - puff + puff * 1.35 * sqrt(seam);
  float flap = mix(0.10, 0.018, open) * (0.3 + v);                             // breathing and ripples running round the skirt
  r *= 1.0 + flap * (sin(uTime * 5.3 + a * 3.0 + v * 2.0) * 0.5 + sin(uTime * 8.1 - a * 5.0) * 0.35 + sin(uTime * 2.2) * 0.8);
  z += (0.20 * sin(uTime * 2.2 + 1.2) + 0.12 * sin(uTime * 6.7 + a * 4.0) * v) * (1.0 - uSlack);
  vec3 p = vec3(cos(a) * r, sin(a) * r, z);
  p.xy += uSlack * v * vec2(sin(a * 3.0 + z), cos(a * 2.0 + z * 1.3)) * 0.8;
  return p;
}
`;

export function createChute() {
  const u = { uFill: { value: 0 }, uTime: { value: 0 }, uSlack: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(3, 3, 3) }, uPay: { value: 0 }, uPx: { value: 0.001 }, uRiserFrom: { value: new THREE.Vector3(0, 0, -T.riser) } };

  // --- canopy
  const seg = T.gores * 3, rows = 14, v0 = 0.055, pos = new Float32Array((seg + 1) * (rows + 1) * 3), idx = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const o = (j * (seg + 1) + i) * 3; pos[o] = i / seg; pos[o + 1] = v0 + (1 - v0) * Math.pow(j / rows, 0.9); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1; idx.push(a, c, b, b, c, c + 1); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3)); cg.setIndex(idx);
  cg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, T.lines + 2), 12);
  const cm = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }); cm.name = 'drag-chute';
  cm.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uFill: u.uFill, uTime: u.uTime, uSlack: u.uSlack, uSun: u.uSun, uSunCol: u.uSunCol });
    sh.vertexShader = 'varying vec2 vC; varying vec3 vNW;\n' + SHAPE_GLSL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 cp = chuteShape(position.x, position.y), du = chuteShape(position.x + 0.004, position.y) - chuteShape(position.x - 0.004, position.y), dv = chuteShape(position.x, position.y + 0.012) - chuteShape(position.x, position.y - 0.012);
        vec3 objectNormal = normalize(cross(dv, du) + vec3(0.0, 0.0, 1e-5));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = cp; vC = position.xy; vNW = mat3(modelMatrix) * objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vC; varying vec3 vNW; uniform vec3 uSun, uSunCol; vec3 cloth;')
      .replace('#include <map_fragment>', /* glsl */`
        { float v = vC.y, w = fwidth(v) + 1e-5, g = vC.x * ${f(T.gores)}, gw = fwidth(g) + 1e-5;
          vec3 white = vec3(0.80, 0.78, 0.76), red = vec3(0.62, 0.045, 0.055), blue = vec3(0.045, 0.06, 0.17);
          vec3 c = mix(blue, white, smoothstep(-w, w, v - 0.20)); c = mix(c, red, smoothstep(-w, w, v - 0.66));
          float s1 = abs(v - 0.785), s2 = abs(v - 0.90); c = mix(c, white, smoothstep(w, -w, min(s1, s2) - 0.007));
          float rq = v * 46.0, rw = fwidth(rq), gap = abs(fract(rq) - 0.5) * 2.0;                 // horizontal ribbons with daylight between
          c *= 1.0 - mix(smoothstep(0.62, 0.95, gap), 0.22, smoothstep(0.3, 0.9, rw)) * 0.30;
          float rib = abs(fract(g + 0.5) - 0.5), ln = clamp((0.045 + gw * 0.5 - rib) / gw, 0.0, 1.0) * min(1.0, 0.12 / gw + 0.12);
          c = mix(c, vec3(0.52, 0.36, 0.10), ln * 0.75); c = mix(c, vec3(0.6, 0.42, 0.1), smoothstep(0.085, 0.07, v));
          diffuseColor.rgb = c; cloth = c; }`)
      // nylon glows when the sun is behind it
      .replace('#include <emissivemap_fragment>', '{ vec3 nw = normalize(vNW) * (gl_FrontFacing ? 1.0 : -1.0); totalEmissiveRadiance = cloth * sqrt(cloth) * uSunCol * 0.20 * max(0.0, -dot(nw, uSun)); }');
  };
  cm.customProgramCacheKey = () => 'orbiter-chute-1';
  applyAtmosphere(cm);
  const canopy = new THREE.Mesh(cg, cm);

  // --- lines: hairlines wide enough to survive as a pixel, faded instead of thickened
  const nl = T.gores, sides = [], lp = [], li = [];
  const strip = (kind, k, steps) => { const base = lp.length / 3; for (let i = 0; i <= steps; i++) for (const q of [-1, 1]) { lp.push(k, i / steps, kind); sides.push(q); } for (let i = 0; i < steps; i++) { const a = base + i * 2; li.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } };
  for (let i = 0; i < nl; i++) strip(0, i / nl, 2); strip(1, 0, 10); strip(2, 0, 3);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 3)); lg.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(sides), 1)); lg.setIndex(li);
  lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 20);
  const lm = new THREE.ShaderMaterial({
    name: 'chute-lines', uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute float aSide; uniform float uPx; uniform vec3 uRiserFrom; varying float vA; varying vec3 vCol; ${SHAPE_GLSL}
      vec3 at(float k, float t, float kind) {
        if (kind < 0.5) { vec3 e = chuteShape(k, 1.0); return e * t; }
        if (kind < 1.5) { vec3 p = uRiserFrom * (1.0 - t); p.y -= (0.10 + uSlack * 2.0) * sin(t * 3.14159); return p; }
        return vec3(0.0, 0.0, -1.6 * (1.0 - t));
      }
      void main() {
        float k = position.x, t = position.y, kind = position.z; vec3 a = at(k, t, kind), b = at(k, t + 0.02, kind);
        vec4 m = modelViewMatrix * vec4(a, 1.0), n = modelViewMatrix * vec4(b, 1.0);
        vec3 d = n.xyz - m.xyz; vec2 s = normalize(vec2(-d.y, d.x) + 1e-6);
        float want = kind < 0.5 ? 0.014 : kind < 1.5 ? 0.035 : 0.10 * (0.35 + t), px = max(-m.z, 0.1) * uPx, w = max(want, px * 0.75);
        vA = clamp(want / (px * 0.75), 0.0, 1.0); vA = kind < 0.5 ? max(0.11, sqrt(vA)) : max(0.7, vA);
        vCol = kind < 0.5 ? vec3(0.62, 0.50, 0.26) : kind < 1.5 ? vec3(0.60, 0.52, 0.36) : vec3(0.62, 0.40, 0.09);
        m.xy += s * aSide * w; gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSun, uSunCol; varying float vA; varying vec3 vCol;
      void main() { gl_FragColor = vec4(vCol * (uSunCol * 0.17 + 0.10), vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const lines = new THREE.Mesh(lg, lm); lines.renderOrder = 10; // over the clouds, see world/clouds.js
  // --- its shadow: an ellipsoid of thin cloth in the way of the sun, tested per pixel on one quad on the ground
  const su = { uC: { value: new THREE.Vector3() }, uD: { value: new THREE.Vector4(0, 0, 1, 4) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uAxis: { value: new THREE.Vector4(1, 0, 10, 10) }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uAmount: { value: 0 }, ...atmosphereUniforms };
  const sg = new THREE.PlaneGeometry(2, 2), sm = new THREE.ShaderMaterial({
    name: 'chute-shadow', uniforms: su, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'uniform vec4 uAxis; varying vec3 vW; void main() { vec2 a = uAxis.xy, p = a * position.x * uAxis.z + vec2(-a.y, a.x) * position.y * uAxis.w; vec4 w = modelMatrix * vec4(p.x, 0.0, p.y, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      uniform vec3 uC, uSun, uTint; uniform vec4 uD; uniform float uAmount; varying vec3 vW; ${ATMOSPHERE_GLSL}
      vec3 sq(vec3 v) { float a = dot(v, uD.xyz); return (v - uD.xyz * a) / uD.w + uD.xyz * a / 2.3; }        // canopy: uD.w wide, 2.3 deep along its axis
      void main() {
        vec3 o = sq(vW - uC), l = sq(uSun); float b = dot(o, l), d = sqrt(max(dot(o, o) - b * b / dot(l, l), 0.0));
        float k = smoothstep(1.06, 0.94, d) * (0.62 + 0.30 * smoothstep(0.62, 0.95, d)) * uAmount * dot(atmTransmit(vW), vec3(0.3333)); // the skirt is seen edge-on and darker
        gl_FragColor = vec4(pow(mix(vec3(1.0), uTint, k), vec3(0.62)), 1.0);
      }`,
  });
  const shade = new THREE.Mesh(sg, sm); shade.renderOrder = 0.5; shade.frustumCulled = false; shade.name = 'chute-shadow';

  const root = new THREE.Group(); root.name = 'drag-chute'; root.add(canopy, lines, shade); root.visible = false;
  for (const o of [root, canopy, lines, shade]) { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; }
  lines.onBeforeRender = (r, s, cam) => { r.getDrawingBufferSize(_v2); u.uPx.value = 2 * Math.tan((cam.fov || 50) * Math.PI / 360) / Math.max(1, Math.min(_v2.y, r.getCurrentViewport(_v4).w)); };

  const dir = new THREE.Vector3(0, 0, 1), want = new THREE.Vector3(), knot = new THREE.Vector3(), vel = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), m = new THREE.Matrix4();
  let live = false, age = 0, gone = -1, time = 0, fresh = true, spinT = 0;

  function place(att, squash, groundY) {
    // frame: z = dir, y as close to world up as possible
    X.set(dir.z, 0, -dir.x); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(dir, X);
    const pay = u.uPay.value, e = m.elements, k = Math.max(0.05, pay);
    // y world-squash flattens the fallen canopy on the ground
    e[0] = X.x * k; e[1] = X.y * k * squash; e[2] = X.z * k; e[3] = 0; e[4] = Y.x * k; e[5] = Y.y * k * squash; e[6] = Y.z * k; e[7] = 0; e[8] = dir.x * k; e[9] = dir.y * k * squash; e[10] = dir.z * k; e[11] = 0;
    e[12] = knot.x; e[13] = knot.y; e[14] = knot.z; e[15] = 1;
    if (att) { X.subVectors(att, knot); const kk = 1 / k; const q = u.uRiserFrom.value; const ex = m.elements; q.set((X.x * ex[0] + X.y * ex[1] + X.z * ex[2]) * kk * kk, (X.x * ex[4] + X.y * ex[5] + X.z * ex[6]) * kk * kk, (X.x * ex[8] + X.y * ex[9] + X.z * ex[10]) * kk * kk); }
    root.matrixWorld.copy(m); canopy.matrixWorld.copy(m); lines.matrixWorld.copy(m);
  }

  function castShadow(groundY, sun, tint, sunLeft) {
    const r = T.radius * Math.max(0.12, u.uFill.value) * u.uPay.value, on = sunLeft > 0.02 && u.uSlack.value < 0.9;
    shade.visible = on; if (!on) return;
    const c = su.uC.value.copy(knot).addScaledVector(dir, (T.lines + 1.8) * u.uPay.value), hl = Math.hypot(sun.x, sun.z) || 1e-6, t = Math.max(0, c.y - groundY) / sun.y;
    su.uSun.value.copy(sun); su.uD.value.set(dir.x, dir.y, dir.z, r); su.uAxis.value.set(sun.x / hl, sun.z / hl, (r + 1) * Math.min(18, 1 + hl / sun.y), r + 1.5);
    su.uTint.value.copy(tint); su.uAmount.value = sunLeft * (1 - u.uSlack.value);
    const e = shade.matrixWorld.elements; e[12] = c.x - sun.x * t; e[13] = groundY + 0.03; e[14] = c.z - sun.z * t;
  }

  return {
    root,
    get active() { return root.visible; },
    reset() { live = false; gone = -1; age = 0; fresh = true; root.visible = false; u.uFill.value = 0; u.uSlack.value = 0; },
    /** attach: world position of the riser fitting. air: air-relative velocity. gv: ground velocity. fill: state.chutePos. shadow: the orbiter's own, see orbiter-shadow. */
    update(deployed, jettisoned, fill, attach, air, gv, groundY, dt, env, sun, shadow) {
      if (!deployed && !(jettisoned && (live || gone >= 0))) { if (live || gone >= 0) this.reset(); return; }
      time += dt; u.uTime.value = time % 1000;
      if (env?.lightColor) u.uSunCol.value.copy(env.lightColor); u.uSun.value.copy(sun);
      if (deployed) {
        if (!live) { live = true; gone = -1; age = fill > 0.2 ? 10 : 0; fresh = true; u.uFill.value = fill; }
        age += dt; root.visible = true; u.uSlack.value = 0;
        const sp = air.length(), pay = Math.min(1, age / T.payout), q = Math.min(1, sp / 45);
        want.copy(air).multiplyScalar(-1 / Math.max(sp, 1)); if (sp < 1) want.set(0, 0, 1);
        spinT += dt * (0.4 + 0.6 * q);
        const w = 0.030 + 0.05 * (1 - Math.min(1, fill)); // reefed canopies wander more
        want.x += w * Math.sin(spinT * 2.3) + 0.4 * w * Math.sin(spinT * 5.1); want.y += w * 0.8 * Math.sin(spinT * 1.9 + 1.3) - 0.10 * (1 - q) + 0.012; want.normalize();
        if (fresh) { dir.copy(want); fresh = false; } else dir.lerp(want, 1 - Math.exp(-dt / T.swayTau)).normalize();
        u.uPay.value = pay * (2 - pay); u.uFill.value += (Math.max(fill, 0) - u.uFill.value) * Math.min(1, dt * 12);
        knot.copy(attach).addScaledVector(dir, T.riser * u.uPay.value); place(attach, 1, groundY); vel.copy(gv);
      } else {
        if (gone < 0) { gone = 0; live = false; }
        gone += dt; const k = Math.min(1, gone / T.fallTime);
        if (gone > T.lieTime) { this.reset(); return; }
        vel.multiplyScalar(Math.exp(-dt / 0.55)); knot.addScaledVector(vel, dt);
        const rest = groundY + 0.12; knot.y += (rest - knot.y) * Math.min(1, dt * (0.4 + 5 * k * k));
        u.uFill.value += ((0.30 - 0.08 * k) - u.uFill.value) * Math.min(1, dt * 2.2); u.uSlack.value = Math.min(1, k * 1.2);
        dir.y *= Math.exp(-dt * 2); dir.normalize(); if (k >= 1) time -= dt; // lies still
        place(null, 1 - 0.90 * k * k, groundY); u.uRiserFrom.value.set(0.4, 0, -T.riser * (1 - 0.35 * k));
      }
      castShadow(groundY, shadow.sun, shadow.tint, shadow.sunLeft);
    },
    dispose() { cg.dispose(); cm.dispose(); lg.dispose(); lm.dispose(); sg.dispose(); sm.dispose(); },
  };
}
const _v2 = new THREE.Vector2(), _v4 = new THREE.Vector4();

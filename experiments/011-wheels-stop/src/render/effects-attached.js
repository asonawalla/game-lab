// Condensation that belongs to the vehicle: the vapour collar as she slips through Mach 1, sheets over the wings in a hard pull in
// humid air, and the thin ropes of the wing tip vortices. The collar and sheets share one mesh (one draw call), both ropes another.
import * as THREE from 'three';
import { REF, wingLE, wingTE, wingH } from './orbiter-shape.js';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../world/atmosphere.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LIGHT = /* glsl */`uniform vec3 uSunC, uSkyC, uGndC, uFloodC, uSunV; vec3 vapour(vec3 view) { float mu = max(dot(view, uSunV), 0.0); return ((uSunC * (0.42 + 1.3 * mu * mu * mu * mu) + uFloodC) + uSkyC * 0.62 + uGndC * 0.45) * 0.31831; }`;

/** Collar + wing sheets, in the orbiter's body frame. */
export function createBodyVapour(fx) {
  const pos = [], nor = [], par = [], idx = [];
  // two nested collars, flaring aft: kind 0. par = (along 0..1, around, kind, shell)
  const shell = (z0, z1, r0, r1, cy, k) => { const R = 10, S = 40, o = pos.length / 3; for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) { const t = j / R, a = i / S * Math.PI * 2, r = r0 + (r1 - r0) * Math.pow(t, 0.62), sq = 0.80; pos.push(Math.cos(a) * r, cy + Math.sin(a) * r * sq, z0 + (z1 - z0) * t); nor.push(Math.cos(a), Math.sin(a), 0.55); par.push(t, i / S, 0, k); } for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const q = o + j * (S + 1) + i; idx.push(q, q + 1, q + S + 2, q, q + S + 2, q + S + 1); } };
  shell(-6.5, 2.2, 2.9, 10.5, 5.4, 0); shell(3.0, 9.0, 3.6, 12.8, 5.0, 1);
  // sheets above each wing, from the glove to the tip, trailing off behind the elevons: kind 1
  for (const s of [-1, 1]) for (const lift of [0.35, 1.0, 1.8]) {
    const o = pos.length / 3, L = 14, B = 9;
    for (let j = 0; j <= L; j++) for (let i = 0; i <= B; i++) { // follows the real upper skin, then streams off the trailing edge
      const y = 3.3 + i / B * 8.4, t = j / L, le = wingLE(y) + 0.4, te = wingTE(y), at = le + (te + 3.6 - le) * t, on = Math.min(at, te), off = Math.max(0, at - te);
      pos.push(s * y, wingH(y, on, true) + REF.h + lift * Math.sin(Math.min(1, t * 1.9) * 1.57) + 0.05 + off * 0.10, at - REF.s); nor.push(0, 1, 0); par.push(t, i / B, 1, lift);
    }
    for (let j = 0; j < L; j++) for (let i = 0; i < B; i++) { const q = o + j * (B + 1) + i; idx.push(q, q + 1, q + B + 2, q, q + B + 2, q + B + 1); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('par', new THREE.Float32BufferAttribute(par, 4)); geo.setIndex(idx);
  const u = { ...atmosphereUniforms, ...fx, uShock: { value: 0 }, uShockZ: { value: 0 }, uWing: { value: new THREE.Vector2() } };
  const mat = new THREE.ShaderMaterial({
    name: 'effects-body-vapour', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: u,
    vertexShader: /* glsl */`attribute vec4 par; uniform float uShockZ, uShock; varying vec4 vPar; varying vec3 vW, vN; void main() { vec3 p = position; if (par.z < 0.5) { p.z += uShockZ; float k = 0.82 + 0.18 * uShock; p.x *= k; p.y = 5.2 + (p.y - 5.2) * k; } vPar = par; vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: ATMOSPHERE_GLSL + LIGHT + /* glsl */`
      uniform sampler2D uPuff; uniform float uShock, uTime; uniform vec2 uWing; varying vec4 vPar; varying vec3 vW, vN;
      void main() {
        vec3 view = normalize(vW - cameraPosition); float a; bool collar = vPar.z < 0.5;
        vec2 q = collar ? vec2(vPar.y * 5.0, vPar.x * 0.9 - uTime * 1.9) : vec2(vPar.y * 1.6 + vPar.w, vPar.x * 1.1 - uTime * 2.6);
        float n1 = texture2D(uPuff, q).r, n2 = texture2D(uPuff, collar ? q * vec2(3.0, 2.3) + 0.4 : q * 2.7).g;   // before the branch: inside it their level of detail would be undefined
        if (collar) {                                                                         // shock collar: dense at its front edge, tattered at the rim
          float n = n1 * 0.6 + n2 * 0.4, edge = pow(1.0 - abs(dot(normalize(vN), view)), 1.4), body = smoothstep(0.0, 0.08, vPar.x) * (1.0 - smoothstep(0.25, 1.0, vPar.x + (n - 0.5) * 0.5));
          a = uShock * body * (0.58 + 0.42 * edge) * (0.35 + 1.15 * n) * (vPar.w < 0.5 ? 1.0 : 0.8);
        } else {
          float side = uWing.x, n = n1 * 0.55 + n2 * 0.45;
          float shape = smoothstep(0.0, 0.16, vPar.x) * (1.0 - smoothstep(0.35, 1.0, vPar.x)) * smoothstep(0.0, 0.12, vPar.y) * (1.0 - smoothstep(0.72, 1.0, vPar.y));
          a = side * shape * smoothstep(0.62 - 0.40 * side, 0.95, n + 0.25 * shape) * (0.95 - 0.22 * vPar.w) * smoothstep(0.03, 0.30, abs(dot(normalize(vN), view)));      // seen edge-on a sheet is only a line; the puffs carry it then
        }
        if (a < 0.003) discard; a = min(a, 0.9); gl_FragColor = vec4(atmApply(vapour(view), vW), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb *= a;
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 11.5; mesh.visible = false; mesh.name = 'effects-body-vapour'; const o = mesh.matrix;
  return {
    mesh,
    /** shock and wing 0..1; z shifts the collar aft as she slows. */
    update(pos, quat, shock, wing, z) { const on = shock > 0.004 || wing > 0.01; mesh.visible = on; if (!on) return; u.uShock.value = shock; u.uShockZ.value = z; u.uWing.value.x = wing; o.compose(pos, quat, ONE); mesh.matrixWorldNeedsUpdate = true; },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
const ONE = new THREE.Vector3(1, 1, 1);

/** Two ropes of vapour hanging behind the wing tips. Samples are laid in the world and drift with the wind. */
export function createTipTrails(fx, samples = 44) {
  const N = samples, P = new Float32Array(N * 2 * 3), A = new Float32Array(N * 2), vert = N * 2 * 2, pos = new Float32Array(vert * 3), tan = new Float32Array(vert * 3), par = new Float32Array(vert * 3), idx = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < N - 1; i++) { const q = (k * N + i) * 2; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
  const geo = new THREE.BufferGeometry(), bp = new THREE.BufferAttribute(pos, 3), bt = new THREE.BufferAttribute(tan, 3), ba = new THREE.BufferAttribute(par, 3); for (const b of [bp, bt, ba]) b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', bp); geo.setAttribute('tangent', bt); geo.setAttribute('par', ba); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    name: 'effects-tip-trails', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...atmosphereUniforms, ...fx },
    vertexShader: /* glsl */`attribute vec3 tangent, par; varying vec3 vW; varying vec2 vS; varying float vA; void main() { vec3 v = position - cameraPosition; float d = length(v), t = abs(par.x) - 1.0, w = max(0.05 + 0.42 * sqrt(t), d * 0.0008); vec3 s = normalize(cross(tangent, v) + 1e-5); vW = position + s * w * sign(par.x); vS = vec2(sign(par.x), t); vA = par.y * min(1.0, (0.05 + 0.42 * sqrt(t)) / w); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: ATMOSPHERE_GLSL + LIGHT + /* glsl */`uniform sampler2D uPuff; uniform float uTime; varying vec3 vW; varying vec2 vS; varying float vA; void main() { float n = texture2D(uPuff, vec2(vS.x * 0.08, dot(vW, vec3(0.05)) )).r, e = 1.0 - vS.x * vS.x, a = vA * e * e * (0.55 + 0.7 * n); if (a < 0.003) discard; gl_FragColor = vec4(atmApply(vapour(normalize(vW - cameraPosition)), vW), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb *= a; }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 11; mesh.visible = false; mesh.name = 'effects-tip-trails'; let live = 0, acc = 0, filled = false;
  const put = (k, i, x, y, z, a) => { const q = k * N + i; P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z; A[q] = a; };
  return {
    mesh, clear() { filled = false; live = 0; A.fill(0); mesh.visible = false; },
    /** tips: world positions; strength 0..1; spacing in metres of flight. */
    update(tipL, tipR, strength, dist, dt, wx, wz) {
      if (strength < 0.01 && live <= 0) { mesh.visible = false; filled = false; return; } if (strength >= 0.01) live = 1.2; else live -= dt;
      if (!filled) { for (let i = 0; i < N; i++) { put(0, i, tipL.x, tipL.y, tipL.z, 0); put(1, i, tipR.x, tipR.y, tipR.z, 0); } filled = true; acc = 0; }
      acc += dist; const step = 2.6; let shift = Math.min(N - 1, Math.floor(acc / step)); acc -= shift * step;
      for (let k = 0; k < 2; k++) { const o = k * N, tip = k ? tipR : tipL; if (shift > 0) { P.copyWithin((o + shift) * 3, o * 3, (o + N - shift) * 3); A.copyWithin(o + shift, o, o + N - shift); const bx = P[(o + shift) * 3], by = P[(o + shift) * 3 + 1], bz = P[(o + shift) * 3 + 2]; for (let i = 1; i < shift; i++) { const t = i / shift; put(k, i, tip.x + (bx - tip.x) * t, tip.y + (by - tip.y) * t, tip.z + (bz - tip.z) * t, strength); } }
        put(k, 0, tip.x, tip.y, tip.z, strength); for (let i = 1; i < N; i++) { const q = (o + i) * 3; P[q] += wx * dt; P[q + 1] -= 0.9 * dt; P[q + 2] += wz * dt; } }
      let any = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const q = k * N + i, a = Math.max(k * N, q - 1), b = Math.min(k * N + N - 1, q + 1), t = i / (N - 1), fade = A[q] * (1 - t) * (1 - t) * Math.min(1, i / 1.5 + 0.25); any = Math.max(any, fade);
        for (let s = 0; s < 2; s++) { const v = q * 2 + s; for (let c = 0; c < 3; c++) { pos[v * 3 + c] = P[q * 3 + c]; tan[v * 3 + c] = P[a * 3 + c] - P[b * 3 + c]; } par[v * 3] = (s ? 1 : -1) * (1 + t); par[v * 3 + 1] = fade; } }
      mesh.visible = any > 0.01; if (mesh.visible) { bp.needsUpdate = bt.needsUpdate = ba.needsUpdate = true; }
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

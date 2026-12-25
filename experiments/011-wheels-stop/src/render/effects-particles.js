// One pool of soft particles for smoke, dust, spray, steam and sparks: one buffer, one material, one draw call.
// Simulated on the CPU in flat arrays (a few hundred at most), sorted far to near with a counting sort, uploaded as one range.
// No allocation after construction. Overdraw is bounded: when the billboards would cover more than `cover` screens, some are thinned
// out, and none may grow so near the camera that it becomes a grey wall.
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../world/atmosphere.js';

const STRIDE = 12, BUCKETS = 64;
let puff = null, users = 0;
/** 128 x 128 tile: r billows, g the same field shifted and finer (for erosion). */
function puffTexture() {
  if (puff) return puff; const n = 128, d = new Uint8Array(n * n * 4); let s = 4711; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const layer = (c) => { const v = new Float32Array(c * c); for (let i = 0; i < v.length; i++) v[i] = r(); return (x, y) => { const fx = x / n * c, fy = y / n * c, ix = Math.floor(fx), iy = Math.floor(fy), a = fx - ix, b = fy - iy, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), at = (i, j) => v[(j % c) * c + i % c]; return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w; }; };
  const L = [4, 8, 16, 32].map(layer), M = [7, 14, 28, 56].map(layer), fbm = (a, x, y) => { let t = 0, k = 0.5; for (const l of a) { t += k * Math.abs(l(x, y) * 2 - 1); k *= 0.55; } return 1 - Math.min(1, t * 1.25); }; // ridged the other way: round lumps with dark creases
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; d[o] = 255 * fbm(L, x, y); d[o + 1] = 255 * fbm(M, x, y); d[o + 3] = 255; }
  puff = new THREE.DataTexture(d, n, n); puff.wrapS = puff.wrapT = THREE.RepeatWrapping; puff.minFilter = THREE.LinearMipmapLinearFilter; puff.magFilter = THREE.LinearFilter; puff.generateMipmaps = true; puff.needsUpdate = true; puff.name = 'effects-puff'; return puff;
}
export const acquirePuff = () => { users++; return puffTexture(); };
export function releasePuff() { if (--users <= 0) { users = 0; puff?.dispose(); puff = null; } }

/** Shared by everything in this family: light of the moment. */
export function createFxUniforms() {
  return { uSunV: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Vector3(3, 3, 3) }, uSkyC: { value: new THREE.Vector3(0.6, 0.8, 1) }, uGndC: { value: new THREE.Vector3(0.3, 0.3, 0.3) }, uFloodC: { value: new THREE.Vector3() }, uGroundY: { value: 0 }, uTime: { value: 0 }, uPuff: { value: null } };
}

// style: how a particle moves and looks. [drag time constant s, gravity m/s2 (+ down), wind share, turbulence m/s, opacity in s, erosion]
export const STYLE = { SMOKE: 0, DUST: 1, SPRAY: 2, STEAM: 3, SPARK: 4, CLOD: 5 };
const MOVE = [ // tau, gravity, wind, wander, fade-in, streak
  [0.34, -0.55, 0.9, 0.7, 0.05, 0], [0.85, -0.10, 0.85, 0.55, 0.35, 0], [0.85, 7.5, 0.4, 0.3, 0.04, 0], [0.45, -1.1, 0.95, 0.5, 0.10, 0], [2.4, 9.8, 0.15, 0, 0.0, 1], [2.2, 9.8, 0.1, 0, 0.0, 1],
];

export function createParticles(fx, { max = 600, cover = 3 } = {}) {
  const f = () => new Float32Array(max), px = f(), py = f(), pz = f(), vx = f(), vy = f(), vz = f(), age = f(), life = f(), s0 = f(), s1 = f(), al = f(), rot = f(), spin = f(), cr = f(), cg = f(), cb = f(), sd = f(), depth = f(), style = new Uint8Array(max);
  const order = new Uint16Array(max), bucket = new Uint8Array(max), count = new Uint16Array(BUCKETS + 1), data = new Float32Array(max * STRIDE);
  let alive = 0, limit = max, thin = 1, seq = 0, rnd = 1234567; const rand = () => { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff; };

  const buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1); buf.setUsage(THREE.DynamicDrawUsage); const range = { start: 0, count: 0 };
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute('iCol', new THREE.InterleavedBufferAttribute(buf, 4, 4)); geo.setAttribute('iAux', new THREE.InterleavedBufferAttribute(buf, 4, 8)); geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    name: 'effects-particles', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...atmosphereUniforms, ...fx },
    vertexShader: ATMOSPHERE_GLSL + /* glsl */`
      attribute vec4 iPos, iCol, iAux; uniform vec3 uSunV, uSunC, uSkyC, uGndC, uFloodC; uniform float uGroundY;
      varying vec2 vQ; varying vec4 vC; varying vec3 vT, vS, vLit, vAmb, vR; varying vec4 vN;
      void main() {
        vec2 q = position.xy; float size = iPos.w; vec3 w = iPos.xyz, toCam = cameraPosition - w; float dist = length(toCam); toCam /= max(dist, 1e-3);
        vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        bool streak = iAux.w > 0.5;
        if (streak) { vec3 a = iAux.xyz; float l = max(length(a), 1e-4); vec3 d = a / l, s = normalize(cross(d, toCam) + 1e-5); size = max(size, dist * 0.0009); w += s * q.x * size + d * q.y * (size + l * 0.5); vR = vec3(0.0); }
        else { float c = cos(iAux.x), s = sin(iAux.x); w += (R * q.x + U * q.y) * size; vR = vec3(c, s, 0.0); }
        vQ = q; vC = iCol; vN = vec4(iAux.yz, streak ? 1.0 : 0.0, (w.y - uGroundY) / max(size, 0.05));
        float mu = max(-dot(toCam, normalize(uSunV * mat3(viewMatrix))), 0.0);                    // looking into the light?
        float glow = 0.55 + 1.9 * pow(mu, 5.0);
        vLit = uSunC * glow * 0.31831; vAmb = (uSkyC * 0.62 + uGndC * 0.48 + uFloodC * 0.75) * 0.31831;    // the xenon banks stand behind the viewer, more or less: no shading worth computing
        vT = atmTransmit(iPos.xyz); vS = atmSky(-toCam, cameraPosition.y) * (1.0 - vT);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uPuff; uniform vec3 uSunV; varying vec2 vQ; varying vec4 vC; varying vec3 vT, vS, vLit, vAmb, vR; varying vec4 vN;
      void main() {
        float r2 = dot(vQ, vQ), a; vec3 col; if (vN.z < 0.5 && r2 > 1.0) discard;
        vec2 q = vec2(vQ.x * vR.x - vQ.y * vR.y, vQ.x * vR.y + vQ.y * vR.x); float seed = vN.x, old = vN.y;
        vec2 n = texture2D(uPuff, q * 0.33 + vec2(seed, seed * 1.7)).rg, n2 = texture2D(uPuff, q * 0.74 - vec2(seed * 2.3, old * 0.10)).rg;   // out here, where every pixel comes by: lookups inside a branch have no defined level of detail (a streak has vR = 0 and reads one texel)
        if (vN.z > 0.5) { a = (1.0 - smoothstep(0.0, 1.0, abs(vQ.x))) * (1.0 - smoothstep(0.55, 1.0, abs(vQ.y))); if (vC.a < 0.0) { gl_FragColor = vec4(vC.rgb * a * -vC.a * vT, 0.0); } else { a *= vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * (vLit * 0.6 + vAmb) * vT + vS, a); } }
        else {
          float body = 1.0 - r2, lump = n.r * 0.62 + n2.g * 0.38;
          float d = body * (0.35 + 1.15 * lump) - old * 0.42;                                     // eats itself away from the thin parts as it ages
          a = smoothstep(0.02, 0.62 + 0.25 * old, d) * vC.a * smoothstep(0.0, 0.75, vN.w);
          vec3 N = normalize(vec3(vQ + (n - 0.5) * 0.9, 0.75 * sqrt(max(body, 0.0)) + 0.12)); float nl = dot(N, uSunV);
          float lit = clamp(nl * 0.5 + 0.5, 0.0, 1.0); lit = lit * lit * (1.25 - 0.55 * a) + 0.10;
          col = vC.rgb * (vLit * lit * 1.35 + vAmb * (0.70 + 0.30 * lump)); col = col * vT + vS;
          if (a < 0.003) discard; gl_FragColor = vec4(col, a);                                    // exactly 0 would mean additive below
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if (gl_FragColor.a > 0.0) gl_FragColor.rgb *= gl_FragColor.a;                             // premultiply in display space; alpha 0 stays additive
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 12; mesh.visible = false; mesh.name = 'effects-particles';

  function kill(i) { const j = --alive; if (i === j) return; px[i] = px[j]; py[i] = py[j]; pz[i] = pz[j]; vx[i] = vx[j]; vy[i] = vy[j]; vz[i] = vz[j]; age[i] = age[j]; life[i] = life[j]; s0[i] = s0[j]; s1[i] = s1[j]; al[i] = al[j]; rot[i] = rot[j]; spin[i] = spin[j]; cr[i] = cr[j]; cg[i] = cg[j]; cb[i] = cb[j]; sd[i] = sd[j]; style[i] = style[j]; }

  return {
    mesh, rand, get alive() { return alive; }, get max() { return limit; }, coverage: 0,
    setLimits(m, c) { limit = Math.min(max, m); cover = c; while (alive > limit) kill(alive - 1); },
    /** style, position, velocity, size at birth and at death (radius, m), life s, opacity, colour (linear albedo; radiance for sparks). When full, the oldest-looking gives way. */
    spawn(st, x, y, z, ux, uy, uz, a0, a1, lf, alpha, r, g, b) {
      let i = alive; if (i >= limit) { i = (rand() * alive) | 0; const k = (rand() * alive) | 0; if (age[k] / life[k] > age[i] / life[i]) i = k; if (limit === 0) return -1; } else alive++;
      px[i] = x; py[i] = y; pz[i] = z; vx[i] = ux; vy[i] = uy; vz[i] = uz; age[i] = 0; life[i] = lf; s0[i] = a0; s1[i] = a1; al[i] = alpha; rot[i] = rand() * 6.283; spin[i] = (rand() - 0.5) * (st === 1 ? 0.12 : 0.9); cr[i] = r; cg[i] = g; cb[i] = b; sd[i] = seq = (seq + 0.6180339887) % 1; style[i] = st; return i; // golden ratio steps: whatever share is thinned out, the rest stays evenly spaced
    },
    clear() { alive = 0; geo.instanceCount = 0; mesh.visible = false; thin = 1; },
    /** Move everything by dt. wind in m/s, groundY the height of the ground. */
    step(dt, wx, wz, groundY, t) {
      for (let i = 0; i < alive; i++) {
        const a = (age[i] += dt); if (a >= life[i]) { kill(i--); continue; } const m = MOVE[style[i]], k = Math.exp(-dt / m[0]), w = m[2], q = sd[i] * 40;
        const tx = wx * w + m[3] * Math.sin(t * 0.7 + q), tz = wz * w + m[3] * Math.cos(t * 0.6 + q * 1.3); vx[i] = tx + (vx[i] - tx) * k; vz[i] = tz + (vz[i] - tz) * k; vy[i] = (m[5] ? vy[i] * Math.exp(-dt / 3) : vy[i] * k) - m[1] * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt; rot[i] += spin[i] * dt;
        const lo = groundY + (m[5] ? 0.03 : 0.10 * s0[i]); if (py[i] < lo) { py[i] = lo; if (m[5]) { vy[i] = -vy[i] * 0.42; vx[i] *= 0.75; vz[i] *= 0.75; } else if (vy[i] < 0) vy[i] = 0; }
      }
    },
    /** Fill the instance buffer for this camera. */
    write(cam) {
      if (alive === 0) { if (mesh.visible) { mesh.visible = false; geo.instanceCount = 0; } this.coverage = 0; return; }
      const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx0 = -e[8], fy0 = -e[9], fz0 = -e[10], P = cam.projectionMatrix.elements, kx = P[0], ky = P[5]; let n = 0, near = 1e9, far = 0, area = 0; count.fill(0);
      for (let i = 0; i < alive; i++) { const x = px[i] - cx, y = py[i] - cy, z = pz[i] - cz, r = Math.max(s0[i], s1[i]) + 1; let d = x * fx0 + y * fy0 + z * fz0;
        if (Math.abs(x * e[0] + y * e[1] + z * e[2]) - r * 1.3 > d / kx || Math.abs(x * e[4] + y * e[5] + z * e[6]) - r * 1.3 > d / ky) d = 0; // out of the picture: must not count as overdraw
        depth[i] = d; if (d < 0.6) continue; if (d < near) near = d; if (d > far) far = d; }
      const ln = Math.log(Math.max(near, 0.6)), kb = (BUCKETS - 1) / Math.max(1e-3, Math.log(Math.max(far, near * 1.01)) - ln);
      for (let i = 0; i < alive; i++) { if (depth[i] < 0.6) { bucket[i] = 255; continue; } const b = BUCKETS - 1 - ((Math.log(depth[i]) - ln) * kb | 0); bucket[i] = b; count[b + 1]++; n++; }
      for (let b = 0; b < BUCKETS; b++) count[b + 1] += count[b]; for (let i = 0; i < alive; i++) if (bucket[i] !== 255) order[count[bucket[i]]++] = i;
      let o = 0;
      for (let j = 0; j < n; j++) {
        const i = order[j], st = style[i], m = MOVE[st], u = age[i] / life[i], grow = st === 1 ? Math.pow(u, 0.42) : Math.pow(u, 0.6), size = m[5] ? s0[i] : s0[i] + (s1[i] - s0[i]) * grow, d = depth[i]; let a = al[i];
        if (m[5]) { a *= u < 0.6 ? 1 : (1 - u) / 0.4; } else {
          a *= Math.min(1, age[i] / Math.max(m[4], 1e-3)) * (st === 1 ? 1 - Math.pow(u, 1.4) : 1 - u); const nearFade = (d - 0.6 * size) / (1.8 * size); if (nearFade < 1) a *= Math.max(0, nearFade);
          if (a < 0.012) continue; const c = Math.min(1, size * kx / d) * Math.min(1, size * ky / d); if (thin < 1 && c > 0.004) { if (sd[i] > thin) continue; a = Math.min(0.85, a / Math.sqrt(thin)); } area += c * 0.785;
        }
        data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i]; data[o + 3] = size; data[o + 4] = cr[i]; data[o + 5] = cg[i]; data[o + 6] = cb[i]; data[o + 7] = st === 4 ? -a : a;
        if (m[5]) { const s = st === 4 ? 0.034 : 0.006; data[o + 8] = vx[i] * s; data[o + 9] = vy[i] * s; data[o + 10] = vz[i] * s; data[o + 11] = 1; } else { data[o + 8] = rot[i]; data[o + 9] = sd[i]; data[o + 10] = u; data[o + 11] = 0; }
        o += STRIDE;
      }
      this.coverage = area; const want = thin * Math.min(1.25, cover / Math.max(area, 1e-3)); thin += (Math.max(0.2, Math.min(1, want)) - thin) * 0.25;
      geo.instanceCount = o / STRIDE; mesh.visible = o > 0; if (o > 0) { range.count = o; buf.updateRanges.length = 0; buf.updateRanges.push(range); buf.needsUpdate = true; }
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

// On the ground: rubber laid down at touchdown (one pooled strip), and the shimmer of hot concrete far ahead that mirrors the sky.
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, atmosphereUniforms } from '../world/atmosphere.js';

export function createMarks(max = 160) {
  const pos = new Float32Array(max * 4 * 3), par = new Float32Array(max * 4 * 3), idx = []; for (let i = 0; i < max; i++) { const q = i * 4; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
  const geo = new THREE.BufferGeometry(), bp = new THREE.BufferAttribute(pos, 3), ba = new THREE.BufferAttribute(par, 3); geo.setAttribute('position', bp); geo.setAttribute('par', ba); geo.setIndex(idx); geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    name: 'effects-marks', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -24, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { ...atmosphereUniforms },
    vertexShader: 'attribute vec3 par; varying vec3 vPar, vW; void main() { vPar = par; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: ATMOSPHERE_GLSL + /* glsl */`varying vec3 vPar, vW; void main() { float x = abs(vPar.x), w = fwidth(x) + 0.03, twin = smoothstep(0.16 - w, 0.16 + w, x) * (1.0 - smoothstep(1.0 - 2.0 * w, 1.0, x));   // two tyres, a clean strip between them
      float a = vPar.y * twin * (0.82 + 0.18 * sin(vW.z * 0.21 + vPar.x * 2.0)) * dot(atmTransmit(vW), vec3(0.3333)); gl_FragColor = vec4(vec3(1.0 - a), 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 0.4; mesh.visible = false; mesh.name = 'effects-marks'; let n = 0, used = 0; const last = new Float32Array(12), on = [false, false, false];
  return {
    mesh, clear() { n = used = 0; on.fill(false); geo.setDrawRange(0, 0); mesh.visible = false; },
    /** track 0 left main, 1 right main, 2 nose; a = darkness. Call every frame; a <= 0 lifts the pen. half = half width, step = segment length, m. */
    lay(track, x, y, z, ux, uz, half, a, step = 1.5) {
      const o = track * 4; if (!(a > 0.01)) { on[track] = false; return; } if (!on[track]) { on[track] = true; last[o] = x; last[o + 1] = y; last[o + 2] = z; last[o + 3] = 0; return; }
      const dx = x - last[o], dz = z - last[o + 2]; if (dx * dx + dz * dz < step * step) return; const q = n * 4, l = Math.hypot(ux, uz) || 1, rx = -uz / l * half, rz = ux / l * half;
      const v = (i, X, Y, Z, s, k) => { const c = (q + i) * 3; pos[c] = X + rx * s; pos[c + 1] = Y; pos[c + 2] = Z + rz * s; par[c] = s; par[c + 1] = k; }; v(0, last[o], last[o + 1], last[o + 2], -1, last[o + 3]); v(1, last[o], last[o + 1], last[o + 2], 1, last[o + 3]); v(2, x, y, z, -1, a); v(3, x, y, z, 1, a);
      last[o] = x; last[o + 1] = y; last[o + 2] = z; last[o + 3] = a; n = (n + 1) % max; used = Math.min(max, used + 1); geo.setDrawRange(0, used * 6); mesh.visible = true; bp.needsUpdate = ba.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

/** The mirage starts this far from the camera (m), and never where the line of sight is steeper than about one degree: height times `steep`. */
const NEAR = { least: 245, steep: 55 }, COLS = 16, ROWS = 8;
/** The strip as seen from the camera: one half ahead, one behind, and between them a hole round the camera where there is nothing to see. x across, y -1 | 1 which half, z 0..1 from the hole to the end. */
function mirageStrip() {
  const pos = [], idx = [];
  for (const half of [-1, 1]) { const o = pos.length / 3; for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) { pos.push(i / COLS - 0.5, half, j / ROWS); if (i && j) { const k = o + j * (COLS + 1) + i; idx.push(k, k - 1, k - COLS - 2, k, k - COLS - 2, k - COLS - 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
/** Inferior mirage: under about half a degree of grazing angle hot ground reflects the sky, in wavering puddles that retreat as you come. */
export function createMirage(fx) {
  const geo = mirageStrip(), u = { ...atmosphereUniforms, ...fx, uHeat: { value: 0 }, uBox: { value: new THREE.Vector4(0, -2286, 90, 5200) } };
  const mat = new THREE.ShaderMaterial({
    name: 'effects-mirage', transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -16, uniforms: u,
    vertexShader: /* glsl */`uniform vec4 uBox; uniform float uGroundY; varying vec3 vW; varying vec2 vU;
      void main() { float x = uBox.x + position.x * uBox.z, y = uGroundY + 0.05, r = max(${NEAR.least}.0, ${NEAR.steep}.0 * (cameraPosition.y - y)), a = abs(x - cameraPosition.x) + uBox.z / ${COLS}.0;  // one column further out, so that straight edges stay inside the circle
        float near = uBox.y + 0.5 * uBox.w, far = uBox.y - 0.5 * uBox.w, z = clamp(cameraPosition.z + position.y * sqrt(max(r * r - a * a, 0.0)), far, near); z = mix(z, position.y < 0.0 ? far : near, position.z);
        vU = vec2(position.x + 0.5, 0.5 - (z - uBox.y) / uBox.w); vW = vec3(x, y, z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: ATMOSPHERE_GLSL + /* glsl */`uniform sampler2D uPuff; uniform float uTime, uHeat; varying vec3 vW; varying vec2 vU;
      void main() { vec3 v = vW - cameraPosition; float d = length(v); v /= d; float g = -v.y * 57.3;                                 // grazing angle, degrees
        vec2 q = vec2(vW.x * 0.004, log(d) * 2.6); float n = texture2D(uPuff, q + vec2(0.0, uTime * 0.05)).r * 0.6 + texture2D(uPuff, q * vec2(2.3, 3.1) - vec2(uTime * 0.03, uTime * 0.11)).g * 0.4;
        float edge = smoothstep(0.0, 0.06, vU.x) * (1.0 - smoothstep(0.94, 1.0, vU.x)) * smoothstep(0.0, 0.03, vU.y) * (1.0 - smoothstep(0.97, 1.0, vU.y));
        float a = uHeat * (1.0 - smoothstep(0.20, 0.78, g + (n - 0.5) * 0.5)) * edge * smoothstep(250.0, 700.0, d); if (a < 0.004) discard;
        gl_FragColor = vec4(atmApply(atmSky(normalize(vec3(v.x, 0.012 + 0.03 * n, v.z)), cameraPosition.y), vW), a * 0.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 0.45; mesh.visible = false; mesh.name = 'effects-mirage';
  return { mesh, setRunway(x, zMid, width, length) { u.uBox.value.set(x, zMid, width, length); }, update(heat, camY, groundY) { const h = heat * Math.max(0, 1 - Math.max(0, camY - groundY - 9) / 22); u.uHeat.value = h; mesh.visible = h > 0.02; }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}

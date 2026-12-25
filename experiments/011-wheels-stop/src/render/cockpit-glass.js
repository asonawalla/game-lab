// Everything transparent: the two plates of the HUD combiner (one draw call), and the smudges on the panes that only show when the sun
// (at night the moon) is close to the line of sight (one more, only then). Premultiplied output: rgb adds, alpha darkens what is behind.
import * as THREE from 'three';
import { WINDOWS } from './cockpit-layout.js';
import { COMBINER } from './cockpit-interior.js';
import { lightChunk } from './cockpit-shaders.js';

const GLASS = {
  halo: [[0.30, 14], [0.9, 90], [2.2, 700]],     // glare round the sun: strength and exponent of the cosine of the angle to it
  ahead: 0.30,                                   // cosine of the angle between the line of sight and the sun from which the glare reaches into a corner of the picture
  // What a pane adds or takes at most per unit of glare, and what of that nobody can see: ACES sends everything below 0.002 to exactly black, and a tenth of an 8-bit step
  adds: 0.0088, takes: 0.024, unseen: { add: 0.0018, take: 0.1 / 255 },
};
const glare = (s) => { let h = 0; for (let i = 0; i < 3; i++) h += GLASS.halo[i][0] * Math.pow(s, GLASS.halo[i][1]); return h; };
/** Cosine of the angle to the sun (or moon) from which its glare can be seen on a pane, for the brightest channel of its light. 2 = nowhere: it is below the horizon, not lit, or behind a closed deck. */
export function glareFrom(light, exposure = 1) {
  const add = GLASS.unseen.add / Math.max(1e-9, light * exposure * GLASS.adds); if (add >= glare(1)) return 2; const need = Math.min(add, GLASS.unseen.take / GLASS.takes);
  let a = 0, b = 1; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (glare(m) < need) a = m; else b = m; } return a;
}

const NX = 12, NY = 8; // tiles of a pane

export function createGlass(light, layout, { quality = 'high' } = {}) {
  const pos = [], uv = [], tile = [], idx = [], C = COMBINER, plate = new THREE.Vector4(), f4 = (x) => x.toFixed(4);
  const poly = (pts, uvs, t) => { const o = pos.length / 3; pts.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv.push(uvs[i][0], uvs[i][1]); tile.push(...t); }); for (let i = 2; i < pts.length; i++) idx.push(o, o + i - 1, o + i); };
  /** Corners of the two plates, across and up, for halves of this width and this upper edge. */
  const lower = ({ x: a }) => [[-a, 0], [a, 0], [a, C.h1], [-a, C.h1]], upper = ({ y: a, z: top }) => [[-a, C.h1], [a, C.h1], [a, top - C.cutH], [a - C.cut, top], [-a + C.cut, top], [-a, top - C.cutH]];
  plate.set(C.half, C.half2, C.top, 0); poly(lower(plate).map(([x, h]) => C.at(x, h)), lower(plate), [0, 0, 0, 0]); poly(upper(plate).map(([x, h]) => C.at(x, h, 0.004)), upper(plate), [0, 0, 0, 1]); const plates = idx.length, corners = pos.length / 3;
  // The panes come in tiles that know their middle and how far they reach from it, seen from the eye. Tiles too far from the sun to show anything are folded away before
  // they cost a pixel, on any hardware: a discard would come too late for some of it.
  for (const w of WINDOWS) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const q = w.outer2, at = (s, t) => [0, 1].map((k) => (q[0][k] * (1 - s) + q[1][k] * s) * (1 - t) + (q[3][k] * (1 - s) + q[2][k] * s) * t), c2 = [at(i / NX, j / NY), at((i + 1) / NX, j / NY), at((i + 1) / NX, (j + 1) / NY), at(i / NX, (j + 1) / NY)];
    const p3 = c2.map((p) => w.at(p, -w.depth * 0.9)), mid = w.at(at((i + 0.5) / NX, (j + 0.5) / NY), -w.depth * 0.9); poly(p3, c2, [mid.x, mid.y, mid.z, 1.3 * Math.max(...p3.map((p) => p.angleTo(mid)))]);   // some more, because the head moves
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('tile', new THREE.Float32BufferAttribute(tile, 4)); geo.setIndex(idx); geo.addGroup(0, plates, 0); geo.addGroup(plates, idx.length - plates, 1);
  const u = { ...light, uFrom: { value: 2 }, uPlate: { value: plate } }, blend = { uniforms: u, defines: quality === 'low' ? { LITE: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const head = lightChunk(layout) + /* glsl */`uniform float uFrom; in vec2 vU; in vec3 vP;
      float halo(float s) { return ${GLASS.halo.map(([k, n]) => `pow(s, ${n.toFixed(1)}) * ${k.toFixed(2)}`).join(' + ')}; }`, tail = /* glsl */`
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.a = a;
      }`;
  // LITE (low preset): one look into the texture for a pane, none for a plate, and an even tint instead of its sheen.
  const plateMat = new THREE.ShaderMaterial({
    name: 'cockpit-glass', ...blend,
    vertexShader: 'in vec4 tile; flat out int vK; out vec2 vU; out vec3 vP; void main() { vK = int(tile.w + 0.5); vU = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: head + /* glsl */`
      flat in int vK; uniform vec4 uPlate;                                                    // half widths of the lower and the upper plate, upper edge
      void main() {
        float half2 = vK == 0 ? uPlate.x : uPlate.y, top = uPlate.z - vU.y; vec2 k = vec2(half2 - abs(vU.x), top);  // distance to the edge
        float ed = vK == 0 ? min(k.x, ${f4(C.h1)} - vU.y) : min(top, min(k.x, dot(k, normalize(vec2(${f4(C.cutH)}, ${f4(C.cut)}))) - ${(C.cut * C.cutH / Math.hypot(C.cut, C.cutH)).toFixed(5)}));
        float aa = fwidth(ed), rim = smoothstep(0.0016 + aa, 0.0016 - aa * 0.3, ed), inner = (1.0 - smoothstep(0.0, 0.012, ed));
        #ifdef LITE
        float sheen = 0.8;
        #else
        float sheen = smoothstep(-0.35, 0.5, vU.x * 0.9 + vU.y * 1.7 - 0.25) * 0.5 + 0.5;
        #endif
        vec3 c = (uSky + uGround) * 0.5 * vec3(0.72, 1.0, 0.82) * (0.0022 * sheen + 0.0016 * inner + 0.018 * rim) + uGlow * (0.01 * inner + 0.10 * rim);
        if (uFrom < 1.0) {                                                                     // the same answer for all pixels, so there may be a lookup in here
          #ifdef LITE
          float f = 0.08;
          #else
          float f = texture(uDetail, vU * 2.3).a;
          #endif
          c += uSunCol * halo(max(dot(normalize(vP - cameraPosition), uSun), 0.0)) * (0.0012 + 0.004 * f);
        }
        float a = 0.035 + 0.025 * inner + 0.30 * rim;` + tail,
  });
  const paneMat = new THREE.ShaderMaterial({
    name: 'cockpit-panes', ...blend,
    vertexShader: /* glsl */`
      in vec4 tile; uniform vec3 uSun; uniform float uFrom; out vec2 vU; out vec3 vP;
      void main() {
        float reach = uFrom * cos(tile.w) - sqrt(1.0 - uFrom * uFrom) * sin(tile.w);            // cosine of both angles together
        vU = uv; vP = position; gl_Position = dot(normalize(tile.xyz - cameraPosition), uSun) < reach ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: head + /* glsl */`
      void main() {
        float h = halo(max(dot(normalize(vP - cameraPosition), uSun), 0.0)), w = texture(uDetail, vU * 1.7).a;
        #ifdef LITE
        float film = w * 0.75 + 0.02;
        #else
        float m = texture(uDetail, vU * 4.3 + 0.3).g, dust = smoothstep(0.74, 0.90, texture(uDetail, vU * 9.0).r);
        float film = w * 0.75 + smoothstep(0.55, 0.85, m) * 0.10 + dust * 0.35;
        #endif
        vec3 c = uSunCol * 0.333 * (h * (0.0035 + 0.019 * film)); float a = min(0.4, h * film * 0.02);` + tail,
  });
  const mesh = new THREE.Mesh(geo, [plateMat, paneMat]); mesh.name = 'cockpit-glass'; mesh.frustumCulled = false; mesh.renderOrder = 5; const f = new THREE.Vector3();
  return {
    mesh,
    /** The plates follow their frame (arrange() in cockpit-interior.js). */
    arrange(seat) {
      const at = geo.getAttribute('position'), st = geo.getAttribute('uv'); plate.set(C.half + (seat?.spread || 0), C.half2 + (seat?.spread || 0), C.top + (seat?.rise || 0), 0);
      [...lower(plate).map((p) => [p, 0]), ...upper(plate).map((p) => [p, 0.004])].forEach(([[x, h], o], i) => { const p = C.at(x, h, o); at.setXYZ(i, p.x, p.y, p.z); st.setXY(i, x, h); });
      at.addUpdateRange(0, corners * 3); st.addUpdateRange(0, corners * 2); at.needsUpdate = st.needsUpdate = true;
    },
    /** Panes are drawn only while the sun is somewhere ahead: most of the time this costs nothing but the two small plates. */
    update(camera, exposure = 1) {
      const sun = light.uSunCol.value, ahead = camera.getWorldDirection(f).dot(light.uSun.value) > GLASS.ahead;
      u.uFrom.value = ahead ? glareFrom(Math.max(sun.x, sun.y, sun.z), exposure) : 2; paneMat.visible = u.uFrom.value < 1;
    },
    dispose() { geo.dispose(); plateMat.dispose(); paneMat.dispose(); },
  };
}

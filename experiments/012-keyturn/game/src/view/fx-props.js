// Things in flight that need a real shape: rockets, shells, bombs and falling wrecks.
// Each kind is one InstancedMesh that is only drawn while something of that kind is in the air.
import * as THREE from '../../vendor/three.module.min.js';
import { lit } from './fx-pools.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), C = new THREE.Color();

function join(parts) {
  const pos = [], nor = [], col = [];
  for (const [geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    g.computeVertexNormals();
    const c = lit(hex);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(...c);
    g.dispose(); if (g !== geo) geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const cyl = (r0, r1, h, n = 6) => new THREE.CylinderGeometry(r0, r1, h, n);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
// White parts take the side colour of the instance; dark parts stay dark. All point along +x.
const SHAPES = {
  rocket: () => join([[cyl(0.085, 0.085, 0.42), 0xffffff, 0, 0, 0, 0, 0, -Math.PI / 2], [cyl(0, 0.085, 0.2), 0x2b2b2b, 0.31, 0, 0, 0, 0, -Math.PI / 2],
    [box(0.16, 0.34, 0.03), 0x3a3a3a, -0.18], [box(0.16, 0.03, 0.34), 0x3a3a3a, -0.18]]),
  shell: () => join([[cyl(0.1, 0.12, 0.26), 0x3c3a38, 0, 0, 0, 0, 0, -Math.PI / 2], [cyl(0.02, 0.1, 0.24), 0xffffff, 0.25, 0, 0, 0, 0, -Math.PI / 2]]),
  bomb: () => join([[cyl(0.13, 0.16, 0.34), 0x33363a, 0, 0, 0, 0, 0, -Math.PI / 2], [cyl(0.03, 0.13, 0.18), 0xffffff, 0.26, 0, 0, 0, 0, -Math.PI / 2],
    [box(0.16, 0.36, 0.04), 0x55585c, -0.22], [box(0.16, 0.04, 0.36), 0x55585c, -0.22]]),
  wreck: () => join([[box(0.95, 0.24, 0.28), 0x35322f], [box(0.34, 0.07, 1.25), 0xffffff, -0.05, 0.06, 0.2, 0.18, 0.25, 0], [box(0.3, 0.32, 0.06), 0xffffff, -0.42, 0.22, 0, 0, 0, 0.2], [box(0.3, 0.2, 0.24), 0x1f1d1c, 0.42, 0.02, 0, 0, 0, 0.3]]),
};
export const KINDS = Object.keys(SHAPES);

export class Flight {
  constructor(scene, cap, tints) {
    this.cap = cap; this.tints = tints.map((h) => C.setHex(h).clone());
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.mesh = {}; this.n = {};
    for (const k of KINDS) {
      const m = (this.mesh[k] = new THREE.InstancedMesh(SHAPES[k](), this.mat, cap));
      m.name = 'fx-' + k; m.frustumCulled = false; m.castShadow = true; m.count = 0; m.visible = false;
      m.setColorAt(0, this.tints[0]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      scene.add(m); this.n[k] = 0;
    }
  }
  begin() { for (let i = 0; i < KINDS.length; i++) this.n[KINDS[i]] = 0; }
  // Draws one item this frame, nose along (dx,dy,dz), rolled by `roll`.
  put(kind, x, y, z, dx, dy, dz, scale, side, roll) {
    const i = this.n[kind]; if (i >= this.cap) return;
    this.n[kind] = i + 1;
    D.set(dx, dy, dz); if (D.lengthSq() < 1e-8) D.copy(X); else D.normalize();
    Q.setFromUnitVectors(X, D);
    if (roll) { S.set(Math.sin(roll * 0.7), Math.cos(roll * 0.4), Math.sin(roll * 0.31)).normalize(); Q.multiply(SPIN.setFromAxisAngle(S, roll)); }
    this.mesh[kind].setMatrixAt(i, M.compose(P.set(x, y, z), Q, S.setScalar(scale)));
    this.mesh[kind].setColorAt(i, this.tints[side]);
  }
  end() {
    for (let i = 0; i < KINDS.length; i++) {
      const m = this.mesh[KINDS[i]], n = this.n[KINDS[i]];
      m.count = n; m.visible = n > 0;
      if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
  }
  dispose() { for (const k of KINDS) { this.mesh[k].removeFromParent(); this.mesh[k].geometry.dispose(); this.mesh[k].dispose(); } this.mat.dispose(); }
}
const SPIN = new THREE.Quaternion();

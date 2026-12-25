// Sky dome, sun, moon, cirrus and stars. Two draw calls (the stars only when they can be seen).
//
//   const sky = createSky({ env, quality, renderer })
//   scene.add(sky.group);  sky.update(camera, dt, t) every frame;  sky.setEnv(env);  sky.setQuality(q);  sky.dispose()
//
// The dome is a full-screen triangle at the far plane drawn after all opaque geometry, so covered pixels cost nothing.
// setAtmosphere(env) must have been called (createSky does it, and setEnv does it again).
import * as THREE from 'three';
import { makeRng } from '../shared/rng.js';
import { RAD } from '../shared/units.js';
import { ATMOSPHERE_GLSL, atmosphereUniforms, setAtmosphere } from './atmosphere.js';
import { shadeUniforms } from './shade.js';
import { skyToWorld } from './env.js';
import { bakeNoiseTile } from './skynoise.js';

const SKY = {
  sunRadius: 0.0078,      // rad; real is 0.0046. A slightly large sun reads better at a wide field of view
  moonRadius: 0.0105,
  cirrusAlt: 10500,       // m
  starCount: 2600,
  starGain: 1.55,         // how much brighter than strict magnitudes: a monitor is not a dark desert
  dazzle: [1500, 700, 4, 0.62], // the xenon-lit end of the runway spoils the night vision: reach (m), middle (m past the threshold), weight of height, share of the stars it takes
};

const VERT = /* glsl */`
varying vec3 vRay;
void main() {
  // World-space view ray through this corner, straight from the camera matrices: nothing to update per frame.
  vec3 v = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vRay = transpose(mat3(viewMatrix)) * v;
  gl_Position = vec4(position.xy, 1.0, 1.0);
  #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_Position.z = 0.0;
  #endif
}`;

const FRAG = /* glsl */`
#include <common>
varying vec3 vRay;
uniform vec3 uSunDir, uSunDisc, uMoonDir, uMoonCol, uCirrusSun, uCirrusAmb, uGround, uGalaxy, uCore; // uGalaxy: pole of the Milky Way, uCore: its bright middle in Sagittarius
uniform vec4 uCirrus;     // amount, altitude, offset x, offset z
uniform vec2 uCirrusDir;  // fibre direction
uniform float uNight, uAir, uHigh;     // uNight: how much of the Milky Way the eye can see; uHigh: 0 = low sun or none, 1 = the sun of a working day
uniform sampler2D uNoise;
${ATMOSPHERE_GLSL}

// The mip a read needs whose coordinates move by a and b per pixel. Naming it is cheaper than handing the card the gradients, and as good where nothing is anisotropic.
float mip(vec2 a, vec2 b) { return 0.5 * log2(max(max(dot(a, a), dot(b, b)), 1e-12)) + 8.0; }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec3 dir = normalize(vRay);
  float camY = max(cameraPosition.y, 0.0);
  vec3 col = atmSky(dir, camY);

  if (dir.y < -0.0004) {
    // Ground beyond (or before) the terrain mesh: an average surface under the same haze, so a missing edge never shows.
    vec3 p = cameraPosition + dir * min((camY + 2.0) / -dir.y, 4.0e5);
    col = atmApply(uGround, p);
  }
  // Gradients for the texture reads further down: those sit in branches, where a graphics card may answer with anything if it has to find them itself.
  float md = distance(dir, uMoonDir), mw = fwidth(md);
  float cirT = (uCirrus.y - camY) / (max(dir.y, 0.0) + 0.035 * exp(-max(dir.y, 0.0) * 9.0));
  vec2 cirQ = (cameraPosition.xz + dir.xz * cirT + uCirrus.zw) * 2.1e-5, cirR = vec2(dot(cirQ, uCirrusDir), dot(cirQ, vec2(-uCirrusDir.y, uCirrusDir.x))), cirX = dFdx(cirR), cirY = dFdy(cirR);
  float above = smoothstep(-0.004, 0.012, dir.y + sqrt(camY * ${(2 / 5200e3).toExponential(4)}));

  // --- night: Milky Way as a soft band, stars themselves are points
  if (uNight > 0.01 && dir.y > -0.1) {
    float b = dot(dir, uGalaxy);
    if (abs(b) < 0.62) {
      // Along the band and across it. Whole numbers of repeats round the circle, so it closes without a seam; magnified everywhere, so mip 0 will do.
      vec3 side = cross(uGalaxy, uCore); float l = atan(dot(dir, side), dot(dir, uCore)) * 0.15915494, core = 0.5 + 0.5 * dot(dir, uCore);
      float cloud = textureLod(uNoise, vec2(l * 5.0, b * 0.9 + 0.2), 0.0).r * 0.62 + textureLod(uNoise, vec2(l * 13.0 + 0.3, b * 2.2), 0.0).r * 0.38, wisp = textureLod(uNoise, vec2(l * 8.0 + 0.6, b * 1.7 + 0.4), 0.0).g;
      float wide = mix(34.0, 15.0, core * core), band = exp(-b * b * wide);
      float rift = exp(-pow((b + 0.02 + (cloud - 0.5) * 0.12) * mix(16.0, 11.0, core), 2.0)) * smoothstep(0.25, 0.75, wisp) * smoothstep(0.35, 0.75, core); // the dark lane down the middle
      float rise = smoothstep(0.02, 0.34, dir.y + sqrt(camY * ${(2 / 5200e3).toExponential(4)}));  // extinction near the horizon; also keeps the band off the terrain edge
      col += uNight * rise * band * smoothstep(0.16, 0.86, cloud) * (1.0 - 0.72 * rift) * mix(0.35, 1.0, core * core) * mix(vec3(0.030, 0.034, 0.046), vec3(0.050, 0.044, 0.044), core * core * core);
    }
  }

  // --- moon: a lit sphere, so its phase and tilt follow from the sun
  if (md < ${(SKY.moonRadius * 14).toFixed(4)}) {
    vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), my = cross(uMoonDir, mx);
    vec2 m = vec2(dot(dir, mx), dot(dir, my)) / ${SKY.moonRadius.toFixed(4)};
    float rr = dot(m, m), w = max(2.0 * md * mw / ${(SKY.moonRadius ** 2).toExponential(4)}, 1e-4), g = mw / ${SKY.moonRadius.toFixed(4)};
    vec3 n = mx * m.x + my * m.y - uMoonDir * sqrt(max(1.0 - rr, 0.0));
    float lit = smoothstep(-0.02, 0.25, dot(n, uSunDir));
    float maria = textureLod(uNoise, m * 0.16 + 0.37, log2(g * 0.16) + 8.0).r * 0.65 + textureLod(uNoise, m * 0.45 + 0.1, log2(g * 0.45) + 8.0).g * 0.35;
    float disc = 1.0 - smoothstep(1.0 - w, 1.0 + w, rr);
    float halo = 1.0 / (1.0 + rr * 0.55);
    col += above * uMoonCol * (disc * (lit * mix(0.55, 1.25, smoothstep(0.32, 0.62, maria)) + 0.012) + 0.035 * halo * halo * step(1.0, rr) + 0.0035 * smoothstep(14.0, 0.0, sqrt(rr)));
  }

  // --- cirrus: fibrous sheet above, lit by the high sun long after the ground has lost it
  if (uCirrus.x > 0.01 && dir.y > 0.0) {
    float big = textureLod(uNoise, cirR * 0.37 + 0.13, mip(cirX * 0.37, cirY * 0.37)).r;
    vec2 warp = vec2(0.0, (big - 0.5) * 0.35);
    float fib = textureLod(uNoise, cirR * vec2(0.45, 0.8) + warp, mip(cirX * vec2(0.45, 0.8), cirY * vec2(0.45, 0.8))).a;
    float fine = textureLod(uNoise, cirR * vec2(1.7, 3.1) + warp * 2.0, mip(cirX * vec2(1.7, 3.1), cirY * vec2(1.7, 3.1))).a;
    // Under a low sun every fibre is drawn by its own shadow; from high up they run together into a soft white veil.
    float a = smoothstep(0.44 - 0.04 * uHigh, 1.0 + 0.10 * uHigh, big * 0.85 + fib * (0.42 - 0.13 * uHigh) + fine * (0.17 - 0.07 * uHigh) - 0.16 + 0.10 * uHigh);
    a *= uCirrus.x * smoothstep(0.015, 0.22, dir.y) * smoothstep(300.0, 3000.0, uCirrus.y - camY);
    float mu = dot(dir, uSunDir), g = 1.0 / (1.0 + 9.0 * (1.0 - mu));
    col = mix(col, uCirrusAmb + uCirrusSun * (0.16 + 0.30 * uHigh + 0.75 * g * g), min(a, 0.85));
  }

  // --- sun
  float sd = distance(dir, uSunDir), s = sd / ${SKY.sunRadius.toFixed(4)};
  float disc = 1.0 - smoothstep(0.93, 1.07, s);
  float glare = 0.05 / (1.0 + s * s * 0.30) + uAir * 0.0045 / (1.0 + s * s * 0.006);
  col += above * uSunDisc * (disc * (1.0 - 0.35 * s * s * step(s, 1.0)) + glare);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Triangular dither, one 8-bit step wide: smooth twilight gradients would band without it.
  float n = hash12(gl_FragCoord.xy) + hash12(gl_FragCoord.yx + 71.7) - 1.0;
  gl_FragColor.rgb += n / 255.0;
}`;

const STAR_VERT = /* glsl */`
attribute vec4 star;     // magnitude brightness, size, twinkle phase, warmth
uniform float uTime, uPx, uGain;
varying vec4 vCol;
${ATMOSPHERE_GLSL}
void main() {
  vec3 d = position;
  // A star shows where the sky behind it is dark enough: twilight, moonlight and altitude all fall out of this one test.
  float back = dot(atmSky(d, cameraPosition.y), vec3(0.3, 0.6, 0.1));
  float dip = sqrt(max(cameraPosition.y, 0.0) * ${(2 / 5200e3).toExponential(4)});
  float e = max(d.y + dip, 0.0);
  float vis = (1.0 - smoothstep(0.012, 0.075 + 0.1 * star.x, back)) * smoothstep(0.0, 0.16, e);
  float shimmer = 0.42 * exp(-e * 5.0) * exp(-cameraPosition.y / 6000.0) + 0.05;
  vis *= 1.0 + shimmer * sin(uTime * (5.0 + 7.0 * fract(star.z * 7.13)) + star.z * 6.2831);
  vCol = vec4(mix(vec3(0.72, 0.83, 1.0), vec3(1.0, 0.78, 0.55), star.w), vis * star.x * uGain);
  gl_PointSize = star.y * uPx;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
  gl_Position.z = gl_Position.w * 0.999999;
  #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_Position.z = 0.0;
  #endif
  if (vis * star.x * uGain < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const STAR_FRAG = /* glsl */`
varying vec4 vCol;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p);
  if (r > 1.0) discard;
  float a = (1.0 - r); a *= a;
  gl_FragColor = vec4(vCol.rgb * vCol.a * a * 1.7, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The naked-eye stars people recognise (right ascension h, declination deg, magnitude): Orion, the Dipper, Cassiopeia, Cygnus, Scorpius ...
const BRIGHT = [
  6.752, -16.72, -1.46, 6.399, -52.7, -0.74, 14.261, 19.18, -0.05, 18.616, 38.78, 0.03, 5.278, 46, 0.08, 5.242, -8.2, 0.13, 7.655, 5.22, 0.34, 5.919, 7.41, 0.5, 19.846, 8.87, 0.77,
  4.599, 16.51, 0.85, 16.49, -26.43, 0.96, 13.42, -11.16, 0.97, 7.755, 28.03, 1.14, 22.961, -29.62, 1.16, 20.69, 45.28, 1.25, 10.139, 11.97, 1.35, 7.577, 31.89, 1.58, 5.419, 6.35, 1.64,
  5.438, 28.61, 1.65, 5.604, -1.2, 1.69, 5.679, -1.94, 1.77, 5.533, -0.3, 2.23, 5.796, -9.67, 2.09, 11.062, 61.75, 1.79, 11.031, 56.38, 2.37, 11.897, 53.69, 2.44, 12.257, 57.03, 3.31,
  12.9, 55.96, 1.77, 13.399, 54.93, 2.27, 13.792, 49.31, 1.86, 2.53, 89.26, 1.98, 14.845, 74.16, 2.08, 0.675, 56.54, 2.23, 0.153, 59.15, 2.27, 0.945, 60.72, 2.47, 1.43, 60.24, 2.68,
  1.907, 63.67, 3.38, 20.371, 40.26, 2.23, 20.77, 33.97, 2.46, 19.512, 27.96, 3.1, 19.75, 45.13, 2.87, 3.405, 49.86, 1.79, 3.136, 40.96, 2.12, 0.14, 29.09, 2.06, 1.162, 35.62, 2.05,
  2.065, 42.33, 2.26, 23.079, 15.21, 2.49, 23.063, 28.08, 2.42, 0.22, 15.18, 2.83, 2.12, 23.46, 2, 11.818, 14.57, 2.11, 10.333, 19.84, 2.08, 9.46, -8.66, 1.98, 17.56, -37.1, 1.63,
  17.622, -43, 1.87, 16.006, -22.62, 2.32, 16.091, -19.81, 2.62, 16.836, -34.29, 2.29, 18.403, -34.38, 1.85, 18.921, -26.3, 2.05, 17.582, 12.56, 2.07, 17.943, 51.49, 2.23, 15.578, 26.71, 2.23,
  14.75, 27.07, 2.37, 6.629, 16.4, 1.93, 5.992, 44.95, 1.9, 6.977, -28.97, 1.5, 7.14, -26.39, 1.84, 6.378, -17.96, 1.98, 3.791, 24.105, 2.87, 3.819, 24.05, 3.6, 3.748, 24.11, 3.7,
  3.763, 24.37, 3.87, 3.772, 23.95, 4.1, 3.754, 24.47, 4.3,
];

function buildStars(env, count) {
  const rng = makeRng(20110721), n = BRIGHT.length / 3 + count;
  const pos = new Float32Array(n * 3), star = new Float32Array(n * 4), v = { x: 0, y: 0, z: 0 };
  // Galactic pole in equatorial coordinates; faint stars crowd toward its equator.
  const pr = 12.857 * 15 * RAD, pd = 27.13 * RAD, px = Math.cos(pd) * Math.cos(pr), py = Math.cos(pd) * Math.sin(pr), pz = Math.sin(pd);
  for (let i = 0; i < n; i++) {
    let ra, dec, mag;
    if (i * 3 < BRIGHT.length) { ra = BRIGHT[i * 3] * 15 * RAD; dec = BRIGHT[i * 3 + 1] * RAD; mag = BRIGHT[i * 3 + 2]; } else {
      for (let k = 0; k < 8; k++) {
        ra = rng() * 2 * Math.PI; dec = Math.asin(rng() * 2 - 1);
        const b = Math.cos(dec) * (Math.cos(ra) * px + Math.sin(ra) * py) + Math.sin(dec) * pz;
        if (rng() < 0.35 + 0.65 * Math.exp(-b * b * 12)) break;
      }
      mag = Math.max(2.6, 6.2 + Math.log10(Math.max(1e-6, rng())) / 0.51); // star counts grow about threefold per magnitude
    }
    skyToWorld(env.siderealTime - ra, dec, env.latitude, env.heading, v);
    pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    const flux = Math.pow(10, -0.4 * (mag - 1));
    star[i * 4] = Math.min(1.6, 0.10 + 0.85 * Math.pow(flux, 0.62)); star[i * 4 + 1] = 2.7 + 1.5 * Math.min(1.4, Math.pow(flux, 0.4)); // never under 2.7 pixels: a smaller dot winks as it slides from one pixel to the next
    star[i * 4 + 2] = rng(); star[i * 4 + 3] = Math.pow(rng(), 1.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('star', new THREE.BufferAttribute(star, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

export function createSky({ env, quality = 'high', renderer = null }) {
  const group = new THREE.Group(); group.name = 'sky';
  const noise = bakeNoiseTile(), tex = new THREE.DataTexture(noise.data, noise.size, noise.size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;

  const u = {
    ...atmosphereUniforms,
    uSunDir: { value: new THREE.Vector3() }, uSunDisc: { value: new THREE.Vector3() }, uMoonDir: { value: new THREE.Vector3() }, uMoonCol: { value: new THREE.Vector3() },
    uCirrusSun: { value: new THREE.Vector3() }, uCirrusAmb: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3() }, uGalaxy: { value: new THREE.Vector3() }, uCore: { value: new THREE.Vector3() },
    uCirrus: { value: new THREE.Vector4() }, uCirrusDir: { value: new THREE.Vector2(1, 0) }, uNight: { value: 0 }, uAir: { value: 1 }, uHigh: { value: 0 }, uNoise: { value: tex },
  };
  const mat = new THREE.ShaderMaterial({ name: 'Sky', uniforms: u, vertexShader: VERT, fragmentShader: FRAG, depthWrite: false, depthTest: true });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const dome = new THREE.Mesh(tri, mat);
  dome.frustumCulled = false; dome.renderOrder = 1000; // last of the opaque queue: early-z has already rejected covered pixels
  group.add(dome);

  const su = { ...atmosphereUniforms, uTime: { value: 0 }, uPx: { value: 1 }, uGain: { value: 1 } };
  const starMat = new THREE.ShaderMaterial({ name: 'Stars', uniforms: su, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  let stars = null;
  let cur = null, windX = 0, windZ = 0;

  function setEnv(e) {
    cur = e; setAtmosphere(e);
    u.uSunDir.value.copy(e.sunDir); u.uMoonDir.value.copy(e.moonDir);
    // The disc: hot, but tinted by what the air left of it; whiter up high where less air is in the way (blended in update).
    u.uGround.value.fromArray(e.air.groundColor);
    const m = 0.10 + 0.95 * e.night; u.uMoonCol.value.set(m, m * 0.97, m * 0.90);
    const pole = skyToWorld(e.siderealTime - 12.857 * 15 * RAD, 27.13 * RAD, e.latitude, e.heading, { x: 0, y: 0, z: 0 });
    u.uGalaxy.value.copy(pole); skyToWorld(e.siderealTime - 17.76 * 15 * RAD, -28.94 * RAD, e.latitude, e.heading, u.uCore.value);
    u.uHigh.value = THREE.MathUtils.smoothstep(e.sunElev / RAD, 10, 32);
    const hi = e.air.sunCirrus, z = e.zenithColor, peak = Math.max(hi[0], hi[1], hi[2]);
    u.uCirrusSun.value.fromArray(hi).multiplyScalar(0.5 * Math.min(1, 3.2 / Math.max(peak, 1e-6)));
    u.uCirrusAmb.value.set(z.r, z.g, z.b).multiplyScalar(0.8).addScalar((z.r + z.g + z.b) * 0.12);
    u.uCirrus.value.set(e.clouds.cirrus * (1 - e.clouds.deck), SKY.cirrusAlt, (e.seed % 977) * 400, (e.seed % 607) * 500);
    const wl = Math.hypot(e.wind.x, e.wind.z) || 1, a = 0.6;
    windX = e.wind.x * 3; windZ = e.wind.z * 3;
    const cx = e.wind.x / wl, cz = e.wind.z / wl;
    u.uCirrusDir.value.set(cx * Math.cos(a) - cz * Math.sin(a), cx * Math.sin(a) + cz * Math.cos(a));
    if (stars) { group.remove(stars); stars.geometry.dispose(); }
    stars = new THREE.Points(buildStars(e, SKY.starCount), starMat);
    stars.frustumCulled = false; stars.renderOrder = -30; // before clouds, which cover them
    group.add(stars);
  }

  function update(camera, dt = 0, t = 0) {
    const y = camera.matrixWorld.elements[13], e = cur;
    const k = Math.min(1, Math.max(0, y / 16000)), lo = e.sunColor, hi = e.air.sunHigh, f = 7;
    u.uSunDisc.value.set((lo.r + (hi[0] - lo.r) * k) * f, (lo.g + (hi[1] - lo.g) * k) * f, (lo.b + (hi[2] - lo.b) * k) * f);
    const air = Math.exp(-y / 7000); // less haze above the camera: the glare round the sun tightens with height
    u.uAir.value = air; atmosphereUniforms.atmGlowColor.value.fromArray(e.air.glowColor).multiplyScalar(air);
    u.uCirrus.value.z -= windX * dt; u.uCirrus.value.w -= windZ * dt;
    su.uTime.value = t % 1000;
    su.uPx.value = renderer ? renderer.getPixelRatio() : 1;
    // Eyes that have just looked at a blazing runway see fewer stars; they come back as she rolls out into the dark.
    const x = camera.matrixWorld.elements[12], z = camera.matrixWorld.elements[14], D = SKY.dazzle, lit = shadeUniforms.uXenon.value.w, d2 = x * x + (z + D[1]) * (z + D[1]) + (y * D[2]) * (y * D[2]);
    const dark = lit > 0 ? 1 - Math.min(1, lit) * D[3] * Math.exp(-d2 / (D[0] * D[0])) : 1;
    u.uNight.value = e.stars * dark;
    su.uGain.value = (0.25 + (SKY.starGain - 0.25) * e.night) * dark;
    stars.visible = e.stars > 0.01 || y > 14000;
  }

  setEnv(env);
  return {
    group, update, setEnv,
    setQuality() { /* the dome costs the same few texture reads at every preset */ },
    dispose() { tri.dispose(); mat.dispose(); starMat.dispose(); stars?.geometry.dispose(); tex.dispose(); group.removeFromParent(); },
  };
}

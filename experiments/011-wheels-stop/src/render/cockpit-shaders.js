// Light inside the flight deck. No light objects and no shadow maps: a fragment asks "does the sun reach me through one of the six
// windows?" and the answer is exact, so patches of sunlight with the outline of the panes sweep across the glareshield as she turns.
//
// Because the sun is a direction, the point where a ray leaves through a window plane is LINEAR in the start point. The distances to a
// window's four edges are therefore four dot products: one mat4 per window, computed on the CPU once per frame (cockpit-light.js).
import * as THREE from 'three';

const LAMPS = 32;
const MAX_WINDOWS = 6, PARTS = 3;

export function createLightUniforms() {
  return {
    uWin: { value: Array.from({ length: MAX_WINDOWS }, () => new THREE.Matrix4()) }, uWinR: { value: new Float32Array(MAX_WINDOWS) }, uWinN: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() },   // body frame
    uUp: { value: new THREE.Vector3(0, 1, 0) },                                            // world up in the body frame
    uSky: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3() }, uBounce: { value: new THREE.Vector3() },
    uFlood: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3() },
    uPanel: { value: 0 },                                                                  // back-lighting of the engraved legends
    uShade: { value: new THREE.Vector4(0, -9, 0, 0.03) },                                  // the mascot's shadow: centre, radius
    uDetail: { value: null },
  };
}

const LIGHT_GLSL = /* glsl */`
uniform mat4 uWin[${MAX_WINDOWS}]; uniform float uWinR[${MAX_WINDOWS}]; uniform int uWinN;
uniform vec3 uSun, uSunCol, uUp, uSky, uGround, uBounce, uFlood, uGlow, uHaze;
uniform float uPanel; uniform vec4 uShade; uniform sampler2D uDetail;
#define LIP_Y LIP_YV
#define LIP_Z LIP_ZV

// 0..1 sunlight arriving at p through the windows
float sunAt(vec3 p) {
  float s = 0.0;
  for (int i = 0; i < ${MAX_WINDOWS}; i++) {
    if (i >= uWinN) break;
    float r = uWinR[i]; vec4 d = uWin[i] * vec4(p, 1.0), m = max(d + r, 0.0);   // distances to the four edges, inside negative
    s += (1.0 - smoothstep(-0.0055, 0.0055, length(m) - r));
  }
  if (s <= 0.0) return 0.0;
  if (p.y < LIP_Y && uSun.y > 0.01) s *= (1.0 - smoothstep(-0.004, 0.004, LIP_Z - (p.z + uSun.z * (LIP_Y - p.y) / uSun.y))); // under the glareshield
  vec3 q = uShade.xyz - p; float b = dot(q, uSun), h = sqrt(max(dot(q, q) - b * b, 0.0));
  s *= 1.0 - step(0.0, b) * smoothstep(uShade.w * 1.12, uShade.w * 0.8, h);
  return min(s, 1.0);
}
// What a shiny surface sees of the windows: the row of panes as one band with two posts in it.
vec3 windowGlint(vec3 p, vec3 r, float rough) {
  float t = r.z < -0.02 ? (-0.70 - p.z) / r.z : 9.0; vec2 q = p.xy + r.xy * t; float k = 0.02 + rough * 0.16;
  float m = step(0.0, t) * step(r.z, -0.02) * smoothstep(-0.30 - k, -0.30 + k, q.y) * (1.0 - smoothstep(0.20 - k, 0.20 + k, q.y)) * (1.0 - smoothstep(1.75, 1.95, q.x)) * smoothstep(-1.3, -1.1, q.x);
  m *= 1.0 - 0.9 * smoothstep(0.09 + k, 0.09 - k, abs(q.x - 0.5)) - 0.5 * smoothstep(0.04 + k, 0.04 - k, abs(q.x + 0.5));
  return mix(uGround, uSky, smoothstep(-0.12, 0.12, dot(r, uUp))) * m;
}
`;

// What reaches a point of the cabin without coming straight from the sun: b = display glow, daylight, height of that daylight (baked).
const AMBIENT = /* glsl */`
vec3 ambient(vec3 b, float ny, float ao) {
  float e = b.z * uUp.y - sqrt(max(1.0 - b.z * b.z, 0.0)) * uUp.z;                       // is it sky or ground that this point sees outside?
  vec3 day = mix(uGround, uSky, smoothstep(-0.28, 0.28, e)) * b.y;
  return (day + uBounce * (0.35 + 0.65 * b.y) + uFlood * (0.55 + 0.45 * ny)) * ao + uGlow * b.x;
}
`;

// LITE (low preset): what changes slowly over a surface is worked out at the corners, the scratches and the grain are left to their average.
// What a pixel still does itself: the print, its lamp, and whether the sun falls on it.
const VERT = /* glsl */`
invariant gl_Position; // the depth mask below must cover exactly the same samples
in vec4 nrm, tint, aux;
uniform mat4 uPart[${PARTS}];
out vec3 vP, vN; out vec4 vC, vB; out vec2 vUv2; flat out int vLamp; out float vGloss;
#ifdef LITE
out vec3 vL, vR;
#endif
void main() {
  vec3 p = position; vec3 n = nrm.xyz; int part = int(aux.x) >> 5; vLamp = int(aux.x) & 31;
  if (part > 0) { mat4 M = uPart[part - 1]; p = (M * vec4(p, 1.0)).xyz; n = mat3(M) * n; }
  vP = p; vN = n; vC = vec4(tint.rgb * tint.rgb, tint.a); vGloss = nrm.w; vUv2 = uv;
  vB = vec4(aux.y / 255.0, aux.z / 255.0, aux.w / 127.5 - 1.0, 0.0);
  #ifdef LITE
  vec3 N = normalize(n), E = normalize(cameraPosition - p); float worn = smoothstep(0.62, 0.95, nrm.w) * 0.2;
  vC.rgb = mix(vC.rgb, vec3(0.30, 0.29, 0.27), worn) * 0.31831;
  vL = ambient(vB.xyz, N.y, vC.a); vR = windowGlint(p, reflect(-E, N), 1.0 - nrm.w) * ((0.035 + 0.965 * pow(1.0 - max(dot(N, E), 0.0), 5.0)) * nrm.w * vC.a * 0.8);
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */`
uniform sampler2D uAtlas; uniform vec3 uLampCol[${LAMPS}];
in vec3 vP, vN; in vec4 vC, vB; in vec2 vUv2; flat in int vLamp; in float vGloss;
#ifdef LITE
in vec3 vL, vR;
void main() {
  vec3 tx = texture(uAtlas, vUv2).rgb, N = normalize(vN), L = vL; float nl = dot(N, uSun);
  if (uWinN > 0 && nl > 0.0) L += uSunCol * (nl * sunAt(vP + N * 0.0015) * (0.4 + 0.6 * vC.a));
  vec3 col = vC.rgb * tx * L + vR;
  if (vLamp > 0) { vec3 lamp = uLampCol[vLamp]; float ink = tx.g; col += vLamp == 31 ? lamp * ink * uPanel : lamp * (0.16 + 0.84 * ink); }
#else
void main() {
  vec3 N = normalize(vN), E = normalize(cameraPosition - vP); if (dot(N, E) < 0.0 && !gl_FrontFacing) N = -N;
  vec3 tx = texture(uAtlas, vUv2).rgb; vec3 a = abs(N);
  vec2 q = a.y > max(a.x, a.z) ? vP.xz : a.x > a.z ? vP.zy : vP.xy;
  vec4 dt = texture(uDetail, q * 3.1); float grain = texture(uDetail, q * 11.0).r;
  float edge = smoothstep(0.62, 0.95, vGloss), wear = edge * smoothstep(0.42, 0.62, dt.g + 0.25 * dt.b);
  vec3 alb = vC.rgb * tx * (0.74 + 0.40 * grain + 0.12 * dt.g); alb = mix(alb, vec3(0.30, 0.29, 0.27), wear * 0.5);
  float gloss = clamp(vGloss * (0.80 + 0.4 * dt.g) + dt.b * 0.06, 0.0, 1.0), ao = vC.a, nv = max(dot(N, E), 0.0);

  vec3 L = ambient(vB.xyz, N.y, ao);
  float sun = 0.0, nl = max(dot(N, uSun), 0.0);
  if (uWinN > 0 && nl > 0.0) sun = sunAt(vP + N * 0.0015);
  L += uSunCol * (nl * sun * (0.4 + 0.6 * ao));
  vec3 col = alb * L * 0.31831;

  float F = (0.035 + 0.965 * pow(1.0 - nv, 5.0)) * gloss, rough = 1.0 - gloss; vec3 R = reflect(-E, N);
  col += windowGlint(vP, R, rough) * F * ao * 0.8;
  if (sun > 0.0) { vec3 H = normalize(E + uSun); float p = exp2(3.0 + 7.0 * gloss); col += uSunCol * (sun * nl * pow(max(dot(N, H), 0.0), p) * (p + 8.0) * 0.0398 * F * 0.5); }
  if (vLamp > 0) { vec3 lamp = uLampCol[vLamp]; float ink = tx.g; col += vLamp == 31 ? lamp * ink * uPanel : lamp * (0.16 + 0.84 * ink) * (0.75 + 0.25 * nv); }
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const defs = (layout) => LIGHT_GLSL.replace('LIP_YV', layout.lip.y.toFixed(4)).replace('LIP_ZV', layout.lip.z.toFixed(4));

/** Everything solid in the cabin. */
export function createDeckMaterial(light, atlas, layout, quality = 'high') {
  const common = defs(layout) + AMBIENT, low = quality === 'low';
  return new THREE.ShaderMaterial({
    name: 'cockpit-deck', defines: low ? { LITE: 1 } : {},
    uniforms: { ...light, uAtlas: { value: atlas }, uLampCol: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) }, uPart: { value: Array.from({ length: PARTS }, () => new THREE.Matrix4()) } },
    vertexShader: (low ? common : '') + VERT, fragmentShader: common + FRAG,
  });
}

/**
 * The same solid shapes as a mask in the depth buffer, drawn before the world so that nothing is shaded behind the instrument panel.
 * No colour, and every depth is pressed onto the near plane: whatever the world draws there loses.
 */
export function createDeckMask() {
  return new THREE.ShaderMaterial({
    name: 'cockpit-mask', colorWrite: false, depthWrite: true,
    vertexShader: 'invariant gl_Position; void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_Position.z = -0.9999 * gl_Position.w; }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
}
export { defs as lightChunk };

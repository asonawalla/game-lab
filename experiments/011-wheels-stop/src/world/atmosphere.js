// Aerial perspective shared by everything in the world. One set of uniforms, one GLSL chunk.
//
//   setAtmosphere(env)                      once per mission (uploads the sky table and coefficients)
//   applyAtmosphere(material, opts)         patches any built-in three material (Basic, Lambert, Phong, Standard, Points, Line, Sprite ...), returns it
//        opts.vertex      true: evaluate per vertex. Cheaper; right for small things (trees, props, buildings), wrong for big triangles.
//        opts.additive    true: only dims with distance, never adds haze. For additive glows and light points.
//        opts.cloudShadow false: skip cloud shadows on the direct light (default: on for lit materials)
//   setHaze(k, grey, edge)                  1 = the air as it is, less for long lenses and from high up; grey 1 = without its tint (world.js does this from the camera); edge: another HAZE_EDGE, for the map
//   Custom ShaderMaterial: merge `...atmosphereUniforms` into uniforms (by reference, do not clone) and put ATMOSPHERE_GLSL in the shader, then
//        color = atmApply(color, worldPos);              // before <tonemapping_fragment>, in linear light
//        color *= atmTransmit(worldPos);                 // additive things
//        sun  *= atmCloudShadow(worldPos);               // 1 = full sun
//        vec3 sky = atmSky(normalize(dir), cameraPosition.y);   // e.g. reflections: exactly what the sky dome draws
//
// The haze colour IS the sky colour in that direction, so terrain, hills and clouds dissolve into the sky with no seam.
import * as THREE from 'three';
import { LUT_W, LUT_H, LUT_D, LUT_TOP, LUT_SOFT, LUT_REACH, PLANET_R } from './scattering.js';

/** Everything fully dissolves by about this distance (m), so the edge of the terrain mesh can never show. */
const HAZE_EDGE = 125000;

const MASK_K = ['4.1e-5', '3.7e-5', '-5.3e-5', '6.1e-5'], MASK_N = MASK_K.map(Number);
/** 0..1 presence of clouds at a point of the drifting field (field coordinates = world minus drift). Is 1 around the runway. */
export function cloudMask(x, z) {
  const e = Math.cos(x * MASK_N[0] + z * MASK_N[1]) * Math.cos(x * MASK_N[2] + z * MASK_N[3]), t = Math.min(1, Math.max(0, (e + 0.32) / 0.14));
  return t * t * (3 - 2 * t);
}

const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };

const blankTable = () => {
  const t = new THREE.Data3DTexture(new Uint16Array(LUT_W * LUT_H * LUT_D * 4), LUT_W, LUT_H, LUT_D);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
};
const noShadow = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
noShadow.needsUpdate = true;

/** Shared by reference: every patched material sees changes at once. */
export const atmosphereUniforms = {
  atmTable: { value: blankTable() },
  atmSunAz: { value: new THREE.Vector2(0, -1) },            // horizontal direction to the sun
  atmBetaR: { value: new THREE.Vector3(6e-6, 14e-6, 34e-6) },
  atmBetaM: { value: new THREE.Vector3(1e-4, 1e-4, 1e-4) },
  atmScale: { value: new THREE.Vector3(1 / 8000, 1 / 1300, 1 / HAZE_EDGE) },
  atmGlow: { value: new THREE.Vector4(0, 1, 0, 40) },       // direction, sharpness
  atmGlowColor: { value: new THREE.Vector3() },
  atmCloudMap: { value: noShadow },                         // r = cloud optical density over a tiling patch of sky
  atmCloudA: { value: new THREE.Vector4(1 / 48000, 0, 0, 0) }, // 1/tile, offset x, offset z, shadow strength
  atmCloudB: { value: new THREE.Vector4(1200, 1 / 700, 0, 0) }, // base height, 1/thickness, horizontal shift per metre of height toward the sun x, z
  atmCloudSoft: { value: 0 },                               // finest mip of the map that the shadows use: how soft their edges are
};

export const ATMOSPHERE_GLSL = /* glsl */`
#ifndef ATMOSPHERE_GLSL
#define ATMOSPHERE_GLSL
uniform highp sampler3D atmTable;
uniform sampler2D atmCloudMap;
uniform vec2 atmSunAz;
uniform vec3 atmBetaR, atmBetaM, atmScale, atmGlowColor;
uniform vec4 atmGlow, atmCloudA, atmCloudB;
uniform float atmCloudSoft;

// Sky radiance in a direction, from a camera height. Below the horizon it returns the haze colour at the horizon.
vec3 atmSky(vec3 dir, float camY) {
  float h = max(camY, 0.0);
  float len = sqrt(max(1.0 - dir.y * dir.y, 1e-6));
  float dip2 = min(h * ${f(2 / PLANET_R)}, 0.05);
  float s = dir.y * sqrt(1.0 - dip2) + len * sqrt(dip2);       // sin of the angle above the true (dipped) horizon
  float c = dot(dir.xz, atmSunAz) / len;
  c *= dir.y < 0.0 ? smoothstep(0.0, 0.7, len) : 1.0;          // azimuth means nothing straight down
  float down = clamp(-4.0 * s, 0.0, 1.0);                      // steep views look into the air far below the camera, not beside it
  h *= 1.0 - 0.8 * down * (2.0 - down);
  vec3 uvw = vec3((sqrt(clamp(0.5 - 0.5 * c, 0.0, 1.0) * ${f((LUT_W - 1) ** 2)} + ${f(LUT_SOFT ** 2)}) - ${f(LUT_SOFT)}) * ${f(1 / LUT_REACH)}, sqrt(clamp(s, 0.0, 1.0)), sqrt(min(h * ${f(1 / LUT_TOP)}, 1.0)));
  uvw = uvw * vec3(${f((LUT_W - 1) / LUT_W)}, ${f((LUT_H - 1) / LUT_H)}, ${f((LUT_D - 1) / LUT_D)}) + vec3(${f(0.5 / LUT_W)}, ${f(0.5 / LUT_H)}, ${f(0.5 / LUT_D)});
  vec3 col = textureLod(atmTable, uvw, 0.0).rgb;
  float g = 1.0 / (1.0 + atmGlow.w * (1.0 - dot(dir, atmGlow.xyz)));
  return col + atmGlowColor * (g * g);
}

// Transmittance between the camera and a point: exponential air and haze layers integrated exactly along the ray.
vec3 atmTransmit(vec3 p) {
  float d = distance(p, cameraPosition);
  vec2 lo = max(min(p.y, cameraPosition.y), 0.0) * atmScale.xy;
  vec2 dy = max(abs(p.y - cameraPosition.y) * atmScale.xy, 1e-3);
  vec2 path = exp(-lo) * (1.0 - exp(-dy)) / dy * d;
  float e = d * atmScale.z; e *= e;
  return exp(-(atmBetaR * path.x + atmBetaM * path.y) - e * e);
}

vec3 atmApply(vec3 color, vec3 p) {
  vec3 v = p - cameraPosition;
  return mix(atmSky(v / max(length(v), 1e-3), cameraPosition.y), color, atmTransmit(p));
}

// Large clear lanes and crowded patches across the region, so the tiling cloud field never reads as a grid. CPU twin: cloudMask() below.
float atmCloudMask(vec2 q) {
  return smoothstep(-0.32, -0.18, cos(dot(q, vec2(${MASK_K[0]}, ${MASK_K[1]}))) * cos(dot(q, vec2(${MASK_K[2]}, ${MASK_K[3]}))));
}

// 1 = open sun, less in the shadow of a cloud. One texture read. Its mip comes from the distance and not from the neighbouring pixels, so that this can be
// asked anywhere: in branches, after a discard, in vertex shaders. (An eleven hundredth of the distance per pixel, stretched where the ground is seen flat.)
float atmCloudShadow(vec3 p) {
  if (atmCloudA.w <= 0.0) return 1.0;
  vec2 q = p.xz + atmCloudB.zw * max(atmCloudB.x - p.y, 0.0) - atmCloudA.yz;
  vec3 v = p - cameraPosition; float d2 = dot(v, v), d = sqrt(d2), k = 1.1e-3 * atmCloudA.x * float(textureSize(atmCloudMap, 0).x);
  float lod = 0.5 * log2(max(k * k * d2 * d / max(abs(v.y), 0.02 * d + 1e-3), 1.0));
  lod = max(lod, atmCloudSoft);
  float dens = textureLod(atmCloudMap, q * atmCloudA.x, lod).r * atmCloudMask(q);
  return 1.0 - atmCloudA.w * dens * clamp(1.0 - (p.y - atmCloudB.x) * atmCloudB.y, 0.0, 1.0);
}
#endif
`;

const VERT_WORLD = /* glsl */`
{
  vec4 atmW = vec4(ATM_LOCAL, 1.0);
  #ifdef USE_BATCHING
    atmW = batchingMatrix * atmW;
  #endif
  #ifdef USE_INSTANCING
    atmW = instanceMatrix * atmW;
  #endif
  atmW = modelMatrix * atmW;
  vAtmPos = atmW.xyz;
  #ifdef ATM_VERTEX
    vAtmT = atmTransmit(vAtmPos);
    #ifndef ATM_ADDITIVE
      vec3 atmV = vAtmPos - cameraPosition;
      vAtmS = atmSky(atmV / max(length(atmV), 1e-3), cameraPosition.y) * (1.0 - vAtmT);
    #endif
  #endif
}
`;

const FRAG_APPLY = /* glsl */`
#if defined(ATM_VERTEX) && defined(ATM_ADDITIVE)
  gl_FragColor.rgb *= vAtmT;
#elif defined(ATM_VERTEX)
  gl_FragColor.rgb = gl_FragColor.rgb * vAtmT + vAtmS;
#elif defined(ATM_ADDITIVE)
  gl_FragColor.rgb *= atmTransmit(vAtmPos);
#else
  gl_FragColor.rgb = atmApply(gl_FragColor.rgb, vAtmPos);
#endif
`;

const PATCHED = Symbol('atmosphere');

export function applyAtmosphere(material, { vertex = false, additive = false, cloudShadow = true } = {}) {
  if (material[PATCHED]) return material;
  material[PATCHED] = true;
  material.fog = false;
  const defs = (vertex ? '#define ATM_VERTEX\n' : '') + (additive ? '#define ATM_ADDITIVE\n' : '');
  const shadowed = cloudShadow && (material.isMeshLambertMaterial || material.isMeshStandardMaterial || material.isMeshPhongMaterial || material.isMeshToonMaterial);
  const prevCompile = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  const varyings = defs + 'varying vec3 vAtmPos;\n#ifdef ATM_VERTEX\nvarying vec3 vAtmT, vAtmS;\n#endif\n';
  material.onBeforeCompile = function (shader, renderer) {
    prevCompile?.call(this, shader, renderer); // owners may patch the same material first
    Object.assign(shader.uniforms, atmosphereUniforms);
    const vHas = shader.vertexShader.includes('#include <project_vertex>');
    const local = material.isSpriteMaterial ? 'vec3(0.0)' : vHas ? 'transformed' : 'position';
    const world = VERT_WORLD.replace('ATM_LOCAL', local);
    let vs = varyings + (vertex ? ATMOSPHERE_GLSL : '') + shader.vertexShader;
    vs = vHas ? vs.replace('#include <project_vertex>', '#include <project_vertex>\n' + world) : vs.replace(/}\s*$/, world + '}\n');
    shader.vertexShader = vs;
    let fs = shader.fragmentShader;
    if (shadowed) {
      fs = fs.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        /getDirectionalLightInfo\(\s*directionalLight,\s*directLight\s*\);/, (m) => m + '\n\t\tdirectLight.color *= atmCloudShadow(vAtmPos);'));
    }
    fs = fs.replace('#include <tonemapping_fragment>', FRAG_APPLY + '\n#include <tonemapping_fragment>');
    shader.fragmentShader = varyings + ATMOSPHERE_GLSL + fs;
  };
  material.customProgramCacheKey = function () { return `atm:${vertex ? 1 : 0}${additive ? 1 : 0}${shadowed ? 1 : 0}|${prevKey ? prevKey.call(this) : ''}`; };
  material.needsUpdate = true;
  return material;
}

// The haze as computed for this mission, and how much of it the current lens shows.
const air = { ray: new THREE.Vector3(6e-6, 14e-6, 34e-6), mie: new THREE.Vector3(1e-4, 1e-4, 1e-4), k: 1, grey: 0, edge: HAZE_EDGE };
export function setHaze(k, grey = 0, edge = HAZE_EDGE) {
  if (k === air.k && grey === air.grey && edge === air.edge) return;
  air.k = k; air.grey = grey; air.edge = edge; atmosphereUniforms.atmScale.value.z = 1 / edge; atmosphereUniforms.atmBetaR.value.copy(air.ray).multiplyScalar(k); const m = atmosphereUniforms.atmBetaM.value.copy(air.mie).multiplyScalar(k), mean = (m.x + m.y + m.z) / 3;
  m.x += (mean - m.x) * grey; m.y += (mean - m.y) * grey; m.z += (mean - m.z) * grey;
}
/**
 * A long lens looks through kilometres of air at things that fill the picture, and honest haze turns them all the same grey. Film crews wait for a clear day;
 * we thin the air instead: from 38 degrees of view down to 10 it goes to 45 %. Wide lenses and the cockpit see it as it is, and a mission about fog keeps its fog.
 * On a merely hazy day the floor is higher, but not for the longest lenses (tele): what they show is miles away, and was a ghost of itself.
 */
export function lensHaze(fov, visibility) {
  if (!(fov < 38)) return 1;
  const t = Math.max(0, (fov - 10) / 28), v = Math.min(1, Math.max(0, (visibility - 15000) / 7000)), least = 0.8 - 0.35 * v * v * (3 - 2 * v), k = least + (1 - least) * t * t * (3 - 2 * t);
  return k + (Math.min(k, 0.8 - 0.35) - k) * tele(fov, visibility);
}
/** 1 = a lens under 6 degrees on a day that is not about fog, 0 from 12 degrees up. */
const tele = (fov, visibility) => { const t = fov < 12 ? Math.min(1, (12 - fov) / 6) : 0, v = Math.min(1, Math.max(0, (visibility - 16000) / 500)); return t * v; }; // straight, not smooth: a zoom must not pump the haze
/**
 * How far the tint of the haze goes to neutral for such a lens. The desert sites have a green lean that keeps brown hills under blue air from averaging out to lilac;
 * between a long lens and a white orbiter there is nothing brown, and she came out pale green. In clear air the lean does not show and stays.
 */
export function lensGrey(fov, visibility) { return tele(fov, visibility) * 0.85 * (1 - Math.min(1, Math.max(0, (visibility - 22000) / 18000))); }
/**
 * How much of the haze a camera at height y shows. The layer is honest near the ground, but from two miles up one looks down through all of it at once and
 * the whole coast turned pale grey-blue; painters and film crews thin it, so do we: to 45 % between 500 and 2500 m. Far ground still dissolves, that is
 * HAZE_EDGE's doing and it stays. A mission about haze (visibility under 15 km) keeps all of it, up to 22 km some.
 */
export function heightHaze(y, visibility) {
  const t = Math.min(1, Math.max(0, (y - 500) / 2000)), v = Math.min(1, Math.max(0, (visibility - 15000) / 7000));
  return 1 - 0.55 * t * t * (3 - 2 * t) * v * v * (3 - 2 * v);
}

export function setAtmosphere(env) {
  const u = atmosphereUniforms, a = env.air, tex = u.atmTable.value, half = tex.image.data;
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(a.table[i]);
  tex.needsUpdate = true; // same texture object for the life of the page: site switches cannot leak it
  const h = Math.hypot(env.sunDir.x, env.sunDir.z) || 1;
  u.atmSunAz.value.set(env.sunDir.x / h, env.sunDir.z / h);
  u.atmBetaR.value.copy(air.ray.fromArray(a.betaRay)); u.atmBetaM.value.copy(air.mie.fromArray(a.betaMie)); air.k = 1; air.grey = 0; air.edge = HAZE_EDGE;
  u.atmScale.value.set(1 / a.hRay, 1 / a.hMie, 1 / HAZE_EDGE);
  u.atmGlow.value.set(a.glowDir.x, a.glowDir.y, a.glowDir.z, a.glowSharp);
  u.atmGlowColor.value.fromArray(a.glowColor);
  if (env.clouds.kind === 'none') setCloudShadow(null);
}

/** Called by clouds.js. map.r = density over a tile of sky `tile` metres wide. Pass null to switch cloud shadows off. */
export function setCloudShadow(map, tile = 48000, base = 1200, thickness = 700, strength = 0.7, lightDir = null, soft = 0) {
  const u = atmosphereUniforms;
  u.atmCloudMap.value = map || noShadow; u.atmCloudSoft.value = soft;
  u.atmCloudA.value.set(1 / tile, 0, 0, map ? strength : 0);
  const y = lightDir ? Math.max(lightDir.y, 0.12) : 1; // clamp: at sunset shadows would otherwise slide tens of kilometres
  u.atmCloudB.value.set(base, 1 / Math.max(thickness, 50), lightDir ? lightDir.x / y : 0, lightDir ? lightDir.z / y : 0);
}
/** Is this map the one in use? Lets an old world go without switching off the shadows of the new one. */
export const cloudShadowIs = (map) => atmosphereUniforms.atmCloudMap.value === map;
/** Drift of the cloud field in metres (wind): world position = field position + drift. */
export function setCloudOffset(x, z) { atmosphereUniforms.atmCloudA.value.y = x; atmosphereUniforms.atmCloudA.value.z = z; }

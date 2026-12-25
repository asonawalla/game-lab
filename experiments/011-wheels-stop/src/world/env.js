// computeEnv(mission, site, runway) -> env: one plain-data description of the light, air and clouds of a mission.
// Pure (no three, no DOM). Everything lit reads this one object, so the whole scene shares one time of day.
//
// How to light things with it (all colours are LINEAR sRGB {r,g,b} with the energy baked in, so use light intensity 1):
//     dir.position.copy(env.lightDir);  dir.color.copy(env.lightColor);  dir.intensity = 1;       // DirectionalLight: sun by day, moon by night
//     hemi.color.copy(env.ambientSky);  hemi.groundColor.copy(env.ambientGround); hemi.intensity = 1; // HemisphereLight
//     renderer.toneMapping = THREE.ACESFilmicToneMapping;  renderer.toneMappingExposure = env.exposure;
//     setAtmosphere(env)  once per mission, then applyAtmosphere(material) on everything in the world.
//
// Fields
//   sunDir {x,y,z}         unit vector TO the true sun in the world (runway) frame; may point below the ground
//   sunElev, sunAz         rad; azimuth is relative to the runway heading, + = clockwise (right of the nose on landing)
//   sunColor               energy of direct sunlight at the ground, 0 when set
//   moonDir                unit vector TO the moon
//   lightDir, lightColor   the brighter of the two; what a single DirectionalLight should use
//   ambientSky, ambientGround  hemisphere light colours (skylight from above, light bounced from the terrain)
//   zenithColor            the sky straight up seen from the ground, e.g. for window reflections and water
//   exposure               tone mapping exposure
//   night                  0 day .. 1 fully dark. Runway lights matter from about 0.15 up.
//   lights                 0..1 how strongly field lighting should glow (night, dusk, or thick haze)
//   stars                  0..1 star visibility at the ground (the sky itself adds more with altitude)
//   clouds {cover, baseM, topM, kind: 'none'|'cumulus'|'deck', cirrus 0..1}
//   wind {x,z}             m/s at cloud height, for drifting clouds, flags, smoke
//   air                    coefficients and sky table consumed by atmosphere.js
import { clamp, lerp, smoothstep, wrap2Pi, wrapPi } from '../shared/math.js';
import { RAD, KT2MS } from '../shared/units.js';
import { hashSeed } from '../shared/rng.js';
import { skySteps, LUT_W, LUT_H, LUT_D, lutAzimuth } from './scattering.js';

/** Character of the air at each site. albedo lights the haze and undersides from below. */
const SITE_AIR = {
  //    aerosol tint = relative scattering per channel; absorb = how dirty (dust browns the light); hMie = haze layer depth
  //    haze = the same tint for what lies between you and the ground: brown hills behind blue air average out to lilac on a screen, a little more green takes them through grey instead
  //    dusk = colour of the skylight on the ground under a low sun
  ksc: { tint: [1.0, 1.0, 0.99], absorb: 0.03, hMie: 1000, g: 0.76, albedo: [0.10, 0.13, 0.11], sat: 1.22, exposure: 1.0, cirrus: 0.45, cityAz: 262, city: [1.0, 0.62, 0.30], cityAmt: 1.0 },
  edw: { tint: [1.05, 1.0, 0.92], haze: [0.94, 1.32, 0.95], absorb: 0.05, hMie: 900, g: 0.74, albedo: [0.36, 0.29, 0.21], sat: 1.28, exposure: 1.0, cirrus: 0.3, cityAz: 215, city: [1.0, 0.66, 0.36], cityAmt: 0.8 },
  wsh: { tint: [1.02, 1.0, 0.96], haze: [0.96, 1.26, 0.97], dusk: [1.10, 0.97, 0.95], absorb: 0.025, hMie: 850, g: 0.72, albedo: [0.62, 0.60, 0.55], sat: 1.25, exposure: 1.0, cirrus: 0.25, cityAz: 60, city: [1.0, 0.66, 0.36], cityAmt: 0.6 },
};

/** Art direction by sun elevation (degrees).
 *  key: brightness of a white-ish level surface; sky: boost of the sky against the ground; sat: colour richness; warm: pull toward gold;
 *  cap: highlight ceiling of the sky (low = the colour survives next to the sun); floor: moon/airglow base light; exp: exposure. */
const KEYS = [
  // elev  key    sky   sat   warm  cap  floor  exp
  [-24, 0.004, 1.0, 1.10, 0.0, 2.0, 1.00, 1.0],
  [-18, 0.010, 1.0, 1.10, 0.0, 2.0, 1.00, 1.0],
  [-12, 0.040, 1.1, 1.10, 0.0, 1.6, 0.90, 1.0],
  [-8, 0.11, 1.27, 1.10, 0.0, 1.4, 0.60, 1.0],
  [-5, 0.26, 1.34, 1.10, 0.1, 1.3, 0.30, 1.0],
  [-2, 0.52, 1.22, 1.12, 0.3, 1.4, 0.10, 1.0],
  [0, 0.75, 1.1, 1.12, 0.5, 1.6, 0.02, 1.0],
  [3, 1.10, 1.0, 1.10, 0.5, 1.9, 0.0, 1.0],
  [8, 1.75, 1.0, 1.05, 0.3, 2.2, 0.0, 1.0],
  [18, 2.6, 1.15, 1.05, 0.1, 2.6, 0.0, 1.0],
  [35, 3.3, 1.6, 1.10, 0.0, 3.5, 0.0, 1.0],
  [60, 3.7, 2.0, 1.12, 0.0, 4.0, 0.0, 1.0],
  [90, 3.7, 2.2, 1.12, 0.0, 4.0, 0.0, 1.0],
];

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const rgb = (c) => ({ r: c[0], g: c[1], b: c[2] });

function key(elevDeg) {
  let i = 1;
  while (i < KEYS.length - 1 && KEYS[i][0] < elevDeg) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = smoothstep(a[0], b[0], elevDeg);
  return { key: Math.exp(lerp(Math.log(a[1]), Math.log(b[1]), t)), sky: lerp(a[2], b[2], t), sat: lerp(a[3], b[3], t), warm: lerp(a[4], b[4], t), cap: lerp(a[5], b[5], t), floor: lerp(a[6], b[6], t), exposure: lerp(a[7], b[7], t) };
}

/** Sun ecliptic longitude, right ascension, declination (rad) for a day of year; good to about half a degree. */
export function sunPosition(dayOfYear) {
  const g = 2 * Math.PI * (dayOfYear - 3) / 365.25;
  const lambda = 280.0 * RAD + 2 * Math.PI * (dayOfYear - 0.5) / 365.2422 + 0.0334 * Math.sin(g);
  const eps = 23.44 * RAD;
  return { lambda, ra: Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)), dec: Math.asin(Math.sin(eps) * Math.sin(lambda)) };
}

/** Hour angle + declination -> unit vector in the runway frame (+x right, +y up, -z along heading). */
export function skyToWorld(hourAngle, dec, lat, heading, out = {}) {
  const sd = Math.sin(dec), cd = Math.cos(dec), sl = Math.sin(lat), cl = Math.cos(lat), ch = Math.cos(hourAngle);
  const up = sl * sd + cl * cd * ch, east = -cd * Math.sin(hourAngle), north = cl * sd - sl * cd * ch;
  const sh = Math.sin(heading), cH = Math.cos(heading);
  out.x = east * cH - north * sh; out.y = up; out.z = -(east * sh + north * cH);
  return out;
}

const cache = new Map(); // the sky table takes ~50 ms; restarting a mission must not pay it again

export function computeEnv(mission, site, runway) { const job = envSteps(mission, site, runway); let r; do r = job.next(); while (!r.done); return r.value; }

/** The same in slices of a few milliseconds. The result is kept, so computeEnv answers at once afterwards. */
export function* envSteps(mission, site, runway) {
  mission = mission || {};
  const air = SITE_AIR[site?.id] || SITE_AIR.ksc;
  const lat = (site?.lat ?? 28.6) * RAD, heading = runway?.headingTrue ?? 0;
  const tod = Number.isFinite(mission.timeOfDay) ? mission.timeOfDay : 11, day = Number.isFinite(mission.dayOfYear) ? mission.dayOfYear : 100;
  const visibility = clamp(Number.isFinite(mission.visibilityM) ? mission.visibilityM : 30000, 1500, 200000);
  const cl = mission.clouds || {}, cover = clamp(cl.cover ?? 0, 0, 1);

  // --- where the sun and moon are
  const sun = sunPosition(day), hourAngle = (tod - 12) * 15 * RAD;
  const sunDir = skyToWorld(hourAngle, sun.dec, lat, heading);
  const sunElev = Math.asin(clamp(sunDir.y, -1, 1)), sunAz = Math.atan2(sunDir.x, -sunDir.z), elDeg = sunElev / RAD;
  const lst = wrap2Pi(sun.ra + hourAngle); // local sidereal time, turns the star field
  const moon = placeMoon(sun, lst, lat, heading, sunDir, elDeg);

  const year = mission.year || 0; // 0 = today; old fields had fewer lamps
  const cacheKey = [site?.id, year, elDeg.toFixed(2), sunAz.toFixed(3), visibility, cover, cl.baseM, cl.topM, day, tod, heading, mission.wind?.kt, mission.wind?.fromDeg].join('|');
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  // --- physics
  const k = key(elDeg);
  const deck = smoothstep(0.55, 0.92, cover);
  const extMie = Math.max(3.912 / visibility - 1.2e-5, 2e-6);
  // The sky table gets thinner haze than the ground when the sun is low: a real 15 km haze would simply swallow the sunset.
  const lowSun = 1 - smoothstep(2, 22, elDeg);
  const extSky = Math.min(extMie * 0.7, lerp(1.15e-4, 3.6e-5, lowSun));
  const mieExt = air.tint.map((t) => extSky * t), absorbed = [0.6, 1.0, 1.9]; // dust eats blue
  const sky = yield* skySteps({
    sunElev: Math.max(sunElev, -14 * RAD), hRay: 8000, hMie: air.hMie, mieExt, mieSca: mieExt.map((m, c) => m * (1 - air.absorb * absorbed[c])),
    g: air.g, ozone: lerp(0.3, 1.1, lowSun), albedo: air.albedo, // midday ozone only turns the high-altitude limb mauve
  });
  const sunT = sky.sun(20, [0, 0, 0]);

  // --- exposure: scale the physical answer so a level surface lands on the art-directed key brightness
  const eSun = lum(sunT) * Math.max(0, Math.sin(sunElev)), eSky = lum(sky.ambient);
  const K = k.key / Math.max(1e-7, eSun + eSky * 1.15);
  const nightFade = smoothstep(-15, -7, elDeg); // below this the physical twilight is gone and only the floor remains
  const moonUp = smoothstep(-2, 12, moon.elev / RAD) * moon.phase;
  const floor = k.floor;

  const grade = (c, sat, out) => {
    const l = lum(c), w = k.warm;
    const r = Math.max(0, l + (c[0] - l) * sat) * (1 + 0.05 * w), g = Math.max(0, l + (c[1] - l) * sat) * (1 - 0.07 * w), b = Math.max(0, l + (c[2] - l) * sat) * (1 - 0.06 * w);
    out[0] = r; out[2] = b;
    // ACES bends blue toward violet: lean it back to azure, and keep dusk rose rather than purple.
    out[1] = g + 0.10 * Math.max(0, b - g) + 0.5 * Math.max(0, Math.min(r, b) - g);
    return out;
  };

  // --- sky table: grade, soft-compress the glare next to the sun, add the night floor, grey the air under an overcast
  const table = new Float32Array(LUT_W * LUT_H * LUT_D * 4), c = [0, 0, 0], sat = air.sat * k.sat;
  const gain = K * k.sky * nightFade, cap = k.cap;
  const dusk = 1 - smoothstep(-4, 3, elDeg);
  const nightZen = [0.0048, 0.0085, 0.0205], nightHor = [0.0150, 0.0225, 0.0410], moonBoost = 1 + 1.6 * moonUp;
  const baseM = cl.baseM ?? 1200, topM = Math.max(cl.topM ?? baseM + 700, baseM + 50);
  for (let d = 0; d < LUT_D; d++) {
    yield;
    const alt = 28000 * (d / (LUT_D - 1)) ** 2, thin = Math.exp(-alt / 9000);
    const under = deck * (1 - smoothstep(baseM, topM + 200, alt));
    for (let j = 0; j < LUT_H; j++) {
      const v = j / (LUT_H - 1), hz = Math.exp(-v * v * (3.2 + 14 * (1 - thin)));
      // The lowest rows are what distant ground fades to. At dusk the physics says brick red; blue-grey murk under the glow is what we remember.
      const rose = smoothstep(-4, 1, elDeg) * (1 - smoothstep(6, 14, elDeg)) * Math.exp(-v * 3.5); // opposite a low sun the haze goes rose, not tan
      const low = lowSun * (1 - smoothstep(0, 9, j)); // under a low sun the ground haze must stay calmer than the sky above it
      const murk = dusk * (1 - smoothstep(0, 6, j));
      const cool = smoothstep(14, 28, elDeg) * (1 - smoothstep(3, 9, j)); // by day the last two degrees above the horizon are pale blue; the haze layer alone would leave them tan
      for (let i = 0; i < LUT_W; i++) {
        const az = lutAzimuth(i), s = ((d * LUT_H + j) * LUT_W + i) * 3, o = ((d * LUT_H + j) * LUT_W + i) * 4;
        c[0] = sky.data[s] * gain; c[1] = sky.data[s + 1] * gain; c[2] = sky.data[s + 2] * gain;
        const up = dusk * Math.min(1, v * 1.7); c[0] *= 1 - 0.54 * up; c[1] *= 1 - 0.06 * up; c[2] *= 1 + 0.2 * up; // twilight zenith: ozone blue
        grade(c, sat * (1 - 0.32 * lowSun * az ** 2), c);
        if (rose > 0) { const g = lum(c), w = 0.55 * rose * az ** 1.5; c[0] = lerp(c[0], g * 1.14, w); c[1] = lerp(c[1], g * 0.93, w); c[2] = lerp(c[2], g * 1.06, w); }
        if (murk > 0) { const g = lum(c) * 0.9, w = 0.75 * murk; c[0] = lerp(c[0], g * 0.66, w); c[1] = lerp(c[1], g * 1.02, w); c[2] = lerp(c[2], g * 1.42, w); }
        if (low > 0) { const g = lum(c), w = low * lerp(0.86, 0.55, smoothstep(0, 5, elDeg)); c[0] = lerp(c[0], g * 1.16, w); c[1] = lerp(c[1], g * 0.99, w); c[2] = lerp(c[2], g * 0.76, w); }
        if (cool > 0) { const g = lum(c), w = 0.5 * cool; c[0] = lerp(c[0], g * 0.84, w); c[1] = lerp(c[1], g * 1.05, w); c[2] = lerp(c[2], g * 1.22, w); }
        const q = 1 / (1 + lum(c) / (cap * (1 - 0.62 * low))); c[0] *= q; c[1] *= q; c[2] *= q;
        if (under > 0) { const g = lum(c) * lerp(1, 0.6, under); for (let a = 0; a < 3; a++) c[a] = lerp(c[a], g * [0.94, 1.0, 1.08][a], under * 0.85); }
        for (let a = 0; a < 3; a++) c[a] += floor * moonBoost * lerp(nightZen[a] * lerp(0.3, 1, thin), nightHor[a], hz);
        table[o] = c[0]; table[o + 1] = c[1]; table[o + 2] = c[2]; table[o + 3] = 1;
      }
    }
  }
  const at = (d, j, i) => { const o = ((d * LUT_H + j) * LUT_W + i) * 4; return [table[o], table[o + 1], table[o + 2]]; };
  const zen = at(0, LUT_H - 1, 16);

  // --- lights
  const sunOn = smoothstep(-1.2, 0.8, elDeg);
  const sunC = grade([sunT[0] * K, sunT[1] * K, sunT[2] * K], 1.0, [0, 0, 0]).map((x) => x * sunOn);
  const sm = Math.max(1, lum(sunC) / 3.9); for (let a = 0; a < 3; a++) sunC[a] /= sm;
  const moonE = 0.62 * moonUp * floor, moonC = [0.52 * moonE, 0.68 * moonE, 1.0 * moonE];
  const useSun = lum(sunC) >= lum(moonC);
  const amb = grade(sky.ambient.map((x) => x * K * nightFade * (0.55 + 0.45 * k.sky) * (1 + 0.6 * dusk)), 0.9, [0, 0, 0]);
  if (air.dusk) for (let a = 0; a < 3; a++) amb[a] *= lerp(1, air.dusk[a], lowSun);
  for (let a = 0; a < 3; a++) amb[a] += floor * moonBoost * [0.022, 0.034, 0.062][a];
  const direct = useSun ? sunC : moonC, dirY = useSun ? Math.max(0, sunDir.y) : Math.max(0, moon.dir.y);
  const shade = 1 - 0.8 * deck;
  const bounce = air.albedo.map((al, a) => al * (direct[a] * dirY * shade * (1 - 0.35 * cover) + amb[a]) * 0.95 + 0.04 * amb[a]);

  const night = 1 - smoothstep(-8.5, 2.5, elDeg);
  // --- glow lobe: forward scatter round the sun by day, the nearest town's light dome by night
  const glowSun = smoothstep(-7, -1, elDeg);
  const cityA = air.cityAz * RAD - heading;
  const townDir = { x: Math.sin(cityA), y: 0.0, z: -Math.cos(cityA) };
  const peak = Math.max(sunC[0], sunC[1], sunC[2], 1e-3), hazy = smoothstep(60000, 12000, visibility);
  const sunTint = sunC.map((x, a) => lerp(x / peak, [1, 0.72, 0.46][a], 0.6 * lowSun)); // the lobe is a mix of many paths, never as red as the disc
  const glowAmt = elDeg > -1 ? lerp(0.2, 0.7, hazy) * clamp(peak / 3, 0.25, 1) * lerp(1, 0.6, lowSun) : 0;
  const glowColor = glowSun > 0.02 ? sunTint.map((x) => x * glowAmt * sunOn) : air.city.map((x) => x * 0.05 * air.cityAmt * floor);

  const wk = (mission.wind?.kt ?? 8) * KT2MS * 1.4, wa = (mission.wind?.fromDeg ?? 140) * RAD + Math.PI - heading;
  const env = {
    siteId: site?.id || 'ksc', year, timeOfDay: tod, dayOfYear: day, visibility,
    sunDir, sunElev, sunAz, sunColor: rgb(sunC),
    moonDir: moon.dir,
    lightDir: useSun ? sunDir : moon.dir, lightColor: rgb(useSun ? sunC : moonC),
    ambientSky: rgb(amb), ambientGround: rgb(bounce),
    zenithColor: rgb(zen),
    exposure: k.exposure * air.exposure, night,
    lights: clamp(Math.max(smoothstep(0.1, 0.75, night), smoothstep(9000, 3500, visibility) * 0.7, deck * 0.35), 0, 1),
    stars: 1 - smoothstep(-13, -5, elDeg), siderealTime: lst, latitude: lat, heading,
    clouds: { cover, baseM, topM, kind: cover < 0.02 ? 'none' : cover < 0.6 ? 'cumulus' : 'deck', deck, cirrus: clamp(cl.cirrus ?? air.cirrus, 0, 1) },
    wind: { x: Math.sin(wa) * wk, z: -Math.cos(wa) * wk },
    seed: hashSeed(`${site?.id}|${mission.id || ''}|${day}`),
    air: {
      table, hRay: 8000, hMie: air.hMie, betaRay: [5.802e-6 * 1.05, 13.558e-6 * 1.05, 33.1e-6 * 1.05], betaMie: (air.haze || air.tint).map((t) => extMie * t),
      glowDir: glowSun > 0.02 ? sunDir : townDir, glowColor, glowSharp: glowSun > 0.02 ? lerp(60, 26, hazy) : 7,
      groundColor: bounceView(air.albedo, direct, dirY, amb),
      sunHigh: sky.sun(24000, [0, 0, 0]).map((x) => x * K),
      sunCloud: sky.sun(topM, [0, 0, 0]).map((x) => (x * K * (0.55 + 0.45 * smoothstep(-6, 2, elDeg))) / sm),
      sunCirrus: sky.sun(10500, [0, 0, 0]).map((x) => x * K), // still lit, and red, when the ground has lost the sun
    },
  };
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, env);
  return env;
}

/** Radiance of average terrain, for the far ground beyond the terrain mesh. */
function bounceView(albedo, direct, dirY, amb) { return albedo.map((al, a) => al * (direct[a] * dirY + amb[a]) / Math.PI); }

/** Physically consistent moon (phase follows from its place on the ecliptic) but on the most photogenic night of the month. */
function placeMoon(sun, lst, lat, heading, sunDir, elDeg) {
  let best = null, bestScore = -1e9;
  const eps = 23.44 * RAD, dir = { x: 0, y: 0, z: 0 };
  for (let e = 40; e <= 320; e += 10) {
    const l = sun.lambda + e * RAD;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(eps) * Math.sin(l));
    skyToWorld(lst - ra, dec, lat, heading, dir);
    const elev = Math.asin(clamp(dir.y, -1, 1)), az = Math.atan2(dir.x, -dir.z), phase = 0.5 - 0.5 * Math.cos(e * RAD);
    // Ahead and to one side so it rakes the runway and glitters on water, not dead ahead where it would sit behind the HUD.
    const ahead = -Math.abs(Math.abs(wrapPi(az)) / RAD - 38) / 60;
    const score = -Math.abs(elev / RAD - 30) / 18 + ahead + phase * (elDeg < -4 ? 2.4 : 0.6);
    if (score > bestScore) { bestScore = score; best = { dir: { x: dir.x, y: dir.y, z: dir.z }, elev, phase }; }
  }
  return best;
}

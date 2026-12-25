// Every building, once: props.js draws this list and ground.js collides with it. Pure.
//   { name, kind, e, n (m, site frame, centre), w (across), d (along heading), h (m), heading (rad true), tint 0..n, solid }
import { RAD } from '../shared/units.js';
import { makeRng, hashSeed } from '../shared/rng.js';

const CACHE = new Map();

export function buildStructures(site) {
  let list = CACHE.get(site.id);
  if (!list) CACHE.set(site.id, list = MAKERS[site.id](site));
  return list;
}

/** The recovery convoy waits beside the active runway, and a fire truck stands guard near the touchdown zone: [kind, x, z, yaw] in the world frame. */
export function convoy(runway) {
  const X = runway.width / 2 + (runway.style === 'concrete' ? 30 : 48), z0 = -Math.min(runway.length * 0.62, 3100);
  const list = ['suv', 'van', 'fire', 'purge', 'purge', 'stairs', 'suv', 'fire', 'van', 'suv'].map((k, i) => [k, X + 5 + (i % 2) * 5, z0 + i * 15, 0.10 * (i % 3 - 1)]);
  list.push(['fire', -X - 4, -620, Math.PI], ['suv', -X - 5, -604, Math.PI]);
  return list;
}
/** Width, length and how far the middle sits behind the origin (m). */
export const VEHICLE_SIZE = { suv: [2.0, 5.2, 0], van: [2.5, 7.8, 0], fire: [3.0, 10.4, 0], purge: [3.1, 14.4, 0.6], stairs: [2.4, 7.4, 0] };
/** What you hit when you drive into them: {name, x, z, w, d, h}, world frame, aligned with the runway. */
export function parkedBoxes(runway) {
  const X = runway.width / 2 + (runway.style === 'concrete' ? 30 : 48), z0 = -Math.min(runway.length * 0.62, 3100);
  return [{ name: 'the recovery convoy', x: X + 7.5, z: z0 + 67.5, w: 12, d: 145, h: 4 }, { name: 'a fire truck', x: -X - 4.5, z: -613, w: 5, d: 24, h: 4 }];
}

const box = (name, kind, eKm, nKm, w, d, h, headingDeg = 0, more = {}) => ({ name, kind, e: eKm * 1000, n: nKm * 1000, w, d, h, heading: headingDeg * RAD, tint: 0, solid: true, ...more });

/** A loose group of sheds and offices on a street grid. */
function campus(out, site, name, eKm, nKm, headingDeg, cols, rows, pitch, size, height, seed) {
  const rng = makeRng(hashSeed(site.id + name + seed)), a = headingDeg * RAD, s = Math.sin(a), c = Math.cos(a);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (rng() < 0.22) continue;
    const u = (i - (cols - 1) / 2) * pitch + (rng() - 0.5) * pitch * 0.25, v = (j - (rows - 1) / 2) * pitch + (rng() - 0.5) * pitch * 0.25;
    out.push({ name, kind: rng() < 0.3 ? 'shed' : 'box', e: eKm * 1000 + u * c + v * s, n: nKm * 1000 - u * s + v * c, w: size * (0.5 + rng() * 0.9), d: size * (0.4 + rng() * 0.8), h: height * (0.6 + rng() * 0.8), heading: a, tint: Math.floor(rng() * 5), solid: true });
  }
}

const MAKERS = {
  ksc(site) {
    const o = [
      box('the VAB', 'vab', 4.28, -3.20, 158, 218, 160.3, 0),
      box('the Launch Control Center', 'lcc', 4.44, -3.36, 55, 116, 23, 0),
      box('the Orbiter Processing Facility', 'opf', 3.99, -3.03, 62, 100, 29, 90),
      box('the Orbiter Processing Facility', 'opf', 3.99, -3.17, 62, 100, 29, 90),
      box('the Orbiter Processing Facility', 'opf', 4.06, -2.86, 60, 95, 29, 0),
      box('a mobile launcher', 'mlp', 4.62, -2.72, 41, 49, 15, 90),
      box('a mobile launcher', 'mlp', 4.78, -2.72, 41, 49, 15, 90),
      box('the Press Site', 'box', 4.50, -3.66, 28, 42, 9, 0, { tint: 1 }),
      box('the Mate-Demate Device', 'mdd', 1.415, -1.605, 46, 28, 32, 330.2),
      box('the SLF hangar', 'hangar', 1.27, -1.455, 74, 42, 24, 330.2, { tint: 0 }),
      box('the SLF tower', 'tower', 0.400, 0.100, 9, 9, 30, 330.2),
      box('the landing aids building', 'box', 0.455, 0.160, 26, 15, 6, 330.2, { tint: 1 }),
      box('the Saturn V Center', 'shed', 2.38, -1.06, 46, 122, 19, 90, { tint: 0 }),
      box('Launch Pad 39A', 'pad', 8.80, -0.72, 90, 90, 76, 0),
      box('Launch Pad 39B', 'pad', 7.20, 1.36, 90, 90, 76, 0),
      box('the Vertical Integration Facility', 'box', 10.72, -3.95, 40, 40, 87, 0, { tint: 1 }),
      box('Launch Complex 41', 'gantry', 10.90, -3.48, 14, 14, 62, 0),
      box('Launch Complex 40', 'gantry', 11.46, -5.86, 14, 14, 60, 0),
      box('Launch Complex 37', 'gantry', 12.54, -9.22, 16, 16, 100, 0),
      box('a Titan integration building', 'box', 10.35, -6.95, 90, 74, 71, 20, { tint: 0 }),
      box('the Cape Canaveral lighthouse', 'lighthouse', 14.8, -17.2, 9, 9, 46, 0),
    ];
    campus(o, site, 'the VAB area', 4.02, -3.58, 0, 5, 4, 92, 46, 11, 1);
    campus(o, site, 'the VAB area', 4.72, -3.02, 0, 2, 3, 95, 36, 9, 2);
    campus(o, site, 'the industrial area', 4.25, -10.15, 0, 9, 6, 165, 78, 16, 3);
    campus(o, site, 'the Cape industrial area', 9.6, -14.1, 25, 8, 6, 170, 66, 13, 4);
    campus(o, site, 'the visitor complex', 1.2, -10.1, 10, 4, 3, 90, 46, 11, 5);
    campus(o, site, 'Port Canaveral', 8.4, -22.6, 90, 9, 2, 170, 80, 14, 6);
    return o;
  },
  edw(site) {
    const o = [
      box('the Edwards control tower', 'tower', -0.72, 1.93, 11, 11, 44, 238),
      box('Hangar 1600', 'hangar', -0.18, 2.44, 120, 74, 28, 148, { tint: 2 }),
      box('Hangar 1610', 'hangar', -0.42, 2.29, 96, 66, 24, 148, { tint: 1 }),
      box('a flight test hangar', 'hangar', -1.02, 1.90, 96, 60, 22, 148, { tint: 2 }),
      box('a flight test hangar', 'hangar', -1.20, 1.79, 78, 58, 20, 148, { tint: 3 }),
      box('a flight test hangar', 'hangar', -1.42, 1.66, 96, 62, 24, 148, { tint: 1 }),
      box('a flight test hangar', 'hangar', -1.64, 1.52, 78, 56, 20, 148, { tint: 2 }),
      box('a flight test hangar', 'hangar', -1.86, 1.38, 90, 60, 22, 148, { tint: 3 }),
      box('the Benefield anechoic hangar', 'hangar', 0.52, -0.62, 92, 90, 30, 154, { tint: 0 }),
      box('a South Base hangar', 'hangar', 0.70, -0.545, 60, 50, 18, 154, { tint: 3 }),
      box('the Mate-Demate Device', 'mdd', -0.055, 5.44, 46, 28, 32, 90),
      box('the Shuttle hangar', 'hangar', -0.375, 5.34, 58, 52, 24, 90, { tint: 0 }),
      box('the Dryden main building', 'hangar', -0.40, 5.10, 160, 56, 21, 90, { tint: 0 }),
      box('a Dryden hangar', 'hangar', -0.385, 4.88, 72, 50, 19, 90, { tint: 1 }),
      box('a Dryden hangar', 'hangar', -0.385, 4.70, 72, 48, 18, 90, { tint: 0 }),
      box('the Dryden tower', 'box', -0.44, 5.22, 14, 14, 24, 90, { tint: 1 }),
      box('a radome', 'radome', -0.62, 5.42, 15, 15, 17, 0),
      box('a radome', 'radome', -0.68, 5.36, 12, 12, 14, 0),
      box('a water tank', 'tank', -1.75, 2.55, 14, 14, 36, 0),
      box('a North Base hangar', 'hangar', 1.25, 9.55, 60, 44, 15, 152, { tint: 3 }),
      box('a North Base hangar', 'hangar', 1.42, 9.65, 48, 40, 13, 152, { tint: 2 }),
    ];
    campus(o, site, 'the main base', -1.55, 2.55, 58, 11, 4, 120, 52, 9, 1);
    campus(o, site, 'the main base', -2.85, 1.9, 58, 6, 6, 130, 46, 8, 2);
    campus(o, site, 'Dryden', -0.62, 5.0, 0, 3, 7, 85, 38, 9, 3);
    campus(o, site, 'Plant 42', -20.5, -30.2, 80, 8, 2, 230, 120, 24, 4);
    return o;
  },
  wsh(site) {
    const o = [
      box('the Space Harbor tower', 'tower', -1.33, -3.17, 6, 6, 14, 187),
      box('the Space Harbor crew building', 'box', -1.42, -3.13, 14, 28, 4, 187, { tint: 0 }),
      box('a trailer', 'box', -1.47, -3.20, 4, 16, 4, 187, { tint: 1 }),
      box('a trailer', 'box', -1.49, -3.20, 4, 16, 4, 187, { tint: 0 }),
      box('a trailer', 'box', -1.51, -3.20, 4, 16, 4, 187, { tint: 0 }),
      box('the fire station', 'shed', -1.36, -3.26, 16, 24, 7, 187, { tint: 3 }),
      box('a water tank', 'tank', -1.53, -3.10, 8, 8, 13, 0),
      box('a Holloman hangar', 'hangar', 29.1, -10.1, 90, 60, 22, 90, { tint: 2 }),
    ];
    campus(o, site, 'Holloman', 29.6, -10.3, 0, 5, 7, 150, 70, 14, 1);
    campus(o, site, 'the range headquarters', -6.1, -62.0, 0, 7, 6, 150, 52, 11, 2);
    return o;
  },
};

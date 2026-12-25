// Where things are. Pure data plus the two frames and the exact conversions between them.
//   site frame  : metres east (e) and north (n) of the site origin, which is the midpoint of the main runway
//   world frame : metres right (x), up (y) and back (z) of the active landing threshold; see shared/state.js
import { RAD } from '../shared/units.js';
import { kscGeo } from './geo/ksc.js';
import { edwGeo } from './geo/edw.js';
import { wshGeo } from './geo/wsh.js';

/** Degrees to site metres on the WGS84 ellipsoid, linearised at the site origin (good to about 0.1 % over the approach area). */
export function latLonToGeo(site, lat, lon, out = {}) {
  const p = site.lat * RAD;
  const mLat = 111132.954 - 559.822 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
  const mLon = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p);
  out.e = (lon - site.lon) * mLon; out.n = (lat - site.lat) * mLat;
  return out;
}

/** Site metres to world metres for a landing on this runway. */
export function geoToWorld(site, runway, e, n, out = {}) {
  const r = typeof runway === 'object' ? runway : site.runways[runway];
  const de = e - r.threshold.e, dn = n - r.threshold.n;
  out.x = de * r.cos - dn * r.sin;
  out.z = -de * r.sin - dn * r.cos;
  return out;
}

/** Inverse of geoToWorld. */
export function worldToGeo(site, runway, x, z, out = {}) {
  const r = typeof runway === 'object' ? runway : site.runways[runway];
  out.e = r.threshold.e + x * r.cos - z * r.sin;
  out.n = r.threshold.n - x * r.sin - z * r.cos;
  return out;
}

/**
 * One strip of ground with two landing directions.
 * mid = {e,n} of its centre in the site frame, hdg = true heading (deg) when landing on `ids[0]`.
 */
function strip(runways, ids, mid, hdg, o) {
  const s = { ids, e: mid.e, n: mid.n, heading: hdg * RAD, ...o };
  for (let k = 0; k < 2; k++) {
    const id = ids[k];
    const h = ((hdg + 180 * k) % 360) * RAD, sin = Math.sin(h), cos = Math.cos(h);
    runways[id] = {
      id, headingTrue: h, sin, cos, length: o.length, width: o.width, overrun: o.overrun, surface: o.surface, style: o.style,
      threshold: { e: mid.e - sin * o.length / 2, n: mid.n - cos * o.length / 2 }, strip: s, end: k,
    };
  }
  return s;
}

/** One pass of corner cutting (Chaikin), end points kept: turns survey points into something you could drive. */
function roundCorners(p) {
  if (p.length < 3) return p;
  const out = [p[0]];
  for (let i = 1; i + 1 < p.length; i++) for (const [a, k] of [[p[i - 1], 0.25], [p[i + 1], 0.25]]) {
    const l = Math.hypot(a[0] - p[i][0], a[1] - p[i][1]), t = Math.min(k, 400 / l); // long straights stay straight
    out.push([p[i][0] + (a[0] - p[i][0]) * t, p[i][1] + (a[1] - p[i][1]) * t]);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Convert the hand-placed lat/lon lists of a geo module into site metres. */
function resolve(site, geo) {
  const p = ([a, b]) => { if (b > -75) return [a * 1000, b * 1000]; const o = latLonToGeo(site, a, b); return [o.e, o.n]; }; // [km, km] or [lat, lon]
  const poly = (list) => list.map((o) => ({ ...o, poly: o.poly.map(p) }));
  site.water = poly(geo.water);
  site.islands = poly(geo.islands || []);
  site.land = poly(geo.land);
  site.beach = geo.beach || 0;
  site.dry = (geo.dry || []).map(([e, n, r]) => ({ e: e * 1000, n: n * 1000, r: r * 1000 }));
  const ring = ([lat, lon, r]) => { const c = p([lat, lon]); return Array.from({ length: 33 }, (_, i) => [c[0] + r * Math.cos(i * Math.PI / 16), c[1] + r * Math.sin(i * Math.PI / 16)]); };
  site.roads = (geo.roads || []).map((o) => ({ ...o, pts: o.ring ? ring(o.ring) : roundCorners(roundCorners(o.pts.map(p))) }));
  site.ridges = (geo.ridges || []).map((o) => ({ ...o, pts: o.pts.map((q) => { const [e, n] = p(q); return { e, n, h: q[2], wl: q[3], wr: q[4] }; }) }));
  site.wild = (geo.wild || []).map(([e, n, r]) => ({ e: e * 1000, n: n * 1000, r: r * 1000 }));
  site.pads = (geo.pads || []).map((o) => {
    if (o.poly) return { ...o, poly: o.poly.map(p) };
    if (o.oct) { const c = p(o.oct), r = o.oct[2]; return { ...o, poly: Array.from({ length: 8 }, (_, i) => [c[0] + r * Math.cos((i + 0.5) * Math.PI / 4), c[1] + r * Math.sin((i + 0.5) * Math.PI / 4)]) }; }
    const a = p(o.strip[0]), b = p(o.strip[1]), w = o.strip[2] / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / l * w, y = (b[1] - a[1]) / l * w;
    return { ...o, poly: [[a[0] - y, a[1] + x], [b[0] - y, b[1] + x], [b[0] + y, b[1] - x], [a[0] + y, a[1] - x]] };
  });
}

const FT = 0.3048;
export const SITES = {
  ksc: { id: 'ksc', name: 'Kennedy Space Center', short: 'KSC', place: 'Florida', lat: 28.61484, lon: -80.69437, elevation: 2.6, offRunway: 'grass', runways: {}, strips: [] },
  edw: { id: 'edw', name: 'Edwards Air Force Base', short: 'EDW', place: 'California', lat: 34.90543, lon: -117.88371, elevation: 704, offRunway: 'sand', runways: {}, strips: [] },
  wsh: { id: 'wsh', name: 'White Sands Space Harbor', short: 'WSSH', place: 'New Mexico', lat: 32.9427, lon: -106.4201, elevation: 1193, offRunway: 'sand', runways: {}, strips: [] },
};

{ // Runways, from docs/research/missions.md section 3.1. strips[0] is the site origin. Strips registered in {} are painted but too short to land an orbiter on.
  const { ksc, edw, wsh } = SITES;
  const km = (e, n) => ({ e: e * 1000, n: n * 1000 }), W = 300 * FT;
  const lake = { width: W, surface: 'lakebed', style: 'lakebed', lanes: 1 };
  ksc.strips.push(strip(ksc.runways, ['15', '33'], km(0, 0), 150.2, { length: 15000 * FT, width: W, overrun: 305, surface: 'runway', style: 'concrete' }));
  edw.strips.push(
    strip(edw.runways, ['22', '04'], km(0, 0), 238.1, { length: 15024 * FT, width: W, overrun: 300, surface: 'runway', style: 'concrete' }),
    strip(edw.runways, ['17', '35'], km(3.15, -3.0), 189, { ...lake, length: 11900, overrun: 1000, lanes: 3 }),
    strip(edw.runways, ['23', '05'], km(3.0, 5.45), 244, { ...lake, length: 6760, overrun: 600 }),
    strip(edw.runways, ['15', '33'], km(2.1, 3.55), 168, { ...lake, length: 8990, overrun: 500 }),
    strip(edw.runways, ['18', '36'], km(2.25, 6.55), 199, { ...lake, length: 7040, overrun: 300, lanes: 3 }),
    strip(edw.runways, ['07', '25'], km(2.2, -6.8), 84, { ...lake, length: 7040, overrun: 300 }),
    strip({}, ['09', '27'], km(1.3, -8.0), 111, { ...lake, length: 3040, overrun: 200 }),
    strip({}, ['12', '30'], km(2.5, 3.9), 136, { ...lake, length: 2815, overrun: 0, lanes: 2 }),
  );
  edw.compassRose = { e: 1000, n: 5400, r: 610, twist: 14 * RAD }; // still points at the magnetic north of the 1950s
  const gyp = { width: W, surface: 'sand', style: 'gypsum' };
  wsh.strips.push(
    strip(wsh.runways, ['17', '35'], km(0, 0), 187.2, { ...gyp, length: 15000 * FT, overrun: 10000 * FT }),
    strip(wsh.runways, ['23', '05'], km(-0.495, -0.1), 244.3, { ...gyp, length: 15000 * FT, overrun: 10000 * FT }),
    strip(wsh.runways, ['20', '02'], km(-1.7, 1.25), 219, { ...gyp, length: 5900, width: 61, overrun: 0 }),
  );
  resolve(ksc, kscGeo); resolve(edw, edwGeo); resolve(wsh, wshGeo);
}

// What the wheels are standing on. Pure. Uses the same geography and noise as the pictures, so the sim agrees with the eye.
import { SITES, geoToWorld, worldToGeo } from './sites.js';
import { createRelief } from './relief.js';
import { polyDistance, edgeNoise, pondDistance, landPond, islandCover, laneDistance, LAYERS, UNITS } from './bake.js';
import { buildStructures, parkedBoxes } from './structures.js';

export const SURFACE = Object.freeze({ RUNWAY: 'runway', OVERRUN: 'overrun', SHOULDER: 'shoulder', GRASS: 'grass', LAKEBED: 'lakebed', SAND: 'sand', WATER: 'water', TREES: 'trees' });

/** Paved shoulder beyond the runway edge (m). */
export const SHOULDER_W = 15;
/** Kennedy's drainage moat, metres either side of the centreline. The baker and the shaders use the same numbers. */
export const MOAT = { inner: 172, outer: 200, past: 330 };
/** Cover from which open scrub becomes woods: flora.js plants real trees above it, and the sim stops an orbiter there. */
export const WOODS = 0.5;
/** Tree cover the painter gives each kind of land, for the kinds that replace what grew there. */
const LAND_COVER = { urban: 0.35, marsh: 0.12, hammock: 0.95, grove: 0.3, farm: 0.05 };

const RELIEF = new Map();
/** heightAt(e,n) of a site, cached. null where the country is flat (Florida). */
export function siteRelief(site) {
  if (!site.ridges.length) return null;
  let r = RELIEF.get(site.id);
  if (!r) RELIEF.set(site.id, r = createRelief(site.ridges, site.strips.map((s) => {
    const l = s.length / 2, sn = Math.sin(s.heading), cs = Math.cos(s.heading);
    return { e0: s.e - sn * l, n0: s.n - cs * l, e1: s.e + sn * l, n1: s.n + cs * l };
  }), site.wild));
  return r;
}

/** Distance (m) to an open line [[e,n],...]. */
function lineDistance(p, x, y) {
  let best = 1e30;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1][0], ay = p[i - 1][1], dx = p[i][0] - ax, dy = p[i][1] - ay; let t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - ax - t * dx, ey = y - ay - t * dy, d = ex * ex + ey * ey; if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const inBox = (b, e, n) => e >= b[0] && e <= b[1] && n >= b[2] && n <= b[3];
function boxed(list, pad) {
  return list.map((o) => {
    let a = 1e12, b = -1e12, c = 1e12, d = -1e12;
    for (const [e, n] of o.poly) { a = Math.min(a, e); b = Math.max(b, e); c = Math.min(c, n); d = Math.max(d, n); }
    const p = pad(o);
    return { o, box: [a - p, b + p, c - p, d + p] };
  });
}

export function createGround(siteId, runwayId) {
  const site = SITES[siteId] || SITES.ksc, runway = site.runways[runwayId] || Object.values(site.runways)[0];
  const relief = siteRelief(site), half = runway.width / 2, isKsc = site.id === 'ksc';
  const water = boxed(site.water, (w) => w.rough * 1.4), isles = boxed(site.islands, (w) => w.rough * 1.4);
  const marsh = boxed(site.land.filter((l) => l.cls === 'marsh'), (l) => l.rough * 1.4), playa = boxed(site.land.filter((l) => l.cls === 'playa'), (l) => l.rough * 1.4);
  const wood = boxed(site.land.filter((l) => l.cls === 'forest'), (l) => l.rough);
  const cover = isKsc ? boxed(site.land.filter((l) => l.cls in LAND_COVER), (l) => l.rough + l.soft) : [];
  const roads = isKsc ? boxed(site.roads.map((r) => ({ poly: r.pts, w: r.w })), (r) => r.w) : [], pads = isKsc ? boxed(site.pads, () => 4) : [];
  const g = { e: 0, n: 0 }, w = { x: 0, z: 0 }, isle = { v: 0 };
  // structures as world-frame boxes [x, z, cos, sin, halfW, halfD, height]
  const boxes = buildStructures(site).filter((s) => s.solid !== false).map((s) => {
    geoToWorld(site, runway, s.e, s.n, w);
    const a = s.heading - runway.headingTrue; // clockwise from -z
    return { name: s.name, x: w.x, z: w.z, c: Math.cos(a), s: Math.sin(a), hw: s.w / 2, hd: s.d / 2, h: s.h, r: Math.hypot(s.w, s.d) / 2 };
  });
  for (const b of parkedBoxes(runway)) boxes.push({ name: b.name, x: b.x, z: b.z, c: 1, s: 0, hw: b.w / 2, hd: b.d / 2, h: b.h, r: Math.hypot(b.w, b.d) / 2 });
  let roof = 0;
  for (const b of boxes) roof = Math.max(roof, b.h);

  const edge = (o, e, n) => { const d = polyDistance(o.poly, e, n); return o.rough ? d + o.rough * edgeNoise(e, n, o.scale) : d; };
  const inside = (list, e, n) => { for (let i = 0; i < list.length; i++) if (inBox(list[i].box, e, n) && edge(list[i].o, e, n) > 0) return true; return false; };

  /** Metres past the nearer end of another strip (- = on it), or 1e9 beside it. */
  function onStrip(s, e, n) {
    const de = e - s.e, dn = n - s.n, sn = Math.sin(s.heading), cs = Math.cos(s.heading);
    return Math.abs(de * cs - dn * sn) <= s.width / 2 ? Math.abs(de * sn + dn * cs) - s.length / 2 : 1e9;
  }

  /** Do trees stand here? The painter's own recipe, layer by layer: wild cover, land use on top, then pavement and the lanes under the finals. */
  function wooded(x, z, e, n) {
    if (laneDistance(site, e, n) > -12) return false;
    const reach = LAYERS[0].size / 2; let v = islandCover(e, n, x < reach && x > -reach && z < reach && z > -reach ? 0 : 1, isle).v; if (isle.track < UNITS.clear) return false;
    for (let i = 0; i < cover.length; i++) {
      const o = cover[i].o; if (!inBox(cover[i].box, e, n)) continue;
      const f = Math.max(o.soft, 24), t = Math.min(1, Math.max(0, (edge(o, e, n) + f) / (2 * f))); v += (LAND_COVER[o.cls] - v) * t * t * (3 - 2 * t) * (o.dens || 1);
    }
    if (!(v > WOODS)) return false;
    for (let i = 0; i < roads.length; i++) if (inBox(roads[i].box, e, n) && lineDistance(roads[i].o.poly, e, n) < roads[i].o.w / 2 + 4) return false;
    for (let i = 0; i < pads.length; i++) if (inBox(pads[i].box, e, n) && polyDistance(pads[i].o.poly, e, n) > -4) return false;
    return true;
  }

  return {
    site, runway,

    /** Terrain height (m above the runway). Exactly 0 within 8 km of any runway of the site. */
    heightAt(x, z) {
      if (!relief || (x * x < 4e7 && z > -5000 && z < 5000)) return 0;
      worldToGeo(site, runway, x, z, g);
      return relief(g.e, g.n);
    },

    surfaceAt(x, z) {
      const d = -z, ax = x < 0 ? -x : x, L = runway.length, O = runway.overrun;
      if (ax <= half) { if (d >= 0 && d <= L) return SURFACE.RUNWAY; if (d >= -O && d <= L + O) return SURFACE.OVERRUN; }
      if (ax <= half + SHOULDER_W && d >= -O && d <= L + O) return SURFACE.SHOULDER;
      worldToGeo(site, runway, x, z, g);
      const e = g.e, n = g.n;
      if (isKsc) {
        if (ax >= MOAT.inner && ax <= MOAT.outer && d > -MOAT.past && d < L + MOAT.past) return SURFACE.WATER;
        if (ax < MOAT.inner && d > -520 && d < L + 520) return SURFACE.GRASS;
      }
      for (let i = 0; i < site.strips.length; i++) { // the other runways are prepared ground too, whichever one the mission wanted
        const s = site.strips[i]; if (s === runway.strip) continue;
        const past = onStrip(s, e, n); if (past <= 0) return s.style === 'lakebed' ? SURFACE.LAKEBED : SURFACE.RUNWAY; if (past <= s.overrun && s.style !== 'lakebed') return SURFACE.OVERRUN;
      }
      if (inside(water, e, n) && !inside(isles, e, n)) return SURFACE.WATER;
      if (isKsc) {
        if (inside(marsh, e, n)) return pondDistance(e, n) > 0 ? SURFACE.WATER : SURFACE.GRASS;
        if (landPond(site, e, n) > 0) return SURFACE.WATER;
        return wooded(x, z, e, n) ? SURFACE.TREES : SURFACE.GRASS;
      }
      if (playa.length && inside(playa, e, n)) return SURFACE.LAKEBED;
      if (wood.length && inside(wood, e, n)) return SURFACE.TREES;
      return SURFACE.SAND;
    },

    /** Name of the building a sphere touches, or null. */
    hitsStructure(x, y, z, radius) {
      if (y - radius > roof) return null;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i], dx = x - b.x, dz = z - b.z, reach = b.r + radius;
        if (dx > reach || dx < -reach || dz > reach || dz < -reach || y - radius > b.h) continue;
        const u = Math.abs(dx * b.c + dz * b.s) - b.hw, v = Math.abs(dz * b.c - dx * b.s) - b.hd, q = y - b.h;
        const a = u > 0 ? u : 0, c = v > 0 ? v : 0, k = q > 0 ? q : 0;
        if (a * a + c * c + k * k <= radius * radius) return b.name;
      }
      return null;
    },
  };
}

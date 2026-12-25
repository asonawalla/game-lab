// Mountains. Pure. One function shared by the sim (collision), the terrain mesh and the slope map, so what you see is what you hit.
import { noise2, ridged } from './noise.js';

/** Hills start no closer than this to any runway (m): the approach, flare and rollout are always over flat ground. */
const FLAT_RADIUS = 8000, FLAT_BLEND = 3500;

/**
 * @param ridges [{gully, strata, pts:[{e,n,h,wl,wr}]}] in site metres
 * @param strips runway centre lines [{e0,n0,e1,n1}] kept flat
 * @param wild [{e,n,r}] discs of anonymous basin-and-range country that keep the far desert from being a table
 * @returns heightAt(e,n) >= 0 in metres, exactly 0 on the flats
 */
export function createRelief(ridges, strips, wild = []) {
  const segs = [];
  let bx0 = Infinity, bx1 = -Infinity, bn0 = Infinity, bn1 = -Infinity;
  for (const r of ridges) {
    for (let i = 0, run = 0; i + 1 < r.pts.length; i++) {
      const a = r.pts[i], b = r.pts[i + 1], de = b.e - a.e, dn = b.n - a.n, len = Math.hypot(de, dn), w = Math.max(a.wl, a.wr, b.wl, b.wr) * 1.75;
      const s = { r, a, b, ue: de / len, un: dn / len, len, run, e0: Math.min(a.e, b.e) - w, e1: Math.max(a.e, b.e) + w, n0: Math.min(a.n, b.n) - w, n1: Math.max(a.n, b.n) + w, first: i === 0, last: i + 2 === r.pts.length };
      segs.push(s); run += len;
      bx0 = Math.min(bx0, s.e0); bx1 = Math.max(bx1, s.e1); bn0 = Math.min(bn0, s.n0); bn1 = Math.max(bn1, s.n1);
    }
  }
  const N = segs.length;
  for (const w of wild) { bx0 = Math.min(bx0, w.e - w.r); bx1 = Math.max(bx1, w.e + w.r); bn0 = Math.min(bn0, w.n - w.r); bn1 = Math.max(bn1, w.n + w.r); }

  function wildHeight(e, n) {
    let m = 0;
    for (let i = 0; i < wild.length; i++) { const w = wild[i], x = e - w.e, y = n - w.n, d = 1 - (x * x + y * y) / (w.r * w.r); if (d > m) m = d; }
    if (m <= 0) return 0;
    m = m * 3; if (m > 1) m = 1;
    const c = noise2((e + 0.35 * n) / 17000 + 3.3, (n - 0.35 * e) / 52000) + 0.4 * noise2(e / 9000, n / 14000 + 8.1) - 0.08;
    return c <= 0 ? 0 : m * Math.min(1, c * 2.6) * (260 + 900 * ridged((e * 0.87 + n * 0.5) / 7400, (n * 0.87 - e * 0.5) / 10500, 3));
  }

  function flatness(e, n) { // 0 near a runway .. 1 in the hills
    let best = 1e18;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i], de = s.e1 - s.e0, dn = s.n1 - s.n0;
      let t = ((e - s.e0) * de + (n - s.n0) * dn) / (de * de + dn * dn); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const x = e - s.e0 - t * de, y = n - s.n0 - t * dn, d = x * x + y * y;
      if (d < best) best = d;
    }
    if (best <= FLAT_RADIUS * FLAT_RADIUS) return 0;
    const t = (Math.sqrt(best) - FLAT_RADIUS) / FLAT_BLEND;
    return t >= 1 ? 1 : t * t * (3 - 2 * t);
  }

  /** Could there be relief within r metres? Cheap and conservative, steers the mesh refinement. */
  heightAt.near = (e, n, r) => {
    for (let i = 0; i < N; i++) { const s = segs[i]; if (e > s.e0 - r && e < s.e1 + r && n > s.n0 - r && n < s.n1 + r) return true; }
    for (let i = 0; i < wild.length; i++) { const w = wild[i]; if (Math.hypot(e - w.e, n - w.n) < w.r + r) return true; }
    return false;
  };
  return heightAt;

  function heightAt(e, n) {
    if (!(e > bx0 && e < bx1 && n > bn0 && n < bn1)) return 0;
    let top = 0, fan = 0, warped = false, qe = 0, qn = 0, crag = null, rough = 0;
    for (let i = 0; i < N; i++) {
      const s = segs[i];
      if (e < s.e0 || e > s.e1 || n < s.n0 || n > s.n1) continue;
      if (!warped) { // bend the straight crest segments into something a river system could have made
        warped = true;
        qe = e + 900 * noise2(e / 5200 + 3.1, n / 5200) + 320 * noise2(e / 1500, n / 1500 + 9.7);
        qn = n + 900 * noise2(e / 5200 - 8.2, n / 5200 + 4.4) + 320 * noise2(e / 1500 + 5.5, n / 1500);
      }
      const x = qe - s.a.e, y = qn - s.a.n;
      let along = x * s.ue + y * s.un, t = along / s.len;
      const side = x * s.un - y * s.ue; // + = right of the crest direction
      let d;
      if (t < 0) { d = Math.sqrt(x * x + y * y); t = 0; } else if (t > 1) { const p = qe - s.b.e, q = qn - s.b.n; d = Math.sqrt(p * p + q * q); t = 1; } else d = side < 0 ? -side : side;
      const k = side < 0 ? s.a.wl + (s.b.wl - s.a.wl) * t : s.a.wr + (s.b.wr - s.a.wr) * t;
      const u = d / k;
      if (u >= 1.75) continue;
      const h = s.a.h + (s.b.h - s.a.h) * t;
      const f = h * 0.085 * (1 - u / 1.75) * (1 - u / 1.75); // alluvial apron
      if (f > fan) fan = f;
      if (u >= 1) continue;
      // Gullies run down the slope: noise stretched across the crest, with free-running detail on top.
      const g = s.r.gully, L = s.run + along;
      const v = 1 - u, body = v * v * (0.45 + 0.55 * v) + v * 0.18;
      if (h * body * (0.861 + 0.651 * (1.25 - 0.5 * v)) + 6 <= top) continue; // even the highest crest here would stay below what is there already
      const spur = ridged(L / g + 0.35 * noise2(qe / g, qn / g), side / (g * 2.6) + 7.7, 3);
      if (s.r !== crag) { crag = s.r; rough = ridged(qe / (g * 1.15) + 13.7, qn / (g * 1.15), 4); } // the same for all segments of a ridge
      let m = h * body * (0.42 + 0.62 * spur * (1.25 - 0.5 * v) + 0.42 * rough);
      if (s.r.strata) { const b = 95, q = m / b, fl = Math.floor(q), fr = q - fl; m = b * (fl + fr * fr * (3 - 2 * fr) * 0.55 + fr * 0.45); } // banded limestone ledges
      if (m > top) top = m;
    }
    let h = (top > fan ? top : fan) + 0.35 * (top < fan ? top : fan);
    if (wild.length) { const q = wildHeight(e, n); if (q > h) h = q; }
    if (h === 0) return 0;
    const f = flatness(e, n);
    return f === 0 ? 0 : h * f;
  }
}

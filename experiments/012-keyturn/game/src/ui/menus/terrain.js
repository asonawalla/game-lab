// The campaign map's ground: flat steps of height, painted once into a canvas.
const SEA = [18, 42, 40], SHALLOW = [26, 56, 52], LAND = [[62, 92, 74], [74, 106, 84], [87, 120, 95], [101, 134, 107]];

const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = smooth(x - x0), v = smooth(y - y0);
  const a = hash(x0, y0), b = hash(x0 + 1, y0), c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// spots: [{x, y}] in px. Land is guaranteed under every spot. The last picture is kept, because the page is opened far more often than it changes size.
let last = null;
export function paintTerrain(canvas, w, h, spots, dpr = 1) {
  const key = [w, h, dpr].join(), copy = (from, to) => { to.width = from.width; to.height = from.height; to.getContext('2d').drawImage(from, 0, 0); return to; };
  if (last?.key === key) return copy(last.pic, canvas);
  const STEP = 5, gw = Math.ceil(w / STEP) + 3, gh = Math.ceil(h / STEP) + 3, H = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = i * STEP, y = j * STEP; let near = 0;
    for (const s of spots) near = Math.max(near, Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / 6500));
    H[j * gw + i] = (noise(x / 96 + 7, y / 96 + 3) * 0.6 + noise(x / 44 + 20, y / 44) * 0.27 + noise(x / 20, y / 20 + 9) * 0.13) * 0.72 + near * 0.3 - 0.06;
  }
  const W = Math.round(w * dpr), HH = Math.round(h * dpr); canvas.width = W; canvas.height = HH;
  const g = canvas.getContext('2d'), img = g.createImageData(W, HH), px = img.data, shore = 0.4, step = 0.11;
  // One flat colour per step, blended over a single pixel where two steps meet.
  const tone = (z) => (z < shore - 0.05 ? SEA : z < shore ? SHALLOW : LAND[Math.min(LAND.length - 1, Math.floor((z - shore) / step))]);
  for (let j = 0; j < HH; j++) {
    const fy = j / dpr / STEP, y0 = fy | 0, v = fy - y0;
    for (let i = 0; i < W; i++) {
      const fx = i / dpr / STEP, x0 = fx | 0, u = fx - x0, k = y0 * gw + x0, a = H[k], b = H[k + 1], c = H[k + gw], d = H[k + gw + 1];
      const z = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v, slope = (Math.abs(b - a + (a - b - c + d) * v) + Math.abs(c - a + (a - b - c + d) * u)) / (STEP * dpr) / 2;
      const p = tone(z - slope), q = tone(z + slope), at = (j * W + i) * 4;
      px[at] = (p[0] + q[0]) / 2; px[at + 1] = (p[1] + q[1]) / 2; px[at + 2] = (p[2] + q[2]) / 2; px[at + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0); last = { key, pic: copy(canvas, document.createElement('canvas')) };
}

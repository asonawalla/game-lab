// A small picture of a map, drawn from the map data.
import { X, Z, HEX_R, CELLS, ROW } from '../../sim/hex.js';
import { getMap } from '../../sim/maps.js';

// ground, ground alternate, rock top, rock side, ground side
const THEMES = {
  salt: ['#e6d6ae', '#dccb9f', '#b59b72', '#7f6a4a', '#a08a5e'],
  rust: ['#d98f5a', '#cf844f', '#9a4d2c', '#66301a', '#8d4a28'],
  delta: ['#93b36b', '#88a960', '#6d7f4a', '#475531', '#566f38'],
  tundra: ['#dfe9ea', '#d1dfe1', '#93a7ae', '#62767e', '#8ea3aa'],
  night: ['#5e739c', '#546890', '#333f63', '#1f2842', '#2d3a5c'],
};
const f = (n) => +n.toFixed(1);
const S = 10, FLAT = 0.84, r = HEX_R * S; // px per world unit; how far the table leans away
const hexPath = (x, y, k = 0.95) => { let d = ''; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2; d += (i ? 'L' : 'M') + f(x + Math.cos(a) * r * k) + ' ' + f(y + Math.sin(a) * r * k * FLAT); } return d + 'Z'; };
const skirt = (x, y, up, k = 0.95) => { const w = Math.cos(Math.PI / 6) * r * k, lo = r * k * FLAT * 0.5, tip = r * k * FLAT; return `M${f(x - w)} ${f(y - up)}V${f(y + lo)}L${f(x)} ${f(y + tip)}L${f(x + w)} ${f(y + lo)}V${f(y - up)}Z`; };
const cache = {};

export function mapThumb(id) {
  if (cache[id]) return cache[id];
  const m = getMap(id), [g1, g2, rockTop, rockSide, rim] = THEMES[m.theme], out = { base: '', ground: '', items: '' };
  for (let i = 0; i < CELLS; i++) {
    const x = X[i] * S, y = Z[i] * S * FLAT, t = m.terrain[i];
    out.base += `<path d="${skirt(x, y, 0)}" transform="translate(0 5)" fill="${rim}"/>`;
    if (t === '~') { out.ground += `<path d="${hexPath(x, y)}" fill="#2f7f94"/><path d="${hexPath(x, y + 1.6, 0.8)}" fill="#46a3b5"/>`; continue; }
    out.ground += `<path d="${hexPath(x, y)}" fill="${ROW[i] & 1 ? g2 : g1}"/>`;
    if (t === '#') { const up = 8 + ((i * 7) % 4); out.items += `<path d="${skirt(x, y, up, 0.9)}" fill="${rockSide}"/><path d="${hexPath(x, y - up, 0.9)}" fill="${rockTop}"/>`; }
    else if (t === '+') out.items += [[-4.5, 1], [3.5, -2.5], [1.5, 4]].map(([dx, dy]) => `<ellipse cx="${f(x + dx)}" cy="${f(y + dy + 1.8)}" rx="4.200" ry="2.600" fill="${rockSide}"/><ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="4" ry="3" fill="${rockTop}"/>`).join('');
    else if (t === 'S') out.items += `<path d="${hexPath(x, y + 1, 0.98)}" fill="#33423b"/><path d="${hexPath(x, y - 2, 0.86)}" fill="#a9b7ae"/><ellipse cx="${f(x)}" cy="${f(y - 2)}" rx="6" ry="5" fill="#14201b"/><path d="M${f(x - 3)} ${f(y)}V${f(y - 9)}Q${f(x)} ${f(y - 17)} ${f(x + 3)} ${f(y - 9)}V${f(y)}Z" fill="#f4ecd6"/><path d="M${f(x - 3)} ${f(y - 9)}Q${f(x)} ${f(y - 17)} ${f(x + 3)} ${f(y - 9)}Z" fill="#e23b2e"/>`;
    else if (t === 'B') { const mine = i === m.bases[0]; out.items += `<path d="${skirt(x, y, 7, 0.86)}" fill="${mine ? '#0f3f8a' : '#8f2412'}"/><path d="${hexPath(x, y - 7, 0.86)}" fill="${mine ? '#1f7bff' : '#ff4a2b'}"/>` + (mine ? `<circle cx="${f(x)}" cy="${f(y - 7)}" r="4" fill="#fff"/>` : `<path d="M${f(x)} ${f(y - 12)}l5 5-5 5-5-5Z" fill="#fff"/>`); }
    else if (m.keys.includes(i)) out.items += `<ellipse cx="${f(x)}" cy="${f(y + 1.6)}" rx="8.200" ry="7" fill="#7a5814"/><ellipse cx="${f(x)}" cy="${f(y)}" rx="8.200" ry="7" fill="#f3c85a"/><ellipse cx="${f(x)}" cy="${f(y)}" rx="5.700" ry="4.700" fill="#2a1c04"/><path d="M${f(x)} ${f(y - 3.4)}a2 2 0 0 1 .9 3.700v3h-1.800v-3A2 2 0 0 1 ${f(x)} ${f(y - 3.4)}Z" fill="#ffe9a6"/>`;
    else if (m.crates.includes(i)) out.items += `<rect x="${f(x - 3.6)}" y="${f(y - 4.6)}" width="7.200" height="7" rx="1" fill="#9c7420"/><rect x="${f(x - 3.6)}" y="${f(y - 5.4)}" width="7.200" height="3.200" rx="1" fill="#e0ae3a"/>`;
    else if (m.fields.flat().includes(i)) out.items += [[-3.5, 1, 6], [1, 2.5, 8.5], [4.5, 0, 5]].map(([dx, dy, k]) => `<path d="M${f(x + dx - 2.4)} ${f(y + dy)}L${f(x + dx)} ${f(y + dy - k)}l2.400 ${f(k)}-2.400 1.800Z" fill="#e0ae3a"/><path d="M${f(x + dx)} ${f(y + dy - k)}l2.400 ${f(k)}-2.400 1.800Z" fill="#9c7420"/>`).join('');
  }
  const w = 11 * S, hh = (4 * 1.5 * HEX_R + HEX_R) * S * FLAT; // no margin at the sides; above there is room for rocks
  return (cache[id] = `<svg viewBox="${f(-w)} ${f(-hh - 10)} ${f(w * 2)} ${f(hh * 2 + 15)}" role="img" aria-label="Map of ${m.name}"><g>${out.base}</g><g>${out.ground}</g><g>${out.items}</g></svg>`);
}

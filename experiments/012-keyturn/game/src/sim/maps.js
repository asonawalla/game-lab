// Maps are drawn as left halves and mirrored, so both sides always play the same ground.
// Even rows: 5 cells plus the centre cell. Odd rows: 5 cells, no centre.
//  .  open   #  rock (blocks ground)   ~  water (blocks ground)   +  cover (infantry)
//  K  key    S  silo (blocks ground)   B  base   c  crystal field   x  supply crate spot
import { cellAt, rowLen, CELLS, mirror } from './hex.js';

const M = (id, name, theme, half, note) => ({ id, name, theme, half, note });
export const MAPS = [
  M('proving', 'Proving Ground', 'salt', [
    '..... .', '.c...', '..+.. K', '.....', 'B.... S', '.....', '...K. .', '.c...', '...+. .',
  ], 'Each side has a key near its base. The third is in the middle.'),
  M('spine', 'The Spine', 'rust', [
    '..... K', '.c..#', '...#. #', '.....', 'B.+.. K', '.....', '...#. S', '.c..#', '..... K',
  ], 'A wall of rock with three gaps.'),
  M('ferry', 'Ferry Crossing', 'delta', [
    '..... ~', '.c...', '....K ~', '....~', 'B.... K', '....~', '...+. S', '.c...', '..... ~',
  ], 'A river with three crossings. Aircraft fly over it.'),
  M('quarry', 'Cold Quarry', 'tundra', [
    '..#.. .', '.c.+.', '...#K +', '..+..', 'B...# S', '..+..', '...#. K', '.c.+.', '..#.. x',
  ], 'Narrow lanes with a lot of cover. Infantry in cover take less damage.'),
  M('flats', 'Glass Flats', 'salt', [
    '..... K', '.c...', '..... S', '...+.', 'B.... K', '...+.', '..... x', '.c...', '..... K',
  ], 'Open ground. The keys are far apart.'),
  M('shelf', 'Long Shelf', 'night', [
    '..... #', '.c..+', '..K.. #', '...#.', 'B.... S', '...#.', '..... K', '.c+..', '..... x',
  ], 'Each side has a key near its base. The third is in the middle.'),
  M('caldera', 'Caldera', 'rust', [
    '..... S', '.c...', '...K. #', '.....', 'B.+.. K', '.....', '...K. #', '.c...', '..... x',
  ], 'Five keys: one in the middle and two on each side.'),
  M('icebreak', 'Icebreak', 'tundra', [
    '..... K', '.c.~.', '...~. .', '....+', 'B.... S', '....+', '...~. .', '.c.~.', '..K.. x',
  ], 'Frozen rivers leave three ways through: the middle and both edges.'),
];

const parsed = {};
export function getMap(id) {
  if (parsed[id]) return parsed[id];
  const def = MAPS.find((m) => m.id === id);
  if (!def) throw new Error('unknown map ' + id);
  const terrain = new Array(CELLS).fill('.');
  const keys = [], crates = [], bases = [], fields = [[], []];
  let silo = -1;
  def.half.forEach((line, r) => {
    const [left, mid] = line.split(' ');
    const put = (c, ch) => {
      const id2 = cellAt(c, r);
      if (id2 < 0) throw new Error(`map ${id}: bad cell ${c},${r}`);
      const right = c > (rowLen(r) - 1) / 2;
      if (ch === 'K') keys.push(id2);
      else if (ch === 'S') silo = id2;
      else if (ch === 'x') crates.push(id2);
      else if (ch === 'B') bases[right ? 1 : 0] = id2;
      else if (ch === 'c') fields[right ? 1 : 0].push(id2);
      terrain[id2] = ch === '#' || ch === '~' || ch === '+' || ch === 'S' || ch === 'B' ? ch : '.';
    };
    for (let c = 0; c < left.length; c++) { put(c, left[c]); put(rowLen(r) - 1 - c, left[c]); }
    if (mid) put(5, mid);
  });
  keys.sort((a, b) => a - b);
  const map = { id, name: def.name, theme: def.theme, note: def.note, terrain, keys, crates, bases, fields, silo };
  map.blocked = terrain.map((t) => t === '#' || t === '~' || t === 'S' || t === 'B');
  return (parsed[id] = map);
}
export { mirror };

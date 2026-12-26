// Hex board geometry. Pointy-top hexes in "odd-r" rows; odd rows hold one cell
// fewer so the board is mirror-symmetric on both axes. Cells are integer ids.
export const COLS = 11;
export const ROWS = 9;
export const HEX_W = 2;                    // world units between column neighbours
export const HEX_R = HEX_W / Math.sqrt(3); // centre to corner
export const ROW_H = HEX_R * 1.5;          // world units between rows

export const rowLen = (r) => (r & 1 ? COLS - 1 : COLS);

const idOf = [];
export const COL = [], ROW = [], X = [], Z = [];
let n = 0;
for (let r = 0; r < ROWS; r++) {
  idOf[r] = [];
  for (let c = 0; c < rowLen(r); c++) {
    idOf[r][c] = n;
    COL[n] = c; ROW[n] = r;
    X[n] = (c + (r & 1 ? 0.5 : 0) - (COLS - 1) / 2) * HEX_W;
    Z[n] = (r - (ROWS - 1) / 2) * ROW_H;
    n++;
  }
}
export const CELLS = n;

export function cellAt(c, r) {
  if (r < 0 || r >= ROWS || c < 0 || c >= rowLen(r)) return -1;
  return idOf[r][c];
}

// E, W, then the four diagonals.
const NB_EVEN = [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
const NB_ODD = [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]];
export const NEIGHBORS = [];
for (let i = 0; i < CELLS; i++) {
  const list = [];
  for (const [dc, dr] of ROW[i] & 1 ? NB_ODD : NB_EVEN) {
    const id = cellAt(COL[i] + dc, ROW[i] + dr);
    if (id >= 0) list.push(id);
  }
  NEIGHBORS.push(list);
}

const cube = (i) => {
  const q = COL[i] - (ROW[i] - (ROW[i] & 1)) / 2, r = ROW[i];
  return [q, r, -q - r];
};
export const DIST = new Uint8Array(CELLS * CELLS);
for (let a = 0; a < CELLS; a++) {
  const A = cube(a);
  for (let b = 0; b < CELLS; b++) {
    const B = cube(b);
    DIST[a * CELLS + b] = Math.max(Math.abs(A[0] - B[0]), Math.abs(A[1] - B[1]), Math.abs(A[2] - B[2]));
  }
}
export const dist = (a, b) => DIST[a * CELLS + b];

export const WITHIN = []; // WITHIN[radius][cell] -> cells, nearest first
for (let rad = 0; rad <= 6; rad++) {
  WITHIN[rad] = [];
  for (let a = 0; a < CELLS; a++) {
    const l = [];
    for (let b = 0; b < CELLS; b++) if (dist(a, b) <= rad) l.push(b);
    l.sort((p, q) => dist(a, p) - dist(a, q) || p - q);
    WITHIN[rad].push(l);
  }
}

// Left/right mirror: maps one side's cell to the other side's equivalent.
export const mirror = (i) => cellAt(rowLen(ROW[i]) - 1 - COL[i], ROW[i]);

// Nearest cell to a world position, or -1 when further than `slack` hex radii away.
export function cellFromWorld(x, z, slack = 1.15) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < CELLS; i++) {
    const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return bd <= (HEX_R * slack) ** 2 ? best : -1;
}

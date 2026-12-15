// Headless playtest bot: random-shooting MPC over the real sim. Proves the level is beatable
// and reports how close the uninstaller gets. Usage: node tools/bot.js [--map] [--nodash] [--seed N] [--rec file]
const fs = require('fs'), path = require('path'), vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../src/sim.js'), 'utf8'));
const S = globalThis.SIM;
const args = process.argv.slice(2);
const has = f => args.includes(f);
const argv = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };

let seed = +argv('--seed', 7) >>> 0 || 7;
const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };

const L = S.buildLevel();
if (has('--map')) {
  const ch = ' #=^c';
  for (let x0 = 0; x0 < L.W; x0 += 150) {
    console.log(`--- cols ${x0}..${Math.min(L.W, x0 + 150) - 1}`);
    let ruler = ''; for (let x = x0; x < Math.min(L.W, x0 + 150); x++) ruler += x % 10 === 0 ? String((x / 10) % 10 | 0) : ' ';
    console.log(ruler);
    for (let y = 0; y < L.H; y++) { let r = ''; for (let x = x0; x < Math.min(L.W, x0 + 150); x++) r += ch[L.tiles[y * L.W + x]]; console.log(r); }
  }
  console.log('acts(px):', L.acts, 'tiles:', L.acts.map(a => a / 16));
  console.log('cps(col):', L.cps.map(c => (c.x / 16) | 0));
  console.log('trigs:', L.trigs.map(t => `${t.name}@${t.x / 16}`).join(' '));
  console.log('W:', L.W, 'tiles =', L.W * 16, 'px');
}

const NODASH = has('--nodash');
const clone = s => Object.assign({}, s, { p: Object.assign({}, s.p), flags: Object.assign({}, s.flags), crumble: Object.assign({}, s.crumble), ev: [] });
// action bits: 1 left, 2 right, 4 jump, 8 dash
function runFrames(s, seq, from, n, st) {
  for (let i = 0; i < n; i++) {
    const a = seq[from + i] !== undefined ? seq[from + i] : 2;
    for (let k = 0; k < 2; k++) {
      S.step(s, { l: a & 1, r: a & 2, jump: a & 4, jumpP: k === 0 && (a & 4) && !(st.prev & 4), dashP: k === 0 && (a & 8) && !(st.prev & 8) });
      if (s.ev.length) { if (s.ev.includes('breakout')) st.won = true; s.ev.length = 0; }
      if (s.p.dead || st.won) return i;
    }
    st.prev = a;
  }
  return n;
}
function randomSeq(n) {
  const seq = []; let jump = 0;
  while (seq.length < n) {
    const len = 3 + (rnd() * 34 | 0), r = rnd();
    const dir = r < 0.86 ? 2 : r < 0.95 ? 0 : 1;
    jump = rnd() < 0.5 ? 4 : 0;
    const dash = !NODASH && rnd() < 0.06 ? 8 : 0;
    for (let i = 0; i < len && seq.length < n; i++) seq.push(dir | jump | (i === 0 ? dash : 0));
  }
  return seq;
}
function mutate(seq) {
  const out = seq.slice(), at = rnd() * out.length | 0, len = 2 + (rnd() * 24 | 0), bit = rnd() < 0.75 ? 4 : (rnd() < 0.5 ? 2 : 1);
  const on = rnd() < 0.5;
  for (let i = at; i < Math.min(out.length, at + len); i++) out[i] = on ? (out[i] | bit) : (out[i] & ~bit);
  return out;
}
function score(s0, seq, prev, HZ) {
  const s = clone(s0), st = { prev, won: false };
  const n = runFrames(s, seq, 0, HZ, st);
  if (st.won) return 1e7 - n;
  if (s.p.dead) return s.p.x - 20000 + n * 12;
  return s.p.x + Math.min(120, s.p.x - s.wave) * 0.35 + (s.p.ground ? 6 : 0);
}

function play(maxDeaths) {
  const s = S.newState(L), rec = [];
  let best = [], prev = 0, frames = 0, minD = 1e9, deaths = 0;
  const HZ = +argv('--hz', 170), EXEC = +argv('--exec', 3), CAND = +argv('--cand', 70);
  const log = [], minByCol = {};
  while (frames < 60 * 400) {
    let bs = -Infinity, bq = null;
    const base = best.slice(EXEC); while (base.length < HZ) base.push(2);
    const cands = [base];
    for (let i = 0; i < Math.min(14, CAND); i++) cands.push(mutate(base));
    for (let i = 0; i < CAND; i++) cands.push(randomSeq(HZ));
    for (const q of cands) { const v = score(s, q, prev, HZ); if (v > bs) { bs = v; bq = q; } }
    best = bq;
    const st = { prev, won: false };
    const done = runFrames(s, best, 0, EXEC, st);
    for (let i = 0; i < Math.min(EXEC, done + 1); i++) rec.push(best[i]);
    frames += EXEC; prev = st.prev;
    const d = s.p.x - s.wave; if (d < minD) minD = d;
    const seg = (s.p.x / 16 / 20 | 0) * 20; minByCol[seg] = Math.min(minByCol[seg] ?? 1e9, d);
    if (st.won) return { ok: true, frames, minD, deaths, rec, minByCol, log };
    if (s.p.dead) {
      deaths++; log.push(`death #${deaths}: ${s.cause} at col ${(s.p.x / 16).toFixed(1)} (t=${(frames / 60).toFixed(1)}s)`);
      if (deaths > maxDeaths) return { ok: false, frames, minD, deaths, rec, minByCol, log, at: s.p.x / 16 };
      S.respawn(s); best = []; prev = 0;
    }
  }
  return { ok: false, frames, minD, deaths, rec, minByCol, log, at: s.p.x / 16, timeout: true };
}

const t0 = Date.now();
const r = play(+argv('--deaths', 6));
console.log(r.ok ? 'COMPLETED' : (r.timeout ? 'TIMEOUT' : 'FAILED'), `in ${(r.frames / 60).toFixed(1)}s game time, deaths=${r.deaths}, min wave gap=${r.minD.toFixed(0)}px`, r.ok ? '' : `stuck near col ${r.at.toFixed(1)}`);
for (const l of r.log) console.log('  ' + l);
console.log('min wave gap per 20-col segment:', Object.entries(r.minByCol).map(([k, v]) => `${k}:${v.toFixed(0)}`).join(' '));
console.log(`(bot wall time ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
if (argv('--rec')) { fs.writeFileSync(argv('--rec'), r.rec.map(a => a.toString(16)).join('')); console.log('recording ->', argv('--rec'), r.rec.length, 'frames'); }

// ---- desktop finale check: can Wick climb from the taskbar to the Keep button? (constants mirror src/game.js)
if (has('--desk')) {
  const PLATS = [{ x: 462, y: 350, w: 32 }, { x: 524, y: 316, w: 172 }, { x: 650, y: 282, w: 28 }, { x: 548, y: 248, w: 80 }];
  const KEEP = { x: 548, y: 198, w: 76, h: 18 }, D = S.buildDesktop(PLATS);
  const hit = p => p.x + 10 > KEEP.x && p.x < KEEP.x + KEEP.w && p.y + 14 > KEEP.y && p.y - 6 < KEEP.y + KEEP.h;
  const order = [PLATS[0], PLATS[1], PLATS[2], PLATS[3]];
  const s = S.newState(D, { x: 362, y: 240, vx: 165, vy: -235, waveOn: false, flags: { dash: 0, dj: 0 } });
  let prev = 0, frames = 0, stage = 0, done = false;
  const goal = () => stage < 4 ? { x: order[stage].x + order[stage].w / 2, y: order[stage].y } : { x: KEEP.x + 38, y: KEEP.y + 9 };
  const val = st => { const g = goal(); return -Math.hypot(st.p.x + 5 - g.x, (st.p.y + 14 - g.y) * 1.5); };
  while (frames < 60 * 40 && !done) {
    let bs = -1e9, bq = null;
    for (let i = 0; i < 160; i++) {
      const q = []; while (q.length < 70) { const len = 3 + (rnd() * 26 | 0), dir = [1, 2, 0][rnd() * 3 | 0], j = rnd() < 0.5 ? 4 : 0; for (let k = 0; k < len; k++) q.push(dir | j); }
      const c = clone(s), st = { prev, won: false }; let best = -1e9;
      for (let f = 0; f < 70; f++) { runFrames(c, q, f, 1, st); best = Math.max(best, val(c) + (c.p.ground ? 4 : 0)); if (hit(c.p)) { best = 1e6 - f; break; } }
      if (best > bs) { bs = best; bq = q; }
    }
    const st = { prev, won: false }; runFrames(s, bq, 0, 3, st); prev = st.prev; frames += 3;
    while (stage < 4 && s.p.ground && Math.abs(s.p.y + 14 - order[stage].y) < 1 && s.p.x + 10 > order[stage].x && s.p.x < order[stage].x + order[stage].w) stage++;
    if (hit(s.p)) done = true;
  }
  console.log(done ? `DESKTOP OK: reached Keep in ${(frames / 60).toFixed(1)}s (cursor clicks at ~16s)` : `DESKTOP FAILED at stage ${stage}, pos ${s.p.x.toFixed(0)},${s.p.y.toFixed(0)}`);
}

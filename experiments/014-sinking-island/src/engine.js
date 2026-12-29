/* Sinking Island: rules and computer player. No DOM in here, so it runs in the page, in a worker and in Node.

   Squares are numbered 0..48, left to right, top row first. A position is plain JSON:
     { p: [[a,b,c],[d,e,f]],   squares of side 0 (starts at the bottom) and side 1 (starts at the top)
       e: [lo, hi],            empty land as bits: lo = squares 0..27, hi = squares 28..48
       t: 0 | 1 }              whose turn it is
   A turn is { f, t, s }: move from f to t, then sink s. */
var Isle = (function () {
  'use strict';

  var N = 7, CELLS = 49, LO = 0x0FFFFFFF, HI = 0x1FFFFF;
  var START = [[43, 38, 47], [1, 10, 5]];            // a shallow V on each shore

  // ---------- bit helpers ----------
  var BL = new Int32Array(CELLS), BH = new Int32Array(CELLS), i, r;
  for (i = 0; i < CELLS; i++) { if (i < 28) BL[i] = 1 << i; else BH[i] = 1 << (i - 28); }
  var aL = 0, aH = 0, gL = 0, gH = 0;                // files a and g
  for (r = 0; r < 4; r++) { aL |= 1 << (r * 7); gL |= 1 << (r * 7 + 6); }
  for (r = 0; r < 3; r++) { aH |= 1 << (r * 7); gH |= 1 << (r * 7 + 6); }
  var nAL = LO & ~aL, nAH = HI & ~aH, nGL = LO & ~gL, nGH = HI & ~gH;
  function pop(x) {
    x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }
  function ctz(x) { return 31 - Math.clz32(x & -x); }
  function list(l, h) {
    var o = []; while (l) { o.push(ctz(l)); l &= l - 1; } while (h) { o.push(28 + ctz(h)); h &= h - 1; }
    return o;
  }

  var oL = 0, oH = 0;                                // result registers for the two spans below

  // every square reachable in a straight line from the set (l,h) across empty squares
  function lines(l, h, el, eh) {
    var x = 0, y = 0, a, b, t;
    a = l; b = h; for (;;) { a = ((a & nGL) << 1) & el; b = ((b & nGH) << 1) & eh; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { a = ((a & nAL) >>> 1) & el; b = ((b & nAH) >>> 1) & eh; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { t = a; a = (a << 7) & el; b = ((b << 7) | (t >>> 21)) & eh; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { t = b; b = (b >>> 7) & eh; a = ((a >>> 7) | ((t & 0x7F) << 21)) & el; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { a &= nGL; b &= nGH; t = a; a = (a << 8) & el; b = ((b << 8) | (t >>> 20)) & eh; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { a &= nAL; b &= nAH; t = a; a = (a << 6) & el; b = ((b << 6) | (t >>> 22)) & eh; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { a &= nGL; b &= nGH; t = b; b = (b >>> 6) & eh; a = ((a >>> 6) | ((t & 0x3F) << 22)) & el; if (!(a | b)) break; x |= a; y |= b; }
    a = l; b = h; for (;;) { a &= nAL; b &= nAH; t = b; b = (b >>> 8) & eh; a = ((a >>> 8) | ((t & 0xFF) << 20)) & el; if (!(a | b)) break; x |= a; y |= b; }
    oL = x; oH = y;
  }
  // every empty square next to the set (l,h)
  function near(l, h, el, eh) {
    var g = l & nGL, G = h & nGH, a = l & nAL, A = h & nAH;
    oL = ((g << 1) | (a >>> 1) | (l << 7) | (l >>> 7) | ((h & 0x7F) << 21) | (g << 8) | (a << 6) |
          (g >>> 6) | ((G & 0x3F) << 22) | (a >>> 8) | ((A & 0xFF) << 20)) & el;
    oH = ((G << 1) | (A >>> 1) | (h << 7) | (l >>> 21) | (h >>> 7) | (G << 8) | (g >>> 20) | (A << 6) |
          (a >>> 22) | (G >>> 6) | (A >>> 8)) & eh;
  }

  // ---------- rules ----------
  function start(first) {
    var el = LO, eh = HI;
    START[0].concat(START[1]).forEach(function (s) { el &= ~BL[s]; eh &= ~BH[s]; });
    return { p: [START[0].slice(), START[1].slice()], e: [el, eh], t: first ? 1 : 0 };
  }
  function moves(pos, f) { lines(BL[f], BH[f], pos.e[0], pos.e[1]); return list(oL, oH); }
  function sinks(pos, f, t) {
    lines(BL[t], BH[t], (pos.e[0] | BL[f]) & ~BL[t], (pos.e[1] | BH[f]) & ~BH[t]); return list(oL, oH);
  }
  function play(pos, m) {
    var p = [pos.p[0].slice(), pos.p[1].slice()], k = p[pos.t].indexOf(m.f);
    if (k < 0 || moves(pos, m.f).indexOf(m.t) < 0 || sinks(pos, m.f, m.t).indexOf(m.s) < 0) throw new Error('illegal turn');
    p[pos.t][k] = m.t;
    return { p: p, e: [((pos.e[0] | BL[m.f]) & ~BL[m.t]) & ~BL[m.s], ((pos.e[1] | BH[m.f]) & ~BH[m.t]) & ~BH[m.s]], t: 1 - pos.t };
  }
  function step(pos, f, t) {                         // moved but not sunk anything yet: still the same side's turn
    var p = [pos.p[0].slice(), pos.p[1].slice()]; p[pos.t][p[pos.t].indexOf(f)] = t;
    return { p: p, e: [(pos.e[0] | BL[f]) & ~BL[t], (pos.e[1] | BH[f]) & ~BH[t]], t: pos.t };
  }
  function isLand(pos, s) { return !!((pos.e[0] & BL[s]) | (pos.e[1] & BH[s])) || pos.p[0].indexOf(s) >= 0 || pos.p[1].indexOf(s) >= 0; }
  function room(pos, s) { near(BL[s], BH[s], pos.e[0], pos.e[1]); return pop(oL) + pop(oH); }   // free squares touching s
  function canMove(pos, side) { return pos.p[side].some(function (s) { return room(pos, s) > 0; }); }
  function winner(pos) { return canMove(pos, pos.t) ? -1 : 1 - pos.t; }
  function empties(pos) { return pop(pos.e[0]) + pop(pos.e[1]); }

  // ---------- once the sides are cut off from each other ----------
  function flood(p, el, eh) {                        // land a side can still get to, walking
    var l = 0, h = 0, vl = 0, vh = 0, k;
    for (k = 0; k < p.length; k++) { l |= BL[p[k]]; h |= BH[p[k]]; }
    for (;;) { near(l, h, el, eh); l = oL & ~vl; h = oH & ~vh; if (!(l | h)) break; vl |= l; vh |= h; }
    return [vl, vh];
  }
  // The flocks are cut off when neither can ever step on or sink a square that the other can still use or has stood on. That is plain to see where a
  // stretch of land holds animals of one side only, and where not one square is free: nobody can ever walk away from there. An animal that
  // can walk away leaves its square open, so what it stands on counts as land here. A shared stretch with one to three free squares is tried out;
  // a larger one always counts as shared (that is one turn too careful about once in 4,000 positions). Water never comes back, so once this is
  // true it stays true and each side only has its own turns to count.
  function cutOff(pos) {
    var el = pos.e[0], eh = pos.e[1], seen = [];
    pos.p[0].concat(pos.p[1]).forEach(function (s) { el |= BL[s]; eh |= BH[s]; });
    return pos.p[0].every(function (s) {             // one stretch after the other, each from the first of its white sheep
      if (seen.indexOf(s) >= 0) return true;
      var f = flood([s], el, eh), on = function (q) { return q === s || !!((f[0] & BL[q]) | (f[1] & BH[q])); }, a = pos.p[0].filter(on), b = pos.p[1].filter(on), l = f[0] & pos.e[0], h = f[1] & pos.e[1], n = pop(l) + pop(h);
      seen = seen.concat(a); return !n || !b.length || n <= 3 && !meet([a, b], [l, h]);
    });
  }
  // Every turn on a small shared stretch, by either side at any time (never more than 18 positions in 1,740 games): do the two ever get in each other's way?
  function meet(p, e) {
    var use = [{}, {}], been = [{}, {}], seen = {}, todo = [{ p: p, e: e }], q, key, side, both = function (a, b) { return Object.keys(a).some(function (s) { return b[s]; }); };
    while ((q = todo.pop())) {
      key = q.p[0] + '|' + q.p[1] + '|' + q.e; if (seen[key]) continue; seen[key] = true;
      for (side = 0; side < 2; side++) q.p[side].forEach(function (f, k) {
        been[side][f] = true;
        moves(q, f).forEach(function (t) { sinks(q, f, t).forEach(function (s) {
          var n = [q.p[0].slice(), q.p[1].slice()]; n[side][k] = t; use[side][t] = use[side][s] = true;
          todo.push({ p: n, e: [(q.e[0] | BL[f]) & ~BL[t] & ~BL[s], (q.e[1] | BH[f]) & ~BH[t] & ~BH[s]] });
        }); });
      });
      if (both(use[0], use[1]) || both(use[0], been[1]) || both(use[1], been[0])) return true;
    }
    return false;
  }
  // Most turns one side can still make alone on its own land, and the first turn of such a plan.
  // Each turn uses up one square, so the land it can reach is an upper bound: stop as soon as that is met. When the limit comes first,
  // n turns are certain and max is that upper bound.
  function longest(p, el, eh, limit) {
    var seen = new Map(), nodes = 0, cut = false;
    function go(q, l, h) {
      var fl = flood(q, l, h), cap = pop(fl[0]) + pop(fl[1]);
      if (!cap) return 0;
      l = fl[0]; h = fl[1];
      var key = q.slice().sort(function (a, b) { return a - b; }).join() + '|' + l + '|' + h, hit = seen.get(key);
      if (hit !== undefined) return hit;
      if (++nodes > limit) { cut = true; return 0; }
      var best = 0, opts = options(q, l, h), k, m, v, was;
      for (k = 0; k < opts.length && best < cap; k++) {
        m = opts[k]; was = q[m.i]; q[m.i] = m.t; v = 1 + go(q, m.l, m.h); q[m.i] = was;
        if (v > best) best = v;
        if (cut) break;
      }
      seen.set(key, best); return best;
    }
    function options(q, l, h) {                      // tidiest first: keep the rest of the land in one reachable lump
      var o = [], k, d, s, dl, dh, sl, sh, fl, fh, was, f;
      for (k = 0; k < q.length; k++) {
        was = q[k]; lines(BL[was], BH[was], l, h); dl = oL; dh = oH; fl = l | BL[was]; fh = h | BH[was];
        while (dl | dh) {
          if (dl) { d = ctz(dl); dl &= dl - 1; } else { d = 28 + ctz(dh); dh &= dh - 1; }
          lines(BL[d], BH[d], fl & ~BL[d], fh & ~BH[d]); sl = oL; sh = oH; q[k] = d;
          while (sl | sh) {
            if (sl) { s = ctz(sl); sl &= sl - 1; } else { s = 28 + ctz(sh); sh &= sh - 1; }
            var nl = fl & ~BL[d] & ~BL[s], nh = fh & ~BH[d] & ~BH[s];
            f = flood(q, nl, nh); near(BL[s], BH[s], nl, nh);
            o.push({ i: k, f: was, t: d, s: s, l: nl, h: nh, v: 10 * (pop(f[0]) + pop(f[1])) - pop(oL) - pop(oH) });
          }
          q[k] = was;
        }
      }
      return o.sort(function (a, b) { return b.v - a.v; });
    }
    var q = p.slice(), f0 = flood(q, el, eh), opts = options(q, f0[0], f0[1]), cap = pop(f0[0]) + pop(f0[1]), best = 0, move = null;
    for (var k = 0; k < opts.length && best < cap; k++) {
      var m = opts[k]; q[m.i] = m.t; var v = 1 + go(q, m.l, m.h); q[m.i] = m.f;
      if (v > best) { best = v; move = { f: m.f, t: m.t, s: m.s }; }
      if (cut) break;
    }
    return { n: best, move: move, exact: !cut, max: cut ? cap : best };
  }
  // null while the sides can still reach the same land; otherwise the turns each has left, who must win, and whether that is sure
  function verdict(pos, limit) {
    if (!cutOff(pos)) return null;
    var a = longest(pos.p[0], pos.e[0], pos.e[1], limit || 60000), b = longest(pos.p[1], pos.e[0], pos.e[1], limit || 60000);
    var mine = pos.t ? b.n : a.n, theirs = pos.t ? a.n : b.n;
    return { left: [a.n, b.n], win: mine > theirs ? pos.t : 1 - pos.t, exact: a.exact && b.exact, sure: a.exact && b.exact || a.n > b.max || b.n > a.max };
  }

  // ---------- judging a position, from the side to move ----------
  // Who gets to each empty square first, counted in turns (t1) and in single steps (t2), how close the pieces are (c),
  // and a penalty for pieces that are running out of room (m). Weights slide from an open board to a nearly full one.
  var W = { t1: [0.7, 1.1], t2: [0.8, 0.5], c: [0.5, 0.2], m: [1.0, 1.0] };
  var TIGHT = [-6, -2.6, -1.3, -0.6, -0.2, 0, 0.1, 0.15, 0.2];
  function judge(A, B, el, eh, w) {
    var al = 0, ah = 0, bl = 0, bh = 0, m = 0, k, d;
    for (k = 0; k < 3; k++) {
      al |= BL[A[k]]; ah |= BH[A[k]]; near(BL[A[k]], BH[A[k]], el, eh); m += TIGHT[pop(oL) + pop(oH)];
      bl |= BL[B[k]]; bh |= BH[B[k]]; near(BL[B[k]], BH[B[k]], el, eh); m -= TIGHT[pop(oL) + pop(oH)];
    }
    var vl = 0, vh = 0, xl = 0, xh = 0, fl = al, fh = ah, ql = bl, qh = bh, wl = 0, wh = 0, zl = 0, zh = 0, c = 0, g = 0.5, t1, t2;
    for (d = 0; d < 20; d++) {
      if (fl | fh) { lines(fl, fh, el, eh); fl = oL & ~vl; fh = oH & ~vh; vl |= fl; vh |= fh; }
      if (ql | qh) { lines(ql, qh, el, eh); ql = oL & ~xl; qh = oH & ~xh; xl |= ql; xh |= qh; }
      if (!(fl | fh | ql | qh)) break;
      wl |= vl & ~xl & ~zl; wh |= vh & ~xh & ~zh; zl |= xl & ~vl & ~wl; zh |= xh & ~vh & ~wh;
      c += g * (pop(fl) + pop(fh) - pop(ql) - pop(qh)); g *= 0.5;
    }
    t1 = pop(wl) + pop(wh) - pop(zl) - pop(zh) + 0.2 * (pop(vl & xl & ~wl & ~zl) + pop(vh & xh & ~wh & ~zh));
    vl = vh = xl = xh = wl = wh = zl = zh = 0; fl = al; fh = ah; ql = bl; qh = bh;
    for (d = 0; d < 40; d++) {
      if (fl | fh) { near(fl, fh, el, eh); fl = oL & ~vl; fh = oH & ~vh; vl |= fl; vh |= fh; }
      if (ql | qh) { near(ql, qh, el, eh); ql = oL & ~xl; qh = oH & ~xh; xl |= ql; xh |= qh; }
      if (!(fl | fh | ql | qh)) break;
      wl |= vl & ~xl & ~zl; wh |= vh & ~xh & ~zh; zl |= xl & ~vl & ~wl; zh |= xh & ~vh & ~wh;
    }
    t2 = pop(wl) + pop(wh) - pop(zl) - pop(zh) + 0.1 * (pop(vl & xl & ~wl & ~zl) + pop(vh & xh & ~wh & ~zh));
    var o = (pop(el) + pop(eh)) / 43, u = 1 - o;     // o: how open the board still is
    return (w.t1[0] * o + w.t1[1] * u) * t1 + (w.t2[0] * o + w.t2[1] * u) * t2 + (w.c[0] * o + w.c[1] * u) * c + (w.m[0] * o + w.m[1] * u) * m;
  }

  // ---------- search ----------
  var WIN = 1000, MAXP = 24, CAP = 2600;
  var bufV = [], bufM = [];
  for (i = 0; i < MAXP; i++) { bufV.push(new Float32Array(CAP)); bufM.push(new Int32Array(CAP)); }
  // small repeatable random numbers for the table keys
  var seed = 20261227;
  function rnd() { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (t ^ (t >>> 14)) | 0; }
  var Z = new Int32Array(49 * 3 * 2), ZT = [rnd(), rnd()];
  for (i = 0; i < Z.length; i++) Z[i] = rnd();
  var TT = 1 << 17, ttK = new Int32Array(TT), ttD = new Int8Array(TT), ttF = new Int8Array(TT), ttV = new Float32Array(TT), ttM = new Int32Array(TT);
  function wipe() { ttK.fill(0); ttD.fill(-1); }

  var nodes = 0, stopAt = 0, stopped = false, clock = (typeof performance !== 'undefined' && performance.now) ? function () { return performance.now(); } : Date.now;

  function stuckAll(A, el, eh) { near(BL[A[0]] | BL[A[1]] | BL[A[2]], BH[A[0]] | BH[A[1]] | BH[A[2]], el, eh); return !(oL | oH); }

  // fills the buffers for this ply with every turn and its immediate value for the mover
  function expand(A, B, el, eh, ply, w) {
    var V = bufV[ply], M = bufM[ply], n = 0, k, f, d, s, dl, dh, sl, sh, xl, xh, nl, nh;
    for (k = 0; k < 3; k++) {
      f = A[k]; lines(BL[f], BH[f], el, eh); dl = oL; dh = oH;
      while (dl | dh) {
        if (dl) { d = ctz(dl); dl &= dl - 1; } else { d = 28 + ctz(dh); dh &= dh - 1; }
        xl = (el | BL[f]) & ~BL[d]; xh = (eh | BH[f]) & ~BH[d];
        lines(BL[d], BH[d], xl, xh); sl = oL; sh = oH; A[k] = d;
        while (sl | sh) {
          if (sl) { s = ctz(sl); sl &= sl - 1; } else { s = 28 + ctz(sh); sh &= sh - 1; }
          nl = xl & ~BL[s]; nh = xh & ~BH[s];
          V[n] = stuckAll(B, nl, nh) ? WIN : -judge(B, A, nl, nh, w);
          M[n++] = k | d << 2 | s << 8;
        }
        A[k] = f;
      }
    }
    nodes += n; return n;
  }
  function bring(V, M, k, n) {                       // move the best of k..n-1 to slot k
    var b = k, j, v, m; for (j = k + 1; j < n; j++) if (V[j] > V[b]) b = j;
    if (b !== k) { v = V[k]; V[k] = V[b]; V[b] = v; m = M[k]; M[k] = M[b]; M[b] = m; }
  }
  function negamax(A, B, el, eh, depth, alpha, beta, ply, wide, w, k1, k2) {
    if (stuckAll(A, el, eh)) return -WIN + ply;
    if (stopped || (nodes & 7) === 0 && clock() > stopAt) { stopped = true; return 0; }
    var slot = (k1 >>> 0) % TT, a0 = alpha, hint = -1;
    if (ttK[slot] === k2 && ttD[slot] >= 0) {
      hint = ttM[slot];
      if (ttD[slot] >= depth) {
        var tv = ttV[slot], tf = ttF[slot];
        if (tf === 0 || (tf === 1 && tv >= beta) || (tf === 2 && tv <= alpha)) return tv;
      }
    }
    var V = bufV[ply], M = bufM[ply], n = expand(A, B, el, eh, ply, w), best = -1e9, bm = -1, lim, k, j, m, i0, d, s, f, v;
    if (depth <= 1) { for (k = 0; k < n; k++) if (V[k] > best) { best = V[k]; bm = M[k]; } if (best >= WIN) best = WIN - ply - 1; }
    else {
      if (hint >= 0) for (j = 0; j < n; j++) if (M[j] === hint) { V[j] += 500; break; }
      lim = Math.min(n, wide(depth, n));
      for (k = 0; k < lim; k++) {
        bring(V, M, k, n); m = M[k]; i0 = m & 3; d = m >> 2 & 63; s = m >> 8; f = A[i0];
        if (V[k] >= WIN && V[k] < WIN + 1) { best = WIN - ply - 1; bm = m; break; }
        A[i0] = d;
        var side = (ply & 1) ^ rootSide, q1 = k1 ^ ZT[0] ^ Z[(side * 49 + f) * 2] ^ Z[(side * 49 + d) * 2] ^ Z[(98 + s) * 2],
            q2 = k2 ^ ZT[1] ^ Z[(side * 49 + f) * 2 + 1] ^ Z[(side * 49 + d) * 2 + 1] ^ Z[(98 + s) * 2 + 1];
        v = -negamax(B, A, ((el | BL[f]) & ~BL[d]) & ~BL[s], ((eh | BH[f]) & ~BH[d]) & ~BH[s], depth - 1, -beta, -alpha, ply + 1, wide, w, q1, q2);
        A[i0] = f;
        if (stopped) return 0;
        if (v > best) { best = v; bm = m; if (v > alpha) alpha = v; if (alpha >= beta) break; }
      }
    }
    ttK[slot] = k2; ttD[slot] = depth; ttV[slot] = best; ttM[slot] = bm; ttF[slot] = best <= a0 ? 2 : best >= beta ? 1 : 0;
    return best;
  }
  var rootSide = 0;
  function keyOf(pos) {
    var k = [0, 0], s, j, side; if (pos.t) { k[0] ^= ZT[0]; k[1] ^= ZT[1]; }
    for (side = 0; side < 2; side++) for (j = 0; j < 3; j++) { k[0] ^= Z[(side * 49 + pos.p[side][j]) * 2]; k[1] ^= Z[(side * 49 + pos.p[side][j]) * 2 + 1]; }
    for (s = 0; s < 49; s++) if (!((pos.e[0] & BL[s]) | (pos.e[1] & BH[s])) && pos.p[0].indexOf(s) < 0 && pos.p[1].indexOf(s) < 0) { k[0] ^= Z[(98 + s) * 2]; k[1] ^= Z[(98 + s) * 2 + 1]; }
    return k;
  }

  // Every turn with a score for the side to move, best first. opt: { ms, depth, w, rootWide, wide }
  function analyse(pos, opt) {
    opt = opt || {};
    var A = pos.p[pos.t].slice(), B = pos.p[1 - pos.t].slice(), el = pos.e[0], eh = pos.e[1], w = opt.w || W, t0 = clock();
    nodes = 0; stopped = false; stopAt = 1e18; rootSide = pos.t;
    var n = expand(A, B, el, eh, 0, w), all = [], k, d, m;
    for (k = 0; k < n; k++) { m = bufM[0][k]; all.push({ i: m & 3, f: A[m & 3], t: m >> 2 & 63, s: m >> 8, v: bufV[0][k], z: bufV[0][k] }); }
    all.sort(function (a, b) { return b.v - a.v; });
    var info = { depth: n ? 1 : 0, nodes: nodes, moves: all };
    if (!n || all[0].v >= WIN || opt.depth === 1) return info;
    stopAt = t0 + (opt.ms || 400); wipe();
    var key = keyOf(pos), wide = opt.wide || function (dep) { return dep >= 4 ? 10 : dep === 3 ? 12 : 16; };
    var rootWide = opt.rootWide || function (dep) { return dep <= 2 ? 60 : dep === 3 ? 30 : dep === 4 ? 20 : 14; };
    for (d = 2; d <= Math.min(opt.depth || 20, MAXP - 2); d++) {
      var lim = Math.min(all.length, rootWide(d)), alpha = -1e9, scored = [], done = true;
      for (k = 0; k < lim; k++) {
        var c = all[k], z1 = key[0] ^ ZT[0] ^ Z[(pos.t * 49 + c.f) * 2] ^ Z[(pos.t * 49 + c.t) * 2] ^ Z[(98 + c.s) * 2],
            z2 = key[1] ^ ZT[1] ^ Z[(pos.t * 49 + c.f) * 2 + 1] ^ Z[(pos.t * 49 + c.t) * 2 + 1] ^ Z[(98 + c.s) * 2 + 1];
        A[c.i] = c.t;
        var v = -negamax(B, A, ((el | BL[c.f]) & ~BL[c.t]) & ~BL[c.s], ((eh | BH[c.f]) & ~BH[c.t]) & ~BH[c.s], d - 1, -1e9, opt.full ? 1e9 : -alpha, 1, wide, w, z1, z2);
        A[c.i] = c.f;
        if (stopped) { done = false; break; }
        scored.push({ c: c, v: v }); if (v > alpha) alpha = v;
      }
      if (scored.length) {                           // keep a finished depth; from an unfinished one keep only a proven improvement
        if (done || scored.length > 1) {
          scored.sort(function (a, b) { return b.v - a.v; });
          var head = scored.map(function (x) { x.c.v = x.v; return x.c; }), rest = all.filter(function (c) { return head.indexOf(c) < 0; });
          all = head.concat(rest); info.moves = all; info.depth = d; info.top = head.length;
        }
      }
      if (!done || Math.abs(all[0].v) > WIN - 100 || clock() - t0 > (opt.ms || 400) * 0.6) break;
    }
    info.nodes = nodes; info.ms = clock() - t0; return info;
  }

  // ---------- the four opponents ----------
  // loose: how far from its best idea a level may stray (bigger is weaker). Measured in tests/ladder.mjs:
  // easy is even with a first-timer bot, medium is even with a casual one, and each level beats the one below about 9 times in 10.
  var LEVELS = {
    easy:   { loose: 3.2, w: { t1: [0.15, 0.25], t2: [0.35, 0.35], c: [0.1, 0.1], m: [1.2, 1.2] } },
    medium: { loose: 2.6 },
    hard:   { loose: 0.7 },
    expert: { ms: 700 }
  };
  // The first turn matters a lot and lies too deep to search on a phone. When Expert played both sides at full time, whoever started won with
  // these about 10, 9 and 6 times in 10; the turn it liked by itself lost nearly every time. Each comes with its mirror image. A hint picks
  // from the first two pairs, Expert itself from the last two, to leave a chance. Squares as seen by side 0, side 1 turns the board round.
  var OPENING = [[43, 8, 9], [47, 12, 11], [43, 15, 31], [47, 19, 31], [43, 29, 33], [47, 33, 29]];      // b1-b6-c6, b1-b5-d3, b1-b3-f3
  // rand: a function like Math.random
  function think(pos, level, rand, opt) {
    var L = typeof level === 'object' ? level : LEVELS[level] || LEVELS.expert, ms = (opt && opt.ms) || L.ms || 200, a, best, loose = L.loose, pool, total, x, k;
    rand = rand || Math.random;
    if (!loose) {
      if (cutOff(pos)) { a = longest(pos.p[pos.t], pos.e[0], pos.e[1], 40000); if (a.move) return a.move; }
      if (empties(pos) === 43) { a = OPENING[(opt && opt.hint ? 0 : 2) + Math.floor(rand() * 4) % 4]; if (pos.t) a = a.map(function (s) { return 48 - s; }); return { f: a[0], t: a[1], s: a[2] }; }
      if (empties(pos) > 40) { a = analyse(pos, { ms: ms, depth: 3, full: true }); loose = 0.15; }   // vary the opening a little
      else { a = analyse(pos, { ms: ms }); best = a.moves[0]; return best ? { f: best.f, t: best.t, s: best.s } : null; }
    } else a = analyse(pos, { depth: L.depth || 1, w: L.w || W, ms: ms, full: true });
    if (!a.moves.length) return null;
    if (a.top) a.moves = a.moves.slice(0, a.top);
    best = a.moves[0]; if (best.v >= WIN - 50) return { f: best.f, t: best.t, s: best.s };
    pool = a.moves.filter(function (m) { return m.v > best.v - 4 * loose; }).map(function (m) { return { m: m, p: Math.exp((m.v - best.v) / loose) }; });
    total = pool.reduce(function (s, y) { return s + y.p; }, 0); x = rand() * total;
    for (k = 0; k < pool.length - 1 && (x -= pool[k].p) > 0; k++);
    return { f: pool[k].m.f, t: pool[k].m.t, s: pool[k].m.s };
  }

  // the best square to sink when the move has already been made
  function bestSink(pos, f, t, ms) {
    var ss = sinks(pos, f, t), best = -1, bv = -1e9;
    ss.forEach(function (s) {
      var q = play(pos, { f: f, t: t, s: s }), v = winner(q) >= 0 ? WIN : -analyse(q, { ms: (ms || 500) / ss.length }).moves[0].v;
      if (v > bv) { bv = v; best = s; }
    });
    return best;
  }
  // one entry point for the worker and for the page when there is no worker. kind: 'hint' for a whole turn, 'sink' when the move is made, or none
  function work(job) {
    if (job.kind === 'sink') return { f: job.f, t: job.t, s: bestSink(job.pos, job.f, job.t, job.ms) };
    return think(job.pos, job.level, Math.random, { ms: job.ms, hint: job.kind === 'hint' });
  }

  return { N: N, CELLS: CELLS, START: START, start: start, moves: moves, sinks: sinks, play: play, step: step, isLand: isLand, bestSink: bestSink, work: work, room: room, canMove: canMove, winner: winner,
    empties: empties, cutOff: cutOff, longest: longest, verdict: verdict, analyse: analyse, think: think, LEVELS: LEVELS, W: W, WIN: WIN };
})();
if (typeof globalThis !== 'undefined') globalThis.Isle = Isle;

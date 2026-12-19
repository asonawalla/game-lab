/* flock.js: the dog and the sheep. Pure simulation: no drawing, no sound, so bots can run it in Node.
   Units are world units. A place is 1000 x 1000. y grows downward.

   The one idea: every sheep has a nerve, s.a, from 0 (at ease) to 1 (panic).
     up to K.fright    she minds him: she moves off, keeps with the others, and will go over a gate
     beyond K.fright   she is frightened: nobody's friend, blind to gates, off to whichever side of him she happens to be
   Walking up to sheep never frightens them, however close he gets. Coming at them fast does, and it is catching. */
'use strict';

const TUNE = {
  dogMax: 1750, dogSnap: 15, dogAcc: 15000,       // top speed; how tightly he sticks to the finger; how hard he can turn
  slow: 380, fast: 1000,                           // hand speeds (units/s): under `slow` he comes up to sheep softly, over `fast` he ploughs in
  brake: 5500,                                     // how hard he can stop short of a sheep when he is rushed. The faster he comes, the deeper he goes in
  hold: 88,                                        // how close he gets to a sheep before he is only as fast as she is
  R: 225, Rlie: 110, eye: 130,                     // how far away they mind him, standing and lying, and how much further when he stands and stares
  quiet: 440, charge: 920, reach: 490, path: 120, // slower than `quiet` he alarms nobody. From there up to `charge` the shock grows: how far ahead of him, how far to each side of his line
  fright: .62,                                     // the nerve above which she is frightened
  crowd: 120, creep: 1,                            // any nearer than this is too near: it works on her nerves, this much a second, until he backs off or lies down
  calm: 46, run: 290, panic: 620,                  // sheep speeds
  sway: .3,
  acc: 2600, ease: .07,                            // how quickly they change their minds, and how smoothly (seconds)
  sep: 62, nb: 125,                                // personal space; how far they look at each other
  coh: .65, ali: 1.0, home: .6,                   // pull together, move together, strays come back
  nerve: 4.2, settle: .62, shaken: .8, lull: 5,                // how fast they wake up, how slowly they calm down, how much faster when he lies down
  mercy: 5,                                        // after this many seconds without a newcomer at the gate, even the frightened begin to dare: nobody is ever stuck
  loss: .05, lossd: .0012,                         // fright gets weaker from sheep to sheep: by this much, and this much more per unit of distance
  follow: 1,                                      // nobody likes to be left behind: pull of the gate on the last ones, wherever they are
  wild: .65,                                       // a flick, faster than he can run, is worse still: how much further it carries
  gate: 2, gateR: 230,                             // how strongly an open gate draws them, and from how far (a gate can have its own pull and reach)
  bark: 320, burst: 820,                           // reach of a bark, and how hard they jump
};
const hyp = Math.hypot, cl = (v, a, b) => v < a ? a : v > b ? b : v;
const turn = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

class Flock {
  constructor(o = {}) {
    this.r = o.rand || Math.random; this.k = Object.assign({}, TUNE, o.tune);
    this.walls = []; this.gates = []; this.sheep = []; this.on = o.on || {}; this.t = 0;
    this.box = { x0: 0, y0: 0, x1: 1000, y1: 1000 }; // where sheep may be; the dog may step outside it
    this.dog = { x: 300, y: 800, vx: 0, vy: 0, tx: 300, ty: 800, on: false, lie: 1, sp: 0, face: 1, eye: 0, out: 0, still: 0, barkT: 9, held: 0, who: null, hx: 1, hy: 0, rush: 0, hand: 0, haste: 0, down: 9, px: 300, py: 800, via: 0, ax: 0, ay: 0, pin: 0, way: 0 };
    this.cx = 500; this.cy = 500; this.spread = 0; this.n = 0; this.speed = 0; this._A = new Float64Array(0);
    this.pace = 1; // how a hand speed is to be read: less than 1 on a small screen, with a mouse, or in slow motion
  }
  get tune() { return this.k; } set tune(v) { Object.assign(this.k, v); } // the same numbers by another name. Read afresh every step
  add(x, y, o = {}) {
    const s = Object.assign({ id: this.sheep.length, name: '', x, y, vx: 0, vy: 0, a: 0, mode: 'field', sit: 0, scat: 0, h: this.r() * 6.283, w: this.r() * 3, go: false, face: this.r() < .5 ? -1 : 1, top: .9 + this.r() * .2, own: .6 + this.r() * .7, snug: 1.1 * Math.sqrt(.04 + .96 * this.r()), room: .78 + this.r() * .44, beat: 1 + this.r() * 1.4, up: 0, r: 1, bk: 0, side: 0, back: 0, slot: -1, ix: 0, iy: 0, esc: 0 }, o);
    this.sheep.push(s); return s;
  }

  // ---- orders from the hand. `fresh` means a new touch, not a drag
  point(x, y, fresh) {
    const d = this.dog; if (fresh) { d.out = this._blocked(x, y) ? 1 : 0; d.outDir = 0; d.px = x; d.py = y; d.hand = 0; d.ax = x; d.ay = y; d.via = hyp(x - d.x, y - d.y) > 150 ? 1 : 0; } // a new touch is an errand: first there, then after the finger
    else if (!d.on) { d.px = x; d.py = y; d.hand = 0; }
    if (hyp(x - d.tx, y - d.ty) > 3) d.still = 0; d.tx = x; d.ty = y; d.on = true;
  }
  lie() { this.dog.on = false; this.dog.out = 0; this.dog.via = 0; }
  bark() {
    const K = this.k, D = this.dog; D.barkT = 0; let hit = 0;
    for (const s of this.sheep) {
      if (s.mode !== 'field') continue;
      const dx = s.x - D.x, dy = s.y - D.y, d = hyp(dx, dy) || 1; if (d > K.bark) continue; hit++;
      const was = s.sit; s.sit = 0; if (this.on.barked) this.on.barked(s, d, was);
      if (s.deaf) continue;
      const f = (1 - d / K.bark) * K.burst + 170, w = (this.r() - .5) * .7, c = Math.cos(w), n = Math.sin(w);
      s.vx = (dx * c - dy * n) / d * f; s.vy = (dx * n + dy * c) / d * f; s.a = 1; s.scat = .34 + this.r() * .22; s.jump = 1;
    }
    if (this.on.bark) this.on.bark(hit); return hit;
  }
  /* Settle the sheep within `radius` of the dog (or of x, y). k = 1: completely at ease at once, .5: half way there. Returns how many. */
  calm(k = 1, radius = Infinity, x = this.dog.x, y = this.dog.y) {
    const q = 1 - cl(k, 0, 1); let n = 0;
    for (const s of this.sheep) if ((s.mode === 'field' || s.mode === 'queue') && hyp(s.x - x, s.y - y) <= radius) { s.a *= q; s.scat *= q; s.bk *= q; n++; }
    return n;
  }
  // is the flock standing between the dog and this point?
  _blocked(x, y) {
    const D = this.dog, ex = x - D.x, ey = y - D.y, L = hyp(ex, ey), few = this.n < 6; if (L < 150 || !this.n) return false; let m = 0;
    for (const s of this.sheep) {
      if (s.mode !== 'field' || s.sit) continue; const t = ((s.x - D.x) * ex + (s.y - D.y) * ey) / (L * L);
      if (t > .08 && t < .97 && hyp(D.x + ex * t - s.x, D.y + ey * t - s.y) < (few ? 150 : 90)) m++;
    }
    return m >= (few ? 1 : 3);
  }

  step(dt) {
    this.t += dt; const g = this.gates.find(q => !q.shut); this.gnx = g ? g.nx : 0; this.gny = g ? g.ny : 0;
    this._dog(dt); this._sheep(dt); this._gates(dt); this._sane();
  }
  _sane() { // one impossible number must not swallow the dog and the flock
    const D = this.dog; if (!isFinite(D.x + D.y)) { D.x = 500; D.y = 700; D.vx = D.vy = D.sp = 0; D.on = false; } if (!isFinite(D.tx + D.ty + D.px + D.py + D.hand)) { D.tx = D.px = D.x; D.ty = D.py = D.y; D.hand = 0; }
    for (const s of this.sheep) { if (!isFinite(s.x + s.y)) { s.x = 460 + s.id * 4; s.y = 560; s.vx = s.vy = 0; } if (s.vx !== s.vx) s.vx = 0; if (s.vy !== s.vy) s.vy = 0; }
  }

  _dog(dt) {
    const K = this.k, D = this.dog; D.barkT += dt; let wx = 0, wy = 0;
    if (D.on) {
      // how fast is the hand? A slow one makes him careful near sheep, a fast one makes him charge
      const hv = hyp(D.tx - D.px, D.ty - D.py) / Math.max(dt, .001) * this.pace; D.px = D.tx; D.py = D.ty; D.hand += (hv - D.hand) * (1 - Math.exp(-dt / .07)); D.haste = cl((D.hand - K.slow) / (K.fast - K.slow), 0, 1);
      D.still += dt; D.down = 0; D.lie = Math.max(0, D.lie - dt * 9); let tx = D.tx, ty = D.ty;
      if (D.via) { D.via -= dt; if (D.via <= 0 || hyp(D.ax - D.x, D.ay - D.y) < 110) D.via = 0; else { tx = D.ax; ty = D.ay; } } if (this.dogBox) { const b = this.dogBox; tx = cl(tx, b.x0, b.x1); ty = cl(ty, b.y0, b.y1); if (D.via && hyp(tx - D.x, ty - D.y) < 110) D.via = 0; } // never to anywhere he cannot get to
      if (D.out && (!this._blocked(tx, ty) || (D.out += dt) > 2.4)) D.out = 0;
      if (D.out) { // sent to the far side: he goes round them, wide, the way he was taught
        const R = Math.max(this.spread + 140, K.R), ax = D.x - this.cx, ay = D.y - this.cy, da = turn(Math.atan2(ty - this.cy, tx - this.cx) - Math.atan2(ay, ax));
        if (!D.outDir) D.outDir = Math.sign(da) || 1;
        const q = Math.atan2(ay, ax) + D.outDir * .62, rr = Math.max(R, hyp(ax, ay) * .9), qx = this.cx + Math.cos(q) * rr - D.x, qy = this.cy + Math.sin(q) * rr - D.y, l = hyp(qx, qy) || 1;
        tx = D.x + qx / l * 400; ty = D.y + qy / l * 400;
      }
      const dx = tx - D.x, dy = ty - D.y, l = hyp(dx, dy); let v = Math.min(K.dogMax, l * K.dogSnap);
      if (l > 1) {
        const ux = dx / l, uy = dy / l, near = 5 + 6 * D.haste, hold = K.hold - 20 * D.haste; let lim = v, m = 0, on = 0, bx = 0, by = 0, be = 0, bs = null;
        if (!D.out) for (const s of this.sheep) { // he leans on sheep, he does not run through them
          if ((s.mode !== 'field' && s.mode !== 'queue') || s.soft) continue;
          const ex = s.x - D.x, ey = s.y - D.y, e = hyp(ex, ey) || 1; if (e > 430) continue;
          const along = (ex * ux + ey * uy) / e; if (along < .42) continue; if (e > 230 && Math.abs(ex * uy - ey * ux) > 110) continue;
          const sv = Math.max(0, (s.vx * ex + s.vy * ey) / e), q = Math.max(0, sv + (e - hold) * near) / along; if (e < 230) { if (!s.sit) m++; if (hyp(tx - s.x, ty - s.y) < (s.sit ? 56 : hold + 4)) on = 1; } if (q < lim) { lim = q; bx = ex / e; by = ey / e; be = e; bs = s; }
        }
        // a flock he leans on. One or two who are going nowhere he walks round, unless it is them the finger is on
        D.pin = lim < 110 && v > 260 && m < 4 && !on ? D.pin + dt : Math.max(0, D.pin - dt * 2); if (!D.pin) D.way = 0;
        if (lim < v) { if (D.via) D.via = Math.min(D.via, .25); v = Math.min(v, Math.max(lim, D.vx * ux + D.vy * uy - (K.dogAcc + (K.brake - K.dogAcc) * D.haste) * dt)); } // but he has some weight: rushed, he ploughs in before he can stop
        wx = ux * v; wy = uy * v;
        D.held = lim < 70 && l > 100 && m > 3 && !D.pin ? D.held + dt : 0; D.who = bs; /* how long he has been standing there because of them, and because of whom */ D.pin = Math.min(D.pin, 3); if (D.pin > .14 && (l > 46 || !D.raw) && (D.pin < 2.4 || D.still < .5) && be && be < 170 && m < 4 && !on) { if (!D.way) { const c = bx * uy - by * ux; D.way = Math.abs(c) > .1 ? Math.sign(c) : Math.sign(bx * (this.cy - D.y) - by * (this.cx - D.x)) || 1; } const g = Math.min(K.quiet, l * K.dogSnap), out = cl((hold + 12 - be) * 6, -120, 200); wx = -by * D.way * g - bx * out; wy = bx * D.way * g - by * out; }
      }
      D.eye = D.sp < 130 ? Math.min(1, D.eye + dt * .9) : Math.max(0, D.eye - dt * 3); // standing still he stares, and they feel it from further off
    } else { D.lie = Math.min(1, D.lie + dt * 6); D.eye = D.held = 0; D.hand = D.haste = 0; D.down += dt; }
    const ex = wx - D.vx, ey = wy - D.vy, e = hyp(ex, ey), m = K.dogAcc * dt;
    if (e > m) { D.vx += ex / e * m; D.vy += ey / e * m; } else { D.vx = wx; D.vy = wy; }
    D.x += D.vx * dt; D.y += D.vy * dt; D.sp = hyp(D.vx, D.vy); if (Math.abs(D.vx) > 60) D.face = Math.sign(D.vx);
    if (D.sp > 80) { D.hx = D.vx / D.sp; D.hy = D.vy / D.sp; }
    if (this.dogBox) { const b = this.dogBox; D.x = cl(D.x, b.x0, b.x1); D.y = cl(D.y, b.y0, b.y1); }
  }
  // how alarming is he to somebody at dx, dy from him, d away? Running past her does not count, running at her does
  _rush(dx, dy, d) {
    const K = this.k, D = this.dog, v = Math.min(D.sp, D.hand * 1.25); if (v < K.quiet || D.vx * dx + D.vy * dy <= 0) return 0;
    const p = cl((v - K.quiet) / (K.charge - K.quiet), 0, 1), z = 1 + K.wild * cl((D.hand - 1500) / 1000, 0, 1), miss = Math.abs(D.vx * dy - D.vy * dx) / D.sp; return p * (2 - p) * cl((K.reach * (.5 + .5 * p) * z - d) / 90, 0, 1) * cl((K.path * (.4 + .6 * p) * z - miss) / 60, 0, 1);
  }

  // everybody looks at everybody else, once per pair. Eight numbers each: where the others are, how they move, how many, who is too close, how nervous
  _look() {
    const S = this.sheep, K = this.k, N = S.length; if (this._A.length < N * 8) this._A = new Float64Array(N * 8 + 64); const A = this._A; A.fill(0);
    const nb2 = K.nb * K.nb, qvx = this.gnx * K.run, qvy = this.gny * K.run;
    for (let i = 0; i < N; i++) {
      const s = S[i], sf = s.mode === 'field'; if (!sf && s.mode !== 'queue') continue;
      for (let j = i + 1; j < N; j++) {
        const q = S[j], qf = q.mode === 'field'; if (!qf && (!sf || q.mode !== 'queue')) continue;
        const ex = q.x - s.x, ey = q.y - s.y, e2 = ex * ex + ey * ey; if (e2 > nb2) continue;
        const e = Math.sqrt(e2) || 1, I = i * 8, J = j * 8, rr = K.sep * (s.r * s.room + q.r * q.room) / 2 * (s.a + q.a > 1.3 ? 1.4 : 1), less = K.loss + e * K.lossd;
        if (e < rr) { const f = (1 - e / rr + (e < 40 ? (40 - e) * .06 : 0)) / e; A[I + 5] -= ex * f; A[I + 6] -= ey * f; A[J + 5] += ex * f; A[J + 6] += ey * f; }
        let w = 1 - e2 / nb2;
        if (sf && !q.sit) {
          if (qf) { A[I] += ex * w; A[I + 1] += ey * w; A[I + 2] += q.vx * w; A[I + 3] += q.vy * w; A[I + 4] += w; if (q.a - less > A[I + 7]) A[I + 7] = q.a - less; }
          else { w *= 2.2; A[I] += ex * w; A[I + 1] += ey * w; A[I + 2] += qvx * w; A[I + 3] += qvy * w; A[I + 4] += w; if (A[I + 7] < .45) A[I + 7] = .45; } // she wants to be where the queue is
        }
        if (qf && !s.sit) {
          if (sf) { A[J] -= ex * w; A[J + 1] -= ey * w; A[J + 2] += s.vx * w; A[J + 3] += s.vy * w; A[J + 4] += w; if (s.a - less > A[J + 7]) A[J + 7] = s.a - less; }
          else { w *= 2.2; A[J] -= ex * w; A[J + 1] -= ey * w; A[J + 2] += qvx * w; A[J + 3] += qvy * w; A[J + 4] += w; if (A[J + 7] < .45) A[J + 7] = .45; }
        }
      }
    }
    return A;
  }

  _sheep(dt) {
    const K = this.k, D = this.dog, S = this.sheep, B = this.box;
    let cx = 0, cy = 0, n = 0, sv = 0, all = 0;
    for (const s of S) { if (s.guest) continue; all++; if (s.mode === 'field' && !s.sit) { cx += s.x; cy += s.y; n++; sv += hyp(s.vx, s.vy); } }
    if (n) { cx /= n; cy /= n; this.cx = cx; this.cy = cy; this.speed = sv / n; } this.n = n; this.gone = 1 - n / Math.max(1, all);
    const lie = D.lie, lull = 1 + (K.lull - 1) * cl((D.down - .2) / .3, 0, 1), R = (K.R + K.eye * D.eye) * (1 - lie) + K.Rlie * lie, want = 34 + 27 * Math.sqrt(n), left = K.follow * cl((this.gone - .5) / .4, 0, 1); let far = 0, worst = 0;
    // which way the dog is asking them to go: towards the finger, if it is past them
    let px = D.tx - D.x, py = D.ty - D.y; const pl = hyp(px, py); if (pl > 1) { px /= pl; py /= pl; }
    const asks = D.on && !D.out ? cl((pl - 60) / 200, 0, 1) : 0, A = this._look();
    for (let i = 0; i < S.length; i++) {
      const s = S[i]; if (s.mode !== 'field') continue;
      if (s.steer && s.steer(s, dt)) { s.scat = Math.max(0, s.scat - dt); s.bk = Math.max(0, s.bk - dt); s.a = Math.max(0, s.a - K.settle * dt); continue; } // a habit has taken over completely
      const ddx = s.x - D.x, ddy = s.y - D.y, dd = hyp(ddx, ddy) || 1, near = s.deaf ? 0 : cl(1 - dd / R, 0, 1);
      const tcx = cx - s.x, tcy = cy - s.y, tl = hyp(tcx, tcy) || 1; if (!s.sit && !s.guest) far = Math.max(far, tl);
      const I = i * 8, m = A[I + 4], sx = A[I + 5], sy = A[I + 6], na = A[I + 7];
      if (s.sit > 0) { const q = Math.exp(-9 * dt); s.vx *= q; s.vy *= q; s.a = 0; s.x += (s.vx + sx * 90) * dt; s.y += (s.vy + sy * 90) * dt; this._bounds(s, B); continue; }
      // nerves: the dog wakes them, they wake each other, and it wears off slowly, so a push keeps rolling
      const rush = s.deaf ? 0 : this._rush(ddx, ddy, dd), mind = near > 0 ? Math.min(K.fright - .04, near * 1.4 + .1) : 0, tight = !s.deaf && D.on && dd < K.crowd; if (rush > worst) worst = rush;
      if (mind > s.a) s.a = Math.min(mind, s.a + K.nerve * dt); else if (tight) s.a = Math.min(1, s.a + K.creep * (1 - dd / K.crowd) * dt); else s.a = Math.max(0, s.a - K.settle * (s.a > K.fright ? K.shaken : 1) * lull * dt);
      if (rush > .02) { const top = Math.min(1, K.fright - .12 + rush * (.35 + .7 * rush)); if (s.a < top) s.a = Math.min(top, s.a + (.25 + rush) * K.nerve * 2 * dt); } // the faster he comes, the more frightened she gets
      if (na > s.a) s.a = Math.min(na, s.a + K.nerve * .8 * dt);
      s.up = s.a > .12 ? Math.min(1, s.up + dt * 4) : Math.max(0, s.up - dt * .25); // awake: for a while after being worked she still knows where everybody is going
      s.scat = Math.max(0, s.scat - dt); s.bk = Math.max(0, s.bk - dt * (s.a < .35 ? 2 : 1));
      if (s.scat > 0) { const q = Math.exp(-1.6 * dt); s.vx = s.vx * q + sx * 900 * dt; s.vy = s.vy * q + sy * 900 * dt; s.ix = s.iy = 0; }
      else {
        let gx = 0, gy = 0; const a = s.a, fr = cl((a - K.fright) / (1 - K.fright), 0, 1), ok = 1 - fr, see = Math.max(ok, Math.min(.8, left)); // where she would like to be going
        if (near > 0 || rush > 0) { // away from him, leaning towards the others and the way he is asking
          const bend = .42 * cl(tl / 110, 0, 1) * (1 - near * .5) * ok * s.own, ask = .5 * asks * ok, hot = Math.max(rush, fr * cl(D.sp / 900, 0, 1));
          let ux = ddx / dd * (1 - bend) + tcx / tl * bend, uy = ddy / dd * (1 - bend) + tcy / tl * bend; ux = ux * (1 - ask) + px * ask; uy = uy * (1 - ask) + py * ask;
          if (hot > .04) { // a charge: she breaks to the side she is on, and he goes by
            if (!s.side) s.side = Math.sign(D.hx * ddy - D.hy * ddx) || (this.r() < .5 ? -1 : 1);
            ux = ux * (1 - hot * .7) - D.hy * s.side * hot * 1.15 - D.hx * hot * .2; uy = uy * (1 - hot * .7) + D.hx * s.side * hot * 1.15 - D.hy * hot * .2;
          }
          const f = near * 2.3 + rush * 2; gx += ux * f; gy += uy * f;
        }
        if (a < K.fright * .8) s.side = 0;
        if (m) { const l = hyp(A[I], A[I + 1]) || 1, g = K.coh * s.own * cl(a * 1.6, 0, 1) * cl(l / m / 45, 0, 1) * ok, v = K.ali * (1 - fr * .7) / m / K.run; gx += A[I] / l * g + A[I + 2] * v; gy += A[I + 1] / l * g + A[I + 3] * v; }
        const far2 = tl - want * s.snug; if (n > 1 && far2 > 0 && !fr) { const f = K.home * cl(far2 / 170, 0, 1.2) * (.3 + a * .4 * s.own + lie * .5); gx += tcx / tl * f; gy += tcy / tl * f; s.a = Math.max(s.a, Math.min(.05 + lie * .11, far2 / 300)); } // strays come back by themselves, slowly while he is about, sooner when he lies down
        if (s.bk > 0 && s.bg) { const g = s.bg, d = s.bs; gx += (-g.ny * d - g.nx * .7) * 1.3; gy += (g.nx * d - g.ny * .7) * 1.3; } // she has refused: along the fence and away
        else for (const g of this.gates) if (!g.shut && g.pull !== 0) { // a gate draws them, and the fence beside it leads to it. Not the frightened, and not those who are just grazing
          const pull = g.pull === undefined ? 1 : g.pull, push = pull > 1 ? .25 * pull : 0, ex = g.x - g.nx * 40 - s.x, ey = g.y - g.ny * 40 - s.y, e = hyp(ex, ey) || 1, rr = g.reach || K.gateR, w = Math.max(push, pull * s.up * Math.max(see, .8 * (g.brave || 0))), off = (g.x - s.x) * g.nx + (g.y - s.y) * g.ny;
          if (e < rr) { const f = (1 - e / rr) * K.gate * w * cl((e - (g.q && g.q.length ? 40 + 12 * g.q.length : 0)) / 50, 0, 1); gx += ex / e * f; gy += ey / e * f; s.a = Math.max(s.a, push ? .24 : .24 * s.up); }
          else { if (off < 170 && off > -20) { const f = (1 - off / 170) * w, d = Math.sign(-ex * g.ny + ey * g.nx); gx -= g.ny * d * f; gy += g.nx * d * f; } if (left * s.up > .02) { const f = left * s.up * see; gx += ex / e * f; gy += ey / e * f; s.a = Math.max(s.a, .3 * f); } }
        }
        // the edge of the field turns them, it does not stop them
        const M = 95; if (s.x < B.x0 + M) gx += (1 - (s.x - B.x0) / M) * 1.5; if (s.x > B.x1 - M) gx -= (1 - (B.x1 - s.x) / M) * 1.5; if (s.y < B.y0 + M) gy += (1 - (s.y - B.y0) / M) * 1.5; if (s.y > B.y1 - M) gy -= (1 - (B.y1 - s.y) / M) * 1.5;
        if (this.on.force) { const q = this.on.force(s, gx, gy, dt); if (q) { gx = q[0]; gy = q[1]; } }
        { const w = Math.sin(this.t * s.beat + s.id * 2.4) * K.sway * ok, c = 1 - w * w / 2; [gx, gy] = [gx * c - gy * w, gy * c + gx * w]; } // nobody walks quite straight
        const q = 1 - Math.exp(-dt / (rush > .1 ? .02 : K.ease)); gx = s.ix += (gx - s.ix) * q; gy = s.iy += (gy - s.iy) * q;
        const g = hyp(gx, gy), b = s.a, top = (b < K.fright ? K.calm + (K.run - K.calm) * b / K.fright : K.run + (K.panic - K.run) * (b - K.fright) / (1 - K.fright)) * s.top; let sp = Math.min(1, g) * top;
        s.w -= dt; if (s.w < 0) { s.w = 1.2 + this.r() * 4; s.h = this.r() * 6.283; s.go = this.r() < .4; }
        if (b < .08 && g < .25) { gx = Math.cos(s.h); gy = Math.sin(s.h); sp = s.go ? 26 : 0; } // grazing
        const gl = hyp(gx, gy) || 1, ex = gx / gl * sp + sx * 330 - s.vx, ey = gy / gl * sp + sy * 330 - s.vy, e = hyp(ex, ey) || 1, mm = Math.min(e * (1 - Math.exp(-14 * dt)), K.acc * (.35 + b) * dt); s.vx += ex / e * mm; s.vy += ey / e * mm;
      }
      s.x += s.vx * dt; s.y += s.vy * dt; this._nudge(s, dt); this._walls(s); this._bounds(s, B); this._face(s, dt);
    }
    this.spread = far; D.rush = worst;
  }
  // nobody stands inside the dog: he shoulders her aside
  _nudge(s, dt) {
    const D = this.dog, dx = s.x - D.x, dy = s.y - D.y, r = 30 + 20 * s.r; if (s.soft || Math.abs(dx) > r || Math.abs(dy) > r) return;
    const d = hyp(dx, dy) || 1; if (d < r) { const q = (r - d) * (1 - Math.exp(-14 * dt)) / d; s.x += dx * q; s.y += dy * q; }
  }
  // she turns round when she has gone a few steps backwards, not every time somebody jostles her
  _face(s, dt, way) {
    const v = s.vx * s.face; s.rev = v < -10 ? (s.rev || 0) - v * dt : Math.max(0, (s.rev || 0) - (40 + v) * dt); if (way && s.face !== way && Math.abs(s.vx) < 30) s.rev += 50 * dt;
    if (s.rev > 15) { s.face = -s.face; s.rev = 0; }
  }
  _bounds(s, B) {
    const r = 26 * s.r; if (s.x < B.x0 + r) { s.x = B.x0 + r; if (s.vx < 0) s.vx *= -.2; } if (s.x > B.x1 - r) { s.x = B.x1 - r; if (s.vx > 0) s.vx *= -.2; }
    if (s.y < B.y0 + r) { s.y = B.y0 + r; if (s.vy < 0) s.vy *= -.2; } if (s.y > B.y1 - r) { s.y = B.y1 - r; if (s.vy > 0) s.vy *= -.2; }
  }
  _walls(s) { // a wall is a thick line; she slides along it
    for (const w of this.walls) {
      if (w.off) continue; const ex = w.x1 - w.x0, ey = w.y1 - w.y0, L2 = ex * ex + ey * ey || 1, t = cl(((s.x - w.x0) * ex + (s.y - w.y0) * ey) / L2, 0, 1), qx = w.x0 + ex * t, qy = w.y0 + ey * t;
      let dx = s.x - qx, dy = s.y - qy, d = hyp(dx, dy); const R = 22 * s.r + (w.w || 10); if (d >= R) continue;
      if (d < .01) { dx = -ey; dy = ex; d = hyp(dx, dy) || 1; } dx /= d; dy /= d; s.x = qx + dx * R; s.y = qy + dy * R;
      const vn = s.vx * dx + s.vy * dy; if (vn < 0) { s.vx -= dx * vn; s.vy -= dy * vn; if (this.on.bump) this.on.bump(s, w, -vn); }
    }
  }

  /* A gate has a mouth. A calm sheep that reaches it belongs to the gate: she waits her turn and goes over when the gate says so.
     A frightened one refuses, and one that is waiting leaves again if he charges right up behind her.
     gate: {x, y, nx, ny, mouth, pull, reach, shut, lane, trot, baulk}. baulk: 1 as usual, 0 nobody ever refuses here.
     on.ready(gate, queue) is asked every step: return true to send one over. on.baulk(sheep, gate, left): left is true if she was already waiting */
  _gates(dt) {
    const K = this.k, D = this.dog;
    for (const g of this.gates) {
      const q = g.q || (g.q = []), shy = g.baulk === undefined ? 1 : g.baulk; g.dry = q.length || g.shut ? 0 : (g.dry || 0) + dt; g.brave = cl((g.dry - K.mercy) / K.mercy, 0, 1); // seconds without a newcomer, and what comes of it
      const dare = shy > 0 ? K.fright + .38 * Math.max(1 - shy, cl((g.pull || 1) - 1, 0, 1), g.brave) : 9; // how nervous she may be and still go in
      let M = g.mouth === undefined ? 118 : g.mouth; for (const s of q) if (s.slot > 0) M = Math.max(M, Flock.HEAP[s.slot][2] * 37 + 60);
      if (!g.shut) for (const s of this.sheep) {
        if (s.mode !== 'field' || s.sit || s.noGate) continue; const ex = s.x - g.x, ey = s.y - g.y, d = hyp(ex, ey); if (d > M + 60 || ex * g.nx + ey * g.ny > 16) continue;
        if (s.a > dare || (s.scat > 0 && shy > 0)) { if (!(s.bk > 0) && shy > 0) { s.bk = .7 + this.r() * .6; s.bg = g; s.bs = Math.sign(-ex * g.ny + ey * g.nx) || 1; if (this.on.baulk) this.on.baulk(s, g, false); } }
        else if (d < M && !(s.bk > 0) && s.scat <= 0 && q.length < (g.room || 7)) { s.mode = 'queue'; s.qt = 0; s.slot = -1; s.a = Math.min(s.a, .45); q.push(s); this._stand(g, s); if (this.on.queue) this.on.queue(s, g); }
      }
      if (q.length > 1 && q[0].slot > 0) { const o = q.find(p => p.slot === 0); if (o) { o.slot = q[0].slot; q[0].slot = 0; q.sort((x, y) => x.slot - y.slot); } } // a place has put somebody first: the two change places
      for (let i = q.length - 1; i >= 0; i--) { // the crowd at the gate shuffles up
        const s = q[i]; s.qt += dt; if (!(s.slot >= 0)) this._stand(g, s);
        const dx = s.x - D.x, dy = s.y - D.y, rush = s.deaf || !shy ? 0 : this._rush(dx, dy, hyp(dx, dy) || 1) * Math.min(1, shy);
        if (rush > .3) { s.a = Math.min(1, s.a + rush * K.nerve * 2 * dt); if (s.a > K.fright + .12) { this._quit(g, i); continue; } } else s.a += (.35 - s.a) * (1 - Math.exp(-2 * dt));
        const p = Flock.HEAP[s.slot], b = 34 + p[0] * 37, c = p[1] * 37, gx = g.x - g.nx * b - g.ny * c - s.x, gy = g.y - g.ny * b + g.nx * c - s.y, l = hyp(gx, gy), v = l > 1 ? Math.min(300, l * 8) / l : 0, f = 1 - Math.exp(-12 * dt);
        s.vx += (gx * v - s.vx) * f; s.vy += (gy * v - s.vy) * f; s.x += s.vx * dt; s.y += s.vy * dt; this._face(s, dt, g.nx);
      }
      if (!q.length) continue;
      if (this.on.ready) { if (this.on.ready(g, q)) this._send(g, q); } else { g.wait = (g.wait || 0) - dt; if (g.wait <= 0) { g.wait = .2; this._send(g, q); } }
    }
    for (const s of this.sheep) if (s.mode === 'leap') this._leap(s, dt); else if (s.mode === 'away') this._away(s, dt);
  }
  // the best free spot for a newcomer: near the gate, but near to her too. One who goes last stands aside
  _stand(g, s) {
    const H = Flock.HEAP, q = g.q, dx = s.x - g.x, dy = s.y - g.y, b = -(dx * g.nx + dy * g.ny) - 34, c = -dx * g.ny + dy * g.nx; let best = -1, bd = 1e9;
    if (q[0] === s && q.length > 1) { const o = q.find(p => p !== s && p.slot === 0); s.slot = 0; if (o) { o.slot = -1; this._stand(g, o); } return; } // somebody put her at the front on purpose
    for (let i = s.last ? 5 : 0; i < H.length; i++) { const p = H[i]; if (q.some(o => o !== s && o.slot === i)) continue; const d = hyp(p[0] * 37 - b, p[1] * 37 - c) + p[2] * 45; if (d < bd) { bd = d; best = i; } }
    s.slot = best; q.sort((x, y) => x.slot - y.slot);
  }
  // somebody has gone from spot `hole`: the nearest one behind steps up, and so on out to the edge
  _close(g, hole) {
    const H = Flock.HEAP, q = g.q;
    for (let n = 0; n < 40; n++) {
      const h = H[hole]; let best = null, bd = 1.75; for (const s of q) { if (s.slot <= hole || s.guest || (s.last && q.length > 1)) continue; const p = H[s.slot], d = hyp(p[0] - h[0], p[1] - h[1]) - (p[0] - h[0]) * .25; if (d < bd) { bd = d; best = s; } }
      if (!best) break; const k = best.slot; best.slot = hole; hole = k;
    }
    q.sort((x, y) => x.slot - y.slot);
  }
  _quit(g, i) { // she was waiting, and now she is not
    const D = this.dog, s = g.q.splice(i, 1)[0], k = s.slot, dx = s.x - D.x, dy = s.y - D.y; s.slot = -1; s.mode = 'field'; s.bk = .8 + this.r() * .6; s.bg = g; s.bs = Math.sign(-(s.x - g.x) * g.ny + (s.y - g.y) * g.nx) || 1; s.side = Math.sign(D.hx * dy - D.hy * dx) || 1; s.a = 1; s.ix = s.iy = 0; this._close(g, k); if (this.on.baulk) this.on.baulk(s, g, true);
  }
  _send(g, q) {
    let i = 0; if (this.on.pick) { i = this.on.pick(q, g); if (i < 0) return null; }
    const s = q.splice(i, 1)[0], k = s.slot; s.slot = -1; if (k >= 0) this._close(g, k); s.mode = 'leap'; s.lt = 0; s.ld = .4; s.lx = s.x; s.ly = s.y; s.g = g; g.sent = (g.sent || 0) + 1; if (this.on.leap) this.on.leap(s, g, g.sent); return s;
  }
  _leap(s, dt) {
    const g = s.g, t = Math.min(1, (s.lt += dt) / s.ld); s.x = s.lx + (g.x + g.nx * 78 - s.lx) * t; s.y = s.ly + (g.y + g.ny * 78 - s.ly) * t; s.z = Math.sin(Math.PI * t) * 74; if (g.nx) s.face = g.nx;
    if (t >= 1) { s.z = 0; s.mode = 'away'; s.vx = g.nx * 330; s.vy = g.ny * 330; s.leg = 0; if (this.on.over) this.on.over(s, g); }
  }
  _away(s, dt) { // once over, she follows the lane to the next field
    const g = s.g, L = g.lane; if (!L) { s.x += s.vx * dt; s.y += s.vy * dt; return; }
    const i = s.leg || 0; if (i >= L.length) { s.mode = 'arrived'; s.vx *= .5; s.vy *= .5; if (this.on.arrive) this.on.arrive(s, g); return; }
    const w = L[i], rr = w.r === undefined ? 40 : w.r, ex = w.x + Math.sin(s.id * 2.4) * rr - s.x, ey = w.y + Math.cos(s.id * 3.7) * rr - s.y, e = hyp(ex, ey) || 1, v = g.trot || 420, f = 1 - Math.exp(-7 * dt);
    s.vx += (ex / e * v - s.vx) * f; s.vy += (ey / e * v - s.vy) * f; s.x += s.vx * dt; s.y += s.vy * dt; s.a = .5; if (Math.abs(s.vx) > 30) s.face = Math.sign(s.vx); if (e < 46) s.leg = i + 1;
  }
}
// where the crowd at a gate stands: a heap of spots, nearest first. [steps back, steps aside, how far out]
Flock.HEAP = (() => { const a = []; for (let j = 0; j < 9; j++) for (let i = -6; i <= 6; i++) { const b = j * .88, c = i + (j % 2 ? .5 : 0); a.push([b, c, hyp(b * .92, c * 1.15)]); } return a.sort((p, q) => p[2] - q[2] || p[1] - q[1]).slice(0, 60); })();

/* ---- simulated hands ----
   Handler knows how to herd, with a human hand: late, smoothed, never quite right.
   Swiper knows nothing: finger down somewhere behind them, swipe at the gate, lift, again. */
class Handler {
  constructor(o = {}) { this.o = Object.assign({ lag: .18, hand: 1500, wob: 12, care: 1 }, o); this.x = null; this.think = 0; this.down = false; }
  step(F, dt, rand = Math.random) {
    const D = F.dog, S = F.sheep.filter(s => s.mode === 'field' && !s.sit && !s.guest), g = F.gates.find(q => !q.shut);
    if (this.x === null) { this.x = this.hx = D.x; this.y = this.hy = D.y; }
    if (!S.length || !g) { if (this.down) { F.lie(); this.down = false; } return; }
    this.think -= dt;
    if (this.think <= 0) {
      this.think = this.o.lag; let cx = 0, cy = 0, worst = null, wd = 0; for (const s of S) { cx += s.x; cy += s.y; } cx /= S.length; cy /= S.length;
      for (const s of S) { const d = hyp(s.x - cx, s.y - cy); if (d > wd) { wd = d; worst = s; } }
      let tx, ty; if (wd > 105 + 20 * Math.sqrt(S.length)) { const dx = worst.x - cx, dy = worst.y - cy, l = hyp(dx, dy) || 1; tx = worst.x + dx / l * 130; ty = worst.y + dy / l * 130; }
      else { const dx = cx - g.x, dy = cy - g.y, l = hyp(dx, dy) || 1, back = wd * .7 + 120 * this.o.care; tx = cx + dx / l * back; ty = cy + dy / l * back; }
      const a0 = Math.atan2(D.y - cy, D.x - cx), da = turn(Math.atan2(ty - cy, tx - cx) - a0);
      if (Math.abs(da) > .7) { const a = a0 + Math.sign(da) * Math.min(.8, Math.abs(da)), R = Math.max(wd + 170, 250); tx = cx + Math.cos(a) * R; ty = cy + Math.sin(a) * R; }
      this.hx = tx + (rand() - .5) * this.o.wob * 2; this.hy = ty + (rand() - .5) * this.o.wob * 2;
    }
    const dx = this.hx - this.x, dy = this.hy - this.y, l = hyp(dx, dy) || 1, v = Math.min(this.o.hand * dt, l * (1 - Math.exp(-9 * dt))); this.x += dx / l * v; this.y += dy / l * v; F.point(this.x, this.y, !this.down); this.down = true;
  }
}
class Swiper {
  constructor(o = {}) { this.o = Object.assign({ speed: 1200, aim: 60, rest: .25, hold: .1 }, o); this.s = 0; this.t = 0; }
  step(F, dt, rand = Math.random) {
    const g = F.gates.find(q => !q.shut); if (!g) return; this.t -= dt;
    if (this.s === 0) {
      if (this.t > 0) return; const far = 120 + rand() * 260, ux = F.cx - g.x, uy = F.cy - g.y, l = hyp(ux, uy) || 1, o = this.o.aim * 3;
      this.x = F.cx + ux / l * far + (rand() - .5) * o; this.y = F.cy + uy / l * far + (rand() - .5) * o; this.gx = g.x + (rand() - .5) * this.o.aim; this.gy = g.y + (rand() - .5) * this.o.aim;
      this.s = 1; this.t = .12; F.point(this.x, this.y, true); return;
    }
    if (this.s === 1) {
      if (this.t <= 0) { const dx = this.gx - this.x, dy = this.gy - this.y, l = hyp(dx, dy) || 1, v = Math.min(l, this.o.speed * dt); this.x += dx / l * v; this.y += dy / l * v; if (l < 4) { this.s = 2; this.t = this.o.hold; } }
      F.point(this.x, this.y); return;
    }
    F.point(this.x, this.y); if (this.t <= 0) { F.lie(); this.s = 0; this.t = this.o.rest; }
  }
}
if (typeof module !== 'undefined') module.exports = { Flock, Handler, Swiper, TUNE };

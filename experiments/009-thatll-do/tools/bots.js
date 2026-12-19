/* bots.js: simulated hands, run inside the page by tools/play.mjs. Never shipped.
   BOT.run(seconds, opts) advances the game by hand (G.manual) at 60 steps a second with a hand on the glass, and returns a log. */
(() => {
  const hyp = Math.hypot, turn = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  // a person who has understood: goes round behind them, pushes towards `goal`, fetches strays. Late, smoothed, never exact
  class Herd {
    constructor(o = {}) { this.o = Object.assign({ lag: .2, hand: 1100, wob: 16, care: 1 }, o); this.think = 0; this.x = null; }
    step(dt, goal, S) {
      const F = G.F, D = F.dog; S = S || G.field().filter(s => !s.sit); if (this.x === null) { this.x = this.hx = D.x; this.y = this.hy = D.y; } if (!S.length) { BOT.up(); return; } this.think -= dt;
      if (this.think <= 0) {
        this.think = this.o.lag; let cx = 0, cy = 0, w = null, wd = 0; for (const s of S) { cx += s.x; cy += s.y; } cx /= S.length; cy /= S.length; for (const s of S) { const d = hyp(s.x - cx, s.y - cy); if (d > wd) { wd = d; w = s; } } let tx, ty;
        if (wd > 115 + 20 * Math.sqrt(S.length)) { const dx = w.x - cx, dy = w.y - cy, l = hyp(dx, dy) || 1; tx = w.x + dx / l * 130; ty = w.y + dy / l * 130; } else { const dx = cx - goal.x, dy = cy - goal.y, l = hyp(dx, dy) || 1, b = wd * .7 + 130 * this.o.care; tx = cx + dx / l * b; ty = cy + dy / l * b; }
        const a0 = Math.atan2(D.y - cy, D.x - cx), da = turn(Math.atan2(ty - cy, tx - cx) - a0); if (Math.abs(da) > .7) { const a = a0 + Math.sign(da) * Math.min(.8, Math.abs(da)), R = Math.max(wd + 170, 250); tx = cx + Math.cos(a) * R; ty = cy + Math.sin(a) * R; }
        this.hx = Math.max(-30, Math.min(1030, tx + (Math.random() - .5) * this.o.wob * 2)); this.hy = Math.max(20, Math.min(1020, ty + (Math.random() - .5) * this.o.wob * 2));
      }
      const dx = this.hx - this.x, dy = this.hy - this.y, l = hyp(dx, dy) || 1, v = Math.min(this.o.hand * dt, l * (1 - Math.exp(-9 * dt))); this.x += dx / l * v; this.y += dy / l * v; BOT.to(this.x, this.y);
    }
  }
  const BOT = window.BOT = {
    down: false, t: 0, log: [], hand: new Herd(), Herd, barkAt: 0,
    to(x, y) { G.hand.auto = true; G.hand.mouse = false; if (!this.down) { G.handOn(); } G.point(x, y, !this.down); this.down = true; }, up() { if (this.down) G.lift(); this.down = false; }, tap() { if (G.now - this.barkAt < .5) return; this.barkAt = G.now; if (G.tap && G.tap(-1, -1, true)) return; G.bark(); },
    walk(x, y, v = 700, dt = 1 / 60) { const D = G.F.dog, dx = x - D.x, dy = y - D.y, l = hyp(dx, dy) || 1, k = Math.min(1, v / G.F.k.dogSnap / l); this.to(D.x + dx * k, D.y + dy * k); return l < 30; },
    plans: {}, // BOT.plans[placeId](dt) plays that place; places that are only herding need none
    play(dt) {
      if (G.st === 'title') { if (G.now > .6) this.tap(); return; } if (G.st === 'end' || G.st === 'label') return; const p = G.p, f = this.plans[G.st === 'play' ? p.id : G.st]; if (f) return f.call(this, dt, p);
      if (G.st !== 'play' || G.moving || G.finished) { this.up(); return; } const sit = G.F.sheep.filter(s => s.sit && s.mode === 'field'); if (sit.length && (!this.saw || G.now - this.saw > 3.2)) { if (!this.saw) this.saw = G.now; else { const s = sit[0]; if (this.walk(s.x - 90, s.y + 40, 900) || hyp(G.F.dog.x - s.x, G.F.dog.y - s.y) < 230) { this.tap(); this.saw = 0; } return; } } else if (!sit.length) this.saw = 0; this.hand.step(dt, G.gate || { x: 985, y: 500 });
    },
    run(secs, o = {}) { G.manual = true; const dt = 1 / 60, n = Math.round(secs * 60), was = this.last || {}; for (let i = 0; i < n; i++) { if (!o.still) this.play(dt); G.tick(dt); if (o.until && o.until()) break; const c = Talk.cur; if (c && c.n >= 0 && c.lines[c.n] !== was.line) { was.line = c.lines[c.n]; this.log.push(`${G.now.toFixed(1)} ${was.line.w}: ${was.line.s}`); } if (G.p && G.p.id !== was.p) { was.p = G.p.id; this.log.push(`${G.now.toFixed(1)} == ${G.p.id}`); } if (G.st !== was.st) { was.st = G.st; this.log.push(`${G.now.toFixed(1)} -- ${G.st}`); } if (G.over !== was.o) { was.o = G.over; if (G.over === 1 || G.over === G.expect()) this.log.push(`${G.now.toFixed(1)} over ${G.over}`); } } this.last = was; G.draw(1 / 60); const L = this.log; this.log = []; return L; },
  };
})();

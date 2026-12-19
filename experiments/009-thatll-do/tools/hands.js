/* hands.js: other kinds of player, for tools/full.mjs. BOT.style picks one:
   good   has understood (the plans in tools/plans)
   wave   waves a finger about, lifts now and then, barks now and then, aims at nothing
   charge runs straight at them again and again and barks all the time
   slow   good, but with long pauses: puts the phone down, looks away
   still  barks once at the title and then does nothing at all
   gate   good, but tries to drive Ian through the gate on the hill
   wild   changes its mind every few seconds: follows one sheep and barks at any moment, hammers, lies about, plays properly for a bit
   From the dark on everybody follows the thread, because there is nothing else there to do. */
(() => {
  const good = BOT.play, rnd = (a, b) => a + Math.random() * (b - a); BOT.style = 'good'; let t = 0, w = { x: 500, y: 500, till: 0, up: 0, bark: 3, v: 900 }, z = {};
  BOT.play = function (dt) {
    t += dt; if (G.st === 'title') { if (G.now > .6) this.tap(); return; } const night = G.p && G.p.id === 'night'; if (this.style === 'good' || night) return good.call(this, dt);
    if (this.style === 'still') { this.up(); return; }
    if (this.style === 'slow') { if (t % 9 > 5.5) { this.up(); return; } return good.call(this, dt); }
    if (this.style === 'gate') { // wants to take Ian through the gate like any other sheep, until he is told
      const I = G.find('Ian'), S = G.p.id === 'hill' && PLACES[G.i].art.S, g = G.gate; if (!S || !I || !g || S.act !== 'run' || S.tag) return good.call(this, dt);
      const x = I.x - g.x, y = I.y - g.y, l = Math.hypot(x, y) || 1; this.walk(I.x + x / l * 175, I.y + y / l * 175, 1100); return;
    }
    if (this.style === 'wild') {
      const D = G.F.dog; if (!z.till || t > z.till) { z.till = t + rnd(1.2, 5); z.k = ['near', 'near', 'hammer', 'lie', 'good', 'good', 'sweep'][Math.random() * 7 | 0]; const S = G.F.sheep.filter(s => s.mode !== 'gone' && s.mode !== 'off' && !s.hidden), N = S.filter(s => s.name); z.s = (Math.random() < .6 && N.length ? N : S)[Math.random() * (Math.random() < .6 && N.length ? N.length : S.length) | 0]; z.dx = rnd(-150, 150); z.dy = rnd(-110, 130); z.b = t + rnd(.1, 3); z.gap = z.k === 'hammer' ? .5 : rnd(.5, 2.6); }
      if (t > z.b) { z.b = t + z.gap * rnd(.4, 1.6); this.barkAt = -9; this.tap(); if (Math.random() < .3) z.dx = rnd(-150, 150); }
      if (z.k === 'good') return good.call(this, dt); if (z.k === 'lie') { this.up(); return; } if (z.s && z.k !== 'sweep') { this.walk(z.s.x + z.dx, z.s.y + z.dy, 900); return; } this.walk(500 + Math.sin(t * 1.7) * 430, 560 + Math.cos(t * 1.1) * 380, 1300); return;
    }
    if (t > w.bark) { w.bark = t + (this.style === 'charge' ? rnd(.7, 1.6) : rnd(2.5, 7)); this.tap(); }
    if (t > w.till) { const F = G.F; if (this.style === 'charge') { const a = rnd(0, 6.28); w.x = F.cx + Math.cos(a) * 60; w.y = F.cy + Math.sin(a) * 60; w.till = t + rnd(.4, 1); w.v = 1900; } else { w.x = rnd(60, 940); w.y = rnd(160, 960); w.till = t + rnd(.5, 1.8); w.v = rnd(350, 1300); if (Math.random() < .28) w.up = t + rnd(.6, 2.2); } }
    if (t < w.up) { this.up(); return; } this.walk(w.x, w.y, w.v);
  };
})();

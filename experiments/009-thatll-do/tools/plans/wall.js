/* a hand at the wall: somebody who has understood. Sees a new gate, sees them pile up against it, strolls over and has a look at it. Then
   herds them to the one nobody likes, and when only Maud is left, goes over it himself. Glenys stands by the gate and will not go yet: leaves her be. Uses only what can be seen on the screen. */
BOT.plans.wall = function (dt, p) {
  const D = G.F.dog, g = p.st.g, M = G.find('Maud'), me = this.wall || (this.wall = { n: -1, t: 0, x: 0, y: 0, over: 0, wait: 0 });
  if (G.moving || G.finished) { this.up(); return; }
  if (g && g.pin) { // there is a gate: a moment to take it in, then over there, in no hurry and not very exactly; and with the thread in his teeth, away
    if (!g.bite) me.b = 0; else if ((me.b += dt) > .35) { this.walk(me.n === 1 ? 260 : 330, Math.min(900, g.y + 190), 700); return; }
    if (me.n !== g.n) { me.n = g.n; me.t = 0; me.wait = [2, 1.5, 1.6][g.n] + Math.random() * 1.2; me.x = [735, 735, 690][g.n] + (Math.random() - .5) * 60; me.y = g.y + [-105, -150, -60][g.n] + (Math.random() - .5) * 60; me.v = 420 + Math.random() * 300; }
    me.t += dt; if (me.t < me.wait) { if (me.t < me.wait * .5) this.up(); else this.walk(D.x + 30, D.y + (g.y - D.y) * .12, 160); return; }
    this.walk(me.x + Math.sin(G.now * 3) * 5, me.y + Math.cos(G.now * 2.3) * 5, Math.hypot(D.x - me.x, D.y - me.y) > 150 ? me.v : 210); return;
  }
  if (!p.st.open) { this.up(); return; }
  const S = G.field().filter(s => s !== M && !s.noGate); if (S.length > 1 || (S.length && S[0].name !== 'Doreen')) { this.hand.step(dt, G.gate, S); return; }
  if (G.gate.q && G.gate.q.length > 1) { this.up(); return; } // they are going over, to music: watch
  if (M.mode === 'field') { if (me.over < 1.8) { me.over += dt; this.walk(M.x - 60, M.y + 20, 300); return; } this.walk(D.y > 760 && D.y < 840 ? 1010 : 790, 800, 620); return; } this.up(); // nothing moves her, so: after you
};

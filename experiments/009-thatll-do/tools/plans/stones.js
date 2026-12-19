/* The Stones. BOT.stones picks the hand: undefined, somebody who understands after a while; 'wave', a finger going to and fro for ever;
   'charge', somebody who chases and barks; 'nervy', somebody who keeps letting go and grabbing again; 'block', somebody who stands in the way;
   'late', somebody who needs telling twice. */
BOT.stones = BOT.stones || '';
BOT.plans.stones = function (dt, p) {
  const D = G.F.dog, C = { x: 500, y: 530 }, M = this.sm = G.t < .05 || !this.sm ? { t: 0, a: 0, o: Math.random() * 9, f: .8 + Math.random() * .4 } : this.sm; M.t += dt; const near = G.F.sheep.filter(s => s.mode === 'ring');
  if (G.finished || G.moving) { this.up(); return; }
  // run round behind them, a bit late and never quite on the line
  const chase = v => { const a = Math.atan2(D.y - C.y, D.x - C.x), w = v / 300; M.a += ((Math.sin((M.t + M.o) * 1.7) + Math.sin((M.t + M.o) * 2.9)) * 30 - M.a) * dt * 2; this.walk(C.x + Math.cos(a + w * .5) * (300 + M.a), C.y + Math.sin(a + w * .5) * (300 + M.a), v); };
  if (this.stones === 'wave') { const k = (M.t + M.o) * 2.1 * M.f; this.to(500 + Math.sin(k) * 300 + Math.sin(k * .37) * 90, 560 + Math.cos(k * .73) * 230); return; }
  if (this.stones === 'charge') { chase(1100 * M.f); if (Math.floor(M.t * 1.6) !== M.b) { M.b = Math.floor(M.t * 1.6); this.tap(); } return; }
  if (this.stones === 'nervy') { if (M.t % 5 < 3) chase(600 * M.f); else this.up(); return; }
  if (this.stones === 'block' && M.t < 22 * M.f) { const a = M.o + Math.floor(M.t / 5) * 1.9; this.walk(C.x + Math.cos(a) * 250, C.y + Math.sin(a) * 250, 700); if (Math.floor(M.t / 2.2) !== M.b) { M.b = Math.floor(M.t / 2.2); this.tap(); } return; }
  // the one who understands: follows them in, chases, tries barking, hears "less dog" or sees the tag shaking, and lets go
  if (M.r === undefined) { M.r = 10 + Math.random() * 6 + (this.stones === 'late' ? 10 : 0); M.v = 480 + Math.random() * 420; }
  if (M.t < 2.2) { const b = near.reduce((a, s) => (s.x > a.x ? s : a), { x: -1e9 }); this.to(Math.min(1000, b.x + 120), b.y + 60); return; }
  if (M.t < M.r + 4 && this.stones !== 'block') { chase(M.v); if (M.t > 9 && !M.b) { M.b = 1; this.tap(); } return; }
  this.up();
};

/* the hand in the dark: follows the thread, barks when Doreen has spoken, leads her home at her pace, goes over first, lets go */
BOT.plans.night = function (dt) {
  const N = G.N, D = G.F.dog, s = N.D, hyp = Math.hypot, go = (x, y, pull) => { const dx = x - D.x, dy = y - D.y, l = hyp(dx, dy) || 1, k = Math.min(1, pull / l); this.to(D.x + dx * k, D.y + dy * k); return l; };
  if (N.st === 'credits') { const wait = this.wait === undefined ? 15 : this.wait; if (N.tt < wait) { if (N.tt < 3 && N.tt > 1) go(D.x + 60, D.y - 10, 100); else this.up(); return; } if (N.tt > wait && N.tt < wait + .1) this.tap(); if (N.tt < wait + 2.4) { this.up(); return; } const w = N.way[N.wi]; go(w.x, w.y, 260); return; }
  if (N.st === 'out') { this.tt = (this.tt || 0) + dt; if (this.tt > 6) { this.tt = 0; this.tap(); } const w = N.way[N.wi], z = this.zag = (this.zag || 0) + dt; go(w.x + Math.sin(z * 2.1) * 60, w.y + Math.cos(z * 1.7) * 60, 250); if (N.way.length - 1 === N.wi) go(s.x + 120, s.y + 50, 250); return; }
  if (N.st === 'found') { if (hyp(D.x - s.x, D.y - s.y) > 170) go(s.x + 110, s.y + 40, 120); else this.up(); if (N.said > 4) this.tap(); return; }
  if (N.st === 'walk') { if (N.nib || s.sit) { if (hyp(D.x - s.x, D.y - s.y) > 190) go(s.x + 60, s.y, 120); else this.up(); return; } const w = N.way[N.wi], d = hyp(D.x - s.x, D.y - s.y); if (d > 300) { this.up(); return; } go(w.x, w.y, d > 210 ? 70 : 130); return; }
  if (N.st === 'gate') { const w = N.home[1]; if (N.gt > 1.2) go(w.x, w.y + 40, 160); else this.up(); return; }
  if (N.st === 'leap' || N.st === 'in') { return; }
  this.up();
};

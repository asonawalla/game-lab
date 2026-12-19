/* A hand for THE VILLAGE. BOT.mode picks whose: 'know' understands (late, imprecise), 'wave' only waves a finger about, 'charge' runs at things and barks all the time. */
BOT.plans.village = function (dt, p) {
  const D = G.F.dog, M = this.village = this.village && this.village.day === p.marks ? this.village : { day: p.marks, t: 0, see: 0, x: D.x, y: D.y, next: 0, bark: 0 }; M.t += dt; const mode = this.mode || 'know', R = Math.random;
  if (mode === 'wave' || mode === 'charge') {
    const wave = mode === 'wave'; M.next -= dt; if (M.next < 0) { M.next = wave ? .5 + R() * 1.1 : .35 + R() * .5; const S = G.field(), s = S[Math.floor(R() * S.length)]; if (wave) { M.gx = 60 + R() * 880; M.gy = 420 + R() * 420; M.up = R() < .25; } else { const g = p.guests.find(a => a.out && !a.off) || s || { x: 500, y: 600 }; M.gx = g.x + (R() - .5) * 120; M.gy = g.y + (R() - .5) * 120; } }
    if (M.up && wave) { this.up(); } else { const k = 1 - Math.exp(-dt * (wave ? 5 : 11)); M.x += (M.gx - M.x) * k; M.y += (M.gy - M.y) * k; this.to(M.x, M.y); } M.bark -= dt; if (M.bark < 0) { M.bark = wave ? 5 + R() * 6 : .7 + R() * .6; this.tap(); } return;
  }
  if (G.finished || G.moving) { this.up(); return; }
  // somebody is standing at the gate who is not a sheep: look for a second or two, go to the front, shout from close by
  const at = p.guests.filter(a => a.out && !a.off && a.stood > .05); if (at.length) {
    if (!M.see) M.wait = 1.2 + R() * 1.6; M.see += dt; if (M.see > M.wait) { const a = at.sort((q, r) => Math.hypot(q.x - D.x, q.y - D.y) - Math.hypot(r.x - D.x, r.y - D.y))[0]; if (!M.side) M.side = D.y > 620 ? 1 : -1; const tx = a.x + (a.kind === 'van' ? 60 : 50), ty = a.y + M.side * (a.kind === 'van' && M.side > 0 ? 70 : 118), far = Math.hypot(tx - D.x, ty - D.y);
      if (far > 330 && Math.abs(D.y - 600) < 190) this.walk(D.x - 60, 600 + M.side * 230, 760, dt); else this.walk(tx, ty, 720, dt); M.bark -= dt; if (p.far(a, D) < 135 && M.bark < 0) { this.tap(); M.bark = .9 + R() * .5; } return; }
  } else { M.see = 0; M.side = 0; }
  this.hand.step(dt, { x: 38, y: 600 });
};

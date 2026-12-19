/* Home, played by somebody who has been here all day. She only knows what the picture shows her, and she is always a little late. */
BOT.plans.home = function (dt, p) {
  const H = p.st, D = G.F.dog, d = (x, y) => Math.hypot(D.x - x, D.y - y), W = this.homeW = this.homeW || {}; if (W.ph !== H.ph) { W.ph = H.ph; W.t = 0; W.slow = .35 + Math.random() * .6; } W.t += dt;
  if (H.ph === 'joyce') { const J = G.find('Joyce'); if (!(H.q && H.q.k === 'up')) { if (W.t > .8 && W.t < 3) this.walk(170, 720, 420); else this.up(); return; } if (H.q.t < .5 + W.slow) { this.up(); return; } if (d(J.x, J.y) < 230) { this.up(); if (H.q.t > 1.3 + W.slow) this.tap(); } else this.walk(J.x - 130, J.y + 110, 900); return; } // a question mark. She has seen one of those
  if (H.ph === 'pat') { const s = G.find('Pat'); if (H.p.k === 'carry' && H.p.t > 1.1 + W.slow) { this.walk(s.x + 64, s.y + 46, 640); return; } this.up(); return; }
  if (H.ph === 'ring') { if (W.t < 2 + W.slow) { this.up(); return; } if (W.t < 4.4 + W.slow) { const s = H.line[0]; if (s) this.walk(s.x - 50, s.y + 50, 900); return; } this.up(); return; } // she chases them a little, and then she remembers
  if (H.ph === 'maud' && W.t > 1.4 + W.slow && !H.go) { this.walk(520, 586, 620); return; }
  this.up();
};

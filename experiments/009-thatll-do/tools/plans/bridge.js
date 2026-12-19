/* A hand for the bridge. BOT.style:
   'good'    understands Joyce and Pat: keeps by Pat but out of Joyce's hearing, barks when Pat is at it, steps in to say yes
   'lazy'    stands beside Pat where Joyce can hear too, and lifts the finger once he is there, so the dog lies down (and Pat tidies him)
   'first'   has never seen it: slow to see what the question mark wants, goes to Pat only after a plank has gone, and barks at her whenever he likes
   'late'    understands Joyce and never looks at Pat
   'wave'    waves a finger about and never taps
   'charge'  runs at them and barks all the time
   It only uses what a player can see: where everybody is, whether there is a question mark, what Pat is doing. */
BOT.plans.bridge = function (dt, p) {
  const m = this.br || (this.br = {}), hyp = Math.hypot, style = this.style || 'good'; if (G.t < .1) Object.assign(m, { seen: 0, tap: 0, gap: 0, want: style === 'first' ? 3 : .9, hole: 0, at: 0 });
  if (G.st !== 'play' || G.moving || G.finished) { this.up(); return; } const F = G.F, D = F.dog, B = p.B, J = G.find('Joyce'), P = G.find('Pat'), asks = !!(B.q && B.q.k === 'up'), n = B.j.n, west = F.sheep.filter(s => s.mode === 'field' && s.x < 440), east = F.sheep.filter(s => s.mode === 'field' && s.x > 600);
  if (style === 'wave') { const a = G.t * 2.1, x = 470 + Math.cos(a) * 380 + Math.sin(G.t * .7) * 90, y = 560 + Math.sin(a * 1.3) * 300; this.to(x, y); return; }
  if (style === 'charge') { const s = F.sheep.filter(q => q.mode === 'field' || q.mode === 'bridge')[Math.floor(G.t / 1.1) % 5] || J; this.walk(s.x + Math.sin(G.t * 5) * 60, s.y + 20, 1500, dt); if (G.now - m.tap > .62) { m.tap = G.now; this.tap(); } return; }
  m.seen = asks ? m.seen + dt : 0; if (!asks && m.was) m.want = (style === 'first' ? 1.1 : .5) + Math.random() * .8; m.was = asks; // he needs a moment to notice
  const dJ = hyp(D.x - J.x, D.y - J.y), dP = hyp(D.x - P.x, D.y - P.y), answer = r => { if (m.seen > m.want && dJ < r) { this.tap(); m.seen = -.4; } }, stand = (x, y, v) => { if (hyp(D.x - x, D.y - y) > 26) this.walk(x, y, v, dt); else if (style === 'lazy') this.up(); else this.to(x, y); };
  if (n === 0) { // bring them up, and say yes
    if (asks && m.seen > m.want * .4) { if (dJ > 225) this.walk(J.x - 90, J.y + 150, 620, dt); else this.up(); answer(245); return; }
    if (west.length > 2) this.hand.step(dt, { x: 380, y: 520 }, west); else this.up(); return;
  }
  const busy = ['to', 'tug', 'carry', 'lay'].includes(B.p.k); m.hole += B.pl.some(q => !q.on) ? dt : 0; m.at = busy ? m.at + dt : 0; const left = B.lanes[0].length + B.lanes[1].length + west.length, minds = style !== 'late' && (style !== 'first' || m.hole > 1.6); // anybody still to cross? has he noticed what Pat is up to?
  if (n < 4 && !minds) { if (dJ > 200) this.walk(J.x - 60, J.y + 130, 520, dt); else this.up(); answer(250); return; }
  if (minds && (n < 4 || left > 4)) {
    const shout = ok => { if (m.at > .45 && dP < 150 && ok && G.now - m.gap > 1.5) { m.gap = G.now; this.tap(); } };
    if (style === 'good') { const x = asks ? Math.min(668, J.x + 190) : Math.min(905, Math.max(P.x + 50, J.x + 285)); stand(x, asks ? 600 : P.y + 45, asks ? 900 : 640); if (asks) answer(250); else shout(dJ > 264 || B.j.k === 'walk' || n > 3); return; }
    stand(668, 596, 760); if (asks) answer(258); else shout(true); return;
  }
  if (east.length) this.hand.step(dt, G.gate, east); else this.up();
};

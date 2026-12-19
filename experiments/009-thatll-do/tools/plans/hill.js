/* A HILL, played by hand. BOT.kind chooses whose hand it is:
   'person'  has understood: runs to where he is going, waits for the ring, lifts and taps (one finger). Late and never exact
   'mouse'   the same person with a mouse: no lifting, quicker to click
   'wave'    only waves a finger about and taps now and then
   'charge'  straight at whatever is nearest, barking all the time */
BOT.plans.hill = function (dt, p) {
  const K = this.kind || 'person', D = G.F.dog, H = this.hl || (this.hl = { seen: [], x: D.x, y: D.y, lit: 0, up: 0, rest: 0, tw: 0, jit: [0, 0], jt: 0, st: 0 }); H.t = (H.t || 0) + dt;
  if (G.moving) { this.up(); return; }
  if (K === 'wave') { H.st += dt; const a = H.st * 2.1 + Math.sin(H.st * .7) * 2; this.to(500 + Math.cos(a) * 330 + Math.sin(H.st * 3.3) * 60, 560 + Math.sin(a * 1.3) * 290); if (Math.random() < dt * .45) this.tap(); return; }
  const I = G.find('Ian'), about = I && I.mode === 'ian' && I.x > -500; // he can be seen: he is the one with the banner
  if (K === 'charge') { const m = about ? I : G.field()[0]; if (!m) { this.up(); return; } H.x += (m.x - H.x) * Math.min(1, dt * 7); H.y += (m.y - H.y) * Math.min(1, dt * 7); this.to(H.x, H.y); if (!H.b || G.now - H.b > .32) { H.b = G.now; this.tap(); } return; }
  if (!about) { if (H.was && !H.calm) { H.calm = .6; } if (H.calm > 0) { H.calm -= dt; if (H.calm <= 0) H.calm = -1; this.up(); return; } this.hand.step(dt, G.gate); return; }
  const S = PLACES.find(q => q.id === 'hill').art.S; if (S.act === 'wolf') { H.was = true; H.see = (H.see || 0) + dt; if (H.see > .45) this.up(); return; } // that is not a sheep. He stops, like anybody would
  if (S.act !== 'run' && S.out < .6) { this.hand.step(dt, G.gate); H.x = this.hand.x; H.y = this.hand.y; return; } // until the banner is up he does what he has done all day
  H.was = true; const lag = K === 'mouse' ? .2 : .23, fast = K === 'mouse' ? 2300 : 1900;
  H.seen.push({ t: G.now, x: I.x, y: I.y }); while (H.seen.length > 2 && H.seen[1].t < G.now - lag) H.seen.shift(); const o = H.seen[0], o2 = H.seen[Math.min(H.seen.length - 1, 4)], vx = (o2.x - o.x) / Math.max(.02, o2.t - o.t), vy = (o2.y - o.y) / Math.max(.02, o2.t - o.t); // where he was a moment ago, and which way he was going
  if ((H.jt -= dt) < 0) { H.jt = .35; H.jit = [(Math.random() - .5) * 70, (Math.random() - .5) * 70]; }
  const far = Math.hypot(o.x - D.x, o.y - D.y), lead = Math.min(.42, lag + far / 2600), gx = o.x + vx * lead + H.jit[0], gy = o.y + vy * lead + H.jit[1];
  if (H.up > 0) { H.up -= dt; if (H.up <= 0) { this.tap(); H.rest = .12; } return; } // the finger is off the glass, on its way down again
  if (H.rest > 0) { H.rest -= dt; H.x = D.x; H.y = D.y; return; }
  const dx = gx - H.x, dy = gy - H.y, l = Math.hypot(dx, dy) || 1, s = Math.min(l * (1 - Math.exp(-11 * dt)), fast * dt); H.x += dx / l * s; H.y += dy / l * s; this.to(Math.max(-20, Math.min(1020, H.x)), Math.max(30, Math.min(1010, H.y)));
  H.lit = Hud.lit.tap > 0 ? H.lit + dt : 0; if (H.lit > (H.slow || (H.slow = .22 + Math.random() * .1)) && G.t > 2.5) { H.lit = 0; H.slow = 0; if (K === 'mouse') this.tap(); else { this.up(); H.up = .11 + Math.random() * .07; } }
};

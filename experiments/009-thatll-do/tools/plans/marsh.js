/* A person in the fog. They can see words, the dog, what is written on the notes, and what a bark shows: nothing else.
   They watch the fog come in, push the words towards the note that says GATE, and bark when the words will not go any further.
   When nothing happens under the note they bark to see why, and then go looking: down the left side, where a gate would be, or sometimes the wrong way first. */
(() => {
  const K = {}, hyp = Math.hypot, near = (S, x, y, r) => S.filter(s => hyp(s.x - x, s.y - y) < r).length;
  BOT.plans.marsh = function (dt, p) {
    if (K.day !== G.stats.began || G.t < .05) { Object.assign(K, { day: G.stats.began, at: 0, i: 0, rest: 0, best: 1e9, stuck: 0, calm: 0, go: 3.6 + Math.random() * 1.2, wait: 4.5 + Math.random() * 3.5, spots: Math.random() < .35 ? [null, [470, 640], [150, 640], [180, 820]] : [null, [150, 640], [420, 700], [180, 820]] }); this.hand = new this.Herd({ lag: .26, hand: 760, wob: 22 }); }
    if (G.moving || G.finished) { this.up(); return; } const t = G.t, D = G.F.dog, S = G.field().filter(s => s.name !== 'Ian'), red = !G.gate.shut; if (t < K.go) { this.up(); return; } if ((K.calm -= dt) > 0) { this.up(); return; }
    if (!S.length) { this.up(); return; } let cx = 0, cy = 0; for (const s of S) { cx += s.x / S.length; cy += s.y / S.length; }
    if (red) { this.hand.step(dt, { x: 38, y: 740 }, S); return; } // there it is
    const n = near(S, 236, 430, 200); K.at = n > S.length * .55 ? K.at + dt : Math.max(0, K.at - dt);
    if (K.at > K.wait || K.i) { const q = K.spots[Math.min(K.i, 3)]; if (!q || this.walk(q[0], q[1], 560)) { K.rest += dt; this.up(); if (K.rest > .5) { this.tap(); K.rest = 0; K.calm = 1.3; K.i = K.i > 2 ? 1 : K.i + 1; } } return; } // the first time from where he stands; after that he goes and looks
    const d = hyp(cx - 236, cy - 430); if (d < K.best - 24) { K.best = d; K.stuck = 0; } else if (n < S.length * .4) K.stuck += dt; if (K.stuck > 2.6) { K.stuck = 0; K.best = 1e9; K.calm = 1.1; this.tap(); return; } // they have stopped. Why have they stopped?
    if (n > S.length * .7 && K.at > 1) { this.up(); return; } // they are there. Now what?
    this.hand.step(dt, { x: 236, y: 430 }, S);
  };
})();

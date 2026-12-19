/* TOP FIELD, dawn. The title, the first bark, and Doreen, who has finished. */
'use strict';
{
  const GATE = 540, hedge = []; for (let y = 150, i = 0; y < 1010; y += 62, i++) if (Math.abs(y - GATE) > 88) hedge.push({ x: 985 + (i % 2 ? 7 : -5), y, p: () => Props.bush(i % 5), k: .95 + (i % 3) * .08, sway: 1 });
  const T = { letters: [], gone: 0 };
  const layTitle = () => { // each letter is its own piece of yarn, so that a bark can knock them off one by one
    T.letters = []; const size = 139, row = (str, cy) => { let x = 494 - yarnW(str, size) / 2; for (const ch of str) { const w = yarnW(ch, size); T.letters.push({ ch, x: x + w / 2, y: cy, w, r: 0, vx: 0, vy: 0, vr: 0, z: 0, vz: 0, img: () => yarn(ch, size, '#ffe9bf', World.K) }); x += w + 3.4 * size / 10; } }; row("THAT'LL", 216); row('DO', 398); T.gone = 0;
  };
  const holes = () => World.ink(0, 0, F => { // where it was stitched on. They stay there all day
    const size = 139, row = (str, cy) => { let x = 494 - yarnW(str, size) / 2; for (const ch of str) { const g = YARN[ch]; for (const st of g.slice(1)) for (let i = 1; i < st.length; i++) { const [ax, ay] = st[i - 1], [bx, by] = st[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 1.15)); for (let j = 0; j < n; j++) { const q = j / n, X = x + lerp(ax, bx, q) * size / 10, Y = cy + (lerp(ay, by, q) - 5) * size / 10; F.dot(X, Y, 2.3, 'rgba(26,14,34,.42)').dot(X + .7, Y + 1, 1.4, 'rgba(255,250,230,.3)'); } } x += yarnW(ch, size) + 3.4 * size / 10; } }; row("THAT'LL", 216); row('DO', 398);
  });

  place({
    id: 'top', order: 0, name: 'TOP FIELD', named: false, col: 0, row: 0, seed: 11, min: 74000,
    hues: [['gingham', '#86a860', '#7a9c56'], ['plain', '#92b268'], ['sprig', '#7fa15c', '#93b370', '#dfe0a0'], ['ticking', '#8cab62', '#83a25a'], ['dots', '#7b9d59', '#88aa65', 3], ['zig', '#97b56e', '#8eac65']],
    light: { mul: [1, .965, .93] }, exit: { y: GATE, dir: 1, o: { baulk: .3, reach: 330, pull: 1.25 } }, cap: 56, ages: 34, // the first gate is a kind one: even the nervous dare to go over
    props: [...hedge, { x: 62, y: 1004, p: () => Props.tree(0), k: 1.02, sway: 1 }, { x: 146, y: 1030, p: () => Props.tree(2), k: .78, sway: 1 }, { x: 890, y: 1024, p: () => Props.tree(3), k: .9, sway: 1 }],

    start() { layTitle(); this.dragAt = this.sat = undefined; this.by = 0; this.sits = 0; this.cool = 0; this.go = 0; this.named = false; G.gate.shut = true; this.box = { x0: 0, y0: 96, x1: 1000, y1: 1000 }; },

    // the first tap of the game. Rude, not cosy
    smash() {
      G.st = 'play'; G.hand.on = false; Hud.blurb = Hud.carry = G.tap = null; const F = G.F, D = F.dog; G.t = 0; D.barkT = 0; D.lie = 0; D.glance = null; G.stats.began = G.now; Sound.scene('top'); Sound.bark({ big: true }); Sound.fx('smash'); Cam.shake = REDUCED ? 0 : 1.25; G.ring(D.x, D.y - 20, 1150); G.slow = .05; G.slowTo = .05; G.slowT = .09; G.after(.02, () => { G.slowTo = .3; });
      for (const s of F.sheep) { const dx = s.x - D.x, dy = s.y - D.y - 60, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx) + (Math.random() - .5) * 1.7, v = 760 + Math.random() * 520; s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v * .9; s.a = 1; s.scat = .85 + Math.random() * .4; s.jump = 1; s.mouth = 1; s.wide = 1.6; s.graze = 0; s.eat = false; G.bit('wool', s.x, s.y, 2, { v: 260, up: 240, life: 1.4 }); }
      for (const l of T.letters) { const a = Math.atan2(l.y - D.y, l.x - D.x) + (Math.random() - .5) * .7, v = 620 + Math.random() * 700; l.vx = Math.cos(a) * v; l.vy = Math.sin(a) * v; l.vr = (Math.random() - .5) * 16; l.vz = 260 + Math.random() * 260; G.bit('yarn', l.x, l.y, 4, { v: 340, up: 260, life: 1.3 }); } T.gone = .0001; holes();
      Hud.tag = 1; G.after(.55, () => { G.radio = true; Sound.radio(true); Hud.lit.tap = 0; }); G.after(1.15, () => G.say('open', { pri: 3 })); G.after(1.5, () => G.show('drag'));
      G.after(2.4, () => { this.sign(); Sound.fx('sew'); G.bit('yarn', 500, 70, 6, { r: 300, v: 60, up: 90 }); });
      G.after(6, () => { if (this.dragAt === undefined) G.say('brief'); }); G.after(17, () => G.show('let'));
    },
    onDrag() { this.dragAt = G.t; }, onLift() { if (G.st === 'play' && this.dragAt !== undefined) G.show('let'); },

    // she sits, she gets her rosette, the two nearest look at her, look at you, and sit
    sit(s, first) {
      s.sit = 1; s.smug = 1; s.near = 0; G.stats.finished++; G.lookYou(s, 4); Sound.fx('sit', { pan: G.pan(s.x) });
      if (s.name === 'Doreen') { this.sits++; if (!s.ros) s.ros = .01; Sound.fx('pop', { pan: G.pan(s.x) }); Sound.baa({ id: s.id, pan: G.pan(s.x), mood: 'smug' }); }
      if (!first) return; G.doreen = { x: s.x, y: s.y, at: G.now }; G.after(3, () => { G.gate.shut = false; G.gate.kick = 1; Sound.fx('creak', { v: .5 }); }); G.beat(s.x, s.y - 20, .95, .5); G.say('doreen_sits', { pri: 3 }); this.sat = G.t;
      const two = G.field().filter(q => q !== s && !q.sit).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, 2); two.forEach((q, i) => { G.after(.3 + i * .12, () => { G.lookAt(q, s.x, s.y, .9); q.a *= .3; }); G.after(1.15 + i * .1, () => G.lookYou(q, 1.4)); G.after(1.9 + i * .5, () => { if (q.mode === 'field' && s.sit) { this.sit(q); if (i) G.say('others_sit', { pri: 2 }); } }); });
      G.after(G.aid(2.6), () => { if (s.sit) G.light1('tap', 9); }); G.after(5.4, () => { if (s.sit) G.say('rosette', { pri: 2 }); });
    },
    onBarked(s, d, was) { if (!was) return; Hud.lit.tap = 0; s.smug = 0; s.near = -5; s.lk = null; this.cool = G.t + 9; G.progress(); if (this.once !== G.t) { this.once = G.t; if (this.sits) G.say('bark_up', { pri: 2 }); } },
    sign() { if (this.named) return; this.named = true; World.ink(0, 0, (F, x) => { const Y = yarn(this.name, 62, '#f0d9a0', World.K); x.drawImage(Y.img, 500 - Y.w / 2, 64 - Y.h / 2, Y.w, Y.h); }); },
    night() { if (!T.gone) holes(); T.gone = 2; this.sign(); }, // as it was left
    hint() { return G.F.sheep.some(s => s.sit) ? 'tap' : 'drag'; }, goal() { return G.F.sheep.find(s => s.sit) || G.gate; },

    step(dt) {
      if (G.st === 'title') { const h = G.hand, D = G.F.dog; if (h.mouse && h.on !== undefined && G.now - h.mt < 2.5 && G.now > .3) { const [x, y] = Cam.toWorld(h.x, h.y); for (const s of G.F.sheep) { G.lookAt(s, x - G.ox, y - G.oy, .3); if (Math.abs(x - G.ox - s.x) > 60) s.face = Math.sign(x - G.ox - s.x); } D.glance = { x: x - G.ox, y: y - G.oy }; } else D.glance = null; } // forty-eight eyes on the pointer
      if (T.gone) { T.gone += dt; for (const l of T.letters) { l.x += l.vx * dt; l.y += l.vy * dt; l.r += l.vr * dt; l.vz -= 620 * dt; l.z = Math.max(0, l.z + l.vz * dt); if (!l.z) { l.vx *= .985; l.vy *= .985; } } }
      if (G.st !== 'play' || G.finished) return; if (this.dragAt === undefined && G.t > 24) this.dragAt = G.t; if (G.gate.eager) { if (G.gate.shut) { G.gate.shut = false; G.gate.kick = 1; Sound.fx('creak', { v: .5 }); } return; } const D = G.find('Doreen'), sitters = G.F.sheep.filter(s => s.sit && s.mode === 'field');
      if (this.dragAt !== undefined && D.mode === 'field' && (D.scat <= 0 || !this.sits && G.t - this.dragAt > 15) && !D.sit) { // in the end she sits down whatever anybody barks
        const F = G.F, on = G.t - this.dragAt, mid = D.x > 220 && D.x < 740 && D.y > 260 && D.y < 860; if (!this.sits) { if (mid && ((on > 4 && F.spread < 330 && !Talk.busy()) || on > 7.5) || on > 10) this.sit(D, true); } else if (this.sits < 3 && G.t > this.cool && mid && G.over < 10) { this.sit(D); G.say('again', { pri: 2 }); } }
      { const d = G.F.dog, q = sitters.find(s => Math.hypot(s.x - d.x, (s.y - d.y) * 1.3) < 200); this.by = q ? (this.by || 0) + dt : 0; if (q && this.by > 1 && !(q.hm > G.t)) { q.hm = G.t + 2.8; q.sq = .84; q.smug = 1; G.lookAt(q, d.x, d.y - 24, 1.5); Sound.baa({ id: q.id, pan: G.pan(q.x), mood: 'smug', v: .6 }); } if (this.by > G.aid(2)) Hud.lit.tap = Math.max(Hud.lit.tap, .3); } // he may stand next to her as long as he likes. She has seen him
      for (const s of G.F.sheep) { if (s.mode !== 'field' || s.sit || s === D) continue; let by = null; for (const q of sitters) if (Math.hypot(q.x - s.x, q.y - s.y) < 110) by = q; if (!by) { s.near = Math.min(s.near || 0, 0) + (s.near < 0 ? dt : 0); continue; } s.near = (s.near || 0) + dt; if (s.near > 1.5 && sitters.length < 5 && s.a < .75) { this.sit(s); sitters.push(s); G.stats.sat++; if (sitters.length === 5) G.say('many_sitting'); } }
    },
    pick(q) { if (G.sung < 23 || q[0].name !== 'Doreen') return; if (G.once('onlyD')) { this.lastT = G.t; G.say('only_doreen', { pri: 3, from: 'any' }); } return !this.go && Talk.busy() && G.t < this.lastT + 5.5 ? -1 : 0; }, // everybody has gone but Doreen: the tune waits for its last note until Idris has done the sum
    onBark() { const s = G.find('Doreen'), d = G.F.dog; if (!s || s.mode !== 'queue' || G.sung < 23 || Math.hypot(s.x - d.x, s.y - d.y) > G.F.k.bark) return; this.go = 1; s.jump = 1; s.wide = .8; s.mouth = .8; }, // unless somebody barks. Then they say it to her back
    onLeap(s, g, i) { if (i === 2) G.say('pour', { pri: 2 }); if (i === 22) { const D = G.find('Doreen'); if (D.mode === 'field' && D.sit) { D.sit = 0; D.a = .4; } } },

    under(c, t) {
      if (T.gone > 1.6) return; for (const l of T.letters) { if (T.gone) continue; const Y = l.img(); c.drawImage(Y.img, l.x - Y.w / 2, l.y - Y.h / 2, Y.w, Y.h); }
      if (!T.gone) { const q = tape('YOU ARE THE DOG', Math.round(clamp(13 / Cam.k, 25, 36)), { ink: '#23305a', S: 2.4 }); c.drawImage(q.img, 500 - q.w / 2, 908, q.w, q.h); }
    },
    over(c, t) { if (!T.gone || T.gone > 1.6) return; for (const l of T.letters) { const Y = l.img(), k = 1 + l.z * .0022; c.save(); c.globalAlpha = .3; c.translate(l.x + l.z * .5, l.y + l.z * .34); c.rotate(l.r); c.globalAlpha = clamp((1.6 - T.gone) * 3); c.restore(); c.save(); c.globalAlpha = clamp((1.6 - T.gone) * 3); c.translate(l.x, l.y - l.z); c.rotate(l.r); c.scale(k, k); c.drawImage(Y.img, -Y.w / 2, -Y.h / 2, Y.w, Y.h); c.restore(); } },
  });
}

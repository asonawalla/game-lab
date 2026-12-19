/* game.js: the day. Input, time, the pour, moving from one place to the next, and drawing it all in the right order.
   A place (see places/1-top.js) is an object with optional hooks; the engine does everything places have in common. */
'use strict';
const G = {
  now: 0, t: 0, dt: 0, W: 0, H: 0, D: 1, cv: null, c: null, st: 'boot', i: -1, p: null, F: null, ox: 0, oy: 0, slow: 1, slowT: 0, slowTo: .3, radio: false, light: { mul: [1, 1, 1], lamp: 1 }, rings: [], bits: [], timers: [], flags: {}, jobs: [],
  over: 0, sung: 0, due: 0, flow: 1, idle: 0, prog: 0, finished: false, moving: false, scared: 0, day: 0, // day: how many times this has been done before

  // ---- for places to use. Positions are always in the current block's own units
  after(s, fn) { this.timers.push({ at: this.t + s, fn }); },
  once(k) { if (this.flags[k]) return false; return this.flags[k] = true; },
  say(key, o = {}) { const at = o.from || this.p.id, two = this.day % 2 && (LINES2[at] || {})[key], L = two || (LINES[at] || {})[key] || LINES.any[key]; if (!L || !this.radio) return; const id = at + '.' + key, n = Talk.done[id] || 0; if (n && L.length === 1 && !o.again) return; if (n >= L.length && !o.again) return; Talk.done[id] = n + 1; Talk.say(L[(n + (at === 'any' ? this.day : 0)) % L.length], o.pri || 1); }, // every second day they have different excuses
  beat(x, y, secs = .75, zoom) { this.slowT = secs; Cam.lean(x + this.ox, y + this.oy, secs + .1, zoom); },
  progress() { this.prog = 0; },
  light1(which, secs = 3) { Hud.lit[which] = secs; },
  aid(secs) { return secs + (this.day ? 6 : 0); }, // how long a question is left standing before the labels begin to whisper. Whoever has been here before is left alone with it
  room(s, dt, R = 88) { const D = this.F.dog, dx = s.x - D.x, dy = (s.y - D.y) * 1.8, e = Math.hypot(dx, dy) || 1, k = (R - e) * Math.min(1, dt * 12); if (e >= R) return; s.x += (e > 1 ? dx / e : 1) * k; s.y += dy / e * k / 1.8; }, // nobody stands inside the dog
  show(which) { if (!Hud.shown[which]) { Hud.shown[which] = .01; Sound.fx('tag'); Hud.lit[which] = 4; } },
  zone(c, t, k, r, path, fill = 1) { // near enough for a bark: a warm patch round whoever it is meant for, which fills up when he is inside. k: how much of it can be seen, r: 0 to 1, whether he is in. path(q) lays down its edge, q units further in
    if (k < .02) return; const q = r * (28 + Math.sin(t * 14) * 5), p = () => { c.beginPath(); path(q); }; c.save(); c.globalAlpha = k; p(); c.fillStyle = `rgba(255,216,104,${(lerp(.15, .42, r) * fill).toFixed(3)})`; c.fill(); c.setLineDash([lerp(9, 19, r), lerp(15, 9, r)]); c.lineDashOffset = -t * 40; c.lineCap = 'round'; c.lineWidth = lerp(6, 10, r); c.translate(1, 2.4); c.strokeStyle = 'rgba(30,8,36,.5)'; p(); c.stroke(); c.translate(-1, -2.4); c.strokeStyle = '#ffcb52'; p(); c.stroke(); c.restore();
  },
  ring(x, y, R, col = '#fff1cf') { this.rings.push({ x: x + this.ox, y: y + this.oy, R, t: 0, col }); },
  bit(kind, x, y, n = 1, o = {}) { if (this.bits.length > 260) return; for (let i = 0; i < n; i++) { const a = o.a === undefined ? Math.random() * TAU : o.a + (Math.random() - .5) * (o.fan || 1), v = (o.v || 120) * (.4 + Math.random() * .8); this.bits.push({ kind, x: x + this.ox + (Math.random() - .5) * (o.r || 20), y: y + this.oy + (Math.random() - .5) * (o.r || 20), z: o.z === undefined ? 20 : o.z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7, vz: (o.up === undefined ? 130 : o.up) * (.5 + Math.random()), rot: Math.random() * TAU, vr: (Math.random() - .5) * 9, t: 0, life: (o.life || .9) * (.7 + Math.random() * .6), k: (o.k || 1) * (.7 + Math.random() * .6), g: o.g === undefined ? 420 : o.g }); } },
  find(name) { return this.F.sheep.find(s => s.name === name); },
  field() { return this.F.sheep.filter(s => s.mode === 'field' && !s.guest); }, away(s) { s.mode = 'gone'; s.hidden = true; if (s.name === 'Doreen') this.stats.left = this.now; },
  lookAt(s, x, y, secs = 1) { s.lk = { x, y, till: this.now + secs }; }, lookYou(s, secs = 1) { s.lk = { you: 1, till: this.now + secs }; },

  // walk one sheep towards a point yourself (from a step or a steer function). Returns how far she still has to go
  trot(s, x, y, v, dt, near = 6) { const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy) || 1, w = d < near ? 0 : Math.min(v, d * 6), f = 1 - Math.exp(-9 * dt); s.vx += (dx / d * w - s.vx) * f; s.vy += (dy / d * w - s.vy) * f; s.x += s.vx * dt; s.y += s.vy * dt; if (Math.abs(s.vx) > 26) s.face = Math.sign(s.vx); return d; },
  // send her along a list of points [{x, y, r}] and out of this place, without a gate
  sendOff(s, lane, trot = 300) { s.mode = 'away'; s.sit = 0; s.steer = null; s.leg = 0; s.g = { x: s.x, y: s.y, nx: 1, ny: 0, trot, lane: lane.map(q => Object.assign({}, q)) }; },
  // take a gate away; whoever was queueing at it is free again
  dropGate(g) { const i = this.F.gates.indexOf(g); if (i >= 0) this.F.gates.splice(i, 1); for (const s of g.q || []) if (s.mode === 'queue') s.mode = 'field'; g.q = []; },
  // who is about, from the Stones onwards: Doreen has wandered off, Ian is in the marsh and on the hill
  castFor(p) { const D = this.find('Doreen'); let I = this.find('Ian'); const n = PLACES.indexOf(p), at = id => PLACES.findIndex(q => q.id === id), marsh = at('marsh'), home = at('home'); if (/^(marsh|hill|home)$/.test(p.id) || (marsh >= 0 && n >= marsh)) { D.mode = 'gone'; D.hidden = true; } if (p.id === 'marsh' || p.id === 'hill') { if (!I) I = this.addIan(500, 500); } else if (I && home >= 0 && n >= home) { I.mode = 'gone'; I.hidden = true; } },
  addIan(x, y) { const s = this.F.add(x, y, { wool: 1, z: 0, v: 0, ph: 0, sitK: 0, graze: 0, size: 1.2, r: 1.14, wear: ['zip'], ros: 0, mouth: 0, look: { x: 0, y: 0 }, blinkT: 1, sq: 1, name: 'Ian', last: true }); return s; },

  // ---- the flock, once, at the start of the day
  flockUp() {
    const F = this.F = new Flock({}), K = [['Doreen', 0], ['Glenys', 3], ['Maud', 6], ['Joyce', 9], ['Pat', 12], ['Sandra', 15]]; this.stats = { began: 0, barks: 0, finished: 0, sat: 0, gates: 1, asked: 0, planks: 0, swam: 0, guests: 0, laps: 0, zips: 0, idle: 0, top: 0 };
    const W = { Glenys: 'specs', Maud: 'bell', Joyce: 'rain', Sandra: 'straw' };
    for (let i = 0; i < 24; i++) { const n = K.find(k => k[1] === i), a = i * 2.4, d = Math.sqrt((i + .6) / 24), s = F.add(500 + Math.cos(a) * d * 215, 640 + Math.sin(a) * d * 118, { wool: (i * 7) % 4, z: 0, v: 0, ph: i, sitK: 0, graze: 0, size: 1, wear: [], ros: 0, mouth: 0, look: { x: 0, y: 0 }, blinkT: i * .37, sq: 1 }); if (n) { s.name = n[0]; s.size = 1.2; s.r = 1.14; if (W[s.name]) s.wear = [W[s.name]]; if (s.name === 'Pat') { s.carry = 'broom'; } if (s.name === 'Doreen') { s.last = true; s.wool = 2; } } }
    F.sheep[20].kit = 1; // the one who always has the right thing with her
    Object.assign(F.dog, { x: 500, y: 876, tx: 500, ty: 876, lie: 1, lieK: 1, chin: 1, ph: 0, v: 0, low: 0, z: 0 });
    F.on = {
      barked: (s, d, was) => { s.mouth = .8; s.wide = 1; if (was) s.ros = s.name === 'Doreen' ? s.ros : 0; if (this.p.onBarked) this.p.onBarked(s, d, was); },
      bark: hit => { if (this.p.onBark) this.p.onBark(hit); },
      force: (s, gx, gy, dt) => this.p && this.p.force ? this.p.force(s, gx, gy, dt) : null,
      bump: (s, w, v) => { if (v > 120) { s.sq = .76; if (this.p.onBump) this.p.onBump(s, w, v); } },
      queue: (s, g) => { this.progress(); if (this.p.onQueue) this.p.onQueue(s, g); },
      ready: (g, q) => { if (this.p.canGo && !this.p.canGo(g, q)) return false; if (g !== this.gate) return !!(this.p.ready && this.p.ready(g, q)); return this.t >= this.due && !(this.sung === 0 && q.length < 3 && (q[0].qt || 0) < 1.3 && this.field().length > 3); },
      pick: (q, g) => { if (this.p.pick) { const r = this.p.pick(q, g); if (r !== undefined) return r; } const i = q.findIndex(s => !s.last); if (i >= 0) return i; return this.over + this.inAir() >= this.expect() - 1 || !this.field().length ? 0 : -1; },
      leap: (s, g) => this.leap(s, g), over: (s, g) => { if (g !== this.gate) { if (this.p.onOver) this.p.onOver(s, g); return; } this.over++; s.sq = 1.16; this.bit('lint', s.x, s.y, 3, { v: 70, up: 60 }); if (this.p.onOver) this.p.onOver(s, g); if (this.over >= this.expect() && !this.finished) this.finish(); },
      arrive: (s, g) => { if (this.p.onArrive && this.p.onArrive(s, g)) return; if (g !== this.gate) s.mode = 'field'; }, // a late one walks straight into the new place. The others wait there for it to begin
    };
  },
  inAir() { return this.F.sheep.filter(s => s.mode === 'leap').length; },
  expect() { return this.p.expect || 24; },
  leap(s, g) {
    s.mouth = 1; s.tilt0 = 1; this.progress(); if (g !== this.gate) { if (this.p.onLeap) this.p.onLeap(s, g); return; }
    const i = this.sung++, sour = this.p.sour && this.p.sour(s, i); const gap = this.t - this.due; this.flow = clamp(this.flow + (gap < .3 || i === 0 ? .12 : -.3)); if (i === 0) { this.flow = 1; this.began = this.t; }
    const wait = Sound.sing(i, { id: s.id, pan: this.pan(s.x), who: s.name.toLowerCase(), sour }) || Sound.TUNE[i % 24].d * Sound.E; this.due = this.t + wait; Hud.fill(i, sour ? 'sour' : ''); g.kick = 1; Sound.flow(this.flow); if (this.p.onLeap) this.p.onLeap(s, g, i);
  },
  pan(x) { return clamp((x - 500) / 560, -1, 1); },

  // ---- moving through the day
  rebase(p) { // positions are in the current block's units, so when the block changes every one of them has to
    const F = this.F, dx = p.col * P - this.ox, dy = p.row * P - this.oy, old = new Set(); for (const s of F.sheep) { s.x -= dx; s.y -= dy; if (s.lx !== undefined) { s.lx -= dx; s.ly -= dy; } if (s.g) old.add(s.g); } for (const g of old) { g.x -= dx; g.y -= dy; for (const q of g.lane || []) { q.x -= dx; q.y -= dy; } } const D = F.dog; D.x -= dx; D.y -= dy; D.tx -= dx; D.ty -= dy; D.px -= dx; D.py -= dy; D.ax -= dx; D.ay -= dy; if (this.auto) { this.auto.x -= dx; this.auto.y -= dy; } F.cx -= dx; F.cy -= dy; this.ox = p.col * P; this.oy = p.row * P;
  },
  start(i, how) { // how: 'title' | 'walk' (from the place before) | 'jump' (testing)
    const p = PLACES[i], F = this.F, was = this.p, D = F.dog; this.timers = []; this.flags = {}; this.i = i; this.p = p; this.t = 0; this.over = 0; this.sung = 0; this.due = 0; this.flow = 1; this.prog = 0; this.idle = 0; this.finished = false; this.moving = false; this.tag = 0;
    if (how !== 'walk') this.door = null; if (how === 'walk') EC.clear(); // the words of the last place: nobody needs them drawn any more
    this.rebase(p); F.walls = []; F.box = Object.assign({ x0: 0, y0: 96, x1: 1000, y1: 1000 }, p.box); F.dogBox = { x0: -50, y0: 56, x1: 1050, y1: 1030 }; F.gates = []; Object.assign(F.k, TUNE, p.tune);
    this.gate = null; if (p.exit) { const e = p.exit, n = e.dir || 1; this.gate = { x: e.x === undefined ? (n > 0 ? 962 : 38) : e.x, y: e.y, nx: n, ny: 0, pull: 1, shut: false, kick: 0, lane: (p.lane || [{ x: n > 0 ? 1180 : -180, y: e.y, r: 24 }, { x: n > 0 ? 1290 : -290, y: e.y, r: 120 }]).map(q => Object.assign({}, q)) }; Object.assign(this.gate, e.o); F.gates.push(this.gate); }
    if (how === 'jump') this.castFor(p); if (how === 'jump') { const e = p.entry || { x: p.exit && p.exit.dir < 0 ? 830 : 170, y: 520 }; F.sheep.forEach((s, j) => { if (s.mode === 'gone') return; const a = j * 2.4, d = Math.sqrt((j + .5) / 24) * 150; s.x = e.x + Math.cos(a) * d; s.y = e.y + Math.sin(a) * d * .9; s.vx = s.vy = 0; s.mode = 'field'; s.sit = 0; }); D.x = D.tx = e.x + (p.exit && p.exit.dir < 0 ? 60 : -60); D.y = D.ty = e.y + 220; }
    if (how === 'walk') { const e = p.entry || { x: p.exit && p.exit.dir < 0 ? 830 : 170, y: 520 }; for (const s of F.sheep) if (!/^(arrived|field|queue|away|leap|gone)$/.test(s.mode)) { s.hold = false; s.hx = s.hy = s.hr = s.lean = 0; this.sendOff(s, [{ x: e.x, y: e.y, r: 130 }], 460); } } // whoever still had something to do in the last field comes running after
    for (const s of F.sheep) { if (s.mode === 'arrived') s.mode = 'field'; s.steer = null; s.deaf = s.noGate = s.soft = false; s.sit = 0; if (s.kit) s.wear = p.kit ? [p.kit] : []; if (s.mode === 'queue') s.mode = 'field'; }
    Hud.unfill(); Hud.beckon = -1; Hud.words = p.words || null; if (how !== 'title') Sound.scene(p.id); if (p.start) p.start(how); this.placeT = this.now;
    if (how === 'walk') { const b = F.dogBox, out = () => D.x < b.x0 || D.x > b.x1 || D.y < b.y0 || D.y > b.y1, back = () => { if (!out()) { F.dogBox = b; return; } this.after(.05, back); if (!D.on && !this.auto) this.auto = { x: clamp(D.x, b.x0 + 110, b.x1 - 110), y: clamp(D.y, b.y0 + 110, b.y1 - 110), v: 420 }; }; if (out()) { F.dogBox = { x0: Math.min(b.x0, D.x), y0: Math.min(b.y0, D.y), x1: Math.max(b.x1, D.x), y1: Math.max(b.y1, D.y) }; back(); if (!D.on && !this.auto) this.auto = { x: clamp(D.x, b.x0 + 110, b.x1 - 110), y: clamp(D.y, b.y0 + 110, b.y1 - 110), v: 420 }; } } // he trots in, he is not put there
    this.signT = how === 'walk' ? -1.15 : 1; if (how === 'jump') for (let j = 1; j <= i; j++) World.sign(PLACES[j], 0, 1); if (was && this.onPlace) this.onPlace(p);
  },
  finish() { // the last one is over
    this.finished = true; const s = this.doneT = this.t, to = PLACES[this.i + 1]; if (to && !this.p.hold) Cam.drift((to.col - this.p.col) * 85, (to.row - this.p.row) * 85); this.say('done', { pri: 3 }); if (this.p.end) this.p.end(); if (this.p.hold) return; const go = () => { if (this.p.wait && this.p.wait() || Talk.q.length && this.t < s + 5) this.after(.15, go); else this.next(); }; /* not while a sentence is still waiting to be said about this field */ this.after(this.p.linger || 1.5, go);
  },
  next() {
    if (this.moving) return; const n = PLACES[this.i + 1]; Cam.dto = 0; if (!n) { if (this.p.after) this.p.after(); return; } this.moving = true; Cam.bt = 0; this.F.dogBox = { x0: -1300, y0: -200, x1: 2300, y1: 2300 }; Cam.go(Cam.home(n.col, n.row), n.row !== this.p.row ? 2 : 1.7); this.after(1.1, () => this.start(this.i + 1, 'walk'));
    const D = this.F.dog, dx = (n.col - this.p.col) * P, dy = (n.row - this.p.row) * P, x = clamp(D.x - dx, 70, n.id === 'village' ? 720 : 930) + dx, y = clamp(D.y - dy, 260, 900) + dy; this.door = { x: this.hand.x, y: this.hand.y }; this.auto = { x, y, v: clamp(Math.hypot(x - D.x, y - D.y) / 1.2, 420, 1150) }; // he goes to the way in and waits there until the hand has moved: a finger left at the edge of the last field must not drag him through everybody in the next
  },

  // ---- the hand. Touch: he runs to just above the finger. Mouse: he follows it, and lies down when it rests
  hand: {
    id: null, x: 0, y: 0, sx: 0, sy: 0, t: 0, at: 0, moved: 0, on: false, mouse: false, mt: 0, mx: 0, my: 0, keys: {},
    late: d => G.moving || Cam.to && Cam.dur < 5 && Cam.t < .82, // the picture is still on its way to the next field
    place(fresh) { const d = G.door; if (d) { if (fresh && !this.mouse) d.again = 1; if (this.late()) { d.wait = 1; return; } if (d.wait) { d.wait = 0; if (!this.mouse) { d.x = this.x; d.y = this.y; } } /* wherever a finger wandered while the picture was moving, it meant the last field */ if (!(d.again || Math.hypot(this.x - d.x, this.y - d.y) > 34)) return; G.door = null; fresh = true; } const lx = this.px, ly = this.py, px = this.px = this.x, py = this.py = this.y - (this.mouse ? 0 : 64), [x, y] = Cam.toWorld(px, py), D = G.F && G.F.dog, on = D && D.on && !fresh && lx !== undefined && G.st === 'play' && !G.lockHand; G.point(x - G.ox, y - G.oy, fresh); if (on) { const q = Cam.toWorld(lx, ly); D.px = q[0] - G.ox; D.py = q[1] - G.oy; } }, // when only the picture moves, the hand is not in a hurry
    down(e) {
      Sound.unlock(); const x = e.clientX, y = e.clientY, m = Hud.mb; if (m && Hud.gone < .5 && Math.hypot(x - m.x, y - m.y) < m.r) { Sound.mute(!Sound.muted); return; } const mouse = e.pointerType === 'mouse'; if (mouse !== Hud.mouse) { Hud.mouse = mouse; }
      if (G.tap && G.tap(x, y)) return; if (mouse) { this.mouse = true; this.x = x; this.y = y; if (G.st !== 'title') this.wake(true); G.bark(); return; }
      this.mouse = false; if (this.id !== null && !e.isPrimary) { G.bark(); return; } this.id = e.pointerId; this.x = this.sx = x; this.y = this.sy = y; this.t = performance.now(); this.at = e.timeStamp; this.moved = 0; this.on = false; this.held = true;
    },
    wake(fresh) { this.mt = G.now; this.mx = this.x; this.my = this.y; const f = !this.on; this.on = true; this.place(f || fresh); },
    move(e) {
      if (e.pointerType === 'mouse') { if (this.id !== null) return; this.mouse = true; if (!Hud.mouse) Hud.mouse = true; this.x = e.clientX; this.y = e.clientY; if (Math.hypot(this.x - this.mx, this.y - this.my) > 6) this.wake(false); return; }
      if (this.id === null && e.buttons && G.st !== 'title' && !(Hud.mb && Hud.gone < .5 && Math.hypot(e.clientX - Hud.mb.x, e.clientY - Hud.mb.y) < Hud.mb.r + 14)) { this.id = e.pointerId; this.sx = e.clientX; this.sy = e.clientY; this.t = performance.now(); this.at = 0; this.moved = 0; this.held = true; } if (e.pointerId !== this.id) return; this.x = e.clientX; this.y = e.clientY; this.moved = Math.max(this.moved, Math.hypot(this.x - this.sx, this.y - this.sy)); if (!this.on && this.moved > 10) this.begin();
    },
    begin() { if (G.st === 'title') return; this.on = true; this.place(true); if (!G.door) G.handOn(); },
    up(e) { Sound.unlock(); if (e.pointerType === 'mouse' || e.pointerId !== this.id) return; const dur = e.timeStamp - this.at, tap = (dur < 200 && this.moved < 10) || G.st === 'title'; this.id = null; this.held = false; this.on = false; G.lift(); if (tap) G.bark(); },
    tick() {
      if (this.auto) return; if (this.mouse) { const d = G.door; if (d && d.wait && !this.on && !this.late(d)) this.wake(true); /* the pointer was moved while the picture was still travelling: now that it has arrived, that is where he goes */ if (this.on) { const D = G.F.dog, w = G.now - this.mt, there = G.st !== 'play' || G.door || Math.hypot(D.tx - D.x, D.ty - D.y) < 80; if (w > .35 && (there || w > 1.2 && D.sp < 60 || w > (D.out ? 1.6 : 4)) && !(G.roam && G.roam())) { this.on = false; G.lift(); } else { if (!(w > .3 && G.hold && G.hold())) this.place(false); if (w > .2 && !there && !D.out && G.F._blocked(D.tx, D.ty)) { D.out = 1; D.outDir = 0; } } } } // a mouse that rests has said where, not when: he finishes the journey, round the flock if they are in between, and then lies down
      else if (this.id !== null) { if (!this.on && performance.now() - this.t > 90) this.begin(); if (this.on) this.place(false); }
      const k = this.keys, dx = (k.ArrowRight || k.d ? 1 : 0) - (k.ArrowLeft || k.a ? 1 : 0), dy = (k.ArrowDown || k.s ? 1 : 0) - (k.ArrowUp || k.w ? 1 : 0); if (dx || dy) { const D = G.F.dog, l = Math.hypot(dx, dy); this.kb = true; const e = G.F.sheep.reduce((m, s) => s.mode === 'field' || s.mode === 'queue' ? Math.min(m, Math.hypot(s.x - D.x, s.y - D.y)) : m, 999), r = this.reach = lerp(this.reach || 29, lerp(28, 74, clamp((e - 260) / 240)), .12), u = Math.min(r * TUNE.dogSnap, G.F.k.dogMax) / G.F.k.dogSnap; G.point(D.x + dx / l * u, D.y + dy / l * u, false); G.handOn(); } else if (this.kb) { this.kb = false; G.lift(); }
    },
  },
  handOn() { if (this.lockHand) return; if (Hud.shown.drag) { Hud.used = 'drag'; Hud.uses.drag++; } this.auto = null; if (this.st === 'play' && this.p.onDrag && this.once('drag')) this.p.onDrag(); },
  point(x, y, fresh) { if (this.st === 'title' || this.lockHand) return; this.F.point(x, y, fresh); this.auto = null; this.idle = 0; if (fresh || !this.dragT) this.dragT = this.now; Hud.used = 'drag'; if (this.p.onDrag && this.once('drag')) this.p.onDrag(); if (this.onPoint) this.onPoint(x, y); },
  lift() { if (this.F) this.F.lie(); this.dragT = 0; Hud.used = 'let'; Hud.uses.let++; if (this.p && this.p.onLift) this.p.onLift(); },
  bark() {
    if (this.st === 'boot' || this.st === 'end' || this.lockBark) return; const D = this.F.dog; if (D.barkT < .12) return; this.stats.barks++; Hud.used = 'tap'; if (this.st === 'play') Hud.uses.tap++; D.chin = 0; D.twitch = 0; this.idle = 0; this.lastBark = this.now;
    if (this.st === 'title') { if (!(this.N && this.N.data) || this.now - this.placeT > .5) this.p.smash(); return; } /* straight after AGAIN a second tap does not count. On opening the page every one does */ if (this.onBark && this.onBark()) return;
    Sound.bark(); Cam.shake = Math.max(Cam.shake, .42); this.ring(D.x, D.y - 20, this.p.barkR ? this.p.barkR() : this.F.k.bark); if (this.p.tame && this.p.tame(D)) { D.barkT = 0; if (this.p.onBark) this.p.onBark(0); } else this.F.bark(); this.barks = (this.barks || []).filter(t => this.now - t < 6); this.barks.push(this.now); if (this.barks.length >= 7) { this.barks = []; this.say('many_barks', { from: 'any' }); }
  },

  // ---- every frame
  unhide() { // nobody is to look for the dog. A place lists what is tall enough to hide him: [x0, x1, y0, y1, middle]. Sent behind it he goes to its edge instead, and left lying there he comes out: up if that was above the middle, otherwise down
    const D = this.F.dog, N = this.isNight, b = this.F.dogBox, on = D.on; if (!on) D.raw = null; if (this.auto || on && (N && Math.hypot(D.tx - D.x, D.ty - D.y) > 150 || this.hand.kb) || !on && D.sp > 170) return; const R = D.raw, raw = R && R.set === D.ty ? R.y : D.ty, dy = R ? raw - R.y : 0, was = R && R.set !== null; if (on) { D.raw = { y: raw, set: null }; if (was) { D.ty = raw; D.py = raw - dy; } } const x = on ? clamp(D.tx, b.x0, b.x1) : D.x, y = on ? clamp(D.ty, b.y0, b.y1) : D.y; // not on the keyboard, or a wall would be a wall; and at night he is not to be held up on his way
    for (const p of N ? PLACES : [this.p]) { const X = x - (N ? p.col * P : 0), Y = N ? p.row * P : 0; for (const [x0, x1, y0, y1, mid] of typeof p.hides === 'function' ? p.hides(X) : p.hides || []) { if (X <= x0 || X >= x1 || y <= Y + y0 || y >= Y + y1) continue; const to = Y + (y - Y < mid ? y0 : y1); if (on) { if (D.via && D.ay === raw) D.ay = to; D.ty = D.raw.set = to; D.py = to - dy; } else D.y += (to - D.y) * .16; return; } } // his target jumps, and so does his errand, or he would run in first and then be put out again; the hand did not: py says how fast the hand really is
  },
  tick(dt) {
    this.now += dt; this.slowT -= dt; this.slow += ((this.slowT > 0 ? this.slowTo : 1) - this.slow) * (1 - Math.exp(-dt * (this.slowT > 0 ? 22 : 7))); const sd = dt * this.slow; this.dt = sd; if (this.F) this.F.pace = this.slow * (this.hand.kb ? 1 : this.hand.mouse ? .75 : clamp(Cam.k / .59, .6, 1)); this.hand.tick(); Cam.tick(dt); Talk.tick(dt); Hud.tick(dt); Sound.tick(dt); if (!this.p) return;
    const n = Math.max(1, Math.ceil(sd / .0168)); for (let i = 0; i < n; i++) { const h = sd / n; this.t += h; for (let j = 0; j < this.timers.length; j++) if (this.timers[j].at <= this.t) { const q = this.timers.splice(j--, 1)[0]; q.fn(); } if (this.p.step) this.p.step(h); if (this.auto) this.walkTo(h); this.unhide(); this.F.step(h); }
    for (const s of this.F.sheep) this.animate(s, sd); this.animateDog(sd); for (const q of PLACES) if (q.always) q.always(sd); if (this.always) this.always(dt); this.common(sd);
    for (const b of this.bits) { b.t += sd; b.x += b.vx * sd; b.y += b.vy * sd; b.vz -= b.g * sd; b.z = Math.max(0, b.z + b.vz * sd); if (!b.z) { b.vx *= .9; b.vy *= .9; b.vr *= .9; } b.rot += b.vr * sd; } this.bits = this.bits.filter(b => b.t < b.life); for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < 1);
    const L = this.p.light || {}, l = this.light, m = L.mul || [1, 1, 1], q = 1 - Math.exp(-dt * (this.lightK || 1.1)); for (let i = 0; i < 3; i++) l.mul[i] += (m[i] - l.mul[i]) * q; l.lamp += ((L.lamp === undefined ? 1 : L.lamp) - l.lamp) * q;
    Sound.drive(clamp((this.F.speed - 60) / 320) * (this.st === 'title' ? 0 : 1));
  },
  sees(q) { const [x, y] = Cam.toScreen(q.x + this.ox, q.y + this.oy), S = Cam.s; return x > S.x + 40 && x < S.x + S.w - 40 && y > S.y + 40 && y < S.y + S.h - 20; }, // is it on the screen?
  walkTo(dt) { const D = this.F.dog, a = this.auto, d = Math.hypot(a.x - D.x, a.y - D.y); a.s = D.sp < 60 ? (a.s || 0) + dt : 0; if (d < 26 || a.s > .5) { /* there, or somebody is standing in his way: then here will do */ this.F.lie(); this.auto = null; if (a.then) a.then(); return; } const v = a.v || 420, k = Math.min(1, v / this.F.k.dogSnap / d); this.F.point(D.x + (a.x - D.x) * k, D.y + (a.y - D.y) * k, false); },
  common(dt) { // the things that can happen anywhere
    if (this.signT < 1 && this.p) { const a = Math.max(0, this.signT); this.signT = Math.min(1, this.signT + dt / .8); if (this.signT > 0) { if (!a) Sound.fx('sew', { v: .35 }); World.sign(this.p, a, this.signT); } }
    const F = this.F, D = F.dog; if (this.st !== 'play') return; this.prog += dt; const field = this.field(), left = this.expect() - this.over; this.stats.top = Math.max(this.stats.top, F.speed);
    { let n = 0; for (const s of field) if (s.a > F.k.fright) n++; this.fuss = n > 7 && D.on && !this.finished && !this.moving ? (this.fuss || 0) + dt : 0; if (this.fuss > 1.3) { if (!Hud.shown.let) this.show('let'); Hud.lit.let = Math.max(Hud.lit.let, .5); } }
    if (D.held > .4 && this.now > (this.nudgeT || 0)) { const s = D.who; this.nudgeT = this.now + 1.3; if (s) { const dx = s.x - D.x, dy = s.y - D.y, l = Math.hypot(dx, dy) || 1; D.bump = 1; s.sq = .78; s.wide = Math.max(s.wide || 0, .7); this.lookAt(s, D.x, D.y - 24, .8); if (s.mode === 'field' && !s.sit) { s.vx += dx / l * 150; s.vy += dy / l * 150; } Sound.baa({ id: s.id, pan: this.pan(s.x), mood: 'small', v: .6 }); } } // he has heard you. There is somebody in the way
    if (D.lie > .9 && !this.finished) { this.idle += dt; this.stats.idle += dt; if (this.idle > 11 && !this.p.quiet && this.p.chat !== false && left > 0 && this.sees(D) && this.once('idle' + Math.floor(this.t / 30))) this.say('idle', { from: 'any' }); }
    if (this.gate && !this.finished && !this.moving) {
      const beyond = (D.x - this.gate.x) * this.gate.nx; const q = this.p.pen; if (beyond > 40 && !this.gate.plug && (!q || D.x < q.x1 && D.y > q.y0 && D.y < q.y1) && left > 6 && this.over < 1 && !this.overT && (this.i || this.t > 14)) { this.overT = this.now; this.say('dog_over', { from: 'any', pri: 2 }); } if (beyond < 0 && this.overT && this.now - this.overT > 6) this.overT = 0;
      if (left > 1 && left < 4 && field.length === left && this.prog > 5 && this.once('strag')) this.say('straggler', { from: 'any' }); if (left === 1 && field.length === 1 && field[0].name === 'Doreen' && this.prog > 1.6 && this.once('onlyD')) this.say('only_doreen', { from: 'any' });
      if (this.t > (this.p.ages || 46) && left > 12 && this.prog > 5 && this.once('ages')) this.say('taking_ages', { from: 'any' }); const cap = this.p.cap || 75; if (this.t > cap && !this.gate.eager) { this.gate.eager = true; this.gate.pull = 3; this.gate.reach = 1500; for (const s of F.sheep) s.sit = 0; if (left > 6 && !this.gate.shut) this.say('without', { from: 'any' }); }
      if (!this.gate.shut && !this.gate.plug) for (const s of field) { // somebody who got to the far side without jumping. She hops where she is, and it counts
        const g = this.gate, past = (s.x - g.x) * g.nx + (s.y - g.y) * g.ny; s.px = past > 13 && !s.noGate && !(s.last && left > 1) ? (s.px || 0) + dt : 0; if (s.px > 1 && this.t >= this.due) { Object.assign(s, { px: 0, mode: 'leap', sit: 0, steer: null, lt: 0, ld: .4, lx: s.x, ly: s.y, g }); g.sent = (g.sent || 0) + 1; this.leap(s, g); }
      }
      if (this.t > cap + 12 && !this.gate.shut && left > 1) { for (const s of field) s.deaf = true; } // whatever the dog is up to, nobody stays here for ever
    }
    if (this.finished && !this.moving && !this.p.hold && this.t > this.doneT + .7 && !Talk.q.length && (!Talk.busy() || Talk.rest(Talk.cur) < 3.8)) { const g = this.gate, n = PLACES[this.i + 1], w = n ? n.col - this.p.col : 0; if (g ? (D.x - g.x) * g.nx > 14 : w * (D.x - 500) > 470) this.next(); } // everybody is over, and he has gone out after them: then we go
    if (this.prog > 8 && !this.finished && !this.moving && !this.p.quiet) { const h = typeof this.p.hint === 'function' ? this.p.hint() : this.p.hint || 'drag'; if (Math.floor(this.prog * 2) % 5 === 0 && Hud.jig[h] <= 0 && !(h === 'drag' ? D.on && D.sp > 40 : h === 'let' && D.lie > .5)) Hud.jig[h] = .6; if (this.prog > 16 && D.lie > .5) { const g = this.p.goal ? this.p.goal() : this.gate; if (g) D.glance = { x: g.x, y: g.y }; } else D.glance = null; } else D.glance = null;
    if (this.flowT !== undefined) { /* reserved */ } if (this.sung && left > 0 && this.t - this.due > .5) { this.flow = Math.max(0, this.flow - dt * .6); Sound.flow(this.flow); }
  },
  // ---- how she looks while she does it
  animate(s, dt) {
    const v = Math.hypot(s.vx, s.vy), D = this.F.dog, n = this.now, moving = s.mode !== 'arrived' ? v : 0; s.v = s.mode === 'leap' ? 300 : moving; s.ph += dt * (4 + Math.min(moving, 620) * .041) * (moving > 8 ? 1 : 0); const q = k => 1 - Math.exp(-dt * k);
    s.sitK += ((s.sit ? 1 : 0) - s.sitK) * q(14); s.sq += (1 - s.sq) * q(9); s.mouth = Math.max(0, s.mouth - dt * 2.4); s.wide = Math.max(0, (s.wide || 0) - dt * 1.1); if (s.wet) s.wet = Math.max(0, s.wet - dt * .03); if (s.ros > 0 && s.ros < 1) s.ros = Math.min(1, s.ros + dt * 4); if (s.dizzy && !s.keepDizzy) s.dizzy = Math.max(0, s.dizzy - dt * .35);
    s.tilt = s.mode === 'leap' ? lerp(-.3, .28, Math.min(1, s.lt / s.ld)) : (s.lean || 0); if (s.mode !== 'leap' && !s.hold) s.z = Math.max(0, (s.z || 0) - dt * 400); if (s.jump) { s.jump = Math.max(0, s.jump - dt * 3.4); s.hop = Math.sin(Math.PI * s.jump) * 26; } else s.hop = 0;
    const calm = s.a < .07 && moving < 30 && !s.sit && s.mode === 'field', near = Math.hypot(D.x - s.x, D.y - s.y); s.gz = (s.gz || 0) - dt; if (s.gz < 0) { s.gz = 1.5 + Math.random() * 4; s.eat = calm && Math.random() < .6; } s.graze += ((s.eat && calm && near > 200 && !s.lk ? 1 : s.nod || 0) - s.graze) * q(s.nod ? 9 : 5);
    s.blinkT -= dt; if (s.blinkT < 0) s.blinkT = 1.4 + Math.random() * 4.5; s.blink = s.blinkT < .11 || s.asleep; if (s.lk && s.lk.till < n) s.lk = null;
    let lx = .5 * s.face, ly = .1; if (s.lk) { if (s.lk.you) { lx = 0; ly = 0; } else { const dx = s.lk.x - s.x, dy = s.lk.y - s.y, l = Math.hypot(dx, dy) || 1; lx = dx / l; ly = dy / l; } } else if (near < 330 && s.mode === 'field' && !s.deaf) { lx = (D.x - s.x) / near; ly = (D.y - s.y) / near; } else if (v > 60) { lx = s.vx / v; ly = s.vy / v; } s.look.x += (lx - s.look.x) * q(12); s.look.y += (ly - s.look.y) * q(12);
    if (v > 330 && Math.random() < dt * 1.6 && s.mode === 'field') this.bit('lint', s.x - s.face * 16, s.y, 1, { v: 40, up: 40, z: 2, k: .8, life: .5 });
  },
  animateDog(dt) {
    const d = this.F.dog, q = k => 1 - Math.exp(-dt * k), v = d.sp; d.v = v; d.ph += dt * (v > 120 ? 8 + v * .0098 : v * .085); d.lieK += ((d.lie > .5 && v < 120 ? 1 : 0) - d.lieK) * q(d.lie > .5 ? 10 : 16); if (d.lie > .5 && d.lieK > .4 && d.lieWas < .4) Sound.fx('down', { v: this.isNight ? .2 : .5 }); d.lieWas = d.lieK;
    const close = this.F.sheep.some(s => s.mode === 'field' && Math.hypot(s.x - d.x, s.y - d.y) < 340); d.low += ((v < 330 && d.lie < .5 && close ? 1 : 0) - d.low) * q(8); d.restT = d.lieK > .8 ? (d.restT || 0) + dt : 0; d.chin += ((d.restT > 2.6 && !d.glance ? 1 : 0) - d.chin) * q(3); d.twitch = this.noTwitch ? 0 : clamp((d.restT - 6) / 1.2) * (.5 + .5 * Math.sin(this.now * .9) > .35 ? 1 : 0); d.shut = d.restT > 4.5; d.blinkT = (d.blinkT || 2) - dt; if (d.blinkT < 0) d.blinkT = 2 + Math.random() * 4; d.blink = d.blinkT < .1;
    d.tilt = clamp(d.vy / 2600, -.3, .3) * (1 - d.lieK); if (d.glance) { d.headUp = .3; if (Math.abs(d.glance.x - d.x) > 20) d.face = Math.sign(d.glance.x - d.x); } else d.headUp = (d.headUp || 0) * .9;
    const g = this.gate, e = g && g.x, over = this.p.hop !== false && g ? Math.abs(d.x - e) : 999; d.bump = Math.max(0, (d.bump || 0) - dt * 3.2); d.z += ((over < 74 && v > 150 ? 58 * (1 - over * over / 5476) : d.bump ? 26 * Math.sin(Math.PI * d.bump) : 0) - d.z) * q(26); if (d.hopZ) d.z = this.i < 7 ? d.hopZ : Math.min(d.hopZ, d.z + 1500 * dt);
    if (this.st === 'play' && v > 70) World.sewTo(d.x + this.ox - d.face * 20, d.y + this.oy - 1); else if (this.st === 'play' && !World.thread.on) World.sewTo(d.x + this.ox, d.y + this.oy);
    if (v > 900 && Math.random() < dt * 14) this.bit('lint', d.x - d.vx * .03, d.y, 1, { v: 60, up: 50, z: 2, life: .5 });
  },

  // ---- drawing
  BIT: {
    wool: () => part('b-wool', [-9, -9, 9, 9], F => F.wool(puff(0, 0, 4.5, 4, 6, 2.6, 5), CREAM, 4, { curl: 3 }), 2), lint: () => part('b-lint', [-7, -7, 7, 7], F => { F.c.globalAlpha = .8; F.wool(puff(0, 0, 3.2, 2.6, 5, 2, 8), '#dfe3cf', 4, { curl: 2.4, lift: 0 }); }, 2), red: () => part('b-red', [-12, -6, 12, 6], F => F.cord(smooth([[-9, 2], [-3, -3], [3, 3], [9, -2]], false, 2), '#d22f33', 2.6, { flat: true }), 2),
    drop: () => part('b-drop', [-6, -6, 6, 6], F => F.piece(oval(0, 0, 3.4, 3.4), '#9fd3ea', { stitch: false, lift: 0 }), 2), feather: () => part('b-fea', [-10, -6, 10, 6], F => F.piece(smooth([[-8, 0], [-2, -3.4], [7, -1], [8, 1], [0, 3]], true, 2), '#fbf7ee', { stitch: false, lift: 1 }), 2), yarn: () => part('b-yarn', [-14, -8, 14, 8], F => F.cord(smooth([[-11, 3], [-4, -5], [2, 4], [11, -3]], false, 2), '#f0d9a0', 4), 2),
    hole: () => part('b-hole', [-3, -3, 3, 3], F => F.dot(0, 0, 2, 'rgba(20,10,30,.5)'), 2), tape: () => part('b-tape', [-12, -6, 12, 6], F => F.piece(box(-9, -4, 18, 8), '#f3ecdc', { stitch: false }), 2),
  },
  draw(dt) {
    const c = this.c, D = this.D, S = Cam.s; c.setTransform(D, 0, 0, D, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = '#26304a'; c.fillRect(0, 0, this.W, this.H); c.save(); c.beginPath(); c.rect(S.x, S.y, S.w, S.h); c.clip();
    const v = Cam.apply(c, D), t = this.now, F = this.F, ox = this.ox, oy = this.oy, vis = PLACES.filter(p => p.col * P + (p.id === 'home' ? 2280 : 1060) > v.x0 && p.col * P - 60 < v.x1 && p.row * P + 1060 > v.y0 && p.row * P - 60 < v.y1); this.v = v; PX = Cam.view().k * D;
    if (this.under) this.under(c, t, v); World.draw(c, v); const at = (p, fn) => { c.save(); c.translate(p.col * P, p.row * P); fn(); c.restore(); }; for (const p of vis) if (p.under) at(p, () => p.under(c, t)); if (this.floor) this.floor(c, t, v);
    // the loose end of his thread
    const d = F.dog, T = World.thread; if (T.on && this.st !== 'title' && Math.hypot(d.x + ox - T.x, d.y + oy - T.y) < 130) { c.beginPath(); c.moveTo(T.x, T.y); const up = this.rise ? this.rise(d.x + ox, d.y + oy) : 0; c.quadraticCurveTo(d.x + ox - d.face * 26, d.y + oy + 6 - up * .6, d.x + ox + (d.cx || 0), d.y + oy + (d.cy || -30) - d.z + 8 - up); c.lineWidth = 2.4; c.lineCap = 'round'; c.strokeStyle = '#cf2a30'; c.stroke(); }
    const list = [], add = (y, draw) => list.push({ y, draw }); c.globalAlpha = .3;
    for (const p of vis) { const X = p.col * P, Y = p.row * P; for (const q of p.props || []) { if (q.hide) continue; const pt = q.p.img ? q.p : q.p(), x = X + q.x, y = Y + q.y; if (x + 160 < v.x0 || x - 160 > v.x1 || y - 260 > v.y1 || y + 40 < v.y0) continue; if (q.sh !== false) propShadow(c, pt, x, y - (q.lift || 0), q.flip, q.k || 1); add(y + (q.dy || 0), () => { c.translate(x, y - (q.lift || 0)); if (q.sway) c.rotate(Math.sin(t * 1.1 + q.x) * .012 * q.sway); c.scale((q.flip ? -1 : 1) * (q.k || 1), q.k || 1); if (q.sway && pt.h > 90) { const k = q.k || 1, on = Math.abs(d.x + ox - x) < pt.w * .5 * k && d.y + oy < y && d.y + oy > y - pt.h * k * .92; q.thin = clamp((q.thin || 0) + (on ? dt : -dt) * 4); if (q.thin) c.globalAlpha *= 1 - .58 * q.thin; } /* a tree he has gone behind can be seen through */ put(c, pt); }); } if (p.items) at(p, () => p.items((y, fn, sh) => { if (sh) { c.save(); sh(c); c.restore(); } add(Y + y, () => { c.translate(X, Y); fn(c); }); }, t)); if (p.exit && !p.noGate) this.drawGate(p, add, c); } if (this.things) this.things(add, t, v);
    const dX = d.x + ox, dY = d.y + oy, row = (x, y) => { const q = y - dY; return q > 0 && q < 44 && Math.abs(x - dX) < 96 ? dY + .45 * q / 44 : y; }; // he is the one you play, so whoever stands just in front of him is drawn behind him
    if (!this.p.hideSheep) for (const s of F.sheep) { if (s.hidden || s.mode === 'gone') continue; const x = s.x + ox, y = s.y + oy, z = (s.z || 0) + (s.hop || 0); if (x < v.x0 - 60 || x > v.x1 + 60 || y < v.y0 - 20 || y > v.y1 + 160) continue; const lift = this.rise ? this.rise(x, y) : 0; sheepShadow(c, { size: s.size, face: s.face, z, sitK: s.sitK, float: s.float }, x, y - lift); add(row(x, y) + (s.dy || 0), () => { c.translate(x, y - z - lift); const zz = s.z; s.z = z; drawSheep(c, s, t); s.z = zz; }); }
    const dogDraw = () => { const x = d.x + ox, y = d.y + oy, lift = this.rise ? this.rise(x, y) : 0; c.save(); c.globalAlpha = .3; dogShadow(c, d, t, x, y - lift); c.globalAlpha = 1; c.translate(x, y - d.z - lift); dogEdge(c, d, t); drawDog(c, d, t); c.restore(); }; if (!this.noDog && !this.p.dogOver) { const x = d.x + ox, y = d.y + oy, lift = this.rise ? this.rise(x, y) : 0; dogShadow(c, d, t, x, y - lift); add(y + .5 + (this.dogTop || 0), () => { c.translate(x, y - d.z - lift); dogEdge(c, d, t); drawDog(c, d, t); }); }
    c.globalAlpha = 1; list.sort((a, b) => a.y - b.y); for (const q of list) { c.save(); q.draw(c); c.restore(); }
    for (const b of this.bits) { const p = this.BIT[b.kind](); c.save(); c.globalAlpha = clamp((b.life - b.t) * 3); c.translate(b.x, b.y - b.z - (this.rise ? this.rise(b.x, b.y) : 0)); c.rotate(b.rot); c.scale(b.k, b.k); put(c, p); c.restore(); }
    for (const r of this.rings) { const k = ease.out(r.t / .3), R = r.R * k; c.save(); c.globalAlpha = clamp((.85 - r.t) * 2.2) * .95; c.lineCap = 'round'; c.setLineDash([15, 12]); c.lineDashOffset = -r.t * 30; c.beginPath(); c.ellipse(r.x + 1.5, r.y + 3, R, R * .96, 0, 0, TAU); c.lineWidth = 5 * (1.3 - k * .5); c.strokeStyle = 'rgba(20,8,36,.42)'; c.stroke(); c.beginPath(); c.ellipse(r.x, r.y, R, R * .96, 0, 0, TAU); c.strokeStyle = r.col; c.stroke(); c.restore(); }
    for (const p of vis) if (p.over) at(p, () => p.over(c, t)); if (this.p.dogOver && !this.noDog) dogDraw(); if (this.top) this.top(c, t, v);
    c.restore(); PX = 0; c.setTransform(D, 0, 0, D, 0, 0); this.lights(c, S); if (this.front) this.front(c, t); c.setTransform(D, 0, 0, D, 0, 0); Hud.draw(c, dt); if (this.cover) this.cover(c, t);
  },
  drawGate(p, add, c) { // the red gate, in two halves so that sheep pass between them
    const e = p.exit, n = e.dir || 1, g = p === this.p && this.gate, x = p.col * P + (e.x === undefined ? (n > 0 ? 962 : 38) : e.x), y = p.row * P + e.y, k = g ? g.kick = Math.max(0, g.kick - this.dt * 3) : 0, b = Props.gateBack(), f = Props.gateFront(), w = Math.sin(k * 14) * .05 * k;
    propShadow(c, b, x, y, n < 0); propShadow(c, f, x, y, n < 0); add(y - 30, () => { c.translate(x, y); c.scale(n, 1); c.rotate(w); put(c, b); }); add(y + 36, () => { c.translate(x, y); c.scale(n, 1); c.rotate(-w); put(c, f); });
  },
  lights(c, S) {
    const m = this.light.mul; if (this.dark) { this.dark(c, S); } else if (m[0] + m[1] + m[2] < 2.97) { c.globalCompositeOperation = 'multiply'; c.fillStyle = `rgb(${m.map(v => Math.round(clamp(v) * 255)).join()})`; c.fillRect(S.x, S.y, S.w, S.h); c.globalCompositeOperation = 'source-over'; }
    if (!this.lampC || this.lampC.kw !== S.w || this.lampC.kh !== S.h) { const L = this.lampC = mk(S.w / 6, S.h / 6), x = L.getContext('2d'), w = L.width, h = L.height, R = Math.hypot(w, h); L.kw = S.w; L.kh = S.h; const L2 = this.lampG = mk(w, h), y = L2.getContext('2d'); let g = y.createRadialGradient(w * .02, 0, 0, w * .02, 0, R * .8); g.addColorStop(0, 'rgb(50,36,14)'); g.addColorStop(.45, 'rgb(17,12,4)'); g.addColorStop(1, 'rgb(0,0,0)'); y.fillStyle = g; y.fillRect(0, 0, w, h); g = x.createRadialGradient(w * .36, h * .34, R * .34, w * .42, h * .4, R * .74); g.addColorStop(0, 'rgba(20,10,50,0)'); g.addColorStop(1, 'rgba(20,10,50,.34)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    c.globalAlpha = this.light.lamp; c.drawImage(this.lampC, S.x, S.y, S.w, S.h); c.globalCompositeOperation = 'lighter'; c.drawImage(this.lampG, S.x, S.y, S.w, S.h); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  },
  resize() { if (this.W && !(innerWidth && innerHeight)) return; const W = innerWidth, H = innerHeight, D = Math.min(window.devicePixelRatio || 1, 3), cap = 3.4e6; this.D = Math.min(D, Math.sqrt(cap / (W * H))); if (this.D < 1) this.D = 1; this.W = W; this.H = H; this.cv.width = Math.round(W * this.D); this.cv.height = Math.round(H * this.D); this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px'; Hud.layout(W, H); EC.clear(); TC.clear(); if (this.p && this.reframe) this.reframe(); else if (this.p) { const q = this.moving && PLACES[this.i + 1] || this.p, h = Cam.home(q.col, q.row); if (Cam.to) Cam.to = h; else Cam.set(h); } else if (PLACES[0]) Cam.set(Cam.home(PLACES[0].col, PLACES[0].row)); },
};

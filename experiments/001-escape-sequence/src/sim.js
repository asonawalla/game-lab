/* ESCAPE SEQUENCE: simulation core (no DOM, runs in Node for the test bot) */
(function (root) {
  'use strict';
  const TILE = 16, PW = 10, PH = 14, STEP = 1 / 120;
  const T = { EMPTY: 0, SOLID: 1, ONEWAY: 2, SPIKE: 3, CRUMBLE: 4 };
  const K = {
    RUN: 112, ACC_G: 1500, ACC_A: 950, DEC_G: 1800, DEC_A: 380,
    GRAV: 900, JUMP: 292, DJUMP: 255, MAXFALL: 380, CUT: 2.4, LOWG: 0.42,
    DASH_V: 275, DASH_T: 0.16, DASH_CD: 0.38,
    COYOTE: 0.1, BUFFER: 0.12, CRUMBLE_T: 0.42,
    MAXD: 138, WAVE: [66, 74, 70],
  };
  const FLAGS = { clouds: 1, mountains: 1, hills: 1, sky: 1, dash: 1, tiles: 1, brain: 1, nme: 1, dj: 1, grav: 1, font: 1, music: 1 };

  /* ---------------------------------------------------------------- level */
  function buildLevel() {
    const H = 14, BASE = 12;
    const cols = [], deferred = [];
    const L = { H, signs: [], labels: [], cps: [], trigs: [], movers: [], enemies: [], decos: [], acts: [0] };
    let e = 0; // ground elevation in tiles above BASE
    const X = () => cols.length;
    const surfY = () => (BASE - e) * TILE;
    const flat = n => { for (let i = 0; i < n; i++) { const c = new Uint8Array(H); for (let r = Math.max(0, BASE - e); r < H; r++) c[r] = T.SOLID; cols.push(c); } };
    const gap = n => { for (let i = 0; i < n; i++) cols.push(new Uint8Array(H)); };
    const up = (d = 1) => { e += d; };
    const down = (d = 1) => { e -= d; };
    const put = (dx, de, w, t) => deferred.push({ x: X() + dx, row: BASE - e - de, w, t });
    const plat = (dx, de, w) => put(dx, de, w, T.ONEWAY);
    const block = (dx, de, w, h = 1) => { for (let j = 0; j < h; j++) put(dx, de + j, w, T.SOLID); };
    const spikes = (dx, w) => put(dx, 1, w, T.SPIKE);
    const crumble = (dx, de, w) => put(dx, de, w, T.CRUMBLE);
    const sign = (text, dx = 0) => L.signs.push({ x: (X() + dx) * TILE + 8, y: surfY(), text });
    const label = (text, dx, de) => L.labels.push({ x: (X() + dx) * TILE, y: surfY() - de * TILE, text });
    const cp = () => L.cps.push({ x: X() * TILE + 3, y: surfY() - PH });
    const ev = (name, dx = 0) => L.trigs.push({ x: (X() + dx) * TILE, name });
    const mover = (dx, de, w, ax, ay, period, phase = 0) => L.movers.push({ x0: (X() + dx) * TILE, y0: surfY() - de * TILE, w, h: 5, ax, ay, period, phase });
    const enemy = (dx, range, speed = 30) => L.enemies.push({ x0: (X() + dx) * TILE, y: surfY() - 12, range: range * TILE, speed });
    const deco = (kind, dx = 0) => L.decos.push({ kind, x: (X() + dx) * TILE, y: surfY() });
    const act = () => L.acts.push(X() * TILE);

    // ============ ACT 1: EPILOGUE HILLS (the shipped game) ============
    e = 3;
    deco('tower', 1);
    flat(22);
    down(); flat(3); down(); flat(3); down(); flat(5);
    gap(2); flat(5);
    gap(3); flat(3);
    up(); flat(3); up(); flat(4);
    sign('THANKS FOR PLAYING!', -3);
    gap(3); down(); flat(6);
    ev('clouds', -3);
    plat(2, 0, 3); plat(7, 1, 3); gap(12);
    flat(3); cp(); flat(5);
    sign('DOUBLE JUMP!', -3);
    gap(5); flat(4);
    up(4); flat(5);
    ev('mountains', -2);
    down(2); flat(3); down(2); flat(3); down(); flat(4);
    crumble(0, 0, 14); gap(14);
    flat(4);
    up(); flat(2); up(); flat(2); up(); flat(3);
    gap(3); flat(3); gap(3); flat(3); gap(3); flat(3);
    cp(); flat(3);
    ev('hills', -1);
    down(3); flat(4);
    gap(2); up(); flat(3); gap(3); up(); flat(3);
    gap(4); down(2); flat(6);
    sign('END OF WORLD', -3);
    flat(5);

    // ============ ACT 2: THE CUTTING ROOM (unused dev content) ============
    act(); ev('sky');
    label('TEST_ROOM_01', 2, 6);
    flat(7);
    spikes(2, 1); spikes(8, 2); spikes(15, 1); spikes(21, 2); flat(27);
    label('DASH ACROSS! >', -6, 3);
    ev('dash', -3);
    gap(5); flat(3); cp(); flat(4);
    label('MOVPLAT_TEST', 1, 5);
    mover(2.5, 0, 40, 12, 0, 2.6, 0); mover(7.5, 0, 40, 12, 0, 2.6, 0); gap(11);
    flat(4);
    label('NME_PATROL', 3, 5);
    enemy(4, 4, 30); enemy(13, 5, 42); flat(22);
    ev('tiles', -12);
    plat(0, 2, 3); plat(4, 4, 3); flat(7); up(6); flat(5);
    gap(3); flat(3); gap(4); flat(3); gap(5); down(2); flat(3);
    cp(); flat(3);
    down(4); flat(4);
    label('NME_STRESS_TEST', 5, 6);
    ev('brain', 3);
    block(4, 3, 18, 2);
    for (let i = 0; i < 5; i++) enemy(13 + i * 0.95, 3, 34);
    ev('nme', 8);
    flat(25);
    up(2); flat(4);
    label('TODO: FIX THIS JUMP', 2, 5);
    down(2); crumble(2, 2, 3); crumble(7, 2, 3); crumble(12, 2, 3); spikes(0, 16); flat(16); up(2);
    flat(3); cp(); flat(3);
    label('JUMP_HEIGHT_TEST', 1, 7);
    up(3); flat(3); gap(4); flat(3); down(2); flat(6);
    label('END OF MAP DATA', -5, 4);

    // ============ ACT 3: UNALLOCATED (nothing left but collision) ============
    act();
    flat(11);
    ev('dj', -8); ev('grav', -3);
    gap(6); flat(6);
    label('0X0000 UNALLOCATED', -5, 5);
    up(3); flat(5);
    gap(7); flat(5);
    gap(8); down(4); flat(6); cp(); flat(3);
    ev('font', -2);
    crumble(6, 0, 6); crumble(18, 1, 6); crumble(30, 2, 6); gap(42); up(2); flat(2); cp(); flat(4);
    label('FREE( )', -36, 3);
    ev('music', -3);
    gap(8); down(4); flat(7);
    mover(7, 0, 80, 0, 8, 3.4, 0); mover(19, 1, 80, 0, 8, 3.4, 0.5); gap(31); up(2); flat(3); cp(); flat(4);
    gap(6); up(2); flat(6);
    gap(8); down(3); flat(6);
    ev('runway');
    flat(22);

    const W = cols.length, tiles = new Uint8Array(W * H);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) tiles[y * W + x] = cols[x][y];
    for (const d of deferred) for (let i = 0; i < d.w; i++) {
      const x = d.x + i;
      if (x >= 0 && x < W && d.row >= 0 && d.row < H) tiles[d.row * W + x] = d.t;
    }
    L.W = W; L.tiles = tiles; L.finalWall = true;
    L.trigs.sort((a, b) => a.x - b.x);
    L.start = { x: 10 * TILE + 3, y: (BASE - 3) * TILE - PH };
    return L;
  }

  /* The desktop finale: flat floor (the taskbar) plus one-way ledges (window tops, icons). */
  function buildDesktop(plats) {
    const W = 45, H = 26, tiles = new Uint8Array(W * H);
    for (let x = 0; x < W; x++) { tiles[24 * W + x] = T.SOLID; tiles[25 * W + x] = T.SOLID; }
    return {
      W, H, tiles, finalWall: false, signs: [], labels: [], cps: [], trigs: [], enemies: [], decos: [],
      acts: [0, 1e9, 1e9], start: { x: 0, y: 0 },
      movers: plats.map(r => ({ x0: r.x, y0: r.y, w: r.w, h: 4, ax: 0, ay: 0, period: 1, phase: 0 })),
    };
  }

  /* ---------------------------------------------------------------- state */
  function snapshot(s) { return { flags: Object.assign({}, s.flags), ti: s.ti, brainT: s.brainT }; }

  function newState(L, o) {
    o = o || {};
    const s = {
      L, t: 0,
      p: {
        x: o.x != null ? o.x : L.start.x, y: o.y != null ? o.y : L.start.y, vx: o.vx || 0, vy: o.vy || 0,
        ground: false, coy: 0, buf: 0, dj: true, dashT: 0, dashCD: 0, dashOK: true, dashDir: 1,
        face: 1, dead: false, plat: -1, held: false, bumpCD: 0,
      },
      wave: o.wave != null ? o.wave : -60, waveOn: o.waveOn != null ? o.waveOn : true, waveMul: 1,
      flags: Object.assign({}, FLAGS, o.flags || {}),
      brainT: 0, ti: 0, cpi: -1, crumble: {}, bumps: 0, deaths: 0, cause: '', ev: [], snap: null,
    };
    s.snap = snapshot(s);
    return s;
  }

  function respawn(s) {
    const L = s.L, p = s.p, c = s.cpi >= 0 ? L.cps[s.cpi] : L.start;
    p.x = c.x; p.y = c.y; p.vx = p.vy = 0; p.dead = false; p.ground = false; p.dj = true;
    p.dashOK = true; p.dashT = 0; p.dashCD = 0; p.buf = 0; p.coy = 0; p.plat = -1; p.face = 1; p.bumpCD = 0;
    s.flags = Object.assign({}, s.snap.flags); s.ti = s.snap.ti; s.brainT = s.snap.brainT;
    s.crumble = {}; s.bumps = 0; s.wave = c.x - 150; s.cause = '';
  }

  /* ---------------------------------------------------------------- queries */
  function tileAt(L, tx, ty) { return (tx < 0 || tx >= L.W || ty < 0 || ty >= L.H) ? 0 : L.tiles[ty * L.W + tx]; }
  function crumbleGone(s, tx, ty) { const t0 = s.crumble[tx + ty * 4096]; return t0 !== undefined && s.t - t0 >= K.CRUMBLE_T; }
  function solidAt(s, tx, ty) { const t = tileAt(s.L, tx, ty); return t === T.SOLID || (t === T.CRUMBLE && !crumbleGone(s, tx, ty)); }
  function moverPos(m, t) { const a = Math.sin((t / m.period + m.phase) * Math.PI * 2); return { x: m.x0 + m.ax * a, y: m.y0 + m.ay * a }; }
  function enemyX(en, t) { const u = (t * en.speed) % (2 * en.range); return en.x0 + (u < en.range ? u : 2 * en.range - u); }
  function actAt(L, x) { return x >= L.acts[2] ? 2 : x >= L.acts[1] ? 1 : 0; }
  const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);

  function die(s, cause) { if (s.p.dead) return; s.p.dead = true; s.cause = cause; s.deaths++; s.ev.push('die:' + cause); }

  /* ---------------------------------------------------------------- step */
  function step(s, inp) {
    const dt = STEP, L = s.L, p = s.p, f = s.flags;
    if (p.dead) return;
    const tPrev = s.t; s.t += dt;
    p.coy -= dt; p.buf -= dt; p.dashCD -= dt; p.bumpCD -= dt;
    if (inp.jumpP) p.buf = K.BUFFER;
    p.held = !!inp.jump;
    const ax = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    if (ax) p.face = ax;
    const lowg = !f.grav;

    if (p.plat >= 0) { // ride a moving platform
      const m = L.movers[p.plat], a = moverPos(m, tPrev), b = moverPos(m, s.t);
      p.x += b.x - a.x; p.y = b.y - PH;
    }

    if (inp.dashP && f.dash && p.dashOK && p.dashCD <= 0 && p.dashT <= 0) {
      p.dashT = K.DASH_T; p.dashOK = false; p.dashCD = K.DASH_CD; p.dashDir = p.face; s.ev.push('dash');
    }
    if (p.dashT > 0) {
      p.dashT -= dt; p.vx = p.dashDir * K.DASH_V; p.vy = 0;
      if (p.dashT <= 0) p.vx = p.dashDir * K.RUN;
    } else {
      if (ax !== 0) p.vx = approach(p.vx, ax * K.RUN, (p.ground ? K.ACC_G : K.ACC_A) * dt);
      else p.vx = approach(p.vx, 0, (p.ground ? K.DEC_G : K.DEC_A) * dt);
      let g = K.GRAV * (lowg ? K.LOWG : 1);
      if (p.vy < 0 && !p.held) g *= K.CUT;
      p.vy = Math.min(p.vy + g * dt, K.MAXFALL * (lowg ? 0.6 : 1));
    }

    if (p.buf > 0) {
      if (p.ground || p.coy > 0) { p.vy = -K.JUMP; p.ground = false; p.coy = 0; p.buf = 0; p.plat = -1; p.dashT = 0; s.ev.push('jump'); }
      else if (f.dj && p.dj) { p.vy = -K.DJUMP; p.dj = false; p.buf = 0; p.dashT = 0; s.ev.push('dj'); }
    }

    // ---- horizontal move
    p.x += p.vx * dt;
    {
      const y0 = Math.floor(p.y / TILE), y1 = Math.floor((p.y + PH - 0.01) / TILE);
      if (p.vx > 0) {
        const tx = Math.floor((p.x + PW - 0.01) / TILE);
        for (let ty = y0; ty <= y1; ty++) if (solidAt(s, tx, ty)) { p.x = tx * TILE - PW; p.vx = 0; p.dashT = 0; break; }
      } else if (p.vx < 0) {
        const tx = Math.floor(p.x / TILE);
        for (let ty = y0; ty <= y1; ty++) if (solidAt(s, tx, ty)) { p.x = (tx + 1) * TILE; p.vx = 0; p.dashT = 0; break; }
      }
    }
    if (p.x < 0) { p.x = 0; if (p.vx < 0) p.vx = 0; }
    const maxX = L.W * TILE - PW;
    if (p.x >= maxX) {
      p.x = maxX;
      if (L.finalWall && inp.r && p.bumpCD <= 0) { // slam into the edge of the screen
        s.bumps++; p.bumpCD = 0.3; p.vx = -150; p.vy = -110; p.ground = false; p.plat = -1; p.dashT = 0;
        s.ev.push(s.bumps >= 3 ? 'breakout' : 'bump');
      } else if (p.vx > 0) p.vx = 0;
    }

    // ---- vertical move
    const pb = p.y + PH, wasGround = p.ground;
    p.y += p.vy * dt;
    let ground = false, plat = -1;
    const x0 = Math.floor(p.x / TILE), x1 = Math.floor((p.x + PW - 0.01) / TILE);
    if (p.vy >= 0) {
      const ty = Math.floor((p.y + PH) / TILE);
      for (let tx = x0; tx <= x1; tx++) {
        const t = tileAt(L, tx, ty);
        const live = t === T.CRUMBLE && !crumbleGone(s, tx, ty);
        if (t === T.SOLID || live || (t === T.ONEWAY && pb <= ty * TILE + 0.01)) {
          ground = true; p.y = ty * TILE - PH;
          if (live) { const k = tx + ty * 4096; if (s.crumble[k] === undefined) { s.crumble[k] = s.t; s.ev.push('crumble'); } }
        }
      }
      for (let i = 0; i < L.movers.length; i++) {
        const m = L.movers[i], a = moverPos(m, s.t);
        if (p.x + PW <= a.x || p.x >= a.x + m.w) continue;
        if (pb <= a.y + 3 && p.y + PH >= a.y) { ground = true; plat = i; p.y = a.y - PH; }
      }
      if (ground) {
        if (!wasGround) s.ev.push('land:' + Math.round(p.vy));
        p.vy = 0; p.dj = true; p.dashOK = true; p.coy = K.COYOTE;
      }
    } else {
      const ty = Math.floor(p.y / TILE);
      for (let tx = x0; tx <= x1; tx++) if (solidAt(s, tx, ty)) { p.y = (ty + 1) * TILE; p.vy = 0; break; }
    }
    p.ground = ground; p.plat = plat;

    // ---- hazards
    {
      const ya = Math.floor(p.y / TILE), yb = Math.floor((p.y + PH - 0.01) / TILE);
      for (let ty = ya; ty <= yb; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (tileAt(L, tx, ty) !== T.SPIKE) continue;
        const sx = tx * TILE + 3, sy = ty * TILE + 7;
        if (p.x + PW - 1 > sx && p.x + 1 < sx + 10 && p.y + PH > sy && p.y < sy + 9) die(s, 'spike');
      }
    }
    if (f.nme) {
      const et = f.brain ? s.t : s.brainT;
      for (const en of L.enemies) {
        if (Math.abs(en.x0 - p.x) > 220) continue;
        const ex = enemyX(en, et);
        if (p.x + PW - 1 > ex + 1 && p.x + 1 < ex + 11 && p.y + PH > en.y + 2 && p.y < en.y + 12) die(s, 'enemy');
      }
    }
    if (p.y > L.H * TILE + 24) die(s, 'pit');

    // ---- triggers and checkpoints
    const cxp = p.x + PW / 2;
    while (s.ti < L.trigs.length && cxp >= L.trigs[s.ti].x) {
      const n = L.trigs[s.ti++].name;
      if (n in f) { f[n] = 0; if (n === 'brain') s.brainT = s.t; s.ev.push('del:' + n); }
      else s.ev.push('trig:' + n);
    }
    if (s.cpi + 1 < L.cps.length && p.x >= L.cps[s.cpi + 1].x) { s.cpi++; s.snap = snapshot(s); s.ev.push('cp'); }

    // ---- the uninstaller
    if (s.waveOn && !p.dead) {
      let sp = K.WAVE[actAt(L, cxp)] * s.waveMul;
      const d = p.x - s.wave;
      if (d > K.MAXD) sp += (d - K.MAXD) * 5;
      s.wave += sp * dt;
      if (s.bumps > 0) { // scripted photo finish: it presses right up against you
        const lim = maxX - 22; if (s.wave > lim) s.wave = lim;
        if (p.x < s.wave + 12) p.x = s.wave + 12;
      } else if (s.wave >= p.x + 3) die(s, 'wave');
    }
  }

  root.SIM = { TILE, PW, PH, STEP, T, K, buildLevel, buildDesktop, newState, respawn, step, tileAt, solidAt, crumbleGone, moverPos, enemyX, actAt };
})(typeof window !== 'undefined' ? window : globalThis);

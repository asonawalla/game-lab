/* ESCAPE SEQUENCE: scenes, rendering, main loop.
   Two layers of reality: a 320x180 pixel buffer (the old game) composited into a
   crisp vector desktop (the computer it is installed on). The camera only pulls back at the end. */
(() => {
  'use strict';
  const cv = document.getElementById('game'), cx = cv.getContext('2d');
  const gb = GFX.mk(320, 180), g = gb.getContext('2d');
  const hb = GFX.mk(32, 32), hg = hb.getContext('2d');
  const { TILE, PW, PH, T, K } = SIM;
  const Q = new URLSearchParams(location.search);
  const DW = 720, DH = 405, GX = 40, GY = 112, FLOOR = 384;
  const INK = '#15151a', PAPER = '#f4efe1', AMBER = '#f2b134', RED = '#e4572e', GREEN = '#3fa34d', MUTED = '#5b574d';
  const FONT = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const FX = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeBack = t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const inR = (m, r) => m && m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h;

  const LEVEL = SIM.buildLevel();
  // desktop ledges: recycle bin, todo.txt, fanart folder, ending.png
  const PLATS = [{ x: 462, y: 350, w: 32 }, { x: 524, y: 316, w: 172 }, { x: 650, y: 282, w: 28 }, { x: 548, y: 248, w: 80 }];
  const DESK = SIM.buildDesktop(PLATS);
  const PD = { x: GX + 101, y: GY + 4, w: 118, h: 27 };
  const TD = { x: GX + 66, y: GY + 38, w: 188, h: 80 };
  const CD = { x: 440, y: 138, w: 200, h: 86 };
  const BTN_DEL = { x: CD.x + 16, y: CD.y + 60, w: 76, h: 18 }, BTN_KEEP = { x: CD.x + 108, y: CD.y + 60, w: 76, h: 18 };
  const BTN_UN = { x: TD.x + TD.w - 78, y: TD.y + 58, w: 66, h: 15 }, BTN_NOT = { x: TD.x + 12, y: TD.y + 58, w: 54, h: 15 };
  const BTN_AGAIN = { x: 48, y: 236, w: 96, h: 17 };

  const DEL = {
    clouds: ['/gfx/bg_clouds.png', 'no more clouds'],
    mountains: ['/gfx/bg_mountains.png', 'no more mountains'],
    hills: ['/gfx/bg_hills.png', 'no more hills'],
    sky: ['/gfx/bg_sky.png', 'no more sky'],
    dash: ['/abilities/dash.dat', 'you can no longer dash'],
    tiles: ['/gfx/tileset.png', 'no more textures'],
    brain: ['/ai/enemy_brain.scr', 'enemies forget how to move'],
    nme: ['/obj/enemies/*', 'no more enemies'],
    dj: ['/abilities/double_jump.dat', 'you can no longer double jump'],
    grav: ['/physics/gravity.cfg', 'gravity is undefined'],
    font: ['/gfx/font.png', 'no more letters'],
    music: ['/music/*', 'no more music'],
  };
  const AMBIENT = [
    ['/gfx/tiles/grass_%.png', '/sfx/star_get.wav', '/text/npc_farewell_%.txt', '/levels/w1/l%.map', '/gfx/fx/firework_%.png', '/sfx/footstep_%.wav', '/text/credits.txt', '/gfx/npc/shopkeeper.png', '/levels/w3/secret_%.map'],
    ['/dev/test_room_%.map', '/dev/notes_%.txt', '/obj/movplat_%.obj', '/dev/unused_boss.spr', '/dev/old_title_v%.png', '/dev/collision_test.map', '/gfx/placeholder_%.png', '/dev/cut_level_%.map'],
    ['/bin/engine.dll', '/bin/alloc.dll', '/cfg/settings.ini', '/bin/renderer.dll', '/tmp/~cache%.tmp', '/bin/input.dll', '/cfg/keymap.ini', '/README.TXT'],
  ];
  const GUILT = ['Uninstall it to free up space?', 'It is 3.1 MB. You need the space.', 'You have not opened it since the credits.', 'It is only a game.', 'The disk is 98% full.'];

  const G = {
    scene: 'title', t: 0, st: 0, sim: null, dsk: null, cam: { x: 0, y: 0 }, view: { x: GX, y: GY, w: 320 },
    parts: [], dparts: [], toasts: [], floats: [], cracks: [], shards: [],
    shake: 0, kick: 0, flash: 0, glitch: 0, hitstop: 0, timeScale: 1, acc: 0, danger: 0,
    delT: {}, dead: null, hold: 0, retries: 0, deathsHere: 0, runTime: 0, pct: 0, log: '', logHold: 0, logHot: false, logT: 0,
    paused: false, mouse: null, guilt: 0, fwT: 0.4, creep: false, alert: 0, prompt: -99, endText: null, lastWaveCol: -10,
    pdVis: false, cd: null, cur: null, lost: null, heroOut: false, ended: false, tip: 0, winClose: 0, winClosed: false, pdClosed: false,
    uninstalled: false, launch: null, heartCD: 0, replay: false,
    cursor: { x: BTN_UN.x + 40, y: BTN_UN.y + 9, down: 0, spin: 0 },
  };
  const H = { sx: 1, sy: 1, run: 0, blink: 0, blinkT: 2, face: 1, t: 0, stepT: 0, gy: 144, air: false, moving: false, lean: 0 };
  const heroOpts = () => ({ face: H.face, run: H.moving ? H.run : -1, air: H.air, sx: H.sx, sy: H.sy, blink: H.blink > 0, t: H.t, lean: H.lean });

  /* ================================================================ input */
  const down = Object.create(null);
  let jumpQ = false, dashQ = false, padPrev = 0;
  const ACT = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'j', ArrowUp: 'j', KeyW: 'j', KeyZ: 'j', KeyC: 'j', ShiftLeft: 'd', ShiftRight: 'd', KeyX: 'd', KeyK: 'd' };
  const held = a => { for (const c in down) if (down[c] && (ACT[c] === a || c === 'T_' + a || c === 'P_' + a)) return true; return false; };
  addEventListener('keydown', e => {
    const a = ACT[e.code];
    if (a || e.code === 'ArrowDown' || e.code === 'Enter') e.preventDefault();
    if (e.repeat || e.metaKey || e.ctrlKey) return;
    AU.init();
    if (a && !down[e.code]) { if (a === 'j') jumpQ = true; if (a === 'd') dashQ = true; }
    down[e.code] = true;
    onKey(e.code);
  });
  addEventListener('keyup', e => { down[e.code] = false; });
  addEventListener('blur', () => { for (const c in down) down[c] = false; padClear(); if (G.scene === 'run' || (G.scene === 'desktop' && !G.lost)) G.paused = true; });
  function onKey(code) {
    if (code === 'KeyM') { AU.toggleMute(); return; }
    if (code === 'KeyF') { try { (document.fullscreenElement ? document.exitFullscreen() : cv.requestFullscreen()).catch(() => {}); } catch (e) { /* not allowed here */ } return; }
    if (G.paused) { if (code === 'Escape' || code === 'KeyP' || code === 'Enter' || code === 'Space') G.paused = false; return; }
    if ((code === 'Escape' || code === 'KeyP') && (G.scene === 'run' || G.scene === 'desktop')) { G.paused = true; return; }
    if (G.scene === 'title' && (code === 'Enter' || code === 'Space')) { G.cursor.x = BTN_UN.x + 40; G.cursor.y = BTN_UN.y + 9; startIntro(); return; }
    if (G.ended && (code === 'KeyR' || code === 'Enter')) restart();
  }
  let padOK = !!navigator.getGamepads;
  function pollPad() {
    let pads = [];
    if (padOK) { try { pads = navigator.getGamepads(); } catch (err) { padOK = false; } }   // a frame without the gamepad permission throws: play on without one
    let gp = null; for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { if (padPrev) { down.P_l = down.P_r = down.P_j = down.P_d = false; padPrev = 0; } return; }
    const b = i => gp.buttons[i] && gp.buttons[i].pressed;
    const l = gp.axes[0] < -0.4 || b(14), r = gp.axes[0] > 0.4 || b(15), j = b(0) || b(3), d = b(2) || b(1) || b(5) || b(7);
    const bits = (j ? 1 : 0) | (d ? 2 : 0) | (b(9) ? 4 : 0);
    if (j && !(padPrev & 1)) { jumpQ = true; if (G.scene === 'title') startIntro(); }
    if (d && !(padPrev & 2)) dashQ = true;
    if (b(9) && !(padPrev & 4) && G.ended) restart();
    down.P_l = l; down.P_r = r; down.P_j = j; down.P_d = d; padPrev = bits | 8;
  }
  function toDesk(e) {
    const b = cv.getBoundingClientRect(), cw = Math.min(b.width, b.height * 16 / 9), ch = cw * 9 / 16;
    const u = (e.clientX - (b.left + (b.width - cw) / 2)) / cw, v = (e.clientY - (b.top + (b.height - ch) / 2)) / ch;
    return { x: G.view.x + u * G.view.w, y: G.view.y + v * G.view.w * 9 / 16 };
  }
  /* ---- touch. On as soon as the device reports a coarse pointer, or the first finger lands.
     Two thumb zones (move, act) that are far bigger than the keys drawn in them; a thumb can slide from one key
     to the next without lifting, and each finger is tracked on its own so run + jump + dash can overlap. */
  const $ = id => document.getElementById(id);
  const stage = $('stage'), pad = $('pad');
  const KEYS = pad ? { l: $('k-l'), r: $('k-r'), d: $('k-d'), j: $('k-j') } : null;
  const ptr = new Map(), padHas = { d: true };
  let TOUCH = false, padState = '', narrow = false;
  const grow = (r, n) => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n });
  const tap = (m, r) => inR(m, TOUCH ? grow(r, 11) : r);   // a finger gets a bigger target than the button that is drawn
  const waveBase = () => TOUCH ? 0.94 : 1;                  // and a slightly slower uninstaller
  function setTouch() {
    if (TOUCH || !pad) return;
    TOUCH = true; K.COYOTE = 0.13; K.BUFFER = 0.16;         // a thumb on glass lands a little late: wider timing windows
    if (G.sim) G.sim.waveMul = Math.min(G.sim.waveMul, waveBase());
    layout(); fit();
  }
  function layout() {
    if (!pad) return;
    pad.hidden = !TOUCH; stage.classList.toggle('touch', TOUCH);
    if (!TOUCH) return;
    const W = stage.clientWidth, Hs = stage.clientHeight, room = Hs - W * 9 / 16;
    const stacked = room >= 190, band = stacked ? Math.min(room, 300) : 0;
    stage.classList.toggle('stacked', stacked);
    pad.style.setProperty('--padh', Math.round(band) + 'px');
    stage.style.setProperty('--lift', Math.round(stacked ? clamp((room - band) * 0.3, 0, 90) : 0) + 'px');   // on a tall screen, keep the keys off the bottom edge
    pad.style.setProperty('--b', clamp(Math.min(W * 0.19, stacked ? band * 0.36 : Hs * 0.22), 48, stacked ? 92 : 84).toFixed(1) + 'px');
    narrow = stacked && W < 520; padState = '';
  }
  function padKey(zone, x, y, prev) {
    if (zone === 'l') {
      const m = (KEYS.l.getBoundingClientRect().right + KEYS.r.getBoundingClientRect().left) / 2;
      return x < m - 7 ? 'l' : x > m + 7 ? 'r' : prev || (x < m ? 'l' : 'r');
    }
    if (!padHas.d) return 'j';
    const a = KEYS.j.getBoundingClientRect(), b = KEYS.d.getBoundingClientRect();
    const dj = Math.hypot(x - a.left - a.width / 2, y - a.top - a.height / 2), dd = Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2);
    return prev && Math.abs(dj - dd) < 9 ? prev : dj <= dd ? 'j' : 'd';
  }
  function padApply() {
    const on = { l: false, r: false, j: false, d: false };
    for (const p of ptr.values()) on[p.k] = true;
    for (const k in on) { down['T_' + k] = on[k]; KEYS[k].classList.toggle('on', on[k]); }
  }
  function padDown(zone, el, e) {
    e.preventDefault(); AU.init();
    if (G.paused) { G.paused = false; return; }
    const k = padKey(zone, e.clientX, e.clientY, null);
    ptr.set(e.pointerId, { zone, k });
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* a touch is captured already */ }
    if (k === 'j') jumpQ = true; else if (k === 'd') dashQ = true;
    padApply();
  }
  function padMove(e) {
    const p = ptr.get(e.pointerId); if (!p) return;
    const k = padKey(p.zone, e.clientX, e.clientY, p.k); if (k === p.k) return;
    let taken = false; for (const q of ptr.values()) if (q !== p && q.k === k) taken = true;
    p.k = k; if (!taken) { if (k === 'j') jumpQ = true; else if (k === 'd') dashQ = true; }   // sliding onto a key presses it
    padApply();
  }
  function padUp(e) { if (ptr.delete(e.pointerId)) padApply(); }
  function padClear() { if (!pad) return; ptr.clear(); padApply(); }
  // the pad shows what still exists: flags of whichever world the hero is in
  function padSync() {
    if (!TOUCH) return;
    const s = G.scene === 'desktop' || G.scene === 'saved' ? G.dsk : G.sim; if (!s) return;
    const f = s.flags;
    const canPause = G.scene === 'run' || (G.scene === 'desktop' && !G.lost);
    const key = [G.scene, f.dash, f.dj, f.font, f.tiles, G.ended, G.paused, AU.muted, canPause, narrow].join();
    if (key === padState) return; padState = key;
    padHas.d = !!f.dash;
    pad.classList.toggle('idle', G.scene === 'title'); pad.classList.toggle('wire', !f.tiles); pad.classList.toggle('tofu', !f.font);
    KEYS.d.classList.toggle('gone', !f.dash); $('x2').classList.toggle('gone', !f.dj);
    $('again').hidden = !G.ended; $('b-pause').hidden = !(canPause || G.paused); $('b-pause').classList.toggle('paused', G.paused);
    $('b-pause').setAttribute('aria-label', G.paused ? 'Resume' : 'Pause'); $('b-mute').setAttribute('aria-pressed', AU.muted ? 'true' : 'false');
    const hint = $('hint');
    if (G.scene === 'title') hint.innerHTML = 'Tap <b>Uninstall</b> to begin.' + (narrow ? '<br>Turn the phone sideways for a bigger picture.' : '');
    else if (G.ended) hint.textContent = 'time ' + ((G.runTime / 60) | 0) + ':' + String((G.runTime % 60) | 0).padStart(2, '0') + '  ·  retries ' + G.retries;
    else hint.textContent = '';
  }
  cv.addEventListener('pointermove', e => { G.mouse = toDesk(e); });
  cv.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setTouch(); G.mouse = toDesk(e); G.cursor.down = 0.12; });
  cv.addEventListener('click', e => {
    AU.init(); cv.focus();
    const m = toDesk(e); G.mouse = m;
    if (G.paused) { G.paused = false; return; }
    if (G.scene === 'title') {
      if (tap(m, BTN_UN)) startIntro();
      else if (tap(m, BTN_NOT)) { G.guilt++; AU.sfx('click'); G.kick = 2; }
    } else if (G.ended && tap(m, BTN_AGAIN)) restart();
  });
  if (pad) {
    for (const [zone, id] of [['l', 'zl'], ['r', 'zr']]) {
      const el = $(id);
      el.addEventListener('pointerdown', e => padDown(zone, el, e));
      el.addEventListener('pointermove', padMove);
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, padUp);
      for (const t of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
    $('b-mute').addEventListener('click', () => { AU.init(); AU.toggleMute(); });
    $('b-pause').addEventListener('click', () => { AU.init(); if (G.paused) G.paused = false; else if (G.scene === 'run' || (G.scene === 'desktop' && !G.lost)) G.paused = true; });
    $('again').addEventListener('click', () => { AU.init(); if (G.ended) restart(); });
    // sound may only start (or come back after the app was in the background) inside a finished tap
    for (const t of ['pointerup', 'touchend']) addEventListener(t, () => { if (TOUCH) AU.init(); }, { passive: true });
    addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { for (const c in down) down[c] = false; padClear(); if (G.scene === 'run' || (G.scene === 'desktop' && !G.lost)) G.paused = true; } });
    if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
  }

  /* ================================================================ small systems */
  function part(arr, x, y, vx, vy, grav, life, col, sz, kind) { if (arr.length < 500) arr.push({ x, y, vx, vy, g: grav, life, max: life, col, sz: sz || 1, kind: kind || 0 }); }
  function themeCol(s) {
    if (s === G.dsk) return PAPER;
    if (!s.flags.tiles) return '#39e6a0';
    return s.p.x >= LEVEL.acts[1] ? '#9aa7c7' : '#ecd9b4';
  }
  function dust(s, n, spread) {
    const arr = s === G.dsk ? G.dparts : G.parts, p = s.p, col = themeCol(s);
    for (let i = 0; i < n; i++) part(arr, p.x + PW / 2 + rnd(-4, 4), p.y + PH - 1, rnd(-1, 1) * (spread || 30), rnd(-45, -8), 130, rnd(0.2, 0.45), col, s === G.dsk ? 1.5 : 1);
  }
  function burst(arr, x, y, n, sp, cols, life, sz, grav) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * rnd(0.3, 1); part(arr, x, y, Math.cos(a) * v, Math.sin(a) * v, grav == null ? 60 : grav, life * rnd(0.6, 1), cols[(Math.random() * cols.length) | 0], sz || 1); }
  }
  function floatText(text, x, y, col, sc) { G.floats.push({ text, x, y, col, sc: sc || 1, t: 0, life: 1.3 }); }
  function toast(path, note) { G.toasts.unshift({ path, note, t: 0, life: 3 }); if (G.toasts.length > 3) G.toasts.pop(); }
  function setLog(str, hold, hot) { G.log = str; G.logHold = hold || 0; G.logHot = !!hot; }
  function ambientLog(dt, act) {
    if (G.logHold > 0) { G.logHold -= dt; return; }
    G.logT -= dt; if (G.logT > 0) return;
    G.logT = 0.13; const list = AMBIENT[act];
    G.log = 'Removing ' + list[(Math.random() * list.length) | 0].replace('%', String((Math.random() * 40) | 0).padStart(2, '0')); G.logHot = false;
  }
  function tickParts(arr, dt) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const p = arr[i]; p.life -= dt;
      if (p.life <= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }
  function fxDecay(dt) {
    G.shake = Math.max(0, G.shake - dt * 24); G.kick *= Math.pow(0.0001, dt); G.flash = Math.max(0, G.flash - dt * 2.4); G.glitch = Math.max(0, G.glitch - dt * 2.2);
    tickParts(G.parts, dt); tickParts(G.dparts, dt);
    for (let i = G.floats.length - 1; i >= 0; i--) { const f = G.floats[i]; f.t += dt; f.y -= 16 * dt; if (f.t > f.life) G.floats.splice(i, 1); }
    for (let i = G.toasts.length - 1; i >= 0; i--) { const t = G.toasts[i]; t.t += dt; if (t.t > t.life) G.toasts.splice(i, 1); }
    for (let i = G.shards.length - 1; i >= 0; i--) { const s = G.shards[i]; s.life -= dt; s.vy += 240 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt; if (s.life <= 0) G.shards.splice(i, 1); }
  }
  function firework() {
    const x = G.cam.x + (Math.random() < 0.5 ? rnd(14, 92) : rnd(228, 306)), y = rnd(14, 70);
    const pal = [['#ffd84a', '#fff8d6'], ['#ff7a8a', '#ffd0d6'], ['#7ae0ff', '#e0f8ff'], ['#b6f27e', '#f0ffd8']][(Math.random() * 4) | 0];
    burst(G.parts, x, y, 26, 62, pal, 0.95, 1, 46);
  }

  /* ================================================================ scene control */
  function newRun() {
    G.sim = SIM.newState(LEVEL, { wave: -90, waveOn: false });
    G.dsk = null; G.cam.x = 0; G.cam.y = 0; G.view = { x: GX, y: GY, w: 320 };
    for (const k of ['parts', 'dparts', 'toasts', 'floats', 'cracks', 'shards']) G[k].length = 0;
    Object.assign(G, {
      delT: {}, dead: null, hold: 0, retries: 0, deathsHere: 0, runTime: 0, pct: 0, log: '', logHold: 0, logHot: false,
      shake: 0, kick: 0, flash: 0, glitch: 0, hitstop: 0, timeScale: 1, acc: 0, danger: 0, creep: false, alert: 0, prompt: -99, endText: null,
      lastWaveCol: -10, pdVis: false, cd: null, cur: null, lost: null, heroOut: false, ended: false, tip: 0, winClose: 0, winClosed: false,
      pdClosed: false, uninstalled: false, launch: null, paused: false, st: 0, retried: false,
    });
    Object.assign(H, { sx: 1, sy: 1, run: 0, blink: 0, blinkT: 2, face: 1, t: 0, stepT: 0, gy: 144, air: false, moving: false, lean: 0 });
    AU.setDanger(0); AU.setLP(18000);
  }
  function startIntro() {
    if (G.scene !== 'title') return;
    AU.init(); AU.sfx('click'); AU.play('ending');
    G.scene = 'intro'; G.st = 0; G.cursor.down = 0.15; G.pdVis = true; setLog('Preparing to uninstall...', 9);
  }
  function startRun() {
    G.scene = 'run'; G.st = 0; G.sim.waveOn = true; G.sim.waveMul = waveBase(); G.sim.p.face = 1; G.creep = false; G.prompt = G.t; jumpQ = dashQ = false;
    G.lastWaveCol = Math.floor(G.sim.wave / TILE); AU.play('escape');
  }
  function restart() { AU.stop(); newRun(); G.scene = 'title'; startIntro(); }

  const NOINP = { l: 0, r: 0, jump: 0, jumpP: 0, dashP: 0 };
  let REC = null, recStep = 0, recPrev = 0;
  function recInput() {
    const a = REC[recStep >> 1] !== undefined ? REC[recStep >> 1] : 2, first = (recStep & 1) === 0;
    const inp = { l: a & 1, r: a & 2, jump: a & 4, jumpP: first && (a & 4) && !(recPrev & 4), dashP: first && (a & 8) && !(recPrev & 8) };
    if (!first) recPrev = a; recStep++; return inp;
  }
  function stepSim(s, dt, live) {
    G.acc += dt * G.timeScale;
    let n = 0; const scene = G.scene;
    while (G.acc >= SIM.STEP) {
      G.acc -= SIM.STEP;
      if (++n > 14) { G.acc = 0; break; }
      let inp = NOINP;
      if (live) {
        if (G.replay && s === G.sim) inp = recInput();
        else { inp = { l: held('l'), r: held('r'), jump: held('j'), jumpP: jumpQ, dashP: dashQ }; jumpQ = dashQ = false; }
      }
      SIM.step(s, inp);
      if (s.ev.length) { const evs = s.ev.splice(0); for (const e of evs) onEvent(s, e); }
      if (s.p.dead || G.scene !== scene) break;
    }
  }
  function onEvent(s, e) {
    const i = e.indexOf(':'), name = i < 0 ? e : e.slice(0, i), arg = i < 0 ? '' : e.slice(i + 1), p = s.p;
    switch (name) {
      case 'jump': AU.sfx('jump'); H.sx = 0.72; H.sy = 1.32; dust(s, 4, 26); break;
      case 'dj': AU.sfx('dj'); H.sx = 0.78; H.sy = 1.26; burst(G.parts, p.x + PW / 2, p.y + PH, 9, 46, ['#ffd84a', '#fff8d6'], 0.3, 1, 0); break;
      case 'dash': AU.sfx('dash'); G.shake = Math.max(G.shake, 2); H.sx = 1.35; H.sy = 0.75; break;
      case 'land': { const v = +arg; if (v > 110) { AU.sfx('land', v); H.sx = 1 + Math.min(0.4, v / 800); H.sy = 1 - Math.min(0.32, v / 950); dust(s, 3 + ((v / 90) | 0), 44); } break; }
      case 'crumble': AU.sfx('crumble'); break;
      case 'cp': AU.sfx('cp'); floatText('AUTOSAVED', p.x - 12, p.y - 16, '#ffd84a'); G.deathsHere = 0; s.waveMul = waveBase(); burst(G.parts, p.x + 5, p.y - 4, 12, 50, ['#ffd84a', '#fff8d6'], 0.5, 1, 30); break;
      case 'del': onDelete(s, arg); break;
      case 'die': onDie(s, arg); break;
      case 'bump': onBump(s); break;
      case 'breakout': onBreakout(s); break;
    }
  }
  function onDelete(s, name) {
    const d = DEL[name], p = s.p;
    G.delT[name] = G.t; toast(d[0], d[1]); setLog('Removing ' + d[0], 1.1, true); AU.sfx('del'); G.glitch = Math.max(G.glitch, 0.45);
    if (name === 'sky') AU.play('escape2', true);
    if (name === 'dash') floatText('-DASH', p.x - 6, p.y - 14, '#ff4d5e');
    if (name === 'dj') floatText('-DOUBLE JUMP', p.x - 20, p.y - 14, '#ff4d5e');
    if (name === 'grav') floatText('GRAVITY = ?', p.x - 16, p.y - 14, '#3df0ff');
    if (name === 'tiles') G.shake = 4;
    if (name === 'music') { AU.sfx('tape'); AU.play('ghost'); }
    if (name === 'nme') {
      for (const en of LEVEL.enemies) { const ex = SIM.enemyX(en, s.brainT); if (Math.abs(ex - p.x) < 340) burst(G.parts, ex + 6, en.y + 6, 12, 70, ['#e5484d', '#7d8394', '#fff'], 0.5, 2, 120); }
      AU.sfx('pop');
    }
  }
  function onDie(s, cause) {
    const p = s.p;
    G.dead = { t: 0, cause }; G.retries++; G.deathsHere++; G.shake = 7; G.glitch = 1; AU.sfx('die'); AU.setLP(420); AU.setDanger(0);
    for (let i = 0; i < 34; i++) part(G.parts, p.x + rnd(0, PW), p.y + rnd(-6, PH), rnd(-190, -30), rnd(-80, 40), 90, rnd(0.3, 0.8), ['#fff3dc', '#ff7a1a', '#ffd84a', '#2a1830'][(Math.random() * 4) | 0], 2);
    setLog('Removing /saves/wick.sav', 2, true);
  }
  function doRespawn() {
    const s = G.sim; SIM.respawn(s);
    s.waveMul = clamp(1 - 0.07 * Math.max(0, G.deathsHere - 2), 0.65, 1) * waveBase();
    s.waveOn = false; G.hold = 0.5; G.dead = null; G.flash = 0.6; G.glitch = 0.5; G.parts.length = 0; G.cracks.length = 0; G.floats.length = 0;
    H.gy = s.p.y + PH; camUpdate(s, 0, true); G.lastWaveCol = Math.floor(s.wave / TILE); AU.setLP(18000);
    setLog('wick.sav is in use. Retrying (' + G.retries + ')', 1.8, true); jumpQ = dashQ = false;
  }
  function onBump(s) {
    const n = s.bumps, hy = GY + (s.p.y + PH / 2 - G.cam.y);
    G.shake = 5 + n * 2; G.kick = 4 + n * 2; AU.sfx('bump', n); G.flash = Math.max(G.flash, 0.25);
    for (let i = 0; i < 3 + n; i++) {
      const pts = [[GX + 320, hy + rnd(-6, 6)]]; let a = Math.PI + rnd(-1.1, 1.1), len = 10 + n * 12;
      for (let k = 0; k < 5; k++) { const q = pts[pts.length - 1]; a += rnd(-0.6, 0.6); pts.push([q[0] + Math.cos(a) * len * rnd(0.5, 1), q[1] + Math.sin(a) * len * rnd(0.5, 1)]); }
      G.cracks.push(pts);
    }
    if (n === 1) setLog('Removing /saves/wick.sav', 9, true);
  }
  function onBreakout(s) {
    const hy = GY + (s.p.y - G.cam.y);
    G.launch = { x: GX + 322, y: hy };
    G.scene = 'desktop'; G.st = 0; G.heroOut = true; s.waveOn = false;
    G.hitstop = 0.16; G.flash = 1; G.shake = 10; G.timeScale = 0.3; G.pct = 98; G.dead = null;
    AU.sfx('shatter'); AU.play('triumph'); AU.setDanger(0); AU.setLP(18000);
    for (let i = 0; i < 46; i++) G.shards.push({ x: GX + 320 + rnd(-4, 4), y: hy + rnd(-40, 40), vx: rnd(-40, 230), vy: rnd(-200, 80), rot: rnd(0, 6), vr: rnd(-9, 9), sz: rnd(2, 8), life: rnd(0.7, 1.6), col: Math.random() < 0.5 ? '#ffffff' : (Math.random() < 0.5 ? '#3df0ff' : '#ff3df0') });
    deskStart(false);
  }
  function deskStart(retry) {
    const L = G.launch;
    G.dsk = SIM.newState(DESK, { x: L.x, y: L.y, vx: 165, vy: -235, waveOn: false, flags: { dash: 0, dj: 0 } });
    G.cd = { vis: false, t: 0, pressed: null, closing: 0 }; G.cur = { u: 0, stun: 0 }; G.lost = null; G.acc = 0;
    Object.assign(H, { sx: 0.8, sy: 1.25, gy: FLOOR });
    if (retry) { G.st = 1.25; G.timeScale = 1; G.retried = true; AU.play('triumph'); setLog('wick.sav is in use. Retrying (' + G.retries + ')', 2, true); }
  }
  function onSaved() {
    G.scene = 'saved'; G.st = 0; G.hitstop = 0.28; G.flash = 0.55; G.shake = 5; G.cd.pressed = 'keep'; G.timeScale = 1;
    AU.stop(); AU.sfx('win');
    burst(G.dparts, BTN_KEEP.x + BTN_KEEP.w / 2, BTN_KEEP.y + BTN_KEEP.h / 2, 46, 150, [GREEN, AMBER, PAPER, '#ffd84a'], 1.1, 2.4, 160);
    setLog('Kept /saves/wick.sav', 99, false);
  }
  function onLost() {
    const p = G.dsk.p;
    G.lost = { t: 0 }; G.cd.pressed = 'del'; G.cursor.down = 0.2; G.retries++; G.shake = 6; G.glitch = 1;
    AU.stop(); AU.sfx('click'); AU.sfx('lose');
    for (let i = 0; i < 40; i++) part(G.dparts, p.x + rnd(0, PW), p.y + rnd(-6, PH), rnd(-60, 60), rnd(-110, 10), 160, rnd(0.5, 1.3), ['#fff3dc', '#ff7a1a', '#ffd84a', '#2a1830'][(Math.random() * 4) | 0], 2);
    setLog('Removing /saves/wick.sav', 9, true);
  }

  /* ================================================================ per-scene update */
  function heroAnim(s, dt) {
    const p = s.p; H.t += dt; H.face = p.face;
    H.sx += (1 - H.sx) * Math.min(1, dt * 13); H.sy += (1 - H.sy) * Math.min(1, dt * 13);
    H.air = !p.ground; H.lean = clamp(-p.vx / 55, -2, 2);
    H.moving = p.ground && Math.abs(p.vx) > 18;
    if (H.moving) {
      H.run = (H.run + dt * Math.abs(p.vx) / 24) % 1; H.stepT -= dt;
      if (H.stepT <= 0) { H.stepT = 0.15; AU.sfx('step'); dust(s, 1, 14); }
    }
    if (p.ground) H.gy = p.y + PH;
    H.blinkT -= dt; if (H.blinkT < 0) { H.blinkT = rnd(1.6, 4.5); H.blink = 0.12; } H.blink -= dt;
    if (p.dashT > 0) part(s === G.dsk ? G.dparts : G.parts, p.x + PW / 2, p.y + PH, 0, 0, 0, 0.2, '#fff3dc', 1, 1);
    if (!s.flags.grav && Math.random() < dt * 14) part(G.parts, p.x + rnd(0, PW), p.y + PH, rnd(-6, 6), rnd(-26, -8), -10, rnd(0.5, 1), '#3df0ff', 1);
  }
  function camUpdate(s, dt, snap) {
    const p = s.p, L = s.L;
    const tx = clamp(p.x + PW / 2 - 147, 0, L.W * TILE - 320);
    let base = p.y + PH > H.gy ? p.y + PH : H.gy;
    let ty = base - 148;
    if (p.y - ty < 30) ty = p.y - 30;
    ty = clamp(ty, 0, L.H * TILE - 180);
    if (snap) { G.cam.x = tx; G.cam.y = ty; return; }
    G.cam.x += (tx - G.cam.x) * Math.min(1, dt * 10); G.cam.y += (ty - G.cam.y) * Math.min(1, dt * 5);
  }
  function waveFx(s) {
    const col = Math.floor(s.wave / TILE), L = s.L;
    if (col - G.lastWaveCol > 40) G.lastWaveCol = col - 1;
    while (G.lastWaveCol < col) {
      const tx = ++G.lastWaveCol; if (tx < 0 || tx >= L.W) continue;
      const c = !s.flags.tiles ? '#39e6a0' : tx * TILE >= L.acts[1] ? '#56628a' : (Math.random() < 0.4 ? '#63cf4c' : '#7a4930');
      for (let ty = 0; ty < L.H; ty++) if (L.tiles[ty * L.W + tx] && Math.random() < 0.55) part(G.parts, tx * TILE + rnd(4, 12), ty * TILE + rnd(2, 14), rnd(-110, -20), rnd(-70, 20), 260, rnd(0.25, 0.6), c, 2);
    }
    if (s.wave > G.cam.x - 6) for (let i = 0; i < 2; i++) part(G.parts, s.wave + 2, G.cam.y + rnd(0, 180), rnd(20, 110), rnd(-20, 20), 0, rnd(0.1, 0.3), Math.random() < 0.5 ? '#ffffff' : '#3df0ff', 1);
  }

  function uTitle(dt) {
    stepSim(G.sim, dt, false); heroAnim(G.sim, dt);
    G.fwT -= dt; if (G.fwT <= 0) { G.fwT = rnd(0.45, 1.2); firework(); }
  }
  function uIntro(dt) {
    const a = G.st; G.st += dt; const b = G.st, at = x => a < x && b >= x, s = G.sim;
    stepSim(s, dt, false); heroAnim(s, dt);
    if (b < 2.3) { G.fwT -= dt; if (G.fwT <= 0) { G.fwT = rnd(0.45, 1.2); firework(); } }
    if (at(2.3)) { AU.stop(); AU.sfx('tape'); setLog('Removing /music/ending_theme.xm', 0.75, true); G.glitch = 0.4; }
    if (at(3.1)) { G.endText = { t0: G.t }; AU.sfx('del'); setLog('Removing /text/the_end.txt', 1.2, true); G.glitch = 0.5; }
    if (at(3.7)) { AU.sfx('spin'); s.wave = -18; G.creep = true; }
    if (G.creep) s.wave += 13 * dt;
    if (at(4.15)) { s.p.face = -1; G.alert = G.t; AU.sfx('alarm'); H.sy = 1.35; H.sx = 0.75; }
    if (b >= 4.75) startRun();
  }
  function uRun(dt) {
    const s = G.sim;
    if (G.dead) {
      G.dead.t += dt; s.wave += 560 * dt; waveFx(s);
      if (G.dead.t > 1.05) doRespawn();
      return;
    }
    G.st += dt; G.runTime += dt;
    if (G.hold > 0) { G.hold -= dt; if (G.hold <= 0) s.waveOn = true; }
    stepSim(s, dt, true);
    if (G.scene !== 'run') return;
    heroAnim(s, dt); camUpdate(s, dt);
    const d = s.p.x - s.wave, danger = G.dead ? 0 : clamp(1 - (d - 25) / 125, 0, 1);
    G.danger = danger; AU.setDanger(danger);
    if (Math.random() < dt * (1.5 + 30 * danger)) AU.sfx('tick');
    G.pct = clamp(s.wave / (LEVEL.W * TILE) * 97, 0, 97);
    ambientLog(dt, SIM.actAt(LEVEL, s.p.x));
    waveFx(s);
  }
  const CP = { A: { x: PD.x + PD.w + 5, y: PD.y + 17 }, P1: { x: 452, y: 178 }, K: { x: BTN_KEEP.x + 40, y: BTN_KEEP.y + 10 }, D: { x: BTN_DEL.x + 44, y: BTN_DEL.y + 10 } };
  function curPath(u) {
    const seg = (a, b, t) => ({ x: lerp(a.x, b.x, ease(t)), y: lerp(a.y, b.y, ease(t)) });
    const jx = Math.sin(G.t * 7) * 0.8, jy = Math.cos(G.t * 5.3) * 0.8;
    if (u < 0.28) return seg(CP.A, CP.P1, u / 0.28);
    if (u < 0.4) return { x: CP.P1.x + jx, y: CP.P1.y + jy };
    if (u < 0.54) return seg(CP.P1, CP.K, (u - 0.4) / 0.14);
    if (u < 0.66) return { x: CP.K.x + jx * 2, y: CP.K.y + jy };
    if (u < 0.8) return seg(CP.K, CP.D, (u - 0.66) / 0.14);
    const k = 1 - (u - 0.8) / 0.2; return { x: CP.D.x + jx * k, y: CP.D.y + jy * k };
  }
  const VIEW_FULL = { x: 0, y: 0, w: DW }, VIEW_ACT = { x: 262, y: 131, w: 476 };
  function viewTo(t, dt, rate) { const k = Math.min(1, dt * rate), v = G.view; v.x += (t.x - v.x) * k; v.y += (t.y - v.y) * k; v.w += (t.w - v.w) * k; }
  function heroHits(r) { const p = G.dsk.p; return p.x + PW > r.x && p.x < r.x + r.w && p.y + PH > r.y && p.y - 6 < r.y + r.h; }
  function uDesktop(dt) {
    const s = G.sim, d = G.dsk;
    G.st += dt;
    if (!G.retried && G.st < 1.6) { const z = ease(clamp(G.st / 1.6, 0, 1)); G.view.w = lerp(320, DW, z); G.view.x = lerp(GX, 0, z); G.view.y = lerp(GY, 0, z); }
    else viewTo(G.retried || G.st > 2.4 ? VIEW_ACT : VIEW_FULL, dt, 2.6);
    if (!G.lost) G.timeScale = lerp(0.3, 1, clamp((G.st - 0.25) / 1.0, 0, 1));
    if (s.wave < G.cam.x + 420) s.wave += 380 * dt;
    if (G.lost) {
      G.lost.t += dt;
      if (G.lost.t > 2.6) deskStart(true);
      return;
    }
    G.runTime += dt;
    stepSim(d, dt, true); heroAnim(d, dt);
    if (!G.cd.vis && G.st > 1.5) { G.cd.vis = true; G.cd.t = 0; AU.sfx('ding'); setLog('Waiting: delete saved games?', 99, true); }
    if (G.cd.vis) G.cd.t += dt;
    if (G.st > 2.7) { if (G.cur.stun > 0) G.cur.stun -= dt; else G.cur.u += dt / 13.5; }
    const c = G.cursor;
    if (G.cur.stun <= 0 && Math.abs(d.p.x + PW / 2 - (c.x + 3)) < 10 && Math.abs(d.p.y + 3 - (c.y + 5)) < 13 && G.st > 2.7) { // bonk the cursor
      G.cur.stun = 1; G.cur.u = Math.max(0, G.cur.u - 0.16); AU.sfx('bonk'); G.shake = 3; d.p.vy = Math.min(d.p.vy, -120);
      burst(G.dparts, c.x + 3, c.y + 5, 14, 90, ['#ffffff', AMBER], 0.5, 2, 100);
    }
    if (G.cd.vis && G.cd.t > 0.2 && heroHits(BTN_KEEP)) { onSaved(); return; }
    if (Q.get('win') && G.st > +Q.get('win')) { d.p.x = BTN_KEEP.x + 30; d.p.y = BTN_KEEP.y + 4; }
    if (G.cur.u >= 1) onLost();
  }
  function uSaved(dt) {
    const a = G.st; G.st += dt; const b = G.st, at = x => a < x && b >= x, d = G.dsk, s = G.sim;
    stepSim(d, dt, true); heroAnim(d, dt);
    viewTo(b > 6.6 ? VIEW_FULL : VIEW_ACT, dt, b > 6.6 ? 1.6 : 2.6);
    if (s.wave < G.cam.x + 420) s.wave += 380 * dt;
    if (at(1.4)) AU.play('reprise');
    if (at(2.0)) { G.pct = 100; setLog('Done. 1 file kept: wick.sav', 99, false); AU.sfx('ding'); }
    if (at(2.8)) { G.winClose = 0.001; AU.sfx('pop'); }
    if (G.winClose > 0 && !G.winClosed) { G.winClose += dt / 0.22; if (G.winClose >= 1) { G.winClosed = true; G.uninstalled = true; burst(G.dparts, 20, 100, 14, 60, [PAPER, AMBER], 0.5, 2, 80); } }
    if (at(3.6)) { G.cd.closing = 0.001; AU.sfx('pop'); }
    if (G.cd.closing > 0) G.cd.closing += dt;
    if (at(4.4)) { G.pdClosed = true; AU.sfx('pop'); }
    if (b > 5.2) {
      const c = G.cursor, near = Math.hypot(c.x - (d.p.x + 16), c.y - (d.p.y - 16)) < 26;
      G.tip = near ? Math.min(1, G.tip + dt * 2) : Math.max(0, G.tip - dt * 3);
      G.heartCD -= dt;
      if (G.heartCD <= 0 && Math.abs(d.p.x + PW / 2 - (c.x + 3)) < 10 && Math.abs(d.p.y + 3 - (c.y + 5)) < 13) {
        G.heartCD = 1.2; AU.sfx('heart'); for (let i = 0; i < 3; i++) part(G.dparts, c.x + rnd(-6, 8), c.y - 4, rnd(-14, 14), rnd(-50, -24), -10, rnd(0.8, 1.3), '#ff6b8b', 1.5, 2);
      }
    }
    if (b > 8) G.ended = true;
  }
  function cursorUpdate(dt) {
    const c = G.cursor; c.down = Math.max(0, c.down - dt);
    let tx = c.x, ty = c.y, rate = 3;
    if (G.scene === 'title') { if (G.mouse) { c.x = G.mouse.x; c.y = G.mouse.y; } return; }
    if (G.scene === 'intro' || G.scene === 'run') {
      const big = G.scene === 'intro' && G.st < 3.5;
      if (G.scene === 'intro' && G.st < 0.5) return;
      tx = big ? TD.x + TD.w - 22 : CP.A.x; ty = (big ? TD.y + TD.h - 12 : CP.A.y) + Math.sin(G.t * 1.3) * 0.7;
    } else if (G.scene === 'desktop') {
      const q = curPath(G.cur.u); tx = q.x; ty = q.y; rate = 12;
      if (G.cur.stun > 0) { c.spin += dt * 16; ty -= 10 * G.cur.stun; rate = 6; } else c.spin *= Math.pow(0.001, dt);
      if (G.lost) { tx = c.x; ty = c.y; }
    } else if (G.scene === 'saved') {
      c.spin *= Math.pow(0.001, dt);
      if (G.st < 5.2) { tx = CP.K.x - 62; ty = CP.K.y - 34 + Math.sin(G.t * 1.3); rate = 2.5; }
      else { const p = G.dsk.p; tx = p.x + 18; ty = p.y - 20 + Math.sin(G.t * 1.6) * 1.5; rate = 1.9; }
    }
    c.x += (tx - c.x) * Math.min(1, dt * rate); c.y += (ty - c.y) * Math.min(1, dt * rate);
  }
  function update(dt) {
    G.t += dt; pollPad(); AU.tick();
    if (G.paused) return;
    if (G.hitstop > 0) { G.hitstop -= dt; return; }
    switch (G.scene) {
      case 'title': uTitle(dt); break;
      case 'intro': uIntro(dt); break;
      case 'run': uRun(dt); break;
      case 'desktop': uDesktop(dt); break;
      case 'saved': uSaved(dt); break;
    }
    fxDecay(dt); cursorUpdate(dt);
  }

  /* ================================================================ the old game (320x180) */
  function drawFalling(str, x, y, sc, col, fall, delay) {
    for (let i = 0; i < str.length; i++) {
      if (str[i] === ' ') continue;
      let yy = y, a = 1;
      if (fall >= 0) { const tt = fall - delay - i * 0.035; if (tt > 0) { yy += 280 * tt * tt; a = clamp(1 - tt / 0.8, 0, 1); } }
      if (a <= 0) continue;
      g.globalAlpha = a;
      GFX.text(g, str[i], x + i * 4 * sc + sc / 2, Math.round(yy) + sc / 2, '#170e2e', sc);
      GFX.text(g, str[i], x + i * 4 * sc, Math.round(yy), col, sc);
    }
    g.globalAlpha = 1;
  }
  function drawWave(wx) {
    if (wx < -3) return;
    const x0 = Math.min(321, Math.floor(wx));
    for (let i = 0; i < 22; i++) { // the shredder
      const x = x0 - 22 + i; if (x < 0 || x >= 320) continue;
      const k = 1 - i / 22;
      g.drawImage(gb, x, 0, 1, 180, x, Math.round((Math.random() - 0.5) * 34 * k * k * FX), 1, 180);
      if (Math.random() < k * 0.75) { g.fillStyle = k > 0.5 ? '#05050b' : 'rgba(5,5,11,0.55)'; g.fillRect(x, 0, 1, 180); }
    }
    if (x0 - 22 > 0) {
      g.fillStyle = '#05050b'; g.fillRect(0, 0, x0 - 22, 180);
      for (let i = 0; i < 26; i++) { g.fillStyle = Math.random() < 0.5 ? '#12121f' : '#1b1030'; g.fillRect((Math.random() * (x0 - 22)) | 0, (Math.random() * 180) | 0, 1 + ((Math.random() * 5) | 0), 1); }
    }
    if (x0 < 320) {
      for (let y = 0; y < 180;) {
        const h = 3 + ((Math.random() * 15) | 0), o = ((Math.random() * 3) | 0) - 1;
        g.fillStyle = '#ff3df0'; g.fillRect(x0 + o - 1, y, 1, h); g.fillStyle = '#3df0ff'; g.fillRect(x0 + o + 1, y, 1, h); g.fillStyle = '#ffffff'; g.fillRect(x0 + o, y, 1, h);
        y += h;
      }
      const gr = g.createLinearGradient(x0, 0, x0 + 30, 0); gr.addColorStop(0, 'rgba(255,255,255,0.26)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x0 + 2, 0, 30, 180);
    }
  }
  function renderWorld(s) {
    const L = s.L, f = s.flags, p = s.p, cx0 = Math.floor(G.cam.x), cy0 = Math.floor(G.cam.y);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, 320, 180);
    const b2 = L.acts[1] - cx0, b3 = L.acts[2] - cx0, up = 44 - cy0;
    const layer = (name, img, miss, ox, oy, tile) => {
      let src = img;
      if (!f[name]) { const dl = G.t - (G.delT[name] || -9); if (dl > 0.26) return; src = dl > 0.1 || (((dl * 40) | 0) & 1) ? miss : img; }
      if (!tile) { g.drawImage(src, 0, oy); return; }
      const w = src.width; for (let x = -(((ox % w) + w) % w); x < 320; x += w) g.drawImage(src, Math.floor(x), Math.round(oy));
    };
    if (b2 > 0) { // act 1: the shipped game, in full colour
      g.save(); g.beginPath(); g.rect(0, 0, Math.min(320, b2), 180); g.clip();
      layer('sky', GFX.sky, GFX.skyX, 0, 0, false);
      layer('clouds', GFX.clouds, GFX.cloudsX, cx0 * 0.04 + G.t * 3, 4, true);
      layer('mountains', GFX.mountains, GFX.mountainsX, cx0 * 0.12, up * 0.14, true);
      layer('hills', GFX.hills, GFX.hillsX, cx0 * 0.3, up * 0.3, true);
      g.restore();
    }
    if (b2 < 320 && b3 > 0) { // act 2: developer grid
      const xa = Math.max(0, b2), xb = Math.min(320, b3);
      g.save(); g.beginPath(); g.rect(xa, 0, xb - xa, 180); g.clip();
      g.fillStyle = '#0d1220'; g.fillRect(xa, 0, xb - xa, 180);
      const ox = Math.floor(cx0 * 0.5), oy = Math.floor(cy0 * 0.5);
      g.fillStyle = '#161d30';
      for (let x = -(ox % 16); x < 320; x += 16) g.fillRect(x, 0, 1, 180);
      for (let y = -(oy % 16); y < 180; y += 16) g.fillRect(0, y, 320, 1);
      g.fillStyle = '#222c49';
      for (let x = -(ox % 64); x < 320; x += 64) g.fillRect(x, 0, 1, 180);
      for (let y = -(oy % 64); y < 180; y += 64) g.fillRect(0, y, 320, 1);
      g.restore();
      if (b2 > 0 && b2 < 320) { g.fillStyle = '#ffb347'; for (let y = (cy0 % 8 ? 0 : 0); y < 180; y += 8) g.fillRect(b2, y, 1, 4); }
    }
    if (b3 < 320) { // act 3: raw memory
      const xa = Math.max(0, b3);
      g.save(); g.beginPath(); g.rect(xa, 0, 320 - xa, 180); g.clip();
      g.fillStyle = '#020506'; g.fillRect(xa, 0, 320 - xa, 180);
      const src = f.font ? GFX.hex : GFX.hexTofu, ox = Math.floor(cx0 * 0.25) % 320, oy = Math.floor(G.t * 5 + cy0 * 0.25) % 240;
      for (let x = -ox; x < 320; x += 320) for (let y = -oy; y < 180; y += 240) g.drawImage(src, x, y);
      g.restore();
    }
    const tofu = !f.font;

    for (const d of L.decos) if (d.kind === 'tower') { // the Great Lantern: what the whole game was about
      const X = d.x - cx0, Y = d.y - 96 - cy0; if (X > 330 || X < -60) continue;
      g.drawImage(GFX.tower, X, Y); GFX.flame(g, X + 24, Y + 27, G.t, 0, true);
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(X + 24, Y + 21, 1, X + 24, Y + 21, 42); gr.addColorStop(0, 'rgba(255,190,90,0.42)'); gr.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = gr; g.fillRect(X - 20, Y - 22, 90, 90); g.globalCompositeOperation = 'source-over';
    }

    // ---- tiles
    const sol = (tx, ty) => tx < 0 || tx >= L.W || ty >= L.H || (ty >= 0 && L.tiles[ty * L.W + tx] === T.SOLID);
    const tx0 = Math.max(0, cx0 >> 4), tx1 = Math.min(L.W - 1, (cx0 + 320) >> 4), ty0 = Math.max(0, cy0 >> 4), ty1 = Math.min(L.H - 1, (cy0 + 180) >> 4);
    const missT = !f.tiles && G.t - (G.delT.tiles || -9) < 0.2;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const tt = L.tiles[ty * L.W + tx]; if (!tt) continue;
      let X = tx * 16 - cx0, Y = ty * 16 - cy0;
      if (tt === T.CRUMBLE) { const t0 = s.crumble[tx + ty * 4096]; if (t0 !== undefined) { if (s.t - t0 >= K.CRUMBLE_T) continue; X += ((Math.random() * 3) | 0) - 1; Y += (Math.random() * 2) | 0; } }
      if (missT) { g.drawImage(GFX.checker, X, Y); continue; }
      if (!f.tiles) { // nothing left but collision
        if (tt === T.SOLID) {
          g.drawImage(GFX.hatch, X, Y); g.fillStyle = '#39e6a0';
          if (!sol(tx, ty - 1)) g.fillRect(X, Y, 16, 1); if (!sol(tx, ty + 1)) g.fillRect(X, Y + 15, 16, 1);
          if (!sol(tx - 1, ty)) g.fillRect(X, Y, 1, 16); if (!sol(tx + 1, ty)) g.fillRect(X + 15, Y, 1, 16);
        } else if (tt === T.ONEWAY) { g.fillStyle = '#ffd84a'; g.fillRect(X, Y, 16, 1); g.fillRect(X + 3, Y + 1, 1, 2); g.fillRect(X + 11, Y + 1, 1, 2); }
        else if (tt === T.CRUMBLE) { g.fillStyle = '#3df0ff'; for (let i = 0; i < 16; i += 4) { g.fillRect(X + i, Y, 2, 1); g.fillRect(X + i + 2, Y + 15, 2, 1); g.fillRect(X, Y + i + 2, 1, 2); g.fillRect(X + 15, Y + i, 1, 2); } }
        else g.drawImage(GFX.spikeWire, X, Y);
      } else if (tx * 16 >= L.acts[1]) {
        if (tt === T.SOLID) { g.drawImage(GFX.dev, X, Y); if (!sol(tx, ty - 1)) g.drawImage(GFX.devTop, X, Y); }
        else if (tt === T.ONEWAY) g.drawImage(GFX.devPlat, X, Y);
        else if (tt === T.CRUMBLE) g.drawImage(GFX.devCrumble, X, Y);
        else g.drawImage(GFX.spike, X, Y);
      } else {
        if (tt === T.SOLID) {
          const top = !sol(tx, ty - 1), v = (GFX.hash(tx, ty) * 4) | 0;
          g.drawImage(!top && sol(tx, ty - 2) ? GFX.deep[v] : GFX.dirt[v], X, Y);
          if (!sol(tx - 1, ty)) { g.fillStyle = 'rgba(0,0,0,0.24)'; g.fillRect(X, Y, 2, 16); }
          if (!sol(tx + 1, ty)) { g.fillStyle = 'rgba(255,220,160,0.16)'; g.fillRect(X + 14, Y, 2, 16); }
          if (top) {
            g.drawImage(GFX.cap[v], X, Y - 2);
            g.fillStyle = '#63cf4c'; if (!sol(tx - 1, ty)) g.fillRect(X - 1, Y, 1, 3); if (!sol(tx + 1, ty)) g.fillRect(X + 16, Y, 1, 3);
            const h = GFX.hash(tx, 77);
            if (h < 0.2) { const fx = X + 3 + ((h * 50) | 0); g.fillStyle = '#2e8544'; g.fillRect(fx, Y - 4, 1, 3); g.fillStyle = ['#ff6b8b', '#ffd84a', '#ffffff', '#9ad1ff'][(h * 20) | 0]; g.fillRect(fx - 1, Y - 5, 3, 1); g.fillRect(fx, Y - 6, 1, 3); }
          }
        } else if (tt === T.ONEWAY) g.drawImage(GFX.wood, X, Y);
        else if (tt === T.CRUMBLE) g.drawImage(GFX.plank, X, Y);
        else g.drawImage(GFX.spike, X, Y);
      }
    }
    for (const m of L.movers) {
      const q = SIM.moverPos(m, s.t), X = Math.round(q.x - cx0), Y = Math.round(q.y - cy0); if (X > 330 || X + m.w < -10) continue;
      if (!f.tiles) { g.fillStyle = '#ffd84a'; g.fillRect(X, Y, m.w, 1); g.fillRect(X, Y, 1, 4); g.fillRect(X + m.w - 1, Y, 1, 4); for (let i = 4; i < m.w - 2; i += 6) g.fillRect(X + i, Y + 2, 2, 1); }
      else for (let i = 0; i < m.w; i += 16) { const w = Math.min(16, m.w - i); g.drawImage(GFX.devPlat, 0, 0, w, 5, X + i, Y, w, 5); }
    }
    for (const sg of L.signs) { const X = sg.x - cx0; if (X > -60 && X < 380) GFX.signpost(g, X, sg.y - cy0, sg.text, tofu); }
    for (const lb of L.labels) { const X = lb.x - cx0; if (X > -120 && X < 330) { GFX.text(g, lb.text, X, lb.y - cy0, f.tiles ? '#ffb347' : '#39e6a0', 1, tofu); g.fillRect(X, lb.y - cy0 + 7, GFX.textW(lb.text), 1); } }
    for (let i = 0; i < L.cps.length; i++) { const c = L.cps[i], X = c.x + 5 - cx0; if (X > -10 && X < 330) GFX.lantern(g, X, c.y + PH - cy0, s.cpi >= i); }
    if (f.nme) {
      const et = f.brain ? s.t : s.brainT;
      for (const en of L.enemies) {
        const ex = SIM.enemyX(en, et) - cx0; if (ex < -16 || ex > 330) continue;
        GFX.enemy(g, ex, en.y - cy0, G.t, !f.brain);
        if (!f.brain) GFX.text(g, '?', Math.round(ex) + 4, en.y - cy0 - 8 + Math.round(Math.sin(G.t * 6 + ex) * 1), '#ffffff', 1, tofu);
      }
    }

    // ---- particles, hero
    for (const q of G.parts) {
      g.globalAlpha = clamp(q.life / q.max * 1.6, 0, 1);
      if (q.kind === 1) { g.globalAlpha *= 0.5; g.fillStyle = q.col; g.fillRect(Math.round(q.x - cx0) - 4, Math.round(q.y - cy0) - 11, 8, 9); }
      else { g.fillStyle = q.col; g.fillRect(Math.round(q.x - cx0), Math.round(q.y - cy0), q.sz, q.sz); }
    }
    g.globalAlpha = 1;
    if (!G.heroOut && !(G.dead && G.dead.t > 0.04)) {
      const hx = p.x + PW / 2 - cx0, hy = p.y + PH - cy0, dark = !f.sky;
      GFX.wick(g, hx, hy, heroOpts());
      if (G.alert && G.t - G.alert < 0.8) GFX.text(g, '!', Math.round(hx) - 2, Math.round(hy) - 34, '#ffffff', 2);
      g.globalCompositeOperation = 'lighter';
      const R = dark ? 50 : 24, gr = g.createRadialGradient(hx, hy - 15, 1, hx, hy - 15, R);
      gr.addColorStop(0, dark ? 'rgba(255,170,70,0.34)' : 'rgba(255,190,90,0.26)'); gr.addColorStop(1, 'rgba(255,170,70,0)');
      g.fillStyle = gr; g.fillRect(hx - R, hy - 15 - R, R * 2, R * 2); g.globalCompositeOperation = 'source-over';
    }
    for (const fl of G.floats) { g.globalAlpha = clamp((fl.life - fl.t) / 0.4, 0, 1); GFX.text(g, fl.text, Math.round(fl.x - cx0) + 1, Math.round(fl.y - cy0) + 1, '#05050b', fl.sc, tofu); GFX.text(g, fl.text, Math.round(fl.x - cx0), Math.round(fl.y - cy0), fl.col, fl.sc, tofu); }
    g.globalAlpha = 1;

    if (G.scene === 'title' || G.scene === 'intro') {
      const fall = G.endText ? G.t - G.endText.t0 : -1;
      drawFalling('THE END', 106, 8, 4, '#fff3dc', fall, 0);
      drawFalling('THANK YOU FOR PLAYING', 119, 31, 1, '#ffdc86', fall, 0.22);
    }
    if (G.scene === 'run' && !G.replay) {
      const pt = G.t - G.prompt;
      if (pt < 2.8) {
        const on = ((pt * 7) | 0) & 1, x = 116 + (((pt * 10) | 0) % 3) * 2;
        GFX.text(g, 'RUN!', 131, 53, '#170e2e', 4); GFX.text(g, 'RUN!', 129, 51, on ? '#ffffff' : '#ffd84a', 4);
        GFX.text(g, '>>>', x + 78, 76, '#ffffff', 2);
      }
      if (pt < 9) {
        const str = TOUCH ? 'MOVE < >     JUMP (X2)     DASH' : 'MOVE < >     JUMP SPACE (X2)     DASH SHIFT', w = GFX.textW(str);
        g.globalAlpha = clamp((9 - pt) / 0.6, 0, 1) * 0.72; g.fillStyle = '#05050b'; g.fillRect(160 - w / 2 - 5, 167, w + 10, 11);
        g.globalAlpha = clamp((9 - pt) / 0.6, 0, 1); GFX.text(g, str, Math.round(160 - w / 2), 170, '#ffffff', 1, tofu); g.globalAlpha = 1;
      }
    }
    if (G.danger > 0.25 && !G.dead) { const gr = g.createLinearGradient(0, 0, 90, 0); gr.addColorStop(0, 'rgba(255,61,240,' + (G.danger * 0.3).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,61,240,0)'); g.fillStyle = gr; g.fillRect(0, 0, 90, 180); }
    drawWave(s.wave - cx0);
  }

  /* ================================================================ the desktop (vector) */
  function txt(str, x, y, size, col, weight, align) {
    cx.font = (weight || 500) + ' ' + size + 'px ' + FONT; cx.fillStyle = col; cx.textAlign = align || 'left'; cx.textBaseline = 'alphabetic'; cx.fillText(str, x, y);
  }
  function win(x, y, w, h, title, tb, body) {
    cx.fillStyle = 'rgba(0,0,0,0.3)'; cx.fillRect(x + 3, y + 3, w, h);
    cx.fillStyle = INK; cx.fillRect(x, y, w, h);
    cx.fillStyle = body || PAPER; cx.fillRect(x + 1, y + tb, w - 2, h - tb - 1);
    if (title) txt(title, x + 4, y + tb * 0.76, tb * 0.62, PAPER, 700);
    const bs = tb * 0.44; cx.fillStyle = PAPER; cx.fillRect(x + w - tb * 0.85, y + (tb - bs) / 2, bs, bs);
  }
  function button(r, label, fill, textCol, hot, pressed) {
    const dn = pressed ? 1.6 : 0;
    if (!pressed) { cx.fillStyle = INK; cx.fillRect(r.x + 2, r.y + 2, r.w, r.h); }
    cx.fillStyle = INK; cx.fillRect(r.x + dn, r.y + dn, r.w, r.h);
    cx.fillStyle = fill; cx.fillRect(r.x + dn + 1, r.y + dn + 1, r.w - 2, r.h - 2);
    if (hot) { cx.fillStyle = 'rgba(255,255,255,0.28)'; cx.fillRect(r.x + dn + 1, r.y + dn + 1, r.w - 2, r.h - 2); }
    txt(label, r.x + dn + r.w / 2, r.y + dn + r.h * 0.67, r.h * 0.44, textCol, 700, 'center');
  }
  function bar(x, y, w, h, pct) {
    cx.fillStyle = INK; cx.fillRect(x, y, w, h); cx.fillStyle = '#d9d2c0'; cx.fillRect(x + 0.7, y + 0.7, w - 1.4, h - 1.4);
    const n = 24, sw = (w - 1.4) / n, k = Math.round(pct / 100 * n);
    cx.fillStyle = AMBER; for (let i = 0; i < k; i++) cx.fillRect(x + 0.7 + i * sw + 0.25, y + 1.2, sw - 0.5, h - 2.4);
  }
  function icon(kind, x, y, label, w) {
    w = w || 28; const gx = x + (w - 22) / 2;
    cx.lineWidth = 1; cx.strokeStyle = INK; cx.lineJoin = 'miter';
    if (kind === 'bin') {
      cx.fillStyle = '#dfe7e4'; cx.beginPath(); cx.moveTo(gx + 2, y + 3); cx.lineTo(gx + 20, y + 3); cx.lineTo(gx + 18, y + 21); cx.lineTo(gx + 4, y + 21); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = INK; cx.fillRect(x, y, w, 3.5); cx.fillRect(gx + 8, y + 7, 1, 11); cx.fillRect(gx + 13, y + 7, 1, 11);
    } else if (kind === 'folder') {
      cx.fillStyle = INK; cx.fillRect(x, y, w, 21); cx.fillStyle = '#c98f1e'; cx.fillRect(x + 1, y + 1, w - 2, 4); cx.fillStyle = AMBER; cx.fillRect(x + 1, y + 5, w - 2, 15);
    } else if (kind === 'pc') {
      cx.fillStyle = INK; cx.fillRect(gx + 1, y, 20, 15); cx.fillStyle = '#7fd0d6'; cx.fillRect(gx + 2.5, y + 1.5, 17, 11); cx.fillStyle = INK; cx.fillRect(gx + 9, y + 15, 4, 3); cx.fillRect(gx + 5, y + 18, 12, 2);
    } else if (kind === 'doc') {
      cx.fillStyle = INK; cx.fillRect(gx + 3, y, 16, 21); cx.fillStyle = PAPER; cx.fillRect(gx + 4, y + 1, 14, 19); cx.fillStyle = MUTED; for (let i = 0; i < 4; i++) cx.fillRect(gx + 6, y + 5 + i * 3.6, 10, 1);
    } else if (kind === 'wick') {
      cx.fillStyle = INK; cx.fillRect(gx + 2, y + 3, 18, 18); cx.fillStyle = '#fff3dc'; cx.fillRect(gx + 3, y + 4, 16, 16);
      cx.fillStyle = INK; cx.fillRect(gx + 8, y + 10, 2, 4); cx.fillRect(gx + 14, y + 10, 2, 4); cx.fillStyle = '#ff7a1a'; cx.fillRect(gx + 9, y - 3, 4, 6); cx.fillStyle = '#ffd84a'; cx.fillRect(gx + 10, y - 1, 2, 4);
    }
    if (label) { txt(label, x + w / 2 + 0.5, y + 28.5, 4.3, 'rgba(0,0,0,0.55)', 500, 'center'); txt(label, x + w / 2, y + 28, 4.3, PAPER, 500, 'center'); }
  }
  function deskBack() {
    const gr = cx.createLinearGradient(0, 0, 0, DH); gr.addColorStop(0, '#2c838a'); gr.addColorStop(1, '#124856');
    cx.fillStyle = gr; cx.fillRect(-60, -60, DW + 120, DH + 120);
    cx.fillStyle = 'rgba(255,224,150,0.10)'; cx.beginPath(); cx.arc(520, 330, 190, 0, 6.3); cx.fill();
    cx.fillStyle = 'rgba(255,224,150,0.09)'; cx.beginPath(); cx.arc(520, 330, 130, 0, 6.3); cx.fill();
    cx.fillStyle = 'rgba(8,40,50,0.30)'; cx.beginPath(); cx.moveTo(-60, DH);
    for (let x = -60; x <= DW + 60; x += 20) cx.lineTo(x, 330 + Math.sin(x * 0.011) * 26 + Math.sin(x * 0.031 + 1) * 9);
    cx.lineTo(DW + 60, DH); cx.closePath(); cx.fill();
    cx.fillStyle = 'rgba(255,255,255,0.05)'; for (let y = 12; y < FLOOR; y += 24) for (let x = 12; x < DW; x += 24) cx.fillRect(x, y, 1, 1);
    icon('pc', 6, 12, 'Computer'); icon('folder', 6, 54, 'Documents'); icon('doc', 6, 300, 'essay_v3.doc');
    if (!G.uninstalled) icon('wick', 6, 340, "WICK'S QUEST");
    icon('bin', PLATS[0].x, PLATS[0].y, 'Recycle Bin', PLATS[0].w);
    icon('folder', PLATS[2].x, PLATS[2].y, 'wick fanart', PLATS[2].w);
    // taskbar
    cx.fillStyle = INK; cx.fillRect(-60, FLOOR, DW + 120, DH - FLOOR + 60);
    cx.fillStyle = '#34343f'; cx.fillRect(-60, FLOOR, DW + 120, 1);
    cx.fillStyle = AMBER; cx.fillRect(5, FLOOR + 4, 36, 13); txt('pane', 23, FLOOR + 13.2, 6.4, INK, 700, 'center');
    let tx = 48;
    for (const [name, show] of [["WICK'S QUEST", !G.winClosed], ['Uninstall', !G.pdClosed], ['todo.txt', true], ['ending.png', true]]) {
      if (!show) continue;
      cx.fillStyle = '#2a2a33'; cx.fillRect(tx, FLOOR + 4, 66, 13); txt(name, tx + 5, FLOOR + 12.6, 5, PAPER, 500); tx += 70;
    }
    txt(G.uninstalled ? 'C: 97% full' : 'C: 98% full', DW - 48, FLOOR + 12.8, 5, G.uninstalled ? PAPER : AMBER, 500, 'right');
    txt('23:47', DW - 8, FLOOR + 13, 6, PAPER, 700, 'right');
  }
  function deskFront() {
    const a = PLATS[1], b = PLATS[3];
    win(a.x, a.y, a.w, FLOOR - a.y, 'todo.txt', 9);
    const lines = ["[x] beat WICK'S QUEST", '[x] find all 120 stars (!!!)', '[ ] free up disk space', '[ ] homework'];
    lines.forEach((l, i) => txt(l, a.x + 7, a.y + 21 + i * 10, 5.6, i < 2 ? MUTED : INK, i === 2 ? 700 : 500));
    win(b.x, b.y, b.w, 60, 'ending.png', 8);
    cx.imageSmoothingEnabled = false;
    cx.drawImage(GFX.sky, 150, 44, 156, 100, b.x + 1, b.y + 8, b.w - 2, 51);
    cx.fillStyle = '#371951'; cx.fillRect(b.x + 1, b.y + 50, b.w - 2, 9);
    cx.fillStyle = '#63cf4c'; cx.fillRect(b.x + 1, b.y + 53, b.w - 2, 2); cx.fillStyle = '#7a4930'; cx.fillRect(b.x + 1, b.y + 55, b.w - 2, 4);
    cx.fillStyle = '#fff3dc'; cx.fillRect(b.x + 24, b.y + 47, 5, 6); cx.fillStyle = '#ff7a1a'; cx.fillRect(b.x + 26, b.y + 43, 1.6, 3);
    GFX.text(cx, 'THE END', b.x + 26, b.y + 15, '#fff3dc', 1);
  }
  function gameWindow(zoomed) {
    let k = 1;
    if (G.winClose > 0) { k = 1 - ease(clamp(G.winClose, 0, 1)); if (k <= 0.01) return; }
    cx.save();
    if (k < 1) { cx.translate(GX + 160, GY + 90); cx.scale(k, k); cx.translate(-(GX + 160), -(GY + 90)); }
    if (zoomed) {
      cx.fillStyle = 'rgba(0,0,0,0.3)'; cx.fillRect(GX - 1 + 4, GY - 12 + 4, 322, 193);
      cx.fillStyle = INK; cx.fillRect(GX - 1, GY - 12, 322, 193);
      txt(G.scene === 'run' ? "WICK'S QUEST" : "WICK'S QUEST (not responding)", GX + 4, GY - 3.4, 6.6, PAPER, 700);
      cx.fillStyle = PAPER; cx.fillRect(GX + 311, GY - 8.5, 5, 5);
    }
    cx.beginPath(); cx.rect(GX, GY, 320, 180); cx.clip();
    cx.imageSmoothingEnabled = false;
    const sh = G.shake * FX, sx = (Math.random() - 0.5) * sh + G.kick * FX, sy = (Math.random() - 0.5) * sh;
    cx.fillStyle = '#05050b'; cx.fillRect(GX, GY, 320, 180);
    cx.drawImage(gb, GX + sx, GY + sy, 320, 180);
    const n = Math.floor(G.glitch * 9 * FX);
    for (let i = 0; i < n; i++) { const y = (Math.random() * 172) | 0, h = 2 + ((Math.random() * 14) | 0); cx.drawImage(gb, 0, y, 320, h, GX + (Math.random() - 0.5) * 46 * G.glitch, GY + y, 320, h); }
    cx.restore();
  }
  function hud() {
    if (!G.pdVis || G.pdClosed) return;
    if (G.scene === 'intro') {
      const m = clamp((G.st - 3.5) / 0.4, 0, 1);
      if (m <= 0) {
        win(TD.x, TD.y, TD.w, TD.h, 'Uninstall', 11);
        txt("Uninstalling WICK'S QUEST", TD.x + 12, TD.y + 27, 7.6, INK, 700);
        bar(TD.x + 12, TD.y + 34, TD.w - 24, 9, 0);
        txt(G.log, TD.x + 12, TD.y + 55, 5.2, G.logHot ? RED : MUTED, G.logHot ? 700 : 500);
        txt('0%', TD.x + TD.w - 12, TD.y + 70, 9, INK, 700, 'right');
        txt('2,048 files', TD.x + 12, TD.y + 70, 5.2, MUTED, 500);
        return;
      }
      if (m < 1) { const e = ease(m); win(lerp(TD.x, PD.x, e), lerp(TD.y, PD.y, e), lerp(TD.w, PD.w, e), lerp(TD.h, PD.h, e), '', lerp(11, 7, e)); return; }
    }
    win(PD.x, PD.y, PD.w, PD.h, "Uninstalling WICK'S QUEST", 7);
    bar(PD.x + 4, PD.y + 10, PD.w - 31, 5.5, G.pct);
    txt((G.pct | 0) + '%', PD.x + PD.w - 4, PD.y + 15.3, 6.6, INK, 700, 'right');
    txt(G.log.length > 46 ? G.log.slice(0, 45) + '…' : G.log, PD.x + 4, PD.y + 23, 3.9, G.logHot ? RED : MUTED, G.logHot ? 700 : 500);
  }
  function toastsDraw() {
    let y = PD.y + PD.h + 3; const w = 178, x = GX + 160 - w / 2;
    for (const t of G.toasts) {
      const a = clamp(t.t / 0.14, 0, 1) * clamp((t.life - t.t) / 0.35, 0, 1);
      if (a > 0) {
        const yy = y - (1 - easeOut(clamp(t.t / 0.22, 0, 1))) * 7;
        cx.globalAlpha = a * 0.93; cx.fillStyle = INK; cx.fillRect(x, yy, w, 10.5);
        cx.globalAlpha = a; cx.fillStyle = RED; cx.fillRect(x, yy, 10.5, 10.5); txt('×', x + 5.25, yy + 8.2, 8.4, PAPER, 700, 'center');
        txt(t.path, x + 14, yy + 7.2, 4.6, PAPER, 500);
        const pw = cx.measureText(t.path).width, k = clamp((t.t - 0.22) / 0.25, 0, 1);
        cx.fillStyle = RED; cx.fillRect(x + 13.5, yy + 5.3, (pw + 1) * k, 0.9);
        txt(t.note, x + w - 3.5, yy + 7.2, 4.2, AMBER, 500, 'right');
        cx.globalAlpha = 1;
      }
      y += 12;
    }
  }
  function titleDialog() {
    win(TD.x, TD.y, TD.w, TD.h, 'Free up space', 11);
    txt("You finished WICK'S QUEST.", TD.x + 12, TD.y + 26, 8, INK, 700);
    txt('100% complete  ·  61 h played  ·  3.1 MB', TD.x + 12, TD.y + 36.5, 5.2, MUTED, 500);
    txt(GUILT[G.guilt % GUILT.length], TD.x + 12, TD.y + 48, 5.8, INK, 500);
    button(BTN_NOT, 'Not now', PAPER, INK, inR(G.cursor, BTN_NOT), false);
    const pulse = 0.5 + 0.5 * Math.sin(G.t * 4);
    cx.fillStyle = 'rgba(242,177,52,' + (0.35 * pulse).toFixed(3) + ')'; cx.fillRect(BTN_UN.x - 2.5, BTN_UN.y - 2.5, BTN_UN.w + 7, BTN_UN.h + 7);
    button(BTN_UN, 'Uninstall', AMBER, INK, inR(G.cursor, BTN_UN), G.cursor.down > 0 && inR(G.cursor, BTN_UN));
    // caption strip
    cx.fillStyle = 'rgba(21,21,26,0.82)'; cx.fillRect(GX, GY + 167, 320, 13);
    txt('ESCAPE SEQUENCE', GX + 6, GY + 175.6, 6.2, PAPER, 700);
    txt(TOUCH ? 'tap Uninstall to begin' : 'move ← →    jump Space    dash Shift    mute M', GX + 314, GY + 175.4, 4.6, '#c9c3b2', 500, 'right');
  }
  function confirmDialog() {
    const c = G.cd; if (!c || !c.vis) return;
    let k = easeBack(clamp(c.t / 0.28, 0, 1));
    if (c.closing > 0) { k = 1 - ease(clamp(c.closing / 0.2, 0, 1)); if (k <= 0.01) return; }
    cx.save(); cx.translate(CD.x + CD.w / 2, CD.y + CD.h / 2); cx.scale(k, k); cx.translate(-(CD.x + CD.w / 2), -(CD.y + CD.h / 2));
    win(CD.x, CD.y, CD.w, CD.h, "Uninstall WICK'S QUEST", 11);
    const kept = c.pressed === 'keep' && G.st > 0.45, gone = c.pressed === 'del';
    if (kept) { txt('Kept.', CD.x + 14, CD.y + 30, 9, GREEN, 700); txt('wick.sav stays on this computer.', CD.x + 14, CD.y + 43, 5.6, INK, 500); }
    else if (gone) { txt('Deleted.', CD.x + 14, CD.y + 30, 9, RED, 700); txt('wick.sav  ·  1 KB  ·  gone', CD.x + 14, CD.y + 43, 5.6, MUTED, 500); }
    else {
      txt('Also delete saved games?', CD.x + 14, CD.y + 29, 8.6, INK, 700);
      cx.fillStyle = INK; cx.fillRect(CD.x + 14, CD.y + 36, 9, 9); cx.fillStyle = '#fff3dc'; cx.fillRect(CD.x + 15, CD.y + 37, 7, 7); cx.fillStyle = INK; cx.fillRect(CD.x + 17, CD.y + 39.5, 1, 2); cx.fillRect(CD.x + 20, CD.y + 39.5, 1, 2);
      txt('wick.sav  ·  1 KB  ·  100%  ·  61 h played', CD.x + 27, CD.y + 43, 5.3, MUTED, 500);
    }
    const cur = G.cursor;
    button(BTN_DEL, 'Delete', RED, PAPER, inR(cur, BTN_DEL), c.pressed === 'del');
    if (!c.pressed) { const p = 0.5 + 0.5 * Math.sin(G.t * 6); cx.fillStyle = 'rgba(63,163,77,' + (0.45 * p).toFixed(3) + ')'; cx.fillRect(BTN_KEEP.x - 3, BTN_KEEP.y - 3, BTN_KEEP.w + 8, BTN_KEEP.h + 8); }
    button(BTN_KEEP, 'Keep', GREEN, PAPER, inR(cur, BTN_KEEP), c.pressed === 'keep');
    cx.restore();
  }
  function heroDesk() {
    const d = G.dsk; if (!d || (G.lost && G.lost.t > 0.05)) return;
    const p = d.p;
    hg.clearRect(0, 0, 32, 32); GFX.wick(hg, 16, 30, heroOpts());
    cx.imageSmoothingEnabled = false; cx.drawImage(hb, p.x + PW / 2 - 16, p.y + PH - 30, 32, 32);
    cx.globalCompositeOperation = 'lighter';
    const hx = p.x + PW / 2, hy = p.y - 2, gr = cx.createRadialGradient(hx, hy, 1, hx, hy, 34);
    gr.addColorStop(0, 'rgba(255,180,80,0.30)'); gr.addColorStop(1, 'rgba(255,180,80,0)'); cx.fillStyle = gr; cx.fillRect(hx - 34, hy - 34, 68, 68);
    cx.globalCompositeOperation = 'source-over';
  }
  function deskParts() {
    for (const q of G.dparts) {
      cx.globalAlpha = clamp(q.life / q.max * 1.6, 0, 1); cx.fillStyle = q.col;
      if (q.kind === 2) { const s = q.sz; cx.fillRect(q.x, q.y, s, s); cx.fillRect(q.x + 2 * s, q.y, s, s); cx.fillRect(q.x - s, q.y + s, 5 * s, s); cx.fillRect(q.x, q.y + 2 * s, 3 * s, s); cx.fillRect(q.x + s, q.y + 3 * s, s, s); }
      else if (q.kind === 1) { cx.globalAlpha *= 0.5; cx.fillRect(q.x - 4, q.y - 11, 8, 9); }
      else cx.fillRect(q.x, q.y, q.sz, q.sz);
    }
    for (const s of G.shards) {
      cx.globalAlpha = clamp(s.life * 1.4, 0, 1) * 0.9; cx.fillStyle = s.col;
      cx.save(); cx.translate(s.x, s.y); cx.rotate(s.rot); cx.beginPath(); cx.moveTo(-s.sz, s.sz * 0.6); cx.lineTo(s.sz, s.sz * 0.3); cx.lineTo(0, -s.sz); cx.closePath(); cx.fill(); cx.restore();
    }
    cx.globalAlpha = 1;
  }
  function cracksDraw() {
    if (!G.cracks.length) return;
    cx.lineJoin = 'bevel';
    for (const pass of [[2.2, 'rgba(0,0,0,0.6)'], [0.9, '#ffffff']]) {
      cx.lineWidth = pass[0]; cx.strokeStyle = pass[1];
      for (const pts of G.cracks) { cx.beginPath(); cx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) cx.lineTo(pts[i][0], pts[i][1]); cx.stroke(); }
    }
  }
  function cursorDraw() {
    const c = G.cursor, k = c.down > 0 ? 0.88 : 1;
    cx.save(); cx.translate(c.x, c.y); if (c.spin) cx.rotate(c.spin); cx.scale(k, k);
    const path = () => { cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, 11.5); cx.lineTo(3.1, 8.7); cx.lineTo(5.2, 13.2); cx.lineTo(7.1, 12.3); cx.lineTo(5, 7.9); cx.lineTo(8.8, 7.9); cx.closePath(); };
    cx.translate(1.2, 1.4); path(); cx.fillStyle = 'rgba(0,0,0,0.35)'; cx.fill(); cx.translate(-1.2, -1.4);
    path(); cx.fillStyle = '#ffffff'; cx.fill(); cx.lineWidth = 1; cx.lineJoin = 'round'; cx.strokeStyle = INK; cx.stroke();
    cx.restore();
    if (G.tip > 0.02) {
      cx.globalAlpha = G.tip; const x = c.x + 11, y = c.y + 13;
      cx.fillStyle = INK; cx.fillRect(x, y, 78, 21); cx.fillStyle = '#fffbe6'; cx.fillRect(x + 1, y + 1, 76, 19);
      txt('wick.sav', x + 5, y + 8.6, 5.6, INK, 700); txt('Saved game  ·  1 KB', x + 5, y + 16.2, 4.6, MUTED, 500); cx.globalAlpha = 1;
    }
  }
  function endCard() {
    const a = clamp((G.st - 8) / 1.2, 0, 1); if (G.scene !== 'saved' || a <= 0) return;
    cx.globalAlpha = a;
    GFX.text(cx, 'ESCAPE', 50, 114, 'rgba(0,0,0,0.4)', 7); GFX.text(cx, 'SEQUENCE', 50, 158, 'rgba(0,0,0,0.4)', 7);
    GFX.text(cx, 'ESCAPE', 48, 112, PAPER, 7); GFX.text(cx, 'SEQUENCE', 48, 156, AMBER, 7);
    const m = (G.runTime / 60) | 0, s = String((G.runTime % 60) | 0).padStart(2, '0');
    txt('1 file kept: wick.sav', 48, 212, 8, PAPER, 700);
    txt('time ' + m + ':' + s + '   ·   retries ' + G.retries, 48, 225, 6.4, '#d6efe9', 500);
    button(BTN_AGAIN, TOUCH ? 'Run it again' : 'Run it again  (R)', AMBER, INK, inR(G.mouse, BTN_AGAIN), false);
    cx.globalAlpha = 1;
  }

  function render() {
    const W = cv.width, Hh = cv.height, v = G.view, S = W / v.w, zoomed = v.w > 320.5;
    if (G.sim && !G.winClosed) renderWorld(G.sim);
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.fillStyle = '#05050b'; cx.fillRect(0, 0, W, Hh);
    cx.setTransform(S, 0, 0, S, -v.x * S, -v.y * S);
    if (zoomed) deskBack();
    if (!G.winClosed) gameWindow(zoomed);
    if (zoomed) deskFront();
    if (G.scene === 'run') cracksDraw();
    hud();
    if (G.scene === 'run' || G.scene === 'desktop') toastsDraw();
    if (G.scene === 'title') titleDialog();
    if (zoomed) { confirmDialog(); heroDesk(); deskParts(); endCard(); }
    cursorDraw();
    if (G.scene === 'desktop' && G.lost) {
      const a = clamp((G.lost.t - 0.5) / 0.8, 0, 1) * clamp((2.6 - G.lost.t) / 0.3, 0, 1);
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = 'rgba(5,5,11,' + (a * 0.86).toFixed(3) + ')'; cx.fillRect(0, 0, W, Hh);
      cx.setTransform(S, 0, 0, S, -v.x * S, -v.y * S); cx.globalAlpha = a;
      const mx = v.x + v.w / 2, my = v.y + v.w * 9 / 32, u = v.w / DW;
      txt('wick.sav was deleted.', mx, my - 4 * u, 16 * u, PAPER, 700, 'center'); txt('...restoring from autosave', mx, my + 16 * u, 8 * u, AMBER, 500, 'center'); cx.globalAlpha = 1;
    }
    cx.setTransform(1, 0, 0, 1, 0, 0);
    if (G.flash > 0) { cx.fillStyle = 'rgba(255,255,255,' + (G.flash * 0.85 * FX).toFixed(3) + ')'; cx.fillRect(0, 0, W, Hh); }
    if (G.paused) {
      cx.fillStyle = 'rgba(5,5,11,0.72)'; cx.fillRect(0, 0, W, Hh);
      cx.setTransform(W / 320, 0, 0, W / 320, 0, 0);
      txt('Paused', 160, 86, 16, PAPER, 700, 'center'); txt(TOUCH ? 'The uninstaller is waiting. Tap to continue.' : 'The uninstaller is waiting. Press Esc or click to continue.', 160, 102, 6, '#c9c3b2', 500, 'center');
      if (!TOUCH) txt('M mute   ·   F fullscreen', 160, 114, 5, AMBER, 500, 'center');
      cx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  /* ================================================================ boot */
  function fit() {
    const b = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, TOUCH ? 2 : 3);
    const cw = Math.min(b.width, b.height * 16 / 9) || 640;
    const w = Math.max(320, Math.round(cw * dpr)), h = Math.round(w * 9 / 16);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  addEventListener('resize', () => { layout(); fit(); });
  if (window.ResizeObserver) new ResizeObserver(fit).observe(cv);
  if (document.fonts && document.fonts.load) { document.fonts.load('500 12px "IBM Plex Mono"').catch(() => {}); document.fonts.load('700 12px "IBM Plex Mono"').catch(() => {}); }

  newRun();
  if (matchMedia('(pointer: coarse)').matches || Q.get('touch')) setTouch();
  // ---- test hooks (used by the headless checks; harmless in normal play)
  const dbg = Q.get('t');
  function fireTriggersUpTo(s, x) { while (s.ti < LEVEL.trigs.length && LEVEL.trigs[s.ti].x <= x) { const n = LEVEL.trigs[s.ti++].name; if (n in s.flags) { s.flags[n] = 0; G.delT[n] = -9; } } s.snap = { flags: Object.assign({}, s.flags), ti: s.ti, brainT: 0 }; }
  function placeAt(col) {
    const s = G.sim, x = col * TILE + 3; let row = 0;
    while (row < LEVEL.H && LEVEL.tiles[row * LEVEL.W + col] !== T.SOLID) row++;
    s.p.x = x; s.p.y = row * TILE - PH; fireTriggersUpTo(s, x);
    for (let i = 0; i < LEVEL.cps.length; i++) if (LEVEL.cps[i].x <= x) s.cpi = i;
    s.wave = x - (+Q.get('gap') || 110); G.pdVis = true; G.scene = 'run'; G.prompt = -99; s.waveOn = !Q.get('freeze'); camUpdate(s, 0, true); G.lastWaveCol = Math.floor(s.wave / TILE);
  }
  if (dbg === 'run') placeAt(+Q.get('col') || 30);
  if (dbg === 'desk' || dbg === 'saved') { placeAt(LEVEL.W - 3); G.sim.waveOn = false; onBreakout(G.sim); G.hitstop = 0; G.flash = 0; if (dbg === 'saved') { G.st = 3; G.cd.vis = true; G.cd.t = 1; G.view = { x: 262, y: 131, w: 476 }; onSaved(); G.hitstop = 0; } }
  if (dbg === 'intro') { G.scene = 'intro'; G.pdVis = true; G.st = +Q.get('st') || 0; setLog('Preparing to uninstall...', 9); }
  if (dbg === 'rec' && window.__REC) { REC = Array.from(window.__REC, ch => parseInt(ch, 16)); G.replay = true; G.sim = SIM.newState(LEVEL); G.scene = 'run'; G.pdVis = true; G.lastWaveCol = -5; }
  window.__G = G; window.__IN = down;
  if (Q.get('au')) { AU.init(); window.__err = AU.selftest(); }
  { const ff = +Q.get('ff'); for (let i = 0; i < ff * 60; i++) update(1 / 60); }

  let last = 0;
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    try { update(dt); padSync(); render(); } catch (err) { if (!window.__err) { window.__err = String(err && err.stack || err); console.error(err); } }
    requestAnimationFrame(frame);
  }
  fit(); requestAnimationFrame(frame);
})();

// Drives the built page in headless Chromium with real multi-touch input (Chrome DevTools Protocol)
// at several screen shapes, checks that the pad does what a thumb expects, and saves screenshots.
// Usage: node tools/build.js && node tools/touchtest.js      (screenshots land in build/t_*.png)
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '..', 'build');
const CH = require('./chrome').findChrome();
const PORT = 9377, sleep = ms => new Promise(r => setTimeout(r, ms));
const SHAPES = [
  { name: 'portrait', w: 390, h: 760, stacked: true },     // phone held upright, inside an app frame
  { name: 'landscape', w: 844, h: 390, stacked: false },   // phone held sideways
  { name: 'squarish', w: 720, h: 660, stacked: true },     // an unfolded, nearly square screen
  { name: 'tablet', w: 820, h: 1100, stacked: true },
];
let fails = 0;
const check = (ok, label, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + label + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };

(async () => {
  const proc = spawn(CH, ['--remote-debugging-port=' + PORT, '--mute-audio', '--disable-gpu', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + path.join(OUT, 'chrome-prof'), 'about:blank'], { stdio: 'ignore' });
  try {
    let list = null;
    for (let i = 0; i < 60 && !list; i++) { try { const l = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json(); if (l.some(t => t.type === 'page')) list = l; } catch (e) { /* not up yet */ } if (!list) await sleep(150); }
    if (!list) throw new Error('browser did not start');
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let id = 0; const pend = new Map();
    ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
    const send = (method, params) => new Promise((res, rej) => { const i = ++id; pend.set(i, d => d.error ? rej(new Error(method + ': ' + d.error.message)) : res(d.result)); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text)); return r.result.value; };
    const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, 't_' + name + '.png'), Buffer.from(r.data, 'base64')); };
    const open = async (shape, query) => {
      await send('Emulation.setDeviceMetricsOverride', { width: shape.w, height: shape.h, deviceScaleFactor: 2, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await send('Page.navigate', { url: 'file://' + path.join(OUT, 'debug.html') + (query ? '?' + query : '') });
      await sleep(700);
    };
    // touch helpers: `pts` is the set of fingers currently on the glass
    const pts = new Map();
    const touch = async type => send('Input.dispatchTouchEvent', { type, touchPoints: [...pts].map(([i, p]) => ({ id: i, x: Math.round(p[0]), y: Math.round(p[1]) })) });
    const fdown = async (i, p) => { pts.set(i, p); await touch('touchStart'); };
    const fmove = async (i, p) => { const a = pts.get(i); for (let k = 1; k <= 4; k++) { pts.set(i, [a[0] + (p[0] - a[0]) * k / 4, a[1] + (p[1] - a[1]) * k / 4]); await touch('touchMove'); await sleep(16); } };
    // a touchEnd names the finger that lifts (the others stay down)
    const fup = async i => { const q = pts.get(i); pts.delete(i); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id: i, x: Math.round(q[0]), y: Math.round(q[1]) }] }); };
    const centre = el => ev(`(() => { const b = document.getElementById('${el}').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
    const deskPt = (x, y) => ev(`(() => { const cv = document.getElementById('game'), b = cv.getBoundingClientRect(), cw = Math.min(b.width, b.height * 16 / 9), ch = cw * 9 / 16, v = __G.view; return [b.left + (b.width - cw) / 2 + (${x} - v.x) / v.w * cw, b.top + (b.height - ch) / 2 + (${y} - v.y) / (v.w * 9 / 16) * ch]; })()`);
    const inp = () => ev(`['l','r','j','d'].filter(k => __IN['T_' + k]).join('')`);
    const errs = () => ev(`String(window.__err || '')`);

    const st = () => ev(`(() => { const p = __G.sim.p; return JSON.stringify({ x: Math.round(p.x), y: Math.round(p.y), vy: Math.round(p.vy), ground: p.ground, dj: p.dj, dead: p.dead, wave: Math.round(__G.sim.wave), scene: __G.scene, deadG: !!__G.dead }); })()`);
    for (const sh of SHAPES.filter(x => !process.env.ONLY || x.name === process.env.ONLY)) {
      console.log(sh.name + ' ' + sh.w + 'x' + sh.h);
      await open(sh, '');
      const lay = await ev(`(() => { const s = document.getElementById('stage'), p = document.getElementById('pad'), c = document.getElementById('game').getBoundingClientRect(); return { touch: !p.hidden, stacked: s.classList.contains('stacked'), key: getComputedStyle(p).getPropertyValue('--b'), band: p.getBoundingClientRect().height, canvas: [Math.round(c.width), Math.round(c.height)], coarse: matchMedia('(pointer: coarse)').matches }; })()`);
      check(lay.touch, 'touch pad is on', lay);
      check(lay.stacked === sh.stacked, sh.stacked ? 'pad sits in a band under the picture' : 'pad sits over the picture corners');
      await shot(sh.name + '_1title');
      // a slightly off-centre tap on Uninstall (drawn button centre is 249,215.5 in desktop units)
      const un = await deskPt(249 + 30, 215.5 + 11);
      await fdown(0, un); await sleep(60); await fup(0); await sleep(250);
      check(await ev(`__G.scene`) === 'intro', 'a tap near the Uninstall button starts the game', await ev(`__G.scene`));
      await sleep(4900);
      check(await ev(`__G.scene`) === 'run', 'the run starts', await ev(`__G.scene`));
      const R = await centre('k-r'), L = await centre('k-l'), J = await centre('k-j'), D = await centre('k-d');
      const x0 = await ev(`__G.sim.p.x`);
      await fdown(0, [R[0] + 40, R[1] - 30]);                      // well outside the drawn key, still inside the zone
      check(await inp() === 'r', 'thumb beside the right key runs right', await inp());
      await sleep(500);
      const x1 = await ev(`__G.sim.p.x`); check(x1 > x0 + 25, 'the hero moves', [Math.round(x0), Math.round(x1)]);
      await fdown(1, J); await sleep(70);
      check(await inp() === 'rj', 'second finger jumps while the first keeps running', await inp());
      check(await ev(`!__G.sim.p.ground`), 'the hero is in the air');
      await shot(sh.name + '_2run');
      await fmove(1, D); await sleep(40);
      check(await inp() === 'rd', 'sliding from jump onto dash lets go of jump and dashes', await inp());
      check(await ev(`__G.sim.p.dashCD > 0`), 'the dash fired');
      await fmove(0, L); await sleep(40);
      check(await inp() === 'ld', 'sliding the other thumb across the rocker turns around', await inp());
      await fup(1); await fup(0); await sleep(40);
      check(await inp() === '', 'lifting both thumbs releases everything', await inp());
      // jump twice quickly: double jump
      await fdown(0, R); await sleep(700);                          // run back onto solid ground first
      if (process.env.DEBUG) console.log('   before', await st());
      await fdown(1, J); await sleep(50); await fup(1); await sleep(40);
      check(await inp() === 'r', 'lifting only the jump thumb keeps the run going', await inp()); if (process.env.DEBUG) console.log('   tap1  ', await st()); await sleep(140);
      if (process.env.DEBUG) console.log('   pre2  ', await st());
      const djA = await ev(`__G.sim.p.dj && !__G.sim.p.ground`);
      await fdown(1, J); await sleep(110); const djB = await ev(`__G.sim.p.dj`); await fup(1);   // headless frames are slow: leave time for one
      check(djA === true && djB === false, 'a second tap in the air double jumps', [djA, djB]);
      await fup(0);
      // pause, resume by tapping the pad, mute
      const P = await centre('b-pause');
      await fdown(0, P); await sleep(40); await fup(0); await sleep(200);
      check(await ev(`__G.paused`) === true, 'the pause button pauses');
      await shot(sh.name + '_3paused');
      await fdown(0, R); await sleep(40); await fup(0); await sleep(120);
      check(await ev(`__G.paused`) === false, 'touching the pad resumes');
      const M = await centre('b-mute');
      await fdown(0, M); await sleep(40); await fup(0); await sleep(200);
      check(await ev(`AU.muted`) === true, 'the mute button mutes');
      check(await ev(`document.getElementById('b-mute').getAttribute('aria-pressed')`) === 'true', 'and shows it');
      check(await errs() === '', 'no script errors', await errs());
    }

    // what the pad looks like as the uninstaller takes things away (phone, upright)
    const ph = SHAPES[0];
    for (const [name, q, expect] of [
      ['dashgone', 't=run&col=232&freeze=1', `document.getElementById('k-d').classList.contains('gone') && !document.getElementById('pad').classList.contains('wire')`],
      ['wire', 't=run&col=300&freeze=1', `document.getElementById('pad').classList.contains('wire')`],
      ['nodj', 't=run&col=400&freeze=1', `document.getElementById('x2').classList.contains('gone')`],
      ['tofu', 't=run&col=445&freeze=1', `document.getElementById('pad').classList.contains('tofu')`],
      ['desk', 't=desk&ff=4', `!document.getElementById('pad').classList.contains('wire') && document.getElementById('k-d').classList.contains('gone')`],
      ['ended', 't=saved&ff=11', `!document.getElementById('again').hidden && /retries/.test(document.getElementById('hint').textContent)`],
    ]) {
      await open(ph, q); await sleep(900);
      check(await ev(expect), 'pad state: ' + name);
      if (name === 'dashgone') {                                   // with dash gone the whole right zone is jump
        const D = await centre('k-d'); await fdown(0, D); await sleep(40);
        check(await inp() === 'j', 'where dash used to be now jumps', await inp()); await fup(0);
      }
      if (name === 'ended') {
        await shot('state_' + name);
        const A = await centre('again'); await fdown(0, A); await sleep(40); await fup(0); await sleep(300);
        check(await ev(`__G.scene`) === 'intro', 'Run it again restarts', await ev(`__G.scene`));
      } else await shot('state_' + name);
      check(await errs() === '', 'no script errors', await errs());
    }
    // finale on a sideways phone
    await open(SHAPES[1], 't=desk&ff=4'); await sleep(600); await shot('state_desk_landscape');
    await open(SHAPES[1], 't=saved&ff=11'); await sleep(600); await shot('state_ended_landscape');
    ws.close();
  } finally { proc.kill(); }
  console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL TOUCH CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

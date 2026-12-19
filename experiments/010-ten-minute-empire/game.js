/* Ten-minute empire: the page.
   Draws the state, takes the orders and tells the story. The rules are in rules.js, the past is in history.js. */
{
  const $ = id => document.getElementById(id);
  const make = (tag, cls, parent, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; if (parent) parent.append(n); return n; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const when = y => { const n = Math.floor(y); return n < 1 ? `${1 - n} BC` : `AD ${n}`; };
  const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const IDS = Object.keys(LANDS), PX = 6, SAVE = 'ten-minute-empire-1';

  const game = $('game'), map = $('map'), floor = makeFloor($('floor')), sound = makeSound(), fxc = $('fx'), fx = fxc.getContext('2d');
  let G = null, stage = 'title', paused = false, held = false, picked = null, time = 0, W = 0, H = 0, k = 1, small = false, tight = false;

  /* ================= the map: size, theme, stones ================= */

  const night = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  const at = p => floor.toScreen(p[0], p[1]);
  const INLAND = { HIS: [150, 366], MES: [856, 414] };  // on a small map these two stand clear of the edge of the glass
  const NUDGE = { GER: 10, MOE: 11, DAC: -17, MAG: -8 };                    // and these names keep clear of the shields next door
  const seat = id => at(small && INLAND[id] || LANDS[id].at);      // where a land's shield stands
  const fit = () => {
    W = map.clientWidth; H = map.clientHeight;
    if (!W || !H) return;
    small = W < 600 || innerWidth < 680; tight = small || innerWidth < 980;
    map.classList.toggle('small', small); deskKey = purseKey = '';
    floor.resize(W, H, stage === 'title' ? [-10, -10, 1000, 700] : small ? [72, 4, 928, 700] : [14, -6, 986, 696], W < H * 1.2 ? 1.35 : 1, stage === 'title');
    k = floor.scale;
    const d = Math.min(devicePixelRatio || 1, 2);
    fxc.width = W * d; fxc.height = H * d; fxc.style.width = W + 'px'; fxc.style.height = H + 'px';
    fx.setTransform(d, 0, 0, d, 0, 0);
    for (const id of IDS) {
      const t = tokens[id], [x, y] = seat(id), up = small ? ['PAN', 'MES', 'AEG'].includes(id) || (id === 'MAG' && H > 240) : y + 56 > H;
      t.row = y + (up ? -52 : 36); t.side = sideways(id, x, t.row);
      t.n.classList.toggle('up', up);
      t.n.style.left = x + 'px'; t.n.style.top = y + 'px';
    }
    for (const a of IDS) for (const b of IDS) {          // two names on one row do not run into one another
      const s = tokens[a], t = tokens[b], close = (LANDS[a].name.length + LANDS[b].name.length) * 3.7 + 4 - (seat(b)[0] + t.side - seat(a)[0] - s.side);
      if (small || a === b || Math.abs(s.row - t.row) > 12 || seat(b)[0] + t.side < seat(a)[0] + s.side || close <= 0) continue;
      s.side -= close / 2; t.side += close / 2;
    }
    for (const id of IDS) tokens[id].n.style.setProperty('--nudge', tokens[id].side.toFixed(1) + 'px');
  };
  const sideways = (id, x, top) => {                  // how far a name moves to stay on the glass and come out from behind the shield next door
    const n = LANDS[id].name.length, half = n * 3.9 + 5, inside = d => clamp(x + d, half, W - half) - x;
    if (small) return inside(0) + (NUDGE[id] || 0);
    let d = inside(0);
    for (const o of IDS) {
      const [ox, oy] = seat(o), l = x + d - n * 3.7 - 25, r = x + d + n * 3.7 + 25;
      if (o === id || top + 16 < oy - 36 || top - 2 > oy + 24 || ox <= l || ox >= r) continue;
      const step = ox - l < r - ox ? ox - l : ox - r;
      if (Math.abs(step) < 40) d = inside(d + step);
    }
    return d;
  };
  const looks = ({ held, ever, health, walls, city }) => ({ roman: held, ruin: !held && ever, health, walls, city });
  const wear = (id, from) => {                        // make the stones match a land's state
    floor.look[id] = looks(G.lands[id]);
    floor.touch(id, from);
    for (const n of IDS) if (n !== id && G.lands[n].walls && LANDS[n].near.includes(id)) floor.touch(n);
  };

  /* ================= shields on the map ================= */

  const tokens = {};
  for (const id of IDS.slice().sort((a, b) => LANDS[a].at[0] - LANDS[b].at[0])) {
    const n = make('button', 'land', $('lands'), `<svg class="crown" viewBox="0 0 30 22"><path d="M2 20L1 5l7 6 7-10 7 10 7-6-1 15z" fill="currentColor" stroke="#17131a" stroke-width="2" stroke-linejoin="round"/></svg><span class="tower"></span><span class="shield"></span><span class="flags"></span><span class="name">${LANDS[id].name}</span><svg class="fish" viewBox="0 0 26 14"><path d="M2 7C7 1 15 1 20 7L24 11M2 7C7 13 15 13 20 7L24 3" fill="none" stroke="#17131a" stroke-width="5" stroke-linecap="round"/><path d="M2 7C7 1 15 1 20 7L24 11M2 7C7 13 15 13 20 7L24 3" fill="none" stroke="#fbf7ee" stroke-width="2" stroke-linecap="round"/></svg>`);
    n.type = 'button';
    n.addEventListener('click', e => { if (e.detail === 0) pick(id); });      // keyboard; the pointer is handled on the map
    tokens[id] = { n, shield: n.querySelector('.shield'), flags: n.querySelector('.flags'), was: '' };
  }
  const threat = id => G.attacks.reduce((m, a) => a.to === id ? Math.max(m, a.str) : m, 0);
  const onTheWay = id => G.marches.reduce((n, m) => n + (m.to === id), 0);
  const needs = id => { const l = G.lands[id]; return (l.held ? threat(id) - G.defence(id) : G.grip(id) - l.armies) - onTheWay(id); };       // armies still missing there

  const drawLands = () => {
    for (const id of IDS) {
      const change = !drag || !aim ? 0 : aim === id ? drag.n + onTheWay(id) : drag.from === id ? -drag.n : 0;       // what letting go now would do
      const l = G.lands[id], t = tokens[id], d = G.defence(id) + change, there = l.armies + change, foe = l.held ? threat(id) : 0, open = l.held || l.armies > 0 || G.reachable(id), own = l.free > 0 && !G.attacks.some(a => a.to === id && G.year + a.left > l.free), fish = G.year >= FAITH[id], named = paused || !!(hint && hint.includes(id)), proud = l.ambition > 0.3 && l.armies >= G.limit();
      const key = [l.held, d, there, l.walls, foe, open, l.free, l.health, proud, picked === id, aim === id, !l.held && G.grip(id), fish, named, own].join();
      if (key === t.was) continue;
      t.was = key;
      const c = t.n.classList;
      c.toggle('wild', !l.held); c.toggle('far', !open); c.toggle('once', l.ever); c.toggle('free', l.free > 0);
      c.toggle('danger', foe > 0 && foe > d && !own); c.toggle('safe', foe > 0 && (foe <= d || own));      // own: on its own, and still will be when they arrive
      c.toggle('proud', proud); c.toggle('picked', picked === id); c.toggle('aim', aim === id); c.toggle('enough', aim === id && (l.held ? foe > 0 && d >= foe : there >= G.grip(id))); c.toggle('faith', fish); c.toggle('named', named);
      t.n.dataset.walls = l.held ? l.walls : 0; t.n.dataset.health = l.held ? l.health : 3;
      t.shield.textContent = l.free > END ? '' : l.held ? d : there ? `${there}/${G.grip(id)}` : G.grip(id);
      t.flags.innerHTML = '<i></i>'.repeat(clamp(there, 0, 6));
      t.n.tabIndex = open ? 0 : -1;
      t.n.setAttribute('aria-label', l.free > END ? `${LANDS[id].name}, ruled from Constantinople.` : l.held
        ? `${LANDS[id].name}. Strength ${d}: ${some(there, 'army', 'armies')}, ${some(l.walls, 'wall')}.${foe ? ` Under attack, strength ${foe}.` : ''}`
        : `${LANDS[id].name}, not Roman. Needs ${some(G.grip(id), 'army', 'armies')}, ${there} there.`);
    }
  };

  /* ================= attackers ================= */

  const foes = new Map();
  const path = a => {                                 // where an attack is now, where it is heading, and how far along it is
    const to = seat(a.to), from = a.from ? seat(a.from) : a.camp && CAMPS[a.camp] ? at(CAMPS[a.camp]) : to, p = clamp(1 - a.left / a.lead, 0, 1), r = small ? 32 : 42;
    const e = small ? 22 : 30, x0 = clamp(from[0], e, W - e), y0 = clamp(from[1], e + 14, H - e), dx = to[0] - x0, dy = to[1] - y0, len = Math.hypot(dx, dy) || 1;
    if (len < r * 2) return { p, x: to[0] + (to[0] > W - r - 20 ? -r : r), y: to[1] - r * 0.6, to, still: true };      // a revolt, or a road too short to march on: it waits beside the shield
    const cx = (x0 + to[0]) / 2 - dy * 0.16, cy = (y0 + to[1]) / 2 + dx * 0.16, end = Math.max(0.2, 1 - (small ? 30 : 42) / len);
    const spot = t => { const u = 1 - t; return [u * u * x0 + 2 * u * t * cx + t * t * to[0], u * u * y0 + 2 * u * t * cy + t * t * to[1]]; };
    const [x, y] = spot(p * end);
    return { p, x, y, to, spot, end };
  };
  const clash = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));      // how much two boxes overlap
  const drawFoes = () => {
    const gap = small ? 34 : 42, r = gap / 2, h = 15, boxes = [...$('foes').querySelectorAll('.float')].map(n => n.box), now = [];
    for (const id of IDS) {                           // what a name should not cover: words floating up, shields, and the names beside them
      const c = tokens[id].n.classList, [x, y] = seat(id), n = LANDS[id].name.length * 3.7, mid = x + tokens[id].side, top = y + (c.contains('up') ? small ? -42 : -52 : small ? 28 : c.contains('wild') ? 32 : 36);
      if (c.contains('far')) continue;
      boxes.push([x - r, y - r, x + r, y + r]);
      if (!small || ['picked', 'danger', 'aim', 'named'].some(q => c.contains(q))) boxes.push([mid - n, top, mid + n, top + h]);
    }
    for (const a of G.attacks) {
      let f = foes.get(a);
      if (!f) { f = make('div', 'foe' + (a.usurper ? ' own' : ''), $('foes'), `<b>${a.str}</b><span>${a.usurper ? 'Usurper' : small ? a.who.split(',')[0] : a.who}</span>`); f.wide = f.lastChild.offsetWidth; foes.set(a, f); }
      if (f.dataset.str !== String(a.str)) { f.dataset.str = a.str; f.firstChild.textContent = a.str; }
      const q = path(a);
      for (const { q: o } of now) if (Math.hypot(q.x - o.x, q.y - o.y) < gap) q.x = o.x + (q.x < o.x ? -1 : 1) * Math.sqrt(gap * gap - (q.y - o.y) ** 2);      // two hordes on one road go side by side
      now.push({ f, q }); boxes.push([q.x - r, q.y - r, q.x + r, q.y + r]);
      f.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
      f.style.setProperty('--p', q.p.toFixed(3));
    }
    if (now.length) for (const n of [$('say'), $('coach')]) if (!n.hidden) boxes.push([n.offsetLeft, n.offsetTop, n.offsetLeft + n.offsetWidth, n.offsetTop + n.offsetHeight]);
    for (const { f, q } of now) {                     // a name takes the side of its disc where it covers least, and stays there until another side is clearly better
      const w = f.wide;
      let least = 1e9, box, side;
      for (const [s, x, y] of [['up', q.x - w / 2, q.y - r - h - 2], ['low', q.x - w / 2, q.y + r + 3], ['right', q.x + r + 4, q.y - h / 2], ['left', q.x - r - 4 - w, q.y - h / 2]]) {
        const l = s === 'up' || s === 'low' ? clamp(x, 3, W - w - 3) : x, b = [l, y, l + w, y + h];
        const cost = boxes.reduce((n, o) => n + clash(b, o), 0) + (s === f.side ? -90 : s === 'up' ? 0 : 40) + (l < 2 || l + w > W - 2 || y < 2 || y + h > H - 2 ? 3000 : 0);
        if (cost < least) { least = cost; box = b; side = s; }
      }
      f.side = side; boxes.push(box);
      f.lastChild.style.transform = `translate(${(box[0] - q.x).toFixed(1)}px, ${(box[1] - q.y).toFixed(1)}px)`;
    }
    for (const [a, f] of foes) if (!G.attacks.includes(a)) { f.remove(); foes.delete(a); }
  };

  /* ================= moving paint: ships, columns, arrows, flying stones ================= */

  const bits = [];
  const burst = (id, share, force) => {               // knock stones out of a land
    if (calm) return;
    for (const [x, y, s, c] of floor.stonesOf(id)) {
      if (!c || Math.random() > share) continue;
      const [px, py] = at([x, y]), [cx, cy] = seat(id), a = Math.atan2(py - cy, px - cx);
      bits.push({ x: px, y: py, vx: Math.cos(a) * force * (0.3 + Math.random()), vy: Math.sin(a) * force * 0.5 - force * (0.5 + Math.random() * 0.8), r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: s * k * 0.85, c, life: 0.7 + Math.random() * 0.7 });
    }
  };
  const sparks = (id, n, c) => {
    if (calm) return;
    const [x, y] = seat(id);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = 60 + Math.random() * 170; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: a, vr: 9, s: 3 + Math.random() * 3, c, life: 0.35 + Math.random() * 0.35 }); }
  };

  const GRAIN = [['AEG', [[686, 584], [610, 520], [500, 486], [436, 452], [396, 404]]], ['AFR', [[338, 468], [352, 432], [374, 392]]], ['AEG', [[690, 580], [642, 500], [610, 440], [630, 396]]]];
  const along = (pts, t) => { const n = pts.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f, pts[i + 1][0] - pts[i][0]]; };
  const arrow = (x0, y0, x1, y1, width, fill, edge) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < 14) return;
    const cx = (x0 + x1) / 2 - dy * 0.14, cy = (y0 + y1) / 2 + dx * 0.14, a = Math.atan2(y1 - cy, x1 - cx), h = width * 2.1, bx = x1 - Math.cos(a) * h, by = y1 - Math.sin(a) * h;
    for (const [c, w] of [[edge, width + 5], [fill, width]]) {
      fx.strokeStyle = fx.fillStyle = c; fx.lineWidth = w; fx.lineCap = 'round'; fx.lineJoin = 'round';
      fx.beginPath(); fx.moveTo(x0, y0); fx.quadraticCurveTo(cx, cy, bx, by); fx.stroke();
      const o = (w - width) / 2;
      fx.beginPath(); fx.moveTo(x1 + Math.cos(a) * o * 1.6, y1 + Math.sin(a) * o * 1.6);
      for (const s of [2.45, -2.45]) fx.lineTo(x1 + Math.cos(a + s) * (h * 1.1 + o), y1 + Math.sin(a + s) * (h * 1.1 + o));
      fx.closePath(); fx.fill();
    }
  };
  const banner = (x, y, s) => {                       // one army on the march
    fx.fillStyle = '#17131a'; fx.fillRect(x - s * 0.1, y - s, s * 0.2, s * 2);
    fx.fillStyle = '#a51c37'; fx.strokeStyle = '#fbf7ee'; fx.lineWidth = 1.6;
    fx.beginPath(); fx.moveTo(x - s * 0.62, y - s * 0.95); fx.lineTo(x + s * 0.62, y - s * 0.95); fx.lineTo(x + s * 0.62, y + s * 0.3); fx.lineTo(x, y - s * 0.02); fx.lineTo(x - s * 0.62, y + s * 0.3); fx.closePath(); fx.fill(); fx.stroke();
  };

  const drawFx = dt => {
    fx.clearRect(0, 0, W, H);
    if (stage === 'play') {
      const u = small ? 5 : 7.5;
      GRAIN.forEach(([id, pts], j) => {               // grain ships, for as long as there is grain
        if (!G.lands[id].held || (j === 0 && G.year >= 330) || (j === 2 && G.year < 330)) return;      // from 330 Egypt feeds Constantinople, and Rome lives on Africa
        for (const o of [0, 0.5]) {
          const t = (time / (j === 1 ? 9 : 17) + o + j * 0.21) % 1, [mx, my, dir] = along(pts, t), [x, y0] = at([mx, my]), y = y0 + Math.sin(time * 2.4 + o * 9 + j) * 1.3, f = dir < 0 ? -1 : 1;
          fx.globalAlpha = Math.min(1, t * 8, (1 - t) * 8);
          fx.fillStyle = '#17131a'; fx.beginPath(); fx.moveTo(x - u, y); fx.quadraticCurveTo(x, y + u * 0.95, x + u, y - u * 0.2); fx.lineTo(x + u * 0.8, y + u * 0.45); fx.quadraticCurveTo(x, y + u * 1.1, x - u * 0.8, y + u * 0.45); fx.fill();
          fx.fillStyle = '#fbf7ee'; fx.beginPath(); fx.moveTo(x - u * 0.1 * f, y - u * 1.45); fx.quadraticCurveTo(x + u * 1.15 * f, y - u * 0.75, x - u * 0.1 * f, y - u * 0.05); fx.fill();
        }
        fx.globalAlpha = 1;
      });
      for (const a of G.attacks) {                    // the road an attack will take, and the horde itself
        const q = path(a);
        if (q.still) {
          fx.strokeStyle = '#ffc72e'; fx.lineWidth = 3; fx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 9);
          fx.beginPath(); fx.arc(q.to[0], q.to[1], (small ? 24 : 32) + 5 * Math.sin(time * 5), 0, 7); fx.stroke(); fx.globalAlpha = 1;
          continue;
        }
        fx.lineCap = 'butt';
        for (const [c, w] of [['#fbf7eecc', 6], [a.usurper ? '#6a1e86' : '#17131a', 3]]) {
          fx.strokeStyle = c; fx.lineWidth = w; fx.setLineDash([9, 7]); fx.lineDashOffset = -time * 26;
          fx.beginPath();
          for (let i = 0; i <= 12; i++) { const s = q.p * q.end + (q.end - q.p * q.end) * i / 12, [x, y] = q.spot(s); i ? fx.lineTo(x, y) : fx.moveTo(x, y); }
          fx.stroke();
        }
        fx.setLineDash([]);
        for (let i = 0; i < a.str * 2; i++) {         // two riders for each point of strength
          const s = Math.max(0, q.p * q.end - 0.05 - (i % 5) * 0.028), [x, y] = q.spot(s), row = (i % 2 ? 1 : -1) * (4 + Math.floor(i / 5) * 6) * (small ? 0.75 : 1), hop = Math.abs(Math.sin(time * 11 + i * 1.7)) * 2.6;
          fx.fillStyle = a.usurper ? '#6a1e86' : '#17131a'; fx.strokeStyle = '#fbf7eebb'; fx.lineWidth = 1;
          const z = small ? 3.2 : 4.4, X = x + row * 0.5, Y = y + row - hop;
          fx.beginPath(); fx.moveTo(X, Y - z * 1.25); fx.lineTo(X + z, Y + z * 0.8); fx.lineTo(X - z, Y + z * 0.8); fx.closePath(); fx.fill(); fx.stroke();
        }
      }
      for (const m of G.marches) {
        const p = 1 - m.left / m.dur, [x0, y0] = seat(m.from), [x1, y1] = seat(m.to), bow = Math.hypot(x1 - x0, y1 - y0) * 0.13, e = p * p * (3 - 2 * p);
        banner(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e - Math.sin(e * Math.PI) * bow - Math.abs(Math.sin(time * 14)) * 2, small ? 9 : 12);
      }
      if (hint && !drag) {                            // the opening gesture, shown by a ghost hand
        const [x0, y0] = seat(hint[0]), [x1, y1] = seat(hint[1]), t = calm ? 1 : clamp((time % 1.7) / 1.1, 0, 1), e = t * t * (3 - 2 * t), x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e;
        fx.globalAlpha = 0.92; arrow(x0, y0, x, y, small ? 6 : 8, '#ffc72e', '#17131a'); fx.globalAlpha = 1;
        if (!calm) { fx.fillStyle = '#fbf7ee'; fx.strokeStyle = '#17131a'; fx.lineWidth = 2.5; fx.beginPath(); fx.arc(x, y, small ? 9 : 12, 0, 7); fx.fill(); fx.stroke(); }
      }
      if (drag) {
        const [x0, y0] = seat(drag.from), ok = aim, [x1, y1] = ok ? seat(aim) : [drag.x, drag.y];
        arrow(x0, y0, x1, y1, small ? 8 : 10, ok ? '#a51c37' : '#57505a', '#fbf7ee');
        for (let i = 0; i < drag.n; i++) banner(drag.x + (i - (drag.n - 1) / 2) * 17, drag.y - (small ? 42 : 26), small ? 10 : 12);
      }
    }
    for (const b of bits) {
      b.life -= dt; b.vy += 620 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
      if (b.life <= 0) continue;
      fx.save(); fx.globalAlpha = Math.min(1, b.life * 3); fx.translate(b.x, b.y); fx.rotate(b.r); fx.fillStyle = b.c; fx.fillRect(-b.s / 2, -b.s / 2, b.s, b.s); fx.restore();
    }
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i].life <= 0) bits.splice(i, 1);
  };
  const float = (id, text, kind = '') => {
    const [x, y] = seat(id), n = make('div', 'float ' + kind, $('foes')), half = text.length * (small ? 4.6 : 5.4) + 4;
    n.textContent = text; n.style.left = clamp(x, half, W - half) + 'px';
    let top = Math.max(4, y - (small ? 52 : 66));
    for (const o of [...$('foes').querySelectorAll('.float')].filter(o => o !== n).sort((a, b) => b.offsetTop - a.offsetTop)) if (Math.abs(o.offsetTop - top) < n.offsetHeight + 1 && Math.abs(parseFloat(o.style.left) - parseFloat(n.style.left)) < half + o.offsetWidth / 2) top = o.offsetTop - n.offsetHeight - 2;
    n.style.top = top + 'px'; n.box = [parseFloat(n.style.left) - n.offsetWidth / 2, top, parseFloat(n.style.left) + n.offsetWidth / 2, top + n.offsetHeight];
    setTimeout(() => n.remove(), kind ? 2600 : 1600);
  };
  const beaten = (word, had, str) => small ? `${word} ${had} to ${str}` : `${word}: ${had} against ${str}`;

  /* ================= orders from the map: drag an army, or pick a land ================= */

  let press = null, drag = null, aim = null, hint = null;
  const nearest = (x, y, reach) => {
    let best = reach, hit = null;
    for (const id of IDS) {
      if (tokens[id].n.classList.contains('far')) continue;
      const [a, b] = seat(id), d = Math.hypot(a - x, b - y);
      if (d < best) { best = d; hit = id; }
    }
    return hit;
  };
  const under = (x, y) => nearest(x, y, small ? 25 : 32) || (id => id && !tokens[id].n.classList.contains('far') ? id : null)(floor.landAt(...floor.toMap(x, y))) || nearest(x, y, 48);
  const spot = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  map.addEventListener('pointerdown', e => {
    tip.hidden = true;
    if (stage !== 'play' || G.over || G.waiting || press || e.target.closest('#halt') || (e.pointerType === 'mouse' && e.button)) return;
    const [x, y] = spot(e);
    press = { id: e.pointerId, x, y, land: under(x, y) };
    try { map.setPointerCapture(e.pointerId); } catch (_) { }
  });
  map.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return letGo(e, false);      // the button came up somewhere we could not see
    const [x, y] = spot(e);
    if (!drag && press.land && G.lands[press.land].armies && !G.lands[press.land].free && Math.hypot(x - press.x, y - press.y) > (e.pointerType === 'touch' ? 14 : 9)) { drag = { from: press.land, n: 1, since: time }; sound.play('pick'); }
    if (!drag && press.land && !press.told && G.lands[press.land].held && Math.hypot(x - press.x, y - press.y) > 16) { press.told = true; say(G.lands[press.land].free ? `${LANDS[press.land].name} looks after itself now. Its armies are not yours to move.` : `There is no army in ${LANDS[press.land].name} to send.`, 'bad', 6); }
    if (!drag) return;
    drag.x = x; drag.y = y;
    const to = under(x, y), next = to && to !== drag.from && G.canMove(drag.from, to) ? to : null;      // over its own land it can be put back
    if (next !== aim) { aim = next; drag.n = 1; drag.since = time; if (aim) sound.play('tap'); }
  });
  const letGo = (e, done) => {
    if (!press || e.pointerId !== press.id) return;
    if (drag && done && aim) { for (let i = 0; i < drag.n; i++) G.move(drag.from, aim); if (picked && picked !== aim) pick(aim); }
    else if (!drag && done) pick(press.land === picked ? null : press.land);
    press = drag = aim = null;
  };
  map.addEventListener('mousedown', e => { e.preventDefault(); window.focus(); });      // the mouse must not take the keyboard to a shield, or space no longer stops the clock; but it does bring it back from the page around the game
  map.addEventListener('pointerup', e => letGo(e, true));
  map.addEventListener('pointercancel', e => letGo(e, false));
  const holdOn = () => {                              // linger over a target and the stack grows: quickly up to what is needed, slowly after that
    if (drag && aim && drag.n < G.lands[drag.from].armies && time - drag.since > (drag.n < needs(aim) ? 0.32 : 0.95)) { drag.n++; drag.since = time; sound.play('pick'); }
  };
  const pick = id => { picked = id; touched = time; deskKey = ''; sound.play('tap'); };
  const tag = make('div', '', map); tag.id = 'tag'; tag.hidden = true;
  const drawTag = () => {                             // on a small map the thumb hides the shield, so its sum is shown above the thumb
    tag.hidden = !(small && drag && aim);
    if (tag.hidden) return;
    const l = G.lands[aim], want = l.held ? threat(aim) : G.grip(aim), have = (l.held ? G.defence(aim) : l.armies) + onTheWay(aim) + drag.n;
    tag.innerHTML = `${LANDS[aim].name} <b>${have}</b>${want ? ` of ${want}` : ''}`; tag.className = want && have >= want ? 'enough' : '';
    const half = tag.offsetWidth / 2, above = drag.y > 100;
    tag.style.left = clamp(above ? drag.x : drag.x + (drag.x < W / 2 ? 46 + half : -46 - half), half + 6, W - half - 6) + 'px'; tag.style.top = (above ? drag.y - 88 : Math.max(6, drag.y - 14)) + 'px';
  };

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || stage !== 'play' || $('sheet').classList.contains('on')) return;
    const key = e.key.toLowerCase();
    if (key === 'p' || (key === ' ' && !(e.target.closest && e.target.closest('button')))) { e.preventDefault(); toggle(); }
    else if (key === 'escape') pick(null);
    else if (key === 'm') order('mint');
    else if (picked && { c: 1, a: 1, w: 1, t: 1 }[key]) order({ c: 'call', a: 'raise', w: 'wall', t: 'city' }[key]);
  });

  /* ================= the desk ================= */

  let touched = 0;                                        // when the player last did something at the desk
  $('desk').addEventListener('pointermove', () => { touched = time; });
  const letBe = () => {                                  // a land nobody has touched for a while makes room for the list of what is coming
    if (paused || held || drag || G.waiting || document.activeElement !== document.body) touched = time;
    else if (picked && time - touched > ($('place').querySelector('#orders button:hover') ? 25 : 12)) { picked = null; deskKey = ''; }
  };
  let deskKey = '', purseKey = '', pressed = false;       // a button must not be rebuilt between press and release, or the click is lost
  $('desk').addEventListener('pointerdown', () => { pressed = true; });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => setTimeout(() => { pressed = false; }, 30));
  addEventListener('click', e => { if (e.detail && stage === 'play' && !G.waiting && document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });   // a clicked button lets go of the keyboard, so that space stops the clock instead of buying again
  const drawPurse = () => {
    const gold = Math.trunc(G.gold), net = G.net(), n = G.ours(), rome = G.historyHeld(), key = [gold, net.toFixed(1), G.silver, G.mintOpen, G.canMint(), G.mintPays(), G.prices.toFixed(1), n, rome].join();
    if (key === purseKey || pressed) return;
    purseKey = key;
    const broke = net >= 0 || G.gold / -net > 12 || (G.gold > 0 && G.year + G.gold / -net > END) ? '' : G.gold < 1 ? small ? 'Army unpaid' : 'You cannot pay the army' : `Broke by ${when(G.year + G.gold / -net)}`, dear = G.prices >= 1.05 ? `Prices ×${G.prices.toFixed(1)}` : '', army = G.upkeep().toFixed(0);
    $('tally').className = n > rome ? 'ahead' : n < rome ? 'behind' : '';
    $('tally').innerHTML = `<b>${n}</b> <span>${n === 1 ? 'land' : 'lands'}</span><small>Rome had ${rome}</small>`;
    $('gold').querySelector('b').textContent = gold < 0 ? '−' + -gold : gold;
    $('gold').classList.toggle('owed', gold < 0);
    $('net').className = net < 0 ? 'down' : '';
    $('net').innerHTML = `<b>${net < 0 ? '−' : '+'}${Math.abs(net).toFixed(1)} a year.</b> ` + (small ? broke ? `<b>${broke}</b>` : dear || `Army costs ${army}` : `Taxes ${G.taxes().toFixed(0)}, army ${army}${broke ? `. <b>${broke}</b>` : dear ? `. ${dear}` : ''}`);
    const m = $('mint');
    m.hidden = !G.mintOpen;
    if (G.mintOpen) {
      m.setAttribute('aria-disabled', !G.canMint());
      m.setAttribute('aria-label', `Thin the silver for ${G.mintPays()} gold. Coins are ${G.silver}% silver`);
      m.innerHTML = `${coin(EMPERORS[G.reign].look, 44, G.silver)}<span><b>Thin the silver</b>${letter('M')}<small>${G.canMint() ? `${G.silver}% silver. Prices rise` : 'No silver left to thin'}</small></span><b>+${G.mintPays()}</b>`;
    }
  };
  const letter = key => tight ? '' : `<kbd aria-hidden="true">${key}</kbd>`;
  const unpayable = id => G.gold < 1 && G.net() < 0 && G.lands[id].armies > 0;      // no money and losing more: the only order left is to send an army home
  const ORDER = {
    call: { icon: 'march', key: 'C', make: id => { const d = G.donor(id); return { title: G.lands[id].held ? 'Call an army' : 'Send an army', sub: d ? `from ${LANDS[d].name}` : G.lands[id].held || G.helpless() ? 'none can be spared' : 'raise one first', ok: !!d }; }, go: id => { const d = G.donor(id); return d && G.move(d, id); } },
    raise: { icon: 'army', key: 'A', make: id => { const u = G.payOne(); return unpayable(id) ? { title: tight ? 'Send one home' : 'Send an army home', sub: `${tight ? '+' : 'Saves '}${u.toFixed(1)} a year`, ok: true } : { title: tight ? 'New army' : 'Raise an army', sub: `${tight ? '−' : 'Upkeep '}${u.toFixed(1)}${G.net() < u ? ', at a loss' : ' a year'}`, cost: G.cost.army() }; }, go: id => unpayable(id) ? G.dismiss(id) : G.raise(id) },
    wall: { icon: 'wall', key: 'W', make: id => ({ title: tight ? 'Walls' : G.lands[id].walls ? 'Thicker walls' : 'Build walls', sub: 'Strength +1', cost: G.cost.wall(id), full: 'Fully walled' }), go: id => G.wall(id) },
    city: { icon: 'city', key: 'T', make: id => ({ title: tight ? 'Town' : G.lands[id].city ? 'Another town' : 'Build a town', sub: `+${(LANDS[id].tax * RULES.cityTax * G.perks.tax).toFixed(1)}${tight ? '' : ' gold'} a year`, cost: G.cost.city(id), full: 'Full of towns' }), go: id => G.city(id) },
  };
  const order = kind => {
    if (stage !== 'play' || G.over || G.waiting) return;
    touched = time;
    if (kind === 'mint') { if (G.mintOpen && !G.mint()) say('There is no silver left to take out.', 'bad', 6); return; }
    if (!picked) return;
    const o = ORDER[kind].make(picked);
    if (ORDER[kind].go(picked)) return;
    if (o.cost > G.gold) say(`That costs ${o.cost} gold. ${G.gold < 0 ? 'You are in debt' : `You have ${Math.floor(G.gold)}`}.`, 'bad', 6);
  };
  const about = (id, l, next) => {                    // what the desk says of a land: money, danger, damage, and a fact
    const foe = next ? `<b>${next.now ? `${next.who} on the way` : `Next attack: ${when(next.year)}`}, ${next.str} against your ${G.defence(id)}.</b> ` : '';
    if (l.free > END) return '<b>Ruled from Constantinople.</b> It defends itself and pays you nothing.';
    if (l.free) return `<b>On its own until ${when(l.free)}.</b> It defends itself and pays you nothing. ${foe}`;
    if (!l.held) return `<b>${l.ever ? 'Lost' : 'Not Roman'}. Takes ${some(G.grip(id), 'army', 'armies')}.</b> ${l.armies ? `${l.armies === 1 ? 'One is waiting, and costs' : `${l.armies} are waiting, and cost`} you ${(l.armies * G.payOne()).toFixed(1)} a year. ` : ''}${LANDS[id].fact}`;
    return `${small ? '' : `<b>${G.landTax(id).toFixed(1)} gold a year.</b> `}${foe}${['', '<b>Nearly gone: any defeat and it falls.</b> ', '<b>Cracked: beaten by two, it falls.</b> ', ''][l.health]}${LANDS[id].fact}`;
  };
  const idle = last => G.helpless()                   // what the desk says when no land is picked and nothing is coming
    ? '<h2>The West is gone</h2><p class="fact">Constantinople looks after what is left. The clock runs faster now.</p>'
    : last && G.year > 400
    ? `<h2>${G.attacks.length ? 'Nothing more is coming for you' : 'All quiet for now'}</h2><p class="fact">${!lost().length ? 'You hold everything you ever took. Keep it until 476.' : G.year < 457.9 ? 'Get your armies ready. From 457 to 472, lost lands need two armies fewer.' : G.year < 472.5 ? 'Until 472, lost lands need two armies fewer. Which one do you want back?' : 'Hold what you have until 476.'}</p>`
    : `<h2>${small ? 'Tap a land' : 'Pick a land'}</h2><p class="fact">A shield’s number is its strength: one for each army, one for each wall. If an attack’s number is bigger, the land is raided. The bigger the gap, the worse it is: lose by four and the land is gone.</p>`;
  const drawPlace = () => {
    const id = picked, l = id && G.lands[id];
    const opts = !id || l.free ? [] : (l.held ? ['call', 'raise', 'wall', 'city'] : ['call']).map(q => [q, ORDER[q].make(id)]);
    const coming = G.coming(), next = id && coming.find(a => a.to === id && a.year - G.year < 45), soon = id || G.year < -14 ? [] : coming.slice(0, small ? 3 : 4);
    const text = id ? about(id, l, next) : soon.length ? '' : idle(!coming.length), all = coming.length && coming.every(a => a.now) && G.next >= ATTACKS.length;
    const key = [id, text, all, soon.map(a => [a.year, a.who, a.to, a.str, G.defence(a.to), a.now]), id && G.landTax(id).toFixed(1), opts.map(([q, o]) => [o.title, o.sub, o.cost, o.ok, o.cost <= G.gold])].join();
    if (key !== deskKey && !pressed) {
      deskKey = key;
      const on = document.activeElement, keep = on && on.dataset && on.closest('#place') ? on.dataset.order || 'row' : null;
      $('place').innerHTML = !id
        ? soon.length
          ? `<h2>${all ? 'The last attacks' : 'Coming up'}</h2><ol id="soon">${soon.map(a => `<li><button type="button" class="${a.now ? 'now' : ''}" data-land="${a.to}"><b>${when(a.year)}${a.now ? '<small>on the way</small>' : ''}</b><span>${tight ? a.who.split(',')[0] : a.who}<small class="${G.defence(a.to) < a.str ? 'weak' : 'strong'}">${LANDS[a.to].name} has ${G.defence(a.to)}</small></span><i>${a.str}</i></button></li>`).join('')}</ol>`
          : text
        : `<h2>${LANDS[id].name}${small && l.held && !l.free ? ` <small>${G.landTax(id).toFixed(1)} gold a year</small>` : ''}</h2><button id="back" type="button" aria-label="Close, and show what is coming">${icon('close', 20)}</button><p class="fact">${text}</p><div id="orders">${opts.map(([q, o]) => {
          const full = o.cost === null, ready = full ? false : o.cost === undefined ? o.ok : o.cost <= G.gold;
          return `<button type="button" data-order="${q}" aria-keyshortcuts="${ORDER[q].key}" class="${ready ? 'ready' : ''}${full ? 'done' : ''}" ${ready ? '' : 'aria-disabled="true"'}>${icon(ORDER[q].icon, 22)}<span>${full ? o.full : o.title}${full ? '' : `${letter(ORDER[q].key)}<small>${o.sub}</small>`}</span>${o.cost ? `<span class="cost">${o.cost}</span>` : ''}</button>`;
        }).join('')}</div>`;
      if (keep) { const b = $('place').querySelector(`[data-order=${keep}]`) || $('place').querySelector('button'); if (b) b.focus({ preventScroll: true }); }
    }
    for (const b of $('place').querySelectorAll('#orders button:not(.ready):not(.done)')) { const c = ORDER[b.dataset.order].make(id).cost; if (c) b.style.setProperty('--fill', clamp(G.gold / c, 0, 1).toFixed(2)); }
  };
  $('place').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'back') pick(null); else if (b.dataset.land) pick(b.dataset.land); else order(b.dataset.order); });
  $('mint').addEventListener('click', () => order('mint'));

  /* ================= the top slab ================= */

  let reignKey = '', yearKey = '';
  const drawTop = () => {
    const y = when(G.year);
    if (y !== yearKey) { yearKey = y; const [a, b] = y.split(' '); $('year').innerHTML = a === 'AD' ? `<span>AD</span> <b>${b}</b>` : `<b>${a}</b> <span>BC</span>`; }
    const e = EMPERORS[G.reign], key = e.name + G.silver;
    if (key !== reignKey) {
      const fresh = !reignKey.startsWith(e.name);
      reignKey = key;
      $('face').innerHTML = coin(e.look, 56, G.silver);
      $('who').textContent = e.name; $('rule').textContent = e.rule;
      if (fresh) for (const [n, c] of [[$('face'), 'flip'], [$('rule'), 'new']]) { n.classList.remove(c); void n.offsetWidth; n.classList.add(c); }
    }
    $('track').style.transform = `translateX(${($('strip').clientWidth * 0.12 - (G.year - START) * PX).toFixed(1)}px)`;
  };
  const tip = make('div', '', game); tip.id = 'tip'; tip.hidden = true;
  const span = e => { if (e.dates) return e.dates; const next = EMPERORS[EMPERORS.indexOf(e) + 1], a = when(e.from), b = when(next ? next.from : END); return a === b ? a : `${a} to ${b.replace('AD ', a.startsWith('AD') ? '' : 'AD ')}`; };
  const putTip = x => { tip.hidden = false; tip.style.left = clamp(x - tip.offsetWidth / 2, 8, innerWidth - tip.offsetWidth - 8) + 'px'; };
  const peek = (x, reach) => {                        // reach: how many years from a spear still count as pointing at it
    const r = $('strip').getBoundingClientRect(), y = G.year + (x - r.left - r.width * 0.12) / PX;
    if (y < START || y > END) { tip.hidden = true; return; }
    const e = EMPERORS.filter(q => q.from <= y).pop(), near = [...ATTACKS, ...G.extra].filter(a => Math.abs(a[0] - y) < reach).sort((a, b) => Math.abs(a[0] - y) - Math.abs(b[0] - y))[0], card = DECISIONS.find(d => Math.abs(d.year - y) < reach);
    const where = near && (near[3].split(' ').find(id => G.lands[id].held) || near[3].split(' ')[0]);
    tip.innerHTML = `<b>${e.name}</b>, ${span(e)}. ${e.line}<br><b>Rule:</b> ${e.rule}.${near ? `<br><b>${when(near[0])}: ${near[1]}, strength ${G.strength(near[1], near[2])}.</b>${near[0] > G.year ? ` Heading for ${LANDS[where].name}.` : ''}` : ''}${card ? `<br><b>${when(card.year)}: ${card.title}.</b>${card.year > G.year ? ' You will have to decide.' : ''}` : ''}`;
    putTip(x);
  };
  let tipLeft = 0;
  const stay = e => { tipLeft = e.pointerType === 'mouse' ? 1e9 : reading(tip.innerHTML); };      // under a mouse a note stays until it leaves, under a finger until it has been read
  for (const t of ['pointermove', 'pointerdown']) $('strip').addEventListener(t, e => { if (stage === 'play') { peek(e.clientX, e.pointerType === 'mouse' ? 1.7 : 4); stay(e); } });
  $('strip').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
  const meet = e => { if (stage !== 'play') return; const m = EMPERORS[G.reign]; tip.innerHTML = `<b>${m.name}</b>, ${span(m)}. ${m.line}<br><b>Rule:</b> ${m.rule}.`; putTip(e.clientX); stay(e); };
  $('reign').addEventListener('pointerenter', meet); $('reign').addEventListener('pointerdown', meet);
  $('reign').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
  const layTrack = () => {
    const x = y => (y - START) * PX;
    $('track').innerHTML = EMPERORS.map((e, i) => {
      const w = x(EMPERORS[i + 1] ? EMPERORS[i + 1].from : END) - x(e.from), c = Math.round(clamp(w - 3, 7, 26));
      return `<div class="seg${w < 34 ? ' thin' : ''}" style="left:${x(e.from).toFixed(1)}px;width:${w.toFixed(1)}px">${coin(e.look, c, 98)}${w > 38 + 6.9 * e.name.length ? e.name : ''}</div>`;
    }).join('') + [...ATTACKS, ...G.extra].map(a => [a[0], G.strength(a[1], a[2])]).map(([y, n]) => `<i class="spear${n > 4 ? ' big' : ''}" style="left:${x(y).toFixed(1)}px;height:${9 + n * 3.4}px"></i>`).join('') + DECISIONS.map(d => `<i class="vote" style="left:${x(d.year).toFixed(1)}px"></i>`).join('');
  };

  /* ================= telling the story ================= */

  /* One message at a time, and none is taken away before it can be read. When a lot happens at once the weightiest is told and the rest is left for the ending.
     weight: 0 in passing, 2 history, 3 famous history, 4 something the player must know now, 5 the sack of Rome. From 2.4 up a message waits longer for its turn.
     6 answers an order just given: it is shown at once, even while the clock is stopped. What was cut off before it could be read comes back, once. */
  const queue = [];
  let current = null, shown = 0, need = 0, clock = 0;                   // clock: seconds of story, which stop with the game so that nothing slips by while it is paused
  const reading = html => clamp(html.replace(/<span>.*?<\/span>|<[^>]*>/g, '').split(/\s+/).length / 3.5 + 1, 2.5, 9);      // seconds. A date in a span is only there to glance at
  const say = (html, kind = '', weight = 2) => { queue.push({ html, kind, weight, at: clock }); };
  const stand = (n, other) => {                       // on a phone a message and a lesson each stand at the foot of the map or in its empty corner: never in the same place, and where fewer attacks are hidden
    const soon = ATTACKS.slice(G.next).filter(a => a[0] < G.year + 14).map(a => ({ to: a[3].split(' ').find(id => G.lands[id].held), camp: a[4], left: 1, lead: 1, soon: true }));      // those that will set out while it is being read
    const all = [...G.attacks, ...soon].filter(a => a.to && !(G.lands[a.to].free > G.year));
    const hides = foot => {
      n.classList.toggle('foot', foot);
      const x = n.offsetLeft - 14, y = n.offsetTop - 14, r = x + n.offsetWidth + 28, b = y + n.offsetHeight + 28;
      return all.reduce((n, a) => { const q = path(a); return n + ([[q.x, q.y], q.to].some(([u, v]) => u > x && u < r && v > y && v < b) ? a.soon ? 1 : 3 : 0); }, 0);
    };
    const more = other.hidden ? hides(true) - hides(false) : 0;
    n.classList.toggle('foot', other.hidden ? more < 0 || (more === 0 && n.id === 'say' && !$('desk').offsetLeft) : !other.classList.contains('foot'));      // held upright, the foot is the better place for a message
  };
  const drawSay = dt => {
    clock += dt; shown += dt;
    const n = $('say');
    for (let i = queue.length - 1; i >= 0; i--) if (clock - queue[i].at > (queue[i].weight > 2.3 ? 15 : 7)) queue.splice(i, 1);
    const top = Math.max(0, ...queue.map(q => q.weight)), big = current && current.weight > 2.3, enough = top > 5 ? 0 : top > 3 && !(current && current.weight > top) ? Math.min(need, big ? 3 : 1.5) : need;
    if (!n.hidden && shown < enough) return;
    if (queue.length) {
      const s = queue.reduce((p, q) => q.weight > p.weight ? q : p);
      queue.splice(queue.indexOf(s), 1);
      if (!n.hidden && shown < need * 0.7 && s.weight > current.weight && !current.back) queue.push({ ...current, at: clock, back: true });
      current = s;
      n.innerHTML = s.html; n.className = s.kind; n.hidden = false; if (small) stand(n, $('coach')); else n.classList.toggle('foot', !$('coach').hidden); void n.offsetWidth; n.classList.add('in'); need = reading(s.html); shown = 0;
    } else if (shown > need * 1.4) n.hidden = true;
  };
  const chron = (year, html, kind) => { const n = document.createElement('li'); n.className = kind; n.innerHTML = `<b>${when(year + 0.2)}</b> ${html}`; $('chron').prepend(n); while ($('chron').children.length > 9) $('chron').lastChild.remove(); };
  const ONE = /^(Arminius|Boudica|Carausius|Tacfarinas|Radagaisus)$|revolt$/;       // one man, one woman or one revolt, not a people
  const story = (a, kind, less = 0) => { if (a.line) say(`<b>The real ${a.who.replace(/’s .*/, '').replace('Desert', 'desert')}${a.year ? `<span>, ${when(a.year)}</span>` : ''}:</b> ${a.line}`, kind, (a.famous > 1 ? 5 : a.famous ? 3 : 2) - less); };      // what this attack did in the real empire
  const wave = id => LANDS[id].near.map(n => G.lands[n]).filter(l => l.held)[0];

  const TELL = {
    march: () => sound.play('march'),
    warning: n => sound.play(n.attack.str > 4 ? 'bigwarn' : 'warn'),
    won: n => { sound.play('won'); sparks(n.land, 12, '#ffc72e'); float(n.land, n.by ? `${n.by} holds` : n.cost ? small ? 'Held, −1 army' : 'Held. One army lost' : n.close ? 'Only just!' : 'Held'); story(n.attack); chron(n.year, `<b>${n.attack.who}</b> ${n.attack.inside ? 'put down in' : 'beaten back from'} ${LANDS[n.land].name}.`, 'won'); },
    raided: n => { sound.play('raided'); burst(n.land, 0.22, 130); wear(n.land); hit(n.land); float(n.land, beaten('Raided', n.had, n.attack.str), 'bad'); story(n.attack, 'bad'); chron(n.year, `<b>${n.attack.who}</b> ${ONE.test(n.attack.who) ? 'ravages' : 'ravage'} ${LANDS[n.land].name}, ${n.attack.str} against ${n.had}.`, 'raided'); },
    lost: n => { const a = n.attack; sound.play('lost'); burst(n.land, 0.6, 230); wear(n.land); quake(); float(n.land, beaten('Lost', n.had, a.str), 'bad'); if (picked === n.land) deskKey = ''; story(a, 'bad'); chron(n.year, `<b>${LANDS[n.land].name} is lost</b> to ${ONE.test(n.who) || /’s /.test(n.who) ? '' : 'the '}${n.who}, ${a.str} against ${n.had}.`, 'lost'); },
    rolls: () => sound.play('warn'),
    nothing: n => story(n.attack, 'note', 0.6),          // nothing of yours is left there to attack, but it happened
    taken: n => { const f = wave(n.land); sound.play('taken'); wear(n.land, f && LANDS[f.id].at); float(n.land, `+${n.loot} gold`); say(`<b>${LANDS[n.land].name} is Roman.</b> ${LANDS[n.land].won || ''}`); chron(n.year, `<b>${LANDS[n.land].name}</b> conquered.`, 'taken'); },
    retaken: n => { const f = wave(n.land); sound.play('taken'); wear(n.land, f && LANDS[f.id].at); float(n.land, 'Won back'); chron(n.year, `<b>${LANDS[n.land].name}</b> won back.`, 'taken'); },
    usurper: n => { sound.play('crown'); say(`${n.why === 'nero' ? `<b>Nero is dead, with no heir.</b> The army in ${LANDS[n.land].name} crowns ${n.land === 'SYR' ? 'Vespasian' : 'Vitellius'}.` : `<b>The army in ${LANDS[n.land].name} crowns its general.</b> He marches on Rome.`} Beat him in Italia, or let him in and pay.`, 'bad', 4); chron(n.year, `The army in <b>${LANDS[n.land].name}</b> crowns its own general.`, 'raided'); },
    crowned: n => { sound.play('crown'); if (n.bill) float('ITA', `−${n.bill} gold`); say(`<b>${n.land === 'ITA' ? 'The army in Italia crowns its own general. Rome is his at once.' : 'The usurper takes Rome.'}</b> ${n.bill ? `He hands his men ${n.bill} gold, and his` : 'He finds the treasury empty. His'} armies are yours again, in Italia.${G.lands.ITA.armies >= G.limit() ? ' Spread them out.' : ''}`, 'bad', 4); chron(n.year, 'A usurper takes <b>Rome</b>.', 'raided'); },
    putdown: n => { sound.play('won'); float('ITA', 'Beaten'); say(`<b>The usurper is beaten.</b> ${n.back ? `${some(n.back, 'army comes', 'armies come')} back to you.` : 'Nothing is left of his army.'}`, '', 4); chron(n.year, 'The usurper is <b>beaten</b> outside Rome.', 'won'); },
    arrived: n => { const foe = threat(n.land); sound.play('arrive', foe ? Math.min(1, G.defence(n.land) / foe) : 0); },
    raised: n => { sound.play('raise'); sparks(n.land, 6, '#fbf7ee'); },
    walled: n => { sound.play('build'); wear(n.land); },
    citied: n => { sound.play('build'); wear(n.land); },
    healed: n => wear(n.land),
    hurt: n => { wear(n.land); hit(n.land); },
    died: n => { float(n.land, 'Plague'); hit(n.land); },
    deserted: n => { sound.play('raided'); float(n.land, small ? 'Unpaid' : 'Unpaid. Gone home', 'bad'); if (n.year - unpaid > 30) { unpaid = n.year; say(`<b>You cannot pay your soldiers.</b> They cost ${Math.ceil(n.cost)} gold a year and your taxes bring in ${Math.floor(n.tax)}. An army goes home.`, 'bad', 4); } },
    dismissed: n => { sound.play('march'); float(n.land, 'Gone home'); },
    minted: () => { sound.play('mint'); $('gold').classList.remove('up'); void $('gold').offsetWidth; $('gold').classList.add('up'); },
    free: n => { wear(n.land); float(n.land, 'On its own'); },
    decided: () => layTrack(),
    rejoined: n => { float(n.land, 'Back with Rome'); once('back', () => say('<b>Aurelian marches Gaul back into the empire.</b> Its armies are yours again, and yours to pay.', '', 4)); },
    reign: n => { sound.play('reign'); const e = n.emperor, next = EMPERORS[EMPERORS.indexOf(e) + 1]; if (e.tell !== 0 && (!next || next.from - e.from > 1.9)) say(`<b>${e.name}<span>, ${span(e)}</span>.</b> ${e.line}`, '', e.tell ? 2.5 : 1); },
    feat: n => { sound.play('taken'); say(`<b>Rome never managed this.</b> ${n.feat.did}`, 'feat', 3); },
    decision: n => ask(n.card),
    end: () => setTimeout(finale, calm ? 0 : 1600),
  };
  const hit = id => { const c = tokens[id].n.classList; c.remove('hit'); void tokens[id].n.offsetWidth; c.add('hit'); };
  const quake = () => { if (!calm) map.animate([{ transform: 'none' }, { transform: 'translate(7px,-5px)' }, { transform: 'translate(-6px,4px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'none' }], 340); };
  const tell = () => { for (const n of G.news.splice(0)) { if (TELL[n.type]) TELL[n.type](n); coachOn(n); } };

  /* ================= learning by doing ================= */

  let lesson = 0, coachLeft = 0, coachUp = 0, veteran = false, unpaid = -99;      // veteran: has finished a game, needs no lessons
  const lessons = [];                                   // [text, seconds]. A lesson that had to wait is worded when its turn comes: then text is a function, and gives nothing if the moment has passed
  const coachShow = ([text, secs]) => { const c = $('coach'), html = typeof text === 'function' ? text() : text; if (!html) return; c.innerHTML = html; c.hidden = false; if (small) stand(c, $('say')); else $('say').classList.add('foot'); coachLeft = secs; coachUp = reading(html); };
  const coachSay = (html, secs = 9, now = false) => { if (veteran) return; if (now) lessons.length = 0; if (now || $('coach').hidden) coachShow([html, secs]); else lessons.push([html, secs]); };
  const taught = new Set();
  const once = (name, f) => { if (!taught.has(name)) { taught.add(name); f(); } };
  const teach = () => {                               // the clock waits for the first conquest
    lesson = 1; held = true; hint = ['ITA', 'PAN'];
    coachSay('<b>Rome, 27 BC.</b> Three armies wait in Italia. Drag one up to Pannonia and take it.', 1e9, true);
  };
  const coachOn = n => {
    const tap = finger() ? 'tap' : 'click', who = n.attack && n.attack.who;
    if (lesson === 1 && n.type === 'taken') {
      const next = ['PAN', 'MOE'].find(q => !G.lands[q].held);
      held = false; lesson = next ? 2 : 3; hint = next ? [G.lands.ITA.armies ? 'ITA' : G.donor(next), next] : null;
      coachSay(`<b>The clock is running: one second is one year.</b>${next ? ` Now send an army to ${LANDS[next].name}.` : ''}`, 12, true);
    } else if (lesson === 2 && n.type === 'taken') { lesson = 3; hint = null; $('coach').hidden = true; }
    if (n.type === 'warning' && who === 'Sugambri') {
      if (lesson === 2) { lesson = 3; hint = null; }
      coachSay(() => { const d = G.defence('GER'); return G.attacks.includes(n.attack) && `<b>Raiders are coming for Germania.</b> They are a 1. Your shield there is a ${d}${d ? ', so it will hold.' : '. Drag an army in.'}`; }, 8);
    }
    if (n.type === 'warning' && who === 'Illyrian revolt') coachSay(() => {
      const d = G.defence('PAN');
      return G.attacks.includes(n.attack) && `<b>Pannonia is rising: a 3.</b> ${d >= 3 ? `Your shield there is a ${d}, so it will hold.` : `Drag armies in${G.gold >= G.cost.army() ? `, or ${tap} Pannonia and raise one there.` : ' until its shield says 3.'}`}`;
    }, 9);
    if (n.type === 'warning' && who === 'Judaean revolt') once('strip', () => coachSay(`<b>Watch the strip at the top.</b> Spears are attacks, diamonds are choices. ${finger() ? 'Tap' : 'Point at'} one.`, 8));
    if (n.type === 'usurper' && n.why === 'nero') once('nero', () => coachSay('<b>This one was history: you could not stop it.</b> But four armies in one land for ten years will start your own.', 9));
    if (n.type === 'usurper' && !n.why) once('civil', () => coachSay('<b>Civil war.</b> Too many armies stood in one land for ten years. Spread them out.', 8));
    if ((n.type === 'won' || n.type === 'raided') && who === 'Sugambri') coachSay(`<b>You have gold. ${finger() ? 'Tap' : 'Click'} a land to spend it there.</b> Armies cost money every year. Walls do not. Towns pay you back.`, 11);
    if (n.type === 'raided') once('crack', () => coachSay(() => { const l = G.lands[n.land]; return l.held && l.health < 3 && `<b>Raided, not lost.</b> But the shield is cracked. ${l.health > 1 ? 'Beaten by two' : 'Beaten again'} before it heals, ${LANDS[l.id].name} falls.`; }, 9));
    if (n.type === 'reign' && n.emperor.name === 'Claudius') once('britain', () => { if (!G.lands.BRI.held) coachSay('<b>New lands are easier to take under Claudius.</b> The dashed shields can be conquered. Britannia, perhaps?', 8); });
    if (n.type === 'reign' && n.emperor.name === 'Maximinus Thrax') once('crisis', () => coachSay(`<b>Here it comes: ${small ? 'fifty bad years' : 'fifty years, thirteen invasions'}.</b> Three armies in one land can now revolt. ${small ? 'Orders work while paused' : pauses()}.`, 11));
    if (n.type === 'reign' && n.emperor.name === 'Aurelian') {
      const id = lost().filter(G.reachable).sort((a, b) => G.grip(a) - G.grip(b) || LANDS[b].tax - LANDS[a].tax)[0];
      if (id) once('aurelian', () => coachSay(`<b>Now win them back.</b> Until 275, lost lands need two armies fewer. ${LANDS[id].name} takes ${some(G.grip(id), 'army', 'armies')}.`, 5, true));
    }
    if (n.type === 'reign' && n.emperor.name === 'Avitus' && lost().length && !G.helpless()) once('chance', () => coachSay('<b>A last chance.</b> From 457 to 472, lost lands need two armies fewer. Which one do you want back?', 8, true));
    if (n.type === 'won' && n.cost) once('big', () => coachSay('<b>Red spears are big attacks.</b> Even when you win, one army does not come back.', 8));
    if (n.type === 'reign' && G.mintOpen && G.net() < 0) once('pay', () => coachSay(`<b>Your armies now cost more than your taxes bring in.</b> Towns bring in more.${small && G.year < 205 ? '' : ' Thinner silver only buys time.'}${G.year > 81 && G.year < 205 ? ' In 211 pay goes up again.' : ''}`, 9));
    if (n.type === 'lost') once('lost', () => coachSay(() => G.year < 470 && !G.lands[n.land].held && `<b>You can win ${LANDS[n.land].name} back.</b> Drag ${some(G.grip(n.land), 'army', 'armies')} in, and the land is yours again.`, 7));
  };
  const lost = () => IDS.filter(id => G.lands[id].ever && !G.lands[id].held);
  const finger = () => small || matchMedia('(pointer: coarse)').matches;      // a tablet has the room of a laptop, but no mouse and no space bar
  const pauses = () => `${finger() ? 'The pause button' : 'The space bar'} stops the clock, and you can still give orders`;
  const many = n => ['No armies', 'One army', 'Two armies', 'Three armies', 'Four armies', 'Five armies'][n] || 'A crowd of armies';
  const notice = () => {                              // things that go wrong slowly
    if (lessons.length || (!$('coach').hidden && coachUp > 0)) return;      // a lesson that cannot be shown now may have lost its point by the time it can
    for (const id of IDS) {
      const l = G.lands[id];
      if (l.ambition > 0.35 && l.armies >= G.limit()) once('crowd', () => coachSay(() => l.armies >= G.limit() && `<b>${many(l.armies)} in ${LANDS[id].name}: their general is getting ideas.</b> Move ${['one', 'two', 'three'][l.armies - G.limit()] || 'most'} out before ten years are up, or he will ${id === 'ITA' ? 'take the throne' : 'march on Rome'}.`, 9));
      if (l.waited > 12) once('wait', () => coachSay(() => l.waited > 0 && `<b>${many(l.armies)} ${l.armies === 1 ? 'is' : 'are'} waiting outside ${LANDS[id].name}.</b> It takes ${G.grip(id)}. Send more, or drag ${l.armies === 1 ? 'it' : 'them'} home: ${l.armies === 1 ? 'it costs' : 'they cost'} ${(l.armies * G.payOne()).toFixed(0)} gold a year.`, 9));
    }
  };
  const drawCoach = dt => {
    if ($('coach').hidden || held) return;
    coachLeft -= dt; coachUp -= dt;
    if (lessons.length && coachUp <= 0) coachShow(lessons.shift());
    else if (coachLeft <= 0) { $('coach').hidden = true; if (lesson === 2) { lesson = 3; hint = null; } }
  };

  /* ================= sheets ================= */

  /* A card can open under a finger that is busy on the map. A press that began before the card had been up for a moment does not count, so nothing is answered or skipped by accident. */
  let opened = 0, pressAt = -1e9;
  addEventListener('pointerdown', () => { pressAt = performance.now(); }, true);
  $('sheet').addEventListener('click', e => { if (stage !== 'title' && e.detail && pressAt < opened + 600 && performance.now() - pressAt < 1500) { e.stopPropagation(); e.preventDefault(); } }, true);
  const sheet = (html, dim = true) => { opened = performance.now(); const s = $('sheet'); s.innerHTML = html; s.className = 'on' + (dim ? ' dim' : ''); behind(dim); const h = dim && s.querySelector('h2'); if (h) { h.tabIndex = -1; setTimeout(() => h.focus({ preventScroll: true }), 60); } };
  const behind = off => { for (const id of ['top', 'map', 'desk']) $(id).inert = off; };
  const shut = () => { $('sheet').className = ''; $('sheet').innerHTML = ''; behind(false); };

  const ask = card => {
    press = drag = aim = null;
    sound.play('card');
    const keys = ['a', 'b', 'c'].filter(q => card[q]), purse = Math.max(0, Math.floor(G.gold));
    const hint = ({ go, hint }) => go.march ? G.rebel() ? `The army in ${LANDS[G.rebel()].name} marches on Rome` : 'They have no army to march on Rome with' : G.gift(go) && !G.lands[G.gift(go)].held ? hint.replace(' gets ', ' is won back, with ') : hint;
    const afford = go => go.gold < 0 ? purse + go.gold < 0 ? `. You have ${purse}, so you would owe the rest` : `. You have ${purse}` : '';
    sheet(`<div class="slab" role="dialog" aria-modal="true" aria-labelledby="q"><div class="when">${when(card.year)}</div><h2 id="q">${card.title}</h2><p>${card.text}</p><div class="picks">${keys.map(q => `<button class="go" type="button" data-pick="${q}">${card[q].label}<small>${hint(card[q])}${afford(card[q].go)}</small></button>`).join('')}</div></div>`);
    for (const b of $('sheet').querySelectorAll('[data-pick]')) b.onclick = () => {
      const q = b.dataset.pick;
      sound.play('coin');
      G.decide(q);
      sheet(`<div class="slab" role="dialog" aria-modal="true" aria-labelledby="q"><div class="when">${when(card.year)}</div><h2 id="q">${card[q].label}</h2><div class="truth"><b>What really happened</b><p>${card.truth}</p></div><div class="picks"><button class="go" type="button" id="on">Carry on</button></div></div>`);
      held = true;
      $('on').onclick = () => { shut(); held = false; if (card.opens) once('mint', () => coachSay('<b>You can now thin the silver whenever you need gold.</b> Press the coin by your treasury. Everything you buy costs more from then on.', 9)); if (card.tax) once('pause', () => coachSay(`<b>Five attacks in ten years are on their way.</b> ${pauses()}.`, 9)); };
    };
  };

  const RANKS = [
    [14, 'Augustus', 'He asked his friends, on his last day, whether he had played his part well. You did.'],
    [12, 'Trajan', 'For centuries the Senate wished each new emperor to be luckier than Augustus and better than Trajan.'],
    [10, 'Aurelian', 'He put a broken empire back together in five years. His coins call him Restorer of the World.'],
    [8, 'Diocletian', 'You held it together by sheer stubbornness. He retired to grow cabbages. You have earned yours.'],
    [6, 'Theodosius', 'The last man to rule it all. He managed four months of it.'],
    [3, 'Honorius', 'He sat safe in the marshes of Ravenna while Rome was sacked. The chicken was fine.'],
    [0, 'Romulus Augustulus', 'The last emperor in the West. He was sent off to a villa by the sea, with a pension.'],
  ];
  const reason = early => {                           // what your empire died of, in the words of a historian with a grudge
    const c = G.count, gold = Math.floor(G.gold), fell = id => { const x = G.log.filter(q => q.kind === 'lost' && q.land === id).pop(); return !G.lands[id].held && x ? when(x.year) : null; };
    if (early) return 'running out of lands before the Goths ran out of horses';
    if (G.result.held >= 12) return null;
    if (gold > 250) return `falling with ${gold} gold still in the treasury`;
    if (c.crowned > 2) return `letting ${c.crowned} of your own generals take the throne`;
    if (c.minted > 5) return `thinning the silver ${c.minted} times`;
    if (fell('AFR')) return `losing Africa in ${fell('AFR')}, and the grain and the taxes with it`;
    if (fell('GER')) return `leaving the Rhine open in ${fell('GER')}`;
    if (fell('ITA')) return `losing Italia in ${fell('ITA')}, which is hard to come back from`;
    if (c.civil > 4) return `${c.civil} civil wars`;
    return 'too much frontier and too few armies';
  };
  const chart = w => {
    const h = 190, l = 26, b = 24, X = y => l + (y - START) / (END - START) * (w - l - 4), Y = n => 22 + (1 - n / 15) * (h - b - 22);
    const step = pts => pts.map(([y, n], i) => `${i ? 'L' : 'M'}${X(y).toFixed(1)} ${i ? Y(pts[i - 1][1]).toFixed(1) : Y(n).toFixed(1)}L${X(y).toFixed(1)} ${Y(n).toFixed(1)}`).join('');
    const his = []; for (let y = START; y < 476; y += 1) his.push([y, G.historyHeld(y)]);
    const name = (t, y, pts, up, c) => { const n = pts.reduce((p, q) => Math.abs(q[0] - y) < Math.abs(p[0] - y) ? q : p); return `<text x="${Math.max(l + 22, X(n[0]))}" y="${Y(n[1]) + (up || n[1] < 2 ? -9 : 21)}" text-anchor="middle" font-size="18" font-weight="800" fill="${c}" style="paint-order:stroke;stroke:var(--slab);stroke-width:5px">${t}</text>`; };
    const you = G.curve, mid = 330, yv = you.reduce((p, q) => Math.abs(q[0] - mid) < Math.abs(p[0] - mid) ? q : p)[1], hv = G.historyHeld(mid);
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Lands held over time, yours against the real empire">${[0, 5, 10, 15].map(n => `<path d="M${l} ${Y(n)}H${w}" stroke="var(--line)"/><text x="${l - 7}" y="${Y(n) + 5}" text-anchor="end" font-size="15" fill="var(--soft)">${n}</text>`).join('')}${(w < 500 ? [1, 200, 400] : [1, 100, 200, 300, 400]).map(y => `<text x="${X(y)}" y="${h - 3}" text-anchor="middle" font-size="15" fill="var(--soft)">AD ${y}</text>`).join('')}<path d="${step(his)}L${X(476)} ${Y(0)}L${X(START)} ${Y(0)}Z" fill="var(--soft)" opacity=".22"/><path d="${step(his)}" fill="none" stroke="var(--soft)" stroke-width="2.5"/><path d="${step(you)}" fill="none" stroke="var(--red)" stroke-width="4" stroke-linejoin="round"/>${name('You', mid, you, yv >= hv, 'var(--red)')}${name('Rome', mid, his, yv < hv, 'var(--soft)')}</svg>`;
  };
  let mine = { best: 0, feats: [] };                  // the best so far, remembered here too in case the browser stores nothing
  const finale = () => {
    stage = 'end'; veteran = true; sound.music(false); sound.play('end');
    const r = G.result, real = IDS.filter(id => REAL[id].some(([a, b]) => 475.9 >= a && 475.9 < b)), rank = RANKS.find(x => r.held >= x[0]), early = G.year < 470;
    const lines = [...G.log.filter(x => x.kind !== 'desert'), ...NOTES.filter(n => n[0] <= G.year).map(([year, text]) => ({ year, text: `Meanwhile: ${text.replace(/\.$/, '')}` }))].sort((a, b) => a.year - b.year);
    let best = mine.best, before = mine.feats;
    mine = { best: Math.max(best, r.held), feats: FEATS.filter(f => G.feats[f.id] || before.includes(f.id)).map(f => f.id) };
    try {
      best = Math.max(best, +localStorage.getItem(SAVE + '-best') || 0); before = [...before, ...(localStorage.getItem(SAVE + '-feats') || '').split(' ')];
      localStorage.setItem(SAVE + '-best', Math.max(best, r.held)); localStorage.removeItem(SAVE);
      localStorage.setItem(SAVE + '-feats', FEATS.filter(f => G.feats[f.id] || before.includes(f.id)).map(f => f.id).join(' '));
    } catch (_) { }
    const feats = FEATS.filter(f => G.feats[f.id]).length, why = reason(early);
    sheet(`<div class="slab ending" role="dialog" aria-modal="true" aria-labelledby="q"><div class="when">${early ? when(G.year) : '4 September 476'}</div>
      <h2 id="q">${early ? 'Nothing is left to rule' : r.held > real.length ? 'You did better than Rome' : r.held === real.length ? 'You did as well as Rome' : 'Rome did better'}</h2>
      <p>${early ? `Your last land fell in ${when(G.year)}. The real empire lasted longer.` : '<b>The real Rome:</b> A general, Odoacer, pensions off the West’s last emperor, Romulus Augustulus, a boy with the names of the first king and first emperor. The Senate tells Constantinople that one emperor is enough. People call that the fall of Rome. The East lasted until 1453: sixteen more minutes, at this speed.'}</p>
      <div class="maps"><figure><canvas id="yours"></canvas><figcaption><b>${r.held} of 15</b><br>Your empire in ${early ? when(G.year) : '476'}</figcaption></figure><figure><canvas id="theirs"></canvas><figcaption><b>${real.length} of 15</b><br>The real one in 476</figcaption></figure></div>
      <p><b>You ruled like ${rank[1]}.</b> ${rank[2]}</p>
      <p style="margin-top:10px">${why ? `In 1984 the historian Alexander Demandt listed 210 reasons people have given for the fall of Rome. <b>Yours is number 211: ${why}.</b>` : 'In 1984 the historian Alexander Demandt listed 210 reasons people have given for the fall of Rome. <b>You needed none of them.</b>'}</p>
      <div class="picks"><button class="go" type="button" id="again">Play again</button><button class="go quiet" type="button" id="copy">Copy your result</button><claude-share hidden><button class="go quiet" type="button">Share the game</button></claude-share></div>
      ${best ? `<p style="margin-top:12px">Your best before this: ${best} of 15. The same attacks come in the same years every time, and now you know them.</p>` : '<p style="margin-top:12px">The same attacks come in the same years every time. Now you know some of them.</p>'}
      ${chart(Math.min(800, innerWidth - (small ? 56 : 92)))}
      <h3>Things Rome never managed</h3><p class="count">You did ${feats} of ${FEATS.length}${before.filter(x => x).length ? `, and ${FEATS.filter(f => G.feats[f.id] || before.includes(f.id)).length} across all your games` : ''}.</p>
      <ul class="feats">${FEATS.map(f => `<li class="${G.feats[f.id] ? 'did' : before.includes(f.id) ? 'once' : ''}">${icon(G.feats[f.id] ? 'yes' : 'no', 20)}${f.text}<span>${G.feats[f.id] ? 'Done' : before.includes(f.id) ? 'Done in an earlier game' : 'Not yet'}</span></li>`).join('')}</ul>
      <h3>What is real here</h3>
      <p class="small"><b>Real:</b> every attack and its year, every emperor, and what each card says really happened. <b>Made up:</b> some of the other answers, each emperor’s rule, the numbers, where raiders go next, and one army guarding a whole country. <b>Arguable:</b> how much Rome really held in a given year. The grey line is a fair estimate, and historians would quarrel with it.</p>
      <h3>Your five centuries, and the real ones</h3><ul class="all">${lines.map(x => `<li><i>${when(x.year)}</i>${x.text}.${x.line ? `<small>${x.kind === 'choice' ? '' : 'Really: '}${x.line}</small>` : ''}</li>`).join('')}</ul></div>`);
    const mini = (id, f) => { const c = $(id), m = makeFloor(c), w = c.parentNode.clientWidth; m.setNight(night()); for (const q of IDS) m.look[q] = f(q); m.resize(w, Math.round(w * 0.71), [14, -6, 986, 696]); };
    mini('yours', q => looks(G.lands[q]));
    mini('theirs', q => ({ roman: real.includes(q), ruin: !real.includes(q) && REAL[q].length > 0 && q !== 'MAG', health: 3, walls: 0, city: 0 }));
    $('sheet').scrollTop = 0;
    $('again').onclick = () => { sound.start(); begin(); };
    $('copy').onclick = async () => {
      const t = `Ten-minute empire: I held ${r.held} of 15 lands in AD ${Math.floor(G.year)}. The real Rome held ${real.length}. I ruled like ${rank[1]}.`;
      try { await navigator.clipboard.writeText(t); $('copy').textContent = 'Copied'; } catch (_) {
        const a = $('result') || make('textarea', '', $('copy').parentNode); a.id = 'result'; a.value = t; a.readOnly = true; a.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch (_) { }
        if (ok) a.remove();
        $('copy').textContent = ok ? 'Copied' : 'Copy it from here';
      }
    };
  };

  /* ================= the opening: the real five centuries, twenty years a second ================= */

  let reel = START, reelWas = {};
  const ghost = make('div', '', game); ghost.id = 'ghost';
  const opening = () => {
    stage = game.dataset.stage = 'title'; ghost.hidden = false;
    let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE)); veteran = !!localStorage.getItem(SAVE + '-best'); } catch (_) { }
    if (saved && !(saved.year > START + 5 && saved.year < END - 5)) saved = null;
    sheet(`<div id="opening"><h1>Ten-minute empire</h1><p>You are every emperor of Rome, from the first to the last. One second is one year. Every invasion really happened, and it comes in the year it really came. By 476 the real Rome had 6 of these 15 lands left. Can you do better?</p><div class="row"><button class="go" type="button" id="begin">Begin in 27 BC</button>${saved ? `<button class="go quiet" type="button" id="resume">Carry on from ${when(saved.year)}</button>` : ''}</div></div>`, false);
    $('begin').onclick = () => { sound.start(); begin(); };
    if (saved) $('resume').onclick = () => { sound.start(); begin(saved); };
    reel = calm ? 117 : START;
    for (const id of IDS) floor.look[id] = { roman: false, ruin: false, health: 3, walls: 0, city: 0 };
    reelWas = {};
    fit();
  };
  const playReel = dt => {
    if (!calm) reel += dt * (reel > 475 ? 1 : 21);
    if (reel > 479) { reel = START; for (const id of IDS) { floor.look[id] = { roman: false, ruin: false, health: 3, walls: 0, city: 0 }; floor.touch(id); } reelWas = {}; }
    const y = Math.min(reel, 475.9);
    for (const id of IDS) {
      const now = REAL[id].some(([a, b]) => y >= a && y < b);
      if (!!reelWas[id] === now) continue;
      const near = LANDS[id].near.find(n => reelWas[n]);
      floor.look[id] = { roman: now, ruin: !now, health: 3, walls: 0, city: 0 };
      if (!now) burst(id, 0.35, 170);
      floor.touch(id, near ? LANDS[near].at : null);
      reelWas[id] = now;
    }
    const t = when(Math.min(reel, 476));
    if (ghost.dataset.t !== t) { ghost.dataset.t = t; ghost.innerHTML = `${t}<small>${REEL_NOTE.find(n => y < n[0])[1]}</small>`; }
  };
  const REEL_NOTE = [[60, 'the real empire grows'], [117, 'and grows'], [235, 'a long peace, more or less'], [275, 'then it breaks into three'], [376, 'and is put back together'], [470, 'and comes apart'], [1e9, 'what really happened']];

  /* ================= starting, stopping, keeping time ================= */

  const halt = on => {
    if (stage !== 'play') return;
    paused = on;
    $('pause').setAttribute('aria-pressed', on);
    $('pause').innerHTML = icon(on ? 'play' : 'pause', 22);
    $('halt').hidden = !on;
    sound.music(!on);
  };
  const toggle = () => { sound.start(); halt(!paused); };      // from a click or a key, the only moments a browser lets sound begin
  $('pause').onclick = $('halt').onclick = toggle;
  $('mute').onclick = () => { const on = sound.toggle(); $('mute').innerHTML = icon(on ? 'loud' : 'mute', 24); $('mute').setAttribute('aria-pressed', !on); };
  $('mute').innerHTML = icon('loud', 24); $('pause').innerHTML = icon('pause', 22);

  const begin = saved => {
    G = newGame(saved);
    globalThis.empire = G;                            // handy in the console, and for the test harness
    stage = game.dataset.stage = 'play'; ghost.hidden = true;
    shut(); picked = null; held = false; noted = 0; tip.hidden = true; lesson = 3; hint = null; queue.length = lessons.length = bits.length = 0; unpaid = -99; alone = false; taught.clear();
    for (const f of foes.values()) f.remove(); foes.clear();
    $('say').hidden = $('coach').hidden = true; $('chron').innerHTML = '';
    deskKey = purseKey = reignKey = yearKey = '';
    for (const id of IDS) { tokens[id].was = ''; floor.look[id] = looks(G.lands[id]); }
    layTrack(); fit(); halt(false);
    if (!saved && !veteran) teach(); else if (G.waiting) ask(G.waiting);
  };

  let last = 0, kept = 0, noted = 0, alone = false;
  const frame = t => {
    requestAnimationFrame(frame);                       // asked for first, so that one bad frame cannot stop the game
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; time += dt;
    if (stage === 'title') playReel(dt);
    else if (G) {
      if (stage === 'play') {
        const pace = drag ? dt * 0.4 : dt;                // time runs slowly while an army is in your hand
        const over = G.helpless();                        // the West is gone and the East looks after itself: no order is left to give, so do not make the player wait
        if (over && !alone && !G.over) { alone = true; say('<b>The West is gone.</b> Constantinople carries on, without you.', 'bad', 4); }
        if (!paused && !G.waiting) held ? G.walk(pace) : G.step(over ? pace * 4 : pace);
        while (NOTES[noted] && G.year >= NOTES[noted][0]) {
          const [y, text, land, must] = NOTES[noted];
          if (G.year - y > 5) { noted++; continue; }        // too late to be news
          if (!must && (queue.length || !$('say').hidden || !$('coach').hidden)) break;
          noted++;
          if (land && !G.lands[land].held) continue;
          say(`<b>Meanwhile:</b> ${text}`, 'note', must ? 2.8 : 0); chron(y, text, 'note');
        }
        if ((tipLeft -= dt) <= 0) tip.hidden = true;
        letBe();
        const quiet = paused || G.waiting || $('sheet').classList.contains('on') ? 0 : dt;
        holdOn(); tell(); notice(); drawCoach(quiet); drawSay(quiet); drawFoes(); drawTag(); drawTop(); drawPurse(); drawPlace();
        const worst = G.attacks.reduce((m, a) => Math.max(m, a.str - G.defence(a.to)), 0);
        sound.mood(clamp(G.attacks.length * 0.16 + worst * 0.14 + (G.year > 235 && G.year < 285 ? 0.25 : G.year > 395 ? 0.2 : 0), 0, 1));
        if (time - kept > 5 && !G.over) { kept = time; try { localStorage.setItem(SAVE, JSON.stringify(G.save())); } catch (_) { } }
      }
      drawLands();
    }
    floor.tick(dt);
    drawFx(dt);
  };

  new ResizeObserver(fit).observe(map);
  const dress = () => { floor.setNight(night()); floor.paint(); };
  new MutationObserver(dress).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', dress);
  addEventListener('visibilitychange', () => { if (stage !== 'play' || G.over) return; if (document.hidden && !held) halt(true); else sound.music(!document.hidden && !paused); });

  floor.setNight(night());
  const start = data => { opening(); if (data && data.save) { begin(data.save); if (!G.waiting) halt(true); } requestAnimationFrame(frame); };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => stage === 'play' && G && !G.over ? { save: G.save() } : {});
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}

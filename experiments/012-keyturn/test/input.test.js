// How fingers feel: real camera, real models, real match; only the renderer and the screen are missing.
import test from 'node:test';
import assert from 'node:assert/strict';

let clock = 1e5;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
const { GameView } = await import('../game/src/view/view.js');
const { CameraRig } = await import('../game/src/view/arena-camera.js');
const { makeUnit } = await import('../game/src/view/models.js');
const { Vector3 } = await import('../game/vendor/three.module.min.js');
const { Match } = await import('../game/src/match.js');
const { Input } = await import('../game/src/ui/input.js');
const { UNITS } = await import('../game/src/sim/data.js');
const { X, Z, cellAt, dist } = await import('../game/src/sim/hex.js');

const HEIGHT = {}; for (const t in UNITS) HEIGHT[t] = makeUnit(t, 0).height;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DECK = ['rifle', 'rocket', 'bastion', 'dingo', 'hailstorm', 'wasp'];
let last = null;
// The closed phone in Safari: the smallest hexes there are.
function game({ w = 382, h = 580, top = 60, bottom = 115, map = 'flats', commander = 'voss' } = {}) {
  const v = Object.create(GameView.prototype); v.rig = new CameraRig(); v.rig.calm = true; v.arena = {}; v.units = new Map(); v.frame = () => {};
  v.rig.setViewport({ w, h, insets: { top, right: 0, bottom, left: 0 }, snap: true });
  const m = new Match({ cfg: { map, seed: 5, sides: [{ deck: DECK, commander }, { deck: DECK }] }, info: {}, view: v });
  v.rig.stage?.(m.sim.map); v.rig.intro = 1; v.rig.update(0); v.map = m.sim.map; v.sim = m.sim; v.ui = m.ui; m.sim.s.silo.t = 1e6; m.sim.s.crate.t = 1e6;
  const seen = {}, hud = { origin: { x: 0, y: 0 }, root: new EventTarget(), isOver: (x, y) => y >= h - bottom || y <= top, showInfo() {}, press() {}, toggleAll: () => m.selectAll(), lasso: (b) => { seen.box = b; }, dragTag: (d) => { seen.tag = d ? d.text : null; }, dragGhost: (t) => { seen.ghost = t; } };
  last?.destroy();
  const canvas = Object.assign(new EventTarget(), { setPointerCapture() {} }), input = last = new Input(canvas, m, hud), cmds = [];
  m.on('command', ({ cmd }) => cmds.push(cmd));
  const fire = (on, type, x, y, id) => { const e = new Event(type, { cancelable: true }); Object.assign(e, { clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' }); on.dispatchEvent(e); };
  const sync = () => { for (const u of m.sim.s.units) { const p = v._place(u, new Vector3()), r = v.units.get(u.id) || { id: u.id, type: u.type, side: u.side, height: HEIGHT[u.type], y: UNITS[u.type].layer === 'air' ? 1.5 : 0, cx: p.x, cz: p.z }; r.px = r.cx; r.pz = r.cz; r.x = r.cx = p.x; r.z = r.cz = p.z; v.units.set(u.id, r); } for (const id of [...v.units.keys()]) if (!m.sim.unit(id)) v.units.delete(id); };
  let pid = 1;
  const g = {
    m, sim: m.sim, v, hud, input, seen, cmds,
    put: (side, type, cell) => { const u = m.sim._spawn(side, type, cell); sync(); return u; },
    run: (ms) => { clock += ms; for (let i = 0; i < ms / 50; i++) { m.advance(0.05); sync(); } hud.onFrame(0.2); },
    hex: (c) => { const p = v.project(c); return [p.x, p.y]; },
    body: (u) => { const p = v.rig.toScreen(new Vector3(v.units.get(u.id).x, 0.4 + v.units.get(u.id).y, v.units.get(u.id).z), {}); return [p.x, p.y]; },
    down: ([x, y], id = pid++) => { fire(canvas, 'pointerdown', x, y, id); return id; },
    move: (id, [x, y]) => fire(window, 'pointermove', x, y, id),
    up: (id, [x, y], ms = 80) => { clock += ms; fire(window, 'pointerup', x, y, id); },
    tap: (p, ms) => g.up(g.down(p), p, ms),
    drag: (a, b, ms = 500) => { const id = g.down(a); for (let i = 1; i <= 5; i++) g.move(id, [a[0] + ((b[0] - a[0]) * i) / 5, a[1] + ((b[1] - a[1]) * i) / 5]); const tag = seen.tag; g.up(id, b, ms); return tag; },
    // Nothing of any gesture may outlive it.
    clean: () => { assert.equal(input.live.size, 0); assert.equal(input.dragger, null); for (const k of ['preview', 'deploy', 'ability']) assert.equal(m.ui[k], null, k); for (const k of ['box', 'tag', 'ghost']) assert.ok(!seen[k], k); },
  };
  g.cancel = (id) => fire(window, 'pointercancel', 0, 0, id);
  // A finger on the console: a card, 'ability', 'all', or bare metal at a given spot.
  const part = (what) => { const n = { setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, right: w, top: h - bottom, bottom: h }), dataset: UNITS[what] ? { card: what } : { [what]: 'x' }, classList: { contains: (c) => c === what } }; n.closest = (q) => (q.includes(what === 'h-top' ? '.h-top' : UNITS[what] ? '[data-card]' : `[data-${what}]`) ? n : null); return n; };
  g.press = (what, [x, y] = [w / 2, h - 20]) => { const id = pid++, e = new Event('pointerdown', { cancelable: true }); Object.defineProperty(e, 'target', { value: part(what) }); Object.assign(e, { clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch' }); hud.root.dispatchEvent(e); return id; };
  g.hit = (what, p = [w / 2, h - 20], ms = 80) => g.up(g.press(what, p), p, ms);
  return g;
}
const at = cellAt, off = ([x, y], dx, dy) => [x + dx, y + dy];

test('close to a tie between ours and theirs, a tap selects and does not attack', () => {
  const g = game(), a = g.put(0, 'rifle', at(3, 4)), b = g.put(0, 'bastion', at(5, 4)), e = g.put(1, 'bastion', at(6, 4));
  g.m.select([a.id]); const p = g.body(b), q = g.body(e), mid = (f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
  g.tap(mid(0.5)); assert.deepEqual([...g.m.selection], [b.id]); assert.equal(g.cmds.length, 0);
  g.m.select([a.id]); clock += 1000; g.tap(mid(0.9)); assert.equal(g.cmds.at(-1).target, e.id, 'a tap that is plainly on the enemy still attacks');
});

test('in a crowd with aircraft, picking another of ours hardly ever becomes an order', () => {
  let seed = 3, orders = 0, n = 0; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), any = (l) => l[Math.floor(R() * l.length)];
  for (let k = 0; k < 30; k++) {
    const g = game(), cells = [...Array(95).keys()].filter((c) => dist(c, at(5, 4)) <= 2 && !g.sim.map.blocked[c]), mix = () => [...cells].sort(() => R() - 0.5), gnd = mix(), air = mix();
    for (let i = 0; i < 10; i++) g.put(i % 2, any(['rifle', 'rocket', 'dingo', 'bastion']), gnd[i]);
    for (let i = 0; i < 4; i++) g.put(i % 2, any(['wasp', 'kestrel']), air[i]);
    for (const u of g.sim.army(0)) {
      const o = any(g.sim.army(0).filter((q) => q !== u)), a = R() * 6.283, r = 12 * Math.sqrt(R());
      g.m.select([o.id]); clock += 1000; g.cmds.length = 0; g.tap(off(g.body(u), Math.cos(a) * r, Math.sin(a) * r)); n++; if (g.cmds.length) orders++;
    }
  }
  assert.ok(orders / n < 0.04, `${orders} of ${n}`);
});

test('a double tap on a unit that is driving selects its type and never turns it round', () => {
  const g = game(), a = g.put(0, 'dingo', at(2, 4)), b = g.put(0, 'dingo', at(2, 6)), ends = [at(9, 4), at(1, 4)];
  for (const gap of [150, 200, 250, 300]) for (let lead = 0; lead < 500; lead += 100) {
    const far = ends.find((c) => dist(c, a.cell) > 3); g.sim.issue(0, { t: 'move', ids: [a.id], cell: far });
    g.run(300 + lead); g.m.clearSelection(); clock += 1000; const p = off(g.body(a), 9, 0), n = g.cmds.length;
    g.tap(p, 50); g.run(gap - 50); g.tap(p, 50);
    assert.equal(g.cmds.length, n, `no order at ${gap} ms`); assert.equal(a.order.cell, far); assert.deepEqual(new Set(g.m.selection), new Set([a.id, b.id]));
  }
  // Slower than a double tap, or further away, the second tap is an order again.
  g.m.select([a.id]); clock += 1000; const n = g.cmds.length; g.tap(g.body(a)); g.m.select([a.id]); g.tap(g.hex(at(2, 2))); assert.equal(g.cmds.length, n + 1);
});

test('a box drawn from just outside a group selects it, one from the unit itself orders', () => {
  const g = game(), us = [at(3, 3), at(4, 3), at(3, 5), at(4, 5)].map((c) => g.put(0, 'rifle', c)), ps = us.map(g.body);
  const x0 = Math.min(...ps.map((p) => p[0])), x1 = Math.max(...ps.map((p) => p[0])), y0 = Math.min(...ps.map((p) => p[1])), y1 = Math.max(...ps.map((p) => p[1]));
  for (const pad of [16, 20, 25]) { g.m.clearSelection(); g.drag([x0 - pad, y0 - pad], [x1 + pad, y1 + pad]); assert.equal(g.cmds.length, 0, `${pad} px outside`); assert.equal(g.m.selection.size, 4); }
  g.drag(off(g.body(us[0]), 7, 7), g.hex(at(5, 1))); assert.equal(g.cmds.length, 1); g.clean();
});

test('a drag moves the unit it started on, a tap moves everyone selected', () => {
  const g = game(), us = [at(2, 3), at(2, 5), at(3, 4)].map((c) => g.put(0, 'rifle', c)), ids = us.map((u) => u.id);
  g.m.select(ids); const tag = g.drag(g.body(us[0]), g.hex(at(3, 1)));
  assert.equal(tag, 'Rifle Squad: move'); assert.deepEqual(g.cmds.at(-1).ids, [ids[0]]);
  assert.deepEqual([...g.m.selection], ids.slice(1), 'the rest stay selected');
  clock += 1000; g.tap(g.hex(at(5, 6))); assert.deepEqual(g.cmds.at(-1).ids, ids.slice(1)); assert.equal(us[0].order.cell, at(3, 1), 'and do not call it back');
  g.m.clearSelection(); assert.equal(g.drag(g.body(us[1]), g.hex(at(1, 7))), 'Move');
  clock += 1000; g.m.select(ids); const n = g.cmds.length; g.drag(g.body(us[2]), off(g.body(us[2]), 15, 0), 120); assert.equal(g.cmds.length, n, 'a smudged tap is no order'); assert.deepEqual([...g.m.selection], [ids[2]]);
});

test('the label says what letting go does', () => {
  const g = game(), [k0, k1, k2] = g.sim.s.keys, me = g.put(0, 'rocket', at(3, 4)), air = g.put(0, 'wasp', at(3, 6)), foe = g.put(1, 'bastion', k2.cell), guard = g.put(0, 'rifle', k1.cell);
  k1.owner = 0; k2.owner = 1;
  const says = (u, p) => { const id = g.down(g.body(u)); g.move(id, off(g.body(u), 0, -20)); g.move(id, p); const t = g.seen.tag, pre = g.m.ui.preview; g.cancel(id); g.clean(); return [t, pre?.cell]; };
  assert.deepEqual(says(me, g.body(foe)), ['Attack and take key', k2.cell]);
  assert.deepEqual(says(air, g.body(foe)), ['Attack the Bastion', k2.cell]);
  assert.deepEqual(says(me, g.body(guard)), ['Swap units', k1.cell]);
  assert.deepEqual(says(me, g.hex(k0.cell)), ['Take key', k0.cell]);
  assert.deepEqual(says(me, g.hex(g.sim.map.bases[1])), ['Attack base', g.sim.map.bases[1]]);
  assert.deepEqual(says(me, [190, 575]), ['Cancel', undefined]);
  assert.equal(g.cmds.length, 0);
});

test('a lined-up card waits for a hex: the finger shows it, letting go sets it', () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)), to = at(4, 6), key = g.sim.s.keys[2].cell; g.m.me.credits = 0;
  g.m.select([a.id]); g.m.playCard('rocket'); assert.equal(g.m.mode.k, 'dest');
  let id = g.down(g.hex(to)); assert.deepEqual(g.m.ui.deploy, { unit: 'rocket', cell: to }); assert.equal(g.seen.tag, 'Send Rocket Team');
  g.move(id, g.hex(key)); assert.equal(g.seen.tag, 'Take key'); assert.equal(g.m.ui.deploy.cell, key);
  g.move(id, [190, 575]); assert.equal(g.m.ui.deploy, null); g.up(id, [190, 575], 400); assert.equal(g.m.mode.k, 'dest', 'let go on the console: still lined up'); g.clean();
  // Our own units answer to a drag meanwhile, and the card keeps waiting.
  g.drag(g.body(a), g.hex(at(3, 1))); assert.deepEqual(g.cmds.at(-1), { t: 'move', ids: [a.id], cell: at(3, 1), relief: false }); assert.equal(g.m.mode?.k, 'dest');
  id = g.down(g.hex(to)); g.up(id, g.hex(to)); assert.deepEqual(g.cmds.at(-1), { t: 'queue', unit: 'rocket', to }); assert.equal(g.m.mode, null); g.clean();
});
test('dragging a card out says what comes first and what then', () => {
  const g = game(), to = at(4, 6), says = () => { const id = g.press('rocket'); g.move(id, off([191, 560], 0, -30)); g.move(id, g.hex(to)); const t = g.seen.tag; g.cancel(id); g.clean(); return t; };
  g.m.me.credits = 200; assert.equal(says(), 'Buys the Barracks first'); g.m.me.building.barracks = 1; assert.equal(says(), 'Waits for the Barracks');
  g.m.me.building.barracks = 0; g.m.me.structures.barracks = 1; assert.equal(says(), 'Send'); g.m.me.credits = 0; assert.equal(says(), 'Waits for 50 credits');
});
test('a lined-up unit that arrives under the finger is sent; a wait that ended otherwise sends nobody', () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)), to = at(4, 6); g.m.me.credits = 0; g.m.me.structures.barracks = 1;
  g.m.playCard('rocket'); let id = g.down(g.hex(to)); g.m.me.credits = 100; g.run(200);
  const u = g.sim.army(0).find((q) => q.type === 'rocket'); assert.ok(u && !g.m.mode); g.up(id, g.hex(to)); assert.deepEqual(g.cmds.at(-1), { t: 'move', ids: [u.id], cell: to, relief: false }); g.clean();
  g.m.me.credits = 0; g.m.clearSelection(); g.m.playCard('bastion'); id = g.down(g.hex(to)); g.m.select([a.id]); const n = g.cmds.length; g.up(id, g.hex(to)); assert.equal(g.cmds.length, n); g.clean();
});

test('two thumbs: a card tap during a drag, and taps that roll over each other', () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)), b = g.put(0, 'dingo', at(2, 6)); g.m.me.credits = 200; g.m.me.structures.barracks = 1;
  const one = g.down(g.body(a)); g.move(one, g.hex(at(4, 2))); g.input.tapDeck('rocket'); g.run(100); assert.ok(g.m.ui.preview);
  g.up(one, g.hex(at(4, 2)), 300); assert.deepEqual(g.cmds.at(-1).ids, [a.id]); assert.equal(g.sim.army(0).length, 3); g.clean();
  clock += 1000; g.m.clearSelection(); const l = g.down(g.body(b)); clock += 90; const r = g.down(g.hex(at(5, 6))); g.up(l, g.body(b), 40); g.up(r, g.hex(at(5, 6)), 40);
  assert.deepEqual(g.cmds.at(-1).ids, [b.id]); assert.equal(g.cmds.at(-1).cell, at(5, 6)); g.clean();
  // A second finger beside a drag in progress changes nothing.
  const n = g.cmds.length, d = g.down(g.body(a)); g.move(d, g.hex(at(6, 2))); g.tap(g.hex(at(7, 6))); assert.equal(g.cmds.length, n); assert.ok(g.m.ui.preview); g.up(d, g.hex(at(6, 2)), 300); assert.equal(g.cmds.length, n + 1); g.clean();
});

test('a finger the system takes away leaves nothing behind', async () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)), b = g.put(0, 'rocket', at(2, 5)); g.m.me.credits = 0; g.m.select([b.id]);
  const ends = { cancel: (id) => g.cancel(id), fold: () => g.hud.onRelayout(), blur: () => window.dispatchEvent(new Event('blur')), hidden: () => { document.hidden = true; document.dispatchEvent(new Event('visibilitychange')); document.hidden = false; }, pause: () => { g.m.pause(); g.m.resume(); clock += 400; } };
  for (const k in ends) {
    let id = g.down(g.body(a)); g.move(id, g.hex(at(5, 4))); assert.ok(g.m.ui.preview && g.seen.tag); ends[k](id); g.clean(); assert.deepEqual([...g.m.selection], [b.id], `${k}: selection as it was`); g.move(id, g.hex(at(6, 4))); g.up(id, g.hex(at(6, 4))); g.clean();
    id = g.down([20, 420]); g.move(id, [300, 200]); assert.ok(g.seen.box); ends[k](id); g.clean(); assert.deepEqual([...g.m.selection], [b.id]);
  }
  g.m.playCard('bastion'); const id = g.down(g.hex(at(4, 6))); assert.ok(g.m.ui.deploy); g.cancel(id); g.clean(); assert.equal(g.m.mode.k, 'dest'); g.m.cancelMode();
  // No goodbye at all: the next touch finds only itself on the glass and clears the old one out.
  const lost = g.down(g.body(a)); g.move(lost, g.hex(at(5, 4))); clock += 3000;
  g.down(g.hex(at(7, 2))); const e = new Event('touchstart'); e.touches = [{}]; window.dispatchEvent(e); await wait(90); assert.equal(g.input.dragger, null); assert.equal(g.m.ui.preview, null);
  assert.equal(g.cmds.filter((c) => c.t !== 'queue').length, 0);
});

test('an ability switched off by the other thumb does not turn into an order', () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)); g.m.me.credits = 200; g.m.me.abilityCd = 0; g.m.select([a.id]);
  g.m.tapAbility(); const id = g.down(g.hex(at(6, 4))); assert.ok(g.m.ui.ability); g.run(500); g.m.tapAbility(); g.run(200); g.up(id, g.hex(at(6, 4))); assert.equal(g.cmds.length, 0); g.clean();
});

test('the second half of a double tap that closed something does nothing', () => {
  const g = game(), a = g.put(0, 'rifle', at(2, 3)); g.m.me.credits = 200; g.m.me.structures.barracks = 1; g.m.select([a.id]);
  for (const close of [() => { g.m.pause(); g.m.resume(); }, () => g.hud.onDismiss()]) for (const gap of [60, 180, 300]) {
    close(); clock += gap; g.tap(g.hex(at(5, 4))); assert.equal(g.cmds.length, 0, `board, ${gap} ms`);
    close(); clock += gap; g.hit('rocket'); g.hit('all'); assert.equal(g.cmds.length, 0, `card, ${gap} ms`); assert.deepEqual([...g.m.selection], [a.id]); g.clean();
  }
  clock += 400; g.tap(g.hex(at(5, 4))); assert.equal(g.cmds.length, 1, 'and then the board listens again');
});

test('a thumb that was only resting on the board means nothing once the other one has used the console', () => {
  for (const [what, credits] of [['ability', 300], ['rocket', 300], ['rocket', 0], ['all', 300]]) for (const held of [300, 1200]) {
    const g = game(), a = g.put(0, 'rifle', at(2, 3)), b = g.put(0, 'dingo', at(2, 6)); g.m.me.credits = credits; g.m.me.structures.barracks = 1; g.m.me.abilityCd = 0; g.m.select([a.id]);
    const thumb = g.down(g.hex(at(5, 4))); g.run(held); g.hit(what); const n = g.cmds.length, q = g.m.me.queue?.to; g.run(300); g.up(thumb, g.hex(at(5, 4)));
    assert.equal(g.cmds.length, n, `${what} with ${credits}, ${held} ms`); assert.equal(g.m.me.queue?.to, q); assert.ok(b); g.clean();
  }
  // Rolling from the board to a card still counts, for the squad that was picked when the finger came down.
  const g = game(), a = g.put(0, 'rifle', at(2, 3)), to = at(5, 4); g.m.me.credits = 300; g.m.me.structures.barracks = 1; g.m.select([a.id]);
  const one = g.down(g.hex(to)); clock += 120; const two = g.press('rocket'); g.up(one, g.hex(to), 40); g.up(two, [191, 560], 40);
  assert.deepEqual(g.cmds.map((c) => [c.t, c.ids?.[0], c.cell]), [['move', a.id, to], ['deploy', undefined, undefined]]); g.clean();
  // And a thumb resting on a unit can still drag it.
  const n = g.cmds.length, c = g.put(0, 'dingo', at(2, 6)), id = g.down(g.body(c)); clock += 500; g.hit('all'); g.move(id, g.hex(at(4, 6))); g.up(id, g.hex(at(4, 6)), 200); assert.equal(g.cmds.length, n + 1); assert.deepEqual(g.cmds.at(-1).ids, [c.id]); g.clean();
});

test('a double tap on the target of a power fires it once and leaves the squad where it is', () => {
  for (const gap of [120, 250]) {
    const g = game(), a = g.put(0, 'rifle', at(2, 3)), to = g.hex(at(6, 4)); g.m.me.credits = 200; g.m.me.abilityCd = 0; g.m.select([a.id]);
    g.hit('ability'); g.run(400); g.tap(to); clock += gap; g.tap(off(to, 6, 5)); assert.deepEqual(g.cmds.map((c) => c.t), ['ability']); assert.equal(a.order.k, 'idle');
    g.tap(g.hex(at(2, 6))); assert.equal(g.cmds.at(-1).t, 'move', 'anywhere else the board listens at once'); g.clean();
  }
});

test('a tap on a unit that dies before the finger lifts orders nobody', () => {
  for (const side of [0, 1]) { const g = game(), a = g.put(0, 'rifle', at(2, 3)), b = g.put(side, 'dingo', at(5, 4)); g.m.select([a.id]); const p = g.body(b), id = g.down(p); g.sim.hurt(b, 1e6, 1 - side, 0); g.run(50); assert.ok(!g.sim.unit(b.id)); g.up(id, p); assert.equal(g.cmds.length, 0); g.clean(); }
});

test('a driving unit can be tapped and sent to the hex beside it in one quick go', () => {
  let lost = 0, n = 0;
  for (const type of ['rifle', 'dingo']) for (const gap of [200, 280]) for (let lead = 0; lead < 1000; lead += 100) for (let i = 0; i < 6; i++) {
    const g = game(), u = g.put(0, type, at(3, 3)); g.sim.issue(0, { t: 'move', ids: [u.id], cell: at(9, 3) }); g.run(300 + lead);
    const c = [...Array(95).keys()].filter((q) => dist(q, u.to >= 0 ? u.to : u.cell) === 1 && g.sim.passable(q, 0))[i]; if (c == null) continue;
    clock += 1000; g.tap(g.body(u), 50); g.run(gap - 50); if (g.v.pick(...g.hex(c)).unit) continue; // the unit itself is in the way by now
    g.tap(g.hex(c), 50); n++; if (!g.cmds.length) lost++;
  }
  assert.ok(n > 150 && lost / n < 0.05, `${lost} of ${n}`);
});

test('aircraft hovering at the edge of the console can be tapped, attacked and picked up', () => {
  const g = game({ w: 890, h: 540, top: 73, bottom: 80 }), me = g.put(0, 'hailstorm', at(4, 3));
  for (const c of [2, 5, 8]) {
    const foe = g.put(1, 'anvil', c), [x, y] = g.body(foe), p = [x, Math.min(y, 70)]; assert.ok(g.hud.isOver(...p)); g.m.select([me.id]); g.cmds.length = 0; clock += 1000;
    g.hit('h-top', p); assert.equal(g.cmds.at(-1)?.target, foe.id, 'tap'); g.cmds.length = 0; assert.equal(g.drag(g.body(me), p), 'Attack the Anvil'); assert.equal(g.cmds.at(-1).target, foe.id, 'drag');
    g.cmds.length = 0; clock += 1000; g.hit('h-top', [x, 45]); g.hit('h-top', [x + 90, 70]); g.drag(g.body(me), [x + 120, 60]); assert.equal(g.cmds.length, 0, 'the console itself stays the console'); g.sim.hurt(foe, 1e6, 0, 0); g.run(50);
    const own = g.put(0, 'wasp', c), q = g.body(own); clock += 1000; g.m.clearSelection(); g.hit('h-top', [q[0], Math.min(q[1], 70)]); assert.deepEqual([...g.m.selection], [own.id]); g.sim.hurt(own, 1e6, 1, 0); g.run(50);
  }
});

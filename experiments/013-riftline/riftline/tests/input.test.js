import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Match, loadMatch } from '../src/match.js';
import { Field, Layout } from '../src/field.js';
import { relayFlags } from '../src/theater.js';
import { Battle } from '../src/battle.js';
import { counters, CELLS, MAPS, STEP, mission, skirmish } from '../src/rules.js';

// Exercise the actual pointer handlers and simulation against a stub display.
// Each horizontal pixel in this test surface stands for one logical hex ID.
function controls(t) {
  const g = new Battle(mission(0)),
    listeners = {};
  const canvas = { closest: () => null, setPointerCapture() {} };
  const m = Object.assign(Object.create(Match.prototype), {
    g,
    paused: false,
    pending: null,
    selection: null,
    gesture: null,
    elapsed: 0,
    simTime: 0,
    lastDraw: 0,
    frameId: 0,
    lastSave: 0,
    lockMark: 0,
    settings: { speed: 1, motion: true },
    cpu: { think() {} },
    root: { addEventListener: (event, handler) => (listeners[event] = handler) },
    handlers: new AbortController(),
    canvas,
    audio: { play() {}, setBattle() {}, say() {}, quiet() {} },
    ui: { update() {} },
    request() {},
    field: {
      draw() {},
      orderFeedback() {},
      add() {},
      reflow() {},
      pointer: (x) => ({ x, y: 0, inside: x >= 0, cell: x, unit: g.units.find((u) => u.cell === x) }),
    },
  });
  m.input();
  t.after(() => clearTimeout(m.feedbackTimer));
  const send = (name, x, card = null) => {
    const el =
      card === null
        ? canvas
        : {
            dataset: { card: String(card) },
            closest() {
              return this;
            },
            setPointerCapture() {},
          };
    listeners['pointer' + name]({
      target: el,
      button: 0,
      isPrimary: true,
      pointerId: 1,
      clientX: x,
      clientY: 0,
      preventDefault() {},
    });
  };
  const tap = (x, card = null) => {
    send('down', x, card);
    send('up', x, card);
  };
  const buy = (type, cell) => {
    tap(-10, type);
    tap(cell);
  };
  const advance = (n) => {
    for (let i = 0; i < n; i++) m.loop(m.lastDraw + STEP * 1000);
  };
  return { g, m, send, tap, buy, advance };
}

test('recommended cards remain usable in a no fly zone', () => {
  for (const index of [0, 3]) {
    const g = new Battle(mission(index));
    assert.deepEqual(counters(3, g), index === 3 ? [1] : [1, 4]);
    assert.deepEqual(counters(5, g), index === 3 ? [1] : [4]);
    for (let type = 0; type < 6; type++) {
      const options = counters(type, g);
      assert.ok(options.length && options.every((k) => g.allowed(k)));
    }
  }
});
test('a purchase consumed during a canceled touch cannot run twice', (t) => {
  const { g, m, send, buy, advance } = controls(t);
  buy(0, 14);
  buy(0, 34);
  assert.equal(m.pending.queue.cell, 34);
  send('down', 13);
  advance(40);
  send('cancel', 13);
  advance(46);
  assert.equal(m.pending, null);
  assert.equal(g.sides[0].stats.spent, 40);
  assert.equal(g.count(0), 2);
});
test('dragging an active Rover preserves the queued Rifle and destination', (t) => {
  const { g, m, send, buy, advance } = controls(t);
  buy(2, 14);
  buy(0, 34);
  advance(6);
  const rover = g.units[0];
  send('down', rover.cell);
  send('move', 2);
  send('up', 2);
  assert.equal(rover.goal, 2);
  assert.equal(m.pending.queue.cell, 34);
  const copy = loadMatch(m.save());
  assert.deepEqual(copy.pending, m.pending);
  advance(30);
  assert.equal(g.units[1].goal, 34);
  assert.equal(g.sides[0].stats.spent, 50);
});
test('a drag that outlasts its budget cannot buy on a later friendly tap', (t) => {
  const { g, m, send, tap, buy, advance } = controls(t);
  buy(3, 14);
  buy(0, 34);
  send('down', -10, 0);
  send('move', 44);
  advance(34);
  send('up', 44);
  assert.equal(m.selection, null);
  assert.match(m.ui.feedback, /more supply/);
  advance(86);
  tap(g.units[0].cell);
  assert.equal(m.selection.kind, 'unit');
  assert.equal(g.sides[0].stats.spent, 70);
  assert.equal(g.count(0), 2);
});
test('an unavailable card disarms both a deployment and a support power', (t) => {
  const { g, m, tap, buy, advance } = controls(t);
  tap(-10, 0);
  tap(-10, 5);
  tap(14);
  assert.equal(g.started, false);
  buy(3, 14);
  advance(242);
  tap(-10, 'power');
  assert.equal(m.selection.kind, 'power');
  tap(-10, 5);
  tap(14);
  assert.equal(g.sides[0].stats.powers, 0);
  assert.equal(g.sides[0].stats.spent, 50);
});
test('resizing mid-drag rolls back, and a deliberate queue cancel stays canceled', (t) => {
  const { g, m, send, tap, buy, advance } = controls(t);
  send('down', -10, 0);
  send('move', 14);
  m.reflow();
  send('up', 14);
  tap(34);
  assert.equal(g.started, false);
  buy(0, 14);
  buy(1, 34);
  m.cancelSelection();
  assert.equal(m.save().queue, null);
  advance(60);
  assert.equal(g.count(0), 1);
});

test('a drag ending on the factory-ready frame respects the earlier order', (t) => {
  const { m, g, send, buy, advance } = controls(t);
  buy(0, 42);
  buy(1, 14);
  advance(24);
  send('down', -10, 0);
  send('move', 55);
  advance(3);
  assert.equal(g.time, 1.35);
  send('up', 55);
  assert.equal(g.units[1].type, 1);
  assert.equal(m.pending.queue.cell, 55);
  advance(46);
  assert.deepEqual(
    g.units.map((u) => u.type),
    [0, 1, 0],
  );
});

test('power releases are pinned to the area preview when the unit moves away', (t) => {
  const { m, g, send, tap, buy, advance } = controls(t);
  buy(2, 42);
  advance(252);
  tap(-10, 'power');
  const rover = g.units[0];
  const at = rover.cell;
  send('down', at);
  assert.equal(m.field.hover, at);
  g.order(0, rover.id, 14);
  advance(15);
  assert.notEqual(rover.cell, at);
  send('up', at);
  assert.equal(g.powers[0].cell, at);
});

test('attack previews use the enemy class, including fliers over impassable ground', (t) => {
  for (const [cell, type, valid] of [
    [26, 1, true],
    [45, 3, false],
  ]) {
    const { m, g, buy, advance, send } = controls(t);
    buy(0, 42);
    const wasp = g.deploy(1, 4, cell);
    advance(110);
    assert.equal(wasp.cell, cell);
    const field = m.field;
    const ctx = new Proxy({}, { get: () => () => {} });
    let shown;
    Object.assign(field, {
      ctx,
      layout: new Layout(382, 345, true),
      g,
      route(...args) {
        shown = args.at(-1);
      },
    });
    send('down', -10, type);
    send('move', cell);
    Field.prototype.hints.call(field, g.time);
    assert.equal(shown, valid);
    send('up', cell);
    assert.equal(g.count(0) === 2, valid);
  }
});
test('all 6,372 cell centers and 324 lit relay labels survive projection and viewport offsets', () => {
  const surfaces = [
    [382, 345, 1],
    [382, 378, 1],
    [432, 289, 0],
    [415, 327, 0],
    [669, 542, 1],
    [669, 570, 1],
    [713, 495, 0],
    [713, 530, 0],
    [385, 338, 1],
    [385, 369, 1],
    [370, 562, 1],
    [1070, 776, 0],
  ];
  let total = 0;
  for (const [w, h, portrait] of surfaces) {
    const layout = new Layout(w, h, !!portrait);
    const rect = { width: w + 0.32, height: h + 0.6, left: 17, top: 46 };
    const canvas = { getBoundingClientRect: () => rect };
    for (const map of MAPS.keys()) {
      const field = { layout, canvas, g: new Battle(skirmish({ map })) };
      const owners = [0, 1, -2];
      field.g.zones.forEach((z, i) => {
        z.owner = i === 2 ? -1 : i;
        z.count = [
          [1, 0],
          [0, 1],
          [1, 1],
        ][i];
      });
      field.flagPositions = relayFlags({ fillRect() {}, fillText() {} }, layout, field.g.map, owners);
      for (const [i, p] of field.flagPositions.entries()) {
        const t = Field.prototype.pointer.call(
          field,
          Math.round((p.x * rect.width) / w + rect.left),
          Math.round((p.y * rect.height) / h + rect.top),
        );
        assert.equal(field.g.map.zoneAt[t.cell], i);
      }
      for (const id of CELLS) {
        const { x, y } = layout.point[id];
        const target = Field.prototype.pointer.call(
          field,
          (x * rect.width) / w + rect.left,
          (y * rect.height) / h + rect.top,
        );
        assert.equal(target.cell, id);
        ++total;
      }
    }
  }
  assert.equal(total, 6372);
});

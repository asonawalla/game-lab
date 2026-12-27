import { Battle } from '../src/battle.js';
import { relayFlags } from '../src/theater.js';
import { Field, Layout } from '../src/field.js';
import { Match } from '../src/match.js';
import { Commander } from '../src/commander.js';
import { mission, medals } from '../src/rules.js';
import { Policy } from './policy.mjs';

function play(cfg, rect, player) {
  const g = new Battle(cfg),
    red = new Commander(1, cfg.bot, cfg.style, cfg.seed),
    taps = [];
  const l = new Layout(Math.round(rect.width), Math.round(rect.height), rect.vertical);
  const field = Object.assign(Object.create(Field.prototype), {
    layout: l,
    flagPositions: relayFlags(null, l, g.map, [-1, -1, -1]),
    g,
    canvas: { getBoundingClientRect: () => rect },
    add() {},
  });
  const m = Object.assign(Object.create(Match.prototype), {
    g,
    field,
    paused: false,
    selection: null,
    ui: {},
    paint() {},
    audio: { play() {}, say() {}, setBattle() {} },
    request() {},
    updateHUD() {},
    invalid() {},
    save() {},
  });
  const point = (p) => [
    Math.round((p.x * rect.width) / l.w + rect.left),
    Math.round(((p.y - 1) * rect.height) / l.h + rect.top),
  ];
  const doTap = (item, id, target, actor) => {
    const unit = g.actor(target),
      pos = point(unit ? l.at(unit) : l.point[id]);
    const p = field.pointer(...pos);
    let from;
    if (actor) {
      from = point(l.at(actor));
      if (field.pointer(...from).unit?.id !== actor.id || p.unit?.team === 0) return false;
      m.select({ kind: 'unit', id: actor.id });
    } else if (!m.card(item)) return false;
    const ok = m.issue(p.cell, p.unit);
    if (!ok || m.pending) {
      m.select(null);
      m.pending = null;
      return false;
    }
    taps.push({
      time: g.time,
      source: from || item,
      pos,
      id,
      n: g.count(0),
      spent: g.sides[0].stats.spent,
      powers: g.sides[0].stats.powers,
    });
    return true;
  };
  const pilot = Object.create(g);
  pilot.deploy = (team, type, id, tgt) => doTap(type, id, tgt);
  pilot.cast = (team, id) => doTap('power', id);
  pilot.order = (team, uid, id, tgt) => doTap(null, id, tgt, g.actor(uid));
  const frames = [];
  g.emit = (e, info) => {
    if (e === 'fire' && g.units.length >= 5) frames.push({ time: g.time + 0.08, total: g.units.length, e });
    if (e === 'power' || e === 'impact' || e === 'launch')
      frames.push({ time: g.time + (e === 'launch' ? 1.06 : 0.21), total: g.units.length, e });
  };
  while (g.winner < 0 && g.tick < 3850) {
    player.think(pilot);
    red.think(g);
    if (!g.started) throw Error('no start');
    g.step();
  }
  const bits = medals(g).reduce((b, goal, i) => b + (goal ? 1 << i : 0), 0);
  return { won: bits === 7, bits, taps, frames, hits: g.hits, time: g.time };
}
const specs = [
  [[0, 2], 1, false, false, 'center'],
  [[1, 2], 1, false, false, 'center'],
  [[1, 2], 1, true, true, 'near'],
  [[1, 2], 1, false, false, 'free'],
  [[1, 2], 1, false, true, 'center'],
  [[0, 2], 1, false, false, 'free'],
  [[2, 0, 1], 2, true, false, 'near'],
  [[0, 2], 1, false, false, 'free'],
  [[2, 0, 1], 3, true, false, 'near'],
];
export function touchPlan(i, rect, target = 7) {
  return findPlan(mission(i), rect, (p) => p.bits === target, specs[i]);
}
export function dailyPlan(cfg, rect) {
  return findPlan(cfg, rect, (p) => p.bits & 1);
}
function findPlan(cfg, rect, accept, initial) {
  const tryPlan = ([types, pace, focus, crystal, which]) =>
    play(
      cfg,
      rect,
      new Policy(types, 'pressure', which, { pace, focus, counter: true, power: true, crystal }),
    );
  if (initial) {
    const first = tryPlan(initial);
    if (accept(first)) return first;
  }
  for (const which of ['free', 'near', 'center'])
    for (const focus of [true, false])
      for (const crystal of [true, false])
        for (const types of [
          [2, 0, 1],
          [2, 1],
          [1, 2],
          [0, 2],
          [2, 3, 1],
        ])
          for (const pace of [2, 1, 3]) {
            const next = tryPlan([types, pace, focus, crystal, which]);
            if (accept(next)) return next;
          }
  throw Error('missing plan ' + cfg.title);
}

// This function runs inside the browser, where the board may rotate or split.
export function battleControls() {
  const el = document.querySelector('#board'),
    b = el.getBoundingClientRect();
  return {
    rect: {
      width: b.width,
      height: b.height,
      left: b.left,
      top: b.top,
      vertical: getComputedStyle(el).getPropertyValue('--vertical').trim() === '1',
    },
    cards: Object.fromEntries(
      [...document.querySelectorAll('[data-card]')].map((c) => {
        const t = c.getBoundingClientRect();
        return [c.dataset.card, [t.x + t.width / 2, t.y + t.height / 2]];
      }),
    ),
  };
}

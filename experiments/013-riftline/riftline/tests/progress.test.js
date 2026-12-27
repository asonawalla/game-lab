import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../src/battle.js';
import { mission, daily, skirmish } from '../src/rules.js';
import { Match, loadMatch } from '../src/match.js';
import {
  readProfile,
  storeProfile,
  commitMatch,
  unlocked,
  totalStars,
  rankName,
  isoDay,
  stash,
  unStash,
} from '../src/profile.js';

function memory(t) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: (k, v) => data.set(k, v),
      getItem: (k) => data.get(k),
      removeItem: (k) => data.delete(k),
    },
  });
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  });
  return data;
}

function result(config, seconds, won, flawless = false, triple = false) {
  const g = new Battle(config);
  g.time = seconds;
  g.winner = won ? 0 : 1;
  g.hits = won ? [2, flawless ? 0 : 1] : [0, 2];
  g.sides[0].stats.triple = triple;
  g.sides[0].stats.kills = 3;
  return g;
}

test('stars accumulate across victories, and losses never grant or revoke them', (t) => {
  memory(t);
  const p = readProfile();
  assert.equal(unlocked(p), 0);
  commitMatch(p, result(mission(0), 75, false, false, true));
  assert.equal(unlocked(p), 0);
  assert.equal(totalStars(p), 0);
  commitMatch(p, result(mission(0), 82, true, true, false));
  assert.equal(totalStars(p), 2);
  assert.equal(unlocked(p), 1);
  commitMatch(p, result(mission(0), 97, true, false, true));
  commitMatch(p, result(mission(0), 64, false));
  const final = readProfile();
  assert.equal(totalStars(final), 3);
  assert.equal(rankName(final), 'Corporal');
  assert.equal(final.fastest, 82);
  assert.equal(final.kills, 12);
  assert.equal(final.played, 4);
  assert.equal(final.wins, 2);
});
test('a settings write in an older window preserves mission wins and new records', (t) => {
  memory(t);
  const a = readProfile(),
    b = readProfile();
  commitMatch(a, result(mission(0), 68, true, true, true));
  b.settings.sound = false;
  storeProfile(b);
  const saved = readProfile();
  assert.equal(totalStars(saved), 3);
  assert.equal(saved.played, 1);
  assert.equal(saved.current, 1);
  assert.equal(saved.settings.sound, false);
  commitMatch(b, result(skirmish(), 60, true));
  assert.equal(readProfile().wins, 2);
});
test('daily retries keep the fastest time and increase the streak only once per UTC date', (t) => {
  memory(t);
  const p = readProfile(),
    today = Date.parse(isoDay());
  const day = (n) => daily(new Date(today + n * 86400000));
  commitMatch(p, result(day(-3), 109, true));
  commitMatch(p, result(day(-1), 90, true));
  assert.equal(p.streak, 1);
  commitMatch(p, result(day(0), 78, false));
  commitMatch(p, result(day(0), 94, true));
  commitMatch(p, result(day(0), 87, true));
  commitMatch(p, result(day(0), 90, true));
  commitMatch(p, result(day(-1), 70, true));
  const saved = readProfile();
  assert.equal(saved.streak, 2);
  assert.deepEqual(saved.daily, { date: isoDay(), attempts: 4, best: 87 });
});
test('unavailable or broken storage falls back to an in-memory playthrough', (t) => {
  const data = memory(t);
  data.set('riftline.profile.v1', 'bad JSON');
  data.set('riftline.battle.v1', 'bad JSON');
  assert.equal(unStash(), null);
  const p = readProfile();
  assert.equal(p.played, 0);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('storage disabled');
    },
  });
  commitMatch(p, result(mission(0), 83, true, true, true));
  assert.equal(p.wins, 1);
  assert.equal(totalStars(p), 3);
  assert.equal(stash({}), false);
  assert.equal(storeProfile(p), false);
});
test('resuming in a second window retires the previous writer even if it wakes later', (t) => {
  memory(t);
  const a = Object.assign(Object.create(Match.prototype), { g: new Battle(mission(0)), slot: null });
  a.g.deploy(0, 2, 42);
  for (let n = 0; n < 60; n++) a.g.step();
  a.save();
  const { battle, stamp } = loadMatch(unStash());
  const b = Object.assign(Object.create(Match.prototype), { g: battle, slot: stamp });
  for (let n = 0; n < 320; n++) b.g.step();
  b.save();
  assert.ok(a.slotChanged());
  a.save();
  assert.equal(unStash().battle.time, 19);
});

test('a stale AI focus cannot refer to a nonexistent relay after resume', () => {
  const g = new Battle(mission(0));
  g.deploy(0, 2, 42);
  const restored = loadMatch({ version: 1, battle: g.snapshot(), cpu: { focus: 3 } });
  assert.ok(restored);
  for (let n = 0; n < 120; n++) {
    restored.bot.think(restored.battle);
    restored.battle.step();
  }
  assert.ok(restored.battle.count(1) > 0);
});
test('invalid checkpoints are declined without damaging saved campaign progress', (t) => {
  memory(t);
  const p = readProfile();
  commitMatch(p, result(mission(0), 83, true, true, true));
  const g = new Battle(mission(1));
  g.deploy(0, 2, 13);
  for (let n = 0; n < 12; n++) g.step();
  const snapshot = () => ({ version: 1, battle: g.snapshot() });
  assert.ok(loadMatch(snapshot()));
  for (const change of [
    (b) => (b.time = NaN),
    (b) => (b.tick = 0),
    (b) => (b.zones[0].count = null),
    (b) => (b.sides[1].stats.used = []),
    (b) => (b.sides[0].supply = -1),
    (b) => (b.shot = { team: 2 }),
    (b) => b.powers.push({}),
    (b) => (b.units[0].next = 65),
    (b) => (b.units[0].progress = -1),
    (b) => (b.crystals[0].cell = 49),
    (b) => (b.units[0].type = 7),
    (b) => (b.units[0].hp = null),
    (b) => (b.hits = null),
    (b) => b.units.push({ ...b.units[0] }),
    (b) => (b.started = false),
    (b) => (b.winner = 0),
    (b) => (b.config.map = 54),
    (b) => (b.config.power = -1),
    (b) => (b.config.index = -1),
  ]) {
    const save = snapshot();
    change(save.battle);
    assert.equal(loadMatch(save), null, String(change));
  }
  assert.equal(totalStars(readProfile()), 3);
});

test('a suspended window only replaces its chosen setting when another window changed the rest', (t) => {
  memory(t);
  const a = readProfile(),
    b = readProfile();
  a.settings.sound = false;
  a.settings.layout = 'Folded';
  a.skirmish.bot = 3;
  storeProfile(a);
  b.settings.battery = true;
  storeProfile(b, ['battery']);
  const checked = readProfile();
  assert.equal(checked.settings.sound, false);
  assert.equal(checked.settings.layout, 'Folded');
  assert.equal(checked.settings.battery, true);
  assert.equal(checked.skirmish.bot, 3);
  commitMatch(a, result(mission(0), 66, true, true, true));
  assert.equal(readProfile().settings.battery, true);
  assert.equal(readProfile().stars[0], 7);
});

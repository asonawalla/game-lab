import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle, effectiveCell } from '../src/battle.js';
import { Commander } from '../src/commander.js';
import {
  mission,
  skirmish,
  daily,
  MAPS,
  UNIT,
  CELLS,
  ADJ,
  BASE,
  mirror,
  MAX_SUPPLY,
  CAP,
  DIST,
  STYLES,
  STEP,
} from '../src/rules.js';
import { loadMatch } from '../src/match.js';
import { run } from '../scripts/balance.mjs';

function advance(g, n) {
  for (let i = 0; i < n; i++) g.step();
}
function station(g, team, type, cell) {
  const u = g.deploy(team, type, cell);
  assert.ok(u);
  g.block[u.cell] = null;
  assert.ok(!g.block[cell]);
  g.block[cell] = u;
  u.cell = cell;
  return u;
}

test('two pursuers on opposite sides of cover intercept instead of circling', () => {
  for (const [map, type, left, right] of [
    [0, 0, 0, 42],
    [0, 2, 11, 32],
    [3, 2, 15, 26],
    [6, 2, 35, 46],
  ]) {
    // Retain these exact first-release pathfinding regressions.
    const g = new Battle(skirmish({ map }, 52), null, 1);
    const blue = station(g, 0, type, left),
      red = station(g, 1, type, right);
    g.order(0, blue.id, right, red.id);
    g.order(1, red.id, left, blue.id);
    advance(g, 130);
    assert.ok(blue.lastShot >= 0 || red.lastShot >= 0);
  }
});

test('an explicit tactical order overrides the guard against repeated reversals', () => {
  const g = new Battle(mission(0));
  const unit = station(g, 0, 2, 33);
  unit.previous = 32;
  unit.turnUntil = 5;
  g.order(0, unit.id, 31);
  g.step();
  assert.equal(unit.next, 32);
  advance(g, 22);
  assert.equal(unit.cell, 31);
});

test('each arena is mirror-symmetric, with a neutral launch site and connected relays', () => {
  for (const [mapIndex, map] of MAPS.entries()) {
    const arena = new Battle(skirmish({ map: mapIndex }, 80));
    const occupied = [...map.zones.flat(), ...map.rocks, ...map.crystals, ...BASE, map.silo];
    assert.equal(mirror(map.silo), map.silo);
    for (const type of UNIT.keys()) assert.equal(arena.passable(type, map.silo), false);
    assert.equal(new Set(occupied).size, occupied.length, map.name);
    for (const id of occupied) assert.ok(CELLS.includes(id), map.name + ' cell ' + id);
    for (const id of CELLS) {
      assert.equal(mirror(mirror(id)), id);
      assert.equal(map.terrain[mirror(id)], map.terrain[id]);
      assert.equal(map.zoneAt[mirror(id)], map.zoneAt[id] === -1 ? -1 : 2 - map.zoneAt[id]);
      assert.equal(map.crystals.includes(id), map.crystals.includes(mirror(id)));
      assert.deepEqual([...ADJ[id]].map(mirror), arena.neighbors(1)[mirror(id)]);
      assert.deepEqual(new Set(ADJ[id].map(mirror)), new Set(ADJ[mirror(id)]));
    }
    for (const zone of map.zones) {
      assert.equal(zone.length, 3);
      for (const id of zone) assert.ok(ADJ[id].some((n) => zone.includes(n)));
    }
  }
});

test('every unit reaches each legal tile and mirrored orders follow identical routes', () => {
  let checked = 0;
  for (const map of MAPS.keys())
    for (const type of UNIT.keys())
      for (const dest of CELLS) {
        const a = new Battle(skirmish({ map, mod: 3 }, 1234));
        if (!a.passable(type, dest)) continue;
        const b = new Battle(a.config);
        const blue = a.deploy(0, type, dest);
        const red = b.deploy(1, type, mirror(dest));
        assert.ok(blue && red);
        while (a.time < 18 && blue.cell !== dest) {
          assert.equal(blue.cell, mirror(red.cell));
          assert.equal(blue.next, red.next === -1 ? -1 : mirror(red.next));
          a.step();
          b.step();
        }
        assert.equal(blue.cell, dest);
        assert.equal(red.cell, mirror(dest));
        assert.equal(a.sides[0].stats.ore, b.sides[1].stats.ore);
        checked++;
      }
  assert.equal(checked, 2704);
});

test('a friendly on a relay cannot cause repeated path cycles', () => {
  let checked = 0;
  for (const [map, layout] of MAPS.entries()) {
    const g = new Battle(skirmish({ map }, 8237));
    const pads = layout.zones.flat();
    for (const blocker of pads) {
      g.block[blocker] = { team: 0, type: 0, cell: blocker };
      for (const goal of pads)
        for (const start of ADJ[30].concat(pads)) {
          if (!g.passable(0, start) || goal === blocker || blocker === start || start === goal) continue;
          const u = { type: 0, cell: start, team: 0 },
            seen = new Set([start]);
          while (u.cell !== goal) {
            const step = g.path(u, goal);
            assert.ok(
              step !== -1 && step !== blocker && !seen.has(step),
              layout.name + ' ' + [start, blocker, goal],
            );
            seen.add(step);
            u.cell = step;
          }
          checked++;
        }
      g.block[blocker] = null;
    }
  }
  assert.equal(checked, 6480);
});

test('before the first order there is no clock, spending or income', () => {
  const g = new Battle(mission(0));
  const data = g.snapshot();
  advance(g, 100);
  assert.equal(g.cast(0, 14), false);
  assert.equal(g.deploy(0, 0, 21), null);
  assert.equal(g.deploy(0, 0, 30), null);
  assert.equal(g.deploy(0, 5, 34), null);
  assert.equal(g.deploy(0, 42, 34), null);
  assert.deepEqual(g.snapshot(), data);
  const u = g.deploy(0, 2, 34);
  assert.ok(u);
  assert.equal(g.sides[0].supply, 40);
  assert.equal(g.deploy(0, 2, 14), null);
  assert.equal(g.order(1, u.id, 54), false);
  advance(g, 27);
  assert.ok(g.deploy(0, 2, 14));
});

test('crystals pay once per respawn, even when camped, and storage is capped', () => {
  for (const [mod, value, seconds] of [
    [0, 25, 24],
    [1, 45, 12],
  ]) {
    const g = new Battle(skirmish({ mod }, 4));
    const u = g.deploy(0, 2, g.map.crystals[0]);
    while (u.cell !== u.goal && g.time < 15) g.step();
    assert.equal(g.sides[0].stats.ore, 1);
    assert.ok(Math.abs(g.sides[0].supply - (40 + value + g.income * g.time)) < 0.0001);
    advance(g, seconds / STEP - 1);
    assert.equal(g.sides[0].stats.ore, 1);
    advance(g, 1);
    assert.equal(g.sides[0].stats.ore, 2);
    advance(g, 1000);
    assert.equal(g.sides[0].supply, MAX_SUPPLY);
  }
});

test('contested pads are neutral and the final lock has to be continuous', () => {
  const g = new Battle(mission(0));
  station(g, 0, 1, 23);
  advance(g, 419);
  assert.equal(g.full, false);
  advance(g, 1);
  assert.equal(g.full, true);
  advance(g, 58);
  assert.ok(g.lock > 2.8);
  station(g, 1, 0, 24);
  advance(g, 32);
  assert.equal(g.zones[1].owner, -1);
  assert.equal(g.leader, -1);
  assert.equal(g.lock, 0);
  assert.equal(g.charge, 1);
  assert.equal(g.shot, null);
  station(g, 1, 0, 55);
  advance(g, 1);
  assert.equal(g.leader, 1);
  assert.equal(g.sides[1].stats.steals, 1);
  advance(g, 58);
  assert.equal(g.shot, null);
  advance(g, 1);
  assert.equal(g.shot.team, 1);
  g.sides[0].supply = 0;
  advance(g, 27);
  assert.deepEqual(g.hits, [0, 1]);
  assert.ok(g.sides[0].supply >= 25);
  assert.equal(g.charge, 0);
  advance(g, 79);
  assert.equal(g.charge, 0);
  advance(g, 1);
  assert.ok(g.charge > 0);
  advance(g, 520);
  assert.equal(g.winner, 1);
  const terminal = g.snapshot();
  assert.equal(g.deploy(0, 0, 34), null);
  assert.equal(g.cast(0, 35), false);
  advance(g, 500);
  assert.deepEqual(g.snapshot(), terminal);
});

test('Pulse is telegraphed, dodgeable and does not hit allies', () => {
  const g = new Battle(mission(0));
  const red = station(g, 1, 0, 12);
  const blue = station(g, 0, 0, 10);
  advance(g, 239);
  assert.equal(g.cast(0, 12), false);
  advance(g, 1);
  assert.equal(g.cast(0, 11), true);
  assert.equal(g.cast(0, 12), false);
  advance(g, 33);
  assert.equal(red.hp, 100);
  advance(g, 1);
  assert.equal(red.hp, 62);
  assert.equal(blue.hp, 100);
  advance(g, 546);
  assert.ok(g.cast(0, 12));
  assert.ok(g.order(1, red.id, 15));
  advance(g, 35);
  assert.equal(red.hp, 62);
});

test('Repair, Surge and No fly zone respect their targets and limits', () => {
  const g = new Battle(mission(1));
  const unit = station(g, 0, 1, 12);
  advance(g, 240);
  unit.hp = 40;
  assert.equal(g.cast(0, 53), false);
  assert.ok(g.cast(0, 12));
  advance(g, 5);
  assert.equal(unit.hp, UNIT[1].hp);
  const h = new Battle(mission(3));
  assert.equal(h.deploy(1, 4, 14), null);
  const other = station(h, 0, 2, 13);
  advance(h, 240);
  assert.ok(h.cast(0, 13));
  advance(h, 5);
  assert.equal(other.boost, h.time + 7);
  advance(h, 141);
  assert.ok(other.boost < h.time);
});

test('ranged fire, air counters and simultaneous destruction', () => {
  const g = new Battle(skirmish({ mod: 3 }, 6));
  const atlas = station(g, 0, 5, 32),
    wasp = station(g, 1, 4, 33);
  advance(g, 60);
  assert.equal(wasp.hp, UNIT[4].hp);
  assert.ok(atlas.hp < UNIT[5].hp);
  const h = new Battle(mission(0));
  const rocket = station(h, 0, 1, 31),
    target = station(h, 1, 4, 26);
  h.order(0, rocket.id, 26, target.id);
  advance(h, 205);
  assert.equal(h.actor(target.id), undefined);
  const duel = new Battle(mission(0));
  station(duel, 0, 0, 33);
  station(duel, 1, 0, 34);
  advance(duel, 155);
  assert.equal(duel.units.length, 0);
  assert.deepEqual(
    duel.sides.map((s) => s.stats.kills),
    [1, 1],
  );
});

test('time-out favors hits, then time in control, then a live overtime', () => {
  const g = new Battle(mission(0));
  const u = station(g, 0, 0, 31);
  advance(g, 3601);
  assert.equal(g.winner, -1);
  g.order(0, u.id, 42);
  advance(g, 100);
  assert.equal(g.winner, 0);
  assert.equal(g.finish, 'overtime');
  for (const lead of [true, false]) {
    const h = new Battle(mission(1));
    h.started = true;
    h.tick = 3599;
    h.time = h.tick * STEP;
    h.sides[1].stats.leadTime = 5;
    h.hits[0] = +lead;
    h.step();
    assert.equal(h.winner, lead ? 0 : 1);
  }
});

test('uninterrupted play and checkpoint recovery produce the same battle', () => {
  const cfg = mission(8);
  const a = new Battle(cfg),
    cpu = new Commander(1, cfg.bot, cfg.style, cfg.seed),
    pilot = new Commander(0, 3, 'mixed', 86514);
  a.started = true;
  let restored = 0;
  for (let frame = 0; frame < 3800 && a.winner < 0; frame++) {
    const tick = frame % 7 === 0;
    const copy = tick
      ? loadMatch(JSON.parse(JSON.stringify({ version: 1, battle: a.snapshot(), cpu })))
      : null;
    if (tick) {
      assert.ok(copy);
      const blue = Object.assign(new Commander(0, 3, 'mixed', 1), pilot);
      blue.think(copy.battle);
      copy.bot.think(copy.battle);
      copy.battle.step();
      restored++;
    }
    pilot.think(a);
    cpu.think(a);
    a.step();
    if (tick) assert.deepEqual(copy.battle.snapshot(), a.snapshot());
  }
  assert.ok(a.winner >= 0 && restored > 100);
});

test('daily opponents and battle outcomes are reproducible and all AI ranks finish', () => {
  const a = daily(new Date('2026-12-26T00:00:00Z'));
  const b = daily(new Date('2026-12-26T23:59:59Z'));
  const c = daily(new Date('2026-12-27T00:00:00Z'));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  const play = () => run(a, new Commander(0, 2, 'line', 989), new Commander(1, a.bot, a.style, a.seed), true);
  assert.deepEqual(play(), play());
  for (let i = 0; i < 45; i++) {
    const cfg = skirmish({ map: i % 9, bot: i % 4, power: i % 3, mod: i % 6 }, 11603 + i * 40217);
    const g = new Battle(cfg);
    const bots = [
      new Commander(0, (i + 1) % 4, STYLES[i % 5], cfg.seed + 1),
      new Commander(1, cfg.bot, cfg.style, cfg.seed),
    ];
    g.started = true;
    while (g.time < 190 && g.winner < 0) {
      bots.forEach((bot) => bot.think(g));
      g.step();
      if (g.tick % 12 !== 0) continue;
      for (const t of [0, 1]) {
        assert.ok(g.count(t) <= CAP);
        assert.ok(g.sides[t].supply >= 0 && g.sides[t].supply <= MAX_SUPPLY);
      }
      const keys = g.units.flatMap((u) => [u.cell, u.next].filter((n) => n >= 0));
      assert.equal(new Set(keys).size, keys.length);
      for (const u of g.units) {
        assert.equal(g.occupied(effectiveCell(u)), u);
        assert.ok(g.passable(u.type, u.cell));
        if (u.next >= 0) assert.equal(DIST[u.cell][u.next], 1);
      }
    }
    assert.ok(g.winner === 0 || g.winner === 1);
  }
});

test('a shot already in flight at the deadline counts before tiebreaks', () => {
  for (const [hits, lead, winner, reason] of [
    [[0, 0], [91, 52], 0, 'hits'],
    [[0, 1], [91, 52], 0, 'control'],
    [[0, 1], [45, 51], 1, 'control'],
    [[1, 1], [45, 51], 0, 'cannon'],
  ]) {
    const g = new Battle(mission(8));
    station(g, 1, 2, 55);
    g.sides.forEach((s, i) => (s.stats.leadTime = lead[i]));
    g.hits = hits;
    g.tick = 3595;
    g.time = g.tick * STEP;
    g.shot = { team: 0, at: 180.35 };
    advance(g, 20);
    assert.equal(g.winner, winner);
    assert.equal(g.finish, reason);
  }
});
test('every nine-day stretch includes all arenas with no adjacent biome repeats', () => {
  const days = Array.from({ length: 740 }, (_, i) => daily(new Date(Date.UTC(2026, 11, 26 + i))));
  const maps = days.map((g) => g.map);
  for (let i = 9; i < maps.length; i++) {
    assert.equal(new Set(maps.slice(i - 9, i)).size, 9);
    assert.notEqual(MAPS[maps[i]].art, MAPS[maps[i - 1]].art);
  }
  for (const [key, distinct] of [
    ['power', 3],
    ['style', 5],
    ['mod', 5],
  ]) {
    assert.equal(new Set(days.map((g) => g[key])).size, distinct);
  }
});

test('a raid interrupts only the enemy mine and only during occupation', () => {
  const g = new Battle(mission(0));
  const enemy = g.map.crystals[1],
    raider = station(g, 0, 2, enemy);
  assert.equal(g.incomeFor(1), 2);
  assert.equal(g.incomeFor(0), 3.5);
  advance(g, 20);
  assert.ok(Math.abs(g.sides[1].supply - 72) < 1e-6);
  g.order(0, raider.id, 15);
  advance(g, 8);
  assert.equal(g.incomeFor(1), 3.5);
});
test('a suspended first-release battle keeps its positions, obstacles, routes and pickup rules', () => {
  const g = new Battle(mission(0), null, 1);
  station(g, 0, 1, 54);
  station(g, 1, 0, g.map.crystals[0]);
  advance(g, 40);
  const raw = g.snapshot();
  delete raw.edition;
  const saved = loadMatch({ version: 1, battle: raw });
  assert.ok(saved);
  const copy = saved.battle;
  assert.equal(copy.edition, 1);
  assert.equal(copy.incomeFor(0), 3.5);
  assert.equal(copy.map.zoneAt[54], 2);
  advance(copy, 100);
  advance(g, 100);
  assert.deepEqual(copy.snapshot(), g.snapshot());
});

test('an Ace commander answers a raid with a legal counter, at the usual price', () => {
  for (const [raidingType, counter] of [
    [0, 2],
    [1, 0],
    [2, 3],
    [3, 1],
    [4, 1],
    [5, 4],
  ]) {
    const cfg = skirmish({ bot: 3, mod: 3 }, 442);
    const g = new Battle(cfg);
    const red = new Commander(1, cfg.bot, cfg.style, cfg.seed);
    const intruder = station(g, 0, raidingType, g.map.crystals[1]);
    advance(g, 16);
    const before = g.sides[1].supply;
    red.think(g);
    const response = g.units.find((u) => u.team === 1);
    assert.equal(response.type, counter);
    assert.equal(response.focus, intruder.id);
    assert.ok(Math.abs(g.sides[1].supply - before + UNIT[counter].cost) < 1e-6);
  }
});

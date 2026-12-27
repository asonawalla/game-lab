import { test } from 'node:test';
import assert from 'node:assert/strict';
import { address, resolve } from '../src/routes.js';
import { recordTemplate } from '../src/profile.js';
import { mission, UNIT, MISSIONS, MAPS, BOTS, MODS, POWERS, skirmish, daily } from '../src/rules.js';
import {
  armory,
  home,
  manual,
  settings,
  missionList,
  setup,
  campaign,
  result,
  record,
  pause,
  confirmBattle,
} from '../src/menu.js';
import { battleHTML } from '../src/hud.js';
import { Battle } from '../src/battle.js';

test('every combination of map, difficulty, support and rule has a stable address', () => {
  const profile = recordTemplate(),
    addresses = new Set();
  for (const map of MAPS.keys())
    for (const bot of BOTS.keys())
      for (const power of POWERS.keys())
        for (const mod of MODS.keys()) {
          const options = { map, bot, power, mod };
          const url = address('skirmish', options);
          const route = resolve(url, profile);
          assert.equal(route.page, 'skirmish');
          for (const [key, value] of Object.entries(options)) assert.equal(route.cfg[key], value);
          assert.equal(address(route.page, route.cfg), url);
          addresses.add(url);
        }
  assert.equal(addresses.size, MAPS.length * BOTS.length * POWERS.length * MODS.length);
});
test('mission addresses respect local unlocks, even with a shared link', () => {
  const p = recordTemplate();
  for (const i of MISSIONS.keys()) {
    const link = address('campaign', mission(i));
    assert.equal(resolve(link, p).cfg.index, 0);
  }
  p.stars.fill(7);
  for (const i of MISSIONS.keys()) {
    const link = address('campaign', mission(i));
    assert.deepEqual(resolve(link, p).cfg, mission(i));
  }
  for (const i of UNIT.keys()) {
    const link = address('armory', i);
    assert.deepEqual(resolve(link, p), { page: 'armory', unit: i });
  }
});
test('links never launch or discard a game, set a score or provide display copy', () => {
  const p = recordTemplate(),
    before = JSON.stringify(p);
  for (const path of ['#battle', '#__proto__', '#save-exit', '#replace', '#restart', '#%', '#resume-save'])
    assert.deepEqual(resolve(path, p), { page: 'home' });
  for (const name of ['settings', 'how-to-play', 'progress', 'daily'])
    assert.equal(resolve(address(name), p).page, name);
  assert.equal(resolve('#campaign/invalid', p).cfg.index, 0);
  assert.equal(resolve('#armory/%', p).unit, 0);
  const { cfg } = resolve(
    '#skirmish?map=bad&difficulty=ace&support=nope&style=practice&seed=broken&title=fake&rules=gold-rush',
    p,
  );
  assert.equal(cfg.map, 0);
  assert.equal(cfg.bot, 3);
  assert.equal(cfg.mod, 1);
  assert.equal(cfg.power, 0);
  assert.equal(cfg.title, 'Skirmish');
  assert.equal(typeof cfg.seed, 'number');
  assert.equal(JSON.stringify(p), before);
});
test('short lists expand without duplicate labels and always include the current mission', () => {
  const profile = recordTemplate();
  for (const i of MISSIONS.keys()) {
    const initial = missionList(profile, i),
      all = missionList(profile, i, true);
    assert.equal(initial.match(/class="op-item/g).length, 5);
    assert.ok(initial.includes('data-act="mission-' + i + '"'));
    assert.ok(initial.includes('Show more'));
    assert.equal(all.match(/class="op-item/g).length, MISSIONS.length);
    assert.ok(!all.includes('Show more'));
  }
  assert.equal(manual().match(/<details\b/g).length, 4);
  assert.equal(manual(null, true).match(/<details\b/g).length, 8);
  assert.ok(!settings({ ...profile.settings, sound: false }).includes('toggle-radio'));
  assert.ok(!record(profile).includes('Fastest win'));
});
test('only usable unit cards appear for each rule', () => {
  for (const mod of MODS.keys()) {
    const game = new Battle(skirmish({ mod }));
    const hud = battleHTML(game);
    for (const i of UNIT.keys()) assert.equal(hud.includes('data-card="' + i + '"'), game.allowed(i));
    assert.ok(!hud.includes('Ready'));
    assert.equal(hud.match(/id="ready-in"/g).length, 1);
  }
});
test('screens have at most one primary action and no ornamental labels', () => {
  const p = recordTemplate();
  const g = new Battle(mission(0));
  const screens = [
    home(p, null),
    home(p, true),
    manual(),
    pause(g),
    settings(p.settings),
    record(p),
    confirmBattle(true),
    confirmBattle(false),
    battleHTML(g),
    ...UNIT.map((u, i) => armory(i)),
    ...MISSIONS.map((m, i) => campaign(p, i)),
    setup(daily(), p),
    setup(skirmish(), p),
  ];
  for (const won of [0, 1]) {
    g.winner = won;
    screens.push(result(g, p));
  }
  for (const markup of screens) {
    assert.ok((markup.match(/class="primary"/g) || []).length <= 1);
    assert.doesNotMatch(markup, /·|•|\s\|\s|eyebrow|linearGradient|radialGradient|[>\s]0[1-9]</);
  }
});

test('the in-battle Armory only describes available units and counters', () => {
  const g = new Battle(mission(3));
  for (const i of UNIT.keys()) {
    if (!g.allowed(i)) continue;
    const detail = armory(i, g);
    assert.doesNotMatch(detail, /unit-4|Wasp|\bair\b/i);
    if (i === 5) assert.match(detail, /Weak against<\/dt><dd>Rocket/);
  }
  assert.match(armory(5), /Weak against<\/dt><dd>Wasp/);
});

test('replays show accumulated stars, even after taking damage on the second win', () => {
  const g = new Battle(mission(0));
  const p = recordTemplate();
  p.stars[0] = 7;
  g.winner = 0;
  g.hits = [2, 1];
  g.sides[0].stats.triple = true;
  const r = result(g, p);
  assert.match(r, /3 of 3 stars/);
  assert.doesNotMatch(r, /remaining objectives/);
});

test('expired streaks disappear from progress', () => {
  const p = recordTemplate();
  p.streak = 3;
  p.lastDailyWin = '2005-03-03';
  assert.doesNotMatch(record(p), /Daily streak/);
  p.lastDailyWin = new Date().toISOString().slice(0, 10);
  assert.match(record(p), /Daily streak/);
});

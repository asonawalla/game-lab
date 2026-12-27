import { icon, wordmark } from './icons.js';
import { LAYOUTS } from './layout.js';
import { UNIT, MAPS, POWERS, MODS, MISSIONS, BOTS, CLASS, GOALS, counters, strength } from './rules.js';
import { totalStars, unlocked, rankName, isoDay } from './profile.js';

export const clock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec) % 60).padStart(2, '0');
const numStars = 3 * MISSIONS.length;
const attr = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
export const btn = (act, label, cls = '', attrs = '') =>
  `<button type="button" data-act="${act}" class="${cls}" ${attrs}>${label}</button>`;
export const ibtn = (act, ic, label, cls = '') =>
  btn(act, icon(ic), 'icon-button ' + cls, `aria-label="${attr(label)}"`);
export const primary = (act, label) => btn(act, label, 'primary');
export const unitPic = (n) =>
  `<span aria-hidden="true" class="unit-pic" style="--x:${(n % 3) * 50}%;--y:${Math.floor(n / 3) * 100}%"></span>`;

function tip(label, text) {
  return btn(
    'help',
    icon('info'),
    'info',
    `aria-label="About ${attr(label)}" aria-expanded="false" data-help="${attr(text)}"`,
  );
}
function header(title, right = '', back = 'back') {
  return `<header class="sub-header">${ibtn(back, 'arrow', 'Back')}<h1>${title}</h1>${right}</header>`;
}
function screen(name, title, content, right = '', back) {
  return `<div class="sub ${name}">${header(title, right, back)}${content}</div>`;
}
function row(label, value, explanation = '', extra = '') {
  return `<div class="fact ${extra}"><dt>${label}${explanation ? tip(label, explanation) : ''}</dt><dd>${value}</dd></div>`;
}
const navButton = (act, label) => btn(act, `<span>${label}</span>${icon('right')}`, 'nav-row');
const helpLink = () => btn('manual', 'How to play', 'bare');
export function soundButton(sound) {
  return ibtn('sound', sound ? 'sound' : 'mute', sound ? 'Mute sound' : 'Turn on sound');
}

export function home(profile, save) {
  const secondary = [
    ['armory', 'Armory'],
    ['manual', 'How to play'],
    ['daily', 'Daily challenge'],
    ['skirmish', 'Skirmish'],
  ];
  if (save) secondary.push(['campaign', 'Campaign']);
  return `<div class="home">
    <header class="home-header">
      ${btn('record', '<span class="face face-0"></span><span>Progress</span>' + icon('right'), 'profile', 'aria-label="Progress"')}
      <h1>${wordmark}</h1>
      <div class="tools">${soundButton(profile.settings.sound)}${ibtn('settings', 'settings', 'Settings')}</div>
    </header>
    <div class="showcase"><div class="scenery scene-dune" aria-hidden="true"></div><canvas id="theater" aria-hidden="true"></canvas></div>
    <nav class="dock ${save ? 'restore' : ''}" aria-label="Main menu">
      ${secondary.map(([key, label]) => btn(key, label, 'dock-key')).join('')}
      ${save ? primary('resume-save', 'Resume battle') : primary('campaign', 'Open campaign')}
    </nav>
  </div>`;
}

const stars = (bits) =>
  `<span class="stars" aria-hidden="true">${[1, 2, 4].map((n) => icon('star', bits & n ? 'gold' : '')).join('')}</span>`;
function goals(cfg, bits = 0) {
  const names = ['Win the battle', 'Keep your base undamaged', GOALS[cfg.goal][0]];
  return `<ul class="goals">${names
    .map((name, i) => {
      const earned = bits & (1 << i);
      return `<li>${icon('star', earned ? 'gold' : '')}<span class="sr">${earned ? 'Star earned. ' : 'Star available. '}</span>${name}</li>`;
    })
    .join('')}</ul>`;
}

function preview(map, label = map.name + ' battlefield') {
  return `<div class="map-preview art-${map.art}"><canvas id="mini" aria-label="${attr(label)}"></canvas></div>`;
}
function stage(media, content, action = '', cls = '') {
  return `<div class="stage ${cls}"><div class="visual">${media}</div><div class="side"><div class="scroll-body">${content}</div>${action}</div></div>`;
}

function powerHelp(cfg) {
  const p = POWERS[cfg.power];
  return p.info + ' Recharges in ' + p.cooldown * (cfg.mod === 5 ? 0.5 : 1) + ' seconds.';
}
function facts(cfg) {
  const bot = BOTS[cfg.bot],
    p = POWERS[cfg.power],
    rule = MODS[cfg.mod];
  return `<dl class="brief-facts">
    ${row('Difficulty', bot.name, bot.description)}
    ${row('Support', p.name, powerHelp(cfg))}
    ${cfg.mod ? row('Rule', rule.name, rule.info) : ''}
  </dl>`;
}
export function campaign(profile, index) {
  const m = MISSIONS[index],
    map = MAPS[m.map];
  const pick = btn(
    'missions',
    `<span class="op-id">${index + 1}</span><span>${m.title}</span>${icon('down')}`,
    'select-mission',
    'aria-label="Choose mission, ' + m.title + '"',
  );
  const goal = `<div class="objectives"><div class="group-title"><h2>Objectives</h2>${tip('objectives', m.brief + ' You can earn stars over several wins.')}</div>${goals(m, profile.stars[index])}</div>`;
  const info = `${pick}${goal}${facts(m)}`;
  return screen('ops', 'Campaign', stage(preview(map), info, primary('deploy', 'Start mission')), helpLink());
}
export function missionList(profile, index, expanded = false) {
  const next = unlocked(profile),
    limit = 5;
  const first = Math.min(Math.max(0, index - 2), MISSIONS.length - limit);
  const list = MISSIONS.map((m, i) => {
    if (!expanded && (i < first || i >= first + limit)) return '';
    const locked = i > next,
      bits = profile.stars[i],
      n = [1, 2, 4].filter((s) => s & bits).length;
    return btn(
      'mission-' + i,
      `<span class="op-id">${i + 1}</span><span>${m.title}</span>${locked ? icon('lock') : stars(bits) + icon('right')}`,
      'op-item' + (i === index ? ' active' : ''),
      `aria-current="${index === i}" aria-label="Mission ${i + 1}, ${m.title}, ${locked ? 'locked' : n + ' stars'}" ${locked ? 'disabled' : ''}`,
    );
  }).join('');
  return screen(
    'mission-picker',
    'Choose mission',
    `<nav class="ops-list" aria-label="Missions">${list}${!expanded && MISSIONS.length > limit ? btn('more-missions', 'Show more' + icon('down'), 'show-more') : ''}</nav>`,
    tip('missions', 'Win each mission to unlock the next one.'),
    'dismiss-list',
  );
}

function choice(actions, selected, what, label) {
  return `<div class="segments ${what}" role="group" aria-label="${label}">${actions
    .map((name, i) => btn(what + '-' + i, name, 'segment', `aria-pressed="${selected === i}"`))
    .join('')}</div>`;
}
function group(label, controls, text) {
  return `<div class="setting-group"><div class="group-title"><h2>${label}</h2>${text ? tip(label, text) : ''}</div>${controls}</div>`;
}
function cycle(key, label, current) {
  return `<div class="cycle ${key}-cycle">${ibtn(key + '-prev', 'arrow', 'Previous ' + label)}<b>${current}</b>${ibtn(key + '-next', 'right', 'Next ' + label)}</div>`;
}

export function setup(cfg, profile) {
  const map = MAPS[cfg.map],
    daily = cfg.mode === 'daily',
    mod = MODS[cfg.mod];
  let body;
  if (daily) {
    const best = profile.daily?.date === cfg.date && profile.daily.best;
    body = `<h2 class="name">${map.name}</h2>${facts(cfg)}${best ? '<dl>' + row('Fastest win', clock(best)) + '</dl>' : ''}`;
  } else {
    body =
      group(
        'Difficulty',
        choice(
          BOTS.map((b) => b.name),
          cfg.bot,
          'bot',
          'Difficulty',
        ),
        BOTS[cfg.bot].description,
      ) +
      group(
        'Support',
        choice(
          POWERS.map((p) => p.name),
          cfg.power,
          'power',
          'Support',
        ),
        powerHelp(cfg),
      ) +
      group('Rule', cycle('mod', 'rule', mod.name), mod.info);
  }
  return screen(
    'setup ' + cfg.mode,
    cfg.title,
    stage(
      preview(map) + (daily ? '' : cycle('map', 'map', map.name)),
      body,
      primary('deploy', daily ? 'Start challenge' : 'Start skirmish'),
    ),
    daily
      ? tip('daily challenge', 'Win as fast as you can. A new battle starts each day.')
      : btn('randomize', 'Shuffle setup', 'bare'),
  );
}

function numbers(u, game) {
  const classes = game && !game.allowed(4) ? CLASS.slice(0, 2) : CLASS;
  return classes.map((label, i) => label + ' ' + Math.round(u.hit[i] / u.interval)).join(', ') + '.';
}
export function armory(index, game = null) {
  const u = UNIT[index];
  const list = UNIT.map((v, i) =>
    game && !game.allowed(i)
      ? ''
      : btn('unit-' + i, unitPic(i), 'unit-tab', `aria-pressed="${index === i}" aria-label="${v.name}"`),
  ).join('');
  const advice =
    game && !game.allowed(4)
      ? { 1: 'Use Rockets against Tanks and other armor.', 3: 'Keep Tanks away from enemy Rockets.' }[index]
      : null;
  const info = `<div class="unit-details">
    <div class="unit-title"><h2 class="name">${u.name}</h2>${tip(u.name, advice || u.info)}<span class="unit-price">${icon('supply')}${u.cost}<span class="sr"> supply</span></span></div>
    <dl>
    ${row('Class', CLASS[u.type])}
    ${row('Strong against', strength(index, game), 'Damage per second. ' + numbers(u, game))}
    ${row(
      'Weak against',
      counters(index, game)
        .map((i) => UNIT[i].name)
        .join(' and '),
    )}
    ${row('Health', u.hp)}
    ${row('Range', u.range + (u.range === 1 ? ' hex' : ' hexes'))}
    ${row('Speed', u.speed + ' hexes per second')}
    </dl>
  </div>`;
  const tabs = `<nav class="unit-list" aria-label="Units">${list}</nav>`;
  const media = `<div class="armory-preview">${unitPic(index)}</div>`;
  return screen(
    'armory',
    'Armory',
    stage(media, info, tabs),
    game ? '' : helpLink(),
    game ? 'close' : 'back',
  );
}

const lessons = [
  [
    'Deploy a unit',
    'Tap a unit card, then its destination. You can also drag the card onto the map. Your first order starts the clock.',
  ],
  [
    'Move or attack',
    'Tap a blue unit, then a destination or an enemy. Units fire when they stop. Tap an enemy first to see which units can beat it.',
  ],
  ['Capture a relay', 'Send more units than the enemy to A, B or C. A tie makes that relay neutral.'],
  [
    'Launch a missile',
    'The missile charges while either side leads. Take the lead to claim the charge. When it fills, hold the lead for 3 seconds to fire.',
  ],
  [
    'Spend supply',
    'You can have five units on the map. Choose a card and a destination while the factory recharges to queue one more order.',
  ],
  [
    'Collect crystals',
    'Move a unit onto a crystal for 25 supply, or 45 in Gold rush. Occupy the enemy mine to slow their supply.',
  ],
  [
    'Use support',
    'Tap your support, then a hex. It also affects adjacent hexes. Move out of red circles before Pulse hits.',
  ],
  [
    'Time limit',
    'The missile charges twice as fast in the last minute. At 3 minutes, the side with more hits wins. Time in the lead breaks ties. If both match, the next lead wins.',
  ],
];
export function manual(game, expanded = false) {
  const topics = lessons
    .slice(0, expanded ? lessons.length : 4)
    .map(([title, body], i) => {
      if (i === 5 && game?.edition === 1) body = body.split(' Occupy')[0];
      return `<details name="lessons"><summary>${title}${icon('down')}</summary><p>${body}</p></details>`;
    })
    .join('');
  return screen(
    'guide',
    'How to play',
    `<div class="utility-body"><div class="lesson-intro">${game ? '' : preview(MAPS[0], 'Blue holds two relays and controls the missile. Red holds one relay.')}<p class="summary">Hold more relays to fire the missile. Hit the enemy base twice to win.</p></div>
      <div class="lesson-list">${topics}${!expanded ? btn('more-lessons', 'Show more' + icon('down'), 'show-more') : ''}</div></div>`,
    '',
    'close',
  );
}

export const speedOptions = [0.7, 1, 1.5];
export function settings(s) {
  const display = [
    ['motion', 'Motion effects'],
    ['contrast', 'Team symbols'],
    ['battery', 'Battery saver'],
  ];
  const audio = [
    ['sound', 'Sound'],
    ...(s.sound
      ? [
          ['music', 'Music'],
          ['fx', 'Sound effects'],
          ['radio', 'Radio calls'],
        ]
      : []),
  ];
  const switches = (toggles) =>
    toggles
      .map(([key, label]) =>
        btn(
          'toggle-' + key,
          '<span>' + label + '</span><i class="switch"></i>',
          'switch-row',
          `role="switch" aria-checked="${s[key]}"`,
        ),
      )
      .join('');
  const options =
    group(
      'Game speed',
      choice(
        speedOptions.map((v) => v + '×'),
        speedOptions.indexOf(s.speed),
        'speed',
        'Game speed',
      ),
    ) +
    group(
      'Battle layout',
      choice(LAYOUTS, LAYOUTS.indexOf(s.layout), 'layout', 'Battle layout'),
      'Folded puts the map and controls on separate halves of a large screen.',
    );
  return screen(
    'options',
    'Settings',
    `<div class="utility-body"><div class="choices">${options}</div><div class="switches"><div class="display-toggles">${switches(display)}</div><div class="audio-toggles">${switches(audio)}</div></div></div>`,
    '',
    'close',
  );
}

export function record(p) {
  const stats = [
    ['Campaign stars', `<span class="rank-progress">${totalStars(p)} of ${numStars}</span>`],
    ...(p.played ? [['Battles won', p.wins + ' of ' + p.played]] : []),
    ...(p.fastest ? [['Fastest win', clock(p.fastest)]] : []),
    ...(p.streak && Date.parse(isoDay()) - Date.parse(p.lastDailyWin) <= 86400000
      ? [['Daily streak', p.streak + (p.streak === 1 ? ' day' : ' days')]]
      : []),
  ];
  return screen(
    'progress',
    'Progress',
    `<div class="utility-body"><div class="profile-view"><span class="face face-0"></span><h2>${rankName(p)}</h2>${tip('rank', 'Earn campaign stars to increase your rank. Progress is saved in this browser.')}</div>
    <div class="progress-data"><dl>${stats.map((s) => row(...s)).join('')}</dl>${primary('campaign', 'Open campaign')}</div></div>`,
    '',
    'close',
  );
}

export function pause(g) {
  return `<div class="paused">
    <h2>Paused</h2>
    <div class="pause-controls">
      ${navButton('manual', 'How to play')}${navButton('army-modal', 'Armory')}
      ${navButton('settings', 'Settings')}${navButton('restart', 'Restart battle')}
    </div>
    ${primary('resume', 'Resume battle')}
    ${btn('save-exit', g.started ? 'Save and exit' : 'Exit battle', 'bare')}
  </div>`;
}
export function confirmBattle(restart) {
  return `<div class="confirm">
    <h2>${restart ? 'Restart battle?' : 'Replace saved battle?'}</h2>
    ${primary(restart ? 'retry' : 'replace', restart ? 'Restart battle' : 'Replace and start')}
    ${btn('close', restart ? 'Cancel restart' : 'Keep saved battle', 'bare')}
  </div>`;
}
export function result(g, profile) {
  const won = g.winner === 0,
    cfg = g.config,
    story = cfg.mode === 'campaign',
    last = story && cfg.index === MISSIONS.length - 1;
  const next = story && won && !last;
  const bits = story ? profile.stars[cfg.index] : 0;
  const missing = [!(bits & 2) && 'Keep your base undamaged', !(bits & 4) && GOALS[cfg.goal]?.[0]].filter(
    Boolean,
  );
  const outcome =
    g.finish === 'control'
      ? 'Decided by time in the lead'
      : g.finish === 'overtime'
        ? 'Decided in overtime'
        : '';
  const best = won && cfg.mode === 'daily' && profile.daily?.date === cfg.date ? profile.daily.best : null;
  const advice =
    g.sides[1].stats.used[4] >= 2
      ? 'Send a Rocket or Rover to attack a Wasp.'
      : g.sides[1].stats.used[5]
        ? g.allowed(4)
          ? 'Use a Wasp against an Atlas.'
          : 'Attack an Atlas with Rockets from opposite sides.'
        : g.sides[0].stats.ore === 0
          ? 'Send a Rover to collect crystals for more supply.'
          : 'Send a fast unit to an empty relay while the missile charges.';
  return `<div class="result ${won ? 'won' : 'lost'}">
    <div class="result-title"><h2>${won ? (last ? 'Campaign complete' : 'Victory') : 'Defeat'}</h2>${won ? '' : tip('this battle', advice)}</div>
    <div class="end-score"><span class="blue">You <b>${g.hits[0]}</b></span><span class="red">Enemy <b>${g.hits[1]}</b></span></div>
    ${outcome ? '<p>' + outcome + '</p>' : ''}
    ${won && story ? `<div class="result-stars" aria-label="${3 - missing.length} of 3 stars">${stars(bits)}${missing.length ? tip('remaining objectives', missing.join('. ') + '.') : ''}</div>` : ''}
    ${best ? '<dl>' + row('Time', clock(g.time)) + (clock(best) !== clock(g.time) ? row('Fastest win', clock(best)) : '') + '</dl>' : ''}
    ${primary(next ? 'next-mission' : 'retry', next ? 'Next mission' : won ? 'Play again' : 'Retry battle')}
    <div class="end-actions">${btn('home', 'Home', 'bare')}${next ? btn('retry', 'Replay mission', 'bare') : btn('setup', story ? 'Campaign' : cfg.title, 'bare')}</div>
  </div>`;
}

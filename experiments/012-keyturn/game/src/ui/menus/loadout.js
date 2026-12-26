// Loadout: every unit and commander to pick from, the six you bring, and the facts about the one that is picked.
import { h, ico, portrait, shortName } from './dom.js';
import { hub, topbar, newTag, tipOn, units } from './parts.js';
import { beats, beatenBy, deckWarning } from './matchups.js';
import { UNITS, STRUCTURES, COMMANDERS, COMBAT_UNITS, dps } from '../../sim/data.js';
import { OPS, isFresh } from '../../meta/campaign.js';

// data: {pick: {unit}|{commander}, back}. `pick` is what the player asked to see; `back` leaves out the tabs.
export function loadout(ui, data) {
  const { app } = ui, p = app.profile;
  let armed = -1, filled = null; // the place in the six that waits for another unit, and the one that just got it
  const picked = () => data.pick?.unit || data.pick?.commander || p.deck[0];
  const owned = (id) => p.units.includes(id) || p.commanders.includes(id), used = (id) => p.deck.includes(id) || p.commander === id;

  const slots = p.deck.map((_, i) => h('button.slot', { onclick: () => tapSlot(i) })), title = h('h2', 'Your six units'), note = h('p.note', { role: 'status' }), sheet = h('div.sheet');
  const tile = (id, name, pic, cost, tap) => h('button.tile', { 'data-id': id, class: owned(id) ? '' : 'locked', role: cost ? null : 'radio', onclick: () => tap(id) },
    pic, h('span', name), cost && owned(id) ? h('b.cost', String(cost)) : null, ico(owned(id) ? 'check' : 'lock', 'mark'), isFresh(p, id) ? newTag() : null);
  const group = (heading, tiles, attrs) => h('section.group', h('h2', heading), h('div.tiles', { 'aria-label': heading, role: 'group', ...attrs }, tiles));
  const pool = h('div.page.pool.scroll',
    Object.entries(STRUCTURES).map(([from, s]) => group(s.name, COMBAT_UNITS.filter((t) => UNITS[t].from === from).map((t) => tile(t, shortName(t), portrait(app, t), UNITS[t].cost, tapUnit)))),
    group('Commander', Object.values(COMMANDERS).map((c) => tile(c.id, c.name.split(' ').at(-1), ico('cmd-' + c.id), 0, tapCommander)), { role: 'radiogroup' }));
  const tiles = [...pool.querySelectorAll('.tile')];

  function pick(to) { data.pick = to; ui.address('loadout-' + picked()); draw(); }
  function tapUnit(t) {
    const at = p.deck.indexOf(t);
    if (armed >= 0 && at < 0 && owned(t)) return put(armed, t);
    if (armed >= 0 && at >= 0) armed = at;
    ui.sound(owned(t) ? 'select' : 'deny'); pick({ unit: t }); reveal();
  }
  function tapSlot(i) {
    if (filled?.i === i && performance.now() - filled.at < 500) return; // the second half of a double tap
    const t = picked();
    if (UNITS[t] && owned(t) && !used(t)) return put(i, t);
    armed = armed === i ? -1 : i; ui.sound('select'); pick({ unit: p.deck[i] });
  }
  function put(i, t) { p.deck[i] = t; app.save(); armed = -1; filled = { i, at: performance.now() }; ui.sound('deploy'); ui.haptic('confirm'); pick({ unit: t }); }
  function tapCommander(c) {
    if (!owned(c)) ui.sound('deny'); else if (used(c)) ui.sound('select'); else { p.commander = c; app.save(); ui.sound('confirm'); ui.haptic('tap'); }
    armed = -1; pick({ commander: c }); reveal();
  }
  const reveal = (block = 'nearest') => pool.querySelector('.sel')?.scrollIntoView({ block });

  function draw() {
    const id = picked(), offer = UNITS[id] && owned(id) && !used(id) ? id : null; // could take a place in the six
    slots.forEach((b, i) => {
      const t = p.deck[i]; if (b.dataset.t !== t) { b.dataset.t = t; b.replaceChildren(portrait(app, t)); }
      b.classList.toggle('sel', i === armed);
      b.setAttribute('aria-label', offer ? `Replace ${UNITS[t].name} with ${UNITS[offer].name}` : UNITS[t].name); b.setAttribute('aria-pressed', i === armed);
    });
    // What to do next stands where the heading was, so nothing under it moves.
    note.textContent = !owned(id) ? `Win mission ${OPS.findIndex((o) => o.reward.unit === id || o.reward.commander === id) + 1} to unlock ${UNITS[id] ? `the ${UNITS[id].name}` : COMMANDERS[id].name}.`
      : offer ? `Tap a unit to replace it with the ${UNITS[offer].name}.` : armed >= 0 ? `Tap a replacement for the ${UNITS[p.deck[armed]].name}.` : deckWarning(p) || '';
    title.classList.toggle('sr', !!note.textContent);
    for (const b of tiles) {
      const t = b.dataset.id, u = UNITS[t], c = COMMANDERS[t];
      if (t === id && b.querySelector('.fresh')) { b.querySelector('.fresh').remove(); p.seen[t] = 1; app.save(); } // looking at it is enough
      b.classList.toggle('sel', t === id); b.classList.toggle('used', used(t)); b.classList.toggle('out', armed >= 0 && owned(t) && t !== id && (!u || used(t)));
      b.setAttribute('aria-label', (u ? `${u.name}, ${u.cost} credits` : `${c.name}, ${c.abilityName}`) + (!owned(t) ? ', locked' : u && used(t) ? ', in your loadout' : ''));
      b.setAttribute(u ? 'aria-pressed' : 'aria-checked', u ? t === id : used(t));
    }
    sheet.replaceChildren(...(UNITS[id] ? unitSheet : commanderSheet)(ui, id, data.back ? 'h2' : 'h1'));
  }
  draw();

  const tabs = data.back ? { top: topbar(ui, 'Loadout') } : hub(ui, 'loadout');
  const el = h('section.scr.loadout', tabs.top, h('div.pages', pool, h('div.page.squad', h('section.group', title, note, h('div.six', slots)), sheet)), tabs.foot);
  return { el, opaque: true, shown: () => reveal('start'), layout: (size, changed) => { if (changed) reveal('start'); }, address: () => (data.pick ? 'loadout-' + picked() : 'loadout') };
}

const hexes = (n) => `${n} ${n === 1 ? 'hex' : 'hexes'}`, fact = (label, value) => h('div', h('dt', label), h('dd', value));
// Units and commanders fill the same places: picture, name, a line and a sentence, and numbers under them.
const who = (picture, heading, name, line, text, more = null) => h('div.who', picture, h('div', h('div.name', h(heading, name), more), line, h('p.does', text)));
const MOST = 7; // faces in a row: a longer list says how many more its tip has
function unitSheet(ui, t, heading) {
  const { app } = ui, u = UNITS[t], lists = [['Beats', beats(t)], ['Loses to', beatenBy(t)]].filter(([, ts]) => ts.length);
  const row = (ts) => { const faces = units(app, ts.length > MOST ? ts.slice(0, MOST - 1) : ts); if (ts.length > MOST) faces.append(h('li.dim', `+${ts.length - MOST + 1}`)); return faces; };
  // Both lists are one button. Where the page has no room for them, a small one beside the name opens the same tip.
  const tip = { 'aria-label': 'What it beats and loses to', onclick: tipOn(ui, () => lists.map(([label, ts], i) => h('div', h('b', `${i ? 'It' : 'At the same cost it'} ${label.toLowerCase()}`), units(app, ts, { names: true })))) };
  return [
    who(portrait(app, t), heading, u.name, h('p.cost', `${u.cost} credits`), u.blurb, lists.length ? h('button.more', tip, ico('info')) : null),
    h('dl.facts', fact('Health', String(u.hp)), u.heal ? fact('Repair', `${Math.round(u.heal / u.reload)} a second`) : fact('Damage', `${Math.round(dps(t))} a second`), fact('Range', hexes(u.range)), fact('Speed', `${hexes(+(1 / u.move).toFixed(1))} a second`)),
    lists.length ? h('button.clash', { ...tip, style: { '--most': Math.min(MOST, Math.max(...lists.map(([, ts]) => ts.length))) } }, lists.map(([label, ts]) => [h('span', label), row(ts)]), h('span.more', ico('info'))) : null,
  ].filter(Boolean);
}
function commanderSheet(ui, id, heading) {
  const c = COMMANDERS[id];
  return [who(ico('cmd-' + id), heading, c.name, h(heading === 'h1' ? 'h2' : 'h3', c.abilityName), c.blurb), h('dl.facts.few', fact('Cost', `${c.cost} credits`), fact('Recharge', `${c.cd} seconds`))];
}

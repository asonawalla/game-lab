// The end of a match, over the board it was played on: the word, what it earned or one piece of advice, and where to go next.
import { h, ico, portrait } from './dom.js';
import { button, goals, medal } from './parts.js';
import { tipFor } from './tips.js';
import { UNITS, COMMANDERS } from '../../sim/data.js';
import { DIFFICULTY } from '../../meta/campaign.js';
import { tierOf } from '../../meta/ladder.js';

const EASIER = { elite: 'veteran', veteran: 'recruit' };

// data: {info, result, rival, op, diff, nextOp, gained: [medal index], unlocked: [{unit}|{commander}], ladder: {before, after, delta, promoted}}
export function results(ui, data) {
  const { app } = ui, { result: s, op, ladder: L, nextOp: next } = data, rec = op && app.profile.ops[op.id];
  // What was just earned appears piece by piece, each in the place kept for it: {ms after the one before, show, sound}.
  const queue = [], later = (ms, el, sound) => { el.classList.add('later'); queue.push({ ms, sound, show: () => el.classList.remove('later') }); return el; };
  let timer = 0, raf = 0;

  // ---------- what happened ----------
  const said = [h('h1', s.won ? 'Victory' : 'Defeat')];
  if (L) {
    const num = h('b', String(L.before)), set = (v) => { num.textContent = Math.round(v); };
    said.push(h('p.tally', 'Rating', num, L.delta ? h('span.dim', (L.delta < 0 ? '−' : '+') + Math.abs(L.delta)) : null));
    queue.push({ ms: 420, show() {
      if (data.seen) return set(L.after);
      const from = performance.now(); let ticks = 0;
      const step = (t) => { const k = data.seen ? 1 : Math.min(1, (t - from) / 850); set(L.before + L.delta * (1 - (1 - k) ** 3)); if (k * 9 > ticks) { ticks++; ui.sound('tick'); } if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    } });
    if (tierOf(L.after) !== tierOf(L.before)) said.push(later(950, h('h2', `You ${L.promoted ? 'reached' : 'dropped to'} ${tierOf(L.after).name}`), L.promoted && 'promote'));
  }
  if (op && s.won) {
    const list = goals(app, op); said.push(list);
    for (const i of data.gained) {
      const slot = list.children[i]; slot.firstChild.replaceWith(medal(i, false));
      queue.push({ ms: 420, sound: 'medal', show: () => slot.firstChild.replaceWith(medal(i, true, 'stamp')) });
    }
  }
  const tip = s.won || s.reason === 'conceded' ? '' : tipFor({ result: s, rival: data.rival, profile: op?.tutorial ? { deck: op.deck, units: op.deck } : app.profile, mapId: op?.map || data.info.opp?.mapId, tries: rec?.losses });
  if (tip) said.push(h('p', tip));

  // ---------- where next ----------
  const prizes = data.unlocked.map((u) => later(460, h('button.row', { onclick: () => { ui.sound('open'); ui.go('loadout', { back: true, pick: u }); } },
    u.unit ? portrait(app, u.unit) : ico('cmd-' + u.commander), `${u.unit ? `The ${UNITS[u.unit].name}` : COMMANDERS[u.commander].name} is unlocked`, ico('right', 'go')), 'unlock'));
  const again = () => app.startOp(op, data.diff), easier = !s.won && rec?.losses > 1 && !rec.medals[0] && EASIER[data.diff]; // once won, there is nothing left to earn by going easier
  const main = L ? ['Next match', () => ui.jump('ladder')] : !s.won ? ['Try again', again] : next ? ['Next mission', () => ui.jump('campaign', { op: next })] : ['Ladder', () => ui.jump('ladder')];
  // Two more at most. An easier try takes the place of the loadout, or of the campaign when the advice is about the loadout, which then has the tabs.
  const swap = easier && /Bring/.test(tip);
  const more = [
    op && s.won && ['Play again', again],
    easier && [`Try on ${DIFFICULTY[easier].name}`, () => app.startOp(op, easier)],
    swap ? ['Loadout', () => ui.jump('loadout')] : (L || !s.won) && !easier && !op?.tutorial && ['Loadout', () => ui.go('loadout', { back: true })],
    op && !(s.won && next) && !swap && ['Campaign', () => ui.jump('campaign')],
  ].filter(Boolean);

  const el = h('section.scr.over.results', h('div.pages', h('div.page.says', said), h('div.page.does', prizes.length ? h('div.group', prizes) : null,
    h('div.group', h('div.acts', button(ui, ...main, 'primary')), h('div.acts', more.map((b) => button(ui, ...b)))))));
  const play = (q) => { q.show(); if (q.sound) { ui.sound(q.sound); ui.haptic('confirm'); } };
  const run = () => { if (queue.length) timer = setTimeout(() => { play(queue.shift()); run(); }, queue[0].ms); else data.seen = true; };
  // Everything at once: motion is reduced, or a tap asked for it, or this page has been seen before and stays quiet.
  const finish = () => { const last = !data.seen && queue.at(-1); clearTimeout(timer); data.seen = true; el.classList.add('still'); while (queue.length > (last ? 1 : 0)) queue.shift().show(); if (last) play(queue.shift()); };
  return {
    el, opaque: false, hush: data.seen ? undefined : 700, // the last taps of a match must not leave this page
    shown() { if (data.seen || ui.calm) return finish(); timer = setTimeout(run, 380); el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) finish(); }); },
    destroy() { clearTimeout(timer); cancelAnimationFrame(raf); data.seen = true; },
  };
}

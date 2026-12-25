// After the flight: the score with its stars, one line of advice, and what to do next, straight on the picture of the shuttle where it stopped. A crash has a title in the place of the score. The points
// behind the score are a panel. The words are white or ink, and the buttons have a lighter fill where ink could not be seen: that hangs on the picture, see ui.setGround().
import { h } from './dom.js';
import { button, icon, panel } from './kit.js';
import { group } from './format.js';
import { crashAdvice, landingAdvice } from '../game/coach.js';
import { SAY } from '../game/say.js';
import { fullMission, missionById, MISSIONS } from '../game/missions.js';

/** How far the ink of a digit begins behind the edge of its box, in em, in the letters of the score: a 1 by three times as much as a 4. The first one is moved back by that, so that it stands on the clear edge. */
const LEAD = [0.036, 0.061, 0.04, 0.031, 0.019, 0.035, 0.036, 0.023, 0.031, 0.032];

/** The mission to go on with: the one the records ask for, else the next open one, never the one just flown. null when there is no other. Pure. */
export function nextAfter(progress, m) {
  const own = fullMission(m).id, id = progress.nextMission(), open = MISSIONS.filter((x) => x.id !== own && !progress.lock(x.id)); if (id && id !== own) return missionById(id);
  const at = MISSIONS.findIndex((x) => x.id === own); return open.find((x) => MISSIONS.indexOf(x) > at) || open[0] || null;
}

/** The buttons, the advice above them, and "All missions". what = the large thing on the left. */
function endScreen(ctx, data, cls, what, advice) {
  const next = nextAfter(ctx.progress, data.mission), again = button('Fly again', () => ctx.act('restart'), { kind: 'primary' });
  const all = button('All missions', ctx.toMissions, { class: 'all' });
  const acts = h('div', { class: 'acts' }, button('Watch replay', () => ctx.act('replay')), next && button('Next mission', () => ctx.toMap(next), { title: next.title }), again);
  const line = h('p', { class: 'advice', role: 'status' }, advice), result = h('div', { class: 'result' }, what, line, acts), el = h('div', { class: `screen after ${cls}` }, all, result), words = [...result.querySelectorAll('.digits, .star, .name, .advice')].filter((x) => x.textContent || x.matches('.star'));
  const paint = ({ tone, fill } = ctx.ground) => Object.assign(el.dataset, { tone, fill }); paint();
  return {
    el, focus: again, back: () => ctx.act('quit'), keys: { KeyR: () => again.click() }, paint, words: () => words, buttons: () => [...el.querySelectorAll('.btn:not(.primary)')], boxes: () => [all, ...result.children],
    /** It is up, and not just measured. told: while the camera was still on its way (game/app.js), or the last time this page was up. */
    shown() { const { goals } = data.news; if (!data.told && goals.length) { data.told = true; ctx.toast(SAY.goals(goals)); } },
  };
}

export function landingScreen(ctx, data) {
  const { card } = data, n = card.stars, counts = card.counts && !card.facts.loose, total = group(card.total);      // loose: free flight, or a start nearer than the mission's own
  const points = button(['Points', icon('arrow')], () => ctx.open('points'), { class: 'points' });
  const score = h('div', { class: `score${total.length > 3 ? ' long' : ''}`, role: 'img', 'aria-label': `${total} points${counts ? `, ${n} of 3 stars` : ''}` }, h('span', { class: 'digits', vars: { '--lead': LEAD[total[0]] } }, total), counts && h('span', { class: 'won' }, [0, 1, 2].map((i) => h('i', { class: i < n ? '' : 'missing' }, icon('star')))));
  return endScreen(ctx, data, 'landing', [score, points], landingAdvice(card) || card.why);
}
export function crashScreen(ctx, data) {
  const { invertPitch, invertStick } = ctx.progress.settings, { title, tip } = crashAdvice(data.card, data.mission, { device: ctx.flown || ctx.device, invertPitch, invertStick });
  return endScreen(ctx, data, 'crash', h('h1', { class: 'name' }, title), tip.replace(/\.$/, ''));      // a line of advice, set like the one after a landing
}

/** What was done, what it was worth, and what it could have been worth. */
export function pointsPanel(ctx, { screen }) {
  const { card } = screen.data, of = (i) => (i.kind === 'score' ? `${i.points} of ${i.max}` : `${i.points > 0 ? '+' : ''}${group(i.points)}`);
  const line = (i) => h('tr', { title: i.note }, h('th', { scope: 'row' }, i.label), h('td', {}, i.value), h('td', {}, of(i)));
  const p = panel({ name: 'Points', class: 'points-panel', onClose: ctx.close, body: () => h('table', { class: 'sums' }, h('tbody', {}, card.items.map(line)), h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total'), h('td', {}), h('td', {}, group(card.total))))) });
  return { el: p.el, focus: p.el.querySelector('button'), reads: true };
}

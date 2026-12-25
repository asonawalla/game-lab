// Records: the missions that have been landed, every touchdown on one runway, and the goals.
import { h } from './dom.js';
import { icon, panel, row, showMore, stars } from './kit.js';
import { dist, group, sink } from './format.js';
import { missionById, MISSIONS } from '../game/missions.js';
import { dailyMission } from '../game/daily.js';
import { FT2M } from '../shared/units.js';

const NONE = 'Your landings appear here.', FIRST = 8, LAST = 30;      // rows before "Show more"; landings in the drawing: all of them would be one white block
/** The runway of the drawing in feet, as long as the longest one, and the line at which to touch down. */
const RUNWAY = { length: 15000, half: 150, aim: 2500 };
/** Where a landing stands in the drawing, 0..1 along and across. One beside the runway or past its ends stands at the edge. Pure. */
export function spotOf(t) {
  const clamp = (v) => Math.max(0, Math.min(1, v)); return { along: clamp(t.downrange / FT2M / RUNWAY.length), across: clamp((t.lateral / FT2M / RUNWAY.half + 1) / 2) };
}

/**
 * The landings to draw, the very last one at the end. The saves know only the day of a landing, so slot says where the last one is booked; without it (an old save) it is one of the newest day. Pure.
 */
export function lately(list, slot) {
  const last = list.filter((t) => t.missionId === slot).at(-1) || list.reduce((a, t) => (t.day >= a.day ? t : a)); return [...list.filter((t) => t !== last).sort((a, b) => a.day - b.day).slice(1 - LAST), last];
}
/** What a landing is called. Free flight and practice from a nearer start are booked together, so nobody knows which of them it was. */
const nameOf = (id) => { const title = id === 'daily' ? 'Daily mission' : missionById(id)?.title; return title ? `${title}: ` : ''; };

/** Touchdowns as square marks on the runway, seen from above: it begins at the lower edge, and the last landing is orange. */
function touchdowns(list) {
  const aim = { '--at': RUNWAY.aim / RUNWAY.length }, words = (t) => `${nameOf(t.missionId)}${dist(Math.abs(t.downrange))} ${t.downrange < 0 ? 'before' : 'down'} the runway, ${sink(t.sink)}`;
  return h('figure', { class: 'touchdowns', 'aria-label': 'Where you touched down' },
    h('div', { class: 'ground' }, h('i', { class: 'middle' }), h('i', { class: 'aim', vars: aim }),
      list.map((t, i) => { const p = spotOf(t); return h('i', { class: `spot${i === list.length - 1 ? ' last' : ''}`, title: words(t), vars: { '--at': p.along, '--side': p.across } }); })),
    h('span', { class: 'best', vars: aim, title: `${dist(RUNWAY.aim * FT2M)} down the runway` }, 'Best point'));
}

export function recordsPanel(ctx, { tab } = {}) {
  const p = ctx.progress, none = () => h('p', {}, NONE);
  const pages = {
    missions() {
      const done = [...MISSIONS.map((m) => [m, p.best(m.id)]), [dailyMission(ctx.today), p.best('daily')]].filter(([, b]) => b.landings > 0); if (!done.length) return none();
      return showMore(done, FIRST, ([m, b]) => row(m.title, () => { ctx.choose(m); ctx.close(); }, { title: m.note, end: [stars(b.stars), h('span', { class: 'value' }, group(b.total))] }));
    },
    touchdowns() { const all = p.allTouchdowns(); return all.length ? touchdowns(lately(all, p.data.last)) : none(); },
    goals: () => showMore(p.goals(), FIRST, (g) => h('div', { class: 'goal' }, h('span', {}, g.text), g.done && h('span', { class: 'end', role: 'img', 'aria-label': 'Done' }, icon('check')))),
  };
  const made = panel({ name: 'Records', class: 'records', tabs: [['missions', 'Missions'], ['touchdowns', 'Touchdowns'], ['goals', 'Goals']], tab, onTab: ctx.turned, onClose: ctx.close, body: (id) => pages[id]() });
  return { el: made.el, tab: made.tab, focus: made.tabButton };
}

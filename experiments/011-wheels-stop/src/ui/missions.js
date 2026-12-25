// The panel with every mission: a tab for each place, a row for each mission, and the daily mission at the foot of all three.
import { icon, panel, row, rows, stars } from './kit.js';
import { focusOn } from './nav.js';
import { fullMission, MISSIONS, SITES_IN_ORDER } from '../game/missions.js';
import { dailyMission } from '../game/daily.js';

export function missionsPanel(ctx, { tab } = {}) {
  const p = ctx.progress, chosen = () => fullMission(ctx.mission).id;
  const pick = (m) => { ctx.choose(m); if (ctx.wide) { made.refresh(); focusOn(now()); } else ctx.close(); };
  const line = (m, won) => { const lock = ctx.lockOf(m), on = m.id === chosen(); return row(m.title, () => pick(m), { chosen: on, quiet: !!lock, title: m.note, end: lock ? icon('lock') : stars(won) }); };
  const made = panel({
    name: 'Missions', class: 'missions', tabs: SITES_IN_ORDER, tab: tab || fullMission(ctx.mission).site, onTab: ctx.turned, onClose: ctx.close,
    body: (site) => { const daily = dailyMission(ctx.today); return [rows('', MISSIONS.filter((m) => m.site === site).map((m) => line(m, p.best(m.id).stars))), rows('daily', line(daily, p.bestDaily(ctx.today).stars))]; },
  });
  const now = () => made.page.querySelector('[aria-current="true"]');
  return { el: made.el, tab: made.tab, focus: now() || made.tabButton };
}

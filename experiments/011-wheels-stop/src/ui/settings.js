// Settings: a tab for each group of game/progress.js, a control for each entry. Changes hold at once.
import { h } from './dom.js';
import { choiceRow, createAsker, panel, row, rows, sliderRow, switchRow } from './kit.js';
import { focusOn } from './nav.js';
import { settingsFor } from '../game/progress.js';

/** After these the next row stands a little further away: what belongs together stands together. */
const ENDS = new Set(['assist', 'sensitivity', 'map', 'volMusic']);
const percent = (v) => `${Math.round(v * 100)}%`;

export function settingsPanel(ctx, { tab } = {}) {
  const p = ctx.progress, list = settingsFor(ctx.hands).filter((x) => !x.hidden), asker = createAsker(), groups = [...new Set(list.map((x) => x.group))];
  function control(x) {
    const value = p.settings[x.key], tell = (v) => ctx.setting(x.key, v);
    return x.type === 'bool' ? switchRow(x.label, value, tell, x.note) : x.type === 'choice' ? choiceRow(x.label, x.options, value, tell, x.note) : sliderRow(x.label, x, value, tell, percent, x.note);
  }
  /** The rows of one tab, in the groups they stand in. */
  function sets(id) {
    const out = [[]]; for (const x of list.filter((y) => y.group === id)) { out.at(-1).push(control(x)); if (ENDS.has(x.key)) out.push([]); }
    return out.filter((l) => l.length).map((l) => rows('sets', l));
  }
  function forget() { p.reset(); ctx.toast('Records deleted.'); focusOn(made.tabButton); erase.disabled = true; }      // a button that is switched off cannot keep the focus
  const erase = asker.wire(row('Delete records'), 'Press again to delete all records', forget);
  const made = panel({
    name: 'Settings', class: 'settings', tabs: groups.map((g) => [g.toLowerCase(), g]), tab, onTab: ctx.turned, onClose: ctx.close,
    body: (id) => { const g = groups.find((x) => x.toLowerCase() === id), last = g === groups.at(-1); return [...sets(g), last && rows('sets', erase), last && h('p', { class: 'legal' }, 'An unofficial tribute. Not affiliated with NASA.')]; },
  });
  return { el: made.el, tab: made.tab, focus: made.tabButton, dispose: asker.drop };
}

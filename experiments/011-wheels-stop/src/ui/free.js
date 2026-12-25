// Free flight: one row for each value, the everyday ones first. The map beside it shows the way that will be flown.
import { button, choiceRow, manyRow, panel, showMore, sliderRow, switchRow } from './kit.js';
import { focusOn } from './nav.js';
import { clock, group } from './format.js';
import { cleanFreeFlight, createFreeFlight, FREE_FLIGHT, runwayOptions } from '../game/missions.js';

const FIRST = FREE_FLIGHT.filter((f) => !f.more).length, RANDOM = 'ROULETTE';

/** A value in the words of its row. Pure. */
export function freeValue(f, v) {
  if (f.unit === 'h') return clock(v);
  if (f.format) return f.format(v);
  return f.unit ? `${group(v)} ${f.unit}` : `${Math.round(v * 100)}%`;
}

/** Random failures happen alone: choosing them takes the others back, and choosing another one takes them back. was, now = the chosen ones before and after. Pure. */
export const failuresAfter = (was, now) => (!now.includes(RANDOM) ? now : was.includes(RANDOM) && now.length > 1 ? now.filter((x) => x !== RANDOM) : [RANDOM]);

export function freePanel(ctx) {
  const p = ctx.progress; let v = cleanFreeFlight(p.data.free); v.failures = failuresAfter([], v.failures);
  function change(key, x) {
    const one = key === 'failures' ? failuresAfter(v.failures, x) : x; v = p.setFree({ ...v, [key]: one }); ctx.preview(createFreeFlight(v));
    if (key === 'site') again('runway'); else if (one !== x) again(key);     // every place has runways of its own
  }
  /** One row anew, with the focus where it was. */
  function again(key) {
    const old = made.page.querySelector(`[data-key="${key}"]`), at = [...old.querySelectorAll('button')].indexOf(document.activeElement), el = line(FREE_FLIGHT.find((f) => f.key === key)); old.replaceWith(el);
    if (at >= 0) focusOn(el.querySelectorAll('button')[at]);
  }
  function line(f) {
    const { key } = f, tell = (x) => change(key, x), options = key === 'runway' ? runwayOptions(v.site) : f.options;
    const el = f.type === 'bool' ? switchRow(f.label, v[key], tell, f.note) : f.type === 'multi' ? manyRow(f.label, options, v[key], tell, f.note) : f.type === 'choice' ? choiceRow(f.label, options, v[key], tell, f.note) : sliderRow(f.label, f, v[key], tell, (x) => freeValue(f, x), f.note);
    el.dataset.key = key; return el;
  }
  const made = panel({
    name: 'Free flight', class: 'free', onClose: ctx.close,
    body: () => { const l = showMore(FREE_FLIGHT, FIRST, line); l.classList.add('sets'); return l; },
    foot: () => !ctx.wide && button('Fly', () => ctx.fly(), { kind: 'primary' }),      // where the map is in sight its own Fly stands beside the panel
  });
  ctx.preview(createFreeFlight(v));
  return { el: made.el, focus: made.page.querySelector('[tabindex="0"]') };
}

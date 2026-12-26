// The title: the rocket, the name, and the way into the game.
import { h, ico } from './dom.js';
import { button, resume } from './parts.js';
import { rocketScene } from './rocket.js';
import { OPS } from '../../meta/campaign.js';

const WORD = 2.95; // the width of "Keyturn" for a font size of 1

export function title(ui) {
  const { app } = ui, p = app.profile, saved = ui.saved(), fresh = !saved && !Object.keys(p.ops).length && !p.ladder.games;
  const icon = (name, label) => h('button.btn.icon', { 'aria-label': label, onclick: () => { ui.sound('open'); ui.go(name); } }, ico(name === 'howto' ? 'help' : name));
  const to = (name, label, cls) => button(ui, label, () => ui.go(name), cls);
  const main = saved ? h('button.btn.primary', { onclick: () => resume(ui) }, 'Resume match')
    : fresh ? button(ui, 'Start mission 1', () => app.startOp(OPS[0], p.difficulty), 'primary') : to('campaign', 'Campaign', 'primary');
  const picture = h('div.t-picture'), word = h('h1', 'Keyturn');
  const acts = h('div.t-acts', icon('howto', 'How to play'), icon('settings', 'Settings'), saved ? to('campaign', 'Campaign') : null, fresh ? null : to('ladder', 'Ladder'), main);
  const foot = h('div.t-foot', app.progressOk === false ? h('p', { role: 'status' }, 'This browser cannot save. Closing the page erases your progress.')
    : saved && !app.matchOk ? h('p', { role: 'status' }, 'This browser cannot save your match. Closing the page ends it.') : null, acts);
  const el = h('section.scr.title', { class: saved ? 'saved' : '' }, picture, word, foot);

  return {
    el, opaque: true,
    layout({ w, h: H, mode }) {
      const css = getComputedStyle(el), left = parseFloat(css.paddingLeft), top = parseFloat(css.paddingTop), floor = foot.offsetTop - 12;
      const wide = mode === 'wide', room = wide ? w / 2 - 16 - left : w - 2 * left, size = Math.floor(Math.min(room / WORD, floor * (wide ? 0.3 : 0.28)));
      const reach = wide ? main.offsetWidth / 2 : w / 2, cx = w - (wide ? parseFloat(css.paddingRight) : 0) - reach; // the rocket stands on the right page, over its button
      const y = Math.round(top + (wide ? floor * 0.07 : 8));
      word.style.cssText = `font-size:${size}px;left:${wide ? Math.round(left - size * 0.05) : Math.round(w / 2 - size * (WORD / 2 + 0.05))}px;top:${y}px`;
      picture.innerHTML = rocketScene({ w, h: H, floor, cx, reach, wide, nose: wide ? top + 12 : y + size * 1.02 });
    },
  };
}

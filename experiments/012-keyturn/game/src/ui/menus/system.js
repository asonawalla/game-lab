// Settings, and the menu of a paused match.
import { h, ico, clock } from './dom.js';
import { topbar, hub, medal, button } from './parts.js';
import { landscape } from './rocket.js';
import { opById } from '../../meta/campaign.js';

const QUALITY = { auto: 'Auto', high: 'High', low: 'Low' };
export function settings(ui, data) {
  const { app } = ui, p = app.profile, S = () => p.settings, apply = () => { app.applySettings(); app.save(); };
  const line = (label, control) => h('div.set', h('span', label), control);
  const slider = (key, label) => {
    const input = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(S()[key] * 100) }), track = h('span.slider', input);
    const show = () => { track.style.setProperty('--v', input.value / 100); input.setAttribute('aria-valuetext', +input.value ? input.value + '%' : 'Off'); };
    input.addEventListener('input', () => { S()[key] = input.value / 100; show(); app.applySettings(); });
    input.addEventListener('change', () => { app.save(); if (key === 'sfx') ui.sound('select'); });
    show(); return h('label.set', h('span', label), track);
  };
  const toggle = (key, label) => h('button.set', { role: 'switch', 'aria-checked': String(!!S()[key]), onclick(e) { S()[key] = !S()[key]; e.currentTarget.setAttribute('aria-checked', S()[key]); ui.sound('tap'); apply(); if (key === 'haptics') ui.haptic('confirm'); } }, label, h('span.switch'));
  const quality = h('div.seg', { role: 'radiogroup', 'aria-label': 'Graphics' }, Object.entries(QUALITY).map(([q, name]) => h('button', { role: 'radio', 'data-q': q, onclick: () => { S().quality = q; mark(); ui.sound('tap'); apply(); } }, name)));
  const mark = () => { for (const b of quality.children) b.setAttribute('aria-checked', b.dataset.q === S().quality); };
  mark();

  const erase = h('button.btn.erase', { onclick: () => ui.ask({ title: 'Erase all progress?', text: `Your medals, units, commanders${ui.saved() ? ', rating and saved match' : ' and rating'} are deleted. This cannot be undone.`, yes: 'Erase progress', danger: true }, () => {
    const keep = { ...S() };
    app.resetProgress(); p.settings = keep; apply(); ui.haptic('confirm'); ui.sound('confirm'); ui.forget();
    erase.disabled = true; erase.textContent = 'Progress erased'; for (const tag of el.querySelectorAll('.fresh')) tag.remove();
    el.querySelector('.row').focus({ preventScroll: true });
  }) }, 'Erase progress');
  // Nothing to erase, nothing to offer.
  const some = Object.keys(p.ops).length || p.ladder.history.length || ui.saved();
  const tabs = data.hub && hub(ui, 'settings'), land = h('div.land', { 'aria-hidden': 'true' });
  const el = h('section.scr.settings', land, tabs ? tabs.top : topbar(ui, 'Settings'), h('div.pages',
    h('div.page', h('div.group', slider('sfx', 'Sound effects'), slider('music', 'Music')), line('Graphics', quality)),
    h('div.page', h('div.group', toggle('haptics', 'Vibration'), toggle('calm', 'Reduce motion')),
      h('button.row', { onclick: () => { ui.sound('open'); ui.go('howto'); } }, 'How to play', ico('right', 'go')), ui.under === 'pause' || !some ? null : erase)), tabs && tabs.foot);
  return {
    el, opaque: true, address: () => 'options',
    // Unfolded, the land of the title fills what the settings leave free.
    layout({ w, h: H, mode }) {
      const end = Math.max(...[...el.querySelectorAll('.page')].map((g) => g.lastElementChild.getBoundingClientRect().bottom)) - el.getBoundingClientRect().top;
      const high = Math.round(Math.min(H * 0.5, H - end - 28));
      land.innerHTML = mode === 'compact' || high < 100 ? '' : landscape(w, high);
    },
  };
}

export function pause(ui, { match }) {
  const { app } = ui, { info } = match, op = info.opId && opById(info.opId), open = (to) => () => ui.go(to);
  const goal = op && !app.profile.ops[op.id]?.medals[1] && !op.goal.lost?.(match.me, match.foe) && op.goal, so = goal?.count && (goal.count === 'time' ? clock(match.sim.time) : match.me.stats[goal.count]);
  const end = op ? { label: 'Restart mission', title: 'Restart this mission?', text: '' } : { label: 'Concede match', title: 'Concede this match?', text: 'It counts as a loss.' };
  // The question about ending the match stands where the buttons were, with Cancel in the place of the button that asked.
  const turn = (to) => { for (const b of [menu, sure]) b.classList.toggle('away', b !== to); ui.asking = to === sure ? keep : null; (to === sure ? sure.querySelector('.btn') : menu.children[1]).focus({ preventScroll: true }); };
  const keep = () => { ui.sound('close'); ui.hush(); turn(menu); };
  const menu = h('div.group.choices', button(ui, 'Resume match', () => match.resume(), 'primary'),
    button(ui, end.label, () => { ui.arm(); turn(sure); }, '', 'open'), button(ui, 'Settings', open('settings'), '', 'open'), button(ui, 'How to play', open('howto'), '', 'open'), button(ui, 'Save and quit', () => app.quitMatch(), '', 'open'));
  const sure = h('div.group.away', { role: 'alertdialog', 'aria-label': `${end.title} ${end.text}` }, h('div.asked', h('h2', end.title), end.text ? h('p', end.text) : null), h('div.acts', h('button.btn', { onclick: keep }, 'Cancel'), button(ui, end.label, () => app.restartMatch(), 'danger')));
  return {
    el: h('section.scr.over.pause', h('div.pages',
      h('div.page.says', h('h1', 'Paused'), goal ? h('ul.goals', h('li', medal(1, false), goal.text + (goal.count ? `, ${so}\u00a0so\u00a0far` : ''))) : null),
      h('div.page.does', h('div.either', menu, sure)))),
    opaque: false, address: () => 'match',
  };
}

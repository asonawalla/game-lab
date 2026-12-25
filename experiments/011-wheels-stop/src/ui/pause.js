// Pause: what goes on from here. The held picture stays beside the panel, or above it.
import { h } from './dom.js';
import { button, createAsker, panel, row, rows } from './kit.js';

export function pauseScreen(ctx, data) {
  const asker = createAsker(), precious = () => ctx.ask('precious') === true, go = () => ctx.act('resume');
  const again = asker.wire(row('Restart'), 'Press again to restart', () => ctx.act('restart'), precious), all = asker.wire(row('All missions'), 'Press again to leave', ctx.toMissions, precious), why = data.reason;
  // The game knows whether this has to be asked: it answers with a question, or it does it at once and the pause is over.
  const handOver = () => { const said = ctx.ask('autoland', { quiet: true }); return typeof said === 'string' && said; }, land = ctx.hands && ctx.ask('canAutoland') === true && asker.wire(row('Let the computer land'), '', handOver, handOver);
  const resume = button('Resume', go, { kind: 'primary' });
  const made = panel({ name: 'Paused', class: 'pause', body: () => [why && h('p', { class: 'why' }, why), rows('', again, row('How to land', () => ctx.open('help')), row('Settings', () => ctx.open('settings')), all, land)], foot: () => resume });
  return { el: h('div', { class: 'screen' }, made.el), focus: resume, sudden: !!data.reason, back: go, keys: { KeyP: go, KeyR: () => again.click() }, dispose: asker.drop };
}

// How to land: the steps of a landing, the controls of each device, and what is on the display.
import { h } from './dom.js';
import { choice, panel, rows, showMore } from './kit.js';
import { controlsOf } from './controls.js';
import { onDisplay } from './display.js';

const STEPS = [
  ['Full approach', 'Keep the flight path on the diamond.'],
  ['The turn', 'Bank with the diamond until you see the runway.'],
  ['10,000 ft', 'Dive at 300 kt. The computer controls the speedbrake.'],
  ['2,000 ft', 'Raise the nose slowly.'],
  ['300 ft', 'Lower the landing gear.'],
  ['50 ft', 'Raise the nose a little more, until the wheels touch.'],
  ['Touchdown', '2,500 ft down the runway, at about 200 kt. Open the drag chute.'],
  ['185 kt', 'Lower the nose slowly.'],
  ['140 kt', 'Hold the brakes and stay on the center line.'],
];
const DEVICES = [['keys', 'Keyboard'], ['mouse', 'Mouse'], ['pad', 'Gamepad']], IN_HAND = [['touch', 'Touch'], ['pad', 'Gamepad']];
const FIRST = 8, FEW = 10;      // lines of a long list, and how many are not a long one yet: a button in the place of two lines hides more than it saves

/** tab may name the device as well: 'controls-gamepad'. So the address keeps it, and a phone that is turned. */
export function helpPanel(ctx, { tab = '' } = {}) {
  const st = ctx.progress.settings, devices = ctx.hands ? IN_HAND : DEVICES, [page, word] = tab.split('-'), asked = devices.find(([, name]) => name.toLowerCase() === word);
  let chosen = !!asked, device = asked ? asked[0] : ctx.device === 'pad' ? 'pad' : ctx.hands ? 'touch' : st.mouseStick ? 'mouse' : 'keys';
  const tabOf = (id) => (id === 'controls' && chosen ? `controls-${devices.find(([d]) => d === device)[1].toLowerCase()}` : id), fact = ([name, text]) => h('div', { class: 'fact' }, h('b', {}, name), h('span', {}, text));
  function controls() {
    const list = h('div', { class: 'keys' }), fill = () => { const all = controlsOf(device, st).map(([name, caps]) => [name, device === 'touch' ? caps[0] : caps.map((c) => h('kbd', {}, c))]); list.replaceChildren(showMore(all, all.length > FEW ? FIRST : FEW, fact)); };
    fill(); return [choice(devices, device, (d) => { device = d; chosen = true; fill(); ctx.turned(tabOf('controls')); }, 'Device'), list];
  }
  const pages = { steps: () => rows('', STEPS.map(fact)), controls, display: () => { const l = showMore(onDisplay(), FIRST, fact); l.classList.add('symbols'); return l; } };
  const made = panel({ name: 'How to land', class: 'help', tabs: [['steps', 'Steps'], ['controls', 'Controls'], ['display', 'Display']], tab: page, onTab: (id) => ctx.turned(tabOf(id)), onClose: ctx.close, body: (id) => pages[id]() });
  return { el: made.el, tab: tabOf(made.tab), focus: made.tabButton, reads: true };
}

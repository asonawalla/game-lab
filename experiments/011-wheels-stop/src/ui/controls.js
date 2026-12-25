// What does what, on each device. The one table behind How to land and the prompts in flight.
/**
 * [action, keys[], gamepad[], mouse[], what thumbs do on the glass[]]. Nose up and nose down change places with the settings that reverse them, one for keys and one for stick, mouse and
 * thumbs. The words for thumbs name what lies on the picture (touch.js), as those in game/thumbs.js do. [] = that is not to be had there, or there is a button that says it itself.
 */
export const CONTROLS = [
  ['Nose up', ['\u2193', 'S'], ['Stick back'], ['Mouse \u2193'], ['Pull the stick down']],
  ['Nose down', ['\u2191', 'W'], ['Stick forward'], ['Mouse \u2191'], ['Push the stick up']],
  ['Bank and steer', ['\u2190', '\u2192'], ['Stick left or right'], ['Mouse \u2190', 'Mouse \u2192'], ['Stick left or right']],
  ['Landing gear', ['G'], ['A'], [], ['Tap GEAR']],
  ['Drag chute', ['Space'], ['X'], [], ['Tap CHUTE']],
  ['Wheel brakes', ['B'], ['RT', 'B'], [], ['Hold BRAKE']],
  ['Open the speedbrake', ['E'], ['RT'], [], ['Slide the lever up']],
  ['Close the speedbrake', ['Q'], ['LT'], [], ['Slide the lever down']],
  ['Speedbrake to the computer', ['F'], ['Y'], [], ['Tap AUTO']],
  ['Change the view', ['C'], ['D-pad'], [], []],
  ['Look around', ['Numpad', 'Right drag'], ['Press right stick'], [], ['Drag on the picture']],
  ['Skip ahead', ['T'], ['L3'], [], []],
  ['Less on the display', ['H'], [], [], []],
  ['Let the computer land', ['L', 'L'], [], [], []],
  ['Pause', ['Esc'], ['Start'], [], []],
  ['Restart', ['R'], ['Hold Back'], [], []],
  ['Mute', ['M'], [], [], []],
];
/** Flying with the mouse has rules of its own. The rest stays on the keyboard. */
const MOUSE = [['Take the stick', ['Click in the window']], ['Nose up'], ['Nose down'], ['Bank and steer'], ['Center the stick', ['Right button']], ['Release the pointer', ['Esc']]];
const FLIP = { 'Nose up': 'Nose down', 'Nose down': 'Nose up' };
/** Which reverse setting counts for this device? Keys have one, sticks, mouse and thumbs share the other. */
export const flipped = (device, st) => !!(device === 'keys' ? st?.invertPitch : st?.invertStick);

/** The keys of an action on 'keys' | 'pad' | 'mouse', or the words for it on 'touch'. st = the settings. What the mouse has no word for stays on the keyboard. */
export function capsFor(action, device, st) {
  const row = CONTROLS.find((c) => c[0] === (flipped(device, st) && FLIP[action] ? FLIP[action] : action)); if (!row) return [];
  return device === 'pad' ? row[2] : device === 'touch' ? row[4] : device === 'mouse' && row[3].length ? row[3] : row[1];
}
/** Everything there is to do on one device: [[action, caps]]. */
export function controlsOf(device, st) {
  if (device === 'mouse') return MOUSE.map(([name, caps]) => [name, caps || capsFor(name, 'mouse', st)]);
  return CONTROLS.map(([name]) => [name, capsFor(name, device, st)]).filter(([, caps]) => caps.length);
}

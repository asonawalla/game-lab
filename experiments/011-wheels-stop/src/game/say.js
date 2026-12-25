// Every sentence that the app itself puts on the screen: toasts, and the reason on the pause page. Rules: docs/INTERFACE.md, sections 1 and 3.
//
// Where a button is named, say.button(...) has picked its name for the hands that fly: gamepad, keys or glass. The names on the glass are the ones ui/touch.js engraves.
const BUTTONS = {
  restart: { pad: 'hold Back', keys: 'press R', touch: 'open Pause' },
  computer: { pad: 'press L', keys: 'press L', touch: 'move the stick' },
  speedbrakeAuto: { pad: 'press Y', keys: 'press F', touch: 'tap AUTO' },
  speedbrake: { pad: 'LT and RT', keys: 'Q and E', touch: 'the lever' },
  clock: { pad: 'press L3', keys: 'press T', touch: 'tap the two arrows' },
};
export const button = (name, device) => BUTTONS[name][device === 'pad' ? 'pad' : device === 'touch' ? 'touch' : 'keys'];
const start = (t) => t[0].toUpperCase() + t.slice(1);

export const SAY = {
  // --- who flies. how: button('computer')
  youFly: 'You are flying.',
  computerFlies: (how) => `The computer is flying. ${start(how)} to take over.`,
  computerFliesFast: (how) => `The computer is flying. ${start(how)} before Mach 1 to keep your stars.`,
  computerLands: 'The computer is landing. This landing earns no stars.',
  computerAsk: (fast) => (fast ? 'Press L again to let the computer fly. Take over above Mach 1 to keep your stars.' : 'Press L again to let the computer land. The landing earns no stars.'),
  computerAskButton: (fast) => (fast ? 'Press again. Take over above Mach 1 to keep your stars.' : 'Press again. The landing earns no stars.'),
  computerLate: 'The computer cannot take over on the ground.',
  starsSoon: (how) => `${start(how)} now, or this landing earns no stars.`,
  // --- the speedbrake
  brakeYours: (how) => `You control the speedbrake. ${start(how)} to give it to the computer.`,
  brakeHands: (what) => `You control the speedbrake with ${what}.`,
  brakeComputer: 'The computer controls the speedbrake.',
  // --- the clock
  clock: (how) => `${start(how)} to skip ahead.`,
  clockStick: 'Let go of the stick first.',
  clockOver: 'This part cannot be skipped.',
  // --- the flight
  gearFast: 'Too fast for the landing gear.',
  lost: (how) => `The runway is out of reach. ${start(how)} to restart.`,
  restartAsk: (device) => `${device === 'pad' ? 'Hold Back' : device === 'touch' ? 'Press' : 'Press R'} again to restart.`,
  ghost: 'The second shuttle is your best landing.',
  /** One or more of game/goals.js. */
  goals: (list) => `${list.length > 1 ? 'Goals' : 'Goal'} reached: ${list.map((g) => g.text).join(' ')}`,
  // --- the machine
  sound: (off) => (off ? 'Sound off' : 'Sound on'),
  padReady: 'Gamepad connected.',
  saved: 'Picture saved.',
  notSaved: 'The picture could not be saved.',
  noFiles: 'This page cannot save pictures. Open the game in its own tab.',
  // --- why the game has paused by itself
  padLost: 'The gamepad was disconnected.',
  stalled: 'The picture stopped for a moment.',
  hidden: 'The game was hidden.',
};

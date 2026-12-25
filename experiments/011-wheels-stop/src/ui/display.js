// What the green symbols on the display mean, and the letters beside them: the Display tab of How to land.
import { s } from './dom.js';

const SYMBOLS = [      // drawing in a 40 by 40 box, name, meaning
  ['M20 13a7 7 0 100 14 7 7 0 100-14M27 20h9M13 20H4M20 13V7', 'Flight path', 'Where the shuttle is going. A square before the final approach.'],
  ['M20 9l11 11-11 11L9 20z', 'Diamond', 'Where it should be going. Keep the flight path on it.'],
  ['M4 14l11 6-11 6zM36 14l-11 6 11 6z', 'Triangles', 'They move up toward 2,000 ft. Raise the nose when they arrive.'],
  ['M5 30h12M23 30h12M8 30l-3 4M13 30l-3 4M26 30l-3 4M31 30l-3 4M11 24V12M8 16l3-4 3 4M29 24V12M26 16l3-4 3 4', 'Ground', 'The bars rise to your wheels. The arrows show how fast.'],
];
/** Every abbreviation that hud/hud.js and hud/hsi.js can draw (tests/ui looks for new ones), in the order in which a flight meets them. */
export const WORDS = [
  ['KEAS, KT', 'Airspeed in knots.'],
  ['M', 'Speed as a multiple of the speed of sound.'],
  ['FT, K, R', 'Height in feet, or thousands of feet. R: measured by radar.'],
  ['CSS, AUTO', 'Who is flying: you, or the computer.'],
  ['SB, SB MAN', 'Speedbrake. Upper mark: where it is. Lower mark: where the computer wants it. MAN: you control it.'],
  ['\u2197 12 KT', 'Wind direction and speed.'],
  ['E, NM', 'On the map: energy, and nautical miles to fly.'],
  ['ACQ, HDG', 'On the way to the turn, and in it.'],
  ['HAC', 'The turn: a circle that ends in front of the runway.'],
  ['90\u00b0 L, 90\u00b0 R', 'On the map: how much of the turn is left, and to which side.'],
  ['S-TRN', 'You are too high. Fly a wide curve to lose height.'],
  ['PRFNL, CAPT', 'Leaving the turn, then joining the final approach.'],
  ['OGS', 'The final approach, 20 degrees down.'],
  ['FLARE, FNLFL', 'Raise the nose at 2,000 ft, and again just before touchdown.'],
  ['GR, GR-DN', 'Landing gear moving, then down.'],
  ['MLSNV', 'The landing beam is off. Go by the runway you see.'],
  ['G', 'In the air: how hard you pull, 1 when you fly straight. On the runway: speed over the ground.'],
  ['JETT', 'The drag chute has been released.'],
];
/** [what stands there, what it means] for all of them, a symbol with its drawing before its name. */
export const onDisplay = () => [...SYMBOLS.map(([d, name, text]) => [[s('svg', { viewBox: '0 0 40 40', 'aria-hidden': 'true' }, s('path', { d })), name], text]), ...WORDS];

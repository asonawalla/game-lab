import { createRecord } from '../src/shared/state.js';
import { FT2M, KT2MS, RAD } from '../src/shared/units.js';

/** A landing described the way a pilot would, turned into a sim record. */
export function landing(o = {}) {
  const v = { sink: 2, down: 2600, kt: 197, lat: 6, nose: 2, noseKt: 158, stop: 11000, stopLat: 6, ogs: 15, hac: 0, bounces: 0, tyres: 0, peak: 305, brake: 10, gear: 300, outcome: 'landed', surface: 'runway', hands: 10, hold: 2, hand: 1, ogsX: 0, off: null, chute: null, why: null, brakeFast: 0, tail: 0, tailPitch: 0, tailTouch: 0, skip: 0, ...o };
  const r = createRecord();
  r.td = { t: 100, downrange: v.down * FT2M, lateral: v.lat * FT2M, sink: v.sink * FT2M, eas: v.kt * KT2MS, gs: v.kt * KT2MS, pitch: 8 * RAD, roll: 0, crab: v.crab ?? 0, surface: v.surface };
  r.hardest = (v.hardest ?? v.sink) * FT2M; r.bounces = v.bounces; r.tireBlown = v.tyres;
  r.nose = { t: 106, eas: v.noseKt * KT2MS, rate: -v.nose * RAD }; r.gear = { t: 80, alt: v.gear * FT2M, eas: 145 };
  r.stop = { t: 150, downrange: v.stop * FT2M, lateral: v.stopLat * FT2M, rollout: (v.stop - v.down) * FT2M, surface: v.surface };
  if (v.chute !== null) r.chute = { t: v.chute, eas: 95 }; r.handsLow = v.hands; r.ogsKtErr = v.hold * KT2MS; r.off = v.off;
  r.ogsErr = v.ogs; r.hacErr = v.hac; r.maxEas = v.peak * KT2MS; r.maxBrakeDecel = v.brake * FT2M; r.outcome = v.outcome;
  r.ogsHand = v.hand; r.ogsXErr = v.ogsX; r.brakeFast = v.brakeFast; r.tailScrape = v.tail; r.tailPitch = v.tailPitch * RAD; r.tailTouch = v.tailTouch; r.skipHigh = v.skip * FT2M; if (v.why) r.tyreWhy = { sink: 0, brakes: 0, fault: 0, ...v.why };
  return r;
}

/** A sim freeze the way the sim writes it down. rolled = seconds since the wheels first touched, null = they never did. */
export function freeze(o = {}) {
  const v = { reason: 'TERRAIN', short: 2000, side: 0, sink: 20, kt: 240, rolled: null, gear: 300, bounces: 0, roll: 0, gamma: -10, push: 0, skip: 0, nz: 1, ...o }, r = createRecord();
  r.outcome = 'crash'; r.crash = { reason: v.reason, t: 90, x: v.side * FT2M, z: v.short * FT2M, sink: v.sink * FT2M, eas: v.kt * KT2MS, roll: v.roll * RAD, gamma: v.gamma * RAD, push: v.push }; r.skipHigh = v.skip * FT2M; r.maxNz = v.nz;
  if (v.gear !== null) r.gear = { t: 80, alt: v.gear * FT2M, eas: 145 };
  if (v.off) r.off = v.off;
  if (v.rolled !== null) { r.td = { ...landing({ down: -v.short }).td, t: 90 - v.rolled }; r.hardest = v.sink * FT2M; r.bounces = v.bounces; }
  return r;
}

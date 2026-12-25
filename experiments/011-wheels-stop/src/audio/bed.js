// The continuous sound of the vehicle: air, airframe, wheels, hydraulics, and what is left when all of that stops.
//
// Everything a pilot can hear about the flight is a separate layer with its own colour, so that a change means something:
//   low / mid / high   air over the hull. Loudness goes with about the third power of speed and the pitch follows speed, so the float is
//                      twenty seconds of the sound draining away.
//   sing               one thin note in the slipstream, proportional to airspeed. You can hear five knots.
//   boards             the open speedbrake: a fluttering roar from behind, below everything else
//   gear               the wheel wells: a hollow, steady howl
//   buffet, rattle     transonic shaking, high alpha, wheels on the ground; the loose things in the cabin answer
//   roll, groove,      tyres by surface. The grooved concrete at Kennedy sings at a pitch proportional to speed and slides down to nothing;
//   slabs, grit        slab joints turn from a buzz into separate thumps; a lakebed hisses
//   fan, apu, servo    always there in the cabin, only noticed once the wind has gone. servo is the hydraulics answering the stick
//
// The loudspeaker of a phone has nothing below about 300 Hz, and there live the boards, the shaking, the wheel wells and the tyres. small(true) adds a
// second, higher voice to each of them (computeSmall), with the same flutter, so that they are still told apart. Nothing is taken away: earphones get both.
//
// computeBed() is pure (state in, target levels out) and is what the tests look at; createBed() owns the nodes.
import { clamp, smoothstep, damp } from '../shared/math.js';

const BED = {
  refEas: 154.3,          // m/s: 300 knots, where every level below is quoted
  low: 0.34, mid: 0.27, high: 0.095, sing: 0.13, boards: 0.56, gear: 0.27, buffet: 0.95,
  roll: 0.26, groove: 0.085, slabs: 0.22, grit: 0.34, flap: 0.40, squeal: 0.026, chute: 0.30,
  rattle: 0.30, fan: 0.017, apu: 0.0036, servo: 0.013, breeze: 0.050, crickets: 0.022,
  speedPower: 3.0,        // amplitude ~ speed^this. 300 -> 195 kt is about -11 dB
  groovePitch: 0.0286,    // m between the grooves
  outside: 1.25,          // chase camera level relative to the cabin
};

/** Tyre noise by surface: [low rumble, slab joints, grit, rumble brightness] */
const SURF = {
  runway: [1, 1, 0.05, 1], overrun: [1.05, 0.7, 0.18, 1], shoulder: [1.1, 0.5, 0.35, 0.9],
  lakebed: [0.72, 0, 0.62, 0.75], sand: [1.0, 0, 1.0, 0.65], grass: [1.25, 0.25, 0.8, 0.6], water: [1.2, 0, 1.2, 1.2], trees: [1.2, 0, 1, 1],
};

/** What a small loudspeaker gets on top, from the levels above: gains are relative to the layer that it stands in for. */
const SMALL = {
  shake: 0.8, shakeHz: 390,        // boards and buffet: the flutter carries it, not the pitch
  howl: 2, howlOver: 3,            // the wheel wells, on their third harmonic
  wheels: 1.1, wheelsHz: 330,      // tyres; goes up with speed as the rumble does
  joints: 5.5, jointsHz: 460,      // slab joints: a puff of noise wherever the thump would be
};
export function computeSmall(o, on, out) {
  const S = SMALL, k = on ? 1 : 0;
  out.shake = k * S.shake * Math.hypot(o.boards, 0.7 * o.buffet); out.shakeHz = S.shakeHz + 0.5 * (o.boardsHz - 200);
  out.howl = k * S.howl * o.gear; out.howlHz = S.howlOver * o.gearHz;
  out.wheels = k * S.wheels * o.roll; out.wheelsHz = S.wheelsHz + 0.6 * o.rollHz;
  out.joints = k * S.joints * o.slabs;
  return out;
}

export const createBedLevels = () => ({
  low: 0, lowHz: 120, mid: 0, midHz: 400, high: 0, highHz: 2400, sing: 0, singHz: 600, boards: 0, boardsHz: 200, gear: 0, gearHz: 118, buffet: 0,
  roll: 0, rollHz: 200, groove: 0, grooveHz: 500, slabs: 0, slabsRate: 1, grit: 0, gritRate: 1, flap: 0, flapRate: 1, squeal: 0, squealHz: 600, judderHz: 8, judder: 0,
  chute: 0, chuteRate: 1, rattle: 0, fan: 0, apu: 0, apuRate: 1, servo: 0, servoHz: 620, breeze: 0, breezeHz: 350, crickets: 0,
  hullHz: 3000, level: 1, cabin: 1, pan: 0,
});

/**
 * @param s     view state
 * @param v     {inside:bool, dist:m, pan:-1..1, doppler, ground:bool camera stands on the ground}
 * @param site  {grooved:0..1, night:0..1, windMs, birds}
 * @param still seconds since the wheels stopped, -1 before
 * @param out   object from createBedLevels
 */
export function computeBed(s, v, site, still, servo, frozen, out) {
  const o = out, B = BED, live = frozen ? 0 : 1, dop = v.doppler;
  const x = clamp((s.eas || 0) / B.refEas, 0, 1.35), sup = smoothstep(0.95, 1.5, s.mach || 0);
  // Thin air carries less of it, and pulling g makes the wing work harder: the sound thickens on the way down and leans in at the preflare.
  const thin = 0.5 + 0.5 * Math.pow(clamp((s.rho ?? 1.225) / 1.225, 0.01, 1), 0.4), pull = 1 + 0.55 * clamp((s.nz ?? 1) - 1, -0.5, 1.2);
  const q = Math.pow(x, B.speedPower) * live * thin * (s.wowMain ? 1 : pull);
  const slip = Math.min(1, Math.abs(s.beta || 0) * 7), aoa = smoothstep(0.1, 0.28, s.alpha || 0);
  o.low = B.low * q * (1 + 0.5 * aoa); o.lowHz = (75 + 150 * x) * dop;
  o.mid = B.mid * q * (1 + 0.5 * slip); o.midHz = (190 + 560 * x) * dop;
  o.high = B.high * Math.pow(x, 0.9) * q * (1 + 1.4 * sup); o.highHz = (900 + 2700 * x) * dop;
  o.sing = B.sing * q * (0.55 + 1.1 * slip + 0.5 * aoa) * (1 - 0.4 * sup); o.singHz = (160 + 800 * x) * dop;
  o.boards = B.boards * Math.pow(clamp(s.speedbrake || 0, 0, 1), 1.15) * Math.pow(x, 2.1) * live * thin; o.boardsHz = (130 + 210 * (s.speedbrake || 0)) * dop;
  o.gear = B.gear * clamp(s.gearPos || 0, 0, 1) * Math.pow(x, 1.9) * live; o.gearHz = (86 + 62 * x) * dop;
  o.buffet = B.buffet * Math.pow(clamp(s.buffet || 0, 0, 1), 1.25) * live * (s.wowMain ? 0.35 : 1);

  const wow = s.wowMain && !frozen, ws = wow ? Math.max(0, s.wheelSpeed || s.gs || 0) : 0, k = clamp(ws / 100, 0, 1.2);
  const sf = SURF[s.surface] || SURF.runway, press = wow ? clamp(0.35 + 1.1 * ((s.strutL || 0) + (s.strutR || 0)), 0.35, 1) * (s.wowNose ? 1 : 0.8) : 0;
  const slow = smoothstep(1.5, 7, ws);
  o.roll = B.roll * sf[0] * Math.pow(k, 0.85) * press; o.rollHz = (95 + 330 * k) * sf[3];
  const paved = s.surface === 'runway' || s.surface === undefined;
  o.groove = paved ? B.groove * site.grooved * Math.pow(k, 0.9) * press * smoothstep(4, 14, ws) : 0; o.grooveHz = clamp(ws / B.groovePitch, 90, 6500) * dop;
  o.slabs = B.slabs * sf[1] * press * slow * (1 - 0.55 * smoothstep(25, 90, ws)); o.slabsRate = clamp(ws / 30, 0.18, 3.4);
  o.grit = B.grit * sf[2] * Math.pow(k, 0.7) * press * slow; o.gritRate = clamp(0.35 + ws / 70, 0.3, 1.9);
  o.flap = s.tireBlown > 0 ? B.flap * Math.min(1, 0.5 + 0.25 * s.tireBlown) * slow * press : 0; o.flapRate = clamp(ws / 30, 0.12, 3);
  const br = wow ? clamp(s.brake || 0, 0, 1) : 0, sq = smoothstep(1, 5, ws) * (1 - 0.88 * smoothstep(12, 34, ws));
  o.squeal = B.squeal * Math.pow(br, 1.3) * sq; o.squealHz = 430 + 260 * smoothstep(2, 30, ws) + 2.2 * ws; o.judderHz = clamp(3 + ws * 0.3, 3, 21); o.judder = 0.75 * br * smoothstep(1, 6, ws);
  o.chute = B.chute * clamp(s.chutePos || 0, 0, 1) * Math.pow(x, 1.1) * live * (s.chute === 1 || s.chute === 2 ? 1 : 0); o.chuteRate = clamp(0.55 + 0.75 * x, 0.5, 1.5);

  // The cabin. Two microphones: `cabin` is what only the crew hears, `level`/`hullHz` is how the outside gets to the listener.
  const after = still >= 0 ? still : 0, off = still >= 0 ? smoothstep(2.6, 7.5, after) : 0;
  o.cabin = v.inside ? 1 : 0;
  o.rattle = B.rattle * Math.pow(clamp(s.buffet || 0, 0, 1), 1.4) * live;
  o.fan = B.fan * (frozen ? 0.5 : 1) * (1 - 0.45 * off); o.apu = B.apu * live * (1 - off); o.apuRate = 1 - 0.55 * off;
  o.servo = B.servo * servo * live * (1 - off); o.servoHz = 520 + 260 * servo;
  if (v.inside) { o.level = 1; o.hullHz = 1500 + 2300 * x; }
  else {
    const near = v.ground ? 60 / Math.max(60, v.dist) : 40 / Math.max(40, v.dist);
    o.level = B.outside * Math.pow(near, 0.85); o.hullHz = 700 + 11000 * Math.exp(-v.dist / 700);
  }
  o.pan = v.pan;

  // Outside air: only heard when the vehicle has stopped making noise, or from a camera on the ground.
  const quiet = still >= 0 ? smoothstep(1.2, 5, after) : 0, open = v.inside ? 0.6 * quiet : v.ground ? 0.8 : 0.9 * quiet;
  o.breeze = frozen ? 0 : B.breeze * open * (0.55 + 0.09 * site.windMs); o.breezeHz = v.inside ? 240 : 420;
  o.crickets = frozen ? 0 : B.crickets * site.night * (v.inside ? 0.35 * smoothstep(3, 8, after) : v.ground ? 1 : smoothstep(3, 8, after));
  return o;
}

/** An AudioParam that is only written when it has somewhere to go, always along a short exponential so nothing ever clicks. */
class Dial {
  constructor(param, tc, v = 0) { this.p = param; this.tc = tc; this.v = v; param.value = v; }
  set(v, now) {
    if (!(v >= 0 || v < 0)) return;                     // NaN from a half-built state must not reach the audio thread
    const d = Math.abs(v - this.v);
    if (d < 1e-5 || (d < 0.006 * Math.abs(this.v) && v !== 0)) return;
    this.v = v; this.p.setTargetAtTime(v, now, this.tc);
  }
}

/**
 * @param ctx   BaseAudioContext
 * @param get   name -> AudioBuffer (pinkA, whiteA, rattle, grit, slabs, flap, chute, crickets)
 * @param dest  {vehicle: node}  the sfx bus
 */
export function createBed(ctx, get, dest, count) {
  const dials = {}, sources = [];
  const gain = (v = 0) => { count.nodes++; const n = ctx.createGain(); n.gain.value = v; return n; };
  const filter = (type, f, q = 0.7) => { count.nodes++; const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const loop = (name, rate = 1, offset = 0) => { count.nodes++; const n = ctx.createBufferSource(); n.buffer = get(name); n.loop = true; n.playbackRate.value = rate; n.start(0, offset); sources.push(n); return n; };
  const osc = (type, f, detune = 0) => { count.nodes++; const n = ctx.createOscillator(); n.type = type; n.frequency.value = f; n.detune.value = detune; n.start(); sources.push(n); return n; };
  const dial = (name, param, tc = 0.07, v = param.value) => { dials[name] = new Dial(param, tc, v); };
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };

  // Perspective: one filter, level and pan shared by everything that happens outside the hull. One-shots join at `outside`.
  const outside = gain(1), hull = filter('lowpass', 3000, 0.5), level = gain(1), pan = ctx.createStereoPanner ? (count.nodes++, ctx.createStereoPanner()) : gain(1);
  chain(outside, hull, level, pan, dest.vehicle);
  dial('hullHz', hull.frequency, 0.05); dial('level', level.gain, 0.05); if (pan.pan) dial('pan', pan.pan, 0.06);
  const cabin = gain(1); cabin.connect(dest.vehicle); dial('cabin', cabin.gain, 0.05);

  const air = gain(1), ground = gain(1);               // groups, unplugged when they have nothing to say
  const pinkA = loop('pinkA'), pinkB = loop('pinkA', 0.83, 3.1), whiteA = loop('whiteA');

  // Flutter shared by the shaking layers: two unrelated slow oscillators never quite repeat.
  const lfoA = osc('sine', 11.3), lfoB = osc('sine', 7.1), lfo = gain(0.5); lfoA.connect(lfo); lfoB.connect(lfo);
  const shaken = (depth) => { const g = gain(1), d = gain(depth); lfo.connect(d); d.connect(g.gain); return g; };

  const layer = (name, src, f, into, am) => { const g = gain(0); src.connect(f); f.connect(g); if (am) { g.connect(am); am.connect(into); } else g.connect(into); dial(name, g.gain); return f; };
  dial('lowHz', layer('low', pinkA, filter('lowpass', 120, 0.6), air).frequency);
  dial('midHz', layer('mid', pinkB, filter('bandpass', 400, 0.55), air).frequency);
  dial('highHz', layer('high', whiteA, filter('bandpass', 2400, 0.5), air).frequency);
  dial('singHz', layer('sing', pinkB, filter('bandpass', 600, 17), air).frequency);
  dial('boardsHz', layer('boards', pinkB, filter('lowpass', 200, 0.9), air, shaken(0.75)).frequency);
  dial('gearHz', layer('gear', pinkA, filter('bandpass', 118, 1.9), air, shaken(0.22)).frequency);
  layer('buffet', pinkA, filter('bandpass', 82, 0.8), air, shaken(1.1));
  const chute = loop('chute'); layer('chute', chute, filter('lowpass', 1500, 0.5), air); dial('chuteRate', chute.playbackRate, 0.15);

  const rollAm = gain(1), judder = osc('sawtooth', 8), judderDepth = gain(0); judder.connect(judderDepth); judderDepth.connect(rollAm.gain); dial('judder', judderDepth.gain); dial('judderHz', judder.frequency);
  dial('rollHz', layer('roll', pinkB, filter('lowpass', 200, 0.7), ground, rollAm).frequency);
  dial('grooveHz', layer('groove', whiteA, filter('bandpass', 500, 9), ground).frequency, 0.1);
  const slabs = loop('slabs'), grit = loop('grit'), flap = loop('flap');
  layer('slabs', slabs, filter('lowpass', 900, 0.6), ground); dial('slabsRate', slabs.playbackRate, 0.12);
  layer('grit', grit, filter('bandpass', 900, 0.35), ground); dial('gritRate', grit.playbackRate, 0.12);
  layer('flap', flap, filter('lowpass', 1800, 0.6), ground); dial('flapRate', flap.playbackRate, 0.12);
  // Brakes: two detuned stick-slip tones and noise through one narrow window, shaken by the judder.
  const sqA = osc('sawtooth', 600), sqB = osc('sawtooth', 600, 19), sqF = filter('bandpass', 1300, 1.6), sqG = gain(0), sqAm = gain(1), sqD = gain(0.35);
  sqA.connect(sqF); sqB.connect(sqF); chain(sqF, sqG, sqAm, ground); judder.connect(sqD); sqD.connect(sqAm.gain);
  const rough = gain(420); pinkA.connect(rough); rough.connect(sqA.detune); rough.connect(sqB.detune); // cents of noise: carbon on carbon, not a violin
  dial('squeal', sqG.gain, 0.09); const sqDials = [new Dial(sqA.frequency, 0.12, 600), new Dial(sqB.frequency, 0.12, 600)];

  // Cabin
  layer('fan', pinkA, filter('bandpass', 520, 0.45), cabin);
  const rattle = loop('rattle'); layer('rattle', rattle, filter('highpass', 180, 0.6), cabin);
  const apuA = osc('sawtooth', 163), apuB = osc('triangle', 491), apuF = filter('lowpass', 820, 0.7), apuG = gain(0); apuA.connect(apuF); apuB.connect(apuF); chain(apuF, apuG, cabin);
  dial('apu', apuG.gain, 0.3); const apuDials = [new Dial(apuA.frequency, 0.5, 163), new Dial(apuB.frequency, 0.5, 491)];
  const servo = osc('triangle', 620), servoG = gain(0); chain(servo, servoG, cabin); dial('servo', servoG.gain, 0.08); dial('servoHz', servo.frequency, 0.12);

  // Outdoors. Two very slow oscillators swell the breeze so it never sits still.
  const nature = gain(1), swellD = gain(0.42), slowA = osc('sine', 0.13), slowB = osc('sine', 0.071);
  slowA.connect(swellD); slowB.connect(swellD); swellD.connect(nature.gain); nature.connect(dest.vehicle);
  dial('breezeHz', layer('breeze', pinkB, filter('bandpass', 350, 0.5), nature).frequency, 0.4); dials.breeze.tc = 0.9;
  const crickets = loop('crickets'), cricketsG = gain(0); chain(crickets, cricketsG, dest.vehicle); dial('crickets', cricketsG.gain, 1.2);

  const out = createBedLevels(); let airOn = false, groundOn = false, since = 0, servoLevel = 0, pe = 0, pa = 0, pr = 0, ps = 0, idleAir = 0, idleGround = 0;
  const plug = (node, on) => { if (on) node.connect(outside); else node.disconnect(); };

  // The higher voices for a small loudspeaker, made when somebody asks for them. They hang on the same two groups, so they are unplugged with them.
  let more = null, small = false; const extra = { shake: 0, shakeHz: SMALL.shakeHz, howl: 0, howlHz: 354, wheels: 0, wheelsHz: SMALL.wheelsHz, joints: 0 };
  function makeMore() {
    const d = {}, voice = (name, src, f, into, am) => { const g = gain(0); src.connect(f); f.connect(g); if (am) { g.connect(am); am.connect(into); } else g.connect(into); d[name] = new Dial(g.gain, 0.07); return f; };
    d.shakeHz = new Dial(voice('shake', pinkB, filter('bandpass', extra.shakeHz, 0.8), air, shaken(0.95)).frequency, 0.07, extra.shakeHz);
    d.howlHz = new Dial(voice('howl', pinkA, filter('bandpass', extra.howlHz, 5), air, shaken(0.25)).frequency, 0.07, extra.howlHz);
    d.wheelsHz = new Dial(voice('wheels', pinkA, filter('bandpass', extra.wheelsHz, 0.8), ground, rollAm2()).frequency, 0.07, extra.wheelsHz);
    // The thumps themselves open the gate for the noise: |x| of the slabs is its gain.
    const size = ctx.createWaveShaper(), gate = gain(0), hiss = filter('bandpass', SMALL.jointsHz, 0.9); count.nodes++; size.curve = new Float32Array([1, 0, 1]);
    slabs.connect(size); size.connect(gate.gain); pinkB.connect(hiss); hiss.connect(gate); const g = gain(0); gate.connect(g); g.connect(ground); d.joints = new Dial(g.gain, 0.07);
    return d;
  }
  /** The brakes shake these tyres as well. */
  const rollAm2 = () => { const g = gain(1); judderDepth.connect(g.gain); return g; };

  return {
    outside, cabin, nature, levels: out, extra,
    /** For a loudspeaker without lows. May be switched at any time. */
    small(on) { small = !!on; if (small && !more) more = makeMore(); },
    /** frozen: the sim has stopped; everything goes at once. on=false: menus, no vehicle at all. */
    update(s, view, site, still, frozen, on, dt) {
      since += dt; if (since < 0.038 && !frozen) return;  // 25 updates a second are plenty for the ear
      const h = since; since = 0;
      const now = ctx.currentTime, mv = h > 0 ? (Math.abs(s.elevon - pe) + Math.abs(s.aileron - pa) + Math.abs(s.rudder - pr) + 0.8 * Math.abs(s.speedbrake - ps)) / h : 0;
      pe = s.elevon; pa = s.aileron; pr = s.rudder; ps = s.speedbrake;
      const want = clamp(mv * 0.45, 0, 1) || 0; servoLevel = damp(servoLevel, want, want > servoLevel ? 12 : 2.6, h);
      computeBed(s, view, site, still, servoLevel, frozen || !on, out);
      if (!on) { out.fan = 0; out.breeze = 0; out.crickets = 0; }
      for (const k in dials) dials[k].set(out[k], now);
      sqDials[0].set(out.squealHz, now); sqDials[1].set(out.squealHz, now); apuDials[0].set(163 * out.apuRate, now); apuDials[1].set(491 * out.apuRate, now);
      if (more) { computeSmall(out, small, extra); for (const k in more) more[k].set(extra[k], now); }
      // A silent group costs nothing once it is unplugged. The delay lets its tail finish.
      const a = out.low + out.boards + out.buffet + out.chute > 1e-4, g = out.roll + out.slabs + out.grit > 1e-4;
      idleAir = a ? 0 : idleAir + h; idleGround = g ? 0 : idleGround + h;
      if (a && !airOn) { airOn = true; plug(air, true); } else if (airOn && idleAir > 1.5) { airOn = false; plug(air, false); }
      if (g && !groundOn) { groundOn = true; plug(ground, true); } else if (groundOn && idleGround > 1.5) { groundOn = false; plug(ground, false); }
    },
    dispose() { for (const n of sources) { try { n.stop(); n.disconnect(); } catch { /* already gone */ } } outside.disconnect(); cabin.disconnect(); nature.disconnect(); },
  };
}

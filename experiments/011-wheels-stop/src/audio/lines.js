// The spoken script. One entry per recorded clip; comms.js decides when each is said, tools/voice/generate.py records them.
// Pure data, no imports: node, the browser and the generator all read it.
//
//   PLT     the pilot in the right seat, crew intercom. Reads out height, speed and what the shuttle is doing.
//   CAPCOM  "Houston", on the radio. Energy and position, before the last turn is finished; then quiet until wheels stop.
//
// text = the caption: plain words that say the same (docs/INTERFACE.md section 3; tests/words.test.mjs). say = what the synthesiser reads, where that is another wording or spelling and sound disagree.
// A new caption needs no new recording, a new say does. pace = length scale (lower is faster).
// max = longest acceptable clip in seconds; the generator rejects takes that run over.
// 'yours' is said when a time skip ends. Nobody speaks for the commander, because that is the player.
// What is spoken follows docs/research/flight.md section 8. Changing it means running the generator again.

const L = {};
const plt = (id, text, o) => { L[id] = { who: 'PLT', text, ...o }; };
const cap = (id, text, o) => { L[id] = { who: 'CAPCOM', text, ...o }; };

// --- PLT: height -----------------------------------------------------------------------------------------------------------------
plt('alt50000', 'Fifty thousand.', { max: 0.95 });
plt('alt40000', 'Forty thousand.', { max: 0.95 });
plt('alt30000', 'Thirty thousand.', { max: 0.95 });
plt('alt20000', 'Twenty thousand.', { max: 0.95 });
plt('alt10000', 'Ten thousand feet.', { max: 1.2 });
plt('alt5000', 'Five thousand.', { max: 0.95 });
plt('alt4000', 'Four thousand.', { max: 0.95 });
plt('alt3000', 'Three thousand.', { say: 'Three thousand. Pre-flare next.', max: 1.9 });
plt('alt2000', 'Two thousand.', { say: 'Two thousand. Pre-flare!', max: 1.6 });
plt('alt1000', 'One thousand.', { max: 0.85 });
plt('alt500', 'Five hundred.', { max: 0.7 });
plt('alt400', 'Four hundred.', { max: 0.7 });
plt('alt300', 'Three hundred.', { max: 0.7 });
plt('alt200', 'Two hundred.', { max: 0.75 });
plt('alt100', 'One hundred.', { max: 0.7 });
plt('alt50', 'Fifty.', { max: 0.55 });
plt('alt40', 'Forty.', { max: 0.55 });
plt('alt30', 'Thirty.', { max: 0.55 });
plt('alt20', 'Twenty.', { max: 0.55 });
plt('alt10', 'Ten.', { max: 0.5 });
plt('alt5', 'Five.', { max: 0.5 });

// --- PLT: speed, said straight after a height ("One hundred. Two twenty.") ---------------------------------------------------------
const TENS = { 10: 'ten', 20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety' };
const HUND = { 1: 'one', 2: 'two', 3: 'three' }, sentence = (t) => t[0].toUpperCase() + t.slice(1);
for (let kt = 170; kt <= 310; kt += 10) {
  const h = Math.floor(kt / 100), t = kt % 100;
  plt(`spd${kt}`, sentence(`${HUND[h]} ${t ? TENS[t] : 'hundred'} knots.`), { say: t ? `${HUND[h]} ${TENS[t]}.` : `${HUND[h]} hundred knots.`, max: t ? 0.75 : 1.0 });
}
plt('spd195', 'One ninety-five knots.', { say: 'One ninety five.', max: 0.95 });
plt('spd205', 'Two oh five knots.', { say: 'Two oh five.', max: 0.85 });

// --- PLT: the approach -------------------------------------------------------------------------------------------------------------
plt('mach2', 'Mach two.', { say: 'Mock two.', max: 0.9 });
plt('mach15', 'Mach one point five.', { say: 'Mock one point five.', max: 1.5 });
plt('seeLakes', 'I can see the dry lakes.', { max: 1.6 });
plt('seeDark', 'Look how dark the sky is.', { max: 1.7 });
plt('seeStars', 'Look at all those stars.', { max: 1.7 });
plt('sLeft', 'We\'re high. S-turn to the left.', { say: 'We\'re high. Ess turn, to the left.', max: 2.2 });
plt('sRight', 'We\'re high. S-turn to the right.', { say: 'We\'re high. Ess turn, to the right.', max: 2.2 });
plt('sBack', 'That\'s enough. Back to the diamond.', { max: 2.1 });
plt('turnSoon', 'Half a minute to the turn.', { max: 1.6 });
plt('diaLeft', 'The diamond is on your left.', { max: 1.6 });
plt('diaRight', 'The diamond is on your right.', { max: 1.6 });
plt('lastView', 'I\'ll miss this view.', { pace: 1.0, max: 1.5 });
plt('shake', 'That shake is normal.', { max: 1.4 });
plt('mach1', 'Mach one.', { say: 'Mock one. Sub sonic.', max: 1.7 });
plt('hac', 'In the turn.', { say: 'On the hack.', max: 0.95 });
plt('final', 'Final approach.', { say: 'Rolling out on final.', max: 1.4 });
plt('sight', 'Runway in sight.', { max: 1.2 });
plt('sightLake', 'There\'s the dry lake.', { say: 'There\'s the lake bed.', max: 1.2 });
plt('sightNight', 'I have the runway lights.', { max: 1.5 });
plt('onSlope', 'On the flight path.', { say: 'On the glide slope.', max: 1.3 });
plt('gearArmed', 'The landing gear is armed.', { say: 'The gear is armed.', max: 1.1 });
plt('gearComing', 'The landing gear is coming down.', { say: 'The gear is coming.', max: 1.15 });
plt('gearDown', 'Landing gear down and locked.', { say: 'Gear down and locked.', max: 1.2 });
plt('yours', 'You have control.', { max: 1.2 });
plt('gearSlow', 'The landing gear is slow.', { say: 'The gear is slow. Come on!', max: 1.7 });

// --- PLT: warnings ------------------------------------------------------------------------------------------------------------------
plt('warnGear', 'Landing gear.', { say: 'Gear! Landing gear!', max: 1.4 });
plt('warnPull', 'Pull up.', { say: 'Pull up! Pull up!', max: 1.4 });
plt('warnSink', 'Descending too fast.', { say: 'Too much sink.', max: 1.0 });
plt('warnBank', 'Watch your bank.', { max: 1.1 });
plt('warnFast', 'We\'re fast.', { max: 0.9 });
plt('warnSlow', 'We\'re getting slow.', { max: 1.2 });
plt('warnLow', 'We\'re low.', { say: 'We\'re low on energy.', max: 1.3 });
plt('warnTail', 'Careful. Watch the tail.', { max: 1.5 });

// --- PLT: the ground ----------------------------------------------------------------------------------------------------------------
plt('touchdown', 'Touchdown.', { say: 'Touch down.', max: 0.8 });
plt('touchdownSoft', 'Touchdown.', { say: 'Touch down. I think.', max: 1.6 });
plt('bounce', 'We bounced. Hold it there.', { say: 'We skipped. Hold it there.', max: 1.7 });
plt('chute', 'The drag chute is out.', { say: 'The shoot is out.', max: 1.0 });
plt('chuteGood', 'The drag chute is open.', { say: 'Good shoot.', max: 0.9 });
plt('chuteFail', 'No drag chute.', { say: 'No shoot. No shoot.', max: 1.6 });
plt('chuteAway', 'Drag chute released.', { say: 'Shoots away.', max: 1.0 });
plt('derotate', 'One eighty-five. Nose down.', { say: 'One eighty five. Dee rotate.', max: 2.0 });
plt('noseDown', 'The nose wheel is down.', { say: 'Nose gear is down.', max: 1.3 });
plt('brakes', 'One forty. Brakes.', { max: 1.5 });
plt('brakesNow', 'Brakes.', { max: 0.7 });
plt('midfield', 'Halfway down the runway.', { say: 'Mid field.', max: 0.9 });
plt('left5000', 'Five thousand feet of runway left.', { say: 'Five thousand remaining.', max: 1.5 });
plt('left2000', 'Two thousand feet of runway left.', { say: 'Two thousand remaining!', max: 1.5 });
plt('overrun', 'We\'re past the end of the runway.', { say: 'We\'re in the over run.', max: 1.3 });
plt('offRunway', 'We\'re off the runway.', { say: 'We\'re off the side.', max: 1.2 });
plt('tyre', 'Blown tire. Keep it straight.', { max: 1.9 });
plt('kt100', 'One hundred knots.', { max: 1.1 });
plt('kt80', 'Eighty knots.', { max: 0.9 });
plt('kt60', 'Sixty knots.', { say: 'Sixty.', max: 0.6 });
plt('kt40', 'Forty knots. Easy on the brakes.', { say: 'Forty. Easy on the brakes.', max: 1.8 });
plt('kt20', 'Twenty knots.', { max: 0.95 });
plt('wheelsStop', 'Houston, wheels stop.', { say: 'Houston. Wheels, stop.', pace: 1.0, max: 1.9 });

// --- PLT: things that break ------------------------------------------------------------------------------------------------------------
plt('failSpeedbrake', 'The speedbrake is stuck.', { say: 'Speed brake is stuck.', max: 1.5 });
plt('failHydraulics', 'The controls are slow.', { say: 'Lost a hydraulic system.', max: 1.7 });
plt('failHud', 'The display is gone. Eyes outside.', { say: 'The hud is gone. Eyes outside.', max: 2.0 });
plt('failGust', 'The wind is shifting.', { max: 1.4 });
plt('failNav', 'The diamond is off. Trust the window.', { say: 'The nav is off. Trust the window.', max: 2.1 });
plt('failBrakes', 'The brakes pull to one side.', { say: 'Brakes are pulling.', max: 1.3 });

// --- CAPCOM -------------------------------------------------------------------------------------------------------------------------------
for (const name of ['Columbia', 'Challenger', 'Discovery', 'Atlantis', 'Endeavour']) cap(`call${name}`, `${name}, Houston.`, { say: `${name === 'Endeavour' ? 'Endeavor' : name}, Houston.`, max: 1.5 });
cap('enOn', 'Your height is good.', { say: 'You\'re on energy.', max: 1.4 });
cap('enHac', 'Approaching the turn.', { say: 'Approaching the hack.', max: 1.5 });
cap('track', 'Your track looks good.', { max: 1.6 });
cap('data', 'Everything looks good down here.', { max: 1.8 });
cap('coast', 'We see you crossing the Florida coast.', { max: 2.3 });
cap('booms', 'They heard both of your booms.', { max: 2.0 });
cap('enLow', 'You\'re a little low.', { say: 'You\'re a little low on energy.', max: 1.9 });
cap('enWellLow', 'You\'re much too low.', { say: 'You\'re well low on energy.', max: 1.9 });
cap('shortWay', 'Take the short way around.', { say: 'Take the short way round.', max: 1.7 });
cap('enHigh', 'You\'re a little high.', { say: 'You\'re a little high on energy.', max: 1.9 });
for (const [n, word, left] of [[180, 'one eighty', 'Half a circle to go.'], [90, 'ninety', 'A quarter circle to go.']]) {
  cap(`on${n}`, `Your height is good. ${left}`, { say: `On, at the ${word}.`, max: 1.5 });
  cap(`slightLow${n}`, `You're a little low. ${left}`, { say: `Slightly low at the ${word}.`, max: 1.9 });
  cap(`slightHigh${n}`, `You're a little high. ${left}`, { say: `Slightly high at the ${word}.`, max: 1.9 });
  cap(`low${n}`, `You're too low. ${left}`, { say: `Low at the ${word}.`, max: 1.5 });
  cap(`high${n}`, `You're too high. ${left}`, { say: `High at the ${word}.`, max: 1.5 });
}
// "Go for landing." + where. "Copy wheels stopped." + a word of welcome. comms.js joins them.
cap('go', 'Go for landing.', { max: 1.3 });
cap('rwy15', 'Runway one five.', { max: 1.4 });
cap('rwy33', 'Runway three three.', { max: 1.4 });
cap('rwy22', 'Runway two two.', { max: 1.4 });
cap('rwyLake', 'The dry lake is yours.', { say: 'The lake bed is yours.', max: 1.5 });
cap('rwySands', 'White Sands is ready for you.', { max: 1.8 });
cap('windLight', 'Surface winds are light.', { max: 1.8 });
cap('windHead', 'You have a headwind down the runway.', { say: 'You have a head wind down the runway.', max: 2.1 });
cap('windTail', 'You have a tailwind today.', { say: 'You have a tail wind today.', max: 1.9 });
cap('windLeft', 'Crosswind from the left.', { say: 'Cross wind from the left.', max: 1.7 });
cap('windRight', 'Crosswind from the right.', { say: 'Cross wind from the right.', max: 1.7 });
cap('windGusty', 'Surface winds are gusty.', { max: 1.8 });
cap('copyStop', 'Copy wheels stopped.', { max: 1.6 });
cap('stopHome', 'Welcome home.', { max: 1.1 });
cap('stopNice', 'Beautiful landing.', { max: 1.4 });
cap('stopFlorida', 'Welcome back to Florida.', { max: 1.6 });
cap('stopCalifornia', 'Welcome to California.', { max: 1.6 });
cap('stopSands', 'Welcome to New Mexico.', { max: 1.6 });
cap('stopAway', 'We will come out to you.', { max: 1.6 });
cap('stopLast', 'That was the last one. Well flown.', { max: 2.2 });

export const LINES = Object.freeze(L);
export const SPEAKER = Object.freeze({ PLT: 'Pilot', CAPCOM: 'Houston' });

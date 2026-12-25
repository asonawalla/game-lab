// The words for somebody who flies with thumbs on glass (device 'touch'). Pure; used by the coach, which puts them where a line has <up>, <gear> and so on.
//
// The one thing nobody guesses is that down is up: pulling the stick down the glass raises the nose. It is a pull all the same, because down the glass is
// towards you, whether the phone is held in the hands or lies half folded on a table. So the first texts say both, "down, toward you", and none says only "pull".
// Whoever has the stick turned round in the settings (invertStick) reads the same sentences the other way about.

/** The names on the glass: ui/touch.js engraves the same ones. The lever goes up for more, where OPEN stands beside its slot. */
const GLASS = {
  left: 'move the stick left', right: 'move the stick right', bank: 'the stick', open: 'slide the speedbrake lever up', close: 'slide the speedbrake lever down', both: 'the lever',
  auto: 'tap AUTO', gear: 'tap GEAR', chute: 'tap CHUTE', brakes: 'hold BRAKE', time: 'tap the two arrows', look: 'drag the picture',
};
/** What raises and lowers the nose, and which way the thumb goes for the first, as seen from the player. */
const WORDS = [
  { ...GLASS, up: 'pull the stick down', down: 'ease the stick up', near: 'toward you' },
  { ...GLASS, up: 'push the stick up', down: 'ease the stick down', near: 'away from you' },
];
export const thumbWords = (invertStick = false) => WORDS[invertStick ? 1 : 0];

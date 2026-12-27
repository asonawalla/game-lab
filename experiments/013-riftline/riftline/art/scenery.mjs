import { Form, PI, TAU } from './geometry.mjs';
import { Atlas } from './packer.mjs';
import { colors } from './alloy.mjs';
import { silo, fort, radar, missile } from './installations.mjs';
import { rock, geode } from './geology.mjs';
const sheet = new Atlas('installations', 1920);
const view = { width: 682, height: 616, unitSize: 185, originX: 310, originY: 379 };
for (let i = 0; i < 2; i++)
  for (let k = 0; k < 2; k++) {
    const m = new Form().joint(0, 0, 0, k ? [-1.3, 1.319][i] : [0.64, PI - 0.64][i]);
    fort(m, colors(i));
    sheet.mesh('hq', m, view, { ss: 2, quality: 2, grain: 1.34 });
  }
for (let i = 0; i < 20; i++) {
  const m = new Form().joint(0, 0, 0, (i * TAU) / 20);
  radar(m, colors(0));
  sheet.mesh('dish', m, { unitSize: 170, width: 146, height: 143 }, { drop: false });
}
for (let i = 0; i < 3; i++) {
  const m = new Form();
  if (i === 2) missile(m);
  else silo(m, i === 1);
  sheet.mesh(
    ['bunker', 'lip', 'missile'][i],
    m,
    { unitSize: 196, width: 346, height: 362, originY: 226 },
    { ss: 2, quality: 2, drop: i === 0 },
  );
}
for (let i = 0; i < 3; i++)
  for (let k = 0; k < 4; k++) {
    const m = new Form();
    rock(m, i, 7319 + k * 13155);
    sheet.mesh('rock' + i, m, { unitSize: 162, width: 280, height: 262 }, { ss: 2, quality: 2, grain: 2 });
  }
for (let i = 0; i < 4; i++) {
  const m = new Form();
  geode(m, i * 1832);
  sheet.mesh('vein', m, { unitSize: 148, width: 302, height: 242 }, { ss: 3 });
}
sheet.save(91);

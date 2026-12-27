import fs from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Form } from './geometry.mjs';
import { colors } from './alloy.mjs';
import * as vehicles from './vehicles.mjs';
import * as troops from './troops.mjs';
import * as base from './installations.mjs';
import { render } from './raster.mjs';
const folder = 'qa-output/';
fs.mkdirSync(folder, { recursive: true });
const kinds =
  process.argv.length > 2 ? process.argv.slice(2) : ['infantry', 'rocket', 'rover', 'tank', 'wasp', 'atlas'];
const models = { ...vehicles, ...troops, ...base };
const w = 360;
const out = createCanvas(3 * w, kinds.length * w);
const g = out.getContext('2d');
const bg = await loadImage('assets/basin.webp');
g.drawImage(bg, 210, 265, 1000, 525, 0, 0, out.width, out.height);
for (let j = 0; j < kinds.length; j++) {
  let kind = kinds[j];
  for (let i = 0; i < 3; i++) {
    const m = new Form().joint(0, 0, 0, [0.59, -2.52, -0.94][i]);
    models[kind](m, colors(i % 2), i === 0 ? -1 : i * 0.3);
    const size = kind === 'fort' ? w / 3 : kind === 'infantry' || kind === 'rocket' ? w / 0.7 : w / 1.5;
    console.time(kind + ' ' + i);
    const img = render(m, {
      width: w,
      unitSize: size,
      ss: 2,
      elevation: i === 2 ? 28 : 49,
      originY: w * 0.635,
    });
    console.timeEnd(kind + ' ' + i);
    g.drawImage(img, i * w, j * w);
  }
}
fs.writeFileSync(folder + 'catalog.png', out.toBuffer('image/png'));

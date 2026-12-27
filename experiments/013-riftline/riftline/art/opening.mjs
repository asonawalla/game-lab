// Render the exact first frame with the game engine. This compact still
// occupies the exhibition canvas while the unit animation sheets load.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { art } from '../src/assets.js';
import { openingFrame } from '../src/showcase.js';

globalThis.window = { devicePixelRatio: 1 };
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.getComputedStyle = (c) => ({ getPropertyValue: () => (c.vertical ? '1' : '0') });
for (const name of ['vanguard', 'legion', 'installations', 'outcrops', 'smoke', 'steel']) {
  art[name] = await loadImage('assets/' + name + '.webp');
}
for (const [width, height, vertical] of [
  [1144, 529, false],
  [582, 630, true],
]) {
  const frame = createCanvas(width, height);
  const suffix = vertical ? '-tall' : '';
  const out = frame.getContext('2d');
  const terrain = await loadImage('assets/basin' + suffix + '.webp');
  out.drawImage(terrain, 0, 0, width, height);
  const board = Object.assign(createCanvas(1, 1), { clientWidth: width, clientHeight: height, vertical });
  const { field } = openingFrame(board, { motion: true });
  out.drawImage(board, 0, 0);
  const name = 'assets/opening' + suffix + '.webp';
  const poster = frame.toBuffer('image/webp', 78);
  writeFileSync(name, poster);
  console.log(name, poster.length);
  field.dispose();
}

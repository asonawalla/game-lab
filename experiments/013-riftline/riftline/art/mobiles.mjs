import { Form, TAU } from './geometry.mjs';
import { Atlas } from './packer.mjs';
import { colors } from './alloy.mjs';
import { infantry, rocket, atlas } from './troops.mjs';
import { rover, tank, wasp, miner } from './vehicles.mjs';

// Blend close angles between orders. Walking directions are multiples of 30°
// to accommodate the two hex orientations without rotating a flat image.
export const actors = [infantry, rocket, rover, tank, wasp, atlas, miner];
export function army(team) {
  const sheet = new Atlas(team ? 'legion' : 'vanguard', 2048);
  const c = colors(team);
  const unitSize = 112;
  for (let i = 0; i < actors.length; i++) {
    const body = actors[i];
    const moving = i < 2 || i === 5,
      stand = i < 2 || i === 6 ? 12 : 24;
    const width = i < 2 ? 130 : i === 3 ? 268 : 226,
      height = i < 2 ? 130 : 246;
    const base = { width, height, unitSize, originY: (i < 2 ? 0.66 : 0.595) * height };
    const opts = { ss: 2, quality: 1, drop: i !== 4, aoSize: i < 2 ? 0.071 : 0.115 };
    const total = stand + (moving ? 12 * 8 : 0);
    for (let k = 0; k < total; k++) {
      const yaw = k < stand ? (k * TAU) / stand : (((k - stand) % 12) * TAU) / 12;
      const phase = k < stand ? -1 : Math.floor((k - stand) / 12) / 8;
      const m = new Form().joint(0, 0, 0, yaw);
      body(m, c, phase);
      sheet.mesh(i, m, base, opts);
    }
  }
  sheet.save(87);
}
if (process.argv[1].endsWith('mobiles.mjs')) for (let i = 0; i < 2; i++) army(i);

import vanguard from './vanguard.json' with { type: 'json' };
import legion from './legion.json' with { type: 'json' };
import installations from './installations.json' with { type: 'json' };

export const file = (name) => globalThis.RIFT_FILES?.[name] || './assets/' + name;
export const art = {};
export const biome = { dune: 'basin', palm: 'delta', snow: 'glacier' };
const sources = ['vanguard', 'legion', 'installations'];
const sheets = [vanguard, legion, installations];
const pending = {};
const imageURL = (name) => file(name + '.webp');
export function initUnits() {
  const css = document.documentElement.style;
  for (const [key, asset] of Object.entries(biome)) {
    css.setProperty('--map-' + key, 'url("' + imageURL(asset) + '")');
    css.setProperty('--map-' + key + '-tall', 'url("' + imageURL(asset + '-tall') + '")');
  }
  for (const [key, name] of [
    ['unit-sheet', 'cards'],
    ['faces', 'leaders'],
    ['gear', 'abilities'],
  ])
    css.setProperty('--' + key, 'url("' + imageURL(name) + '")');
}
function load(name) {
  if (art[name]) return Promise.resolve();
  if (!pending[name])
    pending[name] = new Promise((resolve, reject) => {
      const pic = new Image();
      pic.onload = () => {
        art[name] = pic;
        resolve();
      };
      pic.onerror = () => {
        delete pending[name];
        reject(new Error('Failed to load ' + name));
      };
      pic.src = imageURL(name);
    });
  return pending[name];
}
export const terrain = (map, vertical) => biome[map.art] + (vertical ? '-tall' : '');
export function loadArt(map, mini = false) {
  const files = mini ? ['installations', 'outcrops', 'steel'] : [...sources, 'outcrops', 'smoke', 'steel'];
  if (map) files.push(terrain(map, false));
  return Promise.all(files.map(load));
}
// An atlas entry contains the exact 3D projection and pivot of each baked
// pose. A change of heading always selects a new view of the actual mesh.
export function drawFrame(ctx, sheet, name, n, x, y, s) {
  const image = art[sources[sheet]],
    table = sheets[sheet][name];
  if (!image || !table) return;
  const index = (((n % (table.length - 1)) + table.length - 1) % (table.length - 1)) + 1;
  const a = table[index];
  const ratio = s / table[0];
  ctx.drawImage(
    image,
    a[0],
    a[1],
    a[2],
    a[3],
    x + a[4] * ratio,
    y + a[5] * ratio,
    a[2] * ratio,
    a[3] * ratio,
  );
}
export function model(ctx, team, type, x, y, size, angle, step = -1) {
  const turns = angle / (Math.PI * 2),
    count = type < 2 || type === 6 ? 12 : 24;
  const frame =
    step < 0 ? Math.round(turns * count) : count + ((Math.round(turns * 12) + 1200) % 12) + 12 * (step % 8);
  drawFrame(ctx, team, type, frame, x, y, size);
}
export function prop(ctx, name, x, y, size, n = 0) {
  drawFrame(ctx, 2, name, n, x, y, size);
}

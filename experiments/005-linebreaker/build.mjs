// Bundles src/*.js into one self-contained dist/index.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const order = ['core.js', 'sim.js', 'ai.js', 'run.js', 'render.js', 'audio.js', 'screens.js', 'game.js'];
const js = order.map((f) => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');
if (/<\/script/i.test(js)) throw new Error('script source contains a closing script tag');
const html = fs.readFileSync(path.join(root, 'src', 'index.template.html'), 'utf8').replace('/*__JS__*/', () => js);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(1) + ' KB');

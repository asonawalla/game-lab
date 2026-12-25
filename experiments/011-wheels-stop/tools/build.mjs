// Bundles the game into ONE self-contained dist/index.html (works from file://, any static host, sandboxed iframes).
// Usage: node tools/build.mjs [--out path] [--no-minify]
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const out = path.resolve(arg('--out') || path.join(ROOT, 'dist/index.html'));
const minify = !process.argv.includes('--no-minify');

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const t0 = Date.now();
const js = (await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/main.js')], bundle: true, format: 'iife', target: 'es2022', minify, write: false, define: { __RELEASE__: 'true' }, legalComments: 'inline',
})).outputFiles[0].text;

html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
for (const m of [...html.matchAll(/<link rel="stylesheet" href="\.?\/?([^":]+\.css)"\s*\/?>/g)]) {
  const css = (await esbuild.transform(fs.readFileSync(path.join(ROOT, m[1]), 'utf8'), { loader: 'css', minify })).code;
  html = html.replace(m[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
}
const tag = /<script type="module" src="\.?\/?src\/main\.js"><\/script>/;
if (!tag.test(html)) throw new Error('index.html must contain <script type="module" src="./src/main.js"></script>');
// Stay in <body> after the static shell, so first paint does not wait for the script.
html = html.replace(tag, () => `<script>${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`);
if (/(src|href)="\.?\/?(src|node_modules)\//.test(html)) throw new Error('unbundled local reference left in the page');

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`${path.relative(process.cwd(), out)}  ${(html.length / 1024).toFixed(0)} KB (js ${(js.length / 1024).toFixed(0)} KB) in ${Date.now() - t0} ms`);

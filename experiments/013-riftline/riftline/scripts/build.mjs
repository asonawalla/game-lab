import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { build, transform } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const page = fs.readFileSync('src/index.html', 'utf8');
const output = 'dist';
const assets = fs.readdirSync('assets').sort();
const css = (
  await transform(
    ['style', 'combat', 'lobby'].map((name) => fs.readFileSync('src/' + name + '.css', 'utf8')).join('\n'),
    {
      loader: 'css',
      minify: true,
      target: ['safari16', 'chrome104'],
    },
  )
).code;
fs.mkdirSync(output + '/assets', { recursive: true });
const files = {};
const mime = {
  webp: 'image/webp',
  png: 'image/png',
  woff2: 'font/woff2',
  mp3: 'audio/mpeg',
  txt: 'text/plain',
};
for (const name of assets) {
  const bytes = fs.readFileSync(path.join('assets', name));
  fs.copyFileSync('assets/' + name, output + '/assets/' + name);
  files[name] = 'data:' + mime[name.split('.').at(-1)] + ';base64,' + bytes.toString('base64');
}
const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['safari16', 'chrome104'],
  loader: { '.webp': 'dataurl' },
  legalComments: 'none',
  minify: true,
  charset: 'utf8',
});
const sw = fs.readFileSync('src/sw.js', 'utf8');
const signature = createHash('sha256').update(result.outputFiles[0].text).update(css).update(page).update(sw);
for (const name of assets) signature.update(files[name]);
const release = signature.digest('hex').slice(0, 14);
const js = result.outputFiles[0].text.replace('RIFTVERSION', release);
const write = (name, txt) => fs.writeFileSync(output + '/' + name, txt);
write('play.css', css);
write('play.js', js);
write('index.html', page);
// A distinct entry point bypasses a previous release's cached navigation
// on the first visit, without changing the origin that holds local saves.
write('command.html', page);
write('play.html', page);
write(
  'manifest.webmanifest',
  JSON.stringify(
    {
      name: 'Riftline',
      short_name: 'Riftline',
      description: 'Single-player tactical battles',
      start_url: './',
      scope: './',
      display: 'standalone',
      orientation: 'any',
      background_color: '#101820',
      theme_color: '#101820',
      icons: [
        { src: './assets/avatar.png', type: 'image/png', sizes: '512x512', purpose: 'any' },
        { src: './assets/avatar.png', type: 'image/png', sizes: '512x512', purpose: 'maskable' },
        { src: './assets/home-icon.png', type: 'image/png', sizes: '180x180' },
      ],
    },
    null,
    2,
  ),
);
const precache = [
  './',
  './index.html',
  './command.html',
  './play.html',
  './manifest.webmanifest',
  './play.css',
  './play.js',
  ...assets.map((n) => './assets/' + n),
];
write('sw.js', sw.replace('/*hash*/', release).replace('/*files*/', JSON.stringify(precache)));
if (process.argv.includes('--standalone')) {
  const folder = path.resolve(root, '..');
  const replaceURLs = (s) => s.replace(/\.\/assets\/([-a-zA-Z0-9.]+)/g, (_, name) => files[name]);
  const embedded = {};
  for (const name of assets)
    if (/\.(mp3|webp)$/.test(name) && !name.startsWith('opening')) embedded[name] = files[name];
  const fontLicense = fs.readFileSync('assets/OFL.txt', 'utf8');
  const html = replaceURLs(
    page
      // A quoted media query may itself contain a greater-than sign.
      .replace(/^<link rel="(manifest|preload|apple-touch-icon)".*>$/gm, '')
      .replace('./assets/avatar.png', './assets/home-icon.png')
      .replace(
        '</head>',
        () => '<script type="text/plain" id="font-license">' + fontLicense + '</script>\n</head>',
      )
      .replace('<link rel="stylesheet" href="./play.css">', () => '<style>' + css + '</style>'),
  ).replace(
    '<script src="./play.js" defer></script>',
    () =>
      '<script>globalThis.RIFT_FILES=' +
      JSON.stringify(embedded) +
      ';\n' +
      js.replaceAll('</script', '<\\/script') +
      '</script>',
  );
  fs.writeFileSync(path.join(folder, 'Riftline.html'), html);
}
console.log(
  'Built Riftline ' +
    Math.round(precache.slice(1).reduce((a, f) => a + fs.statSync(output + '/' + f).size, 0) / 1024) +
    ' KiB',
);

// Puts src/ together into one self-contained page: node build.mjs
import fs from 'node:fs';
const r = f => fs.readFileSync(new URL('src/' + f, import.meta.url), 'utf8'), b = f => fs.readFileSync(new URL('src/fonts/' + f, import.meta.url)).toString('base64');
const face = (n, w, f) => `@font-face{font-family:'${n}';font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b(f)}) format('woff2')}`;
const parts = { FONTS: '\n/* Gabarito and Londrina Solid, both SIL Open Font License, latin subset */\n' + [face('Gabarito', '400 700', 'gabarito.woff2'), face('Londrina Solid', 400, 'londrina-400.woff2'), face('Londrina Solid', 900, 'londrina-900.woff2')].join('\n') + '\n', STYLE: '\n' + r('style.css'), ENGINE: '\n' + r('engine.js'), ART: '\n' + r('art.js'), APP: '\n' + r('app.js') };
let html = r('index.html'); for (const [k, v] of Object.entries(parts)) html = html.replace(`/*${k}*/`, () => v);
fs.writeFileSync(new URL('index.html', import.meta.url), html); console.log('index.html', Math.round(html.length / 1024) + ' KB');

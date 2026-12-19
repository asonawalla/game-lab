// Screenshot one page: node tools/spike.mjs <abs html> <abs out.png> [w] [h] [dpr]
import { launch, sleep } from './cdp.mjs';
const [html, out, w = 626, h = 890, dpr = 2] = process.argv.slice(2);
const b = await launch();
try {
  const p = await b.page('file://' + html, { w: +w, h: +h, dpr: +dpr, touch: false });
  await sleep(500);
  await p.shot(out);
  console.log('errors:', p.errors.length ? p.errors : 'none');
  if (p.logs.length) console.log(p.logs.join('\n'));
} finally { await b.close(); }

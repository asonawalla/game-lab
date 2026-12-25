// Photographs the screens of the interface in every shape of a window (dev/ui.html). node tools/screens.mjs [name ...] [--shape desk,open,hand,book,low] [--out .play/ui] [--dpr 1] [--inset 59,0,34,0] [--size 1440x900]
import fs from 'node:fs';
import path from 'node:path';
import { visit, words } from './ui-pages.mjs';

const { names, shapes, out = '.play/ui', dpr = 1, inset, size } = words(); fs.mkdirSync(out, { recursive: true });
let n = 0;
await visit({ names, shapes, dpr: Number(dpr), inset, size, each: async (page, name, shape, errors) => { await page.screenshot({ path: path.join(out, `${name}.${shape}.png`) }); n++; for (const e of errors) console.log(`${name}.${shape}: ${e}`); } });
console.log(`${n} pictures in ${out}`);

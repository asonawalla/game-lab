import { launch, SHAPES } from './cdp.mjs';
const b = await launch();
const t0 = Date.now();
await Promise.all(Object.entries(SHAPES).map(async ([n, s]) => { const p = await b.page('data:text/html,<meta name=viewport content="width=device-width"><body style="background:%23234">' + n, s); console.log(n, await p.ev('innerWidth+"x"+innerHeight+" dpr"+devicePixelRatio')); }));
console.log(Date.now() - t0, 'ms'); await b.close();

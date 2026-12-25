// Flies every mission of the catalogue with the computer and writes the ways down into src/data/routes.js, for the map in the menu.
// Usage: node tools/routes.mjs        whenever a mission, the flight model or src/game/route.js has changed. tests/map.test.mjs tells when that was forgotten.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/data/routes.js');
if (!fs.existsSync(FILE)) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, 'export const ROUTES = {};\n'); }   // route.js reads it
const { MISSIONS } = await import('../src/game/missions.js'), { flyRoute } = await import('../src/game/route.js');

const rows = [];
for (const m of MISSIONS) {
  const job = flyRoute(m); let r; do r = job.next(); while (!r.done);
  const { pts, touchdown, marks } = r.value; rows.push(`  '${m.id}': ${JSON.stringify({ touchdown, marks, pts })},`);
  console.log(`${m.id.padEnd(17)} ${String(pts.length).padStart(2)} points, ${marks.map((k) => `${k.id} at ${k.at}`).join(', ')}`);
}
fs.writeFileSync(FILE, `// Written by tools/routes.mjs. What it is: src/game/route.js.\nexport const ROUTES = {\n${rows.join('\n')}\n};\n`);
console.log(`${path.relative(process.cwd(), FILE)}  ${(fs.statSync(FILE).size / 1024).toFixed(1)} KB`);

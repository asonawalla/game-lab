// Lists every shipped file in game/sw.js and names the cache after what is in them. Run it as the last step before
// publishing: an installed game only looks for new files when sw.js itself has changed.
//   node tools/release.mjs          write the list and the name      node tools/release.mjs --check   only say whether they are current
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const GAME = fileURLToPath(new URL('../game/', import.meta.url));
// Everything under game/ except the test pages, the worker itself and licence texts, which the game never loads.
export const shipped = () => readdirSync(GAME, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${e.parentPath}/${e.name}`.replace(/\/+/g, '/').slice(GAME.length))
  .filter((f) => !f.startsWith('dev/') && f !== 'sw.js' && !/LICENSE$|(^|\/)\./.test(f)).sort();
export const listed = () => JSON.parse(readFileSync(GAME + 'sw.js', 'utf8').match(/const CORE = (\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
// What the loading bar counts: the styles and modules a start brings in.
const startup = (files) => files.filter((f) => /\.(js|css)$/.test(f) && f !== 'src/dev.js').length;
// The worker's own code counts too: two workers must never fill the same cache.
const stamp = (files, sw) => { const h = createHash('sha256').update(sw.replace(/const (CACHE|CORE) = [^;]*;/g, '')); for (const f of files) h.update(f + '\0').update(readFileSync(GAME + f)); return 'keyturn-' + h.digest('hex').slice(0, 12); };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = shipped(), page = readFileSync(GAME + 'index.html', 'utf8'), next = page.replace(/const FILES = \d+/, `const FILES = ${startup(files)}`), check = process.argv.includes('--check');
  if (next !== page && !check) writeFileSync(GAME + 'index.html', next);
  const sw = readFileSync(GAME + 'sw.js', 'utf8'), rows = []; for (const f of files) { const s = `'${f}',`; if (!rows.length || rows.at(-1).length + s.length > 150) rows.push('  ' + s); else rows[rows.length - 1] += ' ' + s; }
  const name = stamp(files, sw), out = sw.replace(/const CACHE = '[^']*'/, `const CACHE = '${name}'`).replace(/const CORE = \[[^\]]*\]/, `const CORE = [\n${rows.join('\n')}\n]`);
  if (check) { const ok = out === sw && next === page; console.log(ok ? 'sw.js is current' : 'sw.js is out of date: run node tools/release.mjs'); process.exit(ok ? 0 : 1); }
  if (out !== sw) writeFileSync(GAME + 'sw.js', out);
  console.log(`${files.length} files, ${name}${out === sw ? ', nothing changed' : ''}`);
}

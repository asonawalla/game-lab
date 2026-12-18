// Run with node build.mjs. No packages, server, or build-time downloads.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const read = name => readFileSync('src/' + name, 'utf8').trimEnd();
const program = ['base','lettering','sky','boat','landmarks','ocean','audio','fishing','playfield','screens','dawn','input']
  .map(part => read(part+'.js')).join('\n\n');
new Function(program);
const page = read('shell.html').replace('/* PROGRAM */', () => program);
const standalone = page.replace('/* MODE */', read('standalone.css'));
writeFileSync('index.html', standalone+'\n');
mkdirSync('output', {recursive:true});
writeFileSync('output/inline.html', page.replace('/* MODE */', read('inline.css'))+'\n');
console.log('Built index.html ('+Buffer.byteLength(standalone)+' bytes)');

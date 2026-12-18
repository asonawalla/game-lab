import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { Script } from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = path => readFileSync(resolve(root, path), 'utf8')
const style = compact => read('src/theme.css').replace(/url\(\.\.\/([^)]+)\)/g, (_, path) => {
  const mime = path.endsWith('woff2') ? 'font/woff2' : 'image/webp'
  const asset = compact ? path.replace('art/','art/inline/') : path
  return 'url(data:'+mime+';base64,'+readFileSync(resolve(root, asset)).toString('base64')+')'
})
// Single-file release for file:// and embedding. The source modules are
// concatenated in dependency order, with their declarations in one closure.
const js = ['puzzles','story','draw','game'].map(name =>
  read('src/'+name+'.mjs').replace(/^import .+$/gm,'').replace(/^export /gm,'')
).join('\n')
new Script("'use strict';(() => {\n"+js+"\n})()")
const licenses = ['Cinzel','SourceSans3'].map(n=>read('fonts/'+n+'-OFL.txt').replaceAll('--','—')).join('\n')
const coast = read('art/coast.svg').match(/<path d="([^"]+)"/)[1]
const template = read('src/page.html').replace('{{COAST}}', coast).replace('//GAME',()=>js)
  .replace('<!--LICENSES-->',()=>'<!-- Embedded font notices\n'+licenses+'\n-->')
const html = template.replace('/*STYLE*/',()=>style(false))
writeFileSync(resolve(root,'index.html'),html)
console.log('Built index.html ('+(Buffer.byteLength(html)/1024/1024).toFixed(2)+' MiB)')

// An optional fixed-height document for hosts that measure embedded content.
if (process.argv.includes('--inline')) {
  const inline = template.replace('/*STYLE*/',()=>style(true))
    .replace(':root{', ':root{color:var(--foreground);font-family:var(--font-sans)}\n#portus{')
    .replaceAll('background:#075564;', '')
    .replace('height:100vh;height:100svh;', 'height:844px;')
    .replace('max-height:92vh;max-height:92svh;', 'max-height:790px;')
    .replace('max-height:93svh', 'max-height:790px')
    .replace('</style>', '#portus{color-scheme:light}</style>')
    .replace(/^[ \t]+/gm, '')
    .replace(/^\/\/.*$/gm, '')
  mkdirSync(resolve(root,'output'),{recursive:true})
  writeFileSync(resolve(root,'output/inline.html'), inline)
}

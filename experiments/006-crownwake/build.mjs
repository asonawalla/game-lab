// Node is the only build dependency. The game uses neither a server nor third-party scripts.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read = file=>readFileSync(file,'utf8');
const b64 = file=>readFileSync(file).toString('base64');
const names=['harbors','fleet','tide','treasures','captains'];
function artwork(folder) {
  return Object.fromEntries(names.map(name=>[name,'data:image/webp;base64,'+b64('art/'+folder+'/'+name+'.webp')]));
}
const fonts={Royal:'alegreya-sc',Numerals:'lilita-one',Cabin:'nunito'};
const fontCSS=Object.entries(fonts).map(([name,file])=>'@font-face{font-family:'+name+';src:url(data:font/woff2;base64,'+b64('fonts/'+file+'.woff2')+') format("woff2");font-display:swap;}').join('\n');
const licenses=Object.values(fonts).map(file=>read('fonts/'+file+'.txt')).join('\n');
const code=['engine','audio','drawing','game'].map(part=>read('src/'+part+'.mjs')
  .replace(/^import .*?;$/gm,'').replace(/^export /gm,'')).join('\n');
const shell=read('src/shell.html');
const css=read('src/style.css');
function pack(path,extraCSS='',embedded=false) {
  const contents='(function(){ "use strict";\nconst media='+JSON.stringify(artwork(embedded?'inline':'web'))+';\n'+code+'\n})();';
  const styles=embedded?css.replace(/^html,body.*$/m,''):css;
  let html=shell.replace('/*GAME_CSS*/',()=>fontCSS+'\n'+styles+'\n'+extraCSS)
    .replace('/*GAME_CODE*/',()=>contents)
    .replace('<!--FONT_LICENSES-->',()=>'<!--\n'+licenses.replaceAll('--','- -')+'\n-->');
  if(embedded) html=html.replace('<main id="game"','<main data-embedded id="game"');
  writeFileSync(path,html);
  console.log(path,Math.round(Buffer.byteLength(html)/1024)+' KiB');
}
mkdirSync('output',{recursive:true});
pack('index.html');
pack('output/play.html',read('src/embed.css'),true);

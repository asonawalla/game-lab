import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const read = name => readFileSync('src/'+name,'utf8');
const code = ['pixels','land','beasts','music','route','stage','effects','play','ui','hud','ending','portrait','main'].map(name=>read(name+'.js')).join('\n');
new Function(code);
const template=read('shell.html');
function build(mode) {
  return template.replace('<body>', '<body class="'+mode+'">').replace('<!-- STYLE -->',()=>'<style>'+read('common.css')+read(mode+'.css')+'</style>').replace('<!-- GAME -->',()=>'<script>\n(()=>{\n"use strict";\n'+code+'\n})();\n</script>');
}
writeFileSync('index.html',build('screen'));
if(process.argv.includes('--embed')){
  mkdirSync('build',{recursive:true});
  writeFileSync('build/inline.html',build('inline'));
}

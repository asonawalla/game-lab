import fs from 'node:fs';
import assert from 'node:assert/strict';
const code=['src/pixels.js','src/route.js','src/play.js','tools/drive.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n').replace(/const view=.*/, 'const display=null;');
const {Run,drive,notes,BOUNDS,SAVES}=new Function(code+'\nreturn {Run,drive,notes,BOUNDS,SAVES}')();
function simulate(policy,details=false){
  let r=new Run((s,x,y)=>{if(details&&!['note','save','smash'].includes(s))console.log(r.elapsed.toFixed(2),s,Math.round(x),Math.round(y),r.save,r.form,r.take.size,r.crash||'')});
  let n=120*120;
  while(!r.finished&&!r.crash&&n-->0){
    if(n%2===0)drive(r,policy);
    r.advance(1/120);
  }
  if(!r.finished)console.log('Stopped',policy, Math.round(r.x),Math.round(r.y),r.form,r.crash||'timeout');
  else console.log('Success', policy,r.elapsed.toFixed(2),r.take.size+'/'+notes.length);
  if(details){assert.ok(r.finished);assert.equal(r.take.size,notes.length)}
  if(details)console.log('missed',notes.filter((n,i)=>!r.take.has(i)&&n.x<r.x));
}
simulate({},true);
// Optional sweep deliberately mistimes actions to find the edges of each window.
if(process.argv.includes("--sweep"))for(let v=-42;v<44;v+=4)simulate({error:v});

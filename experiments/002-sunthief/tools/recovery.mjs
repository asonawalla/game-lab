import fs from 'node:fs';
import assert from 'node:assert/strict';
const code=['src/pixels.js','src/route.js','src/play.js','tools/drive.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n').replace(/const view=.*/, 'const display=null;');
const {Run,drive,notes,BOUNDS,SAVES,HOPS,HOOPS,SEALS,HORNS}=new Function(code+'\nreturn {Run,drive,notes,BOUNDS,SAVES,HOPS,HOOPS,SEALS,HORNS}')();
const trials=[...HOPS.map(h=>[h.x,h.long?'wide':'gap']),...HOOPS.map(h=>[h.x,'flight']),...SEALS.map(h=>[h,'seal']),...HORNS.map(h=>[h,'thorn'])].sort((a,b)=>a[0]-b[0]);
let success=0;
for (const [x,reason] of trials){
  let stepCount=0,loss=[],saves=[],lastSpot=0,holds=0;
  let r=new Run((e,px)=>{
    if(e==='fall'){loss.push([r.crash,r.failedAt]);lastSpot=r.save}
    if(e==='return'){
      assert.equal(px,SAVES[lastSpot]);assert.equal(r.take.size,r.kept.size);saves.push(px);
    }
  });
  const until=reason==='flight'?1:2;
  while(!r.finished&&stepCount<22500){
    if(stepCount%2===0&&!r.crash){
      let skip=saves.length<until;
      if(skip&&(
        reason==='gap'&&r.x>=x-55&&r.x<x+80||
        reason==='wide'&&r.x>=x&&r.x<x+190||
        reason==='seal'&&r.x>=x-100&&r.x<x+15||
        reason==='thorn'&&r.x>=x-100&&r.x<x+23)){
        r.release()
      }else if(skip&&reason==='flight'&&r.x>x-209&&r.x<=x+14){
        if(x===9140&&x-r.x<62)r.dashNow();
        if(HOOPS.find(h=>h.x===x).y>150)r.jump();else r.release()
      }else if(saves.length>=2&&r.focus===0&&holds++<15){
        r.release()
      }else if(reason==='thorn'&&saves.length>=2&&r.x<x&&x-r.x<82){
        if(r.focus===0)r.jump();
      }else if(reason==='seal'&&saves.length>=2&&r.x<x&&x-r.x<100){
        if(r.focus===0)r.dashNow();
      }else if(['gap','wide'].includes(reason)&&saves.length>=2&&r.x<x&&x-r.x<60){
        if(r.focus===0)r.jump();
      }else drive(r)
    }
    r.advance(1/120);stepCount++;
  }
  if(!r.finished||loss.length!==until||loss[0]?.[0]!==reason||loss[0]?.[1]!==x)console.log('Check:',reason,x,loss,saves,r.finished,'last',Math.round(r.x),r.focus,r.take.size);
  else success++;
}
console.log('Passed',success,'of',trials.length,'targeted recoveries with all saves verified.');

assert.equal(success,trials.length);

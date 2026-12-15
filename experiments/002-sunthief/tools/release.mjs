import fs from "node:fs";
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.argv.slice(2).find(a=>!a.startsWith('--'))||'playwright-core');
const dir='build/';
fs.mkdirSync(dir,{recursive:true});

// Make a timed keyboard trace from the simulation, then play it through the real page.
const code=['src/pixels.js','src/route.js','src/play.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n').replace(/const view=.*/, 'const display=null;');
const {Run,flightHeight,HOPS,HOOPS,SEALS,HORNS,BOUNDS}=new Function(code+'\nreturn {Run,flightHeight,HOPS,HOOPS,SEALS,HORNS,BOUNDS}')();
function play(hysteresis,lead=43){
 const r=new Run(),tape=[];
 let time=0,frame=0,acc=0,up=false,dashes=new Set();
 function action(k){
   tape.push([time,k]);
   if(k==='x')r.dashNow();
   else if(k==='+'){up=true;r.jump()}
   else if(k==='-'){up=false;r.release()}
   else {r.jump();r.release()}
 }
 while(!r.finished&&!r.crash&&time<100000){
   if(r.form==='run'){
     const h=HOPS.find(h=>r.x>=h.x-99&&r.x<h.r.a);
     if(h&&r.grounded&&r.x<h.x+8&&h.x-r.x<38)action('Jump');
     if(!r.grounded&&h?.long&&r.x>h.x+39&&!r.spent)action('x');
     if(r.grounded&&HORNS.some(a=>a>r.x&&a-r.x<85))action('Jump');
   }
   for(const p of SEALS)if(p>=r.x&&p-r.x<87&&!dashes.has(p)){action('x');dashes.add(p)}
   if(r.form==='last'&&r.x>BOUNDS.sun-121)action('x');
   if(r.form==='wing'&&r.x>BOUNDS.flight+87){
     const d=r.y-10+r.vy*.1-flightHeight(r.x+lead);
     if(!up&&d>hysteresis)action('+');else if(up&&d< -hysteresis)action('-');
   }else if(up)action('-');
   time+=48;
   for(let i=0;i<3;i++){
     frame++;
     if(frame===1)continue;
     acc+=.016;
     while(acc>=1/120){
       if(frame*.016>.70&&time>704)r.advance(1/120);
       acc-=1/120;
     }
   }
 }
 return {r,tape,time}
}
const html=fs.readFileSync('index.html','utf8');
assert.doesNotMatch(html,/window\.test|framesForFilm|<script[^>]*src|\bfetch\s*\(|src="https?:/);
let chosen;
for(let h=27;h>=4&&!chosen;h--) for(let lead=20;lead<=80&&!chosen;lead+=3){
 const a=play(h,lead);
 if(a.r.finished&&a.r.take.size===115)chosen=a;
}
assert.ok(chosen);
const {r,tape,time}=chosen;
console.log({seconds:time/1000,keys:tape.length,holds:tape.filter(a=>a[1]==='+').length,fragments:r.take.size});

const browser=await chromium.launch({headless:true,channel:'chrome',args:['--mute-audio']});
try {
  const ctx=await browser.newContext({viewport:{width:1280,height:720}});
  const p=await ctx.newPage(),err=[],external=[],results=[];
  p.on("pageerror",e=>err.push(e.message));
  const btn=name=>p.getByRole('button',{name,exact:true});
  const snap=name=>p.screenshot({path:dir+name+".png"});
  const status=()=>p.locator('[role=status]').innerText();
  await p.clock.install({time:new Date("2026-12-12T12:00:00Z")});
  await p.clock.pauseAt(new Date("2026-12-12T12:00:02Z"));
  p.on('request',req=>{if(!req.url().startsWith('file:'))external.push(req.url())});
  await p.goto(pathToFileURL('index.html').href);
  await p.clock.runFor(160);await snap('release-title');
  results.push(await status());
  await p.keyboard.press('Enter');
  let elapsed=0,milestone='';
  const stills=[2450,5319,8875,17344,22238,29950,37059,44225,52188,62014,71143,76929,79919];
  for(const [t,key] of tape){
    while(stills.length&&stills[0]<t){
      let n=stills.shift();
      await p.clock.runFor(n-elapsed);elapsed=n;
      const label=await status();
      if(milestone!==label){milestone=label;results.push(label)}
      await snap('release-'+n);
    }
    await p.clock.runFor(t-elapsed);elapsed=t;
    if(key==='+')await p.keyboard.down('Space');
    else if(key==='-')await p.keyboard.up('Space');
    else await p.keyboard.press(key==='x'?'x':'Space');
  }
  await p.clock.runFor(4970);
  results.push(await status());
  await snap('release-end');
  assert.match(results.at(-1),/^Daybreak\. 115 of 115 lights in /);
  await btn('Play again').click();await p.clock.runFor(550);results.push(await status());
  await p.keyboard.press('Escape');await p.clock.runFor(150);results.push(await status());
  await btn('Title screen').click();await p.clock.runFor(160);results.push(await status());
  assert.match(results.at(-3),/^Run to the sun gate/);
  assert.match(results.at(-2),/^Paused/);
  assert.equal(results.at(-1),results[0]);
  assert.deepEqual(external,[]);
  assert.deepEqual(err,[]);
  console.log(results);
} finally {
  await browser.close();
}

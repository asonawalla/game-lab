// Every leg has exactly 120 seconds of fishing. Decisions, reading the log,
// and the closing trip back up the line all happen off the clock.
const LEG=120, TOTAL=5*LEG;
const waters=[
 {name:'Lantern Bay', goal:70, light:'The Minnow', school:[0,1,0,1,2,0,1,2,3],
  sky:[[3,12],[14,3],[28,7],[43,17],[44,6],[29,13],[16,18],[3,12]],
  gift:'I can see your first light!|Can you make a trail? I got a little lost.'},
 {name:'Jelly Grove',goal:110, light:'The Bell',school:[4,5,2,4,5,0,4,1,3],
  sky:[[21,1],[14,6],[12,14],[8,17],[34,17],[30,14],[28,6],[21,1],[21,20]],
  gift:'I tried asking a squid for directions.|It pointed eight different ways.'},
 {name:'Mirror Sound',goal:145, light:'The Sail',school:[6,7,6,4,7,0,6,5,3],
  sky:[[7,14],[21,1],[21,14],[35,14],[29,20],[11,20],[7,14],[21,14],[21,1],[31,12]],
  gift:'If you hear a very low note, that’s me.|I’ve been singing along with your fishing.'},
 {name:'Thunder Reef',goal:185, light:'The Spark',school:[8,6,8,9,5,9,8,6,3],
  sky:[[25,1],[10,12],[19,12],[15,21],[32,8],[23,8],[25,1]],
  gift:'You might want to hold on to your hat.|It gets windy where we’re going.'},
 {name:'The High Sea',goal:230, light:'The Tail',school:[10,11,10,0,11,9,7,11,3],
  sky:[[2,3],[13,4],[23,11],[30,4],[43,3],[37,13],[26,17],[24,21],[18,16],[9,14],[2,3]]}
];
const charms=[
 [
  ['Wide wake','Catch fish a little farther|from the line.', 'wide'],
  ['Golden bait','Two extra star koi in|each fishing spot.', 'bait']
 ],
 [
  ['Silk reel','Each fish on the way back|gives 2 extra stars.', 'silk'],
  ['One more skip','Aim 4 times in each cast|instead of 3.', 'skip']
 ],
 [
  ['Echo pearl','A burst at the end of your|last skip catches nearby fish.', 'echo'],
  ['Lucky bell','Get 3 extra stars for every|fourth fish you touch.', 'bell']
 ],
 [
  ['Twin spark','The first fish of a cast|lights up its nearest friend.', 'twin'],
  ['Royal treat','Star koi and crowned fish|give double their usual stars.', 'royal']
 ]
];
const field={x:7,y:0,w:0,h:0,length:0};
function setField(){
  water=round(clamp(H*.282,69,110));ground=H-17;
  field.y=water+7;field.w=W-field.x*2;field.h=ground-6-field.y;
  field.length=round(.884*sqrt(field.w*field.h));
}
const fx=n=>field.x+field.w*n, fy=n=>field.y+field.h*n;
const here=()=>waters[game.zone];
const totalStars=()=>game.counts.reduce((a,b)=>a+b,0);
const restored=()=>waters.filter((z,i)=>game.counts[i]>=z.goal).length;
const gilded=()=>waters.filter((z,i)=>game.counts[i]>=z.goal*2).length;
const bitCount=n=>n?1+bitCount(n&(n-1)):0;
const completeLog=()=>((archive.seen|(game?.caught||0))&((1<<fishInfo.length)-1))===(1<<fishInfo.length)-1;
function newTrip(){
  return {
    zone:0, legTime:0, sailing:false, closing:false,
    counts:[0,0,0,0,0], crowns:0, caught:0, fishCount:0, best:0, casts:0, perks:new Set(),
    x:0,y:0, phase:'aim',aimX:0,aimY:0, control:'auto',angle:0, shot:null,tracked:null,
    skip:0,maxSkips:3, chain:0,haul:0,castCount:0,queued:null,successes:0,clean:0,
    fish:[], jellies:[], rings:[], pickups:[], trails:[], events:[], toasts:[], sparks:[],
    snap:0,hit:0,lash:0,smile:0,legend:false,glitter:0, hint:'', hintTime:0,
  };
}
function prepareLeg(){
  const g=game;
  g.legTime=0;g.sailing=false;g.closing=false;g.phase='aim';g.control='auto';
  g.skip=g.chain=g.haul=g.castCount=g.successes=0;g.queued=g.shot=g.tracked=null;
  g.maxSkips=g.perks.has('skip')?4:3;
  g.x=mid;g.y=field.y;g.legend=false;g.glitter=0;
  g.snap=g.hit=g.lash=g.smile=0;g.hint='';g.hintTime=0;
  for(const list of ['fish','jellies','rings','pickups','trails','events','toasts','sparks'])g[list]=[];
  const n=round(clamp(field.w*field.h/5550,11,20));g.population=n;
  for(let i=0;i<n;i++){
    const f=makeFish(here().school[i%9],true,i);
    // Reserve the first bank shot. The rest of the school spawns around it.
    if(!g.zone&&i<2){
      f.x=fx(i?.703:.62);f.y=f.baseY=fy(i?.78:.46);f.phase=0;
      f.dir=i?-1:1;f.speed=11;f.height=3;
    }
  }
  if(g.perks.has('bait'))for(let i=0;i<2;i++)makeFish(3,true,n+i);
  if(g.zone===1||g.zone===3){
    g.jellies.push({x:fx(.26),y:fy(.41),u:.26,v:.41,w:1,rest:0},{x:fx(.71),y:fy(.66),u:.71,v:.66,w:4,rest:0});
    if(g.zone===3)g.jellies.push({x:fx(.48),y:fy(.35),u:.48,v:.35,w:2,rest:0});
  }
  if(g.zone===2||g.zone===4)g.rings=[{x:fx(.21),y:fy(.35)},{x:fx(.79),y:fy(.65)}];
  if(g.zone>0)makePearl(g.zone===3?'bolt':'pearl');
  if(g.zone===0)g.events.push([9,'tip'],[18,'pearl'],[40,'shoal'],[65,'pearl'],[91,'shoal'],[105,'pearl']);
  else g.events.push([17,'shoal'],[34,'pearl'],[50,'pair'],[69,'pearl'],[85,'shoal'],[102,'pearl']);
}
function makeFish(id,initial=false,order=-1,special=''){
  const g=game;
  const dir=Math.random()<.5?1:-1;
  let x=fx(dir===1?-.045:1.045),y=fy(rand(.11,.89));
  for(let n=0;n<18;n++){
    if(initial)x=fx(rand(.04,.96));
    y=fy(rand(.11,.89));
    if(!g.fish.some(f=>hypot(f.x-x,f.y-y)<31))break;
  }
  const f={id,x,y,baseY:y,dir,phase:rand(0,TAU),speed:rand(10,21)*(id===3?1.25:id>=12?1.7:1),
    height:rand(3,9),sway:rand(.49,1),alive:true,fade:0,spawn:0,special,order,turn:0};
  g.fish.push(f);return f;
}
function makePearl(kind){
  const g=game;
  if(g.pickups.length>=2)g.pickups.shift();
  g.pickups.push({kind,x:fx(rand(.25,.75)),y:fy(rand(.3,.78)),t:0});
}
function migration(){
  const g=game,dir=Math.random()<.5?1:-1;
  const y=fy(rand(.24,.77));
  for(let i=0;i<6;i++){
    const f=makeFish(i===0||i===5||g.zone===4?3:pick(here().school),false,-1,'school');
    f.dir=dir;f.x=dir>0?-14-i*23:W+14+i*23;
    f.baseY=y+sin(i*1.2)*14;f.y=f.baseY;f.sway=1.2;f.speed=field.w/10;f.phase=i*.42;f.height=5;
  }
  notice('A school is passing through!',gold,3);
}
function notice(s,c=parchment,dur=2){
  game.hint=s;game.hintTime=dur;game.hintColor=c;announce(s);
}
function dueEvents(){
  const g=game;
  while(g.events.length&&g.events[0][0]<=g.legTime) {
    const [,ev]=g.events.shift();
    if(ev==='shoal')migration();
    if(ev==='tip')notice('Hit a fish on every skip for a bonus!',mint,4);
    if(ev==='pearl') {
      const bolt=g.zone===3||g.zone===4;
      makePearl(bolt?'bolt':'pearl');
      if(!g.zone&&g.legTime<25)notice('Hit a pearl to light up nearby fish!',mint,5);
    }
    if(ev==='pair'){
      makePearl('pearl');makePearl('bolt');
      notice('Hit the bolt for a chain reaction!',gold,3.5);
    }
  }
}
function swim(dt){
  const g=game;
  const tick=g.legTime;
  for(let i=g.fish.length-1;i>=0;i--){
    const f=g.fish[i];
    if(!f.alive){
      f.fade=max(0,f.fade-dt);
      if(f.fade>0){f.x+=f.dir*dt*92;f.y-=dt*43}
      if((f.spawn-=dt)<=0){
        g.fish.splice(i,1);
        if(!f.special)makeFish(f.order%9===8||f.order>=g.population?3:pick(here().school),false,f.order);
      }
      continue;
    }
    if(f.special==='royal'){
      // Stay out of the main shipping lane. The crowned fish dips towards
      // the player every few beats, giving a clear window for a bank shot.
      f.turn+=dt;
      const q=mix(-.07,.174+.042*cos(f.turn*1.45)+.07*sin(f.turn*.7),ease(f.turn/1.12));
      f.x=fx(f.dir===1?q:1-q);
      f.y=fy(.5+.32*sin(f.turn*1.25));
      continue;
    }
    f.x+=f.dir*f.speed*dt*(f.special?1:1+.28*sin(tick*1.2+f.phase));
    f.y=f.baseY+f.height*sin(tick*f.sway+f.phase);
    if(f.special==='school'){
      if((f.dir===1&&f.x>W+20)||(f.dir===-1&&f.x<-20))g.fish.splice(i,1);
    }else if((f.x>=W-9&&f.dir>0)||(f.x<=9&&f.dir<0)){
      f.dir*=-1;f.turn=.1;
    }
    if(f.turn>0)f.turn=max(0,f.turn-dt);
  }
  for(const j of g.jellies){
    j.x=fx(j.u+.055*sin(tick*.56+j.w));j.y=fy(j.v+.17*cos(tick*.72+j.w));
    if(j.rest>0&&hypot(j.x-g.x,j.y-g.y)>16)j.rest=max(0,j.rest-dt);
  }
  for(const p of g.pickups)p.t+=dt;
  g.pickups=g.pickups.filter(p=>p.t<17);
}
// A skip is a polyline, not a framerate-dependent approximation. We consume
// this same list of segments for the aiming dots and for the actual cast.
function plot(x,y,angle,len=field.length) {
  let vx=cos(angle),vy=sin(angle),done=0;
  const segments=[];
  let usedPortal=false;
  for(let j=0;done<len-.001&&j<16;j++){
    let dx=vx>1e-7?(field.x+field.w-x)/vx:vx< -1e-7?(field.x-x)/vx:Infinity;
    let dy=vy>1e-7?(field.y+field.h-y)/vy:vy< -1e-7?(field.y-y)/vy:Infinity;
    let d=max(0,min(dx,dy,len-done)),portal=-1;
    if(!usedPortal&&game.rings.length===2){
      for(let i=0;i<2;i++){
        const q=game.rings[i],u=q.x-x,v=q.y-y,t=u*vx+v*vy,h=u*u+v*v-t*t;
        if(h>144||t<=0||u*u+v*v<=144)continue;
        const near=t-sqrt(max(0,144-h));
        if(near<d){d=near;portal=i}
      }
    }
    const X=x+vx*d,Y=y+vy*d;
    segments.push({x,y,X,Y,len:d,start:done,portal});
    done+=d;x=X;y=Y;
    if(portal>=0){
      const exit=game.rings[1-portal];usedPortal=true;
      x=exit.x+vx*13;y=exit.y+vy*13;
    }else{
      if(dx<=d+.001)vx*=-1;
      if(dy<=d+.001)vy*=-1;
    }
  }
  return {segments,x,y,len,dist:0,at:0};
}
function aimAt(x,y,source='pointer'){
  game.aimX=clamp(x,1,W-1);game.aimY=clamp(y,0,H-1);
  game.control=source; dirty=true;
}
function nextOrigin(){
  const g=game;
  if(!g.shot)return g;
  if(g.phase==='flight'&&g.skip===g.maxSkips)return {x:mid,y:field.y};
  return g.shot;
}
function getAngle(x=game.x,y=game.y){
  const g=game;
  if(g.control==='keys')return g.angle;
  if(g.control==='auto'||g.control==='track'){
    const f=g.control==='track'&&g.tracked?.alive?g.tracked:g.fish.find(q=>q.alive&&q.x>0&&q.x<W);
    if(f)return atan2(f.y-y,f.x-x);
  }
  return atan2(g.aimY-y,g.aimX-x);
}
function fire(angle){
  const g=game;
  if(g.closing)return;
  if(!g.sailing){g.sailing=true;prevTime=performance.now();startMusic()}
  if(!g.skip){g.castCount++;g.casts++}
  g.phase='flight';g.queued=null;g.skip++;g.lash=.28;
  g.shot=plot(g.x,g.y,angle);g.trails=[];
  sfx('cast',g.skip);burst(g.x,g.y,mint,6);
}
function cast(){
  const g=game;
  if(g.closing||modal||screen!=='play')return;
  if(g.phase==='aim')fire(getAngle());
  else{
    g.queued=g.control==='keys'?{angle:g.angle}:g.control==='track'?{track:true}:{x:g.aimX,y:g.aimY};
    sfx('tick');
  }
}
function enqueue(){
  const g=game,q=g.queued;
  if(!q||g.closing)return;
  fire(q.track?getAngle():q.angle??atan2(q.y-g.y,q.x-g.x));
}
function burst(x,y,c,n=10){
  const g=game;
  if(calm||g.sparks.length>110)return;
  for(let i=0;i<n;i++){
    const a=rand(0,TAU),v=rand(5,54);
    g.sparks.push({x,y,vx:cos(a)*v,vy:sin(a)*v,life:rand(.22,.7),c});
  }
}
function flare(x,y,r,c){
  game.toasts.push({x,y,r,c,life:.43,type:'ring'});
  burst(x,y,c);
}
function flyText(x,y,text,c,life=.95){
  game.toasts.push({x,y,text,c,life,max:life,type:'label'});
}
function award(n){
  const g=game;
  const before=g.counts[g.zone],goal=here().goal;
  g.haul+=n;g.counts[g.zone]+=n;
  if(!g.legend&&g.counts[g.zone]>=goal){
    g.legend=true;g.glitter=3.3;
    const fish=makeFish(12+g.zone,false,-1,'royal');
    fish.baseY=fy(.53);fish.y=fish.baseY;
    notice('Look for the crowned fish!',gold,4);sfx('goal');
  }else if(before<goal*2&&g.counts[g.zone]>=goal*2){
    g.glitter=3;notice('Double starlight! A golden sky.',gold,3.4);sfx('goal');
  }
}
function grant(f){
  const g=game;
  if(!f.alive)return;
  if(f.special==='royal'&&f.turn<.48)return;
  f.alive=false;f.fade=.39;f.spawn=f.special?.5:rand(2.4,4.2);
  const wasComplete=completeLog();
  g.caught|=1<<f.id;g.fishCount++;g.chain++;g.best=max(g.best,g.chain);g.hit=.21;g.smile=.69;
  const perk=g.perks;
  let n=fishInfo[f.id][6];
  if(perk.has('royal')&&n>=3)n*=2;
  if(g.chain>=4)n+=g.chain>=7?2:1;
  if(g.phase==='reel'&&perk.has('silk'))n+=2;
  if(g.fishCount%4===0&&perk.has('bell'))n+=3;
  if(g.phase==='flight')g.successes|=1<<(g.skip-1);
  award(n);
  const c=n>2?gold:mint;
  flyText(f.x,f.y-7,'+'+n,c);burst(f.x,f.y,c,n>2?14:8);
  sfx('fish',g.chain);
  if(f.id>=12){g.crowns|=1<<g.zone;notice('Crowned catch! '+fishInfo[f.id][0],gold,3.2);sfx('royal')}
  if(!wasComplete&&completeLog()){
    notice('All 17 found! A crown for the captain!',gold,5);
    archive.seen|=g.caught;save();
  }
  if(g.chain===1&&perk.has('twin')) zap(f.x,f.y,1);
}
function zap(x,y,count){
  const g=game;
  for(let i=0;i<count;i++){
    let f=null,dist=Infinity;
    for(const p of g.fish)if(p.alive&&p.x>2&&p.x<W-2&&(p.special!=='royal'||p.turn>=.48)){
      const d=hypot(p.x-x,p.y-y);
      if(d<dist){dist=d;f=p}
    }
    if(!f)return;
    g.toasts.push({type:'zap',x,y,X:f.x,Y:f.y,life:.35});
    grant(f);x=f.x;y=f.y;
  }
}
function pulse(x,y,r){
  flare(x,y,r,mint);
  for(const f of game.fish)if(f.alive&&hypot(f.x-x,f.y-y)<r+6)grant(f);
  for(const j of game.jellies)if(hypot(j.x-x,j.y-y)<r+7)j.rest=5;
}
function contacts(){
  const g=game;
  const radius=g.perks.has('wide')?8:4;
  for(const f of g.fish){
    if(!f.alive)continue;
    const a=fishInfo[f.id][5],rx=radius+9.5*a,ry=radius+6.3*a;
    if(((f.x-g.x)/rx)**2+((f.y-g.y)/ry)**2<=1)grant(f);
  }
  for(let i=g.pickups.length-1;i>=0;i--){
    const p=g.pickups[i];
    if(hypot(p.x-g.x,p.y-g.y)>radius+9)continue;
    g.pickups.splice(i,1);
    if(p.kind==='pearl')pulse(p.x,p.y,60);
    else{flare(p.x,p.y,26,gold);zap(p.x,p.y,4)}
    sfx('bubble');
  }
  if(g.phase!=='reel')for(const j of g.jellies)if(j.rest<=0&&hypot(j.x-g.x,j.y-g.y)<13){
    j.rest=2.9;g.snap=.42;flare(j.x,j.y,20,rose);
    notice('Jelly sting! This skip ends here.',rose,1.45);sfx('sting');return true;
  }
  return false;
}
function reel(){
  const g=game;
  const distance=hypot(mid-g.x,field.y-g.y);
  if(bitCount(g.successes)===g.maxSkips){
    g.clean++;award(g.maxSkips);
    flyText(g.x,g.y-10,'Perfect +'+g.maxSkips,gold,1.15);
    sfx('perfect');
  }
  g.phase='reel';g.shot={segments:[{x:g.x,y:g.y,X:mid,Y:field.y,len:distance,start:0,portal:-1}],
    x:mid,y:field.y,len:distance,dist:0,at:0};
  g.lash=.4;
  if(g.perks.has('echo'))pulse(g.x,g.y,53);
  sfx('reel');
}
function land(){
  const g=game;
  if(g.haul){
    const summary=g.chain>=4?g.chain+' fish  +'+g.haul:'+'+g.haul+(g.haul===1?' star':' stars');
    flyText(mid,water-8,summary,gold,1.42);
    g.smile=1.15;
    sfx('bank',g.chain);
    announce(summary+'. '+g.counts[g.zone]+' of '+here().goal+' stars.');
  }else if(g.castCount<=2)notice('Aim a little ahead of a swimming fish.',parchment,2.5);
  burst(mid,field.y,gold,min(20,g.haul+5));
  g.phase='aim';g.shot=null;g.skip=g.chain=g.haul=g.successes=0;
  g.trails=[];g.x=mid;g.y=field.y;
  if(g.closing)finishLeg();else enqueue();
}
function endSkip(){
  const g=game;
  if(g.skip>=g.maxSkips||g.closing)reel();
  else{
    g.phase='aim';g.shot=null;
    enqueue();
  }
}
function advance(dt){
  const g=game,s=g.shot;
  if(!s)return;
  const returning=g.phase==='reel';
  const d=returning?max(260,field.length*1.28):field.length/1.28;
  s.dist=min(s.dist+d*dt,s.len);
  let p=s.segments[s.at];
  while(s.at<s.segments.length-1&&s.dist>p.start+p.len){
    if(p.portal>=0){
      burst(p.X,p.Y,mint);g.trails=[];sfx('warp');
    }else{burst(p.X,p.Y,'#a3eeff',5);sfx('ping')}
    p=s.segments[++s.at];
    if(s.segments[s.at-1].portal>=0)burst(p.x,p.y,mint);
  }
  const f=p.len?clamp((s.dist-p.start)/p.len,0,1):1;
  g.x=mix(p.x,p.X,f);g.y=mix(p.y,p.Y,f);
  const tail=g.trails;
  if(!calm&&(!tail.length||hypot(tail[tail.length-1].x-g.x,tail[tail.length-1].y-g.y)>3)){
    tail.push({x:g.x,y:g.y});if(tail.length>12)tail.shift();
  }
  const stop=contacts();
  if(stop||s.dist>=s.len-.0001){if(returning)land();else endSkip()}
}
function effects(dt){
  const g=game;
  for(const k of ['hintTime','glitter','smile','snap','lash','hit'])g[k]=max(0,g[k]-dt);
  for(let i=g.sparks.length-1;i>=0;i--){
    const p=g.sparks[i];
    p.x+=dt*p.vx;p.y+=dt*p.vy;p.vy+=dt*50;
    if((p.life-=dt)<=0)g.sparks.splice(i,1);
  }
  for(let i=g.toasts.length-1;i>=0;i--){
    const p=g.toasts[i];
    if((p.life-=dt)<=0)g.toasts.splice(i,1);
  }
}
function simulate(dt){
  const g=game;
  while(dt>.000001&&screen==='play'&&!modal){
    const tick=min(dt,1/95);dt-=tick;
    effects(tick);
    if(!g.sailing)continue;
    g.legTime=min(LEG,g.legTime+tick);
    swim(tick);dueEvents();
    if(g.legTime>=LEG&&!g.closing){
      g.closing=true;g.queued=null;
      if(g.phase==='aim'){if(g.skip)reel();else {finishLeg();return}}
    }
    if(g.shot)advance(tick);
  }
}

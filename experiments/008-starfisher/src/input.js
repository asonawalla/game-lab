// Resize in world coordinates, including in-flight shots. Changing the window
// size must never spend a skip, change direction or reset the tide.
function resize(){
  const r=root.getBoundingClientRect(),ratio=clamp(r.width/max(1,r.height),.55,2.111);
  const old={...field};
  W=clamp(round(270*ratio),256,570);
  H=round(W/ratio);
  if(ratio<1.48){W=max(256,round(305*ratio));H=round(W/ratio)}
  mid=round(W/2);compact=W<360;portrait=H>W;
  if(view.width!==W||view.height!==H){view.width=W;view.height=H}
  main.imageSmoothingEnabled=false;
  rebuild();
  if(game&&screen==='play'&&old.w){
    const x=q=>field.x+field.w*(q-old.x)/old.w;
    const y=q=>field.y+field.h*(q-old.y)/old.h;
    const g=game;
    g.x=x(g.x);g.y=y(g.y);g.aimX=x(g.aimX);g.aimY=y(g.aimY);
    if(!g.skip){g.x=mid;g.y=field.y}
    for(const list of [g.fish,g.rings,g.jellies,g.pickups,g.trails,g.toasts,g.sparks])for(const p of list){
      p.x=x(p.x);p.y=y(p.y);
      if('X' in p){p.X=x(p.X);p.Y=y(p.Y)}
      if('baseY' in p)p.baseY=y(p.baseY);
    }
    if(g.queued&&'x' in g.queued){g.queued.x=x(g.queued.x);g.queued.y=y(g.queued.y)}
    if(g.shot){
      for(const p of g.shot.segments){p.x=x(p.x);p.y=y(p.y);p.X=x(p.X);p.Y=y(p.Y)}
      g.shot.x=x(g.shot.x);g.shot.y=y(g.shot.y);
    }
  }
}
function rebuild(){
  if(screen==='play'){
    setField();heavens=nightSky(water,game.zone);seabed=reef(water,game.zone);lake=null;
  }else{
    const loc=screen==='title'?0:screen==='break'?game.zone:5;
    water=round(H*(portrait?.664:.674));heavens=nightSky(water,loc,true);lake=reflectedSea(water,loc);seabed=null;
  }
  dirty=true;
}
let logPage=0,held=new Set(),drag=null,prevTime=0,lastDraw=0,endTime=0;
function resetInput(){
  held.clear();over='';down='';drag=null;dirty=true;prevTime=performance.now();
}
function startGame(){
  game=newTrip();screen='play';modal='';resetInput();rebuild();prepareLeg();
  initSound();sfx('begin');goFishing();
}
function goFishing(){
  caption(here().name+'. Aim through swimming fish. Click to cast, or use left and right to aim and Space to cast. Up and down select fish. '+game.maxSkips+' skips then the line comes back. Escape pauses.');
  announce(game.sailing?game.counts[game.zone]+' stars in '+here().name+'. '+clockText(TOTAL-game.zone*LEG-game.legTime)+' left.':
    'Catch '+here().goal+' stars in '+here().name+'. The clock starts on your first cast.');
  view.tabIndex=0;
}
async function toggleFullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await root.requestFullscreen();
  }catch{announce('Fullscreen is unavailable in this browser.')}
  dirty=true;
}
function petCat(){
  seedColor=(seedColor+1)%4;archive.fur=seedColor;save();
  heartUntil=time+1.5;initSound();sfx('meow',seedColor);
}
function openModal(which){
  if(modal===which)return;
  if(which==='log')logPage=0;
  prevModal=modal;modal=which;resetInput();sfx('tick');restMusic();
  view.tabIndex=-1;
}
function closeModal(){
  modal=prevModal;prevModal='';resetInput();sfx('tick');
  if(!modal&&screen==='play'){
    goFishing();
    if(game.sailing)startMusic();
  }
}
function home(){
  if(game){archive.seen|=game.caught;save()}
  screen='title';modal=prevModal='';game=null;view.tabIndex=-1;
  resetInput();restMusic();rebuild();
}
function finishLeg(){
  restMusic();resetInput();view.tabIndex=-1;
  const g=game;
  archive.seen|=g.caught;archive.records[g.zone]=max(archive.records[g.zone]||0,g.counts[g.zone]);
  if(g.zone===4){
    g.record=totalStars()>archive.best;archive.best=max(archive.best,totalStars());archive.trips++;
    screen='ending';endTime=0;sfx('dawn');
  }else{screen='break';sfx('finish')}
  save();rebuild();
}
function takeCharm(i){
  const perk=charms[game.zone][i][2];
  game.perks.add(perk);game.zone++;screen='play';resetInput();rebuild();prepareLeg();goFishing();sfx('begin');
}
function draw(){
  const t=anim;
  if(screen==='title')drawTitle(t,!modal);
  else if(screen==='play')drawPlay(t,!modal);
  else if(screen==='break')drawBreak(t,!modal);
  else drawEnding(t,!modal);
  if(modal)drawModal();
  finishActions();
  const style=screen==='play'&&!modal?'crosshair':'default';
  if(view.style.cursor!==style)view.style.cursor=style;
}
function point(e){
  const r=view.getBoundingClientRect();
  return {x:(e.clientX-r.x)*W/r.width,y:(e.clientY-r.y)*H/r.height};
}
function actualPlay(){return !modal&&screen==='play'}
root.addEventListener('pointerdown',e=>{
  pointerType=e.pointerType||'mouse';
  initSound();
},true);
view.addEventListener('pointerdown',e=>{
  if(!actualPlay()||e.button!==0||drag!==null)return;
  e.preventDefault();
  if(document.activeElement instanceof HTMLButtonElement)document.activeElement.blur();
  const p=point(e);
  if(p.y<water-3)return;
  view.setPointerCapture(e.pointerId);drag=e.pointerId;
  aimAt(p.x,p.y);
});
view.addEventListener('pointermove',e=>{
  if(!actualPlay()||(e.pointerId!==drag&&e.pointerType!=='mouse'))return;
  const p=point(e);if(drag!==null||p.y>=water-3)aimAt(p.x,p.y);
});
view.addEventListener('pointerup',e=>{
  if(drag!==e.pointerId)return;
  drag=null;
  if(!actualPlay())return;
  const p=point(e);
  if(p.x>=0&&p.x<=W&&p.y>=water-3&&p.y<=H){aimAt(p.x,p.y);cast()}
});
view.addEventListener('pointercancel',()=>{drag=null});
view.addEventListener('lostpointercapture',e=>{if(drag===e.pointerId)drag=null});
view.addEventListener('contextmenu',e=>e.preventDefault());
const keyFire=k=>k===' '||k==='Enter';
const aimKeys=['ArrowLeft','ArrowRight','a','d'];
function useKeys(){
  if(game.control==='keys')return;
  game.angle=getAngle();game.control='keys';dirty=true;
  if(document.activeElement instanceof HTMLButtonElement)document.activeElement.blur();
}
function rotateKeys(dt){
  const dir=Number(held.has('d')||held.has('ArrowRight'))-Number(held.has('a')||held.has('ArrowLeft'));
  if(dir&&game.control==='keys')game.angle+=dir*dt*(held.has('Shift')?.47:2.43);
}
function selectFish(dir){
  const g=game, from=nextOrigin();
  const targets=g.fish.filter(f=>f.alive&&f.x>1&&f.x<W-1)
    .sort((a,b)=>hypot(from.x-a.x,from.y-a.y)-hypot(from.x-b.x,from.y-b.y));
  if(!targets.length)return;
  let i=targets.indexOf(g.tracked);
  if(i<0)i=dir===1?-1:0;
  const f=targets[(i+dir+targets.length)%targets.length];
  g.tracked=f;g.control='track';dirty=true;
  const worth=fishInfo[f.id][6];
  announce(fishInfo[f.id][0]+', worth '+worth+(worth===1?' star.':' stars.')+' Space to cast.');
}
function keyName(e){return e.key.length===1?e.key.toLowerCase():e.key}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(window!==window.top&&!root.contains(document.activeElement)&&!root.matches(':hover'))return;
  const k=keyName(e),onButton=e.target instanceof HTMLButtonElement;
  if(keyFire(k)&&onButton)return;
  if(!keyFire(k)&&!aimKeys.includes(k)&&!['ArrowUp','ArrowDown','m','p','Escape','Shift','?','l'].includes(k))return;
  if(k!=='Shift')e.preventDefault();
  if(e.repeat)return;
  pointerType='keys';initSound();
  if(k==='m'){toggleAudio();return}
  if(modal){
    if(k==='Escape'||(k==='p'&&modal==='pause')||(k==='l'&&modal==='log'))closeModal();
    else if(modal==='log'&&aimKeys.includes(k)){logPage=(logPage+(k==='d'||k==='ArrowRight'?1:2))%3;dirty=true}
    return;
  }
  if(k==='?'&&(screen==='title'||actualPlay())){openModal('help');return}
  if(k==='l'&&screen!=='ending'){openModal('log');return}
  if(screen==='title'&&keyFire(k)){startGame();return}
  if(screen==='ending'&&keyFire(k)){endTime=max(endTime,13);return}
  if(!actualPlay())return;
  if(k==='Escape'||k==='p'){openModal('pause');return}
  if(k==='ArrowUp'||k==='ArrowDown'){selectFish(k==='ArrowDown'?1:-1);return}
  if(aimKeys.includes(k)||k==='Shift'){
    held.add(k);useKeys();if(k!=='Shift')rotateKeys(.018);
  }
  if(keyFire(k)){if(game.control!=='track')useKeys();cast()}
});
window.addEventListener('keyup',e=>held.delete(keyName(e)));
function autoPause(){
  resetInput();
  if(actualPlay()&&game.sailing)openModal('pause');
  if(document.hidden||!visible){
    restMusic();
    if(ac?.state==='running')ac.suspend().catch(()=>{});
  }
}
window.addEventListener('blur',autoPause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)autoPause();else resetInput()});
motionQuery.addEventListener('change',e=>{calm=e.matches;dirty=true});
let visible=true;
if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  if(!visible)autoPause();else resetInput();
}).observe(root);
function frame(now){
  requestAnimationFrame(frame);
  if(document.hidden||!visible)return;
  const playing=actualPlay(), moving=playing&&game.sailing;
  const fps=modal?0:playing&&(held.size||game.shot)?60:moving?30:
    screen==='ending'&&endTime<13?30:calm&&time>heartUntil?0:15;
  if(!dirty&&(!fps||now-lastDraw<1000/fps-1.1))return;
  let dt=prevTime?max(0,(now-prevTime)/1000):0;
  prevTime=lastDraw=now;dirty=false;
  if(dt>1&&moving){autoPause();dt=0}
  time+=min(dt,.2);
  if(!modal){
    if(!calm)anim+=min(dt,.2);
    if(playing){
      rotateKeys(min(dt,.12));simulate(min(dt,1));
      if(actualPlay()&&game.sailing)updateMusic();
    }
    if(screen==='ending')endTime+=min(dt,.2);
  }
  draw();
}
let bounds=root.clientWidth+','+root.clientHeight;
new ResizeObserver(()=>{
  const s=root.clientWidth+','+root.clientHeight;
  if(s===bounds)return;
  bounds=s;resize();
}).observe(root);
resize();requestAnimationFrame(frame);

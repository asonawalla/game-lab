const frame=document.getElementById('frame'),game=document.getElementById('game');
const statusText=document.getElementById('status');
const buttons={},down=new Set();
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
let isTouch=matchMedia('(pointer:coarse)').matches;
let pointerMode=false;
let canFull=!!(document.fullscreenEnabled||document.webkitFullscreenEnabled);
let muted=false;
try{muted=localStorage.getItem('sunthief.mute')==='yes'}catch{}
const isFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
let mode='title',hover='',run,age=0,worldTime=0;
let readyDelay=0,startWipe=0,returnWipe=0,announcement='';
const announce=str=>{if(str!==announcement){statusText.textContent=str;announcement=str}};
function clearHands(){
  down.clear();
  if(run)run.release();
}
function setMode(next){
  mode=next;age=0;hover='';
  clearHands();syncButtons();
  if(next==='title')announce('Sunthief. Press Enter to start.');
  if(next==='play')announce('Run to the sun gate. Space jumps, X dashes. Escape pauses.');
  if(next==='paused')announce('Paused. Press Escape to resume.');
  if(next==='win')announce('Daybreak. '+run.take.size+' of '+notes.length+' lights in '+clockText(run.elapsed)+'.');
}
function start(fast=false){
  sound.unlock();sound.reset();
  fx.reset();
  readyDelay=0;startWipe=0;returnWipe=0;
  run=new Run((e,x,y,k)=>{
    fx.event(e,x,y,k);
    sound.play(e,k);
    if(e==='return')returnWipe=.31;
    if(e==='wings')announce('Hold jump to rise. Release to dive.');
    if(e==='mount')announce('Jump over the spikes. Dash through the red seals.');
    if(e==='launch')announce('Dash into the sun.');
    if(e==='won')setMode('outro');
  });
  if(fast){startWipe=.34;setMode('play')}
  else setMode('opening');
  sound.play('start');
}
function pause(){
  if(mode==='play'){
    setMode('paused');sound.level(false);
  }else if(mode==='paused'){
    sound.unlock();sound.level(true);setMode('play');readyDelay=.39;
  }
}
function goHome(){
  sound.reset();setMode('title');run=null;fx.reset();
}
function mute(){
  muted=!muted;
  if(!muted)sound.unlock();
  sound.level(mode!=='paused');
  try{localStorage.setItem('sunthief.mute',muted?'yes':'no')}catch{}
  if(!muted)sound.play('note',0);
  syncButtons();
}
async function full(){
  try{
    if(isFull())await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
    else await (frame.requestFullscreen||frame.webkitRequestFullscreen).call(frame);
  }catch{
    canFull=false;syncButtons();
  }
}
function move(id,source){
  if(mode!=='play'||run.crash||readyDelay>.1)return;
  if(id==='jump'){down.add(source);run.jump()}
  else run.dashNow();
}
function release(source){
  down.delete(source);
  if(!down.size&&run)run.release();
}
const specs={
  start:['Play',47,188,133,33,()=>start()],
  again:['Play again',46,211,158,33,()=>start(true)],
  home:['Title screen',46,256,158,27,goHome],
  resume:['Resume',215,102,146,33,pause],
  restart:['Restart run',215,147,146,27,()=>start(true)],
  title:['Title screen',215,182,146,27,goHome],
  jump:['Jump or hold to fly',13,280,89,28],
  dash:['Dash',474,280,89,28],
  pause:['Pause',474,12,25,25,pause],
  sound:['Mute',506,12,25,25,mute],
  full:['Full screen',538,12,25,25,full]
};
function syncButtons(){
  const ids={title:['start'],opening:[],play:['jump','dash','pause'],paused:['resume','restart','title'],outro:[],win:['again','home']}[mode];
  if(mode!=='opening'&&mode!=='outro')ids.push('sound',...(canFull?['full']:[]));
  for(const [id,b] of Object.entries(buttons)){
    b.hidden=!ids.includes(id);
    let [label,x,y,w,h]=specs[id];
    if((id==='pause'||id==='sound')&&!canFull)x+=32;
    if(id==='full')label=isFull()?'Exit full screen':'Full screen';
    if(id==='sound')label=muted?'Enable sound':'Mute sound';
    if(isTouch&&(id==='jump'||id==='dash')){
      x=id==='jump'?11:W-79;y=H-78;w=68;h=68;
    }
    if(w===25){x-=3;y-=3;w+=6;h+=6}
    if(tall)[x,y,w,h]=portraitButton(id,x,y,w,h);
    b.setAttribute('aria-label',label);
    b.style.left=x/view.width*100+'%';b.style.top=y/view.height*100+'%';
    b.style.width=w/view.width*100+'%';b.style.height=h/view.height*100+'%';
  }
}
for(const [id,spec] of Object.entries(specs)){
  const b=document.createElement('button');
  b.type='button';b.id='btn-'+id;
  b.addEventListener('pointerenter',()=>{hover=id});
  b.addEventListener('pointerleave',()=>{if(hover===id)hover=''});
  b.addEventListener('focus',()=>{hover=id});
  b.addEventListener('blur',()=>{if(hover===id)hover=''});
  b.addEventListener('click',ev=>{
    ev.preventDefault();
    if(spec[5]){spec[5]();view.focus({preventScroll:true})}
    else if(ev.detail===0){move(id,'button');release('button')}
  });
  document.getElementById('buttons').append(b);buttons[id]=b;
}
game.addEventListener('pointerdown',ev=>{
  pointerMode=true;
  if(ev.pointerType==='touch'&&!isTouch){isTouch=true;syncButtons()}
  const action=ev.target.id;
  if(action!=='view'&&action!=='btn-jump'&&action!=='btn-dash')return;
  if(mode!=='play')return;
  ev.preventDefault();
  view.focus({preventScroll:true});
  const bounds=view.getBoundingClientRect();
  const px=(ev.clientX-bounds.left)*view.width/bounds.width;
  const py=(ev.clientY-bounds.top)*view.height/bounds.height;
  let isDash=action==='btn-dash'||ev.button===2||px>view.width*.5;
  const prompt=instructions(run);
  if(prompt&&ev.button!==2){
    const h=hintBounds(prompt);
    if(px>=h.x&&px<h.x+h.w&&py>=h.y&&py<h.y+h.h)isDash=prompt[0]==='dash';
  }
  move(isDash?'dash':'jump',ev.pointerId);
  try{game.setPointerCapture(ev.pointerId)}catch{}
});
game.addEventListener('pointermove',()=>{if(mode==='play')pointerMode=true});
for(const kind of ['pointerup','pointercancel','lostpointercapture'])game.addEventListener(kind,ev=>release(ev.pointerId));
game.addEventListener('contextmenu',ev=>ev.preventDefault());
const jumpKeys=['Space','ArrowUp','KeyW','KeyZ'],dashKeys=['KeyX','ShiftLeft','ShiftRight','ArrowRight','KeyD'];
window.addEventListener('keydown',ev=>{
  if(ev.metaKey||ev.ctrlKey||ev.altKey)return;
  const key=ev.code;
  if(ev.target.tagName==='BUTTON'&&(key==='Space'||key==='Enter'))return;
  if(![...jumpKeys,...dashKeys,'Escape','KeyM','KeyF','KeyP','Enter'].includes(key))return;
  ev.preventDefault();
  if(ev.repeat)return;
  pointerMode=false;
  if(key==='KeyM')mute();
  else if(key==='KeyF'&&canFull)full();
  else if(key==='KeyP'||key==='Escape')pause();
  else if((mode==='title'||mode==='win')&&(key==='Enter'||key==='Space'))start(mode==='win');
  else if(mode==='paused'&&(key==='Enter'||key==='Space'))pause();
  else if(mode==='play'&&(jumpKeys.includes(key)||dashKeys.includes(key))){
    if(isTouch){isTouch=false;syncButtons()}
    move(jumpKeys.includes(key)?'jump':'dash',key);
  }
});
window.addEventListener('keyup',ev=>release(ev.code));
window.addEventListener('blur',()=>{
  clearHands();
  if(mode==='play'&&!document.hasFocus())pause();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&mode==='play')pause();
  clearHands();previous=0;
});
document.addEventListener('fullscreenchange',syncButtons);
document.addEventListener('webkitfullscreenchange',syncButtons);

function brushWipe(f,close){
  const q=close?1-f:f;
  const x=round(lerp(-98,W+80,q));
  const l=close?W:0;
  poly('#ff922a',[l,0,x+75,0,x-20,H,l,H]);
  poly('#dc1c29',[l,0,x+60,0,x-27,H,l,H]);
  poly('#120e23',[l,0,x+37,0,x-50,H,l,H]);
  for(let i=0;i<36;i++){
    let y=chance(i*187)*H,v=x+30-y*.26;
    box(v+(close?1:-1)*chance(i)*100,y,40*chance(i+5),1+i%3,i%3?'#ff4e20':ink);
  }
}
const world=surface(W,H);
function playView(s,t){
  on(world,()=>stage(s,t));
  const shake=still||mode==='paused'?0:fx.shake;
  const sx=round((Math.random()-.5)*shake*2),sy=round((Math.random()-.5)*shake*2);
  const zoom=still?0:round(max(shake,fx.slam*8,s.form==='last'?8*smooth(14631,14875,s.x):0));
  c.drawImage(world,sx-zoom,sy-zoom,W+zoom*2,H+zoom*2);
  if(fx.flash>0&&!still)fade(fx.flash,()=>box(0,0,W,H,'#fff8ba'));
  playUI(s);
  if(s.crash)failure(s);
  if(startWipe>0)brushWipe(startWipe/.34,false);
  if(returnWipe>0)brushWipe(returnWipe/.31,false);
}
function paint(){
  if(tall){portraitScene();return}
  if(mode==='title'||mode==='opening'){
    const u=mode==='opening'?clamp(age/.7):0;
    titleScene(worldTime,u);
    fade(1-u*4,()=>titleUI(worldTime));
    if(u>.43)brushWipe(smooth(.43,.99,u),true);
  }else if(mode==='play'||mode==='paused'){
    playView(run,worldTime);
    if(mode==='paused')pauseScreen(worldTime);
  }else{
    const t=mode==='outro'?age:age+3.6;
    if(t<.28){
      playView(run,worldTime);fade(smooth(0,.27,t),()=>box(0,0,W,H,'#ffffcc'));
    }else dawnScene(t);
    if(mode==='win')fade(smooth(0,.5,age),()=>scoreScreen(run,t));
  }
}
function update(dt){
  if(mode==='paused')return;
  if(readyDelay>0){readyDelay=max(0,readyDelay-dt);return}
  age+=dt;
  worldTime+=dt*(mode==='play'?(run.crash?.25:run.focus):1);
  if(mode==='opening'&&age>=.7){
    startWipe=.34;
    setMode('play');
  }else if(mode==='play'){
    startWipe=max(0,startWipe-dt);
    returnWipe=max(0,returnWipe-dt);
    run.advance(dt);fx.update(dt,run);
  }else if(mode==='outro'&&age>=3.6)setMode('win');
}
const step=1/120;
let previous=0,accumulator=0;
function tick(now){
  const dt=previous?clamp((now-previous)/1000,0,.09):0;
  previous=now;accumulator+=dt;
  while(accumulator>=step){update(step);accumulator-=step}
  sound.update(run,mode,age);
  paint();
  requestAnimationFrame(tick);
}
window.addEventListener('resize',fitScreen);
document.addEventListener('fullscreenchange',fitScreen);
document.addEventListener('webkitfullscreenchange',fitScreen);
fitScreen();
display.imageSmoothingEnabled=false;
setMode('title');
paint();
requestAnimationFrame(tick);

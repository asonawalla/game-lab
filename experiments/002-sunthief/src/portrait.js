// Tall windows have their own composition. The simulation and its hitboxes
// stay identical. The middle of the frame is a moving crop of the same stage.
const PW=360;
let tall=false,ph=640,portraitTrim;
const titleTop=()=>max(121,round((ph-H)*.5+7));
const playTop=()=>round((ph-H)*.42);
const startY=()=>round(lerp(titleTop()+270,ph-78,.5));
const padY=()=>min(ph-63,round((playTop()+H+ph)*.5));
const padRadius=()=>round(clamp((ph-370)*.25,35,48));
function fitScreen(){
  const embed=document.body.classList.contains('inline')&&!isFull();
  const width=embed?frame.clientWidth:innerWidth;
  const height=innerHeight;
  tall=embed?width<500:width<height*.88;
  if(tall){
    ph=embed?528:clamp(round(PW*height/width),452,826);
    game.style.aspectRatio=PW+'/'+ph;
    game.style.width=embed?'100%':min(width,PW*height/ph)+'px';
  }else{
    game.style.removeProperty('width');
    game.style.removeProperty('aspect-ratio');
  }
  const w=tall?PW:W,h=tall?ph:H;
  if(view.width!==w||view.height!==h){
    view.width=w;view.height=h;display.imageSmoothingEnabled=false;
  }
  syncButtons();
}
function portraitButton(id,x,y,w,h){
  if(id==='start')return [92,startY(),176,36];
  if(id==='again')return [22,ph-69,151,36];
  if(id==='home')return [186,ph-65,151,28];
  if(id==='jump'||id==='dash'){
    const r=padRadius()+9;
    return [(id==='jump'?80:PW-80)-r,padY()-r,2*r,2*r];
  }
  if(id==='pause'||id==='full'||id==='sound')return [x+PW-W,y,w,h];
  return [x+(PW-W)/2,y+round((ph-H)/2),w,h];
}
function portraitSurround(top,sky){
  if(!portraitTrim)portraitTrim=art(PW,152,()=>{
    const rand=rng(534);
    bough(-38,114,1,53,986,2);
    bough(414,88,-1,64,754,2);
    for(let i=0;i<45;i++){
      const u=rand(0,PW),v=rand(0,145);
      px(u,v,i%2?'#ff965056':'#fbd8b78a');
    }
  });
  box(0,0,PW,ph,'#100d1d');
  box(0,0,PW,top+2,grad(0,0,0,top,'#100d1d',sky));
  blit(portraitTrim,0,0);
  at(PW,ph,-1,-1,0,()=>blit(portraitTrim,0,0));
  for(let j=0;j<28;j++) {
    const u=mod(chance(j*31)*PW-worldTime*8,PW);
    const v=mod(chance(j*97)*ph-worldTime*13,ph);
    if(v<top||v>top+H-64)fade(.5,()=>sparkle(u,v,1.5*sin(worldTime*2+j),tangerine));
  }
}
function portraitFade(y,sky,deep=56){
  box(0,y,PW,37,grad(0,y,0,y+37,sky,sky+'00'));
  box(0,y+H-deep,PW,deep+1,grad(0,y+H-deep,0,y+H,'#100d1d00','#100d1d'));
}
function portraitTitle(t){
  const y=titleTop(),button=startY(),u=mode==='opening'?clamp(age/.7):0;
  portraitSurround(y,'#612850');
  on(world,()=>titleScene(t,u));
  blit(world,-216,y);
  portraitFade(y,'#612850',67);
  fade(1-u*4,()=>{
    c.drawImage(logo,30,max(46,y-128),304,110);
    actionButton(92,button,176,'PLAY',hover==='start',t);
    const label=isTouch?'TAP LEFT TO JUMP    TAP RIGHT TO DASH':'SPACE    JUMP       X    DASH';
    letters(label,PW/2,button+54,cream,1,'center',2);
    cornerControls();
  });
  if(u>.43)at(0,0,PW/W,ph/H,0,()=>brushWipe(smooth(.43,.99,u),true));
}
function controlPad(id,state,info){
  const jump=id==='jump',x=jump?80:PW-80,y=padY(),r=padRadius();
  const cue=info&&(jump?info[0]!=='dash':info[0]==='dash');
  const pressed=jump?state.held:state.dash>0;
  const flying=state.form==='wing';
  const ready=jump?(flying||state.coyote>0||state.grounded):state.ready;
  const col=cue||pressed?'#ffce5d':'#b45836';
  if(cue)glow(x,y,r*1.48,'#ff772770');
  disk(x,y+3,r+2,'#080817');
  disk(x,y,r+1,'#56182e');
  disk(x,y,r,pressed?bone:col);
  disk(x,y,r-2,'#170e20');
  disk(x,y,r-5,grad(0,y-r+5,0,y+r-5,pressed?'#fe6d1a':cue?'#b32128':'#422034','#210f22'));
  fade(ready||pressed?1:.58,()=>{
    if(jump){
      path(bone,[x-13,y-4,x,y-15,x+13,y-4],4);
      path(tangerine,[x-10,y+1,x,y-7,x+10,y+1],2);
    }else for(let i=0;i<2;i++){
      const u=x-12+i*12;
      path(i?tangerine:bone,[u,y-18,u+10,y-9,u,y+1],4);
    }
    if(r>40)letters(jump?(flying?'RISE':'JUMP'):'DASH',x,y+10,paper,2,'center',2);
    else letters(jump?(flying?'RISE':'JUMP'):'DASH',x,y+9,paper,1,'center',2,1);
  });
}
function tallPlay(t){
  const s=run,top=playTop(),pal=daylight(s.x),a=floor(pal);
  const sky=mix(palettes[a].sky[0],palettes[a+1].sky[0],pal-a);
  portraitSurround(top,sky);
  if(top>115){
    const intensity=smooth(115,189,top);
    fade(.24*intensity,()=>tile(landscape(a).wind[1],-s.x*.035-t*2,top-84,PW));
    if(s.x>7130&&s.x<13800)fade(intensity*.5,()=>flock(t,mod(148-s.x*.1,583)-161,top-68,7));
  }
  on(world,()=>stage(s,t));
  const kick=still||mode==='paused'?0:fx.shake;
  const x=36+smooth(14420,14785,s.x)*58;
  blit(world,-x+(Math.random()-.5)*kick,top+(Math.random()-.5)*kick);
  portraitFade(top,sky,s.form==='wing'?30:55);
  if(fx.flash>0&&!still)fade(fx.flash,()=>box(0,0,PW,ph,'#fff8ba'));
  progress(s);
  if(s.crash){
    at((PW-W)/2,top,1,1,0,()=>failure(s));
  }else{
    const info=instructions(s);
    if(info)hintBox(info);
    if(s.form!=='last')controlPad('jump',s,info);
    controlPad('dash',s,info);
  }
  if(startWipe>0||returnWipe>0)at(0,0,PW/W,ph/H,0,()=>brushWipe(max(startWipe/.34,returnWipe/.31),false));
}
function portraitEnd(t) {
  if(t<.28){tallPlay(worldTime);fade(smooth(0,.27,t),()=>box(0,0,PW,ph,'#ffffcc'));return}
  const y=round((ph-H)*.44);
  portraitSurround(y,'#463051');
  on(world,()=>dawnScene(t));blit(world,-196,y);
  portraitFade(y,'#463051',81);
  if(t<1.3)fade(1-smooth(.13,1.28,t),()=>box(0,0,PW,ph,'#fff6b9'));
  if(mode!=='win')return;
  fade(smooth(0,.5,age),()=>{
    const top=max(47,y-103);
    letters('DAYBREAK',180,top+3,'#b2232b',3,'center',3,1);
    letters('DAYBREAK',180,top,paper,3,'center',3,1);
    letters(run.take.size===notes.length?'Every spark made it home.':'You brought back the sun.',180,top+36,cream,1,'center');
    const row=ph-119;
    slab(28,row-9,304,41);
    for(const [x,k,v] of [[83,'LIGHT',run.take.size+' / '+notes.length],[180,'TIME',clockText(run.elapsed)],[277,'FALLS',String(run.falls)]]){
      letters(k,x,row,gold,1,'center',2);letters(v,x,row+14,paper,1,'center',2);
    }
    actionButton(22,ph-69,151,'AGAIN',hover==='again',t);
    option(186,ph-65,'TITLE SCREEN','home',151);
    cornerControls();
  });
}
function portraitScene(){
  if(mode==='title'||mode==='opening')portraitTitle(worldTime);
  else if(mode==='play'||mode==='paused'){
    tallPlay(worldTime);
    if(mode==='paused')pauseScreen(worldTime);
  }else portraitEnd(mode==='win'?age+3.6:age);
}

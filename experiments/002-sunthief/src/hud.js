function miniButton(x,id){
  const y=12,hot=hover===id,col=hot?'#fffbd7':'#fff1c4';
  chamfer(x,y+1,25,25,4,'#2810257a');
  chamfer(x,y,25,25,4,hot?'#ffb03a':'#f9b65e94');
  chamfer(x+1,y+1,23,23,3,hot?'#942130':'#161024ef');
  at(x+12,y+12,1,1,0,()=>{
    if(id==='sound'){
      poly(col,[-8,-2,-5,-2,-1,-6,-1,7,-5,3,-8,3]);
      if(muted){line(2,-3,7,3,col,2);line(2,3,7,-3,col,2)}
      else {
        path(col,[2,-3,4,-1,4,2,2,4],2);
        path(col,[5,-5,7,-3,8,0,7,4,5,6]);
      }
    }else if(id==='full'){
      for(const a of [1,-1])for(const b of [1,-1]){
        const outside=isFull()?2:6,inside=isFull()?6:2;
        path(col,[a*outside,b*inside,a*outside,b*outside,a*inside,b*outside],2);
      }
    }else if(id==='pause'){
      box(-5,-5,4,11,col);box(2,-5,4,11,col);
    }
  });
}
function cornerControls(active=false){
  const right=view.width-38;
  if(canFull)miniButton(right,'full');
  miniButton(canFull?right-32:right,'sound');
  if(active)miniButton(canFull?right-64:right-32,'pause');
}
function titleUI(t) {
  c.drawImage(logo,31,80,265,96);
  actionButton(47,188,133,'PLAY',hover==='start',t);
  let x=47,y=248;
  if(isTouch){
    letters('TAP LEFT TO JUMP',x,y,paper,1,'left',2);
    letters('TAP RIGHT TO DASH',x,y+14,paper,1,'left',2);
  }else{
    x+=keycap(x,y,'SPACE')+7;
    letters('JUMP',x,y+4,paper,1,'left',2);x+=48;
    x+=keycap(x,y,'X')+7;letters('DASH',x,y+4,paper,1,'left',2);
  }
  cornerControls();
}
function slab(x,y,w,h,hot=false){
  chamfer(x,y+1,w,h,4,'#100b1b68');
  chamfer(x,y,w,h,4,hot?'#ffc054':'#e794564e');
  chamfer(x+1,y+1,w-2,h-2,3,hot?'#69182df5':'#120e21ef');
}
function progress(s){
  const x=14,y=12;
  slab(x,y,88,25);
  blit(lightArt,x-8,y-11);
  if(fx.pick>0)glow(x+14,y+12,13*fx.pick+4,'#fff98d8a');
  letters(String(s.take.size).padStart(2,'0'),x+27,y+6,fx.pick>.45?'#fff496':paper,2,'left',1);
  letters('/'+notes.length,x+82,y+10,'#ffc769',1,'right');
  c.save();
  if(tall)c.translate(-108,31);
  const a=195,b=381,k=round(lerp(a,b,clamp(s.x/BOUNDS.sun)));
  box(a,23,b-a,4,'#1d1028b8');box(a,24,k-a,2,'#ffc44a');
  for(const d of [0,BOUNDS.bell,BOUNDS.flight,BOUNDS.land,BOUNDS.sun]){
    const u=round(lerp(a,b,d/BOUNDS.sun));
    poly('#27132a',[u,20,u+5,25,u,30,u-5,25]);disk(u,25,2,s.x>=d?gold:'#9a5d55');
  }
  glow(k,25,13,'#ff9a295c');disk(k,25,3,'#f4911d');sparkle(k,25,5,'#fffab2');
  if(fx.save>0)fade(fx.save,()=>sparkle(k,25,13-fx.save*5,bone));
  c.restore();
  cornerControls(true);
}
function instructions(s){
  const {x,type}=s.target,d=x-s.x;
  if(s.crash)return;
  if(s.form==='last')return ['dash','Into the sun'];
  if(s.form==='wing'){
    if(d<146&&type==='dash'&&!s.dash&&!s.afterDash)return ['dash','Break the seal'];
    if(s.x<8350||(s.failedAt===x&&d<340))return s.held?['fly','Release to dive','Hold to rise']:['fly','Hold to rise','Release to dive'];
  }
  if(s.form!=='run'||s.dash)return;
  const missed=abs(x-s.failedAt)<30;
  for(const h of HOPS){
    if(h.long&&s.x>h.x-72&&s.x<h.r.a-47){
      if(s.grounded)return ['jump','Jump, then dash'];
      if(!s.spent&&s.vy> -215)return ['dash','Air dash'];
    }
  }
  if(type==='dash'&&d<146&&!s.afterDash&&(x<1200||missed))return ['dash','Break the seal'];
  if(!s.grounded&&s.coyote<=0)return;
  if(type==='jump'&&d<(x===460?66:46)&&(x<600||missed))return ['jump','Jump the gap'];
  if(type==='horn'&&d<(x===11655?110:98)&&(x===11655||missed))return ['jump','Clear the spikes'];
}
function hintBounds(info){
  const [kind,str,sub]=info;
  const key=isTouch?(kind==='dash'?'RIGHT':'LEFT'):(kind==='dash'?'X':'SPACE');
  const kw=max(17,measure(key)+10),w=kw+34+measure(str);
  const x=round((view.width-w)/2),y=(tall?min(playTop()+H+11,padY()-padRadius()-42):H-59)-(sub?10:0);
  return {key,kw,x,y,w,h:sub?43:30};
}
function hintBox(info){
  const [,str,sub]=info;
  const {key,kw,x,y,w,h}=hintBounds(info);
  slab(x,y,w,h);
  keycap(x+12,y+8,key);
  letters(str,x+kw+21,y+12,cream);
  if(sub)letters(sub,x+w/2,y+28,'#ffd265',1,'center');
}
function actionControl(id,lit,down,s){
  const jump=id==='jump';
  const x=jump?13:W-102,y=H-44;
  const flight=s.form==='wing';
  const usable=jump?(flight||s.coyote>0||s.grounded):s.ready;
  const color=down?'#ff841d':lit?'#ffe16a':cream;
  const label=jump?(flight?'RISE':'JUMP'):'DASH';
  if(isTouch){
    const u=jump?45:W-45,v=H-44;
    fade(usable||lit?.95:.64,()=>{
      disk(u,v,28,lit?gold:'#fde1abcb');disk(u,v,26,down?'#c42e27e8':'#180f26db');
      if(jump)path(color,[u-9,v,u,v-11,u+9,v],3);
      else for(let i=-1;i<1;i++)path(color,[u+9*i,v-12,u+7+9*i,v-5,u+9*i,v+1],3);
      letters(label,u,v+7,paper,1,'center');
    });
  }else{
    fade(lit||hover===id||down?.99:.84,()=>{
      slab(x,y,89,28,lit||down);
      if(jump){
        keycap(x+7,y+7,'SPACE');letters(label,x+56,y+11,color);
      }else{
        for(let i=0;i<2;i++)path(color,[x+8+i*5,y+10,x+12+i*5,y+14,x+8+i*5,y+18],2);
        letters(label,x+25,y+11,color);keycap(x+64,y+7,'X');
      }
      if(!jump&&!s.ready){
        box(x+6,y+24,76,2,'#461231');
        box(x+6,y+24,76*clamp(1-s.recharge/.61),2,gold);
      }
    });
  }
}
function playUI(s){
  progress(s);
  if(s.crash||s.form==='light')return;
  const info=instructions(s);
  if(info)hintBox(info);
  if(!isTouch&&(info||!pointerMode))return;
  if(s.form!=='last')actionControl('jump',info&&info[0]!=='dash',s.held,s);
  actionControl('dash',info&&info[0]==='dash',s.dash>0,s);
}
function failure(s){
  const label={gap:'Jump near the edge',wide:'Jump, then dash in the air',seal:'Dash through red seals',flight:'Hold to rise. Release to dive.',thorn:'Jump over spikes'}[s.crash];
  const u=s.crashTime;
  fade(smooth(0,.18,u),()=>{
    const w=measure(label)+34;
    slab((W-w)/2,134,w,30);letters(label,W/2,146,cream,1,'center');
  });
  if(u>.57){
    const x=W+100-(W+200)*smooth(.57,.94,u);
    poly('#e62d20',[x,0,x-88,H,W,H,W,0]);
    poly(ink,[x+26,0,x-74,H,W,H,W,0]);
  }
}
function option(x,y,label,id,w=145){
  const hot=hover===id;
  slab(x,y,w,27,hot);letters(label,x+w/2,y+10,hot?bone:cream,1,'center',2);
}
function pauseScreen(t){
  box(0,0,view.width,view.height,'#0e091bcb');
  c.save();
  if(tall)c.translate((PW-W)/2,round((ph-H)/2));
  letters('PAUSED',288,57,'#7f1c2b',3,'center',3,1);
  letters('PAUSED',288,54,cream,3,'center',3,1);
  sparkle(214,64,5,gold);sparkle(360,64,5,gold);
  actionButton(215,102,146,'RESUME',hover==='resume',t);
  option(215,147,'RESTART RUN','restart',146);
  option(215,182,'TITLE SCREEN','title',146);
  letters(isTouch?'Left to jump or fly    Right to dash':'SPACE   Jump or hold to fly     X   Dash',W/2,238,cream,1,'center');
  letters('Collect the light. Escape through the sun gate.',W/2,258,'#ffcb74',1,'center');
  c.restore();
  cornerControls();
}

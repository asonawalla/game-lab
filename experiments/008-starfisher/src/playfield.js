function diagram(x,y,which,fill,t,k=1,night=false){
  const p=waters[which].sky, limit=fill*(p.length-1);
  for(let i=1;i<p.length;i++){
    const [u,v]=p[i-1],[a,b]=p[i];
    opacity(night?.9:.53,()=>line(x+k*u,y+k*v,x+k*a,y+k*b,limit>=i?gold:ink));
    if(limit>i-1)opacity(.85,()=>line(x+k*u,y+k*v,x+k*mix(u,a,min(1,limit-i+1)),y+k*mix(v,b,min(1,limit-i+1)),gold));
  }
  for(let i=p.length-1;i>=0;i--){
    const px=x+k*p[i][0],py=y+k*p[i][1];
    if(limit>=i&&fill>0){
      if(fill>=1)glow(px,py,7,gold,.32);
      shine(px,py,2+round(.6*sin(t*3+i)),white,gold);
    }else{
      disc(px,py,1,ink);dot(px,py,'#c9b8ee');
    }
  }
}
function swarm(t){
  const g=game;
  for(const p of g.rings){
    glow(p.x,p.y,19,'#5dfcff',.32);
    ring(p.x,p.y,11,'#41ffc7');ring(p.x,p.y,9,'#34acc9');
    for(let i=0;i<6;i++){
      const a=i*TAU/6+t*1.6;
      const x=p.x+11*cos(a),y=p.y+11*sin(a);
      rect(x-1,y-1,3,3,i%2?mint:parchment);
      if(!i)shine(x,y,2,white,mint);
    }
    pict('next',p.x-2,p.y,mint);pict('next',p.x+3,p.y,mint);
  }
  for(const j of g.jellies){
    const x=round(j.x),y=round(j.y);
    opacity(j.rest>0?.36:1,()=>{
      glow(x,y,19,'#ff4683',.43);
      for(let i=-2;i<=2;i++){
        const a=x+i*4;
        for(let k=3;k<16-abs(i)*2;k++)rect(a+sin(k*.77+t*4+i)*1.6,y+k,i%2?2:1,1,k%3?'#ff649f':'#ffaeac');
      }
      disc(x,y,11,'#601647',9);disc(x,y,10,'#ff3884',8);disc(x,y-2,9,'#fb599a',6);
      rect(x-5,y-7,8,2,'#ffacca');rect(x-8,y-5,4,2,'#ffd2ce');
      rect(x-11,y+3,23,2,'#a41d6b');rect(x-10,y+3,21,1,'#ffb2b3');
      line(x-5,y-2,x-3,y,ink,2);line(x+4,y-2,x+2,y,ink,2);
      for(let i=-2;i<=2;i++)disc(x+4*i,y+5,2,rose,1);
      if(j.rest<=0)for(let a=-1;a<=1;a+=2){
        const z=x+a*14, z1=y-3+sin(t*5)*2;
        path([z+a,z1-3,z-a,z1,z+a,z1,z-a,z1+3],gold);
      }
    });
  }
  for(const f of g.fish){
    if(f.x< -23||f.x>W+23)continue;
    if(f.alive) {
      if(f.id>=12||f.id===3){
        const a=sin(f.phase+3*t);
        glow(f.x,f.y,f.id>=12?29:20,gold,.31+.08*a);
        shine(f.x+13*f.dir,f.y-9,max(1,round(2+a)),white,gold);
        if(f.id>=12)shine(f.x-16*f.dir,f.y+6,2,white,parchment);
      }
      const wiggle=g.sailing?0:sin(t+f.phase)*1.5;
      fishPic(f.id,f.x,f.y+wiggle,f.dir,t+f.phase,f.turn>0&&!f.special?.86:1);
      if(g.control==='track'&&f===g.tracked){
        ring(f.x,f.y,round(14*fishInfo[f.id][5]),gold,round(11*fishInfo[f.id][5]));
        shine(f.x,f.y-13*fishInfo[f.id][5],2,white,gold);
      }
    }else if(f.fade>0)opacity(f.fade*1.25,()=>fishPic(f.id,f.x,f.y,f.dir,2*t+f.phase,.7));
  }
  for(const p of g.pickups){
    const x=round(p.x),y=round(p.y);
    const c=p.kind==='pearl'?mint:gold;
    glow(x,y,16,c,.49);
    disc(x,y,9,ink);disc(x,y,8,'#34589c');ring(x,y,8,c);
    if(p.kind==='pearl'){
      disc(x,y,5,'#7bdbe5');disc(x-1,y-1,4,'#b0fef6');disc(x-2,y-2,2,white);
    }else{
      poly([x-1,y-6,x+4,y-6,x+1,y-1,x+4,y-1,x-3,y+7,x-1,y+1,x-4,y+1],gold);
      line(x-1,y-5,x-3,y,white);
    }
    shine(x+6*cos(2*t),y+6*sin(2*t),2,white,c);
    if(p.t>14)ring(x,y,10,orange);
  }
}
function guide(t,route,faint=false,final=false){
  const {segments,x,y}=route;
  if(final){
    const d=hypot(mid-x,field.y-y);
    opacity(.7,()=>{
      for(let i=2;i<d;i+=5){
        const a=mix(x,mid,i/d),b=mix(y,field.y,i/d);
        rect(a,b,1,2,mint);
      }
      if(d>40){
        const u=(mid-x)/d,v=(field.y-y)/d,ax=x+.6*d*u,ay=y+.6*d*v;
        for(const j of [-1,1])line(ax,ay,ax-u*3+v*j*2,ay-v*3-u*j*2,mint);
      }
    });
  }
  const phase=(t*15)%8, c=faint?'#9dfde5':'#fff2ac';
  let prev=0;
  for(const p of segments){
    for(let i=phase+prev;i<p.len;i+=8){
      const k=i/p.len,u=mix(p.x,p.X,k),v=mix(p.y,p.Y,k);
      if(i+p.start<7)continue;
      if(!faint)rect(u,v+1,2,2,'#2c4679');
      rect(u,v,faint?1:2,faint?1:2,c);
    }
    prev=(8-(p.start+p.len)%8)%8;
    if(p!==segments[segments.length-1])shine(p.X,p.Y,2,white,mint);
  }
  ring(x,y,4,c);dot(x,y,c);
  if(!faint) {
    const p=segments[0],l=p.len||1;
    if(l<18)return;
    const u=(p.X-p.x)/l,v=(p.Y-p.y)/l,ax=p.x+17*u,ay=p.y+17*v;
    for(const j of [-1,1])line(ax,ay,ax-u*4+v*j*3,ay-v*4-u*j*3,gold,2);
  }
}
function lineAndLure(t){
  const g=game, {x,y}=g;
  const a=rodAt.x, b=rodAt.y;
  const k=clamp(abs(x-a)*.084+5,0,18);
  const positions=[a,b,mix(a,x,.25),mix(b,y,.25)+k*.75,mix(a,x,.5),mix(b,y,.5)+k,
    mix(a,x,.75),mix(b,y,.75)+k*.75,x,y];
  opacity(.64,()=>path(positions,g.phase==='reel'?mint:parchment));
  if(g.phase==='aim'&&!modal){
    guide(t,plot(x,y,getAngle()),false,g.skip===g.maxSkips-1);
  }else if(g.queued&&g.shot){
    const {x:a,y:b}=nextOrigin(),q=g.queued;
    const angle=q.track?getAngle(a,b):q.angle??atan2(q.y-b,q.x-a);
    guide(t,plot(a,b,angle),true,g.phase==='flight'&&g.skip===g.maxSkips-1);
  }
  const trail=g.trails;
  if(g.shot&&trail.length){
    for(let i=0;i<trail.length;i++){
      const p=trail[i];
      opacity((i+1)*.7/trail.length,()=>disc(p.x,p.y,1+2*i/trail.length,g.phase==='reel'?mint:gold));
    }
  }
  glow(x,y,16+2*sin(t*4),gold,.66);
  if(g.phase==='aim'){
    const radius=g.perks.has('wide')?12:9;
    opacity(.45+.15*cos(t*3),()=>ring(x,y,radius,g.perks.has('wide')?mint:parchment));
  }
  blit(starImage,x-6,y-6,false,13/9);
  rect(x-2,y-1,3,2,'#fffbd2');
  if(g.hit>.08)shine(x+4,y-3,3,white,gold);
}
function particles(){
  const g=game;
  for(const p of g.sparks){
    alpha(min(1,p.life*5));if(p.life>.37)shine(p.x,p.y,1,white,p.c);else rect(p.x,p.y,2,2,p.c);
  }
  alpha(1);
  for(const p of g.toasts){
    if(p.type==='zap')opacity(p.life*3,()=>path([p.x,p.y,mix(p.x,p.X,.5),mix(p.y,p.Y,.5)-5,p.X,p.Y],gold,2));
    if(p.type==='ring')opacity(p.life*2,()=>ring(p.x,p.y,calm?p.r:p.r*(.2+.8*ease(1-p.life/.43)),p.c));
    if(p.type==='label'){
      const k=widthOf(p.text)*.5+3, x=clamp(p.x,k,W-k),y=p.y-(calm?0:15*(1-(p.life/p.max)**2));
      opacity(min(1,p.life*4),()=>{
        if(p.max>1)box(x-k-2,y-2,2*k+4,12,'#20183ee8',2);
        label(p.text,x,y,p.c,1,'center',ink);
      });
    }
  }
}
function drawHUD(t,active){
  const g=game,area=here(),count=g.counts[g.zone],done=count>=area.goal;
  const small=W<340,glowing=count>=2*area.goal;
  const w=small?102:114,x=5;
  box(x,5,w,27,ink,3);box(x+1,6,w-2,25,'#262147',2);
  label(done&&!glowing?'Gold goal':area.name,x+6,9,glowing?gold:parchment,1,'left',ink);
  if(done) {
    const px=x+w-13;
    if(g.crowns&(1<<g.zone)){
      poly([px-6,8,px-2,11,px,8,px+2,11,px+6,8,px+5,14,px-5,14],gold);
      rect(px-5,14,11,1,orange);dot(px,11,rose);
    }else shine(px,12,2,white,mint);
  }
  const target=done?area.goal*2:area.goal;
  star(x+11,23);label(glowing?count+' lit':count+'/'+target,x+19,19,done&&!glowing?mint:gold);
  const len=w-70;
  box(x+65,20,len,6,ink,1);
  rect(x+66,21,round((len-2)*min(1,count/target)),4,done&&!glowing?mint:gold);
  if(count>0)rect(x+66,21,round((len-2)*min(1,count/target)),1,parchment);
  const left=TOTAL-LEG*g.zone-g.legTime;
  const clockX=round(max(w+37,mid));
  const close=LEG-g.legTime<=15;
  box(clockX-29,5,58,19,ink,3);box(clockX-28,6,56,17,'#262147',2);
  ring(clockX-18,13,4,close?orange:parchment);path([clockX-18,10,clockX-18,13,clockX-16,14],gold);
  label(clockText(left),clockX+5,10,close?orange:white,1,'center');
  for(let i=0;i<5;i++){
    const a=clockX-24+i*10;
    rect(a,20,8,1,i<g.zone?rim:i>g.zone?'#7772a1':gold);
    if(i===g.zone)rect(a,20,round(8*g.legTime/LEG),1,rim);
  }
  if(active){
    square('log',W-55,5,'book','Open the catch log',()=>openModal('log'));
    square('pause',W-28,5,'pause','Pause game',()=>openModal('pause'));
    if(!small)soundButton(W-82,5);
  }
  // The cloth strip below the seabed is reserved for time-sensitive cues.
  rect(0,ground,W,17,ink);rect(0,ground,W,1,'#4c4972');
  label(g.phase==='reel'?'REEL':'SKIP',6,ground+5,g.phase==='reel'?mint:parchment);
  for(let i=0;i<g.maxSkips;i++){
    const x=37+i*11;
    if(g.successes&(1<<i)){disc(x,ground+8,4,mint);path([x-2,ground+8,x-1,ground+9,x+2,ground+6],ink)}
    else if(i<g.skip){disc(x,ground+8,3,'#574975');dot(x,ground+8,ink)}
    else star(x,ground+9);
  }
  const live=g.chain>0;
  if(live){
    const text=g.chain+' fish';
    label(text,W-9,ground+5,g.chain>=4?gold:parchment,1,'right');
    const x=W-17-widthOf(text);
    rect(x+3,ground+6,1,5,rim);
    label('+'+g.haul,x,ground+5,mint,1,'right');
  }
  let hint='', color=parchment;
  const touch=pointerType==='touch',keys=g.control==='keys'||g.control==='track';
  if(g.closing)hint='Heading in...';
  else if(g.hintTime>0){hint=g.hint;color=g.hintColor}
  else if(g.phase==='reel'){hint='Reeling in!';color=mint}
  else if(g.queued)hint='Next shot lined up';
  else if(close)hint=ceil(LEG-g.legTime)+'s until '+(g.zone===4?'dawn':'the next stop');
  else if(g.phase==='flight') hint=g.skip<g.maxSkips?'Aim your next skip':'Reeling back next';
  else if(g.skip===g.maxSkips-1){hint=small?'Last skip':'Last skip · Mint line reels back';color=mint}
  else if(keys)hint=g.control==='track'?'Up / Down picks a fish · Space casts':'Left / Right to aim · Space to cast';
  else if(g.skip)hint=touch?'Tap to skip again':'Click to skip again';
  else if(touch)hint='Drag to aim · Release to cast';
  else hint='Aim at fish · Click to cast';
  const L=g.maxSkips*11+36,R=W-(live?74:5);
  if(widthOf(hint)>R-L){
    if(g.hintTime>0){
      const w=widthOf(hint);
      box(mid-w/2-6,ground-16,w+12,13,ink,3);
      label(hint,mid,ground-13,color,1,'center');
    }
    hint=g.phase==='aim'?(g.skip?'Aim again':'Aim & cast'):'';
  }
  label(hint,clamp(mid,L+widthOf(hint)/2,R-widthOf(hint)/2),ground+5,color,1,'center');
  if(!g.sailing){
    const text=[
      'My stars fell in the sea!|Cast through fish to light a path home.|Aim 3 times, then it reels itself in.',
      'Pink jellies stop a skip early.|The way back is always safe.',
      'Go through a ring to pop out|of its twin. Follow the dots.',
      'Hit a lightning bolt to catch|four fish in a flash.',
      'Almost there! I can see the boat.|One more trail of stars, please.'
    ][g.zone];
    const x=compact?mid:round(W*.26);
    const h=g.zone===0?43:32;
    const y=ground-h-11;
    const maxLine=max(...text.split('|').map(s=>widthOf(s)));
    const w=maxLine+56, xx=max(x,w/2+8);
    const fading=g.control==='pointer'&&abs(g.aimX-xx)<w/2&&g.aimY>y-5;
    opacity(fading?.28:1,()=>{
      panel(round(xx-w/2),y,w,h,'#23204a','#7c77ac');
      radio(xx-w/2+19,y+h*.55,t);
      lines(text,xx+18,y+7,parchment,11);
    });
  }
  if(g.glitter>0){
    const s=glowing?'Golden sky!':here().light+' lit!', w=widthOf(s);
    opacity(min(1,g.glitter*2),()=>{
      box(mid-w/2-8,water+14,w+16,17,ink,3);label(s,mid,water+19,gold,1,'center');
      for(let i=0;i<4;i++)shine(mid+(i<2?-1:1)*(w/2+11+i%2*6),water+17+10*(i%2),max(1,round(2+sin(t*6+i))),white,gold);
    });
  }
}
function drawPlay(t,active){
  const g=game;
  drawSky(t);drawReef(t);
  const anchor=compact?mid+6:mid+12;
  const bscale=clamp((water-30)/60,.76,min(1.05,(mid-3)/125));
  const pos=mid-125*bscale;
  diagram(anchor,round(water*.42),g.zone,g.counts[g.zone]/here().goal,t,compact?.85:1.1);
  boat(pos,water+2,bscale,t,g.lash>0?'cast':g.smile>0?'happy':'idle');
  swarm(t);lineAndLure(t);particles();drawHUD(t,active);
}

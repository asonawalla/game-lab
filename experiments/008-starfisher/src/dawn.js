// A visitor at daybreak. Small hand-tuned curves are sampled in the same
// integer grid as the boat and fish.
function curve(p){
  const a=p.slice(0,2);
  for(let i=2;i<p.length;i+=6){
    const x=a[a.length-2],y=a[a.length-1];
    for(let j=1;j<=16;j++){
      const t=j/16,q=1-t;
      a.push(round(q**3*x+3*t*q*q*p[i]+3*t*t*q*p[i+2]+t**3*p[i+4]),
             round(q**3*y+3*t*q*q*p[i+1]+3*t*t*q*p[i+3]+t**3*p[i+5]));
    }
  }
  return a;
}
function shape(p,c,stroke){
  const a=curve(p);
  poly(a,c);if(stroke)path(a,stroke);
}
let whaleFrames;
function makeWhale(frame){
  const dy=[-4,-2,1,4,1,-2][frame],navy='#171943',blue='#323683';
  return tile(246,112,()=>{
    const hide=gradient(18,92,['#4143a0','#397bc0','#54cfd8']);
    const underside=gradient(57,95,['#ffedce','#acdbed','#88aee1']);
    shape([133,63,147,84,169,94,177,102,145,110,115,90,107,74],blue,navy);
    shape([97,40,94,33,78,30,76,25,89,23,110,24,119,35],blue,navy);
    path([78,25,91,24,103,27],'#7272ce');
    // Tail flukes, far fin and head.
    const outline=[52,52+dy,40,42+dy,14,48+dy,2,15+dy,23,22+dy,31,13+dy,44,29+dy,
      45,12+dy,52,13+dy,66,5+dy,69,19+dy,61,26+dy,59,36+dy,
      96,60,117,13,178,12,215,11,240,24,242,52,244,79,208,92,162,93,
      107,93,87,60,52,52+dy];
    shape(outline,hide,navy);
    path(curve([5,18+dy,21,24+dy,33,16+dy,44,32+dy,47,20+dy,53,12+dy,64,8+dy]),'#8c97f6');
    shape([13,24+dy,19,34+dy,35,32+dy,43,43+dy,37,30+dy,22,24+dy,13,24+dy],'#6f78d8');
    path(curve([62,36+dy,98,57,120,14,178,13,207,12,230,21,238,39]),'#979afe',2);
    path(curve([62,38+dy,98,62,122,16,178,15,207,14,228,23,236,39]),'#6487ea');
    shape([51,48+dy,74,49,85,60,126,58,151,57,160,68,197,66,225,65,227,55,241,54,
      239,83,198,91,163,91,108,91,87,58,51,51+dy],underside);
    for(let j=0;j<6;j++){
      const x=163+j*12;
      path(curve([x,69-round(j*j*.24),x-3,73,x-9,83,x-22,88-round(max(0,j-3)*1.3)]),'#799dd0');
    }
    path(curve([190,65,221,70,224,55,241,54]),navy,2);
    path(curve([206,69,224,68,229,58,239,57]),'#fffad6');
    line(210,60,215,64,navy,2);
    // Spangled back and a trail of small constellations.
    const r=seeded(651);
    for(let i=0;i<134;i++){
      const x=round(69+150*r()),y=round(18+39*r());
      if(y<20+max(0,(153-x)*.35)+max(0,(x-190)*.32)||hypot(x-193,y-46)<16)continue;
      dot(x,y,pickStar(r));
    }
    function pickStar(r){return ['#4dbbe0','#aeddfb','#778ff0','#ffe6ae'][floor(r()*4)]}
    const spots=[85,49,107,45,124,37,144,42,157,28,173,35];
    path(spots,'#6fb9e4');
    for(let j=0;j<spots.length;j+=2)shine(spots[j],spots[j+1],j%3?2:3,parchment,gold);
    for(const [x,y,k] of [[36,31+dy,2],[51,37+dy,1],[111,55,1],[208,27,2],[227,41,1],[182,24,1]])shine(x,y,k);
    // The near flipper.
    shape([148,57,141,74,132,102+dy,86,103+dy,88,92+dy,105,87,115,69,129,58,141,56,148,57],
      gradient(55,106,['#3588c7','#4753ad','#766cc2']),navy);
    path(curve([90,101+dy,122,102+dy,140,77,145,59]),'#8bdcf0',2);
    path(curve([115,69,122,59,146,53,147,57]),'#47a2cc',2);
    shine(117,84,3,white,'#93f2e5');shine(127,69,1);shine(105,92,1);
    disc(181,56,9,'#a075b0',3);rect(174,55,14,2,'#ef92ae');
    disc(191,45,8,navy,9);disc(192,46,7,'#0c153c',8);
    disc(194,42,3,white);disc(189,48,1,'#88e1ff');rect(189,51,5,1,'#4371bf');
    path([182,33,186,31,191,31],navy);
    rect(212,48,3,2,'#75cfe6');dot(218,48,parchment);
    disc(166,16,5,navy,1);
  });
}
function skyFriend(x,y,k,t,boatScale=1){
  if(!whaleFrames)whaleFrames=Array.from({length:6},(_,i)=>makeWhale(i));
  blit(whaleFrames[floor(t*3)%6],x,y,false,k);
  if(t%5.51<.21&&t!==0){
    disc(x+191*k,y+45*k,9*k,'#397bc0',10*k);
    path([x+184*k,y+46*k,x+191*k,y+44*k,x+198*k,y+46*k],ink,2);
  }
  boat(x+130*k,y+17*k,.81*k*boatScale,t,'happy');
  const a=round(x+236*k),b=round(y+37*k+3*sin(2*t));
  path([rodAt.x,rodAt.y,a-5,b-19,a,b],parchment);
  glow(a,b,13,gold,.7);star(a+1,b+1,1.1);
}
function drawFinalScene(t,sec,postcard=false){
  const reveal=calm?1:ease((sec-2.1)/4);
  const flight=calm?1:ease((sec-4.5)/3);
  const k=min((W-16)/246, (H-104)/155,1.64);
  const x=round(mid-123*k+sin(t*.85)*3*flight);
  const finishY=max(39*k, (H-85)*.55-54*k);
  const y=round(mix(water+3-17*k,finishY+sin(t*1.9)*3,reveal));
  drawSky(t);drawLake(t);
  for(let i=0;i<5;i++){
    if(game.counts[i]<waters[i].goal)continue;
    const size=min(1,W/420);
    const openSpace=finishY>85;
    const positions=openSpace?[.10,.30,.5,.70,.90]:[.085,.246,.408,.82,.923];
    const u=round(positions[i]*W-22*size);
    const top=openSpace?round(finishY*.28):8;
    opacity(.9,()=>diagram(u,top+(i%2)*11,i,1,t,size));
  }
  ctx.save();ctx.beginPath();ctx.rect(0,0,W,water+3);ctx.clip();
  if(reveal>0)skyFriend(x,y,k,t);
  else boat(x+130*k,water+3,.81*k,t,'idle');
  ctx.restore();
  if(reveal<1){
    for(let j=0;j<45;j++){
      const u=j*1.743, a=abs(sin(u+2*t)),x0=round(mid+cos(u)*(62+a*47)*k);
      disc(x0,water+2-round(a*33*sin(reveal*PI)),1+round(3*a),j%2?parchment:mint,2);
    }
  }
  for(let j=0;j<10;j++){
    const angle=j*2.17+t*.38;
    const a=cos(angle),b=sin(angle);
    const xx=x+k*(123+166*a),yy=y+k*(55+60*b);
    if(flight<=0||yy<14||yy>water-8)continue;
    opacity(flight*.99,()=>fishPic([3,6,2,7,10][j%5],xx,yy,b>0?-1:1,t+j,.78*k));
  }
  if(flight>.5&&game.crowns){
    let j=0;
    for(let i=0;i<5;i++)if(game.crowns&(1<<i)){
      fishPic(12+i,x+(10+27*j)*k,y+(72+6*sin(t*2+j))*k,1,t+j,.7*k);j++;
    }
  }
  if(!postcard&&sec<12.5){
    const line=sec<2.8?'Hello?':sec<6?'There you are!':sec<9?'Thanks for the lights.':'My turn to take you fishing.';
    const w=widthOf(line)+26,a=mid-w/2,b=water+round((H-water)*.32);
    panel(a,b,w,24);label(line,mid,b+8,parchment,1,'center');
    caption(line);
  }
}
function drawEnding(t,active){
  drawFinalScene(t,endTime);
  if(endTime<12.5){
    if(active)button('skip',W-57,H-27,49,19,'Skip',()=>{endTime=13});
    return;
  }
  const g=game,stars=totalStars(),lit=restored();
  const w=min(W-12,344),x=mid-w/2,y=H-88;
  panel(x,y,w,80,'#201d43','#b17693');
  star(mid-widthOf(stars+' stars',2)/2-3,y+15,1.25);
  label(stars+' stars',mid+8,y+8,gold,2,'center',ink);
  const summary=lit+'/5 constellations   ·   Best cast '+g.best+' fish';
  label(summary,mid,y+29,parchment,1,'center');
  const line=gilded()+' gold   ·   '+bitCount(g.crowns)+' crowned   ·   '+(g.record?'New best!':'Best '+archive.best);
  label(line,mid,y+40,mint,1,'center');
  if(active){
    const spacing=compact?3:5;
    const row=compact?[66,57,65,25]:[86,75,78,28];
    let a=mid-round((row.reduce((u,v)=>u+v,0)+3*spacing)/2);
    button('postcard',a,y+53,row[0],21,'Postcard',savePostcard,'sun',1,compact?null:'save','Save a postcard as PNG');
    a+=row[0]+spacing;
    button('endLog',a,y+53,row[1],21,'Catch log',()=>openModal('log'));
    a+=row[1]+spacing;
    button('again',a,y+53,row[2],21,'Play again',startGame);
    a+=row[2]+spacing;
    square('home',a,y+53,'back','Title screen',home,21);
  }
  caption('Thanks for the lights. My turn to take you fishing. '+stars+' stars. '+summary+' '+line);
}
function savePostcard(){
  // Render in a fixed landscape format, so a narrow phone and a desktop
  // produce equally detailed keepsakes.
  const old={W,H,mid,water,heavens,lake,skyInfo,seaStreaks,skyDots,portrait};
  W=448;H=290;mid=W/2;water=210;portrait=false;
  const card=tile(W,H,()=>{
    heavens=nightSky(water,5,true);lake=reflectedSea(water,5);
    drawFinalScene(3.82,16,true);
    box(17,222,414,49,ink,4);box(18,223,412,47,'#27234c',3);
    label('STARFISHER',mid,230,gold,2,'center',ink);
    label(totalStars()+' stars   ·   '+restored()+'/5 constellations   ·   Best cast '+game.best+' fish',mid,253,white,1,'center');
    for(const f of [-1,1])shine(mid+76*f,237,3,parchment,gold);
    for(let i=0;i<6;i++){
      const c=i===5?gold:parchment;
      rect(i,i,W-2*i,1,c);rect(i,H-i-1,W-2*i,1,c);rect(i,i,1,H-2*i,c);rect(W-i-1,i,1,H-2*i,c);
    }
  });
  ({W,H,mid,water,heavens,lake,skyInfo,seaStreaks,skyDots,portrait}=old);
  const out=tile(1344,870,()=>paste(card,0,0,1344,870));
  const a=document.createElement('a');a.download='Starfisher-'+totalStars()+'-stars.png';a.href=out.toDataURL('image/png');
  document.body.append(a);a.click();a.remove();sfx('bank',4);announce('Your postcard is ready.');
}

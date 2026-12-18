// The five latitudes, followed by the sky at dawn.
const skies=[
 ['#141742','#392976','#80438b','#e26988','#ffac73','#ffdc90'],
 ['#0d1437','#1c215e','#45388a','#9a59ab','#ef86ad','#ffb99a'],
 ['#070f32','#122053','#1a427d','#347eac','#5ed9cd','#f6e69b'],
 ['#100e30','#241749','#41226a','#743789','#d45ba4','#ff97a1'],
 ['#121331','#2e235d','#63458b','#ce739b','#ffac91','#ffdb8d'],
 ['#5456a0','#9884cc','#e8a1bf','#ffbaa0','#ffdc9a','#fff5bc']
];
const seas=[
 ['#2294ac','#19699b','#1c4079','#1c295b','#17183b'],
 ['#148491','#116082','#184073','#182855','#151538'],
 ['#279ab3','#166a98','#164177','#162359','#111539'],
 ['#9361ae','#503e8d','#342d77','#221f53','#141236'],
 ['#5883b1','#465498','#343675','#252451','#191635'],
 ['#45afbd','#3185ac','#275c9b','#294382','#272255']
];
let heavens=null, skyDots=[], skyInfo=null, lake=null, seaStreaks=[];
function pine(x,y,h,c,random){
  const k=max(1,round(h/16));
  rect(x-k/2,y-h,k,h,c);
  for(let i=0;i<h*.85;i+=max(2,floor(h/9))){
    const d=round(1+h*.043+i*.24*(.55+random()*.57)), b=round(y-h+i);
    for(let f of [-1,1]) {
      const len=round(d*(.73+random()*.4));
      line(x,b,x+f*len,b+len,c,k);
      line(x,b+2,x+f*len,b+len,c,k);
      for(let j=0;j<len;j++)rect(x+f*j,b+j,1,1+random()*k*3,c);
    }
  }
}
function cloud(x,y,w,h,colors,r){
  // A bank of interlocking lobes, with stepped light along the rim.
  const parts=[];
  const count=10+floor(w/9);
  for(let i=0;i<count;i++){
    const p=r(), k=sin(p*PI),a=(.08+.28*r())*(k*.7+.3);
    parts.push([round(x+w*(p-.5)),round(y-(r()*.6+.06)*h*k),max(2,round(a*w*.62)),max(1,round(a*h*1.15))]);
  }
  parts.push([x,y,w*.55,h*.105]);
  for(let i=0;i<colors.length;i++){
    const c=colors[i];
    for(const [a,b,s,t] of parts){
      const offset=max(1,round(h*.08));
      disc(a-i*offset,b+i*offset,s,t>3?c:colors[min(colors.length-1,i+1)],max(1,t-i));
    }
  }
  for(let i=0;i<20;i++)rect(x+(r()-.6)*w*1.15,y+(r()-.5)*h*.5,w*(.02+r()*.25),1+r()*1.3,colors[floor(r()*colors.length)]);
}
function cottage(x,y,a,b,side,r){
  rect(x-6,y-7,13,8,a);
  poly([x-8,y-7,x-2,y-13,x+4,y-13,x+9,y-7],b);
  rect(x+3,y-14,2,5,b);rect(x-6,y-7,13,1,b);
  for(let j=-4;j<6;j+=4)if(r()>.25){
    rect(x+j,y-5,2,3,'#ffae61');dot(x+j,y-5,parchment);
  }
  rect(x+side*6,y-6,1,5,b);
}
function lighthouse(x,y,s,loc){
  const dark='#261b49', shade='#8c4a76', brick='#c84c58', flame='#ffda68', face='#ffca9e';
  const tower=tile(41,59,()=>{
    poly([10,58,16,19,25,19,31,58],dark);
    poly([12,58,17,20,23,20,26,58],face);
    poly([21,20,24,20,29,58,23,58],shade);
    for(let j=0;j<2;j++){
      const v=26+j*17;
      poly([16-j*2,v,24+j*2,v,25+j*2,v+6,15-2*j,v+6],brick);
      rect(22,v,3+j*2,6,'#8c3556');
    }
    for(let j=0;j<3;j++){
      const a=23+j*10;
      rect(18,a,2,3,dark);dot(18,a+1,'#ffe698');
    }
    rect(11,18,19,2,dark);rect(12,16,17,1,dark);
    for(let j=12;j<=28;j+=4)rect(j,15,1,3,dark);
    rect(14,8,13,10,dark);rect(16,10,9,7,'#ff9148');rect(16,10,7,7,'#ffe183');
    rect(19,10,3,7,'#fffbd4');rect(23,10,1,7,'#d74b53');
    poly([12,9,20,3,28,9],dark);line(15,7,20,4,brick);
    rect(12,8,17,2,dark);rect(20,0,1,5,dark);dot(20,0,flame);
    rect(18,51,5,8,dark);rect(18,51,1,7,flame);
  });
  if(loc!==5)opacity(.1,()=>poly([x,y-45*s,x-105*s,y-53*s,x-105*s,y-36*s],'#fff6a5'));
  blit(tower,x-20*s,y-58*s,false,s);
  glow(x-1,y-45*s,12*s,'#ffbd53',.5);
}
function distantLand(Y,loc,big,mx,r){
  const p=skies[loc],a=big?1:.55;
  for(let j=0;j<3;j++){
    const c=tint(p[4],tint(p[1],ink,.25),[.36,.57,.76][j]);
    let step=0,b=0;
    const amp=(big?Y*.18:Y*.28);
    for(let x=0;x<W;x++){
      b+=.25*(r()-.5)-.035*b;step+=b;
      const u=x/W;
      const z=sin(x*.036+3.6*j)+.45*sin(x*.106+1.28*j)+.09*sin(x*.33+2*j);
      const dist=abs(x-mx)/W, mask=clamp(4*(dist-.07),0,1);
      let h=amp*(.25+z*.126+(.27+.035*j)*(cos(u*TAU)+.7)-.093*j);
      h=round((h+step*.14)*mask);
      if(loc===2||loc===3)h=round(h*1.35)+round(max(0,2*mask));
      if(loc===4)h=round(.56*h);
      if(h<1)continue;
      rect(x,Y-h,1,h,c);
      if(j>0&&r()<.36) pine(x,Y-h+3,r()*(2+j*4)*a,c,r);
      if(j===2&&r()<.045)rect(x,Y-h*r(),1+r()*1.2,1,r()<.7?'#ffc975':'#ffa274');
    }
  }
  const land=tint(p[1],ink,.6), edge=tint(p[2],ink,.56);
  const width=big?min(W*.21,107):W*.165;
  for(let side of [1,-1]){
    const left=side===1, coast=width*(left?.84:1);
    const cx=t=>round(left?t:W-t-1);
    const ht=(t)=>round(a*((left?32:17)*(1-t)+6+4*sin(t*9)+sin(t*26)));
    if(loc===4)continue;
    for(let t=0;t<coast;t++){
      const e=t/coast,h=ht(e),x=cx(t);
      if(t%3===1&&e<.91 &&(left||e<.35||e>.72)){
        pine(x,Y-h+2,round((.2+r())*(1-e)*a*(left?49:38))+3,land,r);
      }
      rect(x,Y-h,1,h,land);
      if(r()<.35)rect(x,Y-h,1,1+r()*3,edge);
    }
    if(!left&&loc!==2) {
      lighthouse(cx(coast*.54),Y-ht(.54)+2,a*(W<330?.72:1),loc);
      if(big)cottage(cx(coast*.32),Y-ht(.32),edge,land,side,r);
    }
    if(left&&loc!==2&&loc!==3){
      for(let i=0;i<(big?3:1);i++){
        const t=.32+i*.22;
        cottage(cx(coast*t),Y-ht(t)+2,edge,land,side,r);
      }
    }
    for(let x=0;x<coast*1.2;x+=3+r()*7){
      const h=round((2+r()*6)*(1-x/(coast*1.3))*a);
      disc(cx(x),Y,h*1.6,ink,h);
    }
    if(big&&loc!==2) {
      const dock=cx(coast*.93);
      rect(dock-(left?0:17),Y-4,18,2,land);
      for(let k=0;k<3;k++)rect(dock+side*k*8,Y-6,2,6,land);
      rect(dock+side*14,Y-12,1,10,land);
      rect(dock+side*14-1,Y-12,3,3,gold);
    }
  }
}
function nightSky(Y,loc=0,big=false){
  const r=seeded(1706+loc*630);
  const cols=skies[loc];
  const mx=round(W*(big?(portrait?.71:.724):[.76,.25,.73,.28,.75,.62][loc]));
  const my=round(Y*(big?.662:.585)), R=round(min(Y*(big?.178:.2),W*.115));
  const halo=loc===2?'#9df9ea':loc===3?'#ffb6ae':'#ffb268';
  skyInfo={mx,my,R,Y,big,loc};
  skyDots=[];
  return tile(W,Y+1,()=>{
    rect(0,0,W,Y+1,gradient(0,Y,cols));
    if(loc===2||loc===4||loc===5){
      for(let x=0;x<W;x++){
        const h=Y*(.36+.15*sin(x*.028)+.04*cos(x*.075));
        opacity(.24+.08*sin(x*.18)+.07*r(),()=>rect(x,0,1,h,gradient(0,h,['#44bec000','#6ff1df','#6df6dc00'])));
      }
    }
    // Bright pinpricks and clusters of faint dust.
    for(let n=0;n<W*Y/210;n++){
      const x=floor(r()*W), y=floor(Y*.85*r()**1.14);
      if(hypot(x-mx,y-my)<R+1)continue;
      const t=r();
      if(t>.89)skyDots.push([x,y,t>.98?2:1,r()*6]);
      else opacity((.13+r()*.73)*max(0,1-y/(Y*.8)),()=>dot(x,y,r()<.5?'#fff8c9':'#8abdf6'));
    }
    for(let n=0;n<W*1.3;n++){
      const x=r()*W, y=Y*(.37-(x/W)*.41+(r()+r()+r()-1.5)*.19);
      opacity(r()*.43,()=>dot(x,y,white));
    }
    glow(mx,my,R*2.7,halo,.47);
    if(big){
      for(let j=3;j>0;j--)opacity(.045,()=>disc(mx,my,R+j*6,'#ffffb7'));
    }
    for(let y=-R;y<=R;y++){
      const w=round(sqrt((R+.12)**2-y*y));
      rect(mx-w,my+y,2*w,1,tint(loc===2?'#e7ffff':'#fffbd4',loc===2?'#83e2f2':'#ffcf75',(y+R)/(R*2)));
    }
    if(loc===1||loc===3)disc(mx-4,my-4,R*.8,cols[2]);
    if(big)for(let i=0;i<18;i++){
      const x=mx+R*(r()*1.7-.85),y=my+R*(r()*1.5-.8);
      if(hypot(x-mx,y-my)<R*.85)opacity(.13,()=>disc(x,y,1+r()*R*.099,'#ffab67'));
    }
    const c1=[tint(cols[4],cols[5],.44),cols[4],tint(cols[3],cols[4],.31)];
    const c2=[tint(cols[4],cols[3],.17),tint(cols[3],cols[2],.19),tint(cols[2],cols[3],.39)];
    const c3=[tint(cols[3],cols[2],.46),cols[2],tint(cols[1],cols[2],.52)];
    for(let i=0;i<10;i++){
      const x=r()*W,y=Y*(.78+.2*r());
      cloud(x,y,W*(.03+.23*r()),Y*(.05+.15*r()),c1,r);
    }
    // Thin breaks across the moon.
    for(let i=0;i<13;i++){
      const f=r();opacity(.75,()=>rect(mx+(r()-.86)*R*3,my+R*(.34+f*.69),R*(r()+.24),r()*1.4+.36,c1[1]));
    }
    cloud(W*.47,Y*.79,W*.26,Y*.16,c1,r);
    cloud(W*.16,Y*.71,W*.44,Y*.27,c2,r);
    cloud(W*.015,Y*.65,W*.32,Y*.38,c3,r);
    cloud(W*.97,Y*.61,W*.27,Y*.27,c2,r);
    cloud(W*1.01,Y*.46,W*.215,Y*.285,c3,r);
    if(big)cloud(W*.41,Y*.63,W*.2,Y*.065,c2,r);
    distantLand(Y,loc,big,mx,r);
  });
}
function drawSky(t){
  paste(heavens,0,0);
  const {mx,my,R,Y,loc,big}=skyInfo;
  for(const [x,y,k,w] of skyDots){
    const f=sin(w+t*(1.1+w*.24));
    if(y>Y*.55)continue;
    opacity(.54+.44*f,()=>shine(x,y,f>.5?k:0,white,'#ffda9e'));
  }
  if(loc!==5){
    const pass=(t+3)%15;
    if(pass<1.1&&pass>0){
      const x=W*(.79-pass*.264), y=Y*(-.06+pass*.53);
      for(let i=0;i<27;i++)opacity((1-pass/1.1)*(1-i/28),()=>dot(x+i,y-i*Y/W*2,parchment));
      shine(x,y,1);
    }
  }
  if(big&&loc<2){
    for(let i=0;i<5;i++){
      const x=round((.27*W+i*9+t*3)%(W+72)-36),y=round(.55*Y+sin(t*.6+i*.7)*3+abs(i-2)*3);
      const d=round(sin(t*3.5+i));
      dot(x,y+1,deep);line(x-3,y-d,x-1,y,deep);line(x+1,y,x+3,y-d,deep);
    }
  }
  if(loc===3&&!calm){
    opacity(.45,()=>{for(let i=0;i<48;i++){
      const y=(i*97+130*t)%Y;
      const x=(i*143-58*t)%W;line(x,y,x-1,y+3,'#d3bbff');
    }});
  }
}
function reflectedSea(Y,loc){
  const h=H-Y, {mx,R}=skyInfo, r=seeded(4421);
  const c=skies[loc];
  const p=loc===5?['#e9929a','#9b719d','#60518d','#373b77']:['#d66f87','#784d94','#443776','#282658','#191941'];
  seaStreaks=[];
  for(let i=0;i<W*h/83;i++){
    const f=r(),x=r()*W;
    const refl=abs(x-mx)<R*(.55+r()*.9)*(1+f*.4);
    seaStreaks.push([round(x),round(f*h),ceil((1+f*3)*r()*4),refl,r()*TAU]);
  }
  return tile(W,h,()=>{
    rect(0,0,W,h,gradient(0,h,p));
    for(let y=0;y<h;y++){
      const k=1-y/h;
      const b=round((r()-.5)*21+mx),w=round(R*(.27+r()*.7)*(1.15-k*.3));
      opacity(.25+.66*k,()=>rect(b-w,y,w*2,1,tint(c[3],c[5],k)));
      for(let n=0;n<W/12;n++){
        const x=r()*W, d=r(),len=round(d*(18-7*k))+3;
        const shore=x/W<.15*k||x/W>1-.18*k;
        const color=shore?ink:r()<.6?tint(ink,p[2],r()):c[4];
        opacity(shore?.68:r()*.44,()=>rect(x,y,len,1+round((1-k)*r()),color));
      }
    }
  });
}
function drawLake(t){
  paste(lake,0,water);
  for(const [x,y,L,lit,a] of seaStreaks) {
    const b=sin(a+t*(1+.17*a));
    if(b<0) continue;
    const f=y/(H-water);
    alpha((lit?1:.72)*b);
    rect(x+cos(a+t)*3,water+y,L,1,lit?f<.7?'#ffe289':'#ffbf6f':f<.35?'#ffd48f':'#bb86cb');
    if(lit&&b>.96&&a>5)shine(x+L*.5,water+y,2,parchment,gold);
  }
  alpha(1);
}

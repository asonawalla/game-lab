// The near roofs are built from individual ceramic courses. They are cached
// whole and broken into moving slices only where the dragon catches up.
const roofCache=new Map();
function buildRoof(o){
  const r=rng(209+o.id*1989),len=o.b-o.a,lanternDeck=o.kind==='lantern';
  const colors=[
    ['#161528','#29253b','#4a3b51','#8c5661','#f2733a'],
    ['#120f27','#25233a','#373d59','#726078','#fd7b39'],
    ['#180f26','#331633','#672236','#a63730','#ff9538'],
    ['#141128','#231f3b','#45385e','#835779','#f76635']
  ][o.id%4];
  const [a,b,d,e,h]=colors;
  return art(len,187,()=>{
    if(lanternDeck){
      // Floating shrines, held up by outsized festival lanterns.
      let n=round(len/90),k=len/n;
      for(let j=0;j<n;j++){
        const x=round((j+.5)*k),y=45+r(-7,8);
        line(x,y+20,x,14,'#c64025',2);
        glow(x,y+29,k*.8,'#ff5d2444');
        const rw=k*.365;
        for(let i=-37;i<=37;i++){
          const w=round(rw*sqrt(1-(i/41)**2));
          box(x-w,y+i+30,2*w,1,grad(x-rw,0,x+rw,0,'#952032','#fc3e25','#ff8923','#fa4120','#851831'));
        }
        oval(x-2,y+27,round(rw*.48),32,'#ff951e');
        glow(x,y+25,rw,'#ffe96b');
        for(let i=-6;i<=6;i++){
          const w=rw*sqrt(1-((i*5.5)/41)**2);
          box(x-w+1,y+30+i*5.5,w*2-2,1,'#8c1b2e83');
        }
        const seal='#d92b21';
        poly(seal,[x,y+10,x+18,y+30,x,y+50,x-18,y+30]);
        poly('#ffb63a',[x,y+14,x+15,y+30,x,y+46,x-15,y+30]);
        disk(x,y+30,9,'#f53b1e');sparkle(x,y+30,7,'#ffe15a');
        box(x-rw*.56,y+66,rw*1.12,6,ink);box(x-rw*.42,y+72,rw*.84,2,'#d8522b');
        for(let i=-1;i<=1;i++)line(x+3*i,y+74,x+2*i,y+100+i*4,'#d72829',2);
      }
      for(let x=12;x<len;x+=28){
        box(x,16,10,15,'#672039');box(x-3,18,17,4,'#291335');
        box(x,22,4,6,'#b62f29');box(x-2,27,13,2,coal);
      }
    }else{
      box(9,25,len-18,166,grad(0,25,0,157,'#140e24','#301327','#0b0c1d'));
      for(let x=15;x<len-39;x+=52){
        const v=56+r(-2,3),lit=r()>.26;
        box(x,v,41,64,'#100e21');
        box(x+3,v+3,35,57,lit?grad(0,v,0,v+62,'#61202d','#cc3922','#ff9823','#af3125'):'#35162e');
        for(let i=0;i<7;i++)box(x+2+i*6,v,2,64,'#341328');
        for(let i=0;i<8;i++)box(x,v+i*8,41,2,'#240f23');
        box(x+18,v,4,62,'#351128');
        if(lit)glow(x+21,v+36,32,'#ff6b1e40');
        box(x-7,40,8,136,'#49132a');box(x-5,41,2,95,'#8d2228');
        box(x-8,44,11,20,ink);
        if(r()>.6){
          const n=floor(r(33,76));
          box(x+14,46,19,n,'#83182b');box(x+15,47,3,n,'#c41f24');
          box(x+30,47,2,n,'#540f2a');
          poly('#ea4221',[x+15,45+n,x+25,41+n,x+22,51+n,x+26,46+n,x+33,47+n,x+33,51+n,x+15,54+n]);
          disk(x+23,64,6,'#dc8127');disk(x+23,64,5,'#ab2620');
          sparkle(x+23,64,4,'#e58c32');box(x+20,75,7,1,'#e58c32');
          box(x+22,78,2,7,'#d44023');
        }
      }
      for(let j=0;j<3;j++){
        const y=[42,116,139][j];
        box(5,y,len-10,12,ink);box(4,y+1,len-8,5,'#501629');
        box(4,y+2,len-8,1,'#96242c');box(4,y+7,len-8,1,'#361027');
      }
      for(let i=7;i<len-10;i+=19){
        box(i-4,29,21,4,'#63202d');box(i,34,13,7,'#3a132b');
        box(i+3,35,6,9,'#861c2e');box(i-3,35,5,4,ink);
        box(i+4,37,2,3,'#f04924');
        box(i,43,13,4,ink);
      }
      box(0,55,len,137,grad(0,55,0,153,'#0a0a1a00','#0a0a1ae8'));
    }
    // Rows of barrel tiles with gold end caps.
    const rows=lanternDeck?2:3;
    box(1,1,len-2,rows*9+4,a);
    for(let j=rows-1;j>=0;j--){
      const y=1+j*9;
      for(let x=2;x<len-2;x+=10){
        const tint=r()>.72;
        box(x,y,9,8,b);box(x,y,7,6,d);box(x,y+1,3,5,tint?e:b);
        box(x+1,y+1,1,4,tint?d:e);box(x+6,y,2,6,a);
        line(x-1,y+5,x+7,y+5,b);
        box(x,y+6,7,1,d);box(x,y+7,8,1,a);
        if(j===rows-1){
          disk(x+2,y+8,4,a);disk(x+2,y+8,3,d);disk(x+2,y+8,2,b);
          px(x+1,y+7,e);
        }
      }
    }
    box(0,0,len,4,lanternDeck?'#a23539':e);
    box(0,0,len,2,h);
    for(let x=4;x<len;x+=10){
      box(x,0,1,4,b);box(x-4,2,4,1,d);
      box(x+1,0,r(1,8),1,r()>.35?'#ffc04b':'#ffdf79');
    }
    for(const dir of [1,-1]){
      const x=dir===1?0:len-1;
      at(x,0,dir,1,0,()=>{
        box(0,0,3,rows*9+1,d);box(1,1,2,rows*8,e);
        box(0,0,17,3,'#ffad31');box(0,0,14,1,'#fff68a');
        box(0,2,7,4,'#ff6427');
        disk(5,7,4,a);disk(5,7,3,'#be4527');disk(5,7,2,a);px(5,7,'#ffe77a');
        line(1,2,1,15,'#ffca49');
      });
    }
    if(o.id!==6&&o.id!==13){
      for(let i=0;i<3;i++) {
        const x=len-41+i*10,y=9;
        path('#7f2330',[x-3,y+6,x+1,y+2,x+5,y+6],3);
        path('#ffb132',[x-4,y+5,x,y+1,x+4,y+5],2);
      }
    }
  });
}
function renderRoofs(s,cam,t){
  const end=s.x-cam;
  const crack=end-91+sin(t*3.35)*19;
  for(const o of ROOFS){
    const x=round(o.a-cam),len=o.b-o.a,y=round(ledgeY(o,s.time));
    if(x>W+8||x+len< -10)continue;
    if(!roofCache.has(o.id))roofCache.set(o.id,buildRoof(o));
    const im=roofCache.get(o.id),cut=clamp(floor((crack-x)/24)*24,0,len);
    if(cut<len)c.drawImage(im,cut,0,len-cut,im.height,x+cut,y,len-cut,im.height);
    for(let u=max(0,cut-120);u<cut;u+=24){
      const f=clamp((crack-x-u)/100);
      const dy=round(f*f*97);
      at(x+u+12,y+dy,1,1,(.1+chance(o.a+u))*f*.78,()=>{
        c.drawImage(im,u,0,min(24,len-u),im.height,-12,0,min(24,len-u),im.height);
      });
      for(let j=0;j<6;j++){
        const z=chance(o.a+u+j);
        box(x+u+f*z*32,y+dy-f*111*z,3+4*z,2+4*z,j%2?coal:'#c34a32');
      }
    }
    if(o.kind==='roof')for(let u=39;u<len-10;u+=113){
      let sx=x+u;
      if(sx<crack||sx>604)continue;
      line(sx,y+34,sx,y+48,ink);
      lantern(sx,y+49,1.25,t,true);
    }
    if(o.id!==13&&o.id!==6){
      glow(x+len-4,y+2,22,'#ff902a68');
      for(let j=0;j<6;j++){
        const f=fract(j*.173+t*.96),u=x+len-4-j+sin(f*7+j)*3;
        fade(1-f,()=>box(u,y-3-18*f,1,3,'#ffdf4d'));
      }
    }
  }
}
function drum(x,y,t){
  at(x,y,1,1,0,()=>{
    glow(0,0,53,'#ffbc2a91');oval(0,5,29,12,'#7d1b24');
    box(-26,0,52,12,'#ae1826');box(-24,2,48,7,'#ff4627');
    for(let i=-4;i<=4;i++)disk(i*5,6,1,'#5e142e');
    oval(0,0,28,5,'#c4461c');oval(0,-2,25,3,'#ffd24b');oval(0,-2,22,2,bone);
    for(let i=0;i<3;i++){
      const u=fract(t*.89+i/3);
      fade(1-u,()=>path('#fff7b2',[-10,-6-37*u,0,-12-37*u,10,-6-37*u],3));
    }
  });
}
function drawWard(x,y,t,flying){
  const top=flying?-28:y-114,height=y-top;
  // Wards are always vermilion and carry two forward-pointing chevrons.
  box(x-34,top,68,height,grad(x-34,0,x+34,0,'#ff000000','#fc1018ab','#ff000000'));
  box(x-10,top,20,height,'#ac092ecc');
  box(x-7,top,14,height,'#f3291d');
  box(x-4,top,8,height,'#ff7c24');
  box(x-1,top,2,height,'#ffdc5f');
  for(let i=0;i<2;i++){
    let a=i?1:-1;
    for(let j=0;j<height;j+=6){
      const f=7*sin(t*6+j*.105+i*1.1);
      line(x+9*a,top+j,x+(10+f)*a,top+j+6,i?'#ffbe46':'#ff4927');
    }
    line(x+a*10,top,x+a*10,y,'#9e1532',2);
    line(x+a*9,top,x+a*9,y,'#ff6130');
  }
  for(let j=0;j<height/7;j++){
    let u=fract(t*.4+chance(j));
    const v=y-u*height;
    box(x+16*cos(t*5+j*31)+sin(j)*4,v,2,3+abs(sin(j))*5,j%2?'#ffee7d':'#ff3119');
  }
  if(!flying){
    for(let a of [-1,1]){
      box(x+a*13-3,y-5,6,6,coal);box(x+a*13-2,y-7,4,2,gold);
    }
    box(x-18,top,36,6,'#4a0d2d');box(x-16,top+4,32,2,'#ffa52a');
    poly('#45122c',[x-23,top-6,x,top-11,x+23,top-6,x+15,top+1,x-15,top+1]);
    path('#fe7426',[x-24,top-6,x,top-12,x+23,top-6]);
    sparkle(x,top-8,6,'#ffbe38');
  }
  const list=flying?[54,151,248]:[y-40];
  for(const by of list){
    glow(x,by,43,'#ff2e19cf');
    for(const [r,color] of [[24,'#62122e'],[22,'#ffaf31'],[20,'#b90e20'],[17,'#ef2a1b']])
      poly(color,[x,by-r,x+r,by,x,by+r,x-r,by]);
    for(let j=0;j<2;j++){
      let a=x-8+j*9+round(1.2*sin(t*8));
      path('#ffefad',[a,by-7,a+6,by,a,by+7],3);
    }
  }
}
const lightArt=art(46,46,()=>{
  glow(23,23,22,'#fc762596');glow(23,23,12,'#ffed3ab9');
  poly('#de521a',[23,14,30,23,23,32,16,23]);
  poly('#ffb51d',[23,15,29,23,23,31,17,23]);
  poly('#ffed61',[23,16,28,23,23,30,18,23]);
  poly('#fffac1',[23,16,26,23,23,30,20,23]);
  line(18,23,28,23,'#fffad5');
  box(22,21,3,5,'#ffffff');
});
function coin(x,y,t){
  y+=1.7*sin(t*4.8+x*.011);
  blit(lightArt,x-23,y-23);
  const a=sin(t*7+x*.04);
  if(a>.2)sparkle(x,y,6+round((a-.2)*6),'#ffffc1');
  px(x+sin(t*4)*9,y+cos(t*6)*9,'#fffacf');
}
function items(s,cam,t){
  for(const p of SEALS){
    const x=round(p-cam);
    if(x< -40||x>W+42||s.broken.has(p))continue;
    drawWard(x,round(floorAt(p,s.time)??H+10),t,isFlying(p));
  }
  for(let j=0;j<notes.length;j++){
    const n=notes[j],x=round(n.x-cam);
    if(x< -16||s.take.has(j))continue;
    if(x>W+23)break;
    coin(x,noteY(n,s.time),t+n.x*.013);
  }
}

const changingSky=surface(W,H);
function daylight(x) {
  if(x<4200)return smooth(1580,4200,x);
  if(x<7650)return 1+smooth(4840,7650,x);
  return 2+.99*smooth(13200,14950,x);
}
function skyHeight(x){
  return smooth(3220,4210,x)*67+smooth(6790,7930,x)*150-50*smooth(12800,15010,x);
}
function skyAt(s,cam,t){
  const value=daylight(s.x),a=floor(value),b=a+1,f=value-a;
  const h=skyHeight(s.x),night=smooth(4840,7650,s.x);
  const sx=lerp(432+sin(s.x*.00085)*52,364+sin(s.x*.0007)*83,night);
  const sy=105+119*smooth(0,6000,s.x)-136*smooth(5400,8300,s.x)+190*smooth(13360,14660,s.x);
  const sr=60-19*night+sin(s.x*.00055)*12;
  function sky(v){
    drawAir(v,cam,t,sx,sy,sr,h);
    drawTown(v,cam,h);
  }
  sky(a);
  if(f>.001){
    on(changingSky,()=>sky(b));fade(f,()=>blit(changingSky,0,0));
  }
  if(s.x<4600){
    flock(t,mod(300-cam*.3+t*13,794)-100,78+sin(t*.61)*12,7);
  }else if(s.x>7600&&s.x<13600){
    for(let i=0;i<22;i++)fade(.56+.41*sin(t*3.4+i*18),()=>{
      sparkle(mod(277+i*397-cam*.031,W),chance(i+489)*175,i%4===0?2:1,'#fff5bc');
    });
  }
}
let hillside;
function closeTown(cam,t){
  if(!hillside)hillside=art(1064,H,()=>{
    const r=rng(678);
    for(let i=0;i<19;i++){
      let x=r(0,1064),y=r(253,304);
      maple(x,y,42,21,mapleColors[i%3],r);
    }
    pagoda(375,262,89,4,['#341b35','#4e1b38','#893040','#cd4935','#ffe583'],r,2);
    gate(883,257,1.55,['#44152e','#8c2230','#d24d27','#fd9431']);
    for(let x=0;x<1030;x+=76)maple(x,261+r(-24,19),r(28,78),r(17,51),mapleColors[x%3],r);
    box(0,256,1064,95,grad(0,256,0,322,'#150e2700','#130c20'));
  });
  tile(hillside,-cam*.59+85,0);
}
function skyLanterns(s,cam,t,amount=1){
  const n=72*amount;
  for(let i=0;i<n;i++){
    let z=chance(i*33),x=mod(chance(i+114)*692-cam*(.16+z*.39)+sin(i+t*.73)*7,692)-52;
    let y=mod(chance(i*47)*410-t*(6+z*9),405)-36;
    if(x>W+15||x< -16||y< -22)continue;
    const size=1+z*z*4;
    fade(.39+.55*z,()=>{
      glow(x,y,size*5,'#ff7f2788');
      chamfer(x-size,y-size,size*2+1,3*size,round(size*.5),'#ff6a20');
      box(x-round(size*.6),y,round(size*1.2)+1,round(size*1.6),'#ffbb42');
      box(x,y,1,round(size*1.6),'#fff594');px(x,y+2*size+1,'#ff7f32');
    });
  }
}
function floatingTemple(s,cam,t){
  const u=cam*.5;
  if(!floatingTemple.im){
    floatingTemple.im=art(836,268,()=>{
      const r=rng(457);
      const p=['#171931','#21203e','#3a3159','#b04958','#ff9b39'];
      for(const [x,y,k] of [[161,115,1],[535,141,.57],[670,193,.33]]){
        at(x,y,k,k,0,()=>{
          poly(p[0],[-75,0,-50,-7,65,-4,89,12,53,22,31,51,17,44,-3,78,-15,40,-39,34]);
          for(let i=-65;i<60;i+=4){
            const h=r(3,54)*(1-abs(i/72));
            box(i,0,r(3,11),h,p[floor(r(0,2))]);
            line(i,0,i+4,h,p[2]);
          }
          for(let i=-60;i<60;i+=6)line(i,3,i+3,r(10,52),'#202344');
          box(-65,-4,135,9,p[0]);
          for(let i=0;i<5;i++)pine(r(-69,66),2,r(25,45),p[0],p[2],r);
          pagoda(3,2,61,4,p,r);
          gate(45,0,.34,p);
          for(let i=-63;i<=63;i+=8)box(i,0,6,1,p[r()>.6?4:2]);
        });
      }
    });
  }
  fade(.53,()=>tile(floatingTemple.im,-u,16));
}
function chaseDragon(s,t,cam) {
  const x=s.x;
  if(x>11050)return;
  let u=sin(t*2.54),f=sin(t*.9),k=sin(t*3.4);
  const retreat=pulse(2980,4820,x,440)+pulse(6590,8700,x,470)+smooth(10450,10980,x);
  const snap=pow(.5+.5*sin(t*2.05-2.5),5);
  let size=1.38+.11*u+.13*snap;
  const y=s.y* (isFlying(x)?.47:.11)+(isFlying(x)?70:100)+f*30+k*10+snap*30;
  const sx=22+u*17+snap*24-retreat*204;
  if(sx>-123){
    const angle=clamp(atan2(s.y-12-y,x-cam-sx),-.55,.6)*.75;
    const open=.13+.12*(1+sin(t*3.8))+.25*sin(snap*3.3);
    const p=joined([-111,y+145],[-94,y+62,-93,y-67,sx-7,y-5]);
    wyrm(p,27,1);
    dragonHead(sx,y,angle,size,1,t,open,open);
    const breath=pow(.5+.5*sin(t*2.05-2.8),4);
    if(breath>.06&&x<7100&&retreat<.2){
      const floor=floorAt(x-105,s.time,15)??244;
      const jawX=sx+size*(35*cos(angle)-15*sin(angle));
      const jawY=y+size*(35*sin(angle)+15*cos(angle));
      const aim=74+sin(t*13)*11;
      fade(breath,()=>{
        glow(aim,floor,70,'#ff591788');
        for(let i=0;i<8;i++){
          const a=sin(t*21+i*77),b=cos(t*30+i*6.2);
          const p=[jawX,jawY,jawX+52+13*a,jawY+19+b*15,aim+16*a,floor+10+b*26,aim-21-57*i/7,floor-16*a];
          const w=i<4?24:15;
          ribbon(i<4?'#ff3820':i<6?'#ff941a':'#fff58e',p,w*breath,1,16);
        }
        for(let j=0;j<34;j++){
          const k=fract(t*2.18+j*.273);
          const u=aim-k*(13+chance(j)*61),v=floor+sin(j)*13-k*chance(j*8)*69;
          line(u,v,u-6*k,v+sin(19*j)*4,k>.51?gold:bone,2);
        }
      });
    }
    if(open>.29)for(let i=0;i<10;i++){
      let v=fract(3*t+chance(i*9));
      let xx=sx+cos(angle)*40+34*v,yy=y+41+sin(angle)*35+v*(chance(i)*42-21);
      fade(1-v,()=>line(xx,yy,xx+v*6,yy+v*3,i%2?gold:blaze,2));
    }
  }
  // The long body comes out of the valley and sweeps over the rooftops.
  if(x>3040&&x<4500||x>6630&&x<8340){
    const q=x>6000?(x-6630)/1240:(x-3040)/1050;
    const sx=-385+q*1428,sy=217-170*sin(min(1,q)*PI)+19*sin(q*11);
    let body=joined([sx-870,230],[sx-758,-60,sx-432,298,sx-340,119],[sx-253,-45,sx-125,sy+110,sx,sy]);
    wyrm(body,18);
    dragonHead(sx,sy,-.45+.39*sin(q*6),1.03,1,t,.32+sin(t*5)*.2);
  }
}
function background(s,cam,t){
  skyAt(s,cam,t);
  if(s.x>7300&&s.x<14110){
    for(let i=0;i<4;i++){
      let k=mod(t*1.65+i*3,10);
      if(k>1)continue;
      const x=round(chance(floor((t*1.65+i*3)/10)+41*i)*398+300-300*k);
      const y=round(19+87*k);
      fade(sin(PI*k)*.73,()=>{
        ribbon('#b2deff',[x,y,x+41,y-13,x+62,y-20,x+115,y-38],2,0,6);
        sparkle(x,y,3,bone);
      });
    }
  }
  if(s.x<3850)fade(1-smooth(3040,3850,s.x),()=>closeTown(cam,t));
  if(s.x>2840&&s.x<13800)fade(smooth(2840,3550,s.x)*smooth(13800,12140,s.x),()=>skyLanterns(s,cam,t));
  if(s.x>6840&&s.x<14000)fade(pulse(6840,14000,s.x,1130),()=>floatingTemple(s,cam,t));
  const haze=smooth(5000,2000,s.x);
  if(haze>0)fade(haze,()=>box(0,95,W,195,grad(0,95,0,290,'#ffa54700','#ff995827','#150d2e00')));
  chaseDragon(s,t,cam);
}
let closeBranch;
function nearBranches(cam,t){
  if(!closeBranch){
    closeBranch=art(328,89,()=>{
      const r=rng(5593);
      ribbon('#140d20',[-31,86,90,64,197,-1,325,48],19);
      for(let j=0;j<19;j++)maple(r(12,316),r(24,87),r(15,45),r(10,32),mapleColors[2],r);
      for(let j=0;j<8;j++)maple(r(62,262),r(53,94),r(25,63),r(10,24),mapleColors[2],r);
      c.globalCompositeOperation='source-atop';
      box(0,0,328,89,'#0b0b1b77');
    });
  }
  const x=round(mod(838-cam*1.49,1271)-343);
  if(x<W&&x> -328)blit(closeBranch,x,278+14*sin(t));
  const u=round(mod(1311-cam*1.62,2048)-343);
  if(u<W&&u> -328)at(u,-61,1,1,0,()=>blit(closeBranch,0,0));
}
function stage(s,t) {
  const cam=round(s.x-165-fx.lead*16+smooth(14338,14690,s.x)*14);
  background(s,cam,t);
  renderRoofs(s,cam,t);
  if(abs(s.x-BOUNDS.bell)<500)drum(BOUNDS.bell-cam,216,t);
  if(abs(s.x-BOUNDS.flight)<500)drum(BOUNDS.flight-cam,ledgeY(ROOFS[13],s.time),t);
  pillars(s,cam,t);ride(s,cam,t);portal(s,cam,t);
  items(s,cam,t);
  fx.streaks(s,cam);
  if(!s.crash)actor(s,s.x-cam,s.y,t,fx.land);
  fx.paint(s,cam);
  if(s.x<3690)nearBranches(cam,t);
  if(s.x<7860||s.x>13480)leaves(t,s.x,15);
}

function fangs(x,y,d,t,seed){
  at(x,y,1,d,0,()=>{
    // Iron, red binding cord and a row of hot teeth face the flight lane.
    const height=298;
    box(-13,0,26,height,'#100e25');
    box(-11,0,22,height,'#22203c');
    box(-7,0,14,height,'#312243');
    for(let j=0;j<9;j++){
      let a=j*36+28;
      box(-15,a,30,9,ink);box(-14,a+2,28,2,'#75203a');box(-12,a+6,24,1,'#c03830');
      poly('#521836',[0,a+11,-7,a+22,0,a+32,7,a+22]);
      poly('#130f25',[0,a+13,-5,a+22,0,a+30,5,a+22]);
      box(-1,a+19,2,6,'#ff6b29');
      if((j+seed)%3===0) {
        const wave=sin(t*6+j)*9;
        poly('#a81831',[-12,a,-30,a+1,-58,a+wave-5,-81,a+wave+1,-57,a+wave+3,-63,a+wave+5,-37,a+9,-12,a+7]);
        path('#f34224',[-12,a+2,-30,a+2,-58,a+wave-4,-81,a+wave]);
      }
    }
    for(let j=-2;j<=2;j++){
      const l=j*10,v=abs(j)*6-2;
      poly('#ad1e31',[l-8,27,l,v,l+8,27]);
      poly('#f64223',[l-6,23,l,v,l+5,23]);
      poly('#ffb335',[l-3,19,l,v,l+2,20]);
      line(l,v,l+1,v+6,bone);
    }
    box(-24,19,48,8,ink);box(-22,19,44,2,'#f65720');
    line(-19,27,19,27,'#9a2632');
    glow(0,8,32,'#ff3f1b70');
    for(let i=0;i<5;i++){
      const f=fract(t*1.6+i*.2);px(sin(f*TAU+seed)*18,15-f*22,gold);
    }
  });
}
function pillars(s,cam,t){
  for(const o of HOOPS){
    const x=o.x-cam;
    if(x< -60||x>W+90)continue;
    fangs(x,o.y-o.r,-1,t,o.x);
    fangs(x,o.y+o.r,1,t,o.x+1);
  }
}
function featherWing(x,y,t,up,v){
  const sweep=clamp(-v*.045,-6,6);
  const flutter=sin(t*12)*.36+.3;
  at(x,y,up?.89:1.14,up?-.82:1.21,up?.35:.08,()=>{
    glow(-16,-16,31,'#ff922161');
    for(let j=0;j<6;j++){
      const k=j/5,w=sin(t*7-k)*2.4,h=20+flutter*19+sweep;
      const tx=-54+23*k+6*flutter,ty=-h+k*(h-1)+w;
      const p=[1,0,-12,-14-11*flutter,-20-9*k,ty+11,tx,ty];
      ribbon('#d0331d',p,10);ribbon(j<3?'#ff7a17':'#ffb01d',p,8);
      const u=p.map((v,i)=>i%2?v-2:v);
      ribbon(j===0?'#fff19e':'#ffd843',u,3);
    }
  });
}
// A ridged section of the dragon's back. The same sinusoidal path is used to
// support the cat's feet and to place every obstacle and scale.
const scalePanel=art(74,122,()=>{
  for(let row=0;row<5;row++)for(let j=0;j<2;j++){
    let x=20+j*36+(row%2?-18:1),y=14+row*19;
    poly('#111126',[x-19,y-10,x+20,y-10,x+22,y+10,x+7,y+22,x-4,y+22,x-19,y+8]);
    poly(row%2?'#222640':'#21233c',[x-18,y-9,x+19,y-9,x+19,y+8,x+3,y+20,x-4,y+19,x-16,y+8]);
    poly('#303450',[x-17,y-9,x-13,y-4,x-10,y+8,x+3,y+18,x-4,y+18,x-16,y+7]);
    path('#473e58',[x-15,y+5,x-10,y+12,x-3,y+17]);
    path('#383b58',[x+13,y+8,x+4,y+13,x+2,y+14]);
  }
});
function spike(x,y,t) {
  glow(x,y-17,34,'#ff372188');
  // The antler tips dip down before springing into view at a safe distance.
  poly('#981534',[x-29,y+4,x-17,y-15,x-18,y-30,x-9,y-24,x-5,y-48,x+4,y-35,x+8,y-24,x+18,y-29,x+17,y-12,x+28,y+3]);
  poly('#ff4320',[x-27,y,x-18,y-11,x-18,y-30,x-10,y-23,x-11,y-12,x-5,y-48,x+2,y-36,x+4,y-12,x+17,y-28,x+13,y-11,x+21,y-1]);
  poly('#ffb329',[x-22,y,x-15,y-7,x-17,y-27,x-7,y-13,x-5,y-48,x,y-33,x+2,y-9,x+16,y-25,x+9,y-1]);
  poly('#fffaab',[x-9,y-17,x-5,y-48,x-3,y-34,x-5,y-14]);
  line(x-18,y-29,x-15,y-9,bone);line(x+17,y-28,x+7,y-7,bone);
  for(let j=0;j<5;j++){
    const f=fract(t*1.5+j*.2);
    fade(1-f,()=>box(x+17*sin(j*22+f*3),y-23-33*f,2,4,'#ffbd35'));
  }
}
function ride(s,cam,t) {
  if(s.x<10812)return;
  const approach=smooth(10812,11440,s.x);
  const eye=round(min(14470-cam,-320+approach*1320));
  const shift=round((1-approach)*96);
  const spacing=36;
  const yAt=x=>round(spineY(x+cam,s.time)+shift);
  if(eye>0){
    // Backlit frill flowing underneath the plates.
    for(let i=mod(-cam,spacing)-120;i<min(W+80,eye-30);i+=spacing){
      let y=yAt(i),u=sin(i*.06+t*4);
      const p=[i+14,y+69,i-18,y+85,i-40,y+102+u*22,i-73,y+93+u*12];
      ribbon('#b42131',p,52,0,12);ribbon('#ff5b20',p.map((k,j)=>j%2?k-6:k),35,0,12);
      ribbon('#ffb42c',p.map((k,j)=>j%2?k-9:k),12,0,12);
    }
    // A dark continuous silhouette below the moving plates.
    for(let x=0;x<min(eye,W);x+=4)box(x,yAt(x)+3,5,82,ink);
    for(let x=mod(-cam,spacing)-spacing;x<min(W+20,eye);x+=spacing){
      const y=yAt(x),y2=yAt(x+spacing),a=atan2(y2-y,spacing);
      at(x,y,1,1,a,()=>{
        c.drawImage(scalePanel,0,5,47,80,0,4,47,81);
        poly('#16172c',[0,11,16,-1,33,-1,48,11,39,26,26,28,14,19,5,28,-7,26]);
        poly('#332a46',[-1,8,15,1,30,2,40,7,23,15,12,12,-3,21]);
        poly('#664052',[0,4,14,0,30,0,32,3,7,9,-5,16]);
        path('#f1542a',[-5,7,12,0,30,0,34,3,38,0],3);
        path('#ffcd58',[-5,6,12,0,30,0,34,2]);
        path('#9e323c',[12,13,26,23,39,21]);
        path('#463852',[9,27,0,36,-5,46]);
      });
    }
  }
  if(eye<W+411&&eye> -244) {
    let jaw=.17+.15*sin(t*2)+.26*smooth(14150,14700,s.x);
    dragonHead(eye,round(235+sin(s.time*2)*4+shift),0,3.6,1,t*.85,jaw,.83);
    // Gold hairs trace the climb onto the head.
    if(s.x>14015)for(let x=14336;x<14652;x+=5){
      let y=spineY(x,s.time);
      line(x-cam,y,x-cam+5,spineY(x+5,s.time),'#fd9b31',2);
      if(x%4===1)sparkle(x-cam,y,2+sin(t*4+x*.04),'#fff082');
    }
  }
  for(const p of HORNS){
    const x=p-cam;
    if(x> -52&&x<W+53&&x<eye-122)spike(x,yAt(x),t);
  }
}
function portal(s,cam,t){
  const x=BOUNDS.sun-cam;
  if(x>W+190)return;
  const y=137;
  glow(x,y,177,'#ff9435c0');glow(x,y,120,'#fff9b9b0');
  for(let j=0;j<13;j++){
    const a=t*.7+TAU*j/13,w=.028+.015*sin(t+j),l=107+sin(t*4+j)*17;
    poly('#fff5b6a9',[x,y,x+cos(a-w)*l,y+sin(a-w)*l,x+cos(a+w)*l,y+sin(a+w)*l]);
  }
  disk(x,y,69,'#fa6926');disk(x,y,66,'#ffcb4c');disk(x,y,64,'#fffaac');
  disk(x,y,61,'#fffcd2');
  gate(x,y+68,1.44,['#641126','#da2820','#ff7324','#fff384']);
  glow(x,y,52,'#fffdf3ed');sparkle(x,y,17+3*sin(t*6),'#fff');
  for(let i=0;i<58;i++){
    const a=i*23.6+t*1.4,r=75+19*sin(t*2+i*17.2);
    sparkle(x+cos(a)*r,y+sin(a)*r,round(chance(i+49)*2.5),'#fffcae');
  }
}

let sunrise;
function summit(){
  const r=rng(452);
  return art(W,H,()=>{
    gate(541,239,2.21,['#31172a','#c63922','#fd7a30','#ffb53b']);
    bough(603,68,-1,54,260,1);
    maple(439,312,138,28,mapleColors[0],r);
    for(let i=0;i<10;i++)maple(r(5,280),267+r(0,47),r(33,64),r(20,42),mapleColors[1],r);
    for(let i=0;i<9;i++){
      const u=265+i*37;
      let y=223+r(10,57);
      box(u,y,41,133,'#301b30');
      poly('#120f20',[u-13,328,u-6,y+23,u+7,y,u+33,y-2,u+49,y+22,u+47,334]);
      line(u+9,y+1,u+21,y+24,'#602334',2);
      line(u+21,y+26,u+20,y+61,'#362239',3);
      maple(u,y-5,r(23,47),r(7,19),mapleColors[1],r);
    }
    box(328,223,255,27,'#321631');
    box(316,220,269,10,'#672333');box(312,217,272,5,'#bc4027');
    box(311,216,269,2,'#ff9133');box(311,216,269,1,'#ffe695');
    for(let i=0;i<9;i++){
      const x=336+i*33;
      box(x,220,2,8,'#29102c');box(x+5,219,15,1,'#f87727');
      disk(x+16,224,2,'#3c1022');px(x+16,223,'#e7802b');
      box(x+4,232,22,15,'#521931');box(x+8,234,14,9,'#ed582b');box(x+10,236,10,6,'#ffbe41');
    }
    bough(620,355,-1,63,987,1);bough(306,376,1,45,562,2);
    bough(-46,122,1,63,981,2);
    box(0,250,W,74,grad(0,250,0,324,'#100a1a00','#100a1ad5'));
  });
}
function kitten(x,y,t,face,white){
  const f=sin(t*4.33);
  const tail=bez([-3,-3,-13,-4,-9,-14,-15,-10+f*3],13);
  const a=white?'#ffeeac':fur,b=white?'#ba5a32':'#46304c';
  at(x,y,face*2,2,0,()=>{
    path(b,tail,2);path(a,tail.map((v,i)=>i%2?v-1:v),2);
    oval(-1,-4,5,5,a);box(-5,-2,10,3,a);box(-4,-2,3,2,b);
    if(white)path('#dd7a36',[-6,-5,-6,-2,-3,0,3,0,3,-2]);
    at(1,-10+f*.5,1,1,0,()=>{
      poly(a,[-5,2,-5,-7,-1,-4,2,-4,5,-7,5,1,3,4,-3,4]);
      poly(white?'#ffb147':'#633444',[-4,-5,-2,-3,-4,-3]);
      if(white)path('#d87437',[5,0,5,-7,2,-4,-1,-4,-5,-7,-5,-1]);
      line(-5,-7,-1,-4,'#eb7c3a');line(-1,-4,2,-4,'#ffb23c');
      box(2,-2,2,2,white?ink:'#ffdc54');box(5,0,1,1,'#d6512c');
      box(-4,3,8,2,white?'#d33120':'#fa6922');
    });
  });
}
function dawnScene(t){
  if(!sunrise)sunrise=summit();
  const a=smooth(.48,3.8,t);
  drawAir(3,771,t,360,229-115*a,72,45);
  flock(t,mod(197+t*16,810)-25,87,11);
  drawTown(3,771,82);
  blit(sunrise,0,0);
  lantern(469,129,1.51,t,true);
  const u=smooth(.55,1.45,t);
  if(u<1) {
    const x=170+191*u,y=216-(1-u)*201-62*sin(u*PI);
    at(x,y,2,2,0,()=>runningCat(0,0,0,t,'jump',180));
  }else seatedCat(361,215,2,t<2.65?1:-1,t,-3);
  for(let j=0;j<2;j++){
    const v=smooth(1.12+j*.43,2+j*.45,t);
    let x=lerp(611,405+34*j,v);
    kitten(x,215-(v<1?abs(sin(v*PI*5))*5:0),t+j,-1,j===1);
  }
  if(t>1.3&&t<4.05){
    const f=smooth(1.35,3.19,t);
    let y=191-75*f;
    glow(364,y,54,'#ffd129a8');sparkle(364,y,12+sin(t*16)*3,'#ffffcd');
  }
  for(let i=0;i<57;i++){
    const x=mod(chance(i*54)*W-t*(7+chance(i)*14),W);
    const y=mod(chance(i*71)*H+t*(3+chance(i)*8),H);
    if(i%3===0)mapleLeaf(x,y,2,'#e54523');
    else sparkle(x,y,sin(t*3+i)+1,'#fff29e');
  }
  if(t<1.3)fade(1-smooth(.13,1.3,t),()=>box(0,0,W,H,'#ffffd0'));
}
const pad2=v=>String(v).padStart(2,'0');
const clockText=sec=>floor(sec/60)+':'+pad2(floor(sec)%60)+'.'+pad2(floor(sec*100)%100);
function scoreScreen(s,t){
  box(0,0,340,H,grad(0,0,331,0,'#1c0d24fa','#27132ceb','#48153000'));
  const x=46;
  const perfect=s.take.size===notes.length;
  letters('DAYBREAK',x+1,71,'#a7222b',4,'left',4,1);
  letters('DAYBREAK',x,68,paper,4,'left',4,1);
  letters(perfect?'Every spark made it home.':'You brought back the sun.',x+2,108,'#ffda80',1,'left',1);
  const rows=[['LIGHT',s.take.size+' / '+notes.length],['TIME',clockText(s.elapsed)],['FALLS',String(s.falls)]];
  for(let i=0;i<3;i++){
    const y=141+i*19;
    letters(rows[i][0],x+2,y,'#ffb453',1,'left',2);
    letters(rows[i][1],x+154,y,paper,1,'right',2);
  }
  actionButton(x,211,158,'AGAIN',hover==='again',t);
  option(x,256,'TITLE SCREEN','home',158);
  cornerControls();
}

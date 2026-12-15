// The sky, cloud banks, three ranges of mountains and two scales of city move at
// different speeds. Reusing the same contours in each palette lets the sun set
// continuously, including over the mountains.
const palettes=[
  {sky:['#55375f','#c15362','#ff8453','#ffbd60','#ffe28b','#fff2bd'],
   haze:'#ffdb78',sun:'#fffbd7',glare:'#ffebb1',star:'#fff4ca',
   cloud:['#873454','#c3454c','#f56a46','#ffae51','#ffdb7c'],
   far:['#ee8053','#fba45e','#ffc46a'],middle:['#b84b50','#db6350','#ff9450'],near:['#6c3249','#a73d45','#da6042'],
   city:['#48263c','#682d40','#974041','#e96a42','#ffd274'],front:['#241b34','#3e243b','#702f3d','#e85b37','#ffba50']},
  {sky:['#201e4a','#563368','#b54467','#fa5961','#ff865a','#ffcd82'],
   haze:'#ff7951',sun:'#fff1ba',glare:'#ff9771',star:'#ffd7ba',
   cloud:['#43215c','#7d2d5b','#c33d59','#ff594b','#ffa550'],
   far:['#c05268','#e96369','#ff865e'],middle:['#88395f','#b24160','#ea6261'],near:['#512b50','#722954','#a23b55'],
   city:['#331e41','#532544','#7a2d4d','#d55044','#ffbb5e'],front:['#17162c','#311a39','#532241','#9f3044','#ff9859']},
  {sky:['#0e1434','#182757','#2a4684','#4279ae','#77bdcf','#dcdfb6'],
   haze:'#73c9f1',sun:'#e7feff',glare:'#9ee6ff',star:'#ffe7bf',
   cloud:['#151d4f','#243166','#344c89','#4b83b9','#acf1fa'],
   far:['#487ab0','#569bc4','#86bfd1'],middle:['#2f5387','#38639a','#5795b4'],near:['#202f5e','#243e70','#365685'],
   city:['#141d3d','#222955','#2b4472','#4972a1','#ffa146'],front:['#110f2a','#181e3f','#272d55','#396698','#ffce77']},
  {sky:['#346b9c','#6dabbd','#ffc27d','#ffdf8f','#ffedb3','#fffbdf'],
   haze:'#ffe1a7',sun:'#fffefa',glare:'#fffbd1',star:'#ffe7bf',
   cloud:['#84739b','#bf8496','#f19b81','#ffd38f','#fff4d5'],
   far:['#df9677','#faac75','#ffd68d'],middle:['#b36563','#cc8863','#ffc479'],near:['#69455a','#98565a','#d78659'],
   city:['#42304a','#703e4e','#975452','#ff885a','#ffe08a'],front:['#211d36','#443047','#783542','#fd753b','#ffdd7b']}
];
const worlds=[];
function air(p,v) {
  const r=rng(4898);
  return art(W,H,()=>{
    box(0,0,W,H,grad(0,-19,0,236,...p.sky));
    if(v===2||v===1){
      for(let i=0;i<230;i++){
        const x=r(0,W),y=r(0,185);
        fade((1-y/185)*r(.22,1)*(v===1?.32:1),()=>i%18?px(x,y,p.star):sparkle(x,y,2,p.star));
      }
    }
    for(let i=0;i<260;i++){
      let x=r(-100,W),y=r(15,213);
      box(x,y,r(8,116),1,r()>.5?'#ffedbb0a':'#7b224508');
    }
  });
}
function cloudPlane(p,band){
  const r=rng(1830+band*176);
  const C=p.cloud;
  return art(848,218,()=>{
    function cloud(x,y,w,h,tone){
      // Irregular scallops lit from below. Each bright ledge continues as a
      // wind-stretched wisp, leaving clear sky between the banks.
      const lumps=[];
      for(let i=-w;i<w;){
        let u=i/w,sz=max(2,h*r(.18,.75)*(1-u*u)+r(0,2));
        lumps.push([i,sz,r(.35,.88),r(0,.2)*h]); i+=r(3,sz*1.55+4);
      }
      const paint=(col,y0,s,b)=>{
        for(const [ix,size,ht,j] of lumps) {
          let a=size*s;
          oval(x+ix,y0-j-a*.27,a*1.3,a*ht,col);
        }
        box(x-w-b,y0-h*.15-1,w*2+2*b,h*.16+1,col);
      };
      paint(C[min(4,tone+2)],y+1,1,0);
      paint(C[tone+1],y,1.04,r(0,w*.55));
      paint(C[tone],y-h*.16,.97,r(0,w*.2));
      for(let i=0;i<w*.3;i++){
        const u=r(-1.4,1.4), yy=round(y+r(-h*.25,h*.21));
        box(x+u*w,yy,r(1,3+w*.3)*(1.4-abs(u))+1,1,yy>y||r()>.82?C[min(4,tone+2)]:C[tone+1]);
      }
    }
    if(!band) {
      for(let n=0;n<46;n++)cloud(r(12,835),r(67,207),r(10,61),r(1.1,6),2);
      for(let n=0;n<18;n++)cloud(r(15,820),r(-8,75),r(15,73),r(2,12),1);
    } else {
      [[45,64,105,42],[158,30,82,29],[280,-2,130,39],[563,18,73,19],[666,50,92,36],[788,19,60,14],[245,101,38,7],[536,91,52,9],[107,115,61,11],[716,114,61,13]].forEach(([x,y,w,h])=>cloud(x,y,w,h,y>68?2:y>28?1:0));
      for(let n=0;n<25;n++){
        let x=r(0,848),y=r(6,94);
        box(x,y,r(8,95),1,y>68?C[3]:C[2]);
      }
    }
  });
}
function mountainPlane(p,layer) {
  const width=864, cols=[p.far,p.middle,p.near][layer],r=rng(931+layer*567);
  const levels=[184,206,243],base=levels[layer],amp=[44,54,58][layer];
  const skyline=[];
  const freq=[5+layer,10+layer*2,20+layer*3,39,84,156,351];
  const noises=freq.map(n=>Array.from({length:n},()=>r(-1,1)));
  for(let i=0;i<width;i++){
    let v=0;
    for(let j=0;j<freq.length;j++){
      let t=i*freq[j]/width,k=floor(t),a=noises[j];
      v+=lerp(a[k],a[(k+1)%a.length],j<2?fract(t):ease(fract(t)))*pow(.53,j);
    }
    skyline.push(round(base+v*amp*.69));
  }
  return art(width,H,()=>{
    const g=grad(0,base-amp,0,base+amp,...cols);
    for(let i=0;i<width;i++){
      const y=skyline[i],h=r(1,11);
      box(i,y,1,H-y,g);
      const slope=skyline[mod(i-7,width)]-y;
      if(slope<-1&&r()>.2)fade(r(.15,.42),()=>box(i,y,1,h-slope*2,cols[2]));
      if(layer>0){
        const k=r(0,layer*2+2);
        if(r()>.36)line(i,y+1,i,y-k,cols[0]);
        if(k>4.5)poly(cols[0],[i,y-k-3,i-2,y,i+2,y]);
      }
    }
    for(let i=0;i<80;i++){
      const x=r(0,width),y=r(base-13,base+amp+10);
      fade(r(.04,.3),()=>box(x,y,r(2,75),r(1,3),cols[2]));
    }
  });
}
function pine(x,y,h,col,tip,r) {
  let dx=r(-.18,.18)*h;
  line(x,y,x+dx,y-h,col,max(1,round(h/15)));
  for(let i=0;i<9;i++){
    const t=i/10,u=x+dx*(1-t*.78),v=y-h*(1-t*.77),w=h*(.05+.33*t)*r(.6,1.4);
    line(u,v,u+(i%2?w:-w),v-h*.056,col,max(1,round(h/26)));
    oval(u+(i%2?w:-w)*.86,v-h*.06,w*.85+1,h*.07,col);
    line(u+(i%2?w:-w),v-h*.13,u+(i%2?w:-w)+r(-w,w),v-h*.13,tip);
  }
}
// Ridged tile roofs. Wide curved eaves, beams, brackets and paper windows stay
// legible in silhouette even on the smallest towers.
function eave(x,y,w,h,p,detail=0) {
  const a=w*.5,rim=p[2], tile=p[0], shade=p[1];
  for(let i=0;i<2;i++){
    const d=i?1:-1;
    let last=0;
    for(let j=0;j<=a;j++) {
      const t=j/a, top=y-h*pow(1-t,2.25)-h*.32*pow(t,8);
      const base=y+h*.25-h*.42*pow(t,5);
      box(x+j*d,top,1,max(1,ceil(base)-floor(top)+1),tile);
      if(detail&&j%2===0)box(x+j*d,base-1,1,2,shade);
      if(j&&abs(top-last)>1)line(x+(j-1)*d,last,x+j*d,top,rim);
      last=top;
      px(x+j*d,top,i?rim:shade);
      if(detail>1&&j%4===0)line(x+j*d,base-3,x+j*d,base-1,rim);
    }
    line(x+d*(a-2),y-h*.26,x+d*(a+2),y-h*.44,tile,2);
    px(x+d*(a+2),y-h*.44,p[3]);
    if(detail)for(let j=1;j<4;j++)box(x+d*(a*.73-j)-1,y+1,2,j+1,shade);
  }
}
function pagoda(x,y,w,n,p,r,detail=1) {
  let step=w*.27;
  box(x-w*.2,y-step*n,w*.4,step*n,p[0]);
  for(let i=0;i<n;i++){
    let z=w*(1-i*.083),v=y-i*step;
    const t=i===n-1;
    box(x-z*.25,v-step,z*.5,step,p[0]);
    box(x-z*.21,v-step*.55,z*.42,step*.42,p[1]);
    const k=max(2,round(z*.067));
    for(let j=-3;j<=3;j++){
      let u=x+j*k;
      if(r()>.39)box(u-k*.3,v-step*.45,max(1,k*.6),step*.31,r()>.5?p[4]:p[3]);
      line(u-k*.5,v-step*.6,u-k*.5,v,p[0]);
    }
    box(x-z*.32,v-1,z*.64,2,p[0]);
    if(detail){
      line(x-z*.3,v-step*.26,x+z*.3,v-step*.26,p[2]);
      for(let j=-4;j<5;j++)line(x+k*j,v-3,x+k*j,v,p[0]);
    }
    eave(x,v-step,z,t?step*1.32:step*.64,p,detail);
  }
  const roof=y-n*step-step*1.3;
  line(x,roof+1,x,roof-w*.41,p[0]);
  for(let j=0;j<5;j++)box(x-w*.045+j*.22,roof-j*step*.21,max(1,w*.1-j*.44),1,p[0]);
  disk(x,roof-w*.34,w*.023,p[0]);
  px(x,roof-w*.43,p[4]);
}
function town(p,front) {
  const width=1152,cols=front?p.front:p.city,r=rng(front?45789:7304);
  return art(width,H,()=>{
    const ys=[];
    for(let i=0;i<width;i++){
      const y=front?272+sin(i*TAU/384)*21+cos(i*TAU/144)*6:240+sin(i*TAU/288)*14+cos(i*TAU/192)*11;
      ys.push(round(y));
      box(i,y+r(-4,3),1,330-y,cols[0]);
    }
    for(let i=0;i<98;i++){
      const x=floor(r(0,width));
      pine(x,ys[x]+r(0,18),r(5,front?41:24),cols[1],cols[2],r);
    }
    const towers=front?[[82,78,4],[965,61,3],[703,53,3]]:[[25,32,3],[192,45,4],[302,39,5],[507,49,4],[612,25,3],[800,39,6],[1003,34,3],[1090,47,4]];
    for(const [x,w,n] of towers)pagoda(x,ys[x]+6,w,n,cols,r,front?2:1);
    for(let row=0;row<3;row++){
      for(let i=-31;i<width+32;){
        const x=round(i),w=round(r(26,66)*(front?1.45:.9)),y=ys[mod(x,width)]+row*16+r(-10,14),ht=r(15,36);
        box(x-w*.38,y,w*.76,ht,cols[0]);
        box(x-w*.35,y,w*.7,ht*.38,cols[1]);
        for(let j=-3;j<4;j++){
          if(r()<.5)box(x+j*w*.082,y+ht*.22,w*.046,ht*.13,cols[r()>.73?4:3]);
        }
        eave(x,y,w,w*r(.17,.32),cols,front?2:1);
        if(r()<.4)pine(x+w*.42,y+20,r(14,front?42:32),cols[0],cols[1],r);
        i+=w*r(.6,.94);
      }
    }
    if(!front)box(0,192,width,130,grad(0,192,0,315,cols[2]+'00',cols[2]+'be'));
    else box(0,250,width,80,grad(0,250,0,318,cols[0]+'00',cols[0]));
  });
}
function landscape(v){
  if(worlds[v])return worlds[v];
  const p=palettes[v];
  return worlds[v]={air:air(p,v),sun:art(398,398,()=>{
    glow(199,199,199,p.haze+'d0');glow(199,199,133,p.glare+'bf',.43);
    disk(199,199,82,p.glare);disk(199,199,81,p.sun);
  }),wind:[cloudPlane(p,0),cloudPlane(p,1)],mtn:[0,1,2].map(i=>mountainPlane(p,i)),town:[town(p,false),town(p,true)]};
}
function drawAir(v,cam,tm,sx,sy,sr,alt){
  const a=landscape(v);
  blit(a.air,0,0);
  const k=sr/82,ww=round(398*k);
  c.drawImage(a.sun,round(sx-199*k),round(sy-199*k),ww,ww);
  fade(.61,()=>tile(a.wind[0],-cam*.026-tm*1.23,alt*.05));
  tile(a.wind[1],-cam*.042-tm*2.33,alt*.07);
  tile(a.mtn[0],-cam*.048,alt*.13);
  fade(.9,()=>tile(a.mtn[1],-cam*.083,alt*.21));
}
function drawTown(v,cam,alt){
  const a=landscape(v);
  tile(a.mtn[2],-cam*.136,alt*.29);
  tile(a.town[0],-cam*.21,alt*.47);
  tile(a.town[1],-cam*.39,alt*.68);
}
function flock(t,x0,y0,n=9,d=1) {
  for(let i=0;i<n;i++){
    const x=x0+d*(i*9+sin(i*7)*7),y=y0+abs(i-4)*2+7*sin(i*34.42+t*.81);
    const f=sin(t*7+i*1.8),col='#42243bd4';
    line(x,y,x-2,y-f*2,col);line(x+1,y,x+3,y-f*2,col);px(x,y+1,col);
  }
}

function mapleLeaf(x,y,size,col){
  if(size<2){line(x,y,x+1,y-1,col);return}
  poly(col,[x-size,y,x-size*.6,y+size*.7,x,y+size*.45,x+size*.45,y+size*.66,x+size,y-.3*size,x+.36*size,y-.12*size,x+.38*size,y-size,x-.07*size,y-.48*size,x-size*.85,y-size*.7,x-size*.61,y-size*.24]);
}
const mapleColors=[
 ['#170f22','#311429','#551731','#981b2f','#d12b22','#fe5b1b','#ffab32'],
 ['#130e20','#221128','#3b1429','#65162f','#b8212a','#e93216','#ff6534'],
 ['#0b0c1a','#100e20','#221327','#411631','#792044','#b42839','#e94629']
];
function maple(x,y,w,h,colors,r){
  // Clusters of leaflets, with light catching each outer edge.
  const groups=[];
  for(let i=0;i<round(w*h*.023)+5;i++){
    const a=r(0,TAU),l=sqrt(r()),size=r(2,max(5,min(w,h)*.44));
    groups.push([x+cos(a)*l*w,y+sin(a)*l*h,size,r()]);
  }
  groups.sort((a,b)=>a[1]-b[1]);
  for(const [u,v,d,k] of groups){
    const z=floor(clamp(1.6+1.2*(y-v)/h+k*2.15,0,4));
    oval(u,v,d,d*.6,colors[max(0,z-1)]);
    for(let i=0;i<d*3;i++){
      const a=r(0,TAU),l=sqrt(r())*d*1.38,X=u+cos(a)*l,Y=v+sin(a)*l*.68;
      const q=clamp(z+(Y<v-d*.36?1:0)+floor(r(-1.6,1.1)),0,6);
      mapleLeaf(X,Y,r(.6,2.5),colors[q]);
      if(r()>.72)line(X,Y-1,X-2,Y-1,colors[min(6,q+1)]);
    }
  }
}
function bough(x,y,dir,size,seed,shade=0){
  const r=rng(seed), cc=mapleColors[shade];
  function fork(x0,y0,a,len,w,level){
    const x1=x0+cos(a)*len*dir, y1=y0+sin(a)*len;
    const shoulder=x0+(x1-x0)*.47+(r()-.5)*len*.29,elbow=y0+(y1-y0)*.44+r(-.24,.18)*len;
    ribbon(cc[0],[x0,y0,shoulder,elbow,shoulder,elbow,x1,y1],w,w*.7,12);
    line(x0,y0,shoulder,elbow,cc[1],max(1,round(w/4)));
    line(shoulder,elbow,x1,y1,cc[0],max(1,round(w*.35)));
    if(level>0){
      fork(x1,y1,a+r(.35,.89),len*r(.54,.83),w*.55,level-1);
      fork(x1,y1,a-r(.25,.84),len*r(.57,.8),w*.66,level-1);
      if(level===3)fork(x1,y1,a+.15,len*.83,w*.65,level-1);
    }else maple(x1,y1,size*r(.29,.58),size*r(.14,.26),cc,r);
  }
  fork(x,y,-.8,size,size*.26,3);
}
function lantern(x,y,z,t,night=false){
  const k=sin(x+t*2.4)*.09;
  at(x,y,z,z,k,()=>{
    glow(0,9,22,night?'#ff6f2374':'#ff55234d');
    box(-1,13,2,9,'#b22729');box(-2,17,4,3,'#ed5227');line(0,22,-1,24,'#ffb936');
    oval(0,7,6,8,'#ab1d24');oval(-1,7,5,7,'#fa3d17');oval(-1,7,4,6,'#ff861d');oval(-1,7,2,6,'#ffce44');
    for(let i=0;i<5;i++)box(-5,1+i*3,11,1,'#87142a70');
    box(-4,-2,9,3,coal);box(-3,14,7,2,coal);line(-3,1,3,1,'#ffe568');px(-3,4,'#ffeb83');
    glow(-1,7,11,'#ffb42d55');
  });
}
function gate(x,y,s,p){
  at(x,y,s,s,0,()=>{
    const [a,b,d,e]=p;
    for(const u of [-37,37]){
      box(u-5,-83,10,84,a);box(u-4,-83,6,84,b);box(u+2,-79,1,72,d);
      box(u-6,-12,12,12,a);box(u-6,-13,12,2,d);
      box(u-8,-84,16,5,a);box(u-6,-79,12,5,b);
    }
    box(-52,-66,104,6,a);box(-52,-66,104,4,b);box(-52,-67,104,1,d);
    box(-6,-83,12,20,a);box(-5,-81,10,17,d);box(-4,-80,8,15,a);box(-2,-78,4,10,b);
    const arc=bez([-67,-94,-33,-86,33,-86,67,-94]);
    path(a,arc.map((v,i)=>i%2?v+5:v),7);
    path(b,arc.map((v,i)=>i%2?v+3:v),6);
    path(d,arc.map((v,i)=>i%2?v+2:v),2);
    path(a,arc,5);path(e,arc.map((v,i)=>i%2?v-3:v));
    path(a,bez([-35,-61,-20,-51,20,-51,35,-61]));
    for(let i=-2;i<=2;i++){
      const dx=i*12,dy=-53-abs(i)*2;
      path(d,[dx,dy,dx+1,dy+4,dx-1,dy+5,dx,dy+7],2);
    }
  });
}
function bigRoof(){
  const r=rng(135);
  const g=art(W,H,()=>{
    const top=x=>round(211+21*(1-Math.exp(-(x-316)/29))+.019*(x-316));
    // Carved wood, horizontal ledges and warm backlit windows below the eave.
    box(371,254,227,80,'#1d1023');
    for(let x=383;x<W;x+=39){
      box(x,284,28,44,'#601f2c');box(x+2,286,24,42,grad(0,286,0,325,'#ce3720','#fb7223','#ffbd4a'));
      for(let j=0;j<4;j++)box(x+5+j*6,286,2,44,'#4b1824');
      for(let j=0;j<6;j++)box(x+1,287+7*j,26,2,'#4b1824');
      box(x-4,275,5,50,'#391327');box(x-2,275,1,50,'#9e2927');
      glow(x+13,307,34,'#fe56162c');
    }
    for(let x=357;x<W;x+=45){
      const y=top(x)+28;
      box(x-5,y,23,10,'#391129');
      box(x-8,y+4,26,4,'#6e1b2f');
      box(x-3,y+5,17,1,'#b32f2c');
      box(x,y+7,9,10,'#541627');
      box(x+3,y+8,2,8,'#ac2e24');
      box(x-1,y+15,16,4,ink);
    }
    box(370,276,245,6,'#43142a');box(372,281,235,2,'#901e26');
    poly('#100f20',[315,211,347,251,374,267,580,278,585,241,364,235]);
    for(let x=316;x<W+1;x++){
      const y=top(x),b=round(9+min(32,(x-316)*.46));
      box(x,y,1,b,'#18132a');
      box(x,y+b-6,1,3,'#411429');
      if(x%3)box(x,y+b-6,1,1,'#90212b');
      box(x,y+b-11,1,2,'#361729');
      if(x%7<3)box(x,y+b-16,1,5,'#4f2436');
    }
    for(let x=317;x<W+90;x++){
      const y=top(x);
      box(x,y,1,14,'#161326');box(x,y+1,1,3,'#461c30');
      box(x,y,1,1,x%11?'#db4926':'#ffad46');
      if(x%3===1)box(x,y+7,1,3,'#291c34');
    }
    for(let i=0,x=316;x<W+8;x+=10,i++){
      const y=top(x);
      disk(x,y+5,5,fur);disk(x,y+4,4,'#493047');disk(x,y+5,4,'#261d35');
      disk(x,y+5,2,'#131424');px(x-1,y+4,'#935143');
      line(x-2,y+1,x+2,y,'#fd6925');
      if(i>3) {
        const u=x-4,v=y+15;
        box(u,v,9,2,ink);box(u,v+2,6,2,'#391e33');line(u,v+2,u+3,v+2,'#733141');
      }
    }
    poly(ink,[305,202,312,209,321,211,330,224,315,218,308,214]);
    path('#ffa03b',[305,202,312,208,322,211,331,216]);
    disk(316,215,6,ink);disk(316,215,4,'#582435');disk(316,215,3,'#22182c');
    path('#fd922f',[314,213,316,212,318,213,319,215]);
    for(let i=0;i<80;i++){
      let x=r(318,W);px(x,top(x)+r(2,8),r()>.5?'#7b3142':'#f15125');
    }
  });
  return g;
}
let titleFrame;
function makeTitleFrame(){
  const r=rng(4814);
  const a=art(W,H,()=>{
    // A second gate, very close to camera on the shaded side of the hill.
    gate(15,290,2.68,['#27132b','#8a252c','#d14828','#ff8b35']);
    box(0,0,336,H,grad(0,0,321,0,'#19132cb0','#381a3393','#6d2a3900'));
    for(let i=0;i<28;i++){
      let x=r(-5,305);
      maple(x,280+x*.1+r(-36,30),r(23,62),r(19,44),mapleColors[x<172?2:0],r);
    }
    bough(-24,111,1,73,682,1);bough(-33,101,1,62,956,2);
    bough(11,341,1,50,805,2);
    maple(272,323,54,28,mapleColors[2],r);
    box(0,0,318,H,grad(0,0,318,0,'#100c2277','#100c2236','#100c2200'));
    box(0,251,W,73,grad(0,251,0,324,'#0b081700','#0b0918cc'));
    box(0,0,W,50,grad(0,0,0,50,'#170c272e','#230c2700'));
  });
  const b=bigRoof();
  const front=art(W,H,()=>{
    bough(607,351,-1,53,929,1);
    maple(503,318,33,9,mapleColors[2],r);
    maple(434,337,71,19,mapleColors[2],r);
    maple(343,327,44,15,mapleColors[1],r);
  });
  titleFrame={a,b,front};
}
function leaves(t,vel=0,count=40){
  const colors=['#f23125','#ff871f','#ffc740','#ec3623','#a2142b'];
  for(let i=0;i<count;i++){
    const z=chance(i+80);
    const x=mod(chance(i)*640-t*(14+z*32)-vel*(.31+z)+sin(t+i)*9,640)-32,
          y=mod(chance(i+130)*360+t*(6+z*22)+9*sin(t*1.5+z*30123),360)-18;
    const l=1+1.8*z;
    if(z<.35)px(x,y,'#ffd074');
    else if(sin(t*4+i*5)>.3)line(x-l,y+1,x+l,y-1,colors[i%5]);
    else mapleLeaf(x,y,l,colors[i%5]);
  }
}
function titleScene(t,launch=0) {
  if(!titleFrame)makeTitleFrame();
  drawAir(0,0,t,378,141,100,68);
  flock(t,mod(175+t*12,824)-64,94);
  at(-67*launch,9*launch,1,1,0,()=>titleDragon(t));
  drawTown(0,144,88);
  blit(titleFrame.a,0,0);
  blit(titleFrame.b,0,0);
  for(let i=0;i<3;i++){
    const x=361+i*82,y=264+i*4;
    line(x,y-7,x,y+6,ink,2);lantern(x,y+5,1.56,t,true);
  }
  blit(titleFrame.front,0,0);
  if(launch<.09)seatedCat(340,224,2,1,t,-3);
  else {
    const u=clamp((launch-.09)/.82);
    at(340+234*u,224-86*sin(u*PI)+19*u,2,2,0,()=>runningCat(0,0,u,t,'jump',u>.5?80:-180));
    glow(341+234*u,197-86*sin(u*PI)+19*u,56,'#ffb93688');
  }
  leaves(t,0,39);
}

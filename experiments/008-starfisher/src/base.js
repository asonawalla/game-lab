// The view is one small pixel grid. Still scenery is painted once per location.
const root = document.getElementById('game'), view = document.getElementById('sea');
const actions = document.getElementById('actions'), desc = document.getElementById('description');
const news = document.getElementById('news'), main = view.getContext('2d', {alpha:false});
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let calm = motionQuery.matches;
const PI = Math.PI, TAU = PI*2;
const {sin,cos,abs,sqrt,floor,ceil,round,min,max,hypot,atan2} = Math;
const clamp = (n,lo,hi) => max(lo,min(n,hi));
const mix = (a,b,f) => a+(b-a)*f;
const ease = t => (t=clamp(t,0,1), t*t*(3-2*t));
function seeded(n) {
  return () => { n = Math.imul(1664525,n)+1013904223|0; return (n>>>0)/4294967296; };
}
const rand = (a,b) => mix(a,b,Math.random());
const pick = a => a[floor(Math.random()*a.length)];
function tint(a,b,t) {
  const v = n => parseInt(n.slice(1),16), va=v(a), vb=v(b);
  const chan = k => round(mix(va>>k&255, vb>>k&255, clamp(t,0,1)));
  return '#'+(0x1000000+chan(16)*65536+chan(8)*256+chan(0)).toString(16).slice(1);
}
let W=480,H=270,mid=240,portrait=false,compact=false,water=82,ground=256;
let ctx=main, screen='title', modal='', prevModal='', game=null;
let time=0, anim=0, dirty=true, pointerType='mouse';
let seedColor=0, muted=false, quietMusic=false;
const ink='#13132f', deep='#201e42', rim='#5c5386', parchment='#fff0c5';
const white='#fffbea', gold='#ffd46b', orange='#ff9956', mint='#63f7d4', rose='#ff8aa0';
const memoryKey='starfisher.1';
let archive={fur:0,sound:true,music:true,best:0,seen:0,records:[],trips:0};
try {
  const data=JSON.parse(localStorage.getItem(memoryKey));
  if(data && typeof data==='object') {
    archive.fur=Number(data.fur)&3;
    archive.sound=data.sound!==false; archive.music=data.music!==false;
    archive.best=clamp(Number(data.best)||0,0,99999999);
    archive.seen=Number(data.seen)|0; archive.trips=Number(data.trips)|0;
    if(Array.isArray(data.records)) archive.records=data.records.slice(0,5).map(n=>Number(n)||0);
  }
} catch {}
function save() { try { localStorage.setItem(memoryKey,JSON.stringify(archive)); } catch {} }
seedColor=archive.fur; muted=!archive.sound; quietMusic=!archive.music;
function announce(s){news.textContent=s}
function tile(w,h,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=max(1,round(w)); canvas.height=max(1,round(h));
  const old=ctx; ctx=canvas.getContext('2d'); ctx.imageSmoothingEnabled=false;
  if(paint) paint(ctx);
  ctx=old;
  return canvas;
}
function paste(a,x,y,w=a.width,h=a.height) {ctx.drawImage(a,round(x),round(y),round(w),round(h))}
function rect(x,y,w,h,c) {
  if(!w||!h)return;
  ctx.fillStyle=c; ctx.fillRect(round(x),round(y),round(w),round(h));
}
function dot(x,y,c) {ctx.fillStyle=c;ctx.fillRect(round(x),round(y),1,1)}
function alpha(a) {ctx.globalAlpha=clamp(a,0,1)}
function opacity(a,fn){const old=ctx.globalAlpha;alpha(a*old);fn();alpha(old)}
function line(x,y,X,Y,c,t=1) {
  const n=max(1,ceil(max(abs(x-X),abs(y-Y))));
  ctx.fillStyle=c;
  for(let i=0;i<=n;i++)ctx.fillRect(round(mix(x,X,i/n)),round(mix(y,Y,i/n)),t,t);
}
function path(p,c,t=1) {
  for(let i=0;i<p.length-2;i+=2)line(p[i],p[i+1],p[i+2],p[i+3],c,t);
}
function poly(p,c) {
  let hi=-10000,lo=10000;
  for(let i=1;i<p.length;i+=2) {hi=max(hi,p[i]);lo=min(lo,p[i])}
  for(let y=round(lo);y<=round(hi);y++) {
    const a=[];
    for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
      const py=p[i+1],qy=p[j+1];
      if((py>y)!=(qy>y))a.push(round(mix(p[i],p[j],(y-py)/(qy-py))));
    }
    a.sort((u,v)=>u-v);
    for(let i=0;i<a.length;i+=2)rect(a[i],y,a[i+1]-a[i]+1,1,c);
  }
}
function disc(x,y,r,c,ry=r) {
  x=round(x);y=round(y);r=round(r);ry=round(ry);
  if(ry<=0){rect(x-r,y,r*2+1,1,c);return}
  ctx.fillStyle=c;
  for(let i=-ry;i<=ry;i++){
    const d=round(r*sqrt(max(0,1-(i*i)/((ry+.18)*(ry+.18)))));
    ctx.fillRect(x-d,y+i,2*d+1,1);
  }
}
function ring(x,y,r,c,ry=r) {
  const n=ceil(7*max(ry,r));
  for(let i=0;i<n;i++)dot(x+r*cos(i*TAU/n),y+ry*sin(i*TAU/n),c);
}
function glow(x,y,r,c,a=1) {
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,c);g.addColorStop(1,c+'00');
  opacity(a,()=>rect(x-r,y-r,2*r,2*r,g));
}
function gradient(y,Y,colors) {
  const g=ctx.createLinearGradient(0,y,0,Y);
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
  return g;
}
function sprite(rows,palette) {
  return tile(max(...rows.map(s=>s.length)),rows.length,()=>{
    rows.forEach((s,y)=>[...s].forEach((p,x)=>{if(palette[p])dot(x,y,palette[p])}));
  });
}
function blit(pic,x,y,flip=false,scale=1) {
  if(!flip){paste(pic,x,y,pic.width*scale,pic.height*scale); return}
  ctx.save();ctx.translate(round(x)+round(pic.width*scale),round(y));ctx.scale(-1,1);
  paste(pic,0,0,pic.width*scale,pic.height*scale);ctx.restore();
}
function shine(x,y,size,c=white,b=gold) {
  x=round(x);y=round(y);
  if(size>=3){
    rect(x-1,y-1,3,3,b);
    rect(x,y-size-1,1,size*2+3,b);rect(x-size,y,2*size+1,1,b);
    rect(x,y-size+1,1,2*size-1,c);rect(x-size+2,y,2*size-3,1,c);
  }else if(size>0){rect(x,y-size,1,size*2+1,b);rect(x-size,y,size*2+1,1,b)}
  dot(x,y,c);
}
const starImage=sprite([
  '....d....','...dyd...','...dyd...','dddywyddd','dywyyyyyd','.dyyyyyd.','..dyyyd..','..dydyd..','.ddd.ddd.'
],{d:'#ad4937',y:'#ffcf46',w:'#fff7b1'});
function star(x,y,s=1){blit(starImage,x-round(4.5*s),y-round(4.5*s),false,s)}
function box(x,y,w,h,c,cut=2) {
  x=round(x);y=round(y);w=round(w);h=round(h);
  rect(x,y+cut,w,h-2*cut,c);
  for(let i=0;i<cut;i++){
    rect(x+cut-i,y+i,w-(cut-i)*2,1,c);
    rect(x+cut-i,y+h-1-i,w-(cut-i)*2,1,c);
  }
}
function panel(x,y,w,h,c=deep,edge=rim) {
  box(x,y+2,w,h,ink,4);box(x,y,w,h,ink,4);box(x+1,y+1,w-2,h-2,edge,3);
  box(x+2,y+2,w-4,h-4,c,2);
  rect(x+5,y+1,w-10,1,tint(edge,white,.24));
}
function pad(n) {return String(n).padStart(2,'0')}
function clockText(n){const t=max(0,ceil(n));return floor(t/60)+':'+pad(t%60)}

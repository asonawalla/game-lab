// One world unit is one pixel. All the scenery is drawn once, on small transparent planes.
const W=576,H=324, TAU=Math.PI*2, PI=Math.PI;
const view=document.getElementById('view'), display=view.getContext('2d',{alpha:false});
let c=display;
const {sin,cos,hypot,abs,floor,ceil,round,min,max,pow,sqrt,atan2}=Math;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
const lerp=(a,b,t)=>a+(b-a)*t;
const fract=x=>x-floor(x);
const mod=(x,n)=>(x%n+n)%n;
const ease=t=>t*t*(3-2*t);
const smooth=(a,b,t)=>ease(clamp((t-a)/(b-a)));
const pulse=(a,b,x,s=0.5)=>smooth(a,a+s,x)*smooth(b,b-s,x);
const mix=(a,b,t)=> {
  const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16), v=i=>round(lerp((x>>i)&255,(y>>i)&255,t));
  return '#'+((1<<24)+(v(16)<<16)+(v(8)<<8)+v(0)).toString(16).slice(1);
};
function rng(seed) {
  return (a=0,b=1)=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return a+(b-a)*(seed/4294967296);
  };
}
const chance=(n)=>fract(sin(n*12.9898+18.78)*43758.5453);
function surface(w,h){
  const el=document.createElement('canvas');
  el.width=ceil(w); el.height=ceil(h);
  return el;
}
function on(el,draw){
  const was=c;
  c=el.getContext('2d'); c.imageSmoothingEnabled=false;
  draw();c=was;
}
function art(w,h,draw){
  const el=surface(w,h); on(el,draw);return el;
}
function at(x,y,scaleX,scaleY,angle,draw) {
  c.save();c.translate(round(x),round(y));c.rotate(angle);c.scale(scaleX,scaleY);draw();c.restore();
}
function fade(a,draw){
  if(a<=0.002)return;
  const old=c.globalAlpha;
  c.globalAlpha=old*min(1,a);draw();c.globalAlpha=old;
}
function blit(im,x,y){c.drawImage(im,round(x),round(y))}
function tile(im,x,y,width=W){
  for(let i=round(mod(x,im.width))-im.width;i<width;i+=im.width)blit(im,i,y);
}
const px=(x,y,col)=>{c.fillStyle=col;c.fillRect(round(x),round(y),1,1)};
function box(x,y,w,h,col){
  c.fillStyle=col;c.fillRect(round(x),round(y),round(w),round(h));
}
function grad(x1,y1,x2,y2,...stops){
  const g=c.createLinearGradient(x1,y1,x2,y2);
  stops.forEach((s,i)=>Array.isArray(s)?g.addColorStop(...s):g.addColorStop(i/(stops.length-1),s));
  return g;
}
function glow(x,y,r,col,edge=0) {
  const g=c.createRadialGradient(x,y,r*edge,x,y,r);
  g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function oval(x,y,w,h,col){
  c.fillStyle=col;
  x=round(x);y=round(y);h=max(0,round(h));
  if(!h){c.fillRect(x-round(w),y,round(w)*2+1,1);return}
  for(let i=-h;i<=h;i++){
    const span=round(w*sqrt(1-(i*i)/((h+0.15)*(h+0.15))));
    c.fillRect(x-span,y+i,2*span+1,1);
  }
}
const disk=(x,y,r,col)=>oval(x,y,r,r,col);
function line(x0,y0,x1,y1,col,k=1){
  x0=round(x0);y0=round(y0);x1=round(x1);y1=round(y1);
  let dx=abs(x1-x0),sx=x0<x1?1:-1,dy=-abs(y1-y0),sy=y0<y1?1:-1,err=dx+dy;
  c.fillStyle=col;
  const d=floor(k/2);
  while(true){
    c.fillRect(x0-d,y0-d,k,k);
    if(x0===x1&&y0===y1)break;
    const e=2*err;
    if(e>=dy){err+=dy;x0+=sx}
    if(e<=dx){err+=dx;y0+=sy}
  }
}
function path(col,pts,k=1){
  for(let i=2;i<pts.length;i+=2)line(pts[i-2],pts[i-1],pts[i],pts[i+1],col,k);
}
// Non-antialiased scanline polygon fill keeps silhouettes crisp at any zoom.
function poly(col,pts){
  let lo=1e5,hi=-1e5;
  for(let j=1;j<pts.length;j+=2){lo=min(lo,pts[j]);hi=max(hi,pts[j])}
  c.fillStyle=col;
  const cuts=[];
  for(let y=ceil(lo);y<hi;y++){
    cuts.length=0;
    for(let j=0,i=pts.length-2;j<pts.length;i=j,j+=2) {
      const y1=pts[i+1],y2=pts[j+1];
      if((y1<=y&&y<y2)||(y2<=y&&y<y1)){
        const x=ceil(pts[i]+(pts[j]-pts[i])*(y-y1)/(y2-y1));
        let n=cuts.length;
        while(n&&cuts[n-1]>x){cuts[n]=cuts[n-1];n--}
        cuts[n]=x;
      }
    }
    for(let j=1;j<cuts.length;j+=2)c.fillRect(cuts[j-1],y,cuts[j]-cuts[j-1],1);
  }
}
function bez(p,n=28){
  const out=[];
  for(let i=0;i<=n;i++){
    const t=i/n,s=1-t;
    for(let j=0;j<2;j++)out.push(s*s*s*p[j]+3*s*s*t*p[2+j]+3*s*t*t*p[4+j]+t*t*t*p[6+j]);
  }
  return out;
}
function ribbon(col,p,start,end=0,n=28){
  const pts=bez(p,n),a=[],b=[];
  for(let i=0;i<=n;i++){
    const u=max(i-1,0)*2,v=min(i+1,n)*2,dx=pts[v]-pts[u],dy=pts[v+1]-pts[u+1];
    const k=lerp(start,end,i/n)/(hypot(dx,dy)||1)/2;
    a.push(pts[i*2]+dy*k,pts[i*2+1]-dx*k);
    b.unshift(pts[i*2]-dy*k,pts[i*2+1]+dx*k);
  }
  poly(col,a.concat(b));
}
function chamfer(x,y,w,h,d,col){
  box(x+d,y,w-2*d,h,col);
  for(let i=0;i<d;i++){
    box(x+i,y+d-i,1,h-2*d+2*i,col);box(x+w-1-i,y+d-i,1,h-2*d+2*i,col);
  }
}
function sparkle(x,y,r,col){
  x=round(x);y=round(y);r=round(r);
  if(r<1)return;
  line(x-r+1,y,x+r-1,y,col);line(x,y-r,x,y+r,col);
  if(r>=4)box(x-1,y-1,3,3,col);
}

/* Sinking Island: every picture in the game, drawn by code. One square is a 100 unit box; light comes from the upper left. */
var Art = (function () {
'use strict';
const rnd = seed=>{let t=seed*2654435761>>>0;return()=>{t=t+0x6D2B79F5>>>0;let x=Math.imul(t^t>>>15,1|t);x=x+Math.imul(x^x>>>7,61|x)^x;return((x^x>>>14)>>>0)/4294967296}};
const f1 = n=>Math.round(n*10)/10;
const line = p=>p.map(q=>f1(q[0])+' '+f1(q[1])).join('L');
const poly = p=>'M'+line(p)+'Z';
const move = (p,dx,dy)=>p.map(q=>[q[0]+dx,q[1]+dy]);
const svg = (inner,cls='')=>`<svg viewBox="0 0 100 100" class="${cls}" aria-hidden="true">${inner}</svg>`;

/* ===== tile outline: straight where land continues, soft and rounded where it meets the sea =====
   One tile is a 100 unit square. Returns the four edges as point lists, clockwise. */
const H = 27;                      // cliff height
function coast(c,r,land){
  const R=rnd(c*31+r*7+5), I=3.5, w=(dx,dy)=>!land(c+dx,r+dy);
  const N=w(0,-1),E=w(1,0),S=w(0,1),W=w(-1,0);
  // corner kinds: 'round' both sides water, 'in' inner corner, 'flat' coast runs on, 'full' both land
  const kind=(a,b,d)=>a&&b?'round':!a&&!b?'full':d?'flat':'in';
  const K=[kind(W,N,w(-1,-1)),kind(N,E,w(1,-1)),kind(E,S,w(1,1)),kind(S,W,w(-1,1))];
  const D=[w(-1,-1),w(1,-1),w(1,1),w(-1,1)];
  const rad=i=>D[i]?30:17, O=.7;
  // each side is built along its own axis t (0..100) with outward offset u, then turned into place
  const place=[(t,u)=>[t,-u],(t,u)=>[100+u,t],(t,u)=>[100-t,100+u],(t,u)=>[-u,100-t]];
  const wet=[N,E,S,W], out=[];
  for(let i=0;i<4;i++){
    const a=i,b=(i+1)%4,P=[],put=(t,u)=>P.push(place[i](t,u));
    if(!wet[i]){ put(K[a]==='round'?0:0,O); put(100,O); out.push(P); continue; }
    const amp=.9+R()*1.3, ph=R()*6;
    const t0=K[a]==='round'?rad(a)+I:K[a]==='in'?15:-O, t1=K[b]==='round'?100-rad(b)-I:K[b]==='in'?85:100+O;
    if(K[a]==='round')for(let k=4;k<=8;k++){const q=k/8*Math.PI/2,ra=rad(a);put(I+ra-ra*Math.sin(Math.PI/2-q),-I-ra+ra*Math.sin(q))}
    if(K[a]==='in')for(let k=0;k<6;k++){const q=k/6;put(15*q*(1.3-.3*q),-I*Math.sin(q*Math.PI/2))}
    for(let k=0;k<=10;k++){const q=k/10;put(t0+(t1-t0)*q,-I+Math.sin(q*Math.PI)*Math.sin(q*7+ph)*amp)}
    if(K[b]==='in')for(let k=5;k>=0;k--){const q=k/6;put(100-15*q*(1.3-.3*q),-I*Math.sin(q*Math.PI/2))}
    if(K[b]==='round')for(let k=0;k<=4;k++){const q=k/8*Math.PI/2,rb=rad(b);put(100-I-rb+rb*Math.sin(q),-I-rb+rb*Math.cos(q))}
    out.push(P);
  }
  return {edges:out,wet,K,all:out.flat()};
}

/* cliff face hanging from the south edge: earth, stones, wet foot, and the turf that flops over it */
function cliff(c,r,k){
  if(!k.wet[2]) return '';
  const R=rnd(c*17+r*53+3), X=x=>x+c*100;
  let e=k.edges[2].slice();                                   // runs right to left
  if(k.K[2]==='round') e=k.edges[1].slice(-5).concat(e);      // take in the whole rounded corner
  if(k.K[3]==='round') e=e.concat(k.edges[3].slice(0,5));
  if(k.K[2]==='in') e=[[105,100.5]].concat(e);                    // tuck under the square that juts out below
  if(k.K[3]==='in') e=e.concat([[-5,100.5]]);
  const band=(a,b)=>poly(e.map(p=>[p[0],p[1]+(typeof a==='function'?a(p[0]):a)]).concat(e.slice().reverse().map(p=>[p[0],p[1]+(typeof b==='function'?b(p[0]):b)])));
  const yAt=x=>{let y=96;for(const p of e)if(Math.abs(p[0]-x)<7)y=p[1];return y};
  const ph=r*1.7, lip=x=>7+3.4*Math.abs(Math.sin(X(x)*.098+ph))+2.2*Math.sin(X(x)*.043+ph*2);
  let s=`<path d="${band(0,H)}" fill="var(--earth)"/>`;
  if(k.K[2]==='round'){const t=e.filter(p=>p[0]>84),b=e.filter(p=>p[0]>72);s+=`<path d="${poly(t.concat(move(b,0,H).reverse()))}" fill="var(--earth-lo)"/>`}
  const n=2+(R()*2|0);
  for(let i=0;i<n;i++){const x=16+i*(66/n)+R()*12,y=yAt(x)+14+R()*3,a=5+R()*3.5,b=2.8+R()*1.2;
    s+=`<ellipse cx="${f1(x+.8)}" cy="${f1(y+1.2)}" rx="${f1(a)}" ry="${f1(b)}" fill="var(--earth-lo)"/><ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(a)}" ry="${f1(b)}" fill="var(--earth-hi)"/>`}
  s+=`<path d="${band(x=>H-6-1.5*Math.sin(X(x)*.09+ph),H)}" fill="var(--earth-wet)"/>`;
  s+=`<path d="${band(0,x=>lip(x)+3)}" fill="var(--earth-lo)"/><path d="${band(-1,lip)}" fill="var(--lip)"/>`;
  return s;
}
function tuft(x,y,s=1){return `<path d="M${x-5*s} ${y}q-1 ${-6*s} ${-4*s} ${-8*s}q${5*s} ${1*s} ${6*s} ${5*s}q0 ${-7*s} ${2*s} ${-10*s}q${3*s} ${4*s} ${2*s} ${10*s}q${2*s} ${-4*s} ${6*s} ${-5*s}q${-3*s} ${3*s} ${-3*s} ${8*s}z" fill="var(--tuft)"/>`}
function tileArt(c,r,land){
  const k=coast(c,r,land),R=rnd(c*101+r*13+9);
  let s=`<path class="pit" d="${poly(k.all)}"/><g class="slab">${cliff(c,r,k)}<path class="edge" d="${poly(move(k.all,0,8))}"/><path d="${poly(k.all)}" fill="var(--top)"/>`;
  // lit rim on the north and west coast
  const rim=[];if(k.wet[3])rim.push(k.edges[3]);if(k.wet[0])rim.push(k.edges[0]);
  if(rim.length)s+=`<path d="${(rim.length===2?[rim.flat()]:rim).map(p=>'M'+line(move(p,k.wet[3]?1.8:0,k.wet[0]?1.8:0))).join('')}" fill="none" stroke="var(--hi)" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="${rim.length===2?'round':'butt'}"/>`;
  s+=`<g class="tufts">${tuft(f1(18+R()*12),f1(26+R()*10),.8)}${R()>.4?tuft(f1(74+R()*10),f1(82-R()*8),.7):''}</g></g>`;
  return s;
}
/* joined runs of coast, as open lines */
function runs(k){const out=[];let cur=null;const start=k.wet.findIndex((w,i)=>w&&!k.wet[(i+3)%4]);
  if(start<0) return k.wet[0]?[k.all.concat(k.all.slice(0,2))]:[];
  for(let j=0;j<4;j++){const i=(start+j)%4;if(k.wet[i]){cur=(cur||[]).concat(k.edges[i])}else if(cur){out.push(cur);cur=null}}
  if(cur)out.push(cur);return out}
/* everything a tile leaves on the water: shadow falling down-right, then two rings of foam */
function wakeArt(c,r,land){const k=coast(c,r,land),p=k.all;return {
  shade:[0,6,12,18].map(d=>poly(move(p,d,H+d*.55))).join(''),
  foam:runs(k).map(q=>'M'+line(move(q,0,H))).join('')}}

/* ===== sheep ===== */
const WOOL={
  light:{base:'#fffaf0',lo:'#d8cdd0',hi:'#ffffff',line:'#cdbfc4',leg:'#5a4048',legLo:'#43303a',face:'#f2b793',faceLo:'#d9926f',ear:'#e2a07d',mouth:'#7a3a34',paint:'#2b7cc7'},
  dark:{base:'#3b3544',lo:'#25202d',hi:'#5b5267',line:'#5b5267',leg:'#1f1a26',legLo:'#15111b',face:'#a08c95',faceLo:'#7a6672',ear:'#7a6672',mouth:'#2a1c26',paint:'#fbeecb'}
};
let uid=0;
/* puffy outline: arcs strung round a (slightly squared) ellipse */
function puff(cx,cy,rx,ry,n,{sq=1,turn=0,fat=.62}={}){
  const P=[...Array(n)].map((_,i)=>{const a=turn+i/n*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
    return [cx+rx*Math.sign(c)*Math.abs(c)**sq,cy+ry*Math.sign(s)*Math.abs(s)**sq]});
  return 'M'+line([P[0]])+P.map((p,i)=>{const q=P[(i+1)%n],d=Math.hypot(q[0]-p[0],q[1]-p[1])*fat;return `A${f1(d)} ${f1(d)} 0 0 1 ${f1(q[0])} ${f1(q[1])}`}).join('')+'Z';
}
function horn(m){ // m = 1 right, -1 left. A tapered spiral, seen from the front.
  const L=[],Rr=[],mid=[],N=40;
  for(let i=0;i<=N;i++){const q=i/N,a=-2.75+q*7.0,r=13.2*(1-q)**.72+2,w=(6.2*(1-q)**.62+1.3)*(i<3?.8+i*.07:1);
    const x=21+Math.cos(a)*r*1.02,y=-8+Math.sin(a)*r;mid.push([x,y,a,w]);
    L.push([m*(x+Math.cos(a)*w),y+Math.sin(a)*w]);Rr.push([m*(x-Math.cos(a)*w),y-Math.sin(a)*w])}
  const body=poly(L.concat(Rr.reverse()));
  const ridge=[5,10,15,20,25].map(i=>{const [x,y,a,w]=mid[i],q=w*.78;return `M${f1(m*(x+Math.cos(a)*q))} ${f1(y+Math.sin(a)*q)}L${f1(m*(x-Math.cos(a)*q*.5))} ${f1(y-Math.sin(a)*q*.5)}`}).join('');
  const lit=mid.slice(3,m>0?17:22).map(([x,y,a,w])=>[m*(x+Math.cos(a)*w*.45)-.5,y+Math.sin(a)*w*.45-.6]);
  return `<path d="${body}" fill="#c8924c" stroke="#6f4620" stroke-width="1.7" stroke-linejoin="round"/><path d="${ridge}" stroke="#8a5a2a" stroke-width="1.8" stroke-linecap="round" fill="none"/>`
    +`<path d="M${line(lit)}" stroke="#f0cd90" stroke-width="2.1" stroke-linecap="round" fill="none"/>`;
}
/* mood: calm | wary | worried | stuck | joy | fierce.  d: which way it looks, 1 right, -1 left */
function sheep(side,mood,d){
  const w=WOOL[side],ram=side==='dark',id='w'+(++uid),low=mood==='stuck',s=[];
  const bx=50-(ram?8:4)*d, by=low?63:mood==='worried'?55:52, hx=50+(ram?12:13)*d, hy=low?58:mood==='worried'?55:mood==='calm'?53:47;
  // legs
  const leg=(x,y0,y1,c,k=0)=>`<path d="M${x} ${y0}L${x+k} ${y1}" stroke="${c}" stroke-width="7.4" stroke-linecap="round"/>`;
  if(low) s.push(leg(bx-26,78,87,w.leg,-9),leg(bx+26,78,87,w.leg,9),leg(bx-11,80,89,w.leg,-5),leg(bx+13,80,89,w.leg,5));
  else if(mood==='joy') s.push(leg(bx-20,68,84,w.legLo,-11),leg(bx-10,70,88,w.leg,-11),leg(bx+12,70,86,w.legLo,10),leg(bx+22,68,80,w.leg,12));
  else {const k=mood==='worried'?4:0;s.push(leg(bx-12,70,86,w.legLo,k),leg(bx+13,70,86,w.legLo,-k),leg(bx-21,70,89,w.leg,k),leg(bx+22,70,89,w.leg,-k))}
  // tail, body
  const body=ram?puff(bx,by,low?36:33,low?20:23,11,{sq:.82,turn:.2}):puff(bx,by,low?35:31,low?20:25,10,{turn:.15});
  s.push(`<path d="${puff(bx-(ram?38:36)*d,by-6,5,5,5)}" fill="${d>0?w.base:w.lo}"/>`);
  s.push(`<clipPath id="${id}"><path d="${body}"/></clipPath><path d="${body}" fill="${w.lo}"/><g clip-path="url(#${id})"><path d="${body}" fill="${w.base}" transform="translate(-6 -8)"/>`);
  if(ram) s.push(`<path d="${body}" fill="none" stroke="${w.hi}" stroke-width="3.4" transform="translate(1.4 1.6)" stroke-dasharray="74 400" stroke-dashoffset="-98"/>`);
  s.push(`</g>`);
  // two or three curls in the fleece
  const curl=(x,y)=>`M${x-5} ${y}q5 6 10 0`;
  s.push(`<path d="${curl(bx-9*d,by+10)}${curl(bx-6*d,by-15)}" fill="none" stroke="${w.line}" stroke-width="2.4" stroke-linecap="round"/>`);
  const qx=bx-(ram?24.5:20)*d, qy=by+(ram?3:-1);
  s.push(`<g fill="none" stroke="${w.paint}" stroke-width="5.4" stroke-linecap="round" transform="translate(${qx} ${qy})${ram?' scale(.92)':''}"><circle r="4.6" fill="${w.paint}" style="opacity:var(--m0,0)"/><path d="M-4.6 -6.500V6.500M4.600 -6.500V6.500" style="opacity:var(--m1,0)"/><path d="M-5.600 -5.600L5.600 5.600M5.600 -5.600L-5.600 5.600" style="opacity:var(--m2,0)"/></g>`);
  // head
  const tilt={calm:4*d,wary:0,worried:-5*d,stuck:7*d,joy:-8*d,fierce:5*d}[mood];
  s.push(`<g transform="translate(${hx} ${hy}) rotate(${tilt})">`);
  const drop={calm:14,wary:-10,worried:42,stuck:52,joy:-22,fierce:-14}[mood];
  const ear=m=>`<g transform="translate(${m*(ram?11:12)} ${ram?-2:-8}) scale(${m} 1) rotate(${ram?drop*.5+12:drop})"><path d="M-3 -4C5 -9 17 -7 20 0C15 7 4 7 -3 4Z" fill="${m>0?w.faceLo:w.ear}"/><path d="M2 -1C8 -4 13 -3 16 0C12 3 7 3 2 1Z" fill="${ram?w.face:'#f7c9ad'}"/></g>`;
  if(!ram) s.push(ear(-1),ear(1));
  const skull=ram?'M-14.5 -13C-14.5 -25 14.5 -25 14.5 -13C15.500 -2 12.500 5 12.500 11C12 23.500 -12 23.500 -12.500 11C-12.500 5 -15.500 -2 -14.5 -13Z':'M-13.5 -8C-13.5 -23 13.5 -23 13.5 -8C13.5 4 10 18 0 18C-10 18 -13.5 4 -13.5 -8Z';
  s.push(`<clipPath id="${id}h"><path d="${skull}"/></clipPath><path d="${skull}" fill="${w.faceLo}"/><g clip-path="url(#${id}h)"><path d="${skull}" fill="${w.face}" transform="translate(-4 -2.5)"/></g>`);
  if(ram) s.push(horn(-1),horn(1),`<path d="${puff(0,-19,8,4.5,7)}" fill="${w.base}"/>`);
  else s.push(`<path d="${puff(1,-17,12,6,8)}" fill="${w.lo}"/><path d="${puff(0,-18.5,11.5,5.6,8)}" fill="${w.base}"/>`);
  // face
  const ey=ram?-5:-4, ex=ram?7:6.4, ink='#231a24', brow=ram?'#2a222f':'#9a5f4a';
  const eye=(m,R,p,px,py)=>`<circle cx="${m*ex}" cy="${ey}" r="${R}" fill="#fff"/><circle cx="${m*ex+px}" cy="${ey+py}" r="${p}" fill="${ink}"/>`;
  const st=(p,c,k=2.2)=>`<path d="${p}" fill="none" stroke="${c}" stroke-width="${k}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const my=ram?13:10;
  if(mood==='calm'||mood==='joy'){
    const v=mood==='joy'?-4.5:4.5;
    s.push(st(`M${-ex-4} ${ey}q4 ${v} 8 0M${ex-4} ${ey}q4 ${v} 8 0`,ink,2.6));
    s.push(mood==='joy'?`<path d="M-5.5 ${my-3.5}h11q-1 8 -5.5 8t-5.5 -8z" fill="${w.mouth}"/>`:st(`M-5 ${my-1.5}q5 4.5 10 0`,w.mouth));
    if(mood==='calm') s.push(st(`M${4*d} ${my}q${8*d} 2 ${13*d} -4`,'#5f8424',2.2),`<g transform="translate(${18*d} ${my-6})"><circle r="4.6" fill="#fff"/><circle r="2" fill="#f7b92c"/></g>`);
  } else if(mood==='wary'){
    s.push(eye(-1,5,2.9,1.6*d,.4),eye(1,5,2.9,1.6*d,.4),st(`M-4 ${my}h8`,w.mouth));
  } else if(mood==='fierce'){
    s.push(eye(-1,5,2.9,1.2*d,1),eye(1,5,2.9,1.2*d,1),`<path d="M${-ex-7} ${ey-7.5}l12 5.5v-7.5h-12zM${ex+7} ${ey-7.5}l-12 5.5v-7.5h12z" fill="${w.face}"/>`,st(`M${-ex-6} ${ey-6.5}l11 5M${ex+6} ${ey-6.5}l-11 5`,brow,3.2),st(`M-6 ${my+1.5}q6 -3.5 11 -3`,w.mouth,2.6));
  } else if(mood==='worried'){
    s.push(eye(-1,5.8,2.3,.8*d,-1.6),eye(1,5.8,2.3,.8*d,-1.6),st(`M${-ex-5} ${ey-6}l7 -4M${ex+5} ${ey-6}l-7 -4`,brow,2.4),st(`M-5.5 ${my+1}q2.7 -4 5.5 -1t5.5 -1`,w.mouth));
    s.push(`<path d="M${(ram?-33:22)*d} -32c5 6 5.5 11 0 11.500s-5 -5.500 0 -11.500z" fill="#d9f7f8" stroke="#2f9db5" stroke-width="1.800"/>`);
  } else {
    s.push(st(`M${-ex-4} ${ey-4}l7 3.500l-7 3.500M${ex+4} ${ey-4}l-7 3.500l7 3.500`,ink,2.500));
    s.push(`<path d="M0 ${my-8}c6 0 7.500 4 7 8s-3.500 6.500 -7 6.500s-6.500 -2.500 -7 -6.500s1 -8 7 -8z" fill="${w.mouth}"/><path d="M-4.500 ${my+3.500}q4.500 -5 9 0q-1.500 3 -4.500 3t-4.500 -3z" fill="#f0806a"/>`);
  }
  s.push('</g>');
  return s.join('');
}
/* ===== marks ===== */
const flower=(()=>{const ring=(f,r,d)=>[0,1,2,3,4,5].map(i=>{const t=i*Math.PI/3+.26;return `<circle cx="${f1(Math.cos(t)*d)}" cy="${f1(Math.sin(t)*d)}" r="${r}" fill="${f}"/>`}).join('');
  return `<g transform="translate(50 50)"><g transform="translate(2.500 4)">${ring('#c29a22',11,14.5)}</g>${ring('#5f3fb0',11,14.5)}<g transform="translate(-1.200 -1.500)">${ring('#7d5ccf',8.6,14)}</g><circle r="9" fill="#4a2f92"/><circle r="7" cx="-.500" cy="-.500" fill="#ffd34a"/></g>`})();
/* a square about to go: the turf turns coral and splits from its edges inward, with a plain arrow down */
const crack=q=>{
  // two long breaks either side of the arrow, each with one fork; widest at the rim
  const cracks=[[[15,5],[23,16],[15,28],[21,42],[14,57],[18,72]],[[79,95],[76,85],[86,74],[80,60],[89,47],[84,33],[88,21]]];
  const fork=[[[4,38],[9,35],[15,28]],[[96,81],[92,80],[86,74]],[[97,41],[94,43],[89,47]]];
  const wedge=(p,w)=>{const L=[],R=[];p.forEach((b,i)=>{const u=p[Math.max(0,i-1)],v=p[Math.min(p.length-1,i+1)],l=Math.hypot(v[0]-u[0],v[1]-u[1]),k=w*(1-.8*i/(p.length-1));
    L.push([b[0]-(v[1]-u[1])/l*k,b[1]+(v[0]-u[0])/l*k]);R.unshift([b[0]+(v[1]-u[1])/l*k,b[1]-(v[0]-u[0])/l*k])});return poly(L.concat(R))};
  const turn=q%2?p=>p.map(([x,y])=>[100-x,y]):p=>p;
  const all=cracks.map(p=>wedge(turn(p),5.2)).concat(fork.map(p=>wedge(turn(p),3.6))).join('');
  return {split:`<path d="${all}" fill="var(--split-hi,#f79c7f)" transform="translate(1.700 1.900)"/><path d="${all}" fill="#0b4c5e"/>`,
    arrow:'<path d="M50 30V63M35.500 49.500L50 65L64.500 49.500" fill="none" stroke="#8a1f0e" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" transform="translate(1.500 4)"/><path d="M50 30V63M35.500 49.500L50 65L64.500 49.500" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>'}};
/* the piece that has broken off: a lone block of turf with its own cliff all round, split across the top, and the same shape as seen through the water */
const block=(c,r,q)=>{const no=()=>false,k=coast(c,r,no);return svg(tileArt(c,r,no)+`<g transform="translate(50 50) scale(.84) translate(-50 -50)">${crack(q).split}</g>`)+svg(`<path d="${[0,9,18,H].map(d=>poly(move(k.all,0,d))).join('')}" fill="var(--bank)"/>`,'wet')};
const ghost=`<rect x="9" y="15" width="82" height="80" rx="20" fill="var(--ghost)" opacity=".34"/><path d="M28 52q7 -7 14 0t14 0M50 70q7 -7 14 0t14 0" fill="none" stroke="var(--ghost-line)" stroke-width="3.200" stroke-linecap="round" opacity=".7"/>`;
const splash=`<g fill="none" stroke="#f2fbef" stroke-linecap="round"><ellipse cx="50" cy="64" rx="36" ry="24" stroke-width="4.500" stroke-dasharray="46 11 28 9 60 12"/><ellipse cx="50" cy="64" rx="22" ry="14" stroke-width="3.500" stroke-dasharray="30 9 18 8"/></g><g fill="#f2fbef"><circle cx="50" cy="60" r="4.500"/><circle cx="60" cy="67" r="3"/><circle cx="42" cy="68" r="2.500"/></g>`;
/* hoofprints along the way a sheep just went, (c0,r0) to (c1,r1); no prints on (sc,sr), which has just gone under */
function trail(c0,r0,c1,r1,sc,sr){const dx=(c1-c0)*100,dy=(r1-r0)*100,l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l,ang=Math.atan2(dy,dx)*180/Math.PI;let s='';
  // prints run along the lower side of the squares so they never sit under a daisy or a sheep's face
  const side1=ux&&uy?0:1;
  for(let d=-32,i=0;d<l-44;d+=23,i++){const o=i%2?8:-8,x=50+ux*d-uy*o-Math.abs(uy)*30*side1,y=50+uy*d+ux*o+Math.abs(ux)*32*side1;
    if(!side1&&Math.abs((d+141.4)%141.4-70.7)<20)continue;
    if(Math.abs(c0*100+x-sc*100-50)<58&&Math.abs(r0*100+y-sr*100-50)<58)continue;
    s+=`<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)}) scale(1.35)"><path d="M-6 -3.600C-6.500 -7 1 -7.500 7.500 -2C3 -.600 -4 -.800 -6 -3.600ZM-6 3.600C-6.500 7 1 7.500 7.500 2C3 .600 -4 .800 -6 3.600Z"/></g>`}
  return `<g fill="#4f6d1b">${s}</g>`}


/* ===== ready-made pieces for the page ===== */
const MOODS=['calm','wary','worried','stuck','joy'], SIDES=['light','dark'];
const symbols=()=>SIDES.flatMap(a=>MOODS.flatMap(m=>[1,-1].map(d=>`<symbol id="${a}-${m}-${d>0?'r':'l'}" viewBox="0 0 100 100" overflow="visible">${sheep(a,m,d)}</symbol>`))).join('');
const moodFor=n=>n<=0?'stuck':n<=2?'worried':n<=4?'wary':'calm';
const use=(side,mood,dir)=>`<use href="#${SIDES[side]}-${mood}-${dir}" width="100" height="100"/>`;
const shadow=svg(`<path d="M20 86C24 77 60 76 86 82C104 87 100 97 78 97C52 98 14 97 20 86Z" fill="#4c6b1c" opacity=".42"/>`,'cast');
const ring=svg(`<ellipse cx="50" cy="85" rx="43" ry="13" fill="#fff" fill-opacity=".38" stroke="#fff" stroke-width="5.500"/>`,'ring');
const pad=svg(`<ellipse cx="50" cy="85" rx="44" ry="13.500" fill="#fff3cf" fill-opacity=".72"/>`,'pad');
const man=(side,mood,dir,k=9)=>`${pad}${shadow}${ring}<svg class="lift" viewBox="0 0 100 100" style="--m${k}:1" aria-hidden="true"><g transform="translate(50 88) scale(1.1) translate(-50 -89)">${use(side,mood,dir)}</g></svg>`;
const face=mood=>`<svg viewBox="21 14 84 60" overflow="hidden" aria-hidden="true">${sheep('dark',mood,1)}</svg>`;
const portrait=(side,mood)=>`<svg viewBox="8 12 84 80" width="100%" height="100%" aria-hidden="true"><path d="M20 87C30 80 70 80 90 85C102 90 90 96 72 95C50 96 16 95 20 87Z" fill="#b08646" opacity=".5"/>${use(side,mood,'r')}</svg>`;
const shelf=(half,amp,ph)=>poly([...Array(180)].map((_,i)=>{const t=i/180*Math.PI*2,c=Math.cos(t),s=Math.sin(t),k=half/(c**6+s**6)**(1/6)+amp*Math.sin(t*13+ph)+amp*.6*Math.sin(t*7+ph*2);return [450+c*k,458+s*k]}));
const sea=`<svg class="sea" viewBox="0 0 900 900" aria-hidden="true"><path d="${shelf(391,5,1)}" fill="var(--deep-line)"/><path d="${shelf(377,4,2.4)}" fill="var(--bank)"/></svg>`;
const wake=(c,r,land)=>{const w=wakeArt(c,r,land);return {shade:svg(`<path d="${w.shade}" fill="var(--sea-shade)"/>`),foam:svg(`<path d="${w.foam}" fill="none" stroke="var(--foam)" stroke-width="15" stroke-linejoin="round"/>`)}};
const beach=(()=>{const L=300,W=48,at=(a,k)=>k+4.2*Math.sin(a*2+.6)+2.4*Math.sin(a*3+2)+1.3*Math.sin(a*7+1),
  curve=(k,grow=0)=>[...Array(61)].map((_,i)=>{const a=i/60*Math.PI*2;return [at(a,k)+grow*Math.sin(a*5+.4),i/60*L]}),
  put=(p,v)=>v?p:p.map(q=>[q[1],q[0]]), area=(p,v)=>poly(put(p.concat([[W,L],[W,0]]),v)),
  url=(inner,v)=>`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${v?W:L}" height="${v?L:W}">${inner}</svg>`)}")`;
  return v=>({wash:url(`<path d="${area(curve(10,1.6),v)}" fill="#8fdad0"/><path d="${area(curve(16,2),v)}" fill="#f7fdf3"/>`,v),
    sand:url(`<path d="${area(curve(25),v)}" fill="#d3ae6d"/><path d="${area(curve(34,1.5),v)}" fill="#efd8a4"/>`,v)})})();
const speck=(()=>{const R=rnd(77);let s='';for(let i=0;i<34;i++){const x=f1(R()*220),y=f1(R()*220),r=f1(.8+R()*1.3);s+=`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f1(r*.7)}" fill="${R()>.35?'#dfc083':'#f7e6ba'}"/>`}return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220">${s}</svg>`)}")`})();
const icon={
  undo:'<path d="M8 5L3.500 9.500L8 14M4 9.500h8.500a4.500 4.500 0 0 1 0 9H9"/>',
  fresh:'<path d="M12 4v16M4 12h16"/>',
  help:'<path d="M8 8.500a4 4 0 1 1 5.500 3.700c-1.200.600-1.500 1.300-1.500 2.600M12 19v.100"/>',
  sound:'<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute:'<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  hint:'<path d="M9 17.500h6M10 21h4M8.600 14.500C6.900 13.300 6 11.500 6 9.500a6 6 0 0 1 12 0c0 2-.900 3.800-2.600 5"/>',
  skip:'<path d="M5 6l7 6-7 6zM13 6l7 6-7 6z" fill="currentColor"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>'};
const ic=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[k]}</svg>`;

/* small discs: where a rival could go, and the numbered steps of a hint */
const peek=svg('<circle cx="50" cy="52" r="15" fill="#2c2630" opacity=".55"/><circle cx="50" cy="50" r="15" fill="none" stroke="#fff6dc" stroke-width="5"/>');
const halo=svg('<circle cx="50" cy="48" r="35" fill="none" stroke="#2c2630" stroke-opacity=".6" stroke-width="9"/><circle cx="50" cy="48" r="35" fill="none" stroke="#fff6dc" stroke-width="5.500"/>');      // the same sign, round a flower or an arrow that is already there
const badge=n=>svg(`<circle cx="50" cy="54" r="27" fill="#0a4c5e"/><circle cx="50" cy="50" r="27" fill="#fff6dc"/><text x="50" y="64" text-anchor="middle" font-family="Londrina Solid,sans-serif" font-weight="900" font-size="42" fill="#2c2630">${n}</text>`);
const tag=(n,dir)=>`<svg class="tag" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(${dir==='r'?19:81} 20)"><circle r="17.500" fill="#fff6dc"/><circle r="14" fill="#c8351a"/><text y="8.200" text-anchor="middle" font-family="Londrina Solid,sans-serif" font-weight="900" font-size="24" fill="#fff">${n}</text></g></svg>`;
const aim=svg('<rect x="-17" y="-17" width="134" height="134" rx="34" fill="none" stroke="#2c2630" stroke-opacity=".55" stroke-width="13"/><rect x="-17" y="-17" width="134" height="134" rx="34" fill="none" stroke="#fff" stroke-width="7"/>');
const petal=k=>`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1c6 4 7 11 0 18C3 12 4 5 10 1z" fill="${['#7d5ccf','#ffd34a','#fff8ee','#a98be6'][k%4]}" stroke="${['#4a2f92','#b98a14','#d8c8b0','#5f3fb0'][k%4]}" stroke-width="1.200"/></svg>`;
const drop='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2c4 6 5 8 5 11a5 5 0 0 1-10 0c0-3 1-5 5-11z" fill="#d9f5ee"/></svg>';
return {beach,speck,pad,tag,aim,peek,halo,badge,drop,svg,symbols,moodFor,man,use,portrait,sea,wake,tile:(c,r,land)=>svg(tileArt(c,r,land)),ghost:svg(ghost),splash:svg(splash),flower:svg(flower),crack:q=>svg(crack(q).arrow),block,face,petal,
  trail:(c0,r0,c1,r1,sc,sr)=>svg(trail(c0,r0,c1,r1,sc,sr)),ic};
})();

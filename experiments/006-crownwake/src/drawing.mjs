import {BLUE, RED, STEP, LENGTH, ISLANDS, active, route, amount, legal, orders, duration, treasure} from './engine.mjs';
const TAU=Math.PI*2;
const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const tones=['#ffdf94','#54d5ff','#ff7961'];
const bodyColors=['#182e45','#1364b2','#b32c2a'];
const cssPixel=v=>parseFloat(v)||0;
const cell={home:0,beacon:2,village:3,mill:4,fort:5};
export const shipsLabel=count=>count+(count===1?' ship':' ships');
function curve(c,a,b) {
  c.beginPath();c.moveTo(a.x,a.y);c.quadraticCurveTo(b.cx,b.cy,b.x,b.y);
}
function along(a,b,p) {
  return {x:(1-p)*(1-p)*a.x+2*(1-p)*p*b.cx+p*p*b.x,y:(1-p)*(1-p)*a.y+2*(1-p)*p*b.cy+p*p*b.y};
}
function rgba(hex,alpha) {
  return hex+Math.round(cap(alpha,0,1)*255).toString(16).padStart(2,'0');
}
function pill(c,x,y,w,h,r=h/2) {
  c.beginPath();c.roundRect(x,y,w,h,r);
}
function ellipse(c,x,y,rx,ry) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);
}
function colorFade(c,y,h,a,b,mid) {
  const grad=c.createLinearGradient(0,y,0,y+h);
  grad.addColorStop(0,a);
  if(mid) grad.addColorStop(.44,mid);
  grad.addColorStop(1,b);
  return grad;
}
function flare(c,x,y,r,color) {
  const fill=c.createRadialGradient(x,y,0,x,y,r);
  fill.addColorStop(0,color);fill.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=fill;
  c.fillRect(x-r,y-r,2*r,2*r);
}
function star(c,x,y,r) {
  c.beginPath();
  c.moveTo(x,y-r);c.lineTo(x+r*.2,y-r*.21);c.lineTo(x+r*.76,y);
  c.lineTo(x+r*.18,y+r*.18);c.lineTo(x,y+r);c.lineTo(x-r*.18,y+r*.18);
  c.lineTo(x-r*.76,y);c.lineTo(x-r*.2,y-r*.21);c.closePath();c.fill();
}
function sailIcon(c,x,y,s) {
  c.save();c.translate(x,y);c.scale(s/20,s/20);
  c.beginPath();c.moveTo(10,0);c.lineTo(10,13);c.lineTo(2,13);c.closePath();
  c.moveTo(12,3);c.lineTo(19,13);c.lineTo(12,13);c.closePath();
  c.moveTo(0,15);c.lineTo(20,15);c.lineTo(16,19.5);c.lineTo(4,19.5);c.closePath();c.fill();c.restore();
}
function counter(c,label,x,y,size,fill='#fffadf',stroke='#001932') {
  c.save();c.fillStyle=fill;c.strokeStyle=stroke;
  c.font=size+'px Numerals, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.lineJoin='round';c.lineWidth=size*.2;c.strokeText(label,x,y+1);c.fillText(label,x,y);c.restore();
}
function sprite(c,img,i,x,y,size,flip=false) {
  if(!img || !img.naturalWidth) return;
  const d=img.naturalWidth/3;
  if(flip) {c.save();c.translate(2*x,0);c.scale(-1,1);}
  c.drawImage(img,d*(i%3),d*Math.floor(i/3),d,d,x-size/2,y-size/2,size,size);
  if(flip) c.restore();
}
function getPoint(a,b,vertical) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const bend=(a.id<b.id?1:-1)*.065*(vertical?-1:1);
  return {...b,cx:(a.x+b.x)/2+dy*bend,cy:(a.y+b.y)/2-dx*bend};
}
function plate(c,p,n,t,u,danger) {
  const x=p.x, y=p.tag;
  const gold=n.kind==='beacon' && n.team===0;
  const ht=28*u, w=(n.units>99?74:n.units>9?64:54)*u;
  c.save();c.translate(x,y);
  const edge=gold?'#ffdf69':['#e8e7da','#80e4ff','#ffb19b'][n.team];
  const solid=gold?'#a55d12':['#152b3e','#0649aa','#ae171c'][n.team];
  const top=gold?'#ffcf49':['#446380','#2c99fb','#ff5845'][n.team];
  const bottom=gold?'#713712':['#102439','#073c8c','#931621'][n.team];
  const h=ht/2;
  pill(c,-w/2,-h+u*2,w,ht);
  c.fillStyle='#0410279c';c.fill();c.strokeStyle='#0412258c';c.lineWidth=u*3.5;c.stroke();
  pill(c,-w/2,-h,w,ht);c.fillStyle=colorFade(c,-h,ht,top,bottom,solid);c.fill();
  c.lineWidth=5*u;c.strokeStyle='#09192c';c.stroke();c.lineWidth=2.05*u;c.strokeStyle=edge;c.stroke();
  c.fillStyle='rgba(1,19,40,.48)';
  sailIcon(c,-w/2+7*u,-6*u,15*u);
  c.fillStyle=gold?'#fff4ad':n.team===0?'#daebf1':'#fff6dc';
  sailIcon(c,-w/2+7*u,-7.4*u,15*u);
  counter(c,String(n.units),9.4*u,.3*u,21.5*u,'#fffef0','#05132637');
  if(danger) {
    c.save();c.translate(-w*.53-u*3,-h*.4);
    ellipse(c,0,0,11*u,11*u);
    c.fillStyle='#ce2423';c.fill();c.lineWidth=3.6*u;c.strokeStyle='#321925';c.stroke();
    c.lineWidth=1.7*u;c.strokeStyle='#ffdb8d';c.stroke();
    counter(c,'!',0,0,18*u,'#fff5cd','#a61720');
    c.restore();
  }
  c.restore();
}
export class Board {
  constructor(root,images) {
    this.root=root;
    this.canvas=root.querySelector('#play');
    this.c=this.canvas.getContext('2d',{alpha:true});
    this.buttons=root.querySelector('#islands');
    this.art=images;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
    this.fx=[];
    this.spots=[];
    this.t=0;
    let z=3741;
    const random=()=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296;};
    this.sea=Array.from({length:115},()=>[random(),random(),random(),random()]);
  }
  reset(s) {
    this.s=s;
    this.fx=[];
    this.root.dataset.sea=String(s.leg);
    this.buttons.replaceChildren(...s.nodes.map(n=>{
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='isle';
      btn.dataset.id=String(n.id);
      return btn;
    }));
    this.layout();
  }
  layout() {
    const root=this.root;
    const rect=root.getBoundingClientRect();
    const w=this.w=rect.width, h=this.h=rect.height;
    if(w<5 || h<5) return;
    const safe=getComputedStyle(root);
    const left=cssPixel(safe.getPropertyValue('--sl')),right=w-cssPixel(safe.getPropertyValue('--sr'));
    const wide=right-left;
    const vertical=this.vertical=h>w*1.04;
    const compact=wide<560;
    const narrow=wide<860;
    const short=h<463 && !vertical;
    const tiny=wide<355;
    for(const [name,v] of Object.entries({portrait:vertical,narrow,compact,short,tiny}))
      root.classList.toggle(name,v);
    const u=this.u=vertical?cap(Math.min(wide/545,h/880),.78,1.38):cap(Math.min(wide/982,h/607),.735,1.55);
    root.style.setProperty('--u',u+'px');
    const head=root.querySelector('#head').getBoundingClientRect();
    const heel=root.querySelector('#helm').getBoundingClientRect();
    const top=head.bottom-rect.top+5*u;
    const end=heel.top-rect.top-(vertical?(compact?60:74):4)*u;
    const space=Math.max(end-top,h*.45);
    const s=this.s;
    const rows=s.leg===2 || s.leg===4 || s.crossing;
    const twin=!s.crossing && (s.leg===1 || s.leg===3);
    const size=vertical ?
      Math.min(wide*(rows?.18:.22),space*(rows?.142:twin?.174:.202)):
      Math.min(wide*(rows?.113:.138),space*(rows?.25:.332));
    const px=vertical?Math.max(wide*.166,size*.81):Math.max(wide*.125,size*.94);
    const py=vertical?size*.846:size*.605;
    this.spots=s.nodes.map(n=>{
      const main=n.kind==='home', high=n.kind==='beacon';
      const d=size*(main?(vertical?1.29:1.34):high?(rows?1.02:1.1):1);
      const isPort=!main && !high;
      let alongAxis=n.x;
      // Unfolding and rotation reflow the same graph, including any fleets in transit.
      if(vertical && isPort && twin) alongAxis=n.x<.5?.187:.813;
      if(vertical && isPort && (s.leg===4 || s.crossing) && n.x!==.5) alongAxis=n.x<.5?.25:.75;
      if(vertical && isPort && s.leg===2 && n.y===.5) alongAxis=n.x<.5?.26:.74;
      const x=left+px+(wide-2*px)*(vertical?n.y:alongAxis);
      const y=top+py+(space-2*py)*(vertical?1-alongAxis:n.y);
      const tag=y+d*(main?.432:.422);
      const p={id:n.id,x,y,d,tag,rx:Math.max(23,d*.527),ry:Math.max(24,d*.6)};
      const btn=this.buttons.children[n.id];
      Object.assign(btn.style,{left:x+'px',top:y+'px',width:p.rx*1.95+'px',height:p.ry*1.81+'px'});
      return p;
    });
    this.links=this.spots.map(a=>this.spots.map(b=>getPoint(a,b,vertical)));
    this.size=size;
    this.ui=cap(Math.min(u*1.06,size/103),.685,1.6);
    const dpr=cap(Math.min(Math.max(1.5,window.devicePixelRatio||1),Math.sqrt(3700000/(w*h))),1,2.5);
    this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);
    this.c.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0);
    this.c.imageSmoothingQuality='high';
    this.refresh();
  }
  refresh() {
    for (const n of this.s.nodes) {
      const b=this.buttons.children[n.id];
      const name=['Neutral','Blue','Red'][n.team]+' '+ISLANDS[n.kind][0]+', '+shipsLabel(n.units)+(n.guard?', shielded':'');
      if(b.getAttribute('aria-label')!==name) b.setAttribute('aria-label',name);
      b.classList.toggle('mine',n.team===BLUE);
    }
  }
  hit(x,y,slop=1) {
    let best=Infinity,id=-1;
    for(const p of this.spots) {
      const dist=Math.hypot((p.x-x)/p.rx,(p.y-y)/p.ry);
      if(dist<slop && dist<best) {best=dist;id=p.id;}
    }
    return id;
  }
  xy(a,b,p) {return along(this.spots[a],this.links[a][b],p);}
  event(e) {
    if(e.type==='launch' || e.type==='gale' || e.type==='swap') return;
    const life=e.type==='capture'?1.18:e.type==='point'?.83:.79;
    this.fx.push({...e,birth:this.t,life});
  }
  cache(t) {
    const prize=treasure(this.s);
    if(!prize) return;
    const n=this.spots[prize.id], c=this.c, image=this.art.treasures;
    const edge=image.naturalWidth/4;
    if(!edge) return;
    const scale=this.ui;
    const count=Math.ceil((prize.at-this.s.tick)/STEP);
    const d=Math.min(n.d*.64,60*scale);
    c.save();c.translate(n.x,n.y-n.d*.155);
    flare(c,0,0,d*1.35,'#ffce37e3');
    ellipse(c,0,0,d*.61,d*.61);c.fillStyle='#573619d9';c.fill();
    c.lineWidth=3*scale;c.strokeStyle='#fff5b9';c.stroke();
    c.beginPath();c.arc(0,0,d*.66,-Math.PI/2,(prize.at-this.s.tick)/STEP/15*TAU-Math.PI/2);
    c.lineWidth=4*scale;c.strokeStyle=count<=4?'#ff9824':'#ffc532';c.stroke();
    c.drawImage(image,edge*2,0,edge,edge,-d/2,-d*.54,d,d);
    counter(c,count+'s',0,d*.36,17*scale,'#fffdcf','#381812');
    c.fillStyle='#fff9cd';
    star(c,-d*.53,-d*.31,scale*(7+3*Math.sin(5*t)));
    c.restore();
  }
  water(t) {
    const c=this.c,w=this.w,h=this.h,u=this.u;
    c.save();
    c.lineCap='round';
    for(const [x,y,a,b] of this.sea) {
      const f=Math.sin(1.82*t+b*45.8);
      const i=x*w+Math.sin(t*.32+4*b)*7*u,j=y*h+f*2.2*u;
      if(a>.73 && f>.55) {
        c.fillStyle=rgba('#fff8cf',(f-.55)*1.75);
        star(c,i,j,6*(f-.55)*2.4*u);
      } else if (a<.73) {
        const width=(5+b*16)*u;
        c.lineWidth=(.7+b*.85)*u;c.strokeStyle=rgba('#acfff7',.15+.12*f);
        c.beginPath();c.moveTo(i-width*.5,j);c.quadraticCurveTo(i-width*.12,j+2*u,i+width*.5,j-u);c.stroke();
        if(a<.25){c.beginPath();c.moveTo(i+width*.14,j+u*3);c.lineTo(i+width*.56,j+2*u);c.stroke();}
      }
    }
    if(!this.motion.matches) {
      for(let i=0;i<3;i++) {
        const a=(.06+t*.015)%1.47;
        const x=w*(a-.19)+i*17*u,y=h*(.19+Math.sin(a*6+.45)*.07)+Math.abs(i-1)*9*u;
        const wing=u*(Math.sin(t*4+i*.45)*2+1.2);
        c.beginPath();c.moveTo(x-6*u,y-wing);c.quadraticCurveTo(x-3*u,y-1*u-wing,x,y+1*u);c.quadraticCurveTo(x+3*u,y-2*u-wing,x+6*u,y-wing);
        c.lineWidth=1.6*u;c.strokeStyle='#fffde3dd';c.stroke();
      }
    }
    c.restore();
  }
  lanes(t,input) {
    const c=this.c,u=this.ui,s=this.s;
    c.save();c.lineCap='round';
    for(const [a,b] of s.lanes) {
      const A=s.nodes[a], B=s.nodes[b];
      const mine=A.team && A.team===B.team;
      const col=mine?tones[A.team]:'#d3f4fa';
      curve(c,this.spots[a],this.links[a][b]);
      c.setLineDash([.4*u,10.6*u]);
      c.lineWidth=4.8*u;c.strokeStyle='#00376270';c.stroke();
      c.lineWidth=2.93*u;c.strokeStyle=rgba(col,mine?.79:.65);c.stroke();
    }
    c.setLineDash([]);
    if(input.planning) {
      for(const ship of s.ships) {
        if(ship.team!==BLUE || ship.born!==s.tick) continue;
        for(let j=0;j<ship.path.length-1;j++) {
          const a=ship.path[j],b=ship.path[j+1];
          curve(c,this.spots[a],this.links[a][b]);
          c.lineWidth=7*u;c.strokeStyle='#002653a6';c.stroke();
          c.lineWidth=3*u;c.setLineDash([7*u,5*u]);c.strokeStyle='#78edff';c.stroke();c.setLineDash([]);
        }
      }
    }
    if(input.tutorial>=0) {
      const a=this.spots[0], b=this.links[0][input.tutorial];
      curve(c,a,b);
      c.setLineDash([4.5*u,10*u]);c.lineDashOffset=-t*17;
      c.lineWidth=3.6*u;c.strokeStyle='#ffe493';c.stroke();c.setLineDash([]);
      const p=.48+.115*(1+Math.sin(t*3.35))*.5;
      const here=along(a,b,p), there=along(a,b,p+.02);
      c.save();c.translate(here.x,here.y);c.rotate(Math.atan2(there.y-here.y,there.x-here.x));c.scale(u,u);
      for(let i=-1;i<1;i++) {
        c.beginPath();c.moveTo(i*10-4,-7);c.lineTo(i*10+3,0);c.lineTo(i*10-4,7);
        c.strokeStyle='#57371c';c.lineWidth=6;c.stroke();c.strokeStyle='#ffeea6';c.lineWidth=3.8;c.stroke();
      }
      c.restore();
    }
    for(const g of input.drags) {
      const target=g.hover;
      if(g.power!=null) continue;
      const plans=orders(s,g.from,target,input.fraction);
      const drawn=new Set();
      if(plans.length) {
        for(const {path} of plans) for(let j=0;j<path.length-1;j++) {
          const a=path[j],b=path[j+1],tag=a*100+b;
          if(drawn.has(tag))continue;
          drawn.add(tag);
          curve(c,this.spots[a],this.links[a][b]);
          c.strokeStyle='#07265190';c.lineWidth=10*u;c.stroke();
          c.strokeStyle='#70f4ff';c.lineWidth=5.5*u;c.stroke();
          c.setLineDash([6*u,14*u]);c.lineDashOffset=-t*42;
          c.lineWidth=3*u;c.strokeStyle='#fffdd9';c.stroke();c.setLineDash([]);
        }
      } else if(g.moved && target!==g.from[0]) {
        const p=this.spots[g.from.at(-1)];
        c.beginPath();c.moveTo(p.x,p.y);c.lineTo(g.x,g.y);
        c.lineWidth=u*3;c.setLineDash([4*u,7*u]);c.lineDashOffset=-t*36;
        c.strokeStyle='#c4fffeed';c.stroke();c.setLineDash([]);
      }
    }
    c.restore();
  }
  island(n,t,input) {
    const s=this.s,c=this.c,p=this.spots[n.id];
    const {x,y,d,id}=p;
    const home=n.kind==='home',beacon=n.kind==='beacon',lit=active(s,n);
    const size=this.ui;
    const glow=lit?'#ffcf4d':tones[n.team];
    const chosen=input.chosen.has(id);
    const hover=input.drags.some(g=>g.hover===id && (g.power!=null?legal(s,BLUE,g.power,id):orders(s,g.from,id,input.fraction).length));
    const reachable=input.power!=null ? legal(s,BLUE,input.power,id) : [...input.chosen].some(a=>route(s,a,id,BLUE));
    const fade=input.power!=null && !reachable;
    const pulse=Math.sin(t*4.1+id);
    c.save();
    if(fade) c.globalAlpha=.55;
    c.translate(x,y);
    // Reflected color and a fringe of whitewater at the base of each harbor.
    c.save();c.translate(0,d*.305);c.scale(1,.415);
    flare(c,0,d*.09,d*.73,'#001a39d6');
    flare(c,0,0,d*.68,lit?'#ffdb3ace':'#23e8c3e8');
    c.restore();
    ellipse(c,0,d*.313,d*.466,d*.189);
    c.fillStyle='#041f3a77';c.fill();
    for(let i=0;i<3;i++) {
      const a=i*TAU/3+.67+Math.sin(t*.6+id)*.32;
      c.beginPath();c.ellipse(0,.297*d,d*(.522+.009*pulse),d*(.214+.01*pulse),0,a,a+1.48);
      c.lineWidth=1.45*size;c.strokeStyle=rgba('#bdfff6',.56+pulse*.18);c.stroke();
    }
    if(n.team || lit) {
      ellipse(c,0,d*.28,d*.518,d*.22);
      c.lineWidth=3.3*size;c.strokeStyle=rgba(n.team?tones[n.team]:glow,.86);c.stroke();
    }
    if(lit) {
      flare(c,0,-d*.22,d*.64,'#ffcb16a3');
      c.save();c.translate(0,-d*.242);c.rotate(Math.sin(t*.66+id*2)*.3);
      const light=c.createLinearGradient(-d,0,d,0);
      light.addColorStop(0,'#ffcf2300');light.addColorStop(.5,'#ffefa983');light.addColorStop(1,'#ffcf2300');
      c.fillStyle=light;c.beginPath();c.moveTo(0,0);c.lineTo(-d,-d*.19);c.lineTo(-d,d*.185);c.lineTo(d,-d*.185);c.lineTo(d,d*.19);c.closePath();c.fill();
      c.restore();
    }
    if(chosen || hover || reachable) {
      const color=chosen?'#ffffff':input.power===2?'#ffba55':hover?'#fff7a0':'#9ffaff';
      flare(c,0,0,d*.73,rgba(color,hover || chosen?.55:.16));
      ellipse(c,0,0,d*.563,d*.56);
      c.lineWidth=(chosen || hover?3.3:2.3)*size;
      if(!chosen && !hover) {c.setLineDash([4*size,8*size]);c.lineDashOffset=-t*23;}
      c.strokeStyle=rgba(color,chosen||hover?.95:.7);c.stroke();c.setLineDash([]);
    }
    if(beacon && !lit) c.globalAlpha*=.68;
    const scale=hover||chosen?1.065:1;
    const rise=chosen?-4*size:0;
    sprite(c,this.art.harbors,home?n.team-1:cell[n.kind],0,rise,d*scale,n.team===RED&&!home&&!beacon);
    if(lit) {
      flare(c,0,-d*.247,d*(.2+pulse*.024),'#fff488f1');
      c.fillStyle='#fffee3';star(c,0,-d*.25,d*(.067+.016*pulse));
      c.fillStyle='#ffe79c';
      for(let i=0;i<5;i++) {
        const k=(.24*t+i*.723)%1;
        c.globalAlpha=Math.sin(k*Math.PI);
        star(c,Math.sin(i*12.6+id*6.73)*(i%2===0?1:-1)*d*.46,d*(.15-k*.64),d*.034);
      }
    }
    c.globalAlpha=1;
    if(home && (this.vertical || s.leg!==2)) {
      const dir=n.team===BLUE?1:-1;
      const bob=Math.sin(t*2.6+id)*size;
      const bx=dir*d*(this.vertical?.49:-.431),by=d*(this.vertical?.334:.381)+bob;
      ellipse(c,bx,by+d*.135,d*.182,d*.042);c.fillStyle='#00193190';c.fill();c.strokeStyle='#d5fff7bb';c.lineWidth=size;c.stroke();
      sprite(c,this.art.fleet,n.team-1,bx,by,d*.343);
    }
    if(n.team && !home) {
      const dir=n.team===BLUE?1:-1;
      c.save();c.translate(dir*d*.32,-d*.06);c.scale(dir*d/110,d/110);
      c.beginPath();c.moveTo(0,0);c.lineTo(0,-32);
      c.strokeStyle='#32241e';c.lineWidth=3.4;c.stroke();
      c.strokeStyle='#ffd780';c.lineWidth=1.5;c.stroke();
      const flutter=this.motion.matches?0:Math.sin(t*5.4+n.id)*2.2;
      c.beginPath();c.moveTo(1,-30);c.bezierCurveTo(11,-34,15,-26+flutter,27,-28+flutter);
      c.lineTo(21,-21+flutter);c.lineTo(27,-14+flutter);
      c.bezierCurveTo(15,-11+flutter,11,-19,1,-15);c.closePath();
      c.fillStyle=n.team===BLUE?'#0c6aff':'#ff3739';c.fill();
      c.lineWidth=2.5;c.strokeStyle='#231720';c.stroke();c.lineWidth=1;c.strokeStyle='#ffda76';c.stroke();
      c.fillStyle='#fff293';star(c,10,-23,4);
      ellipse(c,0,-32,2.1,2.1);c.fill();
      c.restore();
    }
    if(n.guard) {
      const bubble=c.createRadialGradient(-d*.11,-d*.21,d*.18,0,0,d*.595);
      bubble.addColorStop(0,'#baf5ff08');bubble.addColorStop(.84,'#82d6ff40');bubble.addColorStop(1,'#76ecff92');
      ellipse(c,0,0,d*.573,d*.573);c.fillStyle=bubble;c.fill();c.lineWidth=2.3*size;c.strokeStyle='#a9faff';c.stroke();
      c.beginPath();c.arc(0,0,d*.585,-Math.PI/2,-Math.PI/2+(n.guard/(STEP*6))*TAU);
      c.strokeStyle='#fffdd7';c.lineWidth=4.5*size;c.stroke();
      sprite(c,this.art.fleet,4,d*.354,-d*.334,d*.33);
    }
    if(beacon && !lit && s.leg===3 && s.tick<84*STEP) {
      const count=21-Math.floor(s.tick/STEP)%21;
      const r=16.5*size;
      ellipse(c,0,-d*.237,r,r);c.fillStyle='#062440ed';c.fill();
      c.lineWidth=1.7*size;c.strokeStyle='#446681';c.stroke();
      c.beginPath();c.arc(0,-d*.237,r,-Math.PI/2,(21-(s.tick/STEP)%21)/21*TAU-Math.PI/2);
      c.strokeStyle='#fff0a8';c.lineWidth=2.8*size;c.stroke();
      counter(c,count+'s',0,-d*.237,13.6*size,'#ffe4a0');
    }
    c.restore();
  }
  fleet(b,t,between) {
    const c=this.c,u=this.ui;
    const a=b.path[b.i],z=b.path[b.i+1];
    const p=Math.min(1,b.p+between);
    const start=this.spots[a],end=this.links[a][z];
    const {x,y}=along(start,end,p);
    const ahead=along(start,end,p+.018);
    const angle=Math.atan2(ahead.y-y,ahead.x-x);
    const right=ahead.x>x;
    const wind=this.s.gust[b.team]>0;
    const d=(b.count>=20?49:42)*u;
    c.save();
    c.translate(x,y);c.rotate(angle);
    for(let j=0;j<3;j++) {
      const to=Math.min(1,p*6);
      for(const side of [-1,1]) {
        const len=(wind?1.58:1.1)*d*to;
        c.strokeStyle=rgba('#e8fff9',.69-.18*j);
        c.lineWidth=(2.5-j*.65)*u;
        c.beginPath();c.moveTo(-d*.13,side*.08*d);
        c.quadraticCurveTo(-len*.46,side*(.17+j*.027)*d,-len*(.98-j*.14),side*(.215+j*.07)*d);
        c.stroke();
      }
    }
    c.rotate(-angle);
    ellipse(c,0,0,.44*d,.126*d);c.fillStyle='#04173491';c.fill();
    if(wind) flare(c,0,-.12*d,.78*d,'#a4fff8c9');
    c.rotate(Math.sin(t*4+b.id)*.043);
    sprite(c,this.art.fleet,b.team-1,0,-d*.343,d,right!==(b.team===BLUE));
    c.restore();
    const k=17*u;
    const w=(b.count>99?39:b.count>9?31:23)*u;
    pill(c,x-w/2,y-k*.26,w,k*1.17,k*.44);
    c.lineWidth=4.2*u;c.strokeStyle='#04132a';c.stroke();
    c.lineWidth=1.7*u;c.strokeStyle=tones[b.team];c.stroke();
    c.fillStyle=b.team===BLUE?'#04419a':'#a71b1b';c.fill();
    counter(c,String(b.count),x,y+.36*k,k,'#ffffff','#07192f50');
  }
  effects() {
    const c=this.c,u=this.ui;
    this.fx=this.fx.filter(f=>this.t-f.birth<f.life);
    const reduced=this.motion.matches;
    for(const f of this.fx) {
      const age=cap((this.t-f.birth)/f.life,0,1);
      const p=f.type==='clash'?this.xy(f.from,f.to,f.p):this.spots[f.id];
      if(!p) continue;
      const d=p.d||this.size*.53;
      const col=tones[f.t] || '#ffcb5b';
      c.save();
      c.translate(p.x,p.y);c.globalAlpha=1-age*age;
      if(f.type==='point') {
        const m=reduced?1:age;
        counter(c,'+'+f.points,d*.296,-d*(.16+.32*m),19*u,'#ffe782','#532713');
        c.restore();continue;
      }
      if(f.type==='storm' && age<.57) {
        c.save();
        const h=p.y;
        c.strokeStyle='#cc8aff';c.lineWidth=9*u;c.lineJoin='round';
        c.beginPath();c.moveTo(0,-h);
        for(let j=1;j<=12;j++) c.lineTo(j===12?0:Math.sin((j+f.id)*913)*d*.21,-h*(1-j/12));
        c.stroke();c.lineWidth=3.5*u;c.strokeStyle='#fffad7';c.stroke();
        flare(c,0,0,d*.72,'#fff6b8ff');c.restore();
      }
      if(['capture','clash','hit','storm','block','treasure'].includes(f.type)) {
        const reward=f.type==='capture' || f.type==='treasure';
        if(age<.36) flare(c,0,0,d*(.43+age),reward?rgba(col,.7-age):'#fff9beae');
        if(!reduced) {
          const range=d*(reward?.88:.68)*(1-(1-age)**3);
          c.lineWidth=(1-age)*5*u;c.strokeStyle=rgba(reward?col:'#fff2a3',1-age);
          ellipse(c,0,0,range*.88,range*.72);c.stroke();
          for(let j=0;j<17;j++) {
            const a=j*TAU/17,dist=range*(.55+(j*7%13)*.056);
            const x=Math.cos(a)*dist, y=Math.sin(a)*dist*.79+age*age*17*u;
            c.fillStyle=j%3===0?col:j%3===1?'#fffad9':'#ffcf51';
            if(j%2) star(c,x,y,5.2*(1-age)*u);
            else {ellipse(c,x,y,3.3*u*(1-age),2.2*u*(1-age));c.fill();}
          }
        }
      }
      const text={hit:'−'+f.count,storm:'−'+f.count,block:'Blocked',supply:'+'+f.count,reinforce:'+'+f.count,dark:'Empty',clash:'−'+f.lost,treasure:f.t?'+'+f.value:null}[f.type];
      if(text) counter(c,text,0,-d*(.06+(reduced?.2:age*.35)),(f.type==='clash'?16:22)*u,
        f.type==='hit'||f.type==='storm'?'#ffba85':f.type==='reinforce'?col:'#fff6d9');
      c.restore();
    }
  }
  draw(time,input,interpolation=0) {
    this.t=time;
    const c=this.c,s=this.s,t=this.motion.matches?.1:time;
    if(!s || !this.spots.length) return;
    c.clearRect(0,0,this.w,this.h);
    c.lineCap='round';c.lineJoin='round';
    this.water(t);
    this.lanes(t,input);
    for(const n of s.nodes) this.island(n,t,input);
    this.cache(t);
    for(const n of s.nodes) {
      const danger=n.team===BLUE && !n.guard && s.ships.reduce((sum,b)=>
        sum+(b.team===RED && b.path.at(-1)===n.id?b.count:0),0)>n.units;
      plate(c,this.spots[n.id],n,t,this.ui,danger);
    }
    for(const ship of s.ships) {
      const planned=input.planning && ship.team===BLUE && ship.born===s.tick;
      const part=planned?.52:interpolation*(s.gust[ship.team]>0?2:1)/(duration(s,ship)*STEP);
      this.fleet(ship,t,part);
    }
    this.effects();
    for(const g of input.drags) {
      if(g.power!=null) {
        if(g.moved) sprite(c,this.art.fleet,g.power+3,g.x,g.y-33*this.u,49*this.u);
        continue;
      }
      if(!g.moved) continue;
      const plans=orders(s,g.from,g.hover,input.fraction);
      const count=plans.length?plans.reduce((v,o)=>v+o.count,0):g.from.reduce((v,id)=>v+amount(s.nodes[id],input.fraction),0);
      if(count) {
        const x=cap(g.x,34*this.ui,this.w-34*this.ui),y=Math.max(24*this.ui,g.y-53*this.ui);
        const w=64*this.ui;
        pill(c,x-w/2,y-16*this.ui,w,32*this.ui);
        c.fillStyle='#082e5a';c.fill();c.lineWidth=2*this.ui;c.strokeStyle='#a4fbff';c.stroke();
        c.fillStyle='#e7f7ff';sailIcon(c,x-w/2+7*this.ui,y-8*this.ui,16*this.ui);
        counter(c,String(count),x+10*this.ui,y,20*this.ui);
      }
    }
  }
}

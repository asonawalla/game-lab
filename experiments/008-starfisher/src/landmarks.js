// These silhouettes sit well behind the playing plane. They are baked into
// the reef once and never participate in hit testing.
function relics(h,loc,p,r){
  const dark=tint(p[3],ink,.72),midnight=tint(p[3],ink,.5);
  const haze=tint(p[1],p[3],.42);
  const y=h-12;
  if(loc===0){
    const x=round(W*.19),b=h-33;
    opacity(.62,()=>{
      // Anchor, wedged in a bed of kelp.
      for(let i=0;i<7;i++){
        ring(x+7+5*i,b-34+round(sin(i*.46)*6),3,dark,i%2?2:1);
      }
      for(let i=0;i<4;i++)ring(x+7,b-33,7-i,dark);
      line(x+4,b-28,x-5,b+3,dark,5);
      line(x-9,b-27,x+17,b-20,dark,4);
      line(x-8,b-28,x+17,b-21,midnight);
      for(let i=0;i<5;i++)path(curve([x-23,b-13+i,x-16,b+6+i,x+5,b+10+i,x+16,b-2+i]),dark);
      poly([x-26,b-18,x-27,b-5,x-14,b-12],dark);
      poly([x+22,b-9,x+7,b-5,x+17,b+3],dark);
      disc(x-2,b+12,26,dark,7);
      frond(x-19,b+13,19,6,midnight,3);
      frond(x+8,b+13,12,7,dark,3);
    });
    for(let j=0;j<4;j++){
      const u=W*.74+7*j;
      rect(u,y-7,4,11,dark);line(u,y-5,u+4,y-5,midnight);
    }
  }
  if(loc===1){
    // Pale, drifting silhouettes in the distant grove.
    for(const [a,b,size] of [[.12,.42,20],[.61,.71,23],[.88,.3,12]]){
      const x=W*a,y=h*b;
      opacity(.24,()=>{
        for(let i=-3;i<=3;i++){
          const xx=x+size*i*.25;
          path(curve([xx,y,xx+5,y+size,xx-9,y+size*1.4,xx+2,y+size*2]),'#5996c8');
        }
        disc(x,y,size,haze,round(size*.75));
        disc(x,y+size*.32,size*.95,p[3],size*.35);
        for(let i=-2;i<=2;i++)disc(x+i*.31*size,y+size*.25,size*.24,haze,size*.23);
        path(curve([x-size,y,x-size,y-size,x+size,y-size,x+size,y]),'#6aa8e3');
        for(let i=0;i<8;i++)dot(x+(r()-.5)*size*1.5,y-r()*size*.42,'#a4d6ff');
      });
    }
    for(let i=0;i<W*.19;i++){
      const x=r()*W,yy=h-r()*h*.44;
      opacity(.18+r()*.25,()=>disc(x,yy,r()*1.3,'#51e3d6'));
    }
  }
  if(loc===2){
    // Remains of a submerged aqueduct.
    const span=round(min(55,W*.145)),baseline=y-h*.25;
    const col=round(W*.52);
    opacity(.56,()=>{
      for(let i=-2;i<=1;i++){
        const start=col+i*span,end=start+span;
        for(let x=start;x<=end;x++){
          const yy=baseline+span*.36-sqrt(max(0,(span*.5)**2-(x-start-span*.5)**2))*.78;
          rect(x,yy-11,1,11,midnight);
          dot(x,yy-11,haze);
          if(x%6===0)rect(x,yy-8,1,7,dark);
        }
      }
      for(let i=-2;i<=2;i++){
        const x=col+i*span;
        rect(x-5,baseline+8,11,y-baseline,dark);rect(x-5,baseline+7,3,y-baseline,midnight);
        rect(x-9,baseline+6,19,6,dark);rect(x-9,baseline+4,19,2,midnight);
        rect(x-6,baseline+2,13,3,dark);rect(x-3,baseline,7,2,midnight);
        for(let j=0;j<6;j++)rect(x+2,baseline+12+j*7,2,2,midnight);
        if(i%2)frond(x,baseline+5,14,4,midnight,3);
      }
    });
  }
  if(loc===3){
    const x=round(W*.66),b=round(y-h*.09);
    opacity(.66,()=>{
      // A wreck flying a single tattered pennant.
      poly([x-60,b+7,x+36,b-5,x+67,b-21,x+58,b+8,x+8,b+29,x-39,b+25],dark);
      path([x-60,b+6,x+36,b-6,x+67,b-22],midnight,2);
      rect(x-55,b-9,24,19,dark);line(x-57,b-8,x-31,b-10,midnight,2);
      for(let i=0;i<7;i++)disc(x-35+i*12,b+12-i*2,2,p[3]);
      line(x,b,x-14,b-63,dark,3);line(x-35,b-36,x+19,b-46,dark,2);
      path([x-46,b-8,x-13,b-58,x+54,b-13],midnight);
      poly([x-13,b-62,x+12,b-62,x+4,b-58,x+13,b-55,x-12,b-54],dark);
      poly([x-29,b-36,x+10,b-44,x+20,b-20,x+14,b-26,x+13,b-14,x-3,b-12,x-7,b-24,x-11,b-12,x-29,b-13,x-24,b-24],midnight);
      for(let i=0;i<4;i++)coral(x+49+r()*16,y,r()*33,midnight,r);
    });
  }
  if(loc===4){
    for(let j=0;j<160;j++){
      const x=W*r(),yy=h*(.25+.74*r());
      opacity((.08+r()*.4)*yy/h,()=>shine(x,yy,r()>.88?1:0,white,'#99d7ff'));
    }
    for(let k=0;k<3;k++){
      const a=W*(.15+.31*k),b=h*(.63+.2*r());
      const points=[];
      for(let j=0;j<7;j++)points.push(a+10*j,b+sin(j*1.7+k)*9);
      opacity(.23,()=>path(points,'#8bb6ea'));
      for(let i=0;i<14;i+=2)opacity(.51,()=>shine(points[i],points[i+1],i%3===0?2:1,'#abe6ff','#7294de'));
    }
  }
}
let shadeFish=null;
function visitor(t){
  const u=(game.legTime-71)/28;
  if(calm||u<=0||u>=1)return;
  if(!shadeFish)shadeFish=tile(170,70,()=>{
    const c='#0d1231';
    shape([32,33,22,19,8,37,1,6,20,7,22,10,28,15,33,9,42,4,44,3,
      44,19,39,22,37,26,72,49,100,6,135,12,161,15,171,36,155,46,
      133,62,79,62,32,33],c);
    shape([88,42,79,55,70,65,55,69,84,69,99,61,107,47],c);
    shape([65,35,62,31,53,20,47,20,65,17,78,21,85,30],c);
  });
  const k=field.w/306, x=mix(-172*k,W+3,u), y=fy(.61)-31*k+sin(t*.53)*4;
  opacity(.35,()=>blit(shadeFish,x,y,false,k));
}

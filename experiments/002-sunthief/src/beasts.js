// The dragon is articulated at the neck and jaw. The head faces +x, its eye at
// (0,0). Horn, scale and whisker highlights all echo the sun carried by the cat.
const ink='#100f24', coal='#19172f', steel='#2a2841', dusk='#4c3954';
const gold='#ffb339', blaze='#ff4c26', bone='#fff1ad', vermilion='#ce2630';
const dd=['#0e1020','#181932','#212b40','#314058','#58415a','#843044','#d13929','#ff7027','#ffc44e','#fff7bd'];
const headArt=art(166,118,()=>{
  c.translate(100,77);
  const [K,B,D,S,M,R,O,F,A,I]=dd;
  // Far horn, fin and a windblown mane.
  poly(R,[-12,-18,-34,-40,-69,-49,-44,-38,-53,-39,-29,-30,-22,-14]);
  path(F,[-50,-42,-35,-39,-12,-18]);
  poly(K,[-8,-16,-46,-32,-40,-23,-88,-30,-65,-14,-87,-14,-59,0,-80,6,-47,14,-62,24,-22,23,-12,33,-6,20]);
  poly(O,[-14,-18,-45,-32,-33,-21,-61,-29,-80,-29,-96,-38,-81,-24,-52,-12,-78,-16,-56,-3,-76,-3,-48,7,-69,18,-31,11]);
  poly(F,[-29,-21,-60,-28,-79,-29,-96,-38,-79,-26,-57,-25]);
  poly(F,[-62,-8,-78,-16,-58,-10,-46,-6]);
  poly(R,[-18,-17,-48,-23,-35,-16,-64,-24,-55,-17,-73,-16,-43,-8,-60,-6,-44,0,-61,4,-33,9,-47,19,-11,14]);
  // Antler crown.
  poly(K,[-6,-17,-23,-37,-47,-42,-64,-57,-63,-50,-87,-55,-64,-41,-48,-36,-54,-31,-37,-30,-26,-17]);
  poly(A,[-9,-16,-24,-39,-34,-41,-41,-53,-42,-42,-53,-45,-70,-64,-65,-51,-89,-58,-72,-47,-55,-40,-38,-35,-28,-30,-24,-17]);
  poly(I,[-11,-22,-23,-39,-33,-41,-41,-53,-38,-40,-53,-45,-70,-64,-58,-45,-50,-42,-31,-37,-25,-36]);
  poly(I,[-87,-57,-68,-48,-60,-47,-67,-52]);
  poly(O,[-16,-17,-28,-34,-44,-38,-35,-34,-45,-35,-30,-30,-26,-19]);
  // Long ear, crest, skull and snout.
  poly(K,[-17,-10,-38,-23,-62,-24,-52,-13,-25,1]);
  poly(S,[-21,-11,-37,-21,-58,-23,-46,-17]);
  poly(R,[-27,-7,-41,-16,-51,-19,-45,-14]);
  poly(K,[-39,-8,-28,-13,-23,-24,-20,-20,-7,-25,1,-21,9,-18,18,-6,26,-2,33,-4,39,-9,49,-8,53,-3,52,4,47,11,34,13,28,10,16,14,5,12,-7,20,-22,22,-30,30,-32,21,-49,25,-39,11,-56,13,-41,4,-57,2]);
  poly(D,[-30,-2,-20,-13,-21,-21,-17,-18,-6,-22,7,-17,16,-4,24,-1,13,-1,17,3,7,7,-6,8,-15,15,-32,22,-26,11,-44,15,-30,5,-43,3]);
  poly(S,[-18,-18,-8,-23,4,-20,11,-14,7,-13,-3,-17,-10,-15]);
  poly(M,[-4,-20,6,-17,11,-12,6,-13,1,-16]);
  poly(D,[15,2,28,-1,35,-4,39,-8,49,-7,51,-2,49,2,44,5,45,8,31,9,26,7,14,9,8,7]);
  poly(S,[17,0,32,-3,39,-8,48,-7,38,-4,32,2,22,1,25,4,15,4]);
  poly(M,[36,-6,40,-9,49,-8,50,-5,42,-6]);
  path(F,[10,-16,17,-7,25,-3,32,-4,39,-9,48,-8,51,-5]);
  poly(K,[39,-3,44,-5,49,-3,44,-2,42,1]);
  path(F,[40,-3,44,-5,48,-4]);
  poly(K,[4,-8,16,-7,23,-14,19,-5,10,-3,15,0,9,3,12,5,-3,7,-12,3,-19,-4,-11,-4,-16,-9,-5,-6]);
  poly(S,[-15,-1,-10,4,-2,8,-11,7,-17,4,-28,6,-22,2]);
  poly(S,[-19,9,-30,18,-24,9,-35,11,-29,8]);
  poly(B,[-23,-9,-16,-3,-22,1,-31,0,-26,-3,-35,-9]);
  path(M,[-23,-9,-18,-4,-24,-5,-29,-7]);
  path(S,[-24,2,-18,0,-13,3]);
  path(S,[-9,-13,0,-15,6,-10]);
  // Flamelike eyebrows and chin spurs.
  poly(O,[10,-1,9,-9,17,-17,8,-14,5,-10,-6,-13,-24,-27,-21,-16,-37,-24,-30,-12,-19,-9,-27,-8,-10,-5,1,-4]);
  poly(F,[9,-2,6,-10,0,-11,-11,-16,-24,-27,-17,-15,-26,-19,-19,-13,-5,-11,-14,-10,0,-7]);
  poly(A,[7,-4,-5,-10,-16,-14,-11,-10,-22,-12,-6,-7]);
  path(I,[-15,-13,-6,-10,2,-8,7,-5]);
  poly(K,[7,1,2,4,-8,3,-14,-3,-9,-4,5,-1]);
  poly(F,[7,0,1,5,-8,4,-15,-4,-6,-4]);
  poly(I,[5,1,0,4,-7,2,-12,-3,-5,-2]);
  poly('#ffffff',[-7,-2,3,1,0,3,-5,2]);
  box(-1,0,1,3,R);
  path(A,[5,4,1,6,-7,6]);
  poly(O,[-4,9,-10,15,-21,17,-36,29,-33,21,-47,27,-42,19,-61,26,-43,13,-51,18,-32,11,-41,19,-22,13,-15,13]);
  poly(F,[-8,11,-16,16,-23,17,-32,24,-27,17,-43,24,-32,15,-41,19,-33,14,-22,13,-24,15,-15,13]);
  poly(A,[-14,14,-22,17,-31,22,-25,16,-20,15]);
  // Snarl, lip and teeth.
  path(R,[-2,12,7,9,17,12,29,8,38,10,48,7],3);
  path(F,[5,11,10,10,16,12,30,9,38,11,47,8]);
  for(const [x,y,h,w] of [[9,11,4,3],[15,13,4,3],[21,11,6,4],[28,10,5,4],[34,11,4,3],[46,9,7,4],[40,10,12,6]]){
    poly(A,[x-w*.58,y,x+w*.42,y,x+w*.4,y+h*.45,x-w*.74,y+h,x-w*.4,y+h*.52]);
    poly(I,[x-1,y,x+w*.42,y,x+w*.4,y+h*.4,x-w*.74,y+h]);
  }
  for(let i=0;i<4;i++){
    const x=22+i*4;px(x,5-i%2,S);px(x+1,5-i%2,K);
  }
});
const jawArt=art(98,64,()=>{
  c.translate(34,23);
  const [K,B,D,S,M,R,O,F,A,I]=dd;
  poly(K,[-16,4,1,-1,17,7,35,7,50,5,53,8,46,16,31,18,18,15,12,22,-3,13,-14,16,-10,10,-26,17]);
  poly(S,[3,7,19,11,36,12,48,9,44,14,31,16,16,13,9,17]);
  poly(D,[1,4,11,10,22,12,34,16,15,14,13,19]);
  poly(R,[-12,1,4,0,25,7,51,5,44,11,28,11,19,10]);
  path(F,[0,3,22,9,44,8,50,5]);
  for(const [x,y,h,w] of [[14,7,4,3],[22,9,5,4],[29,9,4,3],[36,9,6,4],[45,8,10,5]]){
    poly(A,[x-w*.66,y,x+1,y-h,x+w*.5,y]);
    poly(I,[x-1,y-1,x+1,y-h,x+w*.4,y-1]);
  }
  poly(O,[33,15,42,14,32,23,21,33,23,25,12,29,19,17,23,19]);
  poly(F,[39,15,27,23,23,27,25,21,19,24,22,18,30,17]);
  path(A,[47,14,31,17,29,19]);
});
function dragonHead(x,y,angle,size,dir,tm,jaw=.2,fire=0){
  at(x,y,dir*size,size,angle,()=>{
    const k=sin(tm*4),f=sin(tm*2.3);
    glow(21,13,40,'#ff572048');
    at(-7,11,1,1,jaw,()=>blit(jawArt,-34,-23));
    poly('#540f26',[-14,11,3,9,22,13,11,12+21*jaw,-4,15+12*jaw,-10,16]);
    poly('#ee3524',[-5,10,13,12,19,11+22*jaw,4,10+16*jaw]);
    if(fire>.05)glow(24,12+16*jaw,22*fire+4,'#ffad32eb');
    ribbon('#7d2936',[32,4,80,-15,50,-67+10*f,84,-52+16*k],2);
    path('#f89133',bez([32,4,79,-16,50,-67+10*f,84,-52+16*k]));
    blit(headArt,-100,-77);
    // Streaming ribbons from the mane.
    for(let i=0;i<3;i++){
      const b=sin(tm*6-i*2)*7;
      ribbon(i===0?'#ff6125':'#ad2d2d',[-35-i*4,-15+i*18,-65,-15+i*18+b,-73,-7+i*18-b,-108,-22+i*17+b],4);
    }
    glow(-1,0,13+sin(tm*4)*2,'#ff741799');
    path('#fffad6',[-6,-1,-3,1,3,1]);
    // Near whisker whips under the chin.
    let tipY=34+k*10;
    const a=bez([36,5,68,8+f*4,55+k*9,51+f*9,26,44+k*4]);
    const b=bez([26,44+k*4,1,42+k*4,4,29+f*4,-17,tipY]);
    const d=bez([-17,tipY,-44,42+k*13,-47,70-f*8,-86,48+f*14]);
    path('#701f32',a.concat(b),2);path('#fe7628',a.concat(b,d));
    path('#ffe369',a);
    disk(36,5,2,'#ffd558');
  });
}
// Tail-to-neck splines with a moving, overlapping row of armor plates.
function wyrm(spine,thickness,side=1){
  const [K,B,D,S,M,R,O,F,A]=dd;
  let x=spine[0],y=spine[1],len=0,steps=[];
  for(let i=2;i<spine.length;i+=2) {
    const dx=spine[i]-x,dy=spine[i+1]-y,w=hypot(dx,dy);
    if(w<.01)continue;
    steps.push({x,y,dx:dx/w,dy:dy/w,l:len,w});len+=w;
    x=spine[i];y=spine[i+1];
  }
  if(len<5)return;
  let i=0,pts=[];
  for(let l=0;l<=len;){
    while(i<steps.length-1 && steps[i].l+steps[i].w<l)i++;
    const s=steps[i],f=l-s.l,t=l/len,r=max(1,thickness*min(1,pow(t,.78)*1.15));
    pts.push({x:s.x+s.dx*f,y:s.y+s.dy*f,u:s.dy*side,v:-s.dx*side,r});
    l+=max(2,r*.35);
  }
  function xy(a,t,offset=0){return [a.x+a.u*a.r*t-a.v*side*offset,a.y+a.v*a.r*t+a.u*side*offset]}
  for(let j=1;j<pts.length;j++){
    const a=pts[j-1],b=pts[j],r=b.r;
    const quad=(lo,hi,col)=>poly(col,[...xy(a,lo,-1),...xy(a,hi,-1),...xy(b,hi,1),...xy(b,lo,1)]);
    if(j%2===1) {
      poly(j%4===1?O:R,[...xy(a,.72),...xy(a,1.6,-r*.73),...xy(b,1.2),...xy(b,.83,r*.46)]);
      if(r>7)path(F,[...xy(a,1.6,-r*.73),...xy(b,1.2)]);
    }
    quad(-1.06,1.06,K);quad(-.79,.84,B);quad(-.23,.86,D);
    quad(-.94,-.69,R);
    path(O,[...xy(a,-.98),...xy(b,-.98)]);
    if(r>5){
      path(S,[...xy(a,.69),...xy(b,.52),...xy(a,.29)]);
      path(K,[...xy(a,-.55),...xy(b,-.97)]);
      path(B,[...xy(a,.22),...xy(b,.06),...xy(a,-.21)]);
      path(M,[...xy(a,.86),...xy(b,.83)]);
    }
  }
}
function joined(...segments) {
  let out=segments.shift();
  for(const seg of segments)out=out.concat(bez(out.slice(-2).concat(seg),42));
  return out;
}
function titleDragon(tm){
  const k=sin(tm*1.53),j=sin(tm*1.1);
  const x=433+4*j,y=110+3*k;
  let p=joined([309,235],[354,256,507,224,553,158+7*j],[600,98,556,45+7*k,517,48+7*j],[472,52,476,69+k*6,x+8,y-6]);
  wyrm(p,24,-1);
  dragonHead(x,y,-.415+.038*j,1.22,-1,tm,.23+.07*sin(tm*1.9));
}

const fur='#0c0c1b', nightFur='#211d37', backFur='#37304b',warmFur='#9b4b4e',rimFur='#ffab42';
function catFace(big,blink) {
  // Ears tilt backward in a sprint, but stand up to look at the dragon.
  if(big) {
    poly(fur,[0,-4,6,-11,7,-2,7,2,2,2]);
    poly(warmFur,[3,-4,6,-9,6,-4]);
    line(6,-10,7,-4,rimFur);
    poly(fur,[-9,1,-7,-3,-8,-11,-1,-6,4,-6,7,-3,9,0,8,1,7,4,2,6,-5,5,-9,3,-7,2]);
    poly(nightFur,[-8,-10,-2,-5,-6,-3]);
    poly(backFur,[-7,-8,-3,-5,-5,-5]);
    line(-8,-10,-7,-5,warmFur);path(warmFur,[-7,-10,-2,-6,2,-6]);
    path(rimFur,[-1,-6,4,-6,7,-3,8,-1]);
    poly(nightFur,[-8,1,-7,-2,-5,-4,-5,1,-3,3,-7,2]);
    line(-6,4,-3,4,nightFur);
    if(!blink){
      box(2,-3,3,4,'#ffaf29');box(1,-2,2,2,'#ffcf52');
      box(2,-3,3,2,'#fff48d');box(4,-3,1,3,fur);px(3,-3,'#ffffff');
    } else path(gold,[1,-1,3,-2,4,-2]);
    line(8,1,10,0,warmFur);line(7,2,11,2,warmFur);
    px(8,-1,'#fff4a7');line(7,3,5,4,gold);
  }else{
    poly(fur,[-6,-2,-6,-7,-1,-4,1,-4,4,-7,5,-2,7,1,5,3,1,4,-5,3]);
    path('#c25438',[-6,-6,-2,-4,1,-4,4,-7,5,-3]);
    line(4,-6,5,-2,rimFur);
    line(-5,-3,-5,-1,backFur);
    box(2,-2,2,2,blink?fur:gold);
    px(3,-2,blink?fur:bone);
    px(6,1,rimFur);line(4,3,5,2,warmFur);
  }
}
function scarf(x,y,len,tm,strength,width,wind=0){
  // Two cloth strips pinned to the neck. Their wave travels away from the knot.
  for(let j=1;j>=0;j--){
    let a=[],b=[],k=[];
    const m=(j?.7:1)*len;
    for(let i=0;i<=m;i+=1){
      const u=i/m,px=x-i,dy=sin(9*u-tm*7+.7*j)+.34*sin(u*16-tm*10);
      const py=y+u*(wind+(j?3:-3))+strength*(dy*(.12+u*.8)-sin(u*4+j*2)*.55);
      const w=width*(j?.7:1)*(.92+.12*sin(u*9-tm*5))*(1-.45*pow(u,6));
      a.push(px,py-w/2); b.unshift(px,py+w/2);
      k.push(px,py-w/2+1+sin(u*8-tm*4)*.4);
    }
    poly(j?'#9e1431':'#f32922',a.concat(b));path(j?'#f13721':'#ff721b',a);path(j?'#79182f':'#9a132a',b);
    if(!j&&width>4)path('#ff4b16',k);
  }
}
function sunCharm(x,y,big,tm) {
  const r=big?2.5:1.45;
  glow(x,y,r*5,'#ff691889');disk(x,y,r,'#ff8315');disk(x,y,r*.72,'#ffdb44');
  glow(x,y,r*3,'#ffdd427a');
  sparkle(x,y,r+(1+sin(tm*4)), '#fff7ac');px(x,y,'#ffffff');
}
function seatedCat(x,y,s,face,t,wind=0) {
  at(x,y,face*s,s,0,()=>{
    const f=sin(t*3)*.5,sw=sin(t*2.6);
    const tail=bez([-7,-4,-28,-1,-20,15+sw*4,-31,10+sw*5],22);
    path(fur,tail,4);path(nightFur,tail.map((v,i)=>i%2?v-1.5:v),1);
    disk(tail.at(-2),tail.at(-1),1.5,fur);
    poly(fur,[-11,0,-13,-4,-12,-9,-9,-12,-6,-14,-3,-19,5,-18,6,-12,5,-9,6,-2,8,-1,8,1,-10,1]);
    poly(nightFur,[-12,-4,-11,-9,-6,-12,-9,-8,-5,-6,-6,-4,-11,-2]);
    path(backFur,[-12,-6,-11,-9,-9,-11,-6,-12]);
    path(warmFur,[-13,-5,-12,-8,-11,-10,-8,-12]);
    path(rimFur,[5,-12,5,-8,6,-2,8,-1]);
    path(backFur,[1,-7,2,-2,4,-1]);
    box(5,-1,1,2,nightFur);line(-6,-1,-3,-1,nightFur);
    at(0,-20+f,1,1,0,()=>catFace(true,mod(t,4.7)>4.55));
    scarf(-5,-15+f,39,t*.63,3.85,3.45,wind);
    poly('#f0251e',[-7,-16,1,-15,6,-17,6,-13,3,-12,-8,-14]);
    path('#ff811b',[-7,-16,1,-15,5,-16]);box(-8,-16,3,3,'#d71a24');
    sunCharm(5,-13,true,t);
  });
}
// Contact, compression, gather, launch and extension. Each pair gives a paw
// relative to its shoulder/hip. Offset the far pair for a four-beat gallop.
const gallop=[
  [-6,-8,5,-8,-3,-1,13,0],[-6,-8,5,-7,2,-2,9,0],
  [-5,-8,5,-7,5,-2,4,0],[-4,-9,4,-7,6,0,0,0],
  [-4,-10,3,-8,3,0,-2,-1],[-5,-9,4,-9,-1,0,-3,-3],
  [-5,-8,5,-10,-6,0,2,-4],[-6,-8,6,-11,-11,0,8,-4],
  [-7,-9,6,-11,-15,-2,15,-5],[-7,-10,7,-10,-17,-5,17,-6],
  [-7,-10,7,-9,-14,-5,17,-4],[-6,-9,6,-9,-10,-3,16,-2]
];
function runningCat(x,y,anim,t,state,vy,turn=0){
  at(x,y,1,1,turn,()=>{
    const sprint=state==='dash',airborne=state==='jump',fly=state==='fly';
    const i=mod(floor(anim*12),12);
    let [hx,hy,sx,sy,ax,ay,bx,by]=gallop[i];
    let [,,,,fx,fy,gx,gy]=gallop[(i+10)%12];
    if(airborne||fly||sprint){
      [hx,hy,sx,sy]=[-6,-8,6,-9];
      if(sprint) [ax,ay,bx,by,fx,fy,gx,gy]=[-16,-8,17,-7,-14,-5,15,-6];
      else if(fly)[ax,ay,bx,by,fx,fy,gx,gy]=[-12,-3,10,-4,-8,-3,7,-4];
      else if(vy<0)[ax,ay,bx,by,fx,fy,gx,gy]=[-13,-2,15,-7,-9,-1,13,-5];
      else [ax,ay,bx,by,fx,fy,gx,gy]=[-10,-5,14,-1,-6,-3,10,-1];
    }
    const tail=bez([hx,hy,hx-10,hy-1,hx-16,hy-9+sin(t*11)*6,hx-22,hy-5+sin(t*11-1)*4],16);
    path(fur,tail,3);path(nightFur,tail,1);
    function leg(fore,X,Y,col) {
      const x0=fore?sx:hx,y0=fore?sy:hy;
      const midX=(x0+X)/2+(fore?-2:2.5),midY=(y0+Y)/2;
      line(x0,y0,midX,midY,col,fore?4:5);line(midX,midY,X,Y-1,col,3);box(X,Y-2,3,2,col);
      if(!fore)line(midX,midY,midX-1,midY+1,col,3);
    }
    leg(false,fx,fy,backFur);leg(true,gx,gy,backFur);
    line(hx,hy,sx,sy,fur,8);disk(hx,hy,4,fur);disk(sx,sy,4,fur);
    leg(false,ax,ay,fur);leg(true,bx,by,fur);
    line(hx-2,hy-4,sx,sy-4,backFur);
    at(sx+4,sy-2,1,1,0,()=>catFace(false,false));
    scarf(sx+1,sy-2,sprint?39:27,t,sprint?1:2.2,3,sprint?-1:clamp(-vy*.022,-6,8));
    line(sx,sy-4,sx+4,sy+2,'#ff3820',3);
    sunCharm(sx+5,sy+2,false,t);
  });
}

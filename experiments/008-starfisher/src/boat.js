// The skipper is drawn in layers so the face, tail and neckerchief react independently.
const coats=[
 ['#ffab49','#f27735','#c54432','#ffda79','#fff0c0','#9f352a'],
 ['#64618d','#484574','#2b2a52','#9693b2','#fff0d4','#262042'],
 ['#fff4d5','#edc6ae','#b8898b','#ffffe9','#fff8dc','#c67e76'],
 ['#d89d78','#a55948','#683943','#ffc59a','#fff0ce','#56313a']
];
const catBody=[
 '...kkk............kkk...',
 '...kokk..........kkok...',
 '...kookkkkkkkkkkkkoook..',
 '..koppkoohhhhhoookppok..',
 '..koppoooaooaoooooppok..',
 '..kooooaoaooaoaoooooook.',
 '.khoooooaoooaooooooooook',
 '.koooooooooooooooooooook',
 '.koooooooooooooooooooook',
 'kooooooooooooooooooooook',
 'kooooooooooowwwwwooooook',
 'kaooooooowwwwwwwwwwwwook',
 'kaoooooowwwwwwwwwwwwwwok',
 'kaaooowwwwwwwwwwwwwwwwok',
 '.kaaaowwwwwwwwwwwwwwwak.',
 '..kbbaaawwwwwwwwwwwabk..',
 '...kkkkbbbbbbbbbbbkkk...',
 '...kttttttttttttttk.....',
 '...klttttttttttlllkkk...',
 '..kaookllllllloowwkook..',
 '..kooooowwwwwwowwwkoook.',
 '.khooooowwwwwwwoowkooowk',
 '.kooooooowwwwwwwwwawwwwk',
 '.kaaooooaawwwwwwwaakkkk.',
 'kaaaooooooaawwwwook.....',
 'kaaooowwwwaawwawwwwk....',
 '.kkwwwwwwwwkkwwwwwwk....',
 '...kkkkkkkk..kkkkkk.....'
];
const skippers=coats.map(([o,a,b,h,w])=>sprite(catBody,{o,a,b,h,w,k:ink,t:'#52edd6',l:'#168aa2',p:'#ee7e80'}));
function drawCat(x,y,t,pose='idle'){
  const [o,a,b,h,w]=coats[seedColor];
  const blink=(t+2.12)%4.71<.15;
  // Tail swings around the capstan.
  for(let i=0;i<2;i++){
    for(let j=0;j<14;j++){
      const f=j/13, d=sin(t*3.4-.2*j);
      disc(x+2-j+round(2*d*f),y+23-round((10+3*d)*f**2),3-i,i?(j===13?w:j%6<3?a:o):ink);
    }
  }
  const lift=pose==='happy'?round(-abs(sin(t*7))*2):0;
  y+=lift;
  const flap=round(2*sin(t*4));
  path([x+6,y+18,x-2,y+16,x-7,y+16+flap],'#13657c',4);
  path([x+7,y+18,x-1,y+16,x-7,y+16+flap],'#49e7d2',2);
  paste(skippers[seedColor],x,y);
  for(let k of [9,18]){
    if(blink||pose==='happy'){
      path([x+k-1,y+10,x+k,y+9,x+k+2,y+10],ink);
    }else {
      rect(x+k,y+8,2,4,ink);dot(x+k,y+8,white);
    }
    rect(x+k-2,y+12,3,1,'#ff9a8e');
  }
  rect(x+13,y+11,2,1,'#863342');dot(x+14,y+12,'#863342');
  if(pose==='happy') {rect(x+13,y+13,3,2,ink);dot(x+14,y+14,'#ed6283')}
  else {dot(x+13,y+13,'#863342');dot(x+15,y+13,'#863342')}
  path([x+1,y+12,x-2,y+11],ink);line(x+3,y+14,x-1,y+15,ink);
  line(x+22,y+12,x+26,y+11,ink);line(x+22,y+14,x+25,y+15,ink);
  if(seedColor===3){
    rect(x+4,y+4,3,4,b);rect(x+4,y+5,5,2,b);rect(x+19,y+6,3,2,h);
  }
  if(completeLog()){
    poly([x+6,y-3,x+10,y-1,x+12,y-5,x+15,y-1,x+19,y-3,x+18,y+3,x+7,y+3],ink);
    poly([x+7,y-2,x+10,y,x+12,y-4,x+15,y,x+18,y-2,x+17,y+2,x+8,y+2],gold);
    rect(x+8,y+1,10,1,orange);rect(x+12,y-1,2,2,rose);
    shine(x+12,y-4,1,white,gold);
  }
  rect(x+13,y+18,3,3,'#975137');rect(x+13,y+18,2,2,gold);dot(x+13,y+18,white);
}
const craft=tile(132,68,()=>{
  const rail='#ffc88e', paint='#f55d44', red='#ad3445', metal='#4e5079', shade='#322349';
  // Mast and wheelhouse.
  rect(25,1,2,23,ink);rect(25,3,1,17,'#a4523c');rect(23,0,6,2,ink);
  rect(7,12,9,15,ink);rect(9,13,4,11,metal);rect(8,16,7,4,paint);
  rect(6,11,11,3,ink);rect(7,11,8,1,'#847086');
  rect(38,9,2,16,ink);line(39,10,42,6,ink);
  box(8,23,37,24,ink,2);
  rect(10,24,33,21,'#ce6849');rect(13,24,30,21,rail);
  rect(34,24,9,21,'#fda255');rect(14,25,28,15,shade);
  for(let x of [16,26,36]) {
    rect(x,27,x===36?5:8,11,'#ff8b35');rect(x,28,x===36?4:7,8,'#ffdd6c');
    rect(x,32,x===36?4:7,4,'#fff497');
    rect(x+1,29,2,4,'#fffbc4');
    rect(x,34,2,4,'#ed8840');
  }
  rect(12,32,31,1,'#b25043');rect(12,39,32,2,red);
  box(5,20,43,6,ink,2);rect(8,20,37,2,'#75e7db');rect(7,22,40,2,'#3686a0');
  rect(11,19,31,1,ink);rect(16,17,4,3,ink);
  rect(35,18,9,2,ink);
  for(let x=4;x<50;x+=8)rect(x,38,2,8,ink);
  rect(1,38,47,1,ink);
  // Gunnels, planks and keel.
  poly([0,43,66,43,82,40,99,35,96,46,90,55,82,60,11,60,5,56,2,52],ink);
  poly([3,45,66,45,83,42,96,38,93,46,88,54,80,58,12,58,6,54],red);
  poly([4,46,67,46,81,43,95,39,91,48,83,54,9,54],paint);
  path([3,45,65,45,80,42,94,38],rail,2);
  path([5,48,66,48,82,44,93,41],'#fff3ba',2);
  path([11,56,66,56,84,52,90,48],'#892b4a');
  path([13,58,76,58,84,54],metal,2);
  rect(14,55,40,1,'#ff9e50');
  for(let x of [36,46,56]){
    disc(x,51,3,ink);disc(x,51,2,'#598abb');rect(x-1,50,2,2,'#88e3e3');dot(x-1,50,white);
  }
  disc(81,47,2,shade);dot(81,46,orange);dot(85,45,rail);
  // Life ring on the rail.
  disc(20,47,8,ink);
  disc(20,47,7,'#f7db9a');disc(20,47,6,parchment);
  rect(18,40,5,5,paint);rect(18,50,5,5,red);rect(13,45,4,5,red);rect(23,45,5,5,paint);
  disc(20,47,4,ink);disc(20,47,3,red);rect(18,45,5,2,'#ffb96e');
  // Brass bow lantern.
  rect(88,24,2,16,ink);rect(87,24,1,14,'#cb6653');
  path([85,28,85,25,87,23,90,24,91,26],ink);
  rect(81,27,7,10,ink);rect(82,28,5,8,'#c06133');rect(82,29,5,6,gold);rect(83,29,3,5,'#fffcdc');
  rect(80,27,9,2,ink);rect(80,35,9,2,ink);rect(82,37,5,1,shade);
});
const boatBuffer=tile(132,68);
const rodAt={x:0,y:0}, catAt={x:0,y:0};
function boat(x,y,scale,t,pose,reflected=false){
  const k=pose==='cast'?-3:0;
  const bob=round(sin(t*2.6)*.95);
  x=round(x); y=round(y+bob-60*scale);
  const prev=ctx;ctx=boatBuffer.getContext('2d');
  ctx.clearRect(0,0,132,68);
  drawCat(52,16,t,pose);
  paste(craft,0,0);
  const flap=round(1.3*sin(t*5));
  poly([24,2,21,2,11,4+flap,6,3+flap,10,7+flap,7,12+flap,14,11+flap,24,9],ink);
  poly([24,3,19,4,9,5+flap,12,7+flap,9,10+flap,15,9+flap,24,8],'#fc5447');
  line(14,5+flap,23,3,'#ffaf55');rect(17,6+flap,3,2,parchment);
  // The rod bends only on the wind-up. Its tip doubles as the return anchor.
  const p=[71,40,83,25+k,93,15+k,104,9+k,113,7+k,121,8+k,125,11+k];
  for(let i=0;i<p.length-2;i+=2)line(p[i]-1,p[i+1],p[i+2]-1,p[i+3],ink,2);
  path(p,'#de8243');
  rect(71,39,4,4,ink);rect(72,40,2,2,gold);
  rect(83,25+k,2,2,parchment);rect(93,15+k,2,2,parchment);rect(105,9+k,2,2,parchment);
  glow(84,31,14,'#ffb128',.42+.13*cos(t*4));rect(83,30,3,4,white);
  glow(24,30,14,'#ffcd57',.23);
  ctx=prev;
  const dw=round(132*scale),dh=round(68*scale);
  if(reflected){
    const base=y+round(60*scale);
    for(let j=0;j<min(H-base,round(39*scale));j+=2){
      const a=round(3*sin(j*.89+t*3)+cos(j*2+t*2)*(1+j*.16));
      alpha(.46*max(0,1-j/(40*scale)));
      ctx.drawImage(boatBuffer,0,round(59-j/scale),132,2,x+a,base+j,dw,2);
    }
    alpha(1);
    for(let i=0;i<9;i++){
      const a=(t*4+i*7.1)%15, sx=x+(11+2*sin(3*i)+a*.35)*scale;
      opacity(sin(PI*a/15)*.36,()=>disc(sx,y+(11-a)*scale,1+a*.19,'#c692b7'));
    }
  }
  paste(boatBuffer,x,y,dw,dh);
  rodAt.x=x+round(125*scale);rodAt.y=y+round((11+k)*scale);
  catAt.x=x+round(64*scale);catAt.y=y+round(30*scale);
  const surface=y+round(60*scale);
  for(let j=0;j<18;j++){
    const a=t*2+j*6.91;
    const px=round(x+scale*(3+j*5+2*sin(a)));
    rect(px,surface+round(cos(a*1.7)),2+round(3+3*cos(a)),1,j%3?'#ffbd87':white);
  }
}
function bobber(t,Y){
  const bx=rodAt.x+round(8+sin(t*1.7)*4),by=round(Y+sin(t*2.8)*2);
  path([rodAt.x,rodAt.y,rodAt.x+2,rodAt.y+6,bx,by],parchment);
  opacity(.48,()=>ring(bx,by+2,9+2*sin(t*4),parchment,2));
  disc(bx,by,4,ink);disc(bx,by,3,'#ff543e');rect(bx-3,by,7,2,parchment);
  dot(bx-1,by-2,white);rect(bx-1,by-6,2,3,ink);dot(bx-1,by-6,gold);
}

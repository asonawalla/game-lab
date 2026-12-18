let seabed=null, bubbles=[], drifting=[], kelps=[];
const fishInfo=[
 // name, shadow, body, light, trim, size, value, field note
 ['Sea pea','#087a9f','#23dece','#afffe9','#30a2be',.90,1,'Sleeps in a pod.'],
 ['Marmalade','#c54243','#ff8339','#ffdb77','#fff4be',1,1,'Wakes up just in time for toast.'],
 ['Rosy barb','#ac3c77','#f75b86','#ffb1aa','#ffe1ce',1.02,1,'Blushes all the way to its tail.'],
 ['Star koi','#df5942','#ffb724','#fff693','#ff7939',1.25,3,'A falling star that grew fins.'],
 ['Mint chip','#3d579a','#4ddcc6','#c5fff3','#51397f',1,1,'Cooler on the other side of the reef.'],
 ['Lullabream','#6b51bc','#b28cf6','#e7deff','#fe9bc6',1.10,2,'Hums the last bar over and over.'],
 ['Blue note','#1d58b2','#4daaee','#aefaff','#ffedb4',1,1,'Always a little flat.'],
 ['Glasswing','#3479b1','#a5efe3','#ffffff','#4cccdf',1.10,2,'Its shadow gets lost on sunny days.'],
 ['Comet cod','#b3386c','#fd6479','#ffd7b6','#fbb537',1,1,'Is still late for everything.'],
 ['Sunchip','#b65541','#ff9c35','#ffef94','#e34359',1.1,2,'Keeps a spare summer in its cheek.'],
 ['Dawn ray','#3d5196','#83aaff','#d6faff','#f2abf3',1.27,2,'Wears the sky inside out.'],
 ['Moon bun','#c75c86','#ffb1be','#fff0ca','#fff7d9',1,1,'Likes to be tucked in by the tide.'],
 ['King of socks','#6051b2','#de86ee','#fff9dd','#ffcb58',1.52,6,'The left ones all end up here.'],
 ['Tangerine sun','#d84a47','#ff8a39','#ffec73','#fff2c0',1.52,6,'Lights the lamps in Jelly Grove.'],
 ['Northbound ray','#4b59bb','#50e4f6','#fffce5','#b799ff',1.5,6,'Next stop, the other side of the sky.'],
 ['Lady thunder','#7e3887','#eb569d','#ffbed0','#ffdf53',1.52,6,'Can do a very convincing drum roll.'],
 ['Wish keeper','#936078','#ffcf58','#ffffff','#88fae8',1.56,6,'Remembers even the quiet wishes.']
];
const fishes=fishInfo.map(([,a,b,c,d],i)=>[0,1].map(f=>tile(26,18,()=>{
  const dark='#111638';
  const tail=f?[8,9,3,7,1,6,2,10,1,15,7,12]:[8,9,5,6,0,4,1,10,0,16,6,13];
  poly(tail,dark);
  poly(f?[7,9,2,7,3,10,2,14,6,11]:[7,9,1,6,2,10,1,14,6,12],b);
  line(3,9,6,10,a);
  if(i===10||i===14){
    poly([6,9,13,4,21,6,25,10,20,14,11,13],dark);
    poly([6,10,13,5,20,6,24,10,20,13,11,12],b);
    poly([8,10,8,1,16,5,21,11,15,15,10,18],dark);
    poly([9,9,9,3,16,6,20,11,15,14,11,16],d);
    line(10,6,15,10,b);line(15,11,11,14,b);
    line(17,6,22,9,c);dot(18,10,c);
  }else{
    const tall=i===2||i===5||i===9||i===11;
    if(i%3!==0) {
      poly([9,7,10,2,16,3,19,7],dark);poly([10,7,11,3,15,4,18,7],b);
    }
    poly([10,13,15,13,13,18,10,16],dark);line(11,14,12,16,a);
    const ry=tall?7:6;
    disc(15,10,9,dark,ry);disc(15,10,8,a,ry-1);disc(16,9,7,b,ry-2);
    rect(13,11,9,3,b);line(12,6-(tall?1:0),18,6-(tall?1:0),c);
    rect(15,13,6,1,c);rect(14,14,5,1,c);
    if([1,4,6,8,11,13].includes(i)){
      rect(10,7,2,6,d);rect(14,6,2,8,d);rect(9,9,1,2,d);rect(13,7,1,2,d);
    }else if([2,5,9].includes(i)){
      path([11,6,12,8,9,10,10,13],d,2);dot(14,7,d);rect(15,9,1,2,d);
    }else{
      rect(9,9,6,2,d);dot(11,7,c);dot(15,8,c);
    }
    if(i===7){rect(13,7,1,6,d);rect(15,7,1,6,d)}
    poly([10,10,16,10,13,14,10,13],a);line(11,10,14,10,c);
    if(i===3){shine(13,9,2,white,parchment)}
  }
  rect(19,8,3,4,c);rect(20,8,2,3,dark);dot(20,8,white);
  rect(18,11,2,1,'#ff9d85');dot(22,12,dark);
  if(i>=12){
    poly([9,0,12,2,14,0,16,2,19,0,18,6,10,6],dark);
    poly([10,1,12,3,14,1,16,3,18,1,17,5,11,5],gold);rect(11,4,7,1,orange);
    dot(14,3,rose);
  }
})));
function fishPic(id,x,y,facing,t,s=1){
  const k=s*fishInfo[id][5], pic=fishes[id][sin(t*7)>.11?1:0];
  blit(pic,x-(facing<0?11:15)*k,y-10*k,facing<0,k);
}
function frond(x,y,h,lean,color,width,phase=0){
  for(let i=0;i<h;i++){
    const f=i/h;
    const a=x+sin(i*.21+phase)*f*3+f*lean;
    const w=round(max(1,width*(.24+.75*sin(PI*f))));
    rect(a-w*.5,y-i,w,1,color);
    if(i%7===0&&f<.85) {
      const d=i%2?1:-1;
      line(a,y-i,a+d*(width+1),y-i-4,color,2);
    }
  }
}
function coral(x,y,h,c,r,depth=0){
  const w=3-depth;
  let a=x,b=y;
  for(let j=0;j<h;j++){
    if(j%4===1)a+=round((r()-.55)*3);
    rect(a,b,w,w,c);
    if(depth<2&&j%6===2){
      const side=(floor(j/6)+depth)%2===1?1:-1;
      line(a,b,a+4*side,b-3,c,w);
      coral(a+side*4,b-3,h*(.19+.31*r()),c,r,depth+1);
    }
    b--;
  }
  disc(a,b,1,c);
}
function reef(Y,loc){
  const r=seeded(6752+loc*142);
  const p=seas[loc],h=H-Y;
  bubbles=[];drifting=[];kelps=[];
  for(let i=0;i<floor(W*h/1100);i++)bubbles.push([r()*W,r()*(h-3),3+9*r(),r()]);
  for(let i=0;i<8;i++)drifting.push([r()*W,r()*.76+.12,r()*.4+.27,i%2?-1:1]);
  return tile(W,h,()=>{
    rect(0,0,W,h,gradient(0,h,p));
    for(let j=0;j<20;j++){
      const x=r()*W,w=(6+r()*23);
      opacity(r()*.1+.02,()=>poly([x,1,x+w,1,x+w-h*.37,h*.82,x-h*.37,h*.82],gradient(0,h*.82,['#b4ffef','#8cccc500'])));
    }
    for(let i=0;i<34;i++)opacity(r()*.35,()=>rect(W*r(),r()*h*.09,10+r()*60,1+r(),p[0]));
    // Two soft rows of submerged rocks. Keep the middle clear for the fish.
    for(let k=0;k<2;k++){
      const n=tint(p[3],p[4],.48+.35*k);
      for(let x=-10;x<W+12;x+=6+r()*18){
        const a=abs(2*x/W-1), ht=h*(.12+.34*a**4)*(1+r()*.46)*(1-k*.39), y=h-ht;
        const w=6+r()*17;
        opacity(.43,()=>{
          poly([x-w,h,x-w,y+9,x-w*.4,y+5,x,y,x+w,y+11,x+w+8,h],n);
          if(loc===1||a>.54)for(let i=0;i<3;i++)frond(x+i*2,y+10,r()*h*(loc===1?.45:.19),r()*20-10,n,3+r()*3,i);
        });
      }
    }
    relics(h,loc,p,r);
    const rock=tint(p[4],ink,.5), plant=loc===3?'#583368':'#134464';
    for(let n=0;n<W/9;n++){
      const x=r()*W,y=h-8, f=abs(2*x/W-1);
      const a=clamp(f**7,.03,1);
      const l=(12+9*r()+a*50)*(.7+r()*.5);
      const c=loc===3||r()<.25?'#733966':plant;
      if(r()<.18)coral(x,y,f**4*23+r()*9+9,c,r);
      else for(let i=0;i<3;i++)frond(x+i*2,y,r()*l,(r()-.5)*13,i===1?rock:c,1+r()*4,i*3);
      if(n%2===0)kelps.push([round(x),h-10+Y,round(7+a*29+r()*14),r()*TAU]);
    }
    for(let x=0;x<W+9;x+=5+r()*9){
      const y=h-9+2*sin(x*.089);
      const size=r()*9+4;
      disc(x,y,size,rock,size*.7);
      line(x-size*.7,y-size*.4,x-1,y-size*.7,tint(plant,p[3],.4));
      for(let i=0;i<3;i++)dot(x+r()*size*.7,y-r()*size*.35,p[3]);
    }
  });
}
function drawReef(t){
  const h=H-water;
  paste(seabed,0,water);
  if(game.zone===4)visitor(t);
  for(const [x,y,v,d] of drifting) {
    const a=((x+t*13*v*d)%(W+58)+W+58)%(W+58)-28;
    opacity(.24,()=>{
      for(let i=0;i<4;i++){
        const xx=a+11*i*d, yy=water+y*h+5*sin(i*4+x+t*.9);
        disc(xx,yy,4,ink,1.6);line(xx-d*3,yy,xx-d*6,yy-2,ink);
        line(xx-d*3,yy,xx-d*6,yy+2,ink);
      }
    });
  }
  for(const [x,y,v,a] of bubbles){
    const sy=water+4+((y-v*t)%(h-3)+h-3)%(h-3);
    const sx=x+sin(y+t*.95)*2.5;
    if(a>.83){
      alpha(.26);ring(sx,sy,a>.94?2:1,'#7de4f9');alpha(.68);dot(sx-1,sy-1,parchment);
    }else {alpha(.12+abs(sin(t*.7+x))*.34);dot(sx,sy,'#a5f8ff')}
  }
  alpha(1);
  const plant=tint(ink,seas[skyInfo.loc][1],.38);
  for(const [x,y,h0,a] of kelps)frond(x,y,h0,3*sin(a+t*1.4),plant,3,a);
  // Ripples at the air/water boundary.
  rect(0,water,W,1,'#a7e8e4');
  for(let i=0;i<floor(W/4);i++){
    const s=sin(t*2+5.34*i);
    const xx=(i*127+cos(i+t)*4)%W;
    alpha(.51+.42*s);
    rect(xx,water+round(2+s+sin(i*93)),3+i%11,1,i%4?'#b3f5e5':'#ffcc8f');
  }
  alpha(1);
}

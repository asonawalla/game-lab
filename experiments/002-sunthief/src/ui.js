// Small hand-lettered bitmap face. The title below is drawn separately.
const glyphs={
 A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',
 E:'1f10101e10101f',F:'1f10101e101010',G:'0f10101311110f',H:'1111111f111111',
 I:'07020202020207',J:'0701010111110e',K:'11121418141211',L:'1010101010101f',
 M:'111b1515111111',N:'11191915131311',O:'0e11111111110e',P:'1e11111e101010',
 Q:'0e11111115120d',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',
 U:'1111111111110e',V:'111111110a0a04',W:'1111111515150a',X:'11110a040a1111',
 Y:'11110a04040404',Z:'1f01020408101f',
 '0':'0e11131519110e','1':'02060202020207','2':'1e01010e10101f','3':'1e01010e01011e',
 '4':'02060a121f0202','5':'1f10101e01011e','6':'0e10101e11110e','7':'1f010204080808',
 '8':'0e11110e11110e','9':'0e11110f01010e','!':'01010101010001','?':'1e010106040004',
 '.':'00000000000001',',':'00000000000204',':':'00010000000100','-':'0000000f000000',
 '+':'0004041f040400','/':'01010204081010','\'':'01010000000000','·':'00000003030000',
 '%':'19190204081313',' ':'00000000000000','>':'00040201020400','<':'00010204020100',
 'a':'00000e010f110f','b':'10101e1111111e','c':'00000708080807','d':'01010f1111110f',
 'e':'00000e111f100e','f':'0304040e040404','g':'00000f110f010e','h':'10101e11111111',
 'i':'01000101010101','j':'01000101010106','k':'10101214181412','l':'02020202020201',
 'm':'00001a15151515','n':'00001e11111111','o':'00000e1111110e','p':'00001e111e1010',
 'q':'00000f110f0101','r':'00000b0c080808','s':'0000070806010e','t':'00040e04040403',
 'u':'0000111111110f','v':'00001111110a04','w':'0000111115150a','x':'0000110a040a11',
 'y':'000011110f010e','z':'00000f0102040f'
};
const alphabet={};
for(const [key,bits] of Object.entries(glyphs)){
  const runs=[];let w=key===' '?3:1;
  const rows=bits.match(/../g).map(x=>parseInt(x,16));
  for(const row of rows)w=max(w,32-Math.clz32(row));
  rows.forEach((v,j)=>{
    let edge=-1;
    for(let i=0;i<=w;i++){
      if((v>>(w-1-i))&1){if(edge<0)edge=i}
      else if(edge>=0){runs.push([edge,j,i-edge]);edge=-1}
    }
  });
  alphabet[key]={w,runs};
}
function measure(str,z=1,sp=1,b=0) {
  let n=0;
  for(let a of str)n+=(alphabet[a]||alphabet[' ']).w*z+sp+b;
  return n-sp;
}
function letters(str,x,y,col,z=1,align='left',sp=1,b=0){
  if(align!=='left')x-=measure(str,z,sp,b)*(align==='center'?.5:1);
  x=round(x);y=round(y);c.fillStyle=col;
  for(let a of str){
    const g=alphabet[a]||alphabet[' '];
    for(const [u,v,w] of g.runs)c.fillRect(x+u*z,y+v*z,z*w+b,z);
    x+=g.w*z+sp+b;
  }
}
const cream='#fff1c4', paper='#fff6d9', tangerine='#ff852d';
function makeLogo(){
  const mask=art(300,103,()=>{
    function brush(x,pts) {
      const pairs=[];
      for(let i=0;i<pts.length;i+=2){
        let u=x+pts[i],v=pts[i+1];
        pairs.push(13+u+(56-v)*.179,16+v-u*.047);
      }
      poly('#ffffff',pairs);
    }
    // S
    brush(0,[0,7,11,2,37,1,31,7,35,9,30,15,13,14,11,19,26,27,32,35,29,48,22,55,9,59,-9,57,-4,54,-10,54,1,45,14,46,18,40,0,28,-3,21,-5,22,-3,11,8,6]);
    brush(0,[-15,61,-2,56,6,57,-8,59]);
    brush(0,[-8,12,6,3,30,-1,4,5]);
    // U
    brush(34,[1,5,15,2,13,9,12,39,15,44,20,41,21,16,23,5,36,1,32,12,32,43,28,50,18,56,8,54,1,48,-1,38]);
    // N
    brush(70,[0,3,11,2,23,29,21,6,36,2,34,9,34,54,25,55,24,52,23,57,11,30,11,51,-3,58,0,35]);
    // T
    brush(108,[-10,2,4,-1,42,-2,36,5,43,5,33,11,23,12,21,42,19,59,17,54,6,62,9,28,9,13,-2,14,3,8,-11,8]);
    // H
    brush(148,[0,6,14,2,12,23,21,22,21,5,36,1,33,14,33,49,19,57,20,34,11,35,11,52,-3,57,0,35,-5,36,0,27]);
    // I
    brush(185,[-1,6,15,2,13,14,13,49,-2,56,0,40,1,9]);
    // E
    brush(202,[0,5,33,2,27,12,13,15,12,22,28,21,24,30,12,34,12,43,31,39,26,47,31,46,27,51,1,56,-2,52,0,35,-3,35,0,26]);
    // F
    brush(235,[0,4,44,0,35,5,42,5,32,12,14,14,13,22,31,20,24,31,12,34,12,47,10,57,8,52,-4,62,0,35,-3,35,0,27]);
    brush(235,[15,1,47,-3,31,1]);
    const r=rng(6125);
    c.globalCompositeOperation='destination-out';
    for(let n=0;n<52;n++){
      let x=r(0,290),y=r(0,82);
      box(x,y,1,1,'#000');
      if(r()>.84)line(x,y,x+r(2,6),y-1,'#000');
    }
    c.globalCompositeOperation='source-over';
  });
  function tint(col){
    return art(300,103,()=>{
      blit(mask,0,0);c.globalCompositeOperation='source-in';
      box(0,0,300,103,col);
    });
  }
  const black=tint('#260f21'),red=tint('#a41b25'),orange=tint('#fb3c20');
  return art(307,111,()=>{
    for(let y=0;y<9;y++)for(let x=-2;x<4;x++)blit(black,x-y*.2,y+1);
    for(let y=2;y<=7;y++)blit(red,1-y*.27,y);
    blit(orange,0,3);
    blit(tint(grad(0,13,0,69,'#fffef0','#fff7d5','#ffd68c')),1,0);
    // A slash of vermilion, with a broken dry-brush edge.
    poly('#941031',[5,96,74,82,148,75,262,70,190,81,90,88]);
    poly('#fb3221',[2,95,53,82,117,76,193,71,294,66,233,73,271,72,148,80,46,89,64,85]);
    poly('#ff7523',[14,91,83,79,147,74,275,67,132,77,70,83]);
    path('#ff4319',[34,94,129,82,200,78]);path('#ef3422',[60,93,149,83]);
  });
}
const logo=makeLogo();
function keycap(x,y,str){
  const w=max(17,measure(str)+10);
  chamfer(x,y+1,w,15,2,'#5a3341');chamfer(x,y,w,14,2,'#ffe9b9');
  chamfer(x+1,y+1,w-2,12,1,'#1e152afa');
  letters(str,x+w/2,y+4,paper,1,'center');
  return w;
}
function actionButton(x,y,w,label,hover,t){
  let u=hover?1:0;
  const h=33;
  y-=u;
  chamfer(x-2,y-2,w+4,h+6,5,'#1d0f23');
  chamfer(x-1,y-1,w+2,h+4,4,'#982039');
  chamfer(x-1,y-1,w+2,h+2,4,hover?'#fffce5':'#ffc254');
  chamfer(x,y,w,h,4,grad(0,y,0,y+h,hover?'#ff8325':'#fa5423',hover?'#ff4c20':'#d61927'));
  box(x+5,y+1,w-10,1,hover?'#ffda68':'#ff9443');
  box(x+5,y+h-2,w-10,1,'#bd1528');
  const tw=measure(label,2,2,1);
  let x0=x+round((w-tw-20)*.5);
  let xp=x0+round(1.4*sin(t*5))+(hover?1:0);
  poly('#ae1729',[xp,y+11,xp+11,y+18,xp,y+25]);
  poly(paper,[xp,y+9,xp+11,y+16,xp,y+24]);
  letters(label,x0+20,y+11,'#9b1426',2,'left',2,1);
  letters(label,x0+20,y+9,'#fff6d6',2,'left',2,1);
}

// Each painted action has a matching native button over the canvas for focus,
// pointer capture, assistive technology and ordinary Tab/Enter navigation.
let frameKeys=new Set(), over='', down='', heartUntil=0;
let activeButtons=new Map();
const icons={
  sound:['....##.......','...###...#...','..####....#..','######.#...#.','######..#..#.','######..#..#.','######..#..#.','######.#...#.','..####....#..','...###...#...','....##.......'],
  mute:['....##.......','...###.......','..####.......','######.#...#.','######..#.#..','######...#...','######..#.#..','######.#...#.','..####.......','...###.......','....##.......'],
  pause:['###..###','###..###','###..###','###..###','###..###','###..###','###..###','###..###','###..###'],
  play:['##.......','####.....','######...','########.','#########','########.','######...','####.....','##.......'],
  close:['##.....##','###...###','.###.###.','..#####..','...###...','..#####..','.###.###.','###...###','##.....##'],
  help:['..####...','.######..','##....##.','......##.','.....###.','...####..','...##....','...##....','.........','...##....','...##....'],
  book:['#####.#####','#...###...#','#.#..#..#.#','#....#....#','#.##.#.##.#','#....#....#','#.##.#.##.#','#....#....#','#####.#####','....###....'],
  save:['....###....','....###....','....###....','....###....','.#########.','..#######..','...#####...','....###....','.....#.....','##.......##','###########'],
  full:['####...####','####...####','##.......##','##.......##','...........','...........','...........','##.......##','##.......##','####...####','####...####'],
  small:['..##...##..','..##...##..','####...####','####...####','...........','...........','...........','####...####','####...####','..##...##..','..##...##..'],
  heart:['.###.###.','#########','#########','#########','.#######.','..#####..','...###...','....#....'],
  back:['...##','..###','.###.','###..','##...','###..','.###.','..###','...##'],
  next:['##...','###..','.###.','..###','...##','..###','.###.','###..','##...']
};
function pict(name,x,y,col=white) {
  const p=icons[name];
  x=round(x-p[0].length/2);y=round(y-p.length/2);
  p.forEach((r,j)=>{for(let i=0;i<r.length;i++)if(r[i]==='#')dot(x+i,y+j,col)});
}
function action(id,x,y,w,h,name,act) {
  frameKeys.add(id);
  let b=activeButtons.get(id);
  if(!b){
    const el=document.createElement('button');
    el.type='button'; el.id=id;
    b={el,act};activeButtons.set(id,b);actions.append(el);
    el.onpointerenter=e=>{if(e.pointerType==='mouse'){over=id;dirty=true}};
    el.onpointerleave=()=>{if(over===id)over='';if(down===id)down='';dirty=true};
    el.onpointerdown=()=>{down=id;dirty=true};
    el.onpointerup=el.onpointercancel=()=>{down='';dirty=true};
    el.onclick=()=>{down=''; if(el.isConnected){ b.act();dirty=true;} };
  }
  const geom=[x,y,w,h,W,H].join('/');
  if(b.geom!==geom){
    b.geom=geom;
    b.el.style.cssText='left:'+x/W*100+'%;top:'+y/H*100+'%;width:'+w/W*100+'%;height:'+h/H*100+'%';
  }
  if(name!==b.name){b.el.setAttribute('aria-label',name);b.name=name}
  b.act=act;
}
function finishActions(){
  for(const [id,item] of activeButtons)if(!frameKeys.has(id)){
    if(over===id)over='';if(down===id)down='';
    item.el.remove();activeButtons.delete(id);
  }
  frameKeys.clear();
}
function button(id,x,y,w,h,s,act,kind='cool',size=1,icon=null,accessible=s) {
  const isDown=down===id, hot=over===id;
  action(id,x,y,w,h,accessible,act);
  const warm=kind==='sun',aqua=kind==='aqua',light=warm||aqua;
  const bg=warm?(hot?'#ffe992':'#ffd064'):aqua?(hot?'#afffe1':'#61eacd'):(hot?'#4d477c':'#302d56');
  const edge=warm?'#b34a37':aqua?'#168997':'#151432',top=warm?'#fff7ba':aqua?'#dcfff4':hot?'#b1a7ee':'#686394';
  const n=isDown&&!calm?2:0;
  x=round(x);y=round(y);
  box(x,y+1,w,h+1,ink,4);
  y+=n;h-=n;
  box(x,y,w,h,ink,4);box(x+2,y+2,w-4,h-3,edge,2);
  box(x+2,y+1,w-4,h-5,bg,2);rect(x+4,y+1,w-8,1,top);
  if(light){
    rect(x+3,y+3,1,3,top);rect(x+3,y+h-6,w-6,2,warm?orange:'#32b7b2');
  }
  const cx=x+w/2,cy=y+h/2-1;
  const col=light?'#372041':parchment;
  if(icon)pict(icon,s?cx-widthOf(s,size)/2-4:cx,cy,col);
  if(s)label(s,cx+(icon?8:0),cy-3.5*size,col,size,'center',light?null:ink);
}
function square(id,x,y,icon,name,act,sz=23) {
  button(id,x,y,sz,sz,'',act,'cool',1,icon,name);
}
function soundButton(x,y,sz=23){
  square('audio',x,y,muted?'mute':'sound',muted?'Turn sound on':'Mute sound',toggleAudio,sz);
}
function fullscreenButton(x,y){
  if(!document.fullscreenEnabled||!root.requestFullscreen)return;
  const fs=!!document.fullscreenElement;
  square('fullscreen',x,y,fs?'small':'full',fs?'Exit fullscreen':'Enter fullscreen',toggleFullscreen);
}
function caption(s){
  if(desc.textContent!==s)desc.textContent=s;
}
function drawTitle(t,interactive){
  drawSky(t);drawLake(t);
  const scale=clamp(min(W/(compact?202:278),(water-76)/65),1.03,1.65);
  const bx=round(W*(portrait?.39:.38)-63*scale);
  const by=water+round((H-water)*.25);
  boat(bx,by,scale,t,heartUntil>time?'happy':'idle',true);bobber(t,by+4);
  const logoW=round(min(W*(compact?.9:.635),H*.99,365));
  const logoH=round(logoW*logo.height/logo.width);
  const logoX=round((W-logoW)/2),logoY=round(H*(portrait?.125:compact?.105:.058));
  paste(logo,logoX,logoY,logoW,logoH);
  for(const [u,v,j] of [[-.019,.51,3],[1.017,.38,3],[.081,.19,2],[.582,.12,3],[.94,.87,2],[.995,.7,1],[.023,.29,1]]){
    const p=round(j+.76*sin(t*2+u*8));
    shine(logoX+logoW*u,logoY+logoH*v,p,white,gold);
  }
  const sy=logoY+logoH+4;
  label('A TEN-MINUTE FISHING TRIP',mid,sy,parchment,1,'center',deep,1);
  for(let f of [-1,1]){
    const xx=mid+f*82;
    line(xx,sy+3,xx+f*13,sy+3,gold);shine(xx+f*17,sy+3,2,white,gold);
  }
  if(heartUntil>time){
    const f=clamp(1-(heartUntil-time)/1.5,0,1);
    opacity(min(1,4-4*f),()=>pict('heart',catAt.x+17,catAt.y-16-(calm?0:20*f),'#ff7185'));
  }
  if(!interactive)return;
  caption('Starfisher, a ten-minute fishing trip. Cast a star through schools of fish and light up the sky.');
  const y=H-round(clamp((H-water)*.60,42,67)),w=132;
  button('start',mid-w/2,y,w,30,'Set sail',startGame,'sun',2,'play');
  if(over==='start'&&!calm)shine(mid+w/2-6,y+3,3,white,gold);
  action('skipper',catAt.x-15*scale,catAt.y-16*scale,30*scale,31*scale,'Pet the cat and change its coat',petCat);
  if(over==='skipper'&&time>heartUntil)pict('heart',catAt.x+17,catAt.y-20,rose);
  const top=compact?7:H-32;
  fullscreenButton(8,top);
  if(archive.seen)square('titleLog',35,top,'book','Open the catch log',()=>openModal('log'));
  soundButton(W-31,top);
  square('help',W-58,top,'help','How to play',()=>openModal('help'));
}
function overlay(w,h,drop=.68){
  const x=round(mid-w/2),y=round((H-h)/2);
  opacity(drop,()=>rect(0,0,W,H,'#07091f'));
  panel(x,y,w,h,'#211d42','#8770aa');
  return {x,y,w,h};
}
function divider(x,y,w){
  rect(x,y,w,1,'#4c426d');rect(x+2,y+1,w-4,1,'#171534');
}
function header(s,y){
  const width=widthOf(s,2);
  label(s,mid,y,gold,2,'center',ink);
  for(const f of [-1,1])shine(mid+f*(width/2+11),y+7,2,parchment,orange);
}
function drawModal(){
  if(modal==='help'){
    const {x,y,w}=overlay(min(278,W-14),234);
    header('How to play',y+11);
    const sub='Five seas. Two minutes in each.';
    label(sub,mid,y+34,parchment,1,'center');
    divider(x+10,y+48,w-20);
    const info=[
      ['Aim through the fish','Click, or drag and release. The dots|show how your star will bounce.'],
      ['Aim again when it stops','After the last skip, the line reels in.|Fish on the way back count too.'],
      ['Light up the sky','Reach the goal for a rare fish.|Double the goal for a golden sky.'],
      ['Make a big catch','Get a bonus for four fish in one cast|or for hitting a fish on every skip.']
    ];
    for(let i=0;i<4;i++){
      const a=y+55+i*33;
      const dx=x+floor((w-222)/2)+12;
      if(i===0)fishPic(0,dx,a+12,1,0,.88);
      if(i===1){ring(dx,a+12,7,mint);pict('next',dx+1,a+12,gold)}
      if(i===2)star(dx+1,a+13,1.3);
      if(i===3)fishPic(3,dx,a+12,1,0,.77);
      label(info[i][0],dx+20,a,mint);
      lines(info[i][1],dx+20,a+10,parchment,9,'left');
    }
    label('Left / Right aim · Up / Down select fish',mid,y+187,'#c9c0e6',1,'center');
    label('Space casts · P pauses · M mutes',mid,y+197,'#c9c0e6',1,'center');
    button('gotIt',mid-48,y+208,96,20,'Got it',closeModal,'sun');
    caption(sub+' '+info.map(([a,b])=>a+'. '+b.replaceAll('|',' ')).join(' '));
  }
  if(modal==='pause'){
    const {x,y,w}=overlay(220,198);
    fullscreenButton(x+8,y+7);
    header('Paused',y+13);
    const left=clockText(TOTAL-game.zone*LEG-game.legTime);
    label(here().name+'  ·  '+left+' left',mid,y+37,parchment,1,'center');
    button('resume',mid-87,y+53,174,30,'Resume',closeModal,'sun',2,'play');
    button('rules',mid-87,y+88,85,23,'How to play',()=>openModal('help'));
    button('guide',mid+2,y+88,85,23,'Catch log',()=>openModal('log'));
    button('soundSetting',mid-87,y+116,85,23,muted?'Sound off':'Sound on',toggleAudio);
    button('musicSetting',mid+2,y+116,85,23,quietMusic?'Music off':'Music on',toggleMusic);
    divider(x+15,y+148,w-30);
    button('quit',mid-58,y+157,116,23,'Back to title',()=>openModal('confirm'));
    caption('Paused in '+here().name+' with '+left+' remaining.');
  }
  if(modal==='confirm'){
    const {y}=overlay(235,111);
    header('End trip?',y+13);
    lines('You’ll keep your catch log,|but this trip will end.',mid,y+40);
    button('stay',mid-98,y+73,96,24,'Stay here',closeModal,'sun');
    button('leave',mid+2,y+73,96,24,'End trip',home);
    caption('End this trip? The catch log will be kept.');
  }
  if(modal==='log')drawLog();
}
function drawLog(){
  const {x,y,w}=overlay(min(302,W-14),248);
  const seen=archive.seen|(game?game.caught:0);
  label('Catch log',mid,y+10,gold,2,'center',ink);
  label(bitCount(seen)+' / '+fishInfo.length+' found',mid,y+29,mint,1,'center');
  square('closeLog',x+w-31,y+7,'close','Close catch log',closeModal);
  divider(x+9,y+41,w-18);
  const summary=[];
  for(let i=0;i<6;i++){
    const id=logPage*6+i,dy=y+48+i*27;
    const dx=x+(compact?24:31);
    if(id>=fishInfo.length)break;
    const [name,,,,,,worth,note]=fishInfo[id];
    if(seen&(1<<id)){
      fishPic(id,dx,dy+10,1,0,1);
      label(name,dx+23,dy+1,parchment);
      label('+'+worth,x+w-16,dy+1,gold,1,'right');
      label(note,dx+23,dy+11,'#c6bfe1');
      summary.push(name+' gives '+worth+(worth===1?' star. ':' stars. ')+note);
    }else{
      label('?',dx,dy+3,'#69678b',2,'center',ink);
      const where=id>=12?id-12:waters.findIndex(s=>s.school.includes(id));
      const hint= id>=12?'Light up '+waters[where].name:'First seen in '+waters[where].name;
      label('???',dx+23,dy+1,'#b9b1d5');
      label(hint,dx+23,dy+11,'#a39cc4');
      summary.push(hint);
    }
  }
  if(logPage===2){
    const note=completeLog()?'All 17 found! The captain has a crown.':'Find all 17 for a captain’s crown.';
    label(note,mid,y+190,gold,1,'center');
    summary.push(note);
  }
  divider(x+9,y+211,w-18);
  square('prevPage',mid-72,y+217,'back','Previous page',()=>{logPage=(logPage+2)%3;sfx('tick')});
  label(logPage===2?'Royal fish':('Page '+(logPage+1)+' / 3'),mid,y+224,parchment,1,'center');
  square('nextPage',mid+49,y+217,'next','Next page',()=>{logPage=(logPage+1)%3;sfx('tick')});
  caption('Catch log, page '+(logPage+1)+'. '+summary.join(' '));
}
function charmArt(id,x,y){
  if(id==='wide'){
    ring(x,y,10,mint);ring(x,y,7,'#428ec1');star(x,y);
  }else if(id==='bait')fishPic(3,x,y,1,.3);
  else if(id==='silk'){
    ring(x,y,9,'#a891ee');ring(x,y,8,'#f5acc9');ring(x,y,7,rose);
    path([x+9,y,x+9,y+10,x+4,y+12],rose);shine(x-3,y-3,3,parchment,rose);
  }else if(id==='skip'){
    for(let i=0;i<4;i++)star(x-15+i*10,y+sin(i*1.9)*3);
  }else if(id==='echo'){
    ring(x,y,11,mint);disc(x,y,7,'#4786ae');disc(x,y-1,6,'#8decd9');disc(x-2,y-3,3,white);
  }else if(id==='bell'){
    ring(x,y-7,3,gold);disc(x,y+7,3,orange);
    disc(x,y,7,gold);rect(x-7,y,15,6,gold);rect(x-9,y+5,19,3,orange);
    line(x-4,y-3,x-4,y+2,parchment,2);
  }else if(id==='twin'){
    star(x-7,y-2,1.4);star(x+7,y+2,1.4);shine(x+5,y-6,2,white,mint);
  }else fishPic(16,x,y,1,0,.92);
}
function splitText(s,limit){
  const out=[];let row='';
  for(const word of s.replaceAll('|',' ').split(' ')){
    if(row&&widthOf(row+' '+word)>limit){out.push(row);row=''}
    row+=(row?' ':'')+word;
  }
  return [...out,row];
}
function radio(x,y,t){
  line(x-7,y-4,x+6,y-15,'#e9ab81');disc(x+6,y-15,1,gold);
  box(x-12,y-7,25,17,ink,2);box(x-11,y-6,23,14,'#cd6154',1);
  disc(x-4,y+1,6,deep);
  for(let i=-1;i<=1;i++)rect(x-7,y+i*3,7,1,'#977494');
  rect(x+4,y-4,6,3,gold);dot(x+6,y-3,ink);
  disc(x+6,y+3,2,parchment);dot(x+6,y+2,deep);
  for(let i=0;i<3;i++)rect(x+13+3*i,y-4,1,-3+round(-3*cos(t*6+i)),mint);
}
function drawBreak(t,active){
  drawSky(t);drawLake(t);
  const g=game, spot=here(), won=g.legend;
  const {x,y,w}=overlay(min(W-12,338),232,.39);
  const intro=won?spot.light+' shines!':spot.name;
  const goldSky=g.counts[g.zone]>=2*spot.goal;
  const stat=g.counts[g.zone]+' / '+spot.goal+' stars  ·  '+(goldSky?'Golden sky!':totalStars()+' total');
  header(intro,y+10);
  label(stat,mid,y+32,won?mint:parchment,1,'center');
  divider(x+10,y+46,w-20);
  radio(x+25,y+68,t);
  const text=won?spot.gift:g.zone===0?'Even a little light helps.|I can just make out the shape of a boat.':spot.gift;
  const words=splitText(text,w-58);
  lines(words.join('|'),x+48,y+64-(words.length-1)*5,parchment,10,'left');
  divider(x+10,y+89,w-20);
  label('Choose a charm',mid,y+98,gold,1,'center');
  const a=floor((w-25)/2),gap=5;
  if(active)for(let i=0;i<2;i++) {
    const [name,note,key]=charms[g.zone][i],id='perk'+i;
    const xx=mid+(i?(gap+1)/2:-a-(gap-1)/2), hot=over===id;
    const yy=y+112+(down===id&&!calm?2:0);
    panel(xx,yy,a,84,hot?'#51467e':'#332e5f',hot?gold:'#75699f');
    charmArt(key,round(xx+a/2),yy+17);
    label(name,xx+a/2,yy+35,gold,1,'center',ink);
    const parts=splitText(note,a-12);
    lines(parts.join('|'),xx+a/2,yy+49,parchment,10);
    action(id,xx,y+112,a,86,name+'. '+note.replace('|',' '),()=>takeCharm(i));
  }
  label('Next stop · '+waters[g.zone+1].name,mid,y+211,'#d1c8ee',1,'center');
  caption(intro+' '+stat+' '+text.replace('|',' ')+' Choose a charm for the rest of the trip.');
}

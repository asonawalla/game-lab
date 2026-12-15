// Fixed-frame export. The game is still advanced by its normal 120 Hz clock.
const fps=60, prelude=3.12, duration=95, rate=48000;
let virtual=0,frameNumber=0,finishedAt=Infinity;
const history=[];
const movie=surface(W*3,H*3);
const lens=movie.getContext('2d',{alpha:false});
lens.imageSmoothingEnabled=false;
const filmEntropy=rng(51428);
Math.random=()=>filmEntropy();
const studio=class extends OfflineAudioContext{
  constructor(){super(2,duration*rate,rate)}
  get currentTime(){return virtual}
};
window.AudioContext=studio;
display.imageSmoothingEnabled=false;
setMode('title');
muted=false;
sound.unlock();
sound.rush(.08,3,.112,535,2403,.3,.65);
sound.pad(.22,38,.095,2.4,.12);
sound.pad(.3,57,.074,2.4,-.29);
sound.bell(.29,74,.19,.24);
sound.pluck(.65,50,.144,-.4);
sound.pluck(1.23,57,.166,-.21);
sound.pluck(1.68,62,.145,.11);
sound.pluck(2.18,65,.112,.42);
sound.pluck(2.36,69,.136,.08);
sound.bell(2.46,81,.092);
sound.hit('growl',1.22,.203,.72,.24);
function filmPaint(){
  if(mode==='title'||mode==='opening'){
    const u=mode==='opening'?clamp(age/.7):0;
    titleScene(worldTime,u);
    fade(smooth(.07,.61,virtual)*(1-u*4),()=>c.drawImage(logo,23,100,289,105));
    if(u>.43)brushWipe(smooth(.43,.99,u),true);
  }else paint();
  if(virtual<.64)fade(1-smooth(0,.64,virtual),()=>box(0,0,W,H,'#0e091a'));
  if(virtual>finishedAt+5)fade(smooth(finishedAt+5,finishedAt+6.58,virtual),()=>box(0,0,W,H,'#100b19'));
  let zoom=1,x=118,y=166;
  if(mode==='play'){
    const d=run.x;
    zoom+=.54*smooth(542,0,d)+.24*pulse(1120,2100,d,448);
    zoom+=.43*smooth(2420,3310,d)*smooth(3634,3380,d);
    zoom+=.34*smooth(4020,4820,d)*smooth(5260,4890,d);
    zoom+=.22*pulse(5550,7020,d,626)+.18*pulse(8050,9400,d,606);
    zoom+=.35*smooth(9520,10650,d)*smooth(11090,10710,d);
    zoom+=.31*smooth(11450,13400,d)*smooth(14170,13570,d);
    zoom+=.47*smooth(14630,14940,d);
    x+=105*smooth(14530,14820,d);
    y-=41*smooth(14590,14820,d);
  }
  if(mode==='outro'||mode==='win'){
    x=573;y=202;
    zoom+=.28*smooth(finishedAt+.2,finishedAt+6.3,virtual);
  }
  lens.drawImage(view,(1-zoom)*3*x,(1-zoom)*3*y,movie.width*zoom,movie.height*zoom);
}
window.framesForFilm=(count,preview=false)=>{
  const list=[];
  for(let i=0;i<count;i++){
    virtual=frameNumber/fps;
    if(mode==='title'&&virtual>=prelude)start();
    if(mode==='play')drive(run);
    update(step);update(step);
    sound.update(run,mode,age);
    if(run?.crash)throw Error('unexpected fall at '+run.x);
    if(mode==='outro'&&finishedAt===Infinity)finishedAt=virtual;
    if(!preview||frameNumber%120===0){
      filmPaint();
      list.push([frameNumber,movie.toDataURL('image/png').split(',')[1]]);
    }
    if(frameNumber%60===0)history.push([frameNumber,mode,Math.round(run?.x||0),run?.take.size||0]);
    frameNumber++;
    if(frameNumber/fps>finishedAt+6.68)break;
  }
  return {list,done:frameNumber/fps>finishedAt+6.68,frames:frameNumber,seconds:frameNumber/fps,count:run?.take.size,mode};
};
window.filmAudio=async()=>{
  const a=sound.ctx;
  a.destination.channelCount=2;
  const data=await a.startRendering();
  const l=data.getChannelData(0),r=data.getChannelData(1);
  const n=round(frameNumber*rate/fps);
  const out=new Int16Array(2*n);
  let pk=0,sq=0;
  for(let i=0;i<n;i++){
    let v=l[i],w=r[i];pk=max(pk,abs(v),abs(w));sq+=v*v+w*w;
    const tail=clamp((n-i)/(rate*1.4));
    out[i*2]=round(32767*clamp(v,-1,1)*tail);out[i*2+1]=round(32767*clamp(w,-1,1)*tail);
  }
  const bytes=new Uint8Array(out.buffer),pieces=[];
  for(let i=0;i<bytes.length;i+=24576)pieces.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
  return {pk,rms:sqrt(sq/(2*n)),n,pieces,history};
};

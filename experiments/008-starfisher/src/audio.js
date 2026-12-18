// A little six-eight waltz. Each sea has a different arrangement, and the
// fish play upper notes in the current harmony. Nothing is fetched or decoded.
let ac=null, master, scoreBus, fxBus, brush, beatIndex=0, nextBeat=0, songZone=0;
let scoring=false,lastNote=-10,chordNow=[48,52,55,59,62],lastFx=-10;
const pitch=m=>440*2**((m-69)/12);
function initSound(){
  if(muted)return;
  if(ac){if(ac.state==='suspended')ac.resume().catch(()=>{});return}
  const Engine=window.AudioContext||window.webkitAudioContext;
  if(!Engine)return;
  try{
    ac=new Engine();
    master=ac.createGain();master.gain.value=.47;master.connect(ac.destination);
    fxBus=ac.createGain();fxBus.connect(master);
    scoreBus=ac.createGain();scoreBus.connect(master);scoreBus.gain.value=0;
    const echo=ac.createDelay(.7),fade=ac.createGain(),filter=ac.createBiquadFilter();
    filter.type='lowpass';filter.frequency.value=2300;fade.gain.value=.19;echo.delayTime.value=.306;
    scoreBus.connect(echo);echo.connect(filter);filter.connect(fade);fade.connect(master);fade.connect(echo);
    brush=ac.createBuffer(1,round(ac.sampleRate*.37),ac.sampleRate);
    const samples=brush.getChannelData(0);let value=0;
    for(let i=0;i<samples.length;i++){value=.32*rand(-1,1)+value*.68;samples[i]=value}
  }catch{ac=null}
}
function level(node,target,fade=.035){
  if(!ac||!node)return;
  node.gain.cancelScheduledValues(ac.currentTime);
  node.gain.setTargetAtTime(target,ac.currentTime,fade);
}
function toggleAudio(){
  muted=!muted;archive.sound=!muted;save();dirty=true;
  if(!muted)initSound();
  if(muted){restMusic();level(master,0,.008)}
  else{
    level(master,.47,.012);sfx('tick');
    if(game&&game.sailing&&!modal&&screen==='play')startMusic();
  }
}
function toggleMusic(){
  quietMusic=!quietMusic;archive.music=!quietMusic;save();dirty=true;
  if(quietMusic)restMusic();
  else if(muted)toggleAudio();
  else sfx('tick');
}
function voice(hz,at,dur,vol,wave='sine',to=0,bus=fxBus,attack=.009){
  if(!ac||!bus||muted)return;
  const source=wave==='brush'?ac.createBufferSource():ac.createOscillator(),g=ac.createGain();
  if(wave==='brush')source.buffer=brush;
  else{
    source.type=wave;source.frequency.setValueAtTime(hz,at);
    if(to>0)source.frequency.exponentialRampToValueAtTime(to,at+dur*.78);
  }
  const a=g.gain;
  a.setValueAtTime(.0001,at);a.linearRampToValueAtTime(vol,at+attack);
  a.exponentialRampToValueAtTime(.0001,at+dur);
  source.connect(g);g.connect(bus);source.start(at);source.stop(at+dur+.01);
}
function bell(m,t,vol=.11,len=.5,bus=fxBus){
  const hz=pitch(m);
  voice(hz,t,len,vol,'sine',0,bus,.007);
  voice(hz*2.001,t,len*.52,vol*.19,'sine',0,bus,.003);
}
const chords=[
 [48,52,55,59,62],[45,48,52,55,59],[41,45,48,52,55],[43,47,50,55,57],
 [40,43,47,50,55],[38,41,45,48,52],[46,50,53,57,60],[43,48,50,53,57]
];
const progressions=[
 [0,0,4,1,2,4,5,3,0,1,2,3,1,4,5,7],
 [1,4,2,0,5,1,2,3,1,1,5,3,2,4,5,7],
 [2,2,0,0,5,3,4,1,2,0,6,3,5,4,2,3],
 [5,5,1,1,6,3,1,4,5,2,6,3,1,4,2,7],
 [0,2,4,1,2,0,5,7,0,0,4,1,2,3,2,0]
];
const themes=[
 [2,-1,3,2,1,-1,0,-1,-1,1,-1,2, 3,-1,4,2,-1,1,2,-1,-1,-1,-1,-1],
 [4,-1,-1,2,-1,3,1,-1,0,-1,-1,-1, 1,-1,2,3,-1,-1,2,-1,-1,1,0,-1],
 [1,-1,3,-1,4,-1,2,-1,3,-1,2,-1, 1,-1,0,-1,2,-1,3,-1,-1,-1,-1,-1],
 [0,2,-1,3,2,-1,1,-1,0,-1,-1,2, 3,-1,3,4,-1,2,3,-1,1,0,-1,-1],
 [2,-1,3,2,1,-1,0,-1,2,4,-1,3, 2,-1,3,4,-1,3,2,-1,-1,0,-1,-1]
];
function startMusic(){
  if(!ac||muted||quietMusic||!game)return;
  const zone=game.zone;
  if(songZone!==zone||game.legTime<.02)beatIndex=0;
  songZone=zone;nextBeat=ac.currentTime+.08;
  level(scoreBus,.75,.28);scoring=true;
}
function restMusic(){scoring=false;if(scoreBus)level(scoreBus,0,.045)}
function updateMusic(){
  if(!ac||!scoring||muted||quietMusic||ac.state!=='running')return;
  const z=songZone,step=[.238,.256,.206,.184,.222][z];
  if(nextBeat<ac.currentTime-.12)nextBeat=ac.currentTime+.02;
  while(nextBeat<ac.currentTime+.13){
    const i=beatIndex++,b=i%6,bar=floor(i/6),p=progressions[z][bar%16];
    const ch=chords[p],t=nextBeat;nextBeat+=step;chordNow=ch;
    const seq=floor(bar/4)%4, pattern=themes[(z+floor(bar/16))%5];
    if(b===0||b===3){
      const bass=pitch(ch[b===3&&bar%2?2:0]-12);
      voice(bass,t,step*4.1,.155,'sine',0,scoreBus,.028);
      voice(bass*2,t,step*2.3,.028,'triangle',0,scoreBus,.014);
      if(z===3||z===4&&bar%16>7)voice(99,t,.14,.097,'sine',42,scoreBus,.012);
    }
    if((b===1||b===4)&&z!==1||b===3&&z===1){
      for(const j of [1,2,3])voice(pitch(ch[j]+12),t+j*.009,step*3.2,.035,'sine',0,scoreBus,.041);
    }
    if(b===0&&(bar%4===0||z===1||z===2)){
      for(const j of [1,3])voice(pitch(ch[j]),t,step*6.5,.042,'triangle',0,scoreBus,.21);
    }
    const m=pattern[i%24];
    if(m>=0&&seq!==2&&(seq!==1||b===0||bar%2)){
      const note=ch[seq===3?4-m:m]+(ch[m]>=55?12:24);
      bell(note,t,.072,step*4.7,scoreBus);
    }
    if(z>=2&&b%3!==0&&bar%16>3)voice(0,t,.074,b===4?.031:.014,'brush',0,scoreBus,.003);
    if((z===2||z===4)&&seq===2)bell(ch[[1,2,3,4,3,2][b]]+12,t,.041,step*3.9,scoreBus);
  }
}
function sfx(id,n=0){
  if(!ac||muted||ac.state==='closed')return;
  const t=ac.currentTime+.004;
  const notes=(a,d=.085,v=.1,l=.51)=>a.forEach((m,i)=>bell(m,t+d*i,v,l));
  switch(id){
    case 'tick':voice(634,t,.088,.086,'sine',940);break;
    case 'begin':notes([67,72,76,79],.087,.11);break;
    case 'cast':voice(460+n*38,t,.18,.094,'sine',149);voice(0,t,.148,.113,'brush');break;
    case 'ping':if(t-lastFx>.052)bell(74,t,.046,.21);lastFx=t;break;
    case 'fish':{
      const s=max(t,lastNote+.049);
      const scale=quietMusic?[48,52,55,59,62]:chordNow;
      bell(scale[(n-1)%5]+(n<=5?12:24),s,.154,.42);
      voice(390,s,.09,.056,'sine',930);lastNote=s;break;
    }
    case 'bank':notes(n>=4?[72,76,79,84]:[67,72],.067,.082);break;
    case 'warp':voice(260,t,.31,.12,'triangle',1030);break;
    case 'sting':voice(185,t,.21,.112,'triangle',86);break;
    case 'reel':voice(210,t,.32,.068,'sine',460);voice(0,t,.19,.065,'brush');break;
    case 'bubble':notes([81,86,91],.045,.081,.3);break;
    case 'goal':notes([60,64,67,72,79,76,84],.117,.134,.95);break;
    case 'perfect':notes([76,83],.092,.084,.43);break;
    case 'royal':notes([76,79,88],.096,.119,.68);break;
    case 'finish':notes([64,67,72,76,79],.15,.119,1.16);break;
    case 'meow':{
      const f=470+n*60;
      voice(f,t,.198,.16,'triangle',f*1.44,fxBus,.09);
      voice(f*1.44,t+.101,.42,.14,'triangle',f*.82,fxBus,.048);
      voice(f*2.88,t+.101,.42,.023,'sine',f*1.63,fxBus,.035);break;
    }
    case 'dawn':{
      notes([55,60,64,67,71,74,79],.28,.127,2.1);
      for(const [d,f] of [[1.8,125],[3.33,166]]){
        voice(f,t+d,3.4,.22,'sine',f*1.26,fxBus,.6);
        voice(f*2,t+d,3.2,.083,'sine',f*2.51,fxBus,.61);
      }
      [60,64,67,72,76,79,84].forEach((m,i)=>bell(m,t+5+i*.24,.119,2.6));break;
    }
  }
}

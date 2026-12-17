// Each sea has a different harmonic route and tempo. A dash is a rest.
const chords=[
  [50,57,62,65,69,74], [48,55,60,64,67,72], [46,53,58,62,65,70],
  [53,60,65,69,72,77], [43,50,55,58,62,67], [45,52,57,61,64,69],
  [45,52,57,60,64,69]
].map(chord=>chord.map(note=>440*2**((note-69)/12)));
const themes=[
  {step:.252,bars:[3,1,0,2,3,4,2,1]},
  {step:.235,bars:[0,4,1,3,2,4,0,5]},
  {step:.212,bars:[4,0,4,1,3,2,1,0]},
  {step:.274,bars:[0,6,2,3,4,0,2,6]},
  {step:.222,bars:[0,2,3,1,4,2,5,5]}
];
const picking=['0-213-21','1-2-4-3-','02134312','0-12-3-1','013-423-','1-32-1-2','0-2-31-2','01342341'];

// Notes are scheduled on the audio clock only after a gesture.
export class Orchestra {
  constructor() {
    this.enabled=true;
    this.music=true;
    this.ctx=null;
    this.beat=0;
    this.next=0;
    this.last={};
  }
  wake() {
    if(!this.enabled) return;
    try {
      if(!this.ctx) {
        const C=window.AudioContext || window.webkitAudioContext;
        if(!C) return;
        const c=this.ctx=new C();
        this.bus=c.createGain();
        this.bus.gain.value=.53;
        this.bus.connect(c.destination);
        this.song=c.createGain();
        this.song.connect(this.bus);
        this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate);
        const data=this.noise.getChannelData(0);
        for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
      }
      if(this.ctx.state==='suspended' || this.ctx.state==='interrupted') this.ctx.resume().catch(()=>{});
    } catch {this.ctx=null;}
  }
  toggle(on) {
    this.enabled=on;
    if(on) this.wake();
    if(this.ctx) this.bus.gain.setTargetAtTime(on?.53:0,this.ctx.currentTime,.018);
  }
  tone(hz,length,volume,type='sine',offset=0,end=hz,bus=this.bus) {
    const c=this.ctx;
    if(!c || !this.enabled) return;
    const o=c.createOscillator(),g=c.createGain(),start=c.currentTime+offset;
    o.type=type;
    o.frequency.setValueAtTime(hz,start);
    o.frequency.exponentialRampToValueAtTime(end,start+length);
    g.gain.setValueAtTime(.0001,start);
    g.gain.exponentialRampToValueAtTime(volume,start+.009);
    g.gain.exponentialRampToValueAtTime(.0001,start+length);
    o.connect(g);g.connect(bus);o.start(start);o.stop(start+length+.01);
  }
  wash(hz,seconds,volume,end=hz) {
    const c=this.ctx;
    if(!c || !this.enabled) return;
    const src=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain(),now=c.currentTime;
    src.buffer=this.noise;src.loop=true;f.type='bandpass';f.Q.value=.73;
    f.frequency.setValueAtTime(hz,now); f.frequency.exponentialRampToValueAtTime(end,now+seconds);
    g.gain.setValueAtTime(.0001,now);
    g.gain.linearRampToValueAtTime(volume,now+.025);
    g.gain.exponentialRampToValueAtTime(.0001,now+seconds);
    src.connect(f);f.connect(g);g.connect(this.bus);src.start(now);src.stop(now+seconds+.02);
  }
  motif(notes,unit,volume,decay=.55) {
    notes.forEach((f,i)=>{
      this.tone(f,decay,volume,'triangle',i*unit);
      this.tone(f*2,decay*.55,volume*.28,'sine',i*unit);
    });
  }
  sound(kind) {
    if(!this.ctx || !this.enabled || this.ctx.state!=='running') return;
    const now=this.ctx.currentTime;
    if(this.last[kind]!==undefined && now-this.last[kind]<.084) return;
    this.last[kind]=now;
    switch(kind) {
      case 'pick':this.tone(622,.15,.12,'sine',0,740);break;
      case 'bad':this.tone(172,.21,.12,'triangle',0,116);break;
      case 'tap':this.tone(440,.12,.08,'triangle',0,392);break;
      case 'launch':this.wash(1700,.53,.22,650);this.motif([294,440],.057,.13,.23);break;
      case 'capture':this.motif([392,494,587],.07,.14);break;
      case 'take':this.motif([392,494,587,784,988],.068,.16,.75);break;
      case 'loss':this.motif([330,247,196],.065,.12);break;
      case 'hit':this.wash(420,.34,.5,130);this.tone(115,.27,.25,'triangle',0,47);break;
      case 'block':this.tone(1047,.6,.15,'sine',0,1130);this.tone(1568,.5,.08);break;
      case 'gale':this.wash(650,1.4,.38,3200);this.motif([392,523,784],.09,.075);break;
      case 'shield':this.motif([784,988,1175,1568],.05,.09,.74);break;
      case 'storm':this.wash(2400,1.45,.58,84);this.tone(138,.84,.4,'triangle',0,31);this.tone(80,.72,.32,'sine',.105,37);break;
      case 'bell':this.motif([587,880,1175],.15,.17,.91);break;
      case 'tick':this.tone(659,.18,.11);break;
      case 'win':this.motif([392,523,659,784,659,784,1047],.117,.18,.8);break;
      case 'lose':this.motif([440,370,330,247],.14,.155,.95);break;
      case 'treasure':this.motif([523,659,784,1047,1319],.046,.13,.65);break;
    }
  }
  score(playing,urgent,sea=0) {
    if(!this.ctx || !this.enabled) return;
    const c=this.ctx;
    if(c.state!=='running') return;
    const play=playing && this.music;
    if(play!==this.playing) {
      this.playing=play;
      this.song.gain.setTargetAtTime(play?1:0,c.currentTime,.05);
      this.next=c.currentTime+.08;
    }
    if(!play) return;
    if(sea!==this.sea) {
      this.sea=sea;
      this.beat=0;
      this.next=c.currentTime+.08;
    }
    const theme=themes[sea];
    const now=c.currentTime;
    if(this.next<now-.2) this.next=now+.02;
    while(this.next<now+.1) {
      const bar=Math.floor(this.beat/8);
      const section=Math.floor(bar/8)%4;
      const chord=chords[theme.bars[bar%8]];
      const step=this.beat%8;
      const pattern=urgent?(bar%2?2:7):(bar+section*3+sea)%8;
      const degree=picking[pattern][step];
      const start=Math.max(0,this.next-now);
      if(degree!=='-' && (urgent || section!==2 || step%2===0)) {
        const f=chord[degree];
        this.tone(f,.69,step%4===0?.046:.032,'triangle',start,f,this.song);
        this.tone(f*2,.5,.008,'sine',start,f*2,this.song);
      }
      // A light, higher answering phrase leaves space for orders and capture sounds.
      if(!urgent && section!==0 && (bar%4===2 || bar%4===3) && (step===0 || step===3 || step===6)) {
        const line=bar%4===2?[3,4,5]:[4,3,2];
        const f=chord[line[step/3]]*2;
        this.tone(f,.83,.016,'sine',start,f,this.song);
      }
      if(step%4===0) {
        const f=chord[step===0 || bar%2===0?0:1]*.5;
        this.tone(f,1.2,.058,'sine',start,f,this.song);
      }
      if(step===0 || (step===3 && sea!==3) || (urgent && step===6))
        this.tone(144,.22,.067,'sine',start,46,this.song);
      this.beat++;
      this.next+=theme.step*(urgent?.81:1);
    }
  }
}

// All the instruments are synthesized here. Short sampled attacks keep the
// voice count low. Musical time is scheduled against the audio clock, so
// slow-motion jumps don't pull the rhythm off the beat.
const semitone=n=>pow(2,n/12);
const scoreChords=[
  [38,50,57,62,65],[34,50,53,58,65],[41,48,53,57,60],[36,48,55,60,64],
  [38,50,53,57,62],[34,46,53,57,62],[36,48,52,55,62],[33,45,52,57,61]
];
// Melody events are [sixteenth, MIDI pitch, length in sixteenths].
const theme=[
  [[0,74,5],[6,77,2],[8,81,5],[14,79,2]],
  [[0,77,4],[5,74,3],[10,72,2],[12,74,3]],
  [[0,69,5],[6,72,2],[8,77,3],[11,79,2],[13,77,3]],
  [[0,76,6],[8,72,4],[12,69,3]],
  [[0,74,4],[4,77,2],[6,81,4],[10,84,4],[14,81,2]],
  [[0,82,5],[6,79,2],[8,77,4],[12,74,2],[14,72,2]],
  [[0,76,5],[6,79,2],[8,84,4],[12,79,4]],
  [[0,81,7],[8,76,4],[12,73,3]]
];
const answer=[
  [[0,69,6],[8,65,3],[12,62,4]], [[0,65,10],[11,67,2],[13,69,3]],
  [[0,72,6],[6,69,4],[12,65,4]], [[0,67,11],[12,64,4]],
  [[0,69,7],[8,74,4],[12,72,4]], [[0,70,7],[8,69,5]],
  [[0,67,4],[4,64,5],[10,60,4]], [[0,64,7],[8,61,6]]
];
class Soundtrack {
  constructor(){
    this.ctx=null;this.blocked=false;this.samples={};
    this.next=0;this.tickId=0;this.section=-1;this.foot=0;this.lastBreath=-1;
  }
  unlock(){
    if(this.blocked||muted)return;
    try{
      if(!this.ctx){
        const Context=window.AudioContext||window.webkitAudioContext;
        if(!Context){this.blocked=true;return}
        const a=this.ctx=new Context({latencyHint:'interactive'});
        this.out=a.createGain();
        this.limiter=a.createDynamicsCompressor();
        this.limiter.threshold.value=-16;this.limiter.ratio.value=3.7;
        this.limiter.attack.value=.004;this.limiter.release.value=.18;
        this.limiter.knee.value=12;
        this.limiter.connect(this.out);this.out.connect(a.destination);
        this.out.gain.value=.74;
        const rand=rng(81520);
        this.buffer('hiss',2.4,()=>rand(-1,1));
        const room=a.createConvolver();
        const impulse=a.createBuffer(2,round(a.sampleRate*1.84),a.sampleRate);
        for(let ch=0;ch<2;ch++){
          const data=impulse.getChannelData(ch);
          let tail=0;
          for(let i=0;i<data.length;i++){
            tail=tail*.52+rand(-.53,.53);
            const t=i/a.sampleRate;
            data[i]=t<.022?0:tail*Math.exp(-t*3.8);
          }
        }
        room.buffer=impulse;
        const wet=a.createGain();wet.gain.value=.245;
        room.connect(wet);wet.connect(this.limiter);
        this.room=room;
        this.createInstruments(rand);
        this.reset();
      }
      if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
    }catch{this.blocked=true;this.ctx=null}
  }
  buffer(name,seconds,fn,rate=24000){
    const buff=this.ctx.createBuffer(1,ceil(seconds*rate),rate),data=buff.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=fn(i/rate,i);
    this.samples[name]=buff;
  }
  createInstruments(rand){
    const exp=Math.exp;
    // Pitched skin, three inharmonic modes and a filtered drumstick impact.
    let membrane=0;
    this.buffer('drum',1.48,t=>{
      const p=TAU*(59*t+1.08*(1-exp(-t*31))+.27*(1-exp(-t*240)));
      membrane=membrane*.62+rand(-.38,.38);
      return (.61*sin(p)*exp(-t*5)+.27*sin(1.51*p)*exp(-t*8)+
        .21*sin(2.07*p)*exp(-t*11)+.17*sin(3.56*p)*exp(-t*21)+
        membrane*(.58*exp(-t*29)+.92*exp(-t*313)))*clamp(2000*t);
    });
    this.buffer('wood',.38,t=>{
      let p=TAU*618*t;
      return (sin(p)*.58+sin(p*1.49)*.3+sin(p*3.13)*.2+rand(-.31,.31))*exp(-t*30);
    });
    // The bridge and different damping rates give the plucked string its bite.
    this.buffer('string',1.81,t=>{
      const p=TAU*(293.665*t+.113*(1-exp(-t*40)));
      let v=.08*rand(-1,1)*exp(-t*98);
      for(let i=1;i<=10;i++){
        const amp=sin(i*.91)*.7*pow(i,-1.14)*exp(-t*(3.3+.6*i+i*i*.14));
        v+=amp*(sin(p*i*(1+.000048*i*i))+.35*sin(p*i*1.006));
      }
      return v*clamp(t*600);
    });
    this.buffer('chime',2.65,t=>{
      const p=TAU*587.33*t;
      return clamp(t*380)*(.46*sin(p)*exp(-t*3.45)+.21*sin(p*.997)*exp(-t*4.83)+
        .18*sin(p*2.006)*exp(-t*6.3)+.09*sin(p*2.78)*exp(-t*10)+.06*sin(p*4.11)*exp(-t*11));
    });
    this.buffer('air',3.75,t=>{
      const p=TAU*(293.665*t+.043*sin(t*33)*clamp(t*4)-.2*(1-exp(-42*t)));
      const a=.9+.064*cos(17*t)+.034*sin(40*t);
      return (sin(p)*.68+sin(2*p)*.17+sin(3*p)*.085+sin(p*4)*.026+rand(-.028,.028))*a;
    });
    this.buffer('viola',4.6,t=>{
      const p=TAU*146.832*t;
      let y=0;
      for(let j=1;j<8;j++){
        const vibrato=sin(t*29+j)*.032;
        y+=.276*pow(j,-1.21)*(sin(p*j*(1-.002)+vibrato)+sin(p*j*1.003)+sin(p*j*1.006-vibrato));
      }
      return y;
    });
    // A low growl for the passing creature, with an uneven pulse and breath.
    let lo=0,breath=0;
    this.buffer('growl',2.75,t=>{
      lo=lo*.939+rand(-.061,.061);breath=breath*.952+.048*lo;
      const k=TAU*(53*t+6*sin(t*2.16)+.62*breath+.19*sin(t*31)+.042*cos(71*t));
      const a=(.66+.14*sin(t*71)+.15*cos(t*47)+lo);
      return (a*(.55*sin(k)+.32*sin(2.05*k)+.14*sin(3.45*k)+.09*sin(k*5.19))+.8*lo)*clamp(4*t)*exp(-t*.97);
    });
  }
  reset(){
    if(!this.ctx)return;
    const a=this.ctx;
    if(this.bus){
      const old=this.bus;
      old.gain.cancelScheduledValues(a.currentTime);
      old.gain.setTargetAtTime(0,a.currentTime,.023);
    }
    this.bus=a.createGain();
    this.bus.connect(this.limiter);this.bus.connect(this.room);
    this.tickId=0;this.section=-1;this.next=a.currentTime+.13;
    this.foot=0;this.lastBreath=-1;
    this.level(true);
  }
  level(live){
    if(!this.ctx)return;
    this.out.gain.setTargetAtTime(!muted&&live?.74:0,this.ctx.currentTime,.018);
    this.next=this.ctx.currentTime+.052;
  }
  pipe(src,time,amp,pan,hold,attack,release){
    const a=this.ctx,env=a.createGain();
    env.gain.value=amp;
    if(hold>0){
      const t=time+max(hold,attack+.004);
      env.gain.setValueAtTime(0,time);
      env.gain.linearRampToValueAtTime(amp,time+attack);
      env.gain.linearRampToValueAtTime(amp*.8,t);
      env.gain.exponentialRampToValueAtTime(.0001,t+release);
    }
    src.connect(env);
    if(pan&&a.createStereoPanner){
      const side=a.createStereoPanner();
      side.pan.value=pan;env.connect(side);side.connect(this.bus);
    }else env.connect(this.bus);
  }
  hit(sample,time,amp,rate=1,pan=0,hold=0,attack=.018,release=.13){
    const s=this.ctx.createBufferSource();
    s.buffer=this.samples[sample];s.playbackRate.value=rate;
    this.pipe(s,time,amp,pan,hold,attack,release);
    s.start(time);
    if(hold)s.stop(time+hold+release+.02);
  }
  tone(f,to,t,life,amp,kind='sine',pan=0){
    const osc=this.ctx.createOscillator();
    osc.type=kind;osc.frequency.value=f;osc.frequency.setValueAtTime(f,t);
    osc.frequency.exponentialRampToValueAtTime(to,t+life);
    this.pipe(osc,t,amp,pan,life*.23,.008,life*.77);
    osc.start(t);osc.stop(t+life+.03);
  }
  rush(t,life,amp,from,to,pan=0,attack=.014){
    const a=this.ctx,r=a.createBufferSource(),f=a.createBiquadFilter();
    r.buffer=this.samples.hiss;r.loop=true;
    f.type='bandpass';f.Q.value=.83;f.frequency.value=from;
    f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+life*.86);
    r.connect(f);this.pipe(f,t,amp,pan,life*.32,attack,life*.68);
    r.start(t,Math.random());r.stop(t+life+.08);
  }
  pluck(t,pitch,vol,pan=0){
    this.hit('string',t,vol,semitone(pitch-62),pan);
  }
  bell(t,pitch,vol,pan=0){
    this.hit('chime',t,vol,semitone(pitch-74),pan);
  }
  pad(t,pitch,vol,len,pan){
    this.hit('viola',t,vol,semitone(pitch-50),pan,len,.17,.73);
  }
  flute(t,pitch,vol,len,pan=.18){
    this.hit('air',t,vol,semitone(pitch-62),pan,len,.069,.27);
    this.rush(t,len+.21,vol*.17,1700,738,pan,.055);
  }
  play(e,k=0){
    if(!this.ctx||muted)return;
    const t=this.ctx.currentTime+.006;
    switch(e){
      case 'start':
        this.hit('drum',t,.64,.87);
        this.rush(t,.88,.36,2600,94,.35,.1);
        [50,57,62,65,69,74].forEach((n,i)=>this.pluck(t+i*.049,n,.205-i*.014,-.45+i*.15));
        this.hit('growl',t+.18,.42,.78,-.5);
        this.bell(t+.3,74,.14);
        break;
      case 'jump':
        this.tone(207,521,t,.21,.104,'triangle',-.22);
        this.rush(t,.26,.115,628,2286,-.14);
        this.hit('wood',t,.074,.51,-.25);
        break;
      case 'dash':
        this.rush(t,.34,.35,4080,192,.35,.043);
        this.tone(329,61,t,.28,.18,'triangle',.11);
        this.pluck(t,57,.195,.26);
        break;
      case 'land':
        this.hit('drum',t,.14,2.39,-.17);this.hit('wood',t,.067,.58,-.15);
        break;
      case 'note':
        this.bell(t,[81,86,89,91,93][k%5],.126,.12*k-.27);
        this.tone(590+36*k,688+42*k,t,.065,.023);
        break;
      case 'smash':
        this.hit('drum',t,.64,.87);this.hit('drum',t+.031,.29,1.88,.46);
        this.rush(t,.55,.344,4810,149);
        for(let i=0;i<13;i++){
          const u=t+Math.random()*.15;
          this.hit('wood',u,.035+Math.random()*.07,.9+Math.random()*3,Math.random()-.5);
        }
        this.bell(t,76,.11);this.bell(t+.047,81,.094);
        break;
      case 'bell':case 'wings':
        this.hit('drum',t,.65,.73);
        this.rush(t,1.55,.33,310,5400,-.2,.24);
        this.hit('growl',t-.003,.26,1.1,.22);
        [50,57,62,69,74,77].forEach((n,i)=>this.bell(t+i*.082,n,.19,-.5+i*.2));
        break;
      case 'fold':
        this.hit('growl',t,.58,.91,-.34);
        this.rush(t,2.15,.43,186,920,.26,.49);
        break;
      case 'mount':
        this.hit('drum',t,.74,.7);this.rush(t,1.36,.39,1666,65,-.27);
        this.pluck(t,38,.24);this.bell(t,50,.16);
        break;
      case 'fall':
        this.tone(233,59,t,.48,.19,'triangle');
        this.rush(t,.36,.15,953,89);
        this.bell(t,74,.108);this.bell(t+.14,69,.126);this.bell(t+.27,62,.12);
        break;
      case 'return':
        this.rush(t,.37,.27,242,2110,-.31,.082);
        [62,69,74].forEach((n,i)=>this.pluck(t+i*.053,n,.18));
        break;
      case 'launch':
        this.hit('drum',t,.57,.72);
        this.hit('growl',t+.04,.36,.69,-.66);
        this.rush(t,1.9,.36,1700,118,-.24,.29);
        this.bell(t,69,.26);this.bell(t+.05,81,.17);
        break;
      case 'won':
        this.rush(t,2,.36,3120,128,.01,.09);
        this.hit('drum',t,.56,.82);
        [38,50,57,62,66,69,74,81].forEach((n,i)=>{
          this.bell(t+.037*i,n,.21-i*.009,-.51+i*.14);
          if(i<5)this.pad(t+.047*i,n,.087,2.27,-.42+i*.21);
        });
        [74,69,71,73,74].forEach((n,i)=>this.pluck(t+1.1+i*.26,n,.147));
        this.flute(t+2.14,74,.093,1.27);
        this.bell(t+3.6,86,.12);
        for(let i=0;i<3;i++){
          const u=t+3.44+i*.82;
          this.tone(1840,2460,u,.14,.019,'sine',-.5+i*.41);
          this.tone(2330,1640,u+.11,.16,.016,'sine',-.5+i*.41);
          this.tone(2110,2810,u+.23,.093,.013,'sine',-.5+i*.41);
        }
        this.rush(t+3.8,2.7,.069,1800,310,.28,.4);
        break;
    }
  }
  // Two-bar percussion figures answer the four rising notes of the theme.
  // At each scene change the next downbeat restates it in a new register.
  score(time,i,part,dt){
    const bar=floor(i/16),j=i%16,b=bar%8;
    const chord=scoreChords[b],root=chord[0];
    const isCloud=part===2,final=part===3;
    const flam=(t,v,p)=>this.hit('drum',t,v,p);
    if(j===0){
      this.pad(time,root,.103,dt*15,-.27);
      this.pad(time,chord[2],.082,dt*15,.43);
      if(part||bar>1)this.pad(time,chord[3],.068,dt*14,-.45);
      if(final||isCloud)this.pad(time,chord[4]-12,.066,dt*15,.08);
      if(b%4===0){
        this.rush(time,1.87,.145,6854,1892,.35);
        this.bell(time,chord[3]+12,.082,-.31);
      }
    }
    if(!isCloud||bar>=6){
      // A deep paired beat leaves room for the steps, bells and impacts.
      if(j===0||j===8){
        flam(time,j===0?.51:.36,j===0?.94:1.09);
        this.pluck(time,root,.231);
        this.tone(440*semitone(root-69),440*semitone(root-69),time,.38,.096);
      }
      if(j===6||j===11||j===14&&bar%2===0){
        const rate=j===6?1.76:j===11?1.3:1.61;
        this.hit('drum',time,.224,rate,j===6?-.58:.51);
      }
      if(bar>0||part>0){
        if(j===4||j===12){
          this.hit('wood',time,.125,1.05,-.27);
          this.hit('drum',time,.166,2.12,.38);
          this.rush(time,.168,.16,4970,1803,-.24);
        }
        if(j%2===0)this.rush(time,.064,j%4?.076:.045,7742,5209,j%4?-.58:.39);
      }
      if((b===3||b===7)&&j>=12){
        flam(time,.24+(j-12)*.034,1+(16-j)*.37);
        if(j===15)flam(time+dt*.47,.153,1.71);
      }
      if(final&&(j===3||j===7||j===10||j===13||j===15)){
        this.hit('drum',time,.156,j%2===0?1.5:2.19,j%3?.68:-.42);
        this.rush(time,.069,.065,6600,4280,-.28);
      }
    }else if(j===0)flam(time,.265,.73);
    const index=(isCloud?[1,3,4,3,2,3,4,2]:[1,2,3,2,4,2,3,2])[floor(j/2)];
    const n=chord[index]+(isCloud?12:0);
    if(j%2===0){
      this.pluck(time,n,j%4===0?.158:.108,j%4===0?-.37:.31);
      if(isCloud){
        this.bell(time+dt*3,n+12,.037,.5);
      }else if(j===6||j===14){
        this.pluck(time+dt,n-12,.081,-.47);
      }
      if(final&&j%4)this.pluck(time+dt*.96,n+12,.076,.45);
    }
    const melody=isCloud?answer[b]:theme[b];
    for(const [start,pitch,length] of melody)if(start===j){
      if(isCloud||part>0||bar>=2){
        this.flute(time,pitch,isCloud?.105:.081,dt*(length-.4));
        if(final)this.pad(time,pitch-12,.087,dt*length,.29);
      }
      if(!isCloud){
        this.pluck(time,pitch,.135,-.06);
        this.pluck(time+3*dt,pitch,.043,.58);
      }
      if(isCloud||part===1)this.bell(time,pitch+12,.042,.29);
    }
  }
  update(s,mode,age){
    if(!this.ctx||muted||!s||mode!=='play')return;
    const now=this.ctx.currentTime;
    if(s.form==='last'||s.form==='light'||s.focus===0){
      if(now>=this.next){this.hit('drum',now,.3,.75);this.next=now+.94}
      return;
    }
    const cur=s.x<BOUNDS.bell?0:s.x<BOUNDS.flight?1:s.x<BOUNDS.land?2:3;
    if(cur!==this.section){
      this.tickId=0;this.section=cur;
      this.next=now+(cur?.17:.04);
    }
    if(this.next<now-.1)this.next=now;
    const dt=15/[144,154,122,164][cur];
    while(this.next<now+.115){
      this.score(max(this.next,now),this.tickId++,cur,dt);
      this.next+=dt;
    }
    if(s.grounded&&!s.crash&&!s.dash&&s.step>=this.foot){
      this.foot=s.step+.5;
      this.hit('wood',now,.023,.6+Math.random()*.21,-.23);
    }
    if(s.step+1<this.foot)this.foot=0;
    const exhale=floor((worldTime*2.05-3.75)/TAU);
    if(exhale!==this.lastBreath&&s.x<7100){
      this.lastBreath=exhale;
      if(!(s.x>2700&&s.x<4000||s.x>6420||s.crash)){
        this.rush(now,1.2,.183,451,1453,-.64,.22);
        this.hit('growl',now,.23,1.09+sin(worldTime*6)*.1,-.61);
      }
    }
  }
}
const sound=new Soundtrack();

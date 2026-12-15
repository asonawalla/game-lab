const GRAVITY=735,IMPULSE=314,DASH_SPEED=510,DASH_TIME=.218;
class Run {
  constructor(event=()=>{}){
    this.event=event;
    this.time=0;
    this.elapsed=0;
    this.falls=0;
    this.save=0;
    this.take=new Set();
    this.kept=new Set();
    this.trouble=0;
    this.failedAt=-1;
    this.held=false;
    this.respawn();
  }
  respawn(){
    this.x=SAVES[this.save];
    this.form=isFlying(this.x)?'wing':'run';
    this.y=this.form==='wing'?flightHeight(this.x)+8:floorAt(this.x,this.time);
    this.vy=0;this.vx=flow(this.x);
    this.grounded=this.form==='run';this.coyote=.13;this.step=0;
    this.dash=0;this.recharge=0;this.spent=false;this.afterDash=0;
    this.wantJump=0;this.wantDash=0;
    this.freeze=0;this.crash=null;this.crashTime=0;this.finished=false;
    this.take=new Set(this.kept);
    this.broken=new Set(SEALS.filter(x=>x<this.x));
    this.target=nextTrial(this.x);
    this.push=0;
    this.focus=1;
  }
  jump(){
    this.held=true;this.wantJump=.155;
  }
  dashNow(){this.wantDash=.154}
  release(){this.held=false}
  get ready(){
    return this.dash<=0&&this.recharge<=0&&!this.spent;
  }
  leap(){
    this.wantJump=0;this.coyote=0;this.grounded=false;this.vy=-IMPULSE;
    // A running start from farther back lengthens the stride into a gap.
    const lip=HOPS.find(h=>!h.long&&h.x>=this.x&&h.x-this.x<114);
    this.push=lip?48*smooth(36,75,lip.x-this.x):0;
    this.event('jump',this.x,this.y);
  }
  burst(){
    this.dash=DASH_TIME;
    if(this.form==='run'&&!this.grounded)this.spent=true;
    this.wantDash=0;this.recharge=.61;this.afterDash=0;
    if(this.form==='last'){
      this.dash=.32;this.vy=-25;this.form='light';
    }
    this.event('dash',this.x,this.y-10);
  }
  fall(reason,point){
    if(this.crash||this.finished)return;
    this.crash=reason;
    this.trouble=abs(point-this.failedAt)<85?this.trouble+1:1;
    this.failedAt=point;
    this.falls++;
    this.event('fall',this.x,this.y-10);
  }
  hitSeal(x){
    if(this.broken.has(x))return;
    this.broken.add(x);this.freeze=.058;
    this.event('smash',x,this.y-22);
  }
  startAir(form){
    this.form=form;this.grounded=false;this.dash=0;this.coyote=0;
    this.recharge=0;this.spent=false;
    this.wantJump=0;this.wantDash=0;
  }
  // Jump arcs use an unscaled fixed step. A local assist changes how fast
  // time advances, leaving the distances and trajectories unchanged.
  tempo(){
    if(this.form==='last'){
      const d=BOUNDS.sun-this.x;
      return .16+.64*smooth(85,280,d);
    }
    if(this.form==='light')return .76;
    if(this.form==='mount')return .78;
    if(this.form==='kick')return .8;
    let f=1;
    const {x,type}=this.target,d=x-this.x;
    const retry=abs(this.failedAt-x)<26;
    const aid=retry?clamp(1-this.trouble*.22,.34,.78):1;
    const teach=(x===460||x===802||x===5090||x===11655);
    // Repeated misses get a held beat at a safe takeoff point. The input is
    // still the player's, and releases the hold on this very simulation step.
    if(retry&&this.trouble>=2&&!this.dash){
      if(type==='dash'&&d<81&&!this.afterDash&&this.ready&&!this.wantDash)return 0;
      if(this.grounded&&!this.wantJump&&!this.wantDash&&
        ((type==='horn'&&d<76)||((type==='jump'||type==='long')&&d<34)))return 0;
    }
    if(type==='dash'&&!this.dash&&!this.afterDash){
      f=lerp(1,min(aid,teach?.34:.53),smooth(teach?165:63,teach?54:16,d));
    }else if((type==='jump'||type==='long'||type==='horn')&&(this.grounded||this.coyote>0)){
      const spike=type==='horn';
      const speed=teach?.41:spike?.76:.84;
      f=lerp(1,min(aid,speed),smooth(spike?155:136,spike?105:52,d));
    }else if(type==='fly'&&retry){
      f=lerp(1,aid,smooth(274,115,d));
    }
    if(!this.grounded&&this.form==='run'&&!this.spent){
      for(const h of HOPS)if(h.long&&this.x>h.x&&this.x<h.r.a-68){
        f=min(f,lerp(1,abs(h.x-this.failedAt)<30?.27:h.x===5090?.37:.68,smooth(-181,-115,this.vy)));
      }
    }
    return f;
  }
  advance(dt){
    if(this.finished)return;
    this.elapsed+=dt;
    if(this.crash){
      this.crashTime+=dt;
      if(this.crashTime>.94){
        this.respawn();
        this.event('return',this.x,this.y);
      }
      return;
    }
    if(this.freeze>0){this.freeze-=dt;return}
    this.focus=this.tempo();
    dt*=this.focus;
    const old=this.x;
    this.time+=dt;
    this.recharge=max(0,this.recharge-dt);this.afterDash=max(0,this.afterDash-dt);
    if(this.wantJump>0&&this.form==='run'&&(this.grounded||this.coyote>0)&&this.dash<=0)this.leap();
    if(this.wantDash>0&&this.ready&&(this.form==='run'||this.form==='wing'||(this.form==='last'&&this.x>=BOUNDS.sun-146)))this.burst();
    if(this.form!=='last')this.wantDash=max(0,this.wantDash-dt);
    this.wantJump=max(0,this.wantJump-dt);
    this.coyote=max(0,this.coyote-dt);
    const dashNow=this.dash>0;
    this.vx=dashNow?DASH_SPEED:flow(this.x);
    if(!dashNow&&!this.grounded&&this.form==='run')this.vx+=this.push*clamp(1-abs(this.vy)/IMPULSE);
    if(this.form==='kick')this.vx=232;
    if(this.form==='last')this.vx=224;
    this.x+=dt*this.vx;
    if(dashNow){
      this.dash=max(0,this.dash-dt);
      if(this.dash===0)this.afterDash=.092;
    }
    // The bell throws you above the rooftops. Later the same scarf opens
    // into wings, and folds as you line up with the dragon's spine.
    if(old<BOUNDS.bell&&this.x>=BOUNDS.bell){
      this.startAir('kick');this.vy=-sqrt(431*431-2*GRAVITY*max(0,216-this.y));this.event('bell',this.x,this.y);
    }
    if(old<BOUNDS.flight&&this.x>=BOUNDS.flight){
      this.startAir('wing');this.y=min(188,this.y);this.vy=-237;
      this.event('wings',this.x,this.y);
    }
    if(old<BOUNDS.fold&&this.x>=BOUNDS.fold){
      this.startAir('mount');this.fromY=this.y;this.vy=0;
      this.event('fold',this.x,this.y);
    }
    if(old<BOUNDS.leap&&this.x>=BOUNDS.leap){
      this.startAir('last');this.y=spineY(BOUNDS.leap,this.time);this.vy=-350;
      this.event('launch',this.x,this.y);
    }
    if(this.form==='last'){
      this.x=min(BOUNDS.sun-73,this.x);
      const f=(this.x-BOUNDS.leap)/(BOUNDS.sun-BOUNDS.leap-73);
      this.y=lerp(194,139,f)-62*sin(PI*f);
      this.vy=-55-195*cos(PI*f);
    }else if(this.form==='light'){
      this.y=lerp(this.y,133,dt*6);
      if(this.x>=BOUNDS.sun){
        this.finished=true;
        this.event('won',this.x,this.y);
      }
    }else if(this.form==='wing'){
      const u=this.x-BOUNDS.flight;
      if(u<75){
        this.vy+=dt*495;
      }else {
        let target=this.held?-138:117;
        if(this.x<7880&&!this.held&&this.y>216)target=0;
        this.vy=lerp(this.vy,target,dt*9.7);
      }
      if(!dashNow)this.y=clamp(this.y+this.vy*dt,47,277);
      else this.vy*=pow(.025,dt);
    }else if(this.form==='mount'){
      const f=clamp((this.x-BOUNDS.fold)/(BOUNDS.land-BOUNDS.fold));
      this.y=lerp(this.fromY,spineY(this.x,this.time),f*f)-86*sin(f*PI);
      this.vy=-180*cos(f*PI);
      if(this.x>=BOUNDS.land){
        this.form='run';this.grounded=true;this.vy=0;this.coyote=.13;
        this.event('mount',this.x,this.y);
      }
    }else{
      const ground=floorAt(this.x,this.time,6);
      if(this.grounded&&ground===null)this.grounded=false;
      if(this.grounded){
        this.y=ground;this.vy=0;this.coyote=.128;this.spent=false;this.push=0;
        this.step+=dt*this.vx/43;
      }else{
        const wasY=this.y;
        if(!dashNow){
          this.vy+=GRAVITY*dt;
          this.y+=this.vy*dt;
        }
        if(ground!==null&&this.vy>=0&&this.y>=ground-1&&wasY<=ground+18){
          this.grounded=true;this.coyote=.128;
          if(this.form==='kick')this.form='run';
          if(this.vy>65)this.event('land',this.x,ground,this.vy);
          this.y=ground;this.vy=0;this.spent=false;this.step=0;this.push=0;
        }
        if(this.y>291){
          const prev=HOPS.filter(o=>this.x>=o.x-15).at(-1);
          this.fall(prev?.long?'wide':'gap',prev?.x??this.x);
          return;
        }
      }
    }
    for(const p of SEALS){
      const dx=p-this.x;
      if(dx>42||dx< -10||this.broken.has(p))continue;
      if(dashNow||this.afterDash>0){
        if(dx<27)this.hitSeal(p);
      }else if(dx<5){this.fall('seal',p);return}
    }
    if(this.form==='wing'){
      for(const h of HOOPS)if(abs(h.x-this.x)<12&&abs(this.y-10-h.y)>h.r-4){
        this.fall('flight',h.x);return;
      }
    }
    if(this.x>BOUNDS.land){
      for(const p of HORNS)if(abs(this.x-p)<18&&this.y>spineY(this.x,this.time)-28+abs(p-this.x)*.62){
        this.fall('thorn',p);return;
      }
    }
    if(this.x>this.target.x+2)this.target=nextTrial(this.x);
    if(this.x>=SAVES[this.save+1]&&(this.grounded||this.form==='wing')){
      this.save++;this.kept=new Set(this.take);this.event('save',this.x,this.y);
    }
    for(let j=0;j<notes.length;j++){
      const n=notes[j],dx=n.x-this.x;
      if(dx>35)break;
      if(dx< -35||this.take.has(j))continue;
      const y=noteY(n,this.time);
      if(dx*dx+pow(y-(this.y-11),2)<(dashNow?1225:900)){
        this.take.add(j);this.event('note',n.x,y,n.n);
      }
    }
  }
}

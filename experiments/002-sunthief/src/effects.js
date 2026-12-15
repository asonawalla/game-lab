const catInk=surface(96,48),catEdge=surface(96,48);
function actor(s,x,y,t,land){
  const isAir=s.form==='wing'||s.form==='mount'&&s.x<BOUNDS.fold+90;
  const state=s.dash?'dash':s.grounded?'run':isAir?'fly':'jump';
  const squash=land*max(0,1-(s.vy!==0?1:0));
  const rot=s.dash?0:isAir?clamp(s.vy*.001,-.17,.14):s.grounded?0:clamp(s.vy*.00055,-.18,.19);
  const sx=1.33+.16*squash+(s.dash?.22:0),sy=1.33-.28*squash-(s.dash?.16:0);
  const w=round(96*sx),h=round(48*sy),u=round(x-60*sx),v=round(y-34*sy);
  if(s.grounded)oval(x,y+1,23,2,'#371025ab');
  glow(x+4,y-13,37,s.dash?'#fff04dad':'#ffb0345d');
  if(isAir){
    featherWing(x-4,y-13,t,true,s.vy);
    featherWing(x-3,y-17,t,false,s.vy);
  }
  on(catInk,()=>{
    c.clearRect(0,0,96,48);runningCat(60,34,s.step,t,state,s.vy,rot);
  });
  on(catEdge,()=>{
    c.clearRect(0,0,96,48);blit(catInk,0,0);
    c.globalCompositeOperation='source-in';
    box(0,0,96,48,s.dash?'#fffada':grad(0,9,0,34,'#ff873b','#ffdc61','#e65929'));
    c.globalCompositeOperation='source-over';
  });
  fade(.88,()=>c.drawImage(catEdge,u,v-1,w,h));
  fade(.73,()=>c.drawImage(catEdge,u+1,v,w,h));
  if(s.dash){
    for(let i=3;i>0;i--)fade(.75-i*.18,()=>c.drawImage(catEdge,u-20*i,v,w,h));
  }
  c.drawImage(catInk,u,v,w,h);
  if(s.dash) {
    const length=87*smooth(DASH_TIME+.02,DASH_TIME-.07,s.dash);
    poly('#ffac2d',[x-4,y-19,x-length-22,y-10,x,y-5]);
    poly('#fff2a4',[x-4,y-16,x-length,y-9,x+3,y-7]);
    glow(x+12,y-11,34,'#ffed629e');
    sparkle(x+16,y-10,8,'#fffaca');
  }
}
class Effects {
  constructor(){this.reset()}
  reset(){
    this.bits=[];this.rings=[];this.shake=0;this.flash=0;this.land=0;
    this.pick=0;this.save=0;this.lead=0;this.slam=0;this.wind=0;
    this.elapsed=0;this.ribbon=[];this.sinceLast=0;
  }
  spray(x,y,n,speed,life,colors,angle=-PI*.5,arc=TAU,gravity=228,kind=0,size=1){
    for(let i=0;i<n;i++){
      const a=angle+(Math.random()-.5)*arc;
      const k=speed*(.22+.78*Math.random()),age=life*(.35+.65*Math.random());
      this.bits.push({x,y,vx:k*cos(a),vy:k*sin(a),age,life:age,gravity,kind,size:size*(.59+Math.random()*.68),col:colors[i%colors.length]});
    }
  }
  ring(x,y,r,col,f=.37) { this.rings.push({x,y,r,col,age:f,life:f}) }
  event(e,x,y,k){
    const ember=[gold,'#fffbd2',blaze,'#ff7629'];
    if(e==='jump'){
      this.spray(x,y,13,108,.36,ember,-2.1,2.3,194,1);
      this.ring(x,y,24,'#fff3a1',.19);
    }
    if(e==='land'||e==='mount'){
      this.land=1;
      if(e==='mount'){
        this.shake=5;this.flash=.24;this.spray(x,y,52,237,.67,ember,-1.8,3,286,1);
        this.ring(x,y,81,cream,.43);
      }
      this.spray(x,y,13,84,.39,['#ff9223','#fff1a7','#ff7042'],-1.92,3.19,331);
    }
    if(e==='dash'){
      this.shake=max(this.shake,1.3);this.wind=.7;
      this.ring(x,y,37,'#fffbae');
      this.spray(x,y,21,132,.4,ember,PI,2,2,1);
    }
    if(e==='smash'){
      this.shake=5;this.flash=.18;this.slam=1;
      this.spray(x,y-10,48,315,.74,['#fe4217','#fcab27','#ffe29b','#af1e32'],0,TAU,300,2,2);
      this.spray(x,y-14,60,333,.52,ember,-.86,TAU,156,1);
      this.ring(x,y-10,93,'#ff6817');this.ring(x,y-10,66,bone);
      for(let i=-3;i<4;i++)this.spray(x,y+i*21,7,209,.49,ember,-.8,4.2,290,2,1.5);
    }
    if(e==='note'){
      this.pick=1;
      this.spray(x,y,8,86,.4,['#fffac3',gold,'#ffcc2c'],-1.8,5.6,29,0,1);
      this.ring(x,y,16,'#ffe987',.22);
    }
    if(e==='save')this.save=1;
    if(e==='bell'||e==='wings'||e==='launch'){
      this.shake=4;this.flash=.21;this.wind=1;
      this.spray(x,y,62,232,.76,ember,-1.64,3.65,153,1,1);
      this.ring(x,y,98,'#ffda45',.6);this.ring(x,y,60,'#fff6d0',.56);
    }
    if(e==='fold')this.wind=1;
    if(e==='fall'){
      this.shake=5;this.flash=.26;
      this.spray(x,y,46,186,.52,['#ff3d1f','#ff941d','#fff9bd','#f3c532'],0,TAU,-77,1);
      this.ring(x,y,60,'#ff9943');
    }
    if(e==='return'){
      this.reset();this.flash=.15;
      this.spray(x,y-14,26,87,.5,ember,-.85,TAU,-34,1);
    }
  }
  update(dt,s){
    this.elapsed+=dt;
    this.shake=max(0,this.shake-19*dt);
    this.flash=max(0,this.flash-dt*1.7);
    this.slam=max(0,this.slam-dt*5);
    this.land=max(0,this.land-8.8*dt);
    this.save=max(0,this.save-1.17*dt);this.pick=max(0,this.pick-4.57*dt);
    this.wind=max(0,this.wind-1.68*dt);
    this.lead=lerp(this.lead,this.wind,dt*17);
    for(let p of this.bits){
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.gravity*dt;p.age-=dt;
    }
    this.bits=this.bits.filter(p=>p.age>0&&p.x>s.x-305);
    for(let p of this.rings)p.age-=dt;
    this.rings=this.rings.filter(p=>p.age>0&&p.x>s.x-290);
    if(!s.crash){
      this.sinceLast+=dt;
      if(this.sinceLast>.019){
        this.sinceLast=0;
        this.ribbon.push([s.x-12,s.y-17,this.elapsed]);
        if(s.dash||s.form==='light'||s.form==='last')this.spray(s.x-10,s.y-11,3,102,.35,[gold,'#ffffa3',blaze],PI,1.5,58,1);
        else if(s.grounded&&Math.random()>.55)this.spray(s.x-12,s.y-1,1,62,.24,[gold,'#ff8744'],PI+.72,1.2,162);
        else if(s.form==='wing')this.spray(s.x-12,s.y-17,1,38,.64,[gold,'#ffac25',cream],PI,2.2,55,0);
      }
      this.ribbon=this.ribbon.filter(p=>this.elapsed-p[2]<.4);
    }
  }
  streaks(s,cam){
    const goldRush=s.form==='kick'||s.form==='mount'||s.form==='last'||s.form==='light';
    if(s.dash||goldRush||s.form==='wing'){
      for(let i=1;i<this.ribbon.length;i++){
        const [x,y,t]=this.ribbon[i],[u,v]=this.ribbon[i-1];
        let a=1-(this.elapsed-t)/.4;
        fade(a*(s.dash?.82:goldRush?.72:.43),()=>line(x-cam,y,u-cam,v,blaze,1+round(a*6)));
        fade(a*a,()=>line(x-cam,y,u-cam,v,'#fff573',max(1,round(a*3))));
      }
    }
  }
  paint(s,cam){
    for(const p of this.bits){
      let f=p.age/p.life,x=p.x-cam,y=p.y;
      if(x< -12||x>W+18)continue;
      fade(min(1,f*3),()=>{
        if(p.kind===2){
          let d=p.age*9+p.x*.032,l=p.size*(1+f);
          poly(p.col,[x+cos(d)*l,y+sin(d)*l*2,x+sin(d)*l,y+cos(d)*l,x-cos(d)*l,y-sin(d)*l*2]);
        }else if(p.kind===1)line(x,y,x-p.vx*.04*f,y-p.vy*.04*f,p.col,round(p.size)+1);
        else sparkle(x,y,max(1,round((.6+f*1.9)*p.size)),p.col);
      });
    }
    for(const a of this.rings){
      let f=a.age/a.life,r=(1-f*f)*a.r;
      fade(.92*f,()=>{
        for(let i=0;i<64;i++){
          const k=i*TAU/64;
          if(sin(k*7+f*5)>f*2-.52)continue;
          line(a.x-cam+cos(k)*r,a.y+sin(k)*r,a.x-cam+cos(k+.1)*r,a.y+sin(k+.1)*r,a.col,1+round(f*2));
        }
      });
    }
    const power=max(this.wind,this.slam,s.dash?1:0);
    if(power>0){
      for(let i=0;i<48;i++){
        const x=mod(chance(i)*931-this.elapsed*(800+i*14),723)-94,y=chance(i*178)*H;
        const width=pow(chance(i*31),2)*84*power;
        if(y<84||y>242||i%5===0)fade(power*.47,()=>box(x,y,width,1,i%2?cream:gold));
      }
    }
  }
}
const fx=new Effects();

let prevTime=0;
const startMusic=()=>{},sfx=()=>{};
function finishLeg(){screen='break'}
function setup(id=0, w=480, h=270, seed=5){
  Math.random=seeded(seed);
  W=w; H=h; mid=round(W/2); setField();
  screen='play';modal='';game=newTrip();game.zone=id;prepareLeg();
  return game;
}
function closeTo(a,b,epsilon=.0001) {
  assert(abs(a-b)<epsilon, a+' !== '+b);
}
function valid(x,y){
  assert(Number.isFinite(x)&&Number.isFinite(y));
  assert(x>=field.x-.0001&&x<=field.x+field.w+.0001);
  assert(y>=field.y-.0001&&y<=field.y+field.h+.0001);
}

// In particular, cover zero-length reflections from walls and corners.
for(const [w,h] of [[480,270],[256,465],[305,305],[570,270]]) {
  const g=setup(2,w,h);
  for(let i=0;i<500;i++){
    const x=fx(i%2?rand(0,1):Number(i%4===2));
    const y=fy(i%3?rand(0,1):Number(i%6===3));
    const a=i<8?i*PI/4:rand(0,TAU);
    const preview=plot(x,y,a);
    closeTo(preview.segments.reduce((sum,p)=>sum+p.len,0),field.length);
    for(const p of preview.segments){valid(p.x,p.y);valid(p.X,p.Y)}
    valid(preview.x,preview.y);
  }
  const gate=g.rings[0];
  const a=atan2(gate.y-g.y,gate.x-g.x);
  const preview=plot(g.x,g.y,a);
  assert.equal(preview.segments.filter(p=>p.portal>=0).length,1);
  fire(a);simulate(1.35);
  closeTo(g.x,preview.x);closeTo(g.y,preview.y);
}
console.log('2,000 trajectories, boundaries and portal previews passed.');

// A stung skip ends early. Returning along the same line is safe.
{
  const g=setup(1);g.fish=[];
  g.jellies=[{x:g.x,y:g.y+38,rest:0}];
  g.y+=38;g.phase='flight';
  assert.equal(contacts(),true);assert(g.jellies[0].rest>0);
  g.jellies[0].rest=0;g.phase='reel';
  assert.equal(contacts(),false);
}

// Buffering during the final outbound shot survives the reel.
{
  const g=setup();g.fish=[];
  g.control='keys';g.angle=1.6;
  for(let i=0;i<2;i++){cast();simulate(1.4);assert.equal(g.phase,'aim')}
  cast();simulate(.1);g.angle=.65;cast();simulate(2.3);
  assert.equal(g.casts,2);assert.equal(g.skip,1);
}

// Award clean casts once. A dead fish can never pay twice.
{
  const g=setup();g.phase='flight';
  for(let i=1;i<=3;i++){
    g.skip=i;
    grant(g.fish[i]);grant(g.fish[i]);
  }
  assert.equal(g.chain,3);
  assert.equal(g.counts[0],3);
  reel();
  assert.equal(g.counts[0],6);assert.equal(g.clean,1);
}

// Timers must wait for a cast, stop on pause and allow the final return.
{
  const g=setup();simulate(4);closeTo(g.legTime,0);
  fire(1.32);simulate(.39);modal='pause';simulate(12);closeTo(g.legTime,.39);
  modal='';g.legTime=LEG-.01;simulate(.2);
  assert(g.closing);assert.equal(g.phase,'flight');
  simulate(3);assert.equal(screen,'break');closeTo(g.legTime,LEG);
  const old=g.counts[0];simulate(1);assert.equal(g.counts[0],old);
}
console.log('Stings, the return path, buffered casts, bonuses and pausing passed.');

// Finish every possible build, alternating aspect ratio and update cadence.
let count=0;
for(let mask=0;mask<16;mask++){
  const g=mask%2?setup(0,256,465,100+mask):setup(0,480,270,100+mask);
  const step=[.033,.21,.49][mask%3];
  for(let z=0;z<5;z++){
    screen='play';g.zone=z;prepareLeg();
    assert.equal(g.maxSkips,g.perks.has('skip')?4:3);
    let elapsed=0;
    while(screen==='play'&&elapsed<125){
      if(g.phase==='aim'&&Math.random()<(step/.7)){
        const targets=g.fish.filter(f=>f.alive&&f.x>0&&f.x<W);
        const q=pick(targets)||{x:mid,y:ground};
        aimAt(q.x,q.y);cast();
      }
      simulate(step);valid(g.x,g.y);
      if(g.sailing)elapsed+=step;
    }
    assert.equal(screen,'break');
    closeTo(g.legTime,LEG);
    assert(elapsed>=LEG-.001&&elapsed<123.5);
    assert(g.counts[z]>0&&Number.isFinite(g.counts[z]));
    if(z<4)g.perks.add(charms[z][(mask>>z)&1][2]);
    count+=g.casts;g.casts=0;
  }
  assert.equal(g.perks.size,4);
  assert(totalStars()>0&&g.best>0);
}
console.log('All 16 charm combinations completed 5 × 120 seconds. Total casts',count);

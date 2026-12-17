import { SEAS, STEP, BLUE, RED, tick, think, makeBattle, voyage, cast, launch, route, active, offers, rand } from '../src/engine.mjs';

function next(s,seconds) { s.think[BLUE] = s.tick + Math.round(seconds*STEP); }
function idle(s) {next(s,999);}
function tunnel(s) {
  const node = s.nodes[0];
  const target = s.nodes.find(n=>active(s,n));
  const port = s.nodes[node.links[0]];
  const dest = route(s,0,target.id,BLUE) ? target:port;
  launch(s,[0,...node.links],dest.id,100);
  next(s,5);
}
function captain(s,skill) {
  const clever=skill>=2;
  const aid=skill>0;
  const own = s.nodes.filter(n=>n.team===BLUE);
  const from = own.filter(n=>n.units>=3 && !active(s,n));
  const lights=s.nodes.filter(n=>active(s,n));
  const hostile=lights.filter(n=>n.team!==BLUE);
  const bases = s.nodes[0].links.map(x=>s.nodes[x]);
  const neutral=bases.filter(n=>n.team!==BLUE);
  const reach=n=>from.filter(f=>route(s,f.id,n.id,BLUE));
  const strength=n=>reach(n).reduce((sum,f)=>sum+f.units,0);
  const pulse=s.tick/STEP;
  if(aid) {
    if(pulse>=5) cast(s,0,0);
    for(const n of lights) {
      if(n.team===BLUE && s.ships.some(b=>b.team===RED && b.path.at(-1)===n.id && b.count>n.units*.55)) cast(s,1,n.id);
      if(n.team===RED && n.units>=7 && strength(n)>0) cast(s,2,n.id);
    }
  }
  let target;
  if(neutral.length && (own.length===1 || pulse<9 || (clever && neutral.some(n=>n.units<11)))) {
    target=neutral.sort((a,b)=>a.units-b.units)[0];
  } else {
    const candidates=hostile.filter(n=>strength(n)>0 && !s.ships.some(b=>b.team===BLUE&&b.path.at(-1)===n.id && b.count>n.units));
    target=candidates.sort((a,b)=>a.units-b.units)[0];
    if(!target && clever) {
      target=s.nodes.find(n=>n.kind!=='beacon' && n.kind!=='home' && n.team!==BLUE && n.units+3<strength(n));
    }
    if(!target) target=lights.filter(n=>strength(n)>0).sort((a,b)=>a.units-b.units)[0] || neutral[0];
  }
  if(target) {
    const m=reach(target).sort((a,b)=>b.units-a.units);
    if(clever) launch(s,m.map(n=>n.id),target.id,target.kind==='beacon'?90:65);
    else if(m.length) launch(s,[m[0].id],target.id,75);
  }
  next(s,(clever?2.5:3.8)+rand(s)*1.5);
}
function simple(s){captain(s,0);}
function regular(s){captain(s,1);}
function expert(s){captain(s,2);}
function fast(s){think(s,BLUE,4,1);}
// Single-source orders at realistic intervals, including attacks on side ports.
function flanker(s) {
  const sources=s.nodes.filter(n=>n.team===BLUE && n.units>=4 && !active(s,n));
  const supply=n=>sources.filter(m=>route(s,m.id,n.id,BLUE)).sort((a,b)=>b.units-a.units);
  const ports=s.nodes[0].links.map(i=>s.nodes[i]).filter(n=>n.team!==BLUE).sort((a,b)=>a.units-b.units);
  const lights=s.nodes.filter(n=>active(s,n)).sort((a,b)=>a.units-b.units);
  const ours=lights.filter(n=>n.team===BLUE);
  const opening=lights.find(n=>n.team!==BLUE && !n.guard && supply(n).length);
  const sec=s.tick/STEP;
  if(sec>=5) cast(s,0,0);
  if(ours.length && ours[0].units<13 && sec>10)cast(s,1,ours[0].id);
  if(opening && opening.units>7)cast(s,2,opening.id);
  let target;
  if(ports.length && (s.nodes.every(n=>n.id===0||n.team!==BLUE) || (sec>4 && sec<47 && ports[0].units<14)))target=ports[0];
  else if(opening)target=opening;
  else if(ours.length && ours[0].units<20)target=ours[0];
  else target=s.nodes.find(n=>n.team!==BLUE && !n.guard && n.kind!=='home' && supply(n)[0]?.units>n.units+4)||ours[0]||ports[0];
  if(target && supply(target).length)launch(s,[supply(target)[0].id],target.id,75);
  next(s,2.45+rand(s)*1.28);
}
const bots={idle,tunnel,simple,regular,flanker,expert,fast};
const size=Number(process.argv[2]||30);
const mode=Number(process.argv[3]??1);
for(const [name,player] of Object.entries(bots)){
  if(process.argv[4] && !process.argv[4].split(',').includes(name))continue;
  const wins=SEAS.map(()=>0), points=SEAS.map(()=>0), red=SEAS.map(()=>0), orders=SEAS.map(()=>0);
  let campaign=0, sweeps=0;
  for(let i=0;i<size;i++) {
    const run=voyage(i*339721+7,mode);
    for(let j=0;j<SEAS.length;j++){
      const s=makeBattle(run);
      let result;
      while(!s.winner) {
        if(s.tick>=s.think[BLUE]) player(s);
        result=tick(s);
        s.events.length=0;
      }
      run.log.push(result);
      if(j!==SEAS.length-1) run.relics.push(offers(run)[i%3]);
      wins[j]+=Number(result.won);
      points[j]+=result.blue;
      red[j]+=result.red;
      orders[j]+=result.orders;
    }
    const count=run.log.filter(r=>r.won).length;
    campaign+=Number(count>=3);
    sweeps+=Number(count===5);
  }
  const pct=n=>Math.round(100*n/size);
  const avg=n=>Math.round(n/size);
  console.log(name.padEnd(9), 'win%', wins.map(pct).join(' '), 'campaign%',pct(campaign),'sweep%',pct(sweeps), 'blue',points.map(avg).join(' '),'red',red.map(avg).join(' '),'orders',orders.map(avg).join(' '));
}

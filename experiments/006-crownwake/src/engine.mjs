// All battle rules run on fixed steps. Coordinates and wall time belong to the viewer.
export const BLUE = 1, RED = 2, STEP = 20, LENGTH = 105, RUSH = 25;
export const MODES = ['Breeze', 'Voyage', 'Tempest'];
export const SPELLS = [
  { name: 'Gale', cd: 26, text: 'Double sailing speed and boost shipbuilding by 50% for 8 seconds.' },
  { name: 'Shield', cd: 30, text: 'Protect one blue island from all attacks and storms for 6 seconds.' },
  { name: 'Storm', cd: 29, text: 'Remove up to 14 defenders from a red or neutral island. Send a fleet to claim it.' }
];
export const RELICS = [
  ['Winged sails', 'Your fleets sail 40% faster.'],
  ['Wayfinder', 'Fleets of 10+ gain 6 ships at their first friendly stop.'],
  ['Lost treasury', 'Start each battle with 24 extra ships at your castle.'],
  ['Privateers', 'Gain 7 ships on any red island you capture.'],
  ['Lightkeepers', 'Your lighthouses build 1 ship per second.'],
  ['Sands of time', 'All three powers recharge 28% sooner.'],
  ['Storm crystal', 'Storm removes 26 defenders and breaks shields.'],
  ['Shipwrights', 'Your ports build ships 45% faster.'],
  ['Pearl of tides', 'Gain 9 ships at home when red takes one of your islands.'],
  ['Provisions', 'Your castle builds 40% faster.'],
  ['Sea tonic', 'Each power you use adds 9 ships to your castle.'],
  ['Royal guard', 'Every lighthouse you capture gains a 4-second shield.']
];
export const SEAS = [
  {name:'Sunlit Strait', enemy:'Captain Vix', portrait:1, lights:1, ports:2,
    brief:'Hold the golden lighthouse to score.'},
  {name:'Twin Tides', enemy:'Captain Finn', portrait:2, lights:2, ports:2,
    brief:'Two towers score. Watch for treasure ports!'},
  {name:'Riptide Reach', enemy:'Captain Vix', portrait:1, lights:1, ports:3,
    brief:'Fleets sail 50% faster. Grab the outer ports!'},
  {name:'Moonlit Sound', enemy:'Captain Finn', portrait:2, lights:2, ports:2,
    brief:'The scoring light switches every 21 seconds.'},
  {name:'Crown Reef', enemy:'Admiral Ink', portrait:3, lights:3, ports:2,
    brief:'Three towers score. Fight for the flanks.'}
];
export const ISLANDS = {
  home:['Castle', 'Safe home waters. Builds 2 ships per second.'],
  village:['Port', 'Builds 1 ship per second.'],
  mill:['Windmill', 'Builds 1½ ships per second.'],
  fort:['Fort', 'Builds 1 ship per second. Capturing it grants 5 extra ships.'],
  beacon:['Lighthouse', 'Uses 1 ship per second to score. Keep it supplied!']
};

export function rand(state) {
  // Mulberry32, stored on the serializable run instead of in a closure.
  let x = state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
export function sample(state, list) {
  return list[Math.floor(rand(state) * list.length)];
}
export function voyage(seed, mode = 1, daily = '') {
  return {seed: seed >>> 0, mode, daily, log:[], relics:[], reroll:true};
}
export function offers(run, reroll = false) {
  const bag = {rng:(run.seed ^ (0x1e35a7bd * run.log.length)) >>> 0};
  const rest = RELICS.map((_,i)=>i).filter(i=>!run.relics.includes(i));
  const result = [];
  for (let i=0;i<(reroll ? 6 : 3);i++) result.push(rest.splice(Math.floor(rand(bag)*rest.length),1)[0]);
  return result.slice(-3);
}
export function rivalBonus(leg, mode) {
  return [
    [.70,.76,.60,.70,.89],
    [.93,1,.88,1.04,1.45],
    [1.14,1.18,1.19,1.35,1.71]
  ][mode][leg];
}
export function makeBattle(run) {
  const leg = run.log.length;
  const chart = SEAS[leg];
  const s = {
    leg, mode:run.mode, relics:run.relics.slice(),
    rng:(run.seed + (leg+1)*0x9e3779b9)>>>0, tick:0, score:[0,0,0],
    nodes:[], lanes:[], ships:[], nextId:1, gust:[0,0,0], cd:[null,[0,0,0],[0,0,0]],
    think:[0,0,0], first:0, stats:{orders:0,captured:0,clashes:0,powers:0},
    events:[], winner:0, prizes:[]
  };
  const island = (kind,x,y,hold,n=0) => {
    const id = s.nodes.length;
    s.nodes.push({id,kind,x,y,team:n,units:hold,built:0,guard:0,links:[]});
    return id;
  };
  const lane = (a,b)=>{
    s.nodes[a].links.push(b);
    s.nodes[b].links.push(a);
    s.lanes.push([a,b]);
  };
  const skew = sample(s,leg===0?[.47,.5,.53]:[.43,.5,.57]);
  const diagonal = leg > 0 && rand(s)<.45;
  island('home',0,skew,(leg===0?40:34)+(s.relics.includes(2)?24:0),BLUE);
  island('home',1,diagonal?1-skew:skew,34+[6,2,5,9,14][leg],RED);
  // Every voyage has one open channel and one fortified crossing. Which comes first varies.
  const fortFirst=rand({rng:run.seed^0x8d0a5bc3})<.5;
  s.crossing=leg===(fortFirst?1:3);
  const positions = chart.lights===1 ? [.5] : chart.lights===2 ? (s.crossing?[0,1]:[.12,.88]) : [0,.5,1];
  const hold = leg===0?8:sample(s,[10,12,14,16]);
  for(const y of positions) island('beacon',.5,y,hold);
  const options = leg===0 ? ['village','mill'] : sample(s,[
    ['village','mill','fort'],['fort','mill','village'],['mill','fort','village'],['mill','village','fort']
  ]);
  if(rand(s)<.5) [options[0],options[1]]=[options[1],options[0]];
  const ports = [[],[]];
  const variant = sample(s,[0,1,2]);
  const rows = chart.ports===3 ? [0,.5,1] : leg===4 || s.crossing ? [.17,.83] : [0,1];
  rows.forEach((y,j)=>{
    const kind = options[j];
    const x = chart.ports===3 ? (j===1?.25:.185) :
      (.255 + (variant===0 ? 0 : (j===variant-1 ? -.026 : .026)));
    const count = (kind==='mill'?9:kind==='fort'?10:5) + Math.floor(rand(s)*4);
    for(const side of [0,1]) {
      const id = island(kind,side?1-x:x,side&&diagonal?1-y:y,count);
      ports[side].push(id);
      lane(side,id);
    }
  });
  for(const p of ports) {
    p.sort((a,b)=>s.nodes[a].y-s.nodes[b].y);
    for(let j=0;j<p.length;j++) {
      if (j) lane(p[j-1], p[j]);
      if(chart.lights===1) lane(p[j],2);
      if(chart.lights===2) lane(p[j],2+j);
      if(chart.lights===3) {lane(p[j],2+j);lane(p[j],3+j);}
    }
  }
  if(s.crossing) {
    const fort=island('fort',.5,.5,sample(s,[9,12,14]));
    lane(2,fort);lane(3,fort);
    for(const pair of ports) for(const id of pair) lane(id,fort);
  } else if(chart.lights===1) {
    const pass=leg===2?sample(s,[0,1,2]):0;
    if(pass!==1) lane(ports[0][0],ports[1][0]);
    if(pass!==2) lane(ports[0].at(-1),ports[1].at(-1));
  } else {
    for(let j=1;j<chart.lights;j++) lane(1+j,2+j);
  }
  s.first = chart.lights===2 && rand(s)<.5 ? 1 : 0;
  // One cache per flank. Separate randomness keeps their timing independent of AI decisions.
  if(leg>0) {
    const bag={rng:s.rng^0xaf138fed};
    const side=rand(bag)<.5?1:0;
    const value=leg===4?24:16;
    s.prizes=[
      {id:sample(bag,ports[side]),at:sample(bag,[35,39,42])*STEP,value},
      {id:sample(bag,ports[1-side]),at:sample(bag,[71,76,84])*STEP,value}
    ];
  }
  s.think[RED]=Math.round((leg===0?3.6:1.3)*STEP);
  return s;
}

export function active(s,n) {
  return n.kind==='beacon' && (s.leg!==3 || n.id===2+((s.first+Math.floor(s.tick/(21*STEP)))%2));
}
export function treasure(s) {
  return s.prizes.find(p=>p.at>s.tick && p.at-s.tick<=STEP*15);
}
export function decided(s) {
  const seconds=LENGTH-Math.floor(s.tick/STEP);
  const lights=s.leg===3?1:SEAS[s.leg].lights;
  const outstanding=s.prizes.reduce((points,p)=>points+(p.at>s.tick?p.value:0),0);
  return Math.abs(s.score[BLUE]-s.score[RED])>(seconds+Math.min(seconds,RUSH))*lights+outstanding;
}
export function has(s,t,id) {return t===BLUE && s.relics.includes(id);}
export function rate(s,n) {
  const t=n.team;
  if(!t) return 0;
  const blockade = n.kind==='home' && n.links.every(i=>s.nodes[i].team===3-t);
  const base = n.kind==='beacon' ? (has(s,t,4)?1:0)
    : n.kind==='home' ? (has(s,t,9)?2.8:2)*(blockade?3:1)
    : (n.kind==='mill'?1.5:1)*(has(s,t,7)?1.45:1);
  return base*(t===RED?rivalBonus(s.leg,s.mode):1)*(s.gust[t]>0?1.5:1);
}
export function amount(n,fraction) {
  return n.units===0 ? 0 : Math.max(1,Math.floor(n.units*fraction/100));
}
export function route(s,from,to,team) {
  const start=s.nodes[from], end=s.nodes[to];
  if(!start || !end || start.team!==team || from===to ||
    (end.kind==='home' && end.team!==team)) return null;
  // Breadth-first search. Only friendly islands can be intermediate stops.
  const queue=[[from]], seen=new Set([from]);
  for (const path of queue) {
    for(const id of s.nodes[path.at(-1)].links) {
      if(seen.has(id)) continue;
      if(id===to) return [...path,id];
      if(s.nodes[id].team===team) {seen.add(id);queue.push([...path,id]);}
    }
  }
  return null;
}
export function orders(s,from,to,fraction,t=BLUE) {
  const plans=[];
  for(const id of new Set(from)) {
    const path = route(s,id,to,t);
    if(path && s.nodes[id].units>0) plans.push({path,count:amount(s.nodes[id],fraction)});
  }
  return plans;
}
function emit(s,type,data={}) {
  s.events.push({type,...data});
}
export function launch(s,from,to,fraction,t=BLUE) {
  if(s.winner || !(fraction>0 && fraction<=100)) return 0;
  let total=0;
  for(const {path,count} of orders(s,from,to,fraction,t)) {
    const start = s.nodes[path[0]];
    start.units-=count;
    total+=count;
    const ship={id:s.nextId++,team:t,path,i:0,p:0,count,born:s.tick};
    s.ships.push(ship);
    emit(s,'launch',{id:start.id,t,count});
  }
  if(total && t===BLUE) s.stats.orders++;
  return total;
}
export function cooldown(s,t,k) {
  return Math.round(SPELLS[k].cd*STEP*(has(s,t,5)?.72:1));
}
export function legal(s,t,k,id) {
  if(s.winner || s.cd[t][k]!==0) return false;
  const n=s.nodes[id];
  if(k===0) return true;
  if(!n || n.kind==='home') return false;
  if(k===1) return n.team===t && n.guard===0;
  return k===2 && n.team!==t && n.units>0 && (n.guard===0 || has(s,t,6));
}
export function cast(s,k,id,t=BLUE) {
  if(!legal(s,t,k,id)) return false;
  s.cd[t][k]=cooldown(s,t,k);
  if(t===BLUE) s.stats.powers++;
  if(has(s,t,10)) s.nodes[t-1].units+=9;
  const n=s.nodes[id];
  if(k===0) {
    s.gust[t]=STEP*8;
    emit(s,'gale',{t});
  } else if(k===1) {
    n.guard=STEP*6;
    emit(s,'shield',{id,t});
  } else {
    const count=Math.min(n.units,has(s,t,6)?26:14);
    n.guard=0;
    n.units-=count;
    emit(s,'storm',{id,t,count});
  }
  return true;
}
export function duration(s,ship) {
  const a=s.nodes[ship.path[ship.i]], b=s.nodes[ship.path[ship.i+1]];
  const d=Math.hypot((a.x-b.x)*2,a.y-b.y);
  return (.92+d*1.9)/(s.leg===2?1.5:1)/(has(s,ship.team,0)?1.4:1);
}
function arrive(s,ship) {
  const n=s.nodes[ship.path[++ship.i]];
  const {team:t}=ship;
  ship.p=0;
  if(ship.i<ship.path.length-1 && t===n.team) {
    if(ship.i===1 && ship.count>=10 && has(s,t,1)) {
      ship.count+=6;
      emit(s,'supply',{id:n.id,t,count:6});
    }
    return;
  }
  const {id,team:prior}=n;
  const count=ship.count;
  ship.count=0;
  if(t===prior) {
    n.units+=count;
    emit(s,'reinforce',{id,t,count});
  } else if(n.guard>0) {
    emit(s,'block',{id,t,count});
  } else if(count<=n.units) {
    n.units-=count;
    emit(s,'hit',{id,t,count});
  } else {
    if(prior && has(s,prior,8)) s.nodes[prior-1].units+=9;
    n.units=count-n.units+(n.kind==='fort'?5:0)+(prior && has(s,t,3)?7:0);
    n.team=t;
    n.built=0;
    if(n.kind==='beacon' && has(s,t,11)) n.guard=4*STEP;
    if(t===BLUE) s.stats.captured++;
    emit(s,'capture',{id,t,prior,count:n.units});
  }
}
function sail(s) {
  for(const ship of s.ships) {
    ship.p+=(s.gust[ship.team]>0?2:1)/(duration(s,ship)*STEP);
  }
  // An encounter on a shared lane is resolved before either ship can land.
  for(let i=0;i<s.ships.length;i++) {
    const a=s.ships[i];
    for(let j=i+1;j<s.ships.length && a.count>0;j++) {
      const b=s.ships[j];
      if(!b.count || a.team===b.team || a.p+b.p<1 ||
         a.path[a.i]!==b.path[b.i+1] || a.path[a.i+1]!==b.path[b.i]) continue;
      const lost=Math.min(a.count,b.count);
      a.count-=lost;
      b.count-=lost;
      s.stats.clashes++;
      emit(s,'clash',{from:a.path[a.i],to:a.path[a.i+1],p:a.p,lost});
    }
  }
  for(const ship of s.ships) if(ship.count && ship.p>=1) arrive(s,ship);
  s.ships=s.ships.filter(ship=>ship.count>0);
}
export function tally(s,t) {
  const owned=s.nodes.filter(n=>n.team===t);
  return {ports:owned.length-1,units:owned.reduce((a,n)=>a+n.units,0)+s.ships.reduce((a,b)=>a+(b.team===t?b.count:0),0)};
}
export function finish(s) {
  const a=tally(s,BLUE), b=tally(s,RED);
  const diff = s.score[BLUE]-s.score[RED] || a.ports-b.ports || a.units-b.units;
  s.winner=diff>=0 ? BLUE:RED;
  return {blue:s.score[BLUE],red:s.score[RED],won:s.winner===BLUE,...s.stats};
}
export function tick(s,ai=true) {
  if(s.winner) return;
  if(ai && s.tick>=s.think[RED]) think(s,RED);
  for(const t of [BLUE,RED]) {
    if(s.gust[t]) s.gust[t]--;
    for(let i=0;i<3;i++) if(s.cd[t][i]) s.cd[t][i]--;
  }
  for(const n of s.nodes) {
    if(n.guard) n.guard--;
    if(!n.team || n.units>=65) continue;
    n.built+=rate(s,n)/STEP;
    if(n.built>=.9999999) {n.units++;n.built=Math.max(0,n.built-1);}
  }
  sail(s);
  if((s.tick+1)%STEP===0) {
    for(const n of s.nodes) if(n.team && active(s,n)) {
      const points=s.tick >= (LENGTH-RUSH)*STEP?2:1;
      if(n.units>0) {
        n.units--;
        s.score[n.team]+=points;
        emit(s,'point',{id:n.id,t:n.team,points});
      } else if(!n.guard) {
        emit(s,'dark',{id:n.id,t:n.team});
        n.team=0;
        n.built=0;
      }
    }
  }
  s.tick++;
  for(const prize of s.prizes) {
    if(s.tick===prize.at-STEP*15) emit(s,'revealed',prize);
    if(s.tick===prize.at) {
      const t=s.nodes[prize.id].team;
      if(t) s.score[t]+=prize.value;
      emit(s,'treasure',{...prize,t});
    }
  }
  if(s.tick===45*STEP || s.tick===(LENGTH-RUSH)*STEP) {
    for(const t of [BLUE,RED]) s.nodes[t-1].units+=20;
    emit(s,s.tick===45*STEP?'reserves':'rush');
  }
  if(s.tick===LENGTH*STEP) return finish(s);
  if(s.leg===3 && s.tick%(21*STEP)===0) emit(s,'swap');
}

// Captains evaluate the same visible routes and defenders as the player.
// Stage controls reaction time, expansion priorities and access to powers.
export function think(s,t=RED,level=s.leg,difficulty=s.mode) {
  const enemy=3-t, seconds=s.tick/STEP, fox=SEAS[s.leg].portrait===1;
  const pace=[1.38,1,.78][difficulty];
  const delay=([4.3,3.45,3.25,3.26,2.3][level]+rand(s)*1.1)*pace;
  s.think[t]=s.tick+Math.round(delay*STEP);
  const brave=level>=3 || difficulty===2;
  const chest=treasure(s);
  const afloat=(n,team)=>s.ships.reduce((a,b)=>a+(b.team===team && b.path.at(-1)===n.id?b.count:0),0);
  const peril=n=>afloat(n,enemy)-afloat(n,t)-n.units;
  const mine=s.nodes.filter(n=>n.team===t);
  const home=s.nodes[t-1];
  const exposed=home.links.some(i=>s.nodes[i].team!==t);
  const lowSupply=mine.filter(n=>n.kind!=='home' && n.kind!=='beacon').length<SEAS[s.leg].ports;
  // Breeze introduces enemy powers late in the two middle battles.
  const canCast=difficulty===0 ? level===4 || (level>=2 && seconds>54)
    : level>=1 || seconds>54 || difficulty===2;
  const defense=mine.filter(n=>peril(n)>=-1 && afloat(n,enemy)>0 && legal(s,t,1,n.id));
  const defending=defense.find(n=>active(s,n)) || (brave && defense.find(n=>n.id===chest?.id || (lowSupply && home.links.includes(n.id))));
  if(canCast && defending && (level>=2 || rand(s)<.6)) cast(s,1,defending.id,t);
  const nextChange=21-seconds%21;
  const targets=[];
  for(const n of s.nodes) {
    if(n.kind==='home') continue;
    const beacon=n.kind==='beacon';
    const lit=active(s,n);
    const priority=s.leg===3 && nextChange<5 && seconds<84 && beacon ? !lit:lit;
    const attack=n.team!==t;
    const hostile=enemy===n.team;
    const local=home.links.includes(n.id);
    const inward=afloat(n,t);
    const away=afloat(n,enemy);
    const need=attack?n.units-inward+(hostile?away:0):away-inward-n.units;
    const canStorm=(level>=2 || difficulty===2 || seconds>68) && canCast && hostile && legal(s,t,2,n.id);
    if(attack && (need<0 || n.guard>STEP*3.5)) continue;
    if(!attack && need<0 && (!priority || n.units+inward>=27)) continue;
    const sources=[];
    let total=0;
    for(const m of mine) {
      if(m.id===n.id || m.units<3) continue;
      const path=route(s,m.id,n.id,t);
      if(!path) continue;
      const reserve=m.kind==='home'?0:active(s,m)?12:brave && home.links.includes(m.id) && seconds<75?5:2;
      const sendable=m.units-reserve;
      if(sendable<3) continue;
      sources.push({id:m.id,sendable,path});
      total+=sendable;
    }
    if(total<3) continue;
    let weight=priority?55:beacon?24:hostile?28:33;
    if(priority && seconds>68) weight+=27;
    if(attack) {
      if(hostile && !beacon && fox) weight+=level===0?10:5;
      if(local && exposed && seconds<72 && level>0)weight+=hostile?18:level===4?24:11;
      if(local && n.kind==='mill' && level>=2)weight+=5;
      if(level===4 && priority && hostile && seconds>35)weight+=8;
      if(level>1 && priority && n.units>12 && n.guard>0)weight-=18;
      if(!hostile && !beacon) weight+=13;
      if(n.kind==='mill') weight+=5;
      if(priority && !hostile && !fox) weight+=8;
      if(!hostile && away && away+n.units>total) weight-=10;
      if(need>=total+(canStorm?14:0)) weight-=45;
      weight-=Math.min(25,Math.max(0,need)*.6);
      if(need<6 && hostile) weight+=7;
    } else {
      weight=need>=0 && away ? (priority?76:local && level>=2?52:34) : priority ? 37-(n.units+inward)*.65:0;
      if(priority && n.units+inward<7 && level>=3)weight+=18;
      if(priority && seconds>70) weight+=16;
    }
    if(level===0 && priority && seconds>22) weight+=12;
    if(chest && chest.id===n.id && attack) weight+=26;
    weight+=rand(s)*(brave?8:19);
    targets.push({n,attack,need,sources,weight,canStorm,priority,total});
  }
  if(!targets.length) return;
  targets.sort((a,b)=>b.weight-a.weight);
  const best=targets[0];
  const {n,sources,need,canStorm,priority,total}=best;
  if(mine.length===1 && need>total+(canStorm?14:0) && total<48) return;
  let required=need;
  if(canStorm && need>=7 && (priority || need>total || seconds>30) && (level>2 || seconds>20)) {
    const before=n.units;
    cast(s,2,n.id,t);
    required-=before-n.units;
  } else if(level===4 && canCast && seconds>12) {
    const rival=s.nodes.filter(m=>m.team===enemy && active(s,m) && legal(s,t,2,m.id) && m.units>9)
      .sort((a,b)=>Math.abs(a.units-14)-Math.abs(b.units-14))[0];
    if(rival) cast(s,2,rival.id,t);
  }
  if(canCast && seconds>=6 && total>=12 && (priority || total>24) && rand(s)<.8)
    cast(s,0,0,t);
  sources.sort((a,b)=>b.sendable-a.sendable + (a.path.length-b.path.length)*(brave?9:3));
  let sent=0;
  const aim=priority ? (level===0?16:level===4?18:27) : 8;
  for(const m of sources) {
    const max=Math.floor(m.sendable*(level===0?.76:brave?.98:.9));
    const count=Math.min(max,Math.max(3,required+aim-sent));
    if(count>0) sent+=launch(s,[m.id],n.id,Math.ceil(100*count/s.nodes[m.id].units),t);
    if(sent>=required+aim || (level===0 && !brave)) break;
  }
}

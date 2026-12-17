import test from 'node:test';
import assert from 'node:assert/strict';
import {BLUE,RED,STEP,LENGTH,RUSH,SEAS,RELICS,voyage,offers,makeBattle,launch,orders,active,route,cast,legal,rate,think,decided,treasure,tick,duration,amount} from '../src/engine.mjs';

function board(leg=0,seed=71,relics=[],mode=1) {
  const run=voyage(seed,mode);
  run.log.length=leg;
  run.relics.push(...relics);
  return makeBattle(run);
}
function step(s,seconds) {
  let result;
  for(let i=0;i<seconds*STEP;i++) result=tick(s,false);
  return result;
}
function own(s,id,team,units) {
  Object.assign(s.nodes[id],{team,units});
}
test('every random chart is connected and deterministic with distinct upgrade choices',()=>{
  for(let seed=0;seed<120;seed++){
    const r=voyage(seed*85431);
    const crossings=[];
    for(let leg=0;leg<5;leg++){
      const s=makeBattle(r);
      if(s.crossing)crossings.push(leg);
      assert.deepEqual(s,makeBattle(JSON.parse(JSON.stringify(r))));
      assert.equal(new Set(s.lanes.map(([a,b])=>[a,b].sort().join(','))).size,s.lanes.length);
      assert.equal(s.nodes.filter(n=>n.kind==='beacon').length,SEAS[leg].lights);
      const reached=new Set([0]);
      for(const i of reached)for(const id of s.nodes[i].links) {
        assert.ok(s.nodes[id].links.includes(i));
        reached.add(id);
      }
      assert.equal(reached.size,s.nodes.length);
      r.log.push({won:true});
      const choices=[...offers(r),...offers(r,true)];
      assert.equal(new Set(choices).size,6);
      assert.ok(choices.every(i=>!r.relics.includes(i) && RELICS[i]));
      r.relics.push(choices[seed%6]);
    }
    assert.equal(crossings.length,1);
    assert.ok([1,3].includes(crossings[0]));
  }
});
test('the default two-drag opening always captures and feeds the first light',()=>{
  for(let seed=0;seed<180;seed++){
    const s=board(0,seed);
    const port=s.nodes[0].links.map(i=>s.nodes[i]).sort((a,b)=>a.units-b.units)[0];
    assert.equal(launch(s,[0],port.id,75),30);
    while(s.ships.length) tick(s,false);
    assert.equal(port.team,BLUE);
    const sent=launch(s,[port.id],2,75);
    assert.ok(sent>s.nodes[2].units);
    while(s.ships.length) tick(s,false);
    assert.equal(s.nodes[2].team,BLUE);
    assert.ok(s.nodes[2].units>=6);
    step(s,3);
    assert.ok(s.score[BLUE]>=3);
  }
});
test('inaccessible and hostile homes reject orders and never take resources',()=>{
  const s=board();
  const snapshot=structuredClone(s);
  for(const i of [-1,0,1,2,4,100]) assert.equal(launch(s,[0],i,100),0);
  assert.equal(launch(s,[0],3,0),0);assert.equal(launch(s,[0],3,120),0);
  assert.equal(cast(s,2,1),false);
  assert.deepEqual(s,snapshot);
});
test('rallies deduplicate stops, route through friends and conserve ships',()=>{
  const s=board();
  own(s,3,BLUE,15);
  assert.deepEqual(route(s,0,2,BLUE),[0,3,2]);
  assert.equal(orders(s,[0,0,3],2,75).length,2);
  assert.equal(launch(s,[0,0,3],2,75),41);
  assert.equal(s.nodes[0].units,10);
  assert.equal(s.nodes[3].units,4);
  assert.equal(s.stats.orders,1);
  assert.equal(amount({units:1},50),1);
  assert.equal(amount({units:0},75),0);
});
test('a captured waypoint stops a reinforcement convoy',()=>{
  const s=board();
  own(s,3,BLUE,10);
  launch(s,[0],2,100);own(s,3,RED,1);
  step(s,3);
  assert.equal(s.ships.length,0);assert.equal(s.nodes[3].team,BLUE);
  assert.equal(s.nodes[2].team,0);
});
test('opposed fleets fight once at sea and the survivor carries only the difference',()=>{
  const s=board();
  own(s,3,BLUE,16);own(s,4,RED,10);
  launch(s,[3],4,100);launch(s,[4],3,100,RED);
  step(s,1.75);
  assert.equal(s.stats.clashes,1);assert.equal(s.ships.length,1);
  assert.equal(s.ships[0].count,6);assert.equal(s.ships[0].team,BLUE);
});
test('power targeting, cooldowns and protection work on both sides',()=>{
  const s=board();
  own(s,2,BLUE,15);own(s,4,RED,28);
  assert.equal(cast(s,1,2),true);
  assert.equal(cast(s,1,2),false);
  assert.equal(legal(s,RED,2,2),false);
  assert.equal(cast(s,2,4),true);assert.equal(s.nodes[4].units,14);
  launch(s,[4],2,100,RED);step(s,3);
  assert.equal(s.nodes[2].units,12);
  assert.equal(s.score[BLUE],3);
  assert.ok(s.events.some(e=>e.type==='block'));
  step(s,3);assert.equal(s.nodes[2].guard,0);
  assert.equal(cast(s,2,2,RED),true);assert.equal(s.nodes[2].units,0);
  step(s,1);assert.equal(s.nodes[2].team,0);
  step(s,23);assert.equal(s.cd[BLUE][1],0);
});
test('boosts, ship production, shield penetration, cooldown discounts and route rewards',()=>{
  const s=board(0,4,[0,1,2,4,5,6,7,9,10]);
  assert.equal(s.nodes[0].units,64);
  own(s,3,BLUE,12);own(s,2,BLUE,6);own(s,4,RED,34);
  assert.equal(rate(s,s.nodes[0]),2.8);assert.equal(rate(s,s.nodes[2]),1);
  assert.equal(rate(s,s.nodes[3]),(s.nodes[3].kind==='mill'?1.5:1)*1.45);
  cast(s,1,4,RED);assert.ok(s.nodes[4].guard);
  assert.equal(cast(s,2,4),true);
  assert.equal(s.nodes[4].guard,0);assert.equal(s.nodes[4].units,8);
  assert.equal(s.nodes[0].units,73);
  assert.equal(s.cd[BLUE][2],Math.round(29*STEP*.72));
  const base=board(0,4);
  launch(base,[0],3,100);
  const sent=launch(s,[0],2,50);
  assert.ok(duration(s,s.ships[0])<duration(base,base.ships[0]));
  const speed=rate(s,s.nodes[0]);
  cast(s,0,0);assert.equal(rate(s,s.nodes[0]),speed*1.5);
  while(s.ships[0].i===0) tick(s,false);
  assert.equal(s.ships[0].count,sent+6);
  step(s,9);assert.equal(s.gust[BLUE],0);
});
test('capture relics grant privateers, home reserves and a free lighthouse guard',()=>{
  const s=board(0,71,[3,8,11]);
  own(s,3,BLUE,22);own(s,4,RED,9);own(s,6,RED,36);
  launch(s,[3],4,100);
  s.ships[0].p=.999;
  tick(s,false);
  assert.equal(s.nodes[4].units,22-9+7);
  launch(s,[6],4,100,RED);
  s.ships[0].p=.999;
  tick(s,false);
  assert.equal(s.nodes[4].team,RED);
  assert.equal(s.nodes[0].units,40+9);
  own(s,3,BLUE,20);
  launch(s,[3],2,100);
  s.ships[0].p=.999;
  tick(s,false);
  assert.equal(s.nodes[2].guard,STEP*4);
  assert.equal(s.nodes[2].units,12);
  assert.equal(legal(s,RED,2,2),false);
});
test('Breeze gives the player time to learn each map before the middle captains use powers',()=>{
  for(const leg of [0,1,2,3]){
    let observed=0;
    for(const seed of [3,48,127,905,2090]) {
      const s=board(leg,seed,[],0);
      for(let i=0;i<STEP*LENGTH;i++) {
        tick(s);
        for(const e of s.events) if(e.t===RED && ['gale','storm','shield'].includes(e.type)) {
          assert.ok(leg>=2 && s.tick>54*STEP);
          observed++;
        }
        s.events.length=0;
      }
    }
    if(leg>=2)assert.ok(observed>0);
  }
});
test('tied scores reward island control, then ships including those still at sea',()=>{
  const s=board();
  s.tick=STEP*LENGTH-1;
  own(s,3,BLUE,1);own(s,1,RED,100);
  assert.equal(tick(s,false).won,true);
  const f=board();
  f.tick=STEP*LENGTH-1;
  own(f,0,BLUE,42);
  launch(f,[0],3,100);
  assert.equal(tick(f,false).won,true);
  assert.equal(f.nodes[0].units,0);
  assert.equal(f.ships[0].count,42);
  assert.equal(launch(f,[1],4,100,RED),0);
  assert.equal(cast(f,0,0),false);
});
test('the light switches, consumes ships, and pays exactly double in the rush',()=>{
  const s=board(3);
  s.nodes[2].units=s.nodes[3].units=180;
  s.nodes[2].team=s.nodes[3].team=BLUE;
  const first=s.nodes.find(n=>active(s,n));
  step(s,21);
  assert.ok(!active(s,first));
  assert.equal(first.units,159);
  assert.equal(s.score[BLUE],21);
  step(s,LENGTH-RUSH-21);
  assert.equal(s.score[BLUE],LENGTH-RUSH);
  const result=step(s,RUSH);
  assert.equal(s.score[BLUE],LENGTH+RUSH);
  assert.ok(result.won);assert.equal(s.tick,LENGTH*STEP);
});
test('each cache scores once, for the owner at expiry',()=>{
  for(let leg=1;leg<5;leg++){
    const s=board(leg);
    const p=s.prizes[0];
    s.tick=p.at-STEP*15-1;assert.equal(treasure(s),undefined);
    tick(s,false);assert.equal(treasure(s),p);
    step(s,14);
    own(s,p.id,RED,4);step(s,1);
    assert.equal(s.score[RED],p.value);
    step(s,2);assert.equal(s.score[RED],p.value);
  }
});
test('finish cannot ignore remaining light, pending treasures or a possible tie',()=>{
  for(let leg=0;leg<5;leg++) {
    const s=board(leg);
    for(const t of [0,1,39,63,78,80,91,104]){
      s.tick=t*STEP;
      const payout=(LENGTH-t+Math.min(RUSH,LENGTH-t))*s.nodes.filter(n=>active(s,n)).length+s.prizes.filter(p=>p.at>s.tick).reduce((a,p)=>a+p.value,0);
      s.score[BLUE]=payout;assert.equal(decided(s),false);
      s.score[BLUE]++;assert.ok(decided(s));
    }
  }
});
test('full voyages across all difficulties serialize, resume and finish in 525 combat seconds',()=>{
  for(const mode of [0,1,2]) {
    const run=voyage(8321,mode);
    let seconds=0;
    for(let leg=0;leg<5;leg++) {
      let s=makeBattle(run);
      let result;
      const finishSides=new Set();
      while(!s.winner) {
        if(s.tick===769) s=JSON.parse(JSON.stringify(s));
        if(s.tick>=s.think[BLUE])think(s,BLUE,2,1);
        result=tick(s);
        s.events.length=0;
        if(decided(s))finishSides.add(s.score[BLUE]>s.score[RED]?BLUE:RED);
        for(const n of s.nodes)assert.ok(Number.isInteger(n.units) && n.units>=0);
        for(const b of s.ships)assert.ok(b.count>0 && b.p>=0 && b.p<1 && b.path[b.i+1]!=null);
      }
      assert.deepEqual([...finishSides],[s.winner]);
      assert.equal(s.nodes[0].team,BLUE);assert.equal(s.nodes[1].team,RED);
      assert.ok(result.orders>0);
      seconds+=s.tick/STEP;run.log.push(result);
      if(leg<4)run.relics.push(offers(run)[0]);
    }
    assert.equal(seconds,525);
  }
});

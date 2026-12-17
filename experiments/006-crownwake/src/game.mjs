import { BLUE, RED, STEP, LENGTH, RUSH, MODES, SPELLS, RELICS, SEAS, ISLANDS, voyage, offers, makeBattle, active, rate, amount, route, orders, launch, cooldown, legal, cast, tick, treasure, decided } from './engine.mjs';
import { Orchestra } from './audio.mjs';
import { Board, shipsLabel } from './drawing.mjs';
const $=id=>document.getElementById(id);
const root=$('game'), field=$('field'), modal=$('modal');
const iconData={
  undo:'<path d="M9.3 4 3 10l6.3 6M4.6 10H13c5.1 0 8 3.1 8 8v1" stroke="currentColor" stroke-width="2.9" stroke-linejoin="round" stroke-linecap="round" fill="none"/>',
  help:'<path d="M9.79 8.64a2.35 2.35 0 0 1 4.69.2c0 1.21-.81 1.77-1.97 2.53-1.44.94-2.02 2.02-1.95 3.68h2.92c-.05-.84.34-1.25 1.47-1.94 1.52-.93 2.64-2.16 2.64-4.31 0-2.99-2.25-5.06-5.47-5.06-3.23 0-5.33 1.91-5.56 4.9zM12 16.47a1.91 1.91 0 1 0 0 3.82 1.91 1.91 0 0 0 0-3.82Z"/>',
  speaker:'<path d="M3 8h4l5-4a.72.72 0 0 1 1.2.53v14.94A.72.72 0 0 1 12 20l-5-4H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><path d="M16 8a5.6 5.6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" stroke="currentColor" stroke-width="2.3" fill="none" stroke-linecap="round"/>',
  mute:'<path d="M3 8h4l5-4a.72.72 0 0 1 1.2.53v14.94A.72.72 0 0 1 12 20l-5-4H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><path d="m16.7 9 5.4 6m0-6-5.4 6" stroke="currentColor" stroke-width="2.3" fill="none" stroke-linecap="round"/>',
  pause:'<rect x="4" y="3" width="6" height="18" rx="1.5"/><rect x="14" y="3" width="6" height="18" rx="1.5"/>',
  play:'<path d="M5 3.7v16.6c0 1.2 1.18 1.72 2.14 1.15l14-8.24c1.02-.57 1.02-1.8 0-2.42l-14-8.24C6.28 2 5 2.57 5 3.7Z"/>',
  close:'<path d="m5 5 14 14M19 5 5 19" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" fill="none"/>',
  log:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2V5Zm6 1v10m8-8v10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  music:'<path d="M10 4v13.4a3.6 3 0 1 1-2-2.7V5l13-2v12.3a3.6 3 0 1 1-2-2.7V8l-9 1.4Z"/>',
  next:'<path d="M4 12h15m-6-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>'
};
const svg=name=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+iconData[name]+'</svg>';
function art(type,index) {
  const columns=type==='relic'?4:type==='face'?2:3;
  const rows=type==='relic'?3:2;
  return '<i aria-hidden="true" class="sprite '+type+'" style="--x:'+(index%columns)*100/(columns-1)+'%;--y:'+Math.floor(index/columns)*100/(rows-1)+'%"></i>';
}
const images={};
for(const [key,uri] of Object.entries(media)) {
  const im=images[key]=new Image();
  root.style.setProperty('--'+key,'url("'+uri+'")');
  im.src=uri;
}
const board=new Board(root,images);
const audio=new Orchestra();
const embedded=root.hasAttribute('data-embedded');
const keyBase='crownwake-3'+(embedded?'-card':'');
const storage={
  read(k) {try{return JSON.parse(localStorage.getItem(keyBase+k));}catch{return null;}},
  write(k,v) {try{localStorage.setItem(keyBase+k,JSON.stringify(v));return true;}catch{return false;}}
};
const settings=storage.read('prefs')||{};
audio.enabled=settings.sound!==false;
audio.music=settings.music!==false;
const logbook=storage.read('records')||{};
const seed=()=>{const num=new Uint32Array(1);crypto.getRandomValues(num);return num[0];};
let run,battle,phase,page='',backPage='',lastFocus;
let fraction=[50,75,100].includes(settings.fraction)?settings.fraction:75;
let selected=-1,power=null,rerolled=false,mode=1;
let now=0,lastStamp=0,accum=0,effectTime=0,dirty=true,lastDraw=0;
let notice=null,lastSave=-1,lastHint='',lastMessage='',lastScore='';
let historyStack=[];
const pointers=new Map();
const powers=$('powers');
const powerButtons=[];
const idle=()=>phase==='ready';
const playing=()=>phase==='live' && !page && !document.hidden;
const chart=()=>SEAS[battle.leg];
const countWins=()=>run.log.filter(r=>r.won).length;
const total=()=>run.log.reduce((a,b)=>a+b.blue,0);
function persistPrefs() {
  storage.write('prefs',{fraction,sound:audio.enabled,music:audio.music});
}
function save() {
  if(!run || !battle) return;
  lastSave=battle.tick;
  storage.write('save',{run,battle:{...battle,events:[]},phase,rerolled,historyStack});
}
function playSound(name) {audio.wake();audio.sound(name);}
function setSound() {
  $('sound').innerHTML=svg(audio.enabled?'speaker':'mute');
  $('sound').setAttribute('aria-label',audio.enabled?'Mute sound':'Turn sound on');
  $('sound').setAttribute('aria-pressed',String(audio.enabled));
  persistPrefs();
}
function selectFraction(v) {
  fraction=v;
  for(const b of $('fractions').children) b.setAttribute('aria-pressed',String(Number(b.dataset.size)===v));
  persistPrefs();dirty=true;
}
function nextChart() {
  battle=makeBattle(run);
  historyStack=[];
  phase='ready';
  rerolled=false;
  installBoard();
  save();
}
function installBoard() {
  cancelAll();
  notice=null;lastScore='';lastHint='';lastMessage='';
  $('chapter').innerHTML='<span>Sea '+(battle.leg+1)+' / 5</span><i></i><span class="place">'+chart().name+'</span>';
  const foe=$('foe');
  foe.style.setProperty('--x',chart().portrait%2*100+'%');
  foe.style.setProperty('--y',Math.floor(chart().portrait/2)*100+'%');
  board.reset(battle);
  accum=0;
  dirty=true;
  hud();
}
function begin(seedNum,level,daily='') {
  run=voyage(seedNum,level,daily);
  mode=level;
  hidePage();
  nextChart();
}
function restore() {
  const state=storage.read('save');
  if(state && state.battle && state.run && state.battle.nodes && state.battle.prizes && SEAS[state.battle.leg]) {
    try {
      ({run,battle,phase,rerolled}=state);
      historyStack=state.historyStack||[];
      mode=run.mode;
      installBoard();
      if(phase==='draft' || phase==='end') openPage(phase);
      else if(phase==='live' || phase==='plan') openPage('pause');
      return;
    } catch {hidePage();}
  }
  begin(seed(),1);
}
function say(title,detail='',length=3.3) {
  notice={title,detail,until:now+length};dirty=true;
}
function rememberOrder() {
  if(phase!=='plan') return;
  historyStack.push(structuredClone(battle));
  if(historyStack.length>15) historyStack.shift();
}
function undoOrder() {
  if(phase!=='plan' || historyStack.length===0) return;
  battle=historyStack.pop();installBoard();save();playSound('tap');
}
function clearAim() {
  selected=-1;
  power=null;
  for(const b of powerButtons) {
    b.classList.remove('selected');
    b.setAttribute('aria-pressed','false');
  }
  dirty=true;
}
function cancelAll() {
  pointers.clear();
  clearAim();
}
function aimPower(k) {
  if(page) return;
  if(battle.cd[BLUE][k]>0) {
    const wait=Math.ceil(battle.cd[BLUE][k]/STEP);
    say(SPELLS[k].name+' recharges in '+wait+'s',SPELLS[k].text);
    return;
  }
  if(k===0) {usePower(k,-1);return;}
  const old=power;
  clearAim();
  if(k===old) {notice=null;return;}
  if(!battle.nodes.some(n=>legal(battle,BLUE,k,n.id))) {
    say(k===1?'Claim a port first':'No targets for Storm',k===1?'Your castle is already safe.':'Look for an unshielded island with defenders.');
    playSound('bad');return;
  }
  power=k;
  powerButtons[k].classList.add('selected');
  powerButtons[k].setAttribute('aria-pressed','true');
  notice=null;
  playSound('pick');
}
function usePower(k,id) {
  if(legal(battle,BLUE,k,id)) rememberOrder();
  if(cast(battle,k,id)) {
    startTime();
    clearAim();
    if(k===0) say('Gale! Double sailing speed','Your shipyards work 50% faster for 8s.',2.6);
    if(k===1) say('Shield raised','No attacks can land here for 6s.',2.3);
    if(k===2) say('Storm has struck','Send ships to finish the capture.',2.1);
    drain();
    save();
    return true;
  }
  playSound('bad');
  if(id>=0 && battle.nodes[id].kind==='home') say('Castles are safe','Choose a port or a lighthouse instead.');
  else if(id>=0 && battle.nodes[id].guard) say('Already shielded','Wait for the shield to fade.');
  else say(k===1?'Choose a blue port or lighthouse':'Choose a red or neutral island','Tap the power again to cancel.');
  return false;
}
function startTime() {
  if(phase==='ready') {
    phase='live';accum=0;
  }
  dirty=true;
}
function dispatch(from,to) {
  if(page) return;
  const s=battle;
  if(phase==='plan' && orders(s,from,to,fraction).length) rememberOrder();
  const count=launch(s,from,to,fraction);
  clearAim();
  if(!count) {
    if(to<0 || (from.length===1 && to===from[0])) return;
    const n=s.nodes[to];
    if(n.kind==='home' && n.team===RED) say('The red castle is safe','Win by holding the golden lighthouses.');
    else if(!from.some(i=>s.nodes[i].team===BLUE && s.nodes[i].units)) say('No ships ready','Try another blue island or wait for new ships.');
    else say('Take a port on the way','Your route can only cross blue islands.');
    playSound('bad');return;
  }
  notice=null;
  startTime();
  if(from.length>1) say(shipsLabel(count)+' under way','Fleets travel together along blue routes.',1.45);
  drain();
  save();
}
function describe(id) {
  const n=battle.nodes[id];
  const owner=['Neutral','Blue','Red'][n.team];
  const [label,body]=ISLANDS[n.kind];
  const r=rate(battle,n);
  let desc=body;
  if(n.kind==='beacon' && !active(battle,n))
    desc=battle.tick<84*STEP?'Dark for now. This tower lights up next.':'Dark until the bell. Hold the other tower.';
  else if(n.team && n.kind!=='beacon') {
    desc=(n.kind==='home'?'Safe from attack. ':'')+'Builds '+shipsLabel(Number(r.toFixed(2)))+' per second.';
    if(n.kind==='fort') desc+=' Capture for +5.';
    if(n.units>=65) desc='Shipyard full. Send ships to build more.';
  }
  say(owner+' '+label.toLowerCase()+' · '+shipsLabel(n.units),desc,3.5);
}
function tapIsland(id) {
  if(page) return;
  if(id<0) {clearAim();notice=null;return;}
  if(power!=null) {usePower(power,id);return;}
  const n=battle.nodes[id];
  if(selected===id) {clearAim();describe(id);return;}
  if(selected>=0) {dispatch([selected],id);return;}
  if(n.team!==BLUE || n.units===0) {
    describe(id);playSound('tap');return;
  }
  selected=id;
  notice=null;
  dirty=true;
  playSound('pick');
}
function localPoint(e) {
  const b=field.getBoundingClientRect();
  return {x:e.clientX-b.left,y:e.clientY-b.top};
}
function down(e,spell=null) {
  if(page || e.button>0 || pointers.has(e.pointerId)) return;
  e.preventDefault();
  audio.wake();
  const {x,y}=localPoint(e);
  const id=spell==null ? board.hit(x,y,1.04) : -1;
  const n=battle.nodes[id];
  const arm=spell??power;
  const from=arm==null && n && n.team===BLUE ? [id]:[];
  const g={x,y,x0:x,y0:y,id,from,moved:false,hover:id,power:arm,spell};
  pointers.set(e.pointerId,g);
  try {e.currentTarget.setPointerCapture(e.pointerId);} catch {}
  if(from.length && !power) dirty=true;
}
function move(e) {
  const g=pointers.get(e.pointerId);
  if(!g) return;
  const {x,y}=localPoint(e);
  g.x=x;g.y=y;
  if(!g.moved && Math.hypot(x-g.x0,y-g.y0)<7) return;
  if(!g.moved) {
    if(g.from.length) {selected=-1;audio.sound('pick');}
    if(g.spell!=null && g.spell>0 && battle.cd[BLUE][g.spell]===0) {
      clearAim();power=g.spell;powerButtons[g.spell].classList.add('selected');
    }
    g.moved=true;notice=null;
  }
  g.hover=board.hit(x,y,1.16);
  const cross=board.hit(x,y,.72);
  if(g.from.length && cross>=0 && !g.from.includes(cross) && battle.nodes[cross].team===BLUE
    && battle.nodes[cross].units>0) {
    g.from.push(cross);
    audio.sound('pick');
  }
  dirty=true;
}
function up(e) {
  const g=pointers.get(e.pointerId);
  if(!g) return;
  if(e.pointerType==='touch') audio.wake();
  move(e);
  pointers.delete(e.pointerId);
  dirty=true;
  if(page) return;
  if(g.spell!=null && (!g.moved || g.spell===0)) {
    if(!g.moved || g.spell===0 && board.hit(g.x,g.y)>=0) aimPower(g.spell);
    return;
  }
  const id=g.moved?board.hit(g.x,g.y,1.17):g.id;
  if(g.power!=null) {
    if(id<0) {clearAim();notice=null;}
    else if(battle.cd[BLUE][g.power]===0) usePower(g.power,id);
    else clearAim();
    return;
  }
  if(!g.moved) tapIsland(id);
  else if(g.from.length) dispatch(g.from,id);
  else if(id===g.id) tapIsland(id);
  else clearAim();
}
function cancelPointer(e) {
  const g=pointers.get(e.pointerId);
  if(g && g.spell!=null) clearAim();
  pointers.delete(e.pointerId);dirty=true;
}
function bindPointer(el,k=null) {
  el.addEventListener('pointerdown',evt=>down(evt,k));
  el.addEventListener('pointermove',move);
  el.addEventListener('pointerup',up);
  el.addEventListener('pointercancel',cancelPointer);
  el.addEventListener('lostpointercapture',cancelPointer);
}
function gestures() {
  const drags=[], groups=new Map();
  for(const g of pointers.values()) {
    if(!g.from.length && g.power==null) continue;
    if(g.power==null && g.moved && g.hover>=0) {
      const other=groups.get(g.hover);
      if(other) {
        other.from=[...new Set([...other.from,...g.from])];
        other.x=board.spots[g.hover].x;
        other.y=board.spots[g.hover].y;
      } else {
        const merged={...g};
        groups.set(g.hover,merged);
        drags.push(merged);
      }
    } else drags.push(g);
  }
  return drags;
}
function playInput() {
  const drags=gestures();
  const chosen=new Set(drags.flatMap(g=>g.moved?g.from.filter(id=>id!==g.hover || id===g.id):g.from));
  if(selected>=0) chosen.add(selected);
  const start=battle.nodes[0];
  const tutorial=idle() && !chosen.size && power==null ?
    [...start.links].sort((a,b)=>battle.nodes[a].units-battle.nodes[b].units)[0]:-1;
  return {chosen,drags,power,tutorial,fraction,planning:phase==='plan'};
}
function advice() {
  const s=battle;
  const aim=gestures().find(p=>p.moved && p.from.length);
  if(aim) {
    const plans=orders(s,aim.from,aim.hover,fraction);
    const n=s.nodes[aim.hover];
    if(plans.length) {
      const count=plans.reduce((sum,o)=>sum+o.count,0);
      const attack=n.team!==BLUE;
      const result=count>n.units?'Enough to capture now.':'Send more than '+n.units+' to capture.';
      return [(attack?'Attack':'Reinforce')+' with <b>'+shipsLabel(count)+'</b>',n.guard && attack?'Shield up for '+Math.ceil(n.guard/STEP)+'s.':attack?result:'Release to send your fleet.'];
    }
    if(n && !aim.from.includes(n.id)) return ['No open route','Claim a connected port first.'];
    return ['Sweep over blue ports to combine','Release on an island to send.'];
  }
  if(notice && now<notice.until) return [notice.title,notice.detail];
  if(power===1) return ['Shield a <b>blue</b> island','Tap a port or lighthouse to protect it for 6s.'];
  if(power===2) return ['Strike a red or neutral island','Storm clears up to '+(s.relics.includes(6)?26:14)+' ships. Tap a target.'];
  if(selected>=0) {
    const n=s.nodes[selected];
    return ['Tap a destination for <b>'+shipsLabel(amount(n,fraction))+'</b>','You can sail through any blue port.'];
  }
  if(phase==='plan') return ['Time stopped · Tap <b>▶</b> to sail','Plot moves. The arrow undoes orders.'];
  if(idle()) {
    if(s.leg===0) return ['Drag from your <b>blue castle</b> to a port','Hold the golden lighthouse to score.'];
    return ['<b>'+chart().name+'</b> · Drag to sail',chart().brief];
  }
  const blue=s.nodes.filter(n=>n.team===BLUE);
  const owned=blue.filter(n=>active(s,n));
  const incoming=s.ships.filter(b=>b.team===BLUE);
  if(decided(s)) return [s.score[BLUE]>s.score[RED]?'<b>Victory secured!</b>':'The rival has won this sea','Tap the clock to finish, or keep scoring.'];
  const cache=treasure(s);
  if(cache) return ['Treasure in <b>'+Math.ceil((cache.at-s.tick)/STEP)+'s</b> · +'+cache.value+' light','Hold the marked port when the chest opens.'];
  if(s.leg===3 && s.tick<84*STEP) return ['Light switches in <b>'+Math.ceil(21-(s.tick/STEP)%21)+'s</b>','Only the glowing lighthouse scores.'];
  if(blue.length===1 && !incoming.length) return ['Send ships down a dotted route','A blockaded castle builds three times as fast.'];
  if(blue.length===1 && incoming.length) return ['More ships win the island','Numbers show the ships on each side.'];
  if(owned.some(n=>n.units<=5 && !incoming.some(b=>b.path.at(-1)===n.id)))
    return ['<b>Resupply the lighthouse!</b>','Drag from a blue port to keep the light on.'];
  if(owned.length && (s.leg===0 && s.tick<25*STEP))
    return ['Keep the light burning','Each point costs a ship. Send reinforcements.'];
  if(!owned.length && blue.length>1 && s.tick<26*STEP)
    return ['Now take the <b>golden lighthouse</b>','Send more ships than its defenders.'];
  if(s.tick>=(LENGTH-RUSH)*STEP)
    return ['<b>Double points</b> until the bell','Hold the light and keep it supplied.'];
  if(s.leg===0 && s.stats.powers===0 && s.tick>=24*STEP && s.tick<45*STEP)
    return ['Try your powers','Gale speeds up ships. Drag Shield or Storm to an island.'];
  const index=Math.floor(s.tick/(STEP*8))%5;
  return [
    ['Control the golden light','One ship fuels one second of scoring.'],
    ['Sweep across blue islands','Gather several fleets in one drag.'],
    ['Capture windmills for more ships','They build 50% faster than villages.'],
    ['Watch the crossing fleets','Rival ships cancel each other at sea.'],
    ['Hold the light to score','The final 25 seconds are worth double.']
  ][index];
}
function hud() {
  const s=battle;
  const secs=LENGTH-Math.floor(s.tick/STEP);
  const score=secs+' '+s.score.join(' ');
  if(lastScore!==score) {
    $('clock').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
    $('clock').style.color=secs<=10?'#ffb092':'';
    $('blueScore').textContent=s.score[BLUE];
    $('redScore').textContent=s.score[RED];
    $('blueScore').classList.toggle('hundreds',s.score[BLUE]>99);
    $('redScore').classList.toggle('hundreds',s.score[RED]>99);
    lastScore=score;
  }
  const locked=phase==='live' && decided(s);
  $('clockFace').disabled=!locked;
  $('clockFace').setAttribute('aria-label',locked?'Finish decided battle':'Battle clock · '+secs+' seconds');
  $('bonus').hidden=secs>RUSH && !locked;
  $('bonus').textContent=locked?'FINISH  »':'2× LIGHT';
  $('resumeBar').hidden=phase!=='plan';
  $('pause').hidden=phase==='plan';
  $('undo').hidden=phase!=='plan';
  $('undo').disabled=!historyStack.length;
  root.classList.toggle('planning',phase==='plan');
  for(let k=0;k<3;k++) {
    const b=powerButtons[k],wait=s.cd[BLUE][k];
    const activeNow=k===0 && s.gust[BLUE]>0;
    const cover=b.querySelector('.cover');
    cover.hidden=wait===0;
    if(wait>0) {
      cover.textContent=Math.ceil((activeNow?s.gust[BLUE]:wait)/STEP);
      cover.style.setProperty('--cd',activeNow?'100%':(100-100*wait/cooldown(s,BLUE,k)).toFixed(1)+'%');
    }
    b.classList.toggle('live',activeNow);
    b.setAttribute('aria-label',SPELLS[k].name+(wait?', '+Math.ceil(wait/STEP)+' seconds to recharge':''));
  }
  const [title,detail]=advice();
  if(title!==lastHint) {lastHint=title;$('instruction').innerHTML=title;}
  if(detail!==lastMessage) {lastMessage=detail;$('explanation').innerHTML=detail;}
  board.refresh();
}
function drain() {
  for(const e of battle.events) {
    board.event(e);
    const blue=e.t===BLUE;
    switch(e.type) {
      case 'launch':if(blue) audio.sound('launch');break;
      case 'storm':case 'gale':case 'shield':
        audio.sound(e.type);
        if(!blue) say(chart().enemy+' used '+({storm:'Storm',gale:'Gale',shield:'Shield'})[e.type],
          {storm:'Check your defenses.',gale:'Red fleets are moving twice as fast.',shield:'The shield blocks attacks for 6s.'}[e.type],1.72);
        break;
      case 'clash':case 'hit':audio.sound('hit');break;
      case 'block':audio.sound('block');break;
      case 'capture': {
        const n=battle.nodes[e.id];
        if(selected===n.id && !blue) clearAim();
        const beacon=n.kind==='beacon';
        if(blue) audio.sound(beacon?'take':'capture');
        else if(e.prior===BLUE || beacon) audio.sound('loss');
        if(blue && battle.stats.captured===1 && !beacon && battle.leg===0)
          say('Port captured! <b>Now take the light</b>','Drag from blue to gold. Send at least '+shipsLabel(battle.nodes[2].units+1)+'.',3.2);
        if(beacon && active(battle,n)) {
          if(blue) say('You control the <b>light!</b>','Each point costs a ship. Keep it supplied.',2.65);
          else say(chart().enemy+' took the light','Use Storm or send ships to take it back.',2.32);
        }
        break;
      }
      case 'reserves':say('Reserves have arrived!','Both castles gain 20 ships.',2.65);audio.sound('bell');break;
      case 'rush':say('<b>Double points!</b>','Both castles gain 20 ships.',3.1);audio.sound('bell');break;
      case 'swap':say('The light has switched!','Hold the other tower to score.',2);audio.sound('bell');break;
      case 'revealed':notice=null;audio.sound('treasure');break;
      case 'treasure':
        say(e.t?(blue?'Your fleet':'Red')+' claimed <b>+'+e.value+' light</b>':'Treasure unclaimed',
            'Keep your lighthouses supplied.',2.15);
        audio.sound(blue?'treasure':'loss');break;
      case 'dark':
        if(blue) say('Lighthouse out of ships','Send a new fleet to relight it.',2.5);
        if(selected===e.id)clearAim();break;
    }
  }
  battle.events.length=0;
  dirty=true;
}
function roundOver(result) {
  drain();
  run.log.push(result);
  cancelAll();
  phase=run.log.length===5?'end':'draft';
  if(phase==='end') {
    const index=run.daily||run.mode;
    const previous=logbook[index];
    const rank=countWins()*2000+total();
    run.best=!previous || rank>previous.rank;
    if(run.best) logbook[index]={rank,won:countWins(),score:total()};
    if(Object.keys(logbook).length>60) {
      const oldest=Object.keys(logbook).filter(k=>k.length>2).sort()[0];
      delete logbook[oldest];
    }
    storage.write('records',logbook);
  }
  audio.sound((phase==='end'?countWins()>=3:result.won)?'win':'lose');
  hud();save();openPage(phase);
}
function fastFinish() {
  if(!playing() || !decided(battle) || battle.winner) return;
  let result;
  // Only skip play when even a perfect sweep of all remaining light cannot reverse the result.
  while(!result) {
    result=tick(battle);
    battle.events.length=0;
  }
  roundOver(result);
}
const button=(text,key,type='plain')=>'<button class="'+type+'" data-act="'+key+'">'+text+'</button>';
const closeButton=()=>'<button class="round xbutton" aria-label="Close" data-act="back">'+svg('close')+'</button>';
const panel=(top,title,body,canClose=true)=>(canClose?closeButton():'')+'<div class="kicker">'+top+'</div><h2 id="panelTitle">'+title+'</h2>'+body;
const subtitle=txt=>'<p class="sub">'+txt+'</p>';
const sep='<div class="divider"></div>';
function track() {
  let html='<div class="log" aria-label="Voyage results">';
  for(let i=0;i<5;i++) {
    const v=run.log[i];
    const current=i===battle.leg && !v;
    html+='<div class="step"><div class="medal '+(v?.won?'won':current?'current':'')+'">'+
      (v? v.won?art('relic',11):art('face',SEAS[i].portrait):i+1)+'</div><small>'+
      (v?v.blue+'–'+v.red:current?'Now':'Sea '+(i+1))+'</small></div>';
  }
  return html+'</div>';
}
const describeRelics=()=>run.relics.length?'<div class="row">'+run.relics.map(i=>button(art('relic',i)+RELICS[i][0],'relic-'+i,'pill')).join('')+'</div>':'';
const captainLine=()=>($('clock').textContent+' left · '+battle.score[BLUE]+' to '+battle.score[RED]+' against '+chart().enemy);
const guideLine=(asset,title,text)=>'<div class="guideRow">'+asset+'<div><h3>'+title+'</h3><p>'+text+'</p></div></div>';
function pageBody(name) {
  const v=run.log.at(-1);
  const modeName=run.daily?'Daily voyage':MODES[run.mode];
  const sea='Sea '+(battle.leg+1)+' / 5 · '+chart().name;
  const lastRecord=logbook[run.daily||run.mode];
  switch(name) {
    case 'pause':return panel(sea,idle()?'Ready to sail':'Battle paused',
      subtitle(captainLine())+
      '<div class="stack">'+button(svg('play')+(idle()?'Back to the map':'Resume battle'),'resume','solid')+
      '<div class="row spread">'+button('Plan orders','plan')+button('How to play','help')+'</div>'+
      button(svg('log')+'Voyage log & new game','log')+'</div>'+sep+
      '<div class="row">'+button(svg(audio.enabled?'speaker':'mute')+'Sound '+(audio.enabled?'on':'off'),'sound','mini')+
      button(svg('music')+'Music '+(audio.music?'on':'off'),'music','mini')+'</div>');
    case 'log': return panel('Crownwake · '+modeName,'Voyage log',
      subtitle('Win at least <b>3 of 5</b> battles for the crown. Each victory is decided by lighthouse points.')+
      track()+describeRelics()+'<div class="fine">Chart '+run.seed.toString(36).toUpperCase()+(lastRecord?' · Best '+lastRecord.won+'/5 · '+lastRecord.score+' light':'')+'</div>'+
      '<div class="stack">'+button('Back to the map','map','solid')+
      '<div class="row spread">'+button('New voyage','new')+button('Replay chart','repeat')+'</div></div>');
    case 'help': return panel('Field guide · 1 / 3','Command your fleet',
      subtitle('You’re blue. Score more light than your rival in <b>105 seconds</b>. Win three of five seas.')+
      guideLine(art('fleet',0),'Drag or tap twice','Drag from blue to a connected island, or tap the start and then the target. The first order starts the clock.')+
      guideLine(art('harbor',3),'Outnumber the defenders','Send 18 ships against 7 to capture a port with 11 left. Blue ports build ships and open routes.')+
      guideLine(art('harbor',2),'Feed the lighthouse','A lit tower spends a ship each second to score. Send reinforcements. The final 25 seconds pay double.')+
      '<div class="row action">'+button('Back to map','map')+button('Powers '+svg('next'),'powers','solid')+'</div>');
    case 'powers': return panel('Field guide · 2 / 3','Three powers',
      subtitle('Tap Gale to cast. Drag Shield or Storm to a target, or tap the power and then the island.')+
      SPELLS.map((v,i)=>guideLine(art('fleet',i+3),v.name+' · '+Math.round(cooldown(battle,BLUE,i)/STEP)+'s',
        i===2 && run.relics.includes(6)?RELICS[6][1]:v.text)).join('')+
      '<div class="row action">'+button('Back','help')+button('Tactics '+svg('next'),'tactics','solid')+'</div>');
    case 'tactics':return panel('Field guide · 3 / 3','Captain’s tricks',
      guideLine(art('fleet',0),'Rally a fleet','Sweep through several blue islands, then release at the target. Two fingers can send two routes at once. Set how much each sends with Fleet size.')+
      guideLine(art('harbor',4),'Own the shipyards','Castles are safe and build at triple speed if surrounded. Windmills outbuild villages by 50%. Capturing a fort adds 5 ships.')+
      guideLine(art('fleet',1),'Cut the route','Rival fleets cancel ship for ship at sea. A red ! warns of a larger attack. Pause and choose Plan orders to act with time frozen.')+
      '<p class="fine">From Sea 2, hold a treasure port when the chest opens for extra light. Ties go to more islands, then more ships.</p>'+
      '<div class="row action">'+button('Back','powers')+button('Got it','map','solid')+'</div>');
    case 'new': {
      const record=logbook[mode];
      const prompts=['Slower rivals. Plenty of time to learn the routes.','A rising challenge across five different seas.','Fast rivals with larger fleets and early powers.'];
      return panel('Chart a fresh course','New voyage',
        subtitle('Five seas · About ten minutes · A new map and treasure draw each run.')+
        '<div class="modes">'+MODES.map((v,i)=>'<button data-act="mode-'+i+'" aria-pressed="'+(mode===i)+'">'+v+'</button>').join('')+'</div>'+
        subtitle(prompts[mode])+(record?'<div class="fine">Best so far · '+record.won+' victories · '+record.score+' light</div>':'')+
        '<div class="stack">'+button('Set sail · '+MODES[mode],'fresh','solid')+button('Play today’s chart','daily')+'</div>'+
        '<p class="fine">The daily chart uses Voyage difficulty and changes at midnight UTC.</p>'+
        (phase!=='end' && (battle.tick || run.log.length)?'<p class="fine">Starting a new voyage replaces this one.</p>':''));
    }
    case 'repeat':return panel('Chart '+run.seed.toString(36).toUpperCase(),'Replay this voyage?',
      subtitle('Return to the first sea with the same islands and starting conditions. Your current voyage will be replaced.')+
      '<div class="row action">'+button('Cancel','back')+button('Replay','restart','solid')+'</div>');
    case 'draft': {
      const next=SEAS[run.log.length],choices=offers(run,rerolled);
      return panel('Sea '+run.log.length+' · '+(v.won?'Victory':'Defeat')+' · '+v.blue+' – '+v.red+' · '+countWins()+'/5 won','Choose a treasure',
        subtitle('Keep it for the rest of your voyage.')+
        '<div class="choiceGrid">'+choices.map(i=>button(art('relic',i)+'<div><h3>'+RELICS[i][0]+'</h3><p>'+RELICS[i][1]+'</p></div>','take-'+i,'choice')).join('')+'</div>'+
        '<p><b>Next up · '+next.name+'</b></p><p class="fine">'+next.brief+'</p>'+
        (run.reroll?'<div class="row">'+button('Redraw once this voyage','redraw','mini')+'</div>':''),false);
    }
    case 'end': {
      const wins=countWins();
      const title=wins===5?'Admiral’s crown':wins>=3?'The crown is yours!':'Voyage complete';
      return panel(modeName+' · '+wins+' of 5 seas won',title,
        '<div class="resultIcon">'+art(wins>=3?'relic':'face',wins>=3?11:0)+'</div>'+
        subtitle(wins>=3?'You won the sea crown with <b>'+total()+' light</b>.':'You scored <b>'+total()+' light</b>. Win three seas to claim the crown.')+
        track()+'<p class="fine">'+run.log.reduce((m,r)=>m+r.captured,0)+' captures · '+run.log.reduce((m,r)=>m+r.clashes,0)+' sea clashes'+(run.best?' · Personal best':'')+'</p>'+
        '<div class="stack">'+button('New voyage','new','solid')+button('Replay this chart','restart')+'</div>',false);
    }
  }
  if(name.startsWith('relic-')) {
    const i=Number(name.slice(6));
    return panel('Your treasure',RELICS[i][0],'<div class="resultIcon">'+art('relic',i)+'</div>'+subtitle(RELICS[i][1])+
      '<div class="stack">'+button('Voyage log','log','solid')+'</div>');
  }
}
function openPage(name) {
  if(!page) {
    lastFocus=document.activeElement;
    cancelAll();
    backPage='';
    if(phase==='live') save();
  } else if(page!==name && !['powers','tactics','relic'].includes(name)) {
    if(['pause','end'].includes(page)) backPage=page;
    if(name==='new' || name==='repeat') backPage=page;
  }
  page=name;
  modal.classList.toggle('wide',name==='draft');
  modal.innerHTML=pageBody(name);
  $('veil').hidden=false;
  for(const el of [field,$('head'),$('helm'),$('resumeBar')])el.inert=true;
  modal.scrollTop=0;
  modal.focus({preventScroll:true});
  dirty=true;
  audio.score(false,false);
}
function hidePage() {
  page='';backPage='';$('veil').hidden=true;
  for(const el of [field,$('head'),$('helm'),$('resumeBar')])el.inert=false;
  if(lastFocus && lastFocus.isConnected && lastFocus!==document.body) lastFocus.focus({preventScroll:true});
  lastFocus=null;
  dirty=true;
  lastStamp=performance.now();
}
function goBack() {
  if(page==='end' || page==='draft') return;
  if(page.startsWith('relic-')) {openPage('log');return;}
  if(backPage && backPage!==page) {
    const dest=backPage;backPage='';
    openPage(dest);
  } else hidePage();
}
function resume() {
  if(phase==='plan') phase='live';
  historyStack=[];
  hidePage();
  notice=null;
  save();
}
function plan() {
  phase='plan';hidePage();save();
}
function dailySeed() {
  const date=new Date().toISOString().slice(0,10);
  let x=3529;
  for(const ch of date) x=Math.imul(x^ch.charCodeAt(0),16777619);
  begin(x>>>0,1,date);
}
function act(action) {
  playSound('tap');
  switch(action) {
    case 'back':goBack();return;
    case 'map':hidePage();return;
    case 'resume':resume();return;
    case 'plan':plan();return;
    case 'sound':audio.toggle(!audio.enabled);setSound();openPage('pause');return;
    case 'music':audio.music=!audio.music;if(audio.music) audio.toggle(true);setSound();openPage('pause');return;
    case 'new':mode=run.mode;openPage('new');return;
    case 'restart':begin(run.seed,run.mode,run.daily);return;
    case 'fresh':begin(seed(),mode);return;
    case 'daily':dailySeed();return;
    case 'redraw':
      if(!run.reroll || phase!=='draft') return;
      rerolled=true;run.reroll=false;audio.sound('treasure');save();openPage('draft');return;
  }
  if(action.startsWith('mode-')) {mode=Number(action.slice(5));openPage('new');return;}
  if(action.startsWith('take-')) {
    const id=Number(action.slice(5));
    if(phase!=='draft'|| !offers(run,rerolled).includes(id)) return;
    run.relics.push(id);audio.sound('treasure');hidePage();nextChart();return;
  }
  openPage(action);
}
function bind() {
  $('guide').innerHTML=svg('help');
  $('clockFace').addEventListener('click',fastFinish);
  $('pause').innerHTML=svg('pause');
  $('resumeBar').innerHTML=svg('play');
  $('undo').innerHTML=svg('undo');
  $('undo').addEventListener('click',undoOrder);
  $('resumeBar').addEventListener('click',()=>{playSound('tap');resume();});
  $('pause').addEventListener('click',()=>{playSound('tap');openPage('pause');});
  $('brand').addEventListener('click',()=>{playSound('tap');openPage('log');});
  $('guide').addEventListener('click',()=>{playSound('tap');openPage('help');});
  $('sound').addEventListener('click',()=>{audio.toggle(!audio.enabled);setSound();audio.sound('tap');});
  for(const el of $('fractions').children) el.addEventListener('click',()=>{
    selectFraction(Number(el.dataset.size));playSound('tap');
  });
  setSound();selectFraction(fraction);
  for(const [k,spell] of SPELLS.entries()) {
    const el=document.createElement('button');
    el.className='power';el.type='button';el.dataset.power=k;
    el.setAttribute('aria-pressed','false');
    el.title=spell.name+' — '+spell.text;
    el.innerHTML='<span class="lens">'+art('fleet',k+3)+'<span class="cover" hidden></span></span><span class="label">'+spell.name+'</span>';
    bindPointer(el,k);
    el.addEventListener('click',ev=>{if(ev.detail===0)aimPower(k);});
    powers.appendChild(el);powerButtons.push(el);
  }
  bindPointer(field);
  field.addEventListener('click',e=>{
    if(e.detail===0 && e.target.classList.contains('isle')) tapIsland(Number(e.target.dataset.id));
  });
  root.addEventListener('contextmenu',ev=>ev.preventDefault());
  $('veil').addEventListener('click',ev=>{
    const key=ev.target.closest('button')?.dataset.act;
    if(key)act(key);
    else if(ev.target===$('veil'))goBack();
  });
  document.addEventListener('keydown',e=>{
    if(e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if(page) {
      if(e.key==='Escape') {e.preventDefault();goBack();}
      if(e.key==='Tab') {
        const items=[...modal.querySelectorAll('button')];
        if(e.shiftKey && [items[0],modal].includes(document.activeElement)) {
          e.preventDefault();items.at(-1)?.focus();
        } else if(!e.shiftKey && document.activeElement===items.at(-1)) {
          e.preventDefault();items[0]?.focus();
        }
      }
      return;
    }
    if(e.key==='Escape') {
      if(selected>=0 || power!=null || pointers.size) cancelAll();
      else openPage('pause');
    } else if(e.key===' ' && !e.target.closest('button')) {
      e.preventDefault();
      if(phase==='plan') resume();else plan();
    } else if(e.key==='?') openPage('help');
    else if(['1','2','3'].includes(e.key)) {audio.wake();aimPower(Number(e.key)-1);}
  });
  const pauseHidden=()=>{
    if(playing() || phase==='live') {
      if(!page) openPage('pause');
    }
    if(battle) save();
    audio.score(false,false);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pauseHidden();else lastStamp=performance.now();});
  window.addEventListener('pagehide',pauseHidden);
  const resize=()=>{
    if(!battle) return;
    pointers.clear();
    board.layout();
    dirty=true;
  };
  new ResizeObserver(resize).observe(root);
  window.addEventListener('resize',resize);
  document.fonts.ready.then(resize);
}
function frame(stamp) {
  const dt=lastStamp?Math.max(0,Math.min(.2,(stamp-lastStamp)/1000)):0;
  lastStamp=stamp;
  if(!page) {
    now+=dt;
    if(phase!=='plan') effectTime+=dt;
  }
  if(playing()) {
    accum+=dt;
    while(accum>=1/STEP && !page) {
      const result=tick(battle);
      accum-=1/STEP;
      if(battle.tick%STEP===0 && battle.tick>=(LENGTH-5)*STEP && !result) audio.sound('tick');
      if(result) {roundOver(result);break;}
      if(battle.events.length) drain();
      if(battle.tick%4===0) dirty=true;
      if(battle.tick-lastSave>=STEP*3) save();
    }
  }
  audio.score(playing(),battle.tick>=(LENGTH-RUSH)*STEP,battle.leg);
  if(notice && now>=notice.until) {notice=null;dirty=true;}
  if(dirty) hud();
  const runDraw=playing() || (idle() && !page && !board.motion.matches && stamp-lastDraw>=1000/30);
  if(runDraw || dirty) {
    board.draw(effectTime,playInput(),accum*STEP);lastDraw=stamp;dirty=false;
  }
  requestAnimationFrame(frame);
}
bind();
restore();
Promise.allSettled(Object.values(images).map(im=>im.decode())).then(()=>{dirty=true;});
requestAnimationFrame(frame);

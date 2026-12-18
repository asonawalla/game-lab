import { goods, makeDeck, occupied, suggest } from './puzzles.mjs'
import { people, sources, days, ports } from './story.mjs'
import { icon, sprite, portrait, tile, deckTile, chart, basin } from './draw.mjs'

const $ = id => document.getElementById(id)
const deckEl = $('deck'), tray = $('quay'), modal = $('modal')
const storageKey = 'portus-v1'
const still = matchMedia('(prefers-reduced-motion: reduce)')
const touch = matchMedia('(pointer: coarse)')
const button = (action,label,cls='action-btn') => '<button class="'+cls+'" data-action="'+action+'">'+label+'</button>'
const clamp = (v,lo,hi) => Math.min(hi, Math.max(lo,v))
const blank = () => ({day:0, best:days.map(()=>null), seals:0, sound:true, phase:'play', answer:-1})
let run = blank(), deck, placed, rotations, selected = -1, cell = 0
let history = [], hint = null, drag = null, hover = null, preview = null
let activeDialog = '', toastTimeout, audio, soundIdle, inTransit = false
let storageAvailable = true

function releaseSound() {
  clearTimeout(soundIdle)
  if (audio) audio.close().catch(()=>{})
  audio=null
}

// Only short feedback tones play, and only following an interaction. Stop
// processing sound between moves and release the device on hide or mute.
function chime(kind) {
  if (!run.sound || document.hidden) return
  const notes = {
    grab:[330], turn:[440,554], place:[247,330], coin:[659,988],
    undo:[330,247], hint:[492,587], no:[165], sail:[294,370,440,587],
    yes:[523,659,784], end:[330,440,554,659,880],
  }[kind]
  try {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    if (!audio || audio.state==='closed') audio = new Audio()
    if (audio.state==='suspended') audio.resume().catch(()=>{})
    notes.forEach((freq,i) => {
      const t = audio.currentTime + i * (notes.length>2 ? .11 : .055)
      const duration = notes.length>2 ? .46 : .22
      const osc = audio.createOscillator(), vol = audio.createGain()
      osc.type = kind==='place'||kind==='undo' ? 'triangle' : 'sine'
      osc.frequency.value = freq
      vol.gain.setValueAtTime(.0001,t)
      vol.gain.exponentialRampToValueAtTime(.056,t+.009)
      vol.gain.exponentialRampToValueAtTime(.0001,t+duration)
      osc.connect(vol).connect(audio.destination)
      osc.start(t)
      osc.stop(t+duration+.02)
    })
    clearTimeout(soundIdle)
    soundIdle=setTimeout(()=>{
      if(audio?.state==='running') audio.suspend().catch(()=>{})
    },1100)
  } catch { /* Sound is optional on restricted browsers. */ }
}

const nameOf = id => goods[deck.loads[id].kind][0]
const coinCount = (pieces=placed) => {
  const mask = occupied(pieces)
  return deck.targets.filter(n=>mask & 1<<n).length
}
const sumCoins = () => run.best.reduce((a,b)=>a+(b||0),0)
const sumSeals = () => days.filter((_,i)=> (run.seals & 1<<i)).length
const complete = () => run.best.every(v=>v!==null)
const countLoaded = () => placed.filter(Boolean).length
const movable = () => !modal.open && !inTransit && run.phase==='play'
const snapshot = () => ({pieces: placed.map(p=>p?.mask || 0), turns:[...rotations]})
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({...run, board:snapshot(), history:history.slice(-25)}))
  } catch { storageAvailable = false }
}

function unpack(board) {
  if (!board || board.pieces?.length !== deck.loads.length || board.turns?.length !== deck.loads.length) return false
  let filled = deck.posts
  const items = [], turns = []
  for(const [i,load] of deck.loads.entries()) {
    const mask = board.pieces[i]
    const p = mask ? load.spots.find(s=>s.mask===mask) : null
    if (mask && (!p || (p.mask & filled))) return false
    if (!Number.isInteger(board.turns[i]) || !load.turns[board.turns[i]]) return false
    filled |= mask
    items.push(p)
    turns.push(p ? p.r : board.turns[i])
  }
  placed = items
  rotations = turns
  return true
}

function restore() {
  let data
  try { data = JSON.parse(localStorage.getItem(storageKey)) }
  catch (error) { storageAvailable = error instanceof SyntaxError }
  if (data && Number.isInteger(data.day) && days[data.day] && Array.isArray(data.best) &&
    data.best.length===days.length && data.best.every(v=>v===null||(Number.isInteger(v)&&v>=0&&v<=3))) {
    run.day = data.day
    run.best = data.best
    run.sound = data.sound !== false
    run.seals = data.seals | 0
    const quiz = days[run.day].quiz
    if (quiz && Number.isInteger(data.answer) && quiz.options[data.answer]) run.answer = data.answer
    if (data.phase==='arrival' && run.best[run.day]!==null) run.phase = 'arrival'
    if (data.phase==='end' && complete()) run.phase = 'end'
  }
  setupDeck()
  if (unpack(data?.board)) {
    if (Array.isArray(data.history)) history = data.history.slice(-25)
  } else if (run.phase==='arrival') {
    run.phase = 'play'
    run.answer = -1
  }
  paint()
  if (run.phase==='arrival') arrival()
  if (run.phase==='end') ending()
}

function setupDeck() {
  deck = makeDeck(run.day)
  $('portus').classList.toggle('dusk',run.day===7 || run.day===9)
  $('portus').classList.toggle('evening',run.day===3 || run.day===5)
  $('portus').classList.toggle('many',deck.loads.length>4)
  placed = deck.loads.map(()=>null)
  rotations = deck.loads.map(()=>0)
  selected = -1
  hint = drag = hover = preview = null
  history = []
  cell = 0
  $('mission').textContent = days[run.day].title
  $('mission').classList.toggle('long',days[run.day].title.length > 14)
  deckEl.innerHTML = ''
  for (let y=0; y<deck.rows; y++) {
    const row = document.createElement('div')
    row.className = 'row'
    row.setAttribute('role','row')
    for (let x=0;x<deck.cols;x++) {
      const n = y*deck.cols+x, post = deck.posts & (1<<n), coin = deck.coins & (1<<n)
      const square = document.createElement('div')
      square.className = 'cell' + (post?' post':'')
      square.setAttribute('role','gridcell')
      square.dataset.cell = n
      square.tabIndex = n===cell?0:-1
      if (coin||post) square.innerHTML = sprite(post?7:6)
      row.append(square)
    }
    deckEl.append(row)
  }
  tray.classList.toggle('more', deck.loads.length>4)
  tray.innerHTML = deck.loads.map((_,i)=>'<button class="load-btn" data-load="'+i+'"></button>').join('')
  $('ghost').replaceChildren()
  $('barge').classList.remove('departing')
}

function goToDay(day) {
  closeDialog()
  run.day=day
  run.phase='play'
  run.answer=-1
  setupDeck()
  paint()
  save()
  announce('Day '+(day+1)+'. '+days[day].title+'. Fit all '+placed.length+' loads on the deck.')
  if (!still.matches) $('barge').animate([{opacity:.4,transform:'translateX(-24px)'},{opacity:1,transform:'translateX(0)'}],{duration:350,easing:'ease-out'})
}

function paintScore() {
  const banked=run.best[run.day]||0
  const current=sumCoins()+Math.max(0,coinCount()-banked)
  $('total').innerHTML = current+'<small> / 30</small>'
  $('total').parentElement.setAttribute('aria-label',current+' of 30 coins including covered coins')
  $('total').parentElement.title='Best coin scores plus any new coins under cargo'
}
function paintHeader() {
  $('day').innerHTML = 'Day '+(run.day+1)+'<small> / 10</small>'
  $('track').innerHTML = run.best.map((n,i)=>'<i class="'+(i===run.day?'today':n!==null?'done':'')+'"></i>').join('')
  paintScore()
  $('sound').innerHTML = icon(run.sound?'sound':'quiet')
  $('sound').setAttribute('aria-pressed',String(run.sound))
  $('sound').title = (run.sound?'Mute':'Enable')+' sound (M)'
}

function instructions() {
  const line = (head,sub) => { $('instruction').innerHTML='<b>'+head+'</b><span>'+sub+'</span>' }
  if (hint) {
    const verb = hint.to ? placed[hint.id] ? 'Move ' : 'Place ' : 'Unload '
    line(verb+nameOf(hint.id).toLowerCase()+(hint.to?' as shown.':' first.'),'Tap Apply to make this move.')
  } else if (selected!==-1) {
    const canTurn = deck.loads[selected].turns.length>1
    line(nameOf(selected)+' selected',canTurn?'Tap the deck to place, or rotate.':'Tap a free spot on the deck.')
  } else if (placed.every(Boolean)) {
    const coins = coinCount()
    line(coins===3?'Perfect load!':'All cargo aboard!',coins+' of 3 coins covered.')
  } else {
    const remaining = placed.length-countLoaded()
    const primary = run.day===0 && !countLoaded()
      ? (touch.matches?'Tap a load, then the deck.':'Drag all 4 loads onto the barge.')
      : !countLoaded()?'Fit all '+remaining+' loads on the deck.'
      : remaining===1?'One more load to fit.':'Fit '+remaining+' more loads on the deck.'
    const tip = !countLoaded() && run.day===2 ? 'Work around the mooring post.'
      : !countLoaded() && run.day===9 ? 'Every square counts today.'
      : countLoaded()===0 ? 'Cover coins to collect them.'
      : countLoaded()===1 && run.day===0 ? 'Tap a load twice to rotate it.'
      : 'Tap cargo on deck to lift it.'
    line(primary, tip)
  }
}

function describe(shape) {
  return Array.from({length:shape.height},(_,row)=>{
    const columns = shape.cells.filter(([,y])=>row===y).map(([x])=>x+1)
    return 'Row '+(row+1)+', '+(columns.length===1?'column ':'columns ')+columns.join(' and ')
  }).join('. ')
}

function paintTray() {
  for (const [i,load] of deck.loads.entries()) {
    const btn = tray.children[i], aboard = placed[i]
    const key = rotations[i]+'-'+!!aboard
    if (btn.dataset.view!==key) {
      btn.dataset.view=key
      btn.innerHTML='<span class="mini">'+tile(load,rotations[i])+(aboard?'<span class="quay-tick">'+icon('check')+'</span>':'')+'</span><span class="load-name">'+nameOf(i)+'</span>'
    }
    const shape = load.turns[rotations[i]]
    const label = nameOf(i)+', '+shape.width+' by '+shape.height+', '+shape.cells.length+' squares'
    btn.setAttribute('aria-label',label+(aboard?', on deck. Lift load':', choose load')+'. Key '+(i+1)+'. '+describe(shape))
    btn.setAttribute('aria-pressed',String(selected===i || hint?.id===i))
    btn.classList.toggle('loaded',!!aboard)
    btn.title = (i+1)+' · '+(aboard?'Lift '+nameOf(i):selected===i?'Rotate '+nameOf(i):'Choose '+nameOf(i))
  }
  const ready = placed.every(Boolean)
  $('sail').disabled=!ready
  $('sail').setAttribute('aria-label','Set sail, '+countLoaded()+' of '+placed.length+' loads aboard')
  $('counter').textContent=countLoaded()+' / '+placed.length
  $('undo').disabled=!history.length
  $('reset').disabled=!placed.some(Boolean)&&!rotations.some(Boolean)&&!hint&&selected<0
  $('rotate').disabled=selected<0||deck.loads[selected].turns.length===1
  $('hint').innerHTML=hint ? icon('check')+'Apply' : icon('hint')+'Hint'
  $('hint').classList.toggle('active',!!hint)
  $('hint').title=hint?'Apply this move (H)':'Show a hint (H)'
  $('hint').disabled=ready && coinCount()===3
  instructions()
}

const owner = n => placed.findIndex(p=>p && p.mask & (1<<n))
function paintDeck() {
  for (const square of deckEl.querySelectorAll('.cell')) {
    const n=Number(square.dataset.cell), id=owner(n)
    const content = id!==-1 ? nameOf(id)+((deck.coins & 1<<n)?' covering coin':'') : deck.posts & 1<<n ? 'Mooring post' : deck.coins & 1<<n ? 'Coin' : 'Empty'
    square.setAttribute('aria-label','Row '+(1+Math.floor(n/deck.cols))+', column '+(1+n%deck.cols)+'. '+content)
    square.setAttribute('aria-selected',String(id!==-1))
    square.tabIndex=n===cell ? 0 : -1
    square.title = id!==-1 ? 'Lift '+nameOf(id) : deck.posts & 1<<n ? 'Mooring post · keep clear' : ''
  }
  deckEl.classList.toggle('placing',selected!==-1 || !!hint)
  const shown = occupied(placed,drag?.active ? drag.id : -1)
  const marks = deck.targets.filter(n=>shown & 1<<n).map(n=>
    '<span class="coin-mark sprite s6" style="left:'+((n%deck.cols+.68)*100/deck.cols)+'%;top:'+((Math.floor(n/deck.cols)+.64)*100/deck.rows)+'%"></span>'
  ).join('')
  $('stowed').innerHTML=placed.map((p,i)=>p?deckTile(deck,p,drag?.active && drag.id===i ? 'moving' : ''):'').join('')+marks
  clearPreview()
  if (hint) {
    const p = hint.to || placed[hint.id]
    $('ghost').innerHTML=deckTile(deck,p,hint.to?'hinted':'invalid')
  }
}

function paint() {
  paintHeader()
  paintDeck()
  paintTray()
}

function announce(message) { $('live').textContent = message }
function hideToast() { clearTimeout(toastTimeout); $('toast').hidden=true }
function toast(message,delay=2200) {
  hideToast()
  announce(message)
  $('toast').textContent=message
  $('toast').hidden=false
  toastTimeout=setTimeout(hideToast,delay)
}

function checkpoint() {
  history.push(snapshot())
  if(history.length>40) history.shift()
}

function commit(id,to,select=false) {
  hideToast()
  const before = occupied(placed)
  if (placed[id] !== to) checkpoint()
  placed[id]=to
  if (to) rotations[id]=to.r
  selected = select ? id : -1
  hint=null
  paintScore()
  paintDeck()
  paintTray()
  save()
  const gained=occupied(placed) & deck.coins & ~before
  chime(gained?'coin':to?'place':'grab')
  if (!still.matches && to) {
    const load = $('stowed').querySelector('.'+deck.loads[id].kind)
    load?.animate([{transform:'scale(1.05)'},{transform:'scale(.98)'},{transform:'scale(1)'}],{duration:190,easing:'ease-out'})
    for(const n of deck.targets) {
      if(!(gained & (1<<n))) continue
      const glint=document.createElement('span')
      glint.className='pickup sprite s6'
      glint.style.left=(n%deck.cols+.5)*100/deck.cols+'%'
      glint.style.top=(Math.floor(n/deck.cols)+.5)*100/deck.rows+'%'
      $('stowed').append(glint)
      const anim=glint.animate([
        {transform:'translate(-50%,-50%) scale(.8)',opacity:1},
        {transform:'translate(-50%,-95%) scale(1.25)',opacity:1,offset:.42},
        {transform:'translate(-50%,-210%) scale(.75)',opacity:0},
      ],{duration:550,easing:'ease-out'})
      anim.onfinish=()=>glint.remove()
    }
  }
  const status=to ? nameOf(id)+' loaded.' : nameOf(id)+' lifted.'
  announce(status+' '+countLoaded()+' of '+placed.length+' loaded. '+coinCount()+' coins covered.'+(placed.every(Boolean)?' Ready to set sail.':''))
}

function choose(id) {
  hideToast()
  if (hint?.id===id && hint.to===null) return applyHint()
  hint=null
  if (placed[id]) {
    commit(id,null,true)
  } else if (id===selected) {
    rotate()
    return
  } else {
    selected=id
    chime('grab')
    paintDeck()
    paintTray()
  }
  announce(nameOf(id)+' selected. Arrows to move, R to rotate, Enter to place.')
}

function rotate() {
  if (selected<0) return
  const turns=deck.loads[selected].turns
  if (turns.length===1) {
    toast('This load is square. Place it in any direction.')
    return
  }
  const old=turns[rotations[selected]]
  rotations[selected]=(rotations[selected]+1)%turns.length
  if (drag?.active) {
    const {dx,dy}=drag
    drag.dx=old.height-1-dy
    drag.dy=dx
    handTile()
    trackDrag(drag.x,drag.y)
  } else {
    save()
    paintTray()
    if (hover) showPreview(hover)
    else if (document.activeElement?.matches('.cell')) keyboardPreview()
  }
  chime('turn')
  const shape=turns[rotations[selected]]
  announce(nameOf(selected)+' rotated. '+describe(shape))
}

function undo() {
  if (!history.length) return
  unpack(history.pop())
  hint=null
  selected=-1
  paint()
  save()
  chime('undo')
  announce('Move undone. '+countLoaded()+' loads on deck.')
}
function resetDeck() {
  if (placed.some(Boolean) || rotations.some(Boolean)) checkpoint()
  placed.fill(null)
  rotations.fill(0)
  hint=null
  selected=-1
  chime('undo')
  paint()
  save()
  announce('Deck cleared. Undo restores the last arrangement.')
}
function showHint() {
  if (hint) return applyHint()
  hint=suggest(deck,placed)
  if(!hint) return
  selected=-1
  chime('hint')
  paintDeck()
  paintTray()
  const p=hint.to
  announce((p?'Place ':'Lift ')+nameOf(hint.id)+(p?' at row '+(p.y+1)+', column '+(p.x+1):'')+'. Press H again to apply.')
}
function applyHint() {
  if (!hint) return
  commit(hint.id,hint.to)
}

// Pointer, touch and keyboard share the same snapped placement calculation.
// Prefer the cell that was picked up. A tap near a rail can slide the load
// inward, but only to a position that still covers the indicated square.
function locate(id, r, target, offset) {
  const load=deck.loads[id], shape=load.turns[r]
  const cx=target%deck.cols, cy=Math.floor(target/deck.cols)
  const idealX=cx-(offset?.dx ?? (shape.width-1)/2)
  const idealY=cy-(offset?.dy ?? (shape.height-1)/2)
  const used=occupied(placed,id)
  let choice=null, best=Infinity
  for(const p of load.spots) {
    if(p.r!==r || (p.mask & used) || !(p.mask & (1<<target))) continue
    const d=(p.x-idealX)**2+(p.y-idealY)**2
    if(d<best) { best=d; choice=p }
  }
  if(choice) return choice
  const x=clamp(Math.floor(idealX),0,deck.cols-shape.width)
  const y=clamp(Math.floor(idealY),0,deck.rows-shape.height)
  return {id,x,y,r,invalid:true}
}
function coordinates(x,y,loose=false) {
  const box=deckEl.getBoundingClientRect()
  const dx=(x-box.left)/box.width*deck.cols, dy=(y-box.top)/box.height*deck.rows
  const gap=loose?.35:0
  if (dx < -gap || dx >= deck.cols+gap || dy < -gap || dy >= deck.rows+gap) return null
  return {n:clamp(Math.floor(dy),0,deck.rows-1)*deck.cols+clamp(Math.floor(dx),0,deck.cols-1)}
}
function clearPreview() {
  preview=null
  $('ghost').replaceChildren()
}
function showPreview(target) {
  if (selected<0 || hint) return
  if (!target) { clearPreview(); return }
  const p=locate(selected,rotations[selected],target.n,drag?.active?drag:null)
  if (preview && preview.id===p.id && preview.x===p.x && preview.y===p.y && preview.r===p.r && preview.invalid===p.invalid) return
  preview=p
  $('ghost').innerHTML=deckTile(deck,p,p.invalid?'invalid':'valid')
}
function keyboardPreview() {
  hover=null
  if (selected<0) return
  showPreview({n:cell})
  if (preview.invalid) announce('No room here. Move or rotate the load.')
  else announce('Place '+nameOf(selected)+' at row '+(preview.y+1)+', column '+(preview.x+1)+'.')
}
function focusCell(n) {
  deckEl.querySelector('[tabindex="0"]').tabIndex=-1
  cell=n
  const square=deckEl.querySelector('[data-cell="'+cell+'"]')
  square.tabIndex=0
  square.focus({preventScroll:true})
  keyboardPreview()
}
function useCell(n) {
  cell=n
  for(const el of deckEl.querySelectorAll('.cell'))el.tabIndex=Number(el.dataset.cell)===n?0:-1
  if (hint) {
    const p=hint.to||placed[hint.id]
    if (p.mask & (1<<n)) return applyHint()
    hint=null
    paintDeck()
    paintTray()
  }
  if (selected!==-1) {
    const p=locate(selected,rotations[selected],n)
    if(!p.invalid) commit(selected,p)
    else {
      chime('no')
      toast(deck.posts & (1<<n)?'Keep the mooring post clear.':'No room here. Try rotating or moving the load.')
    }
    return
  }
  const id=owner(n)
  if (id!==-1) choose(id)
  else if (deck.posts & (1<<n)) toast('A mooring post. Pack the cargo around it.')
  else toast('Choose a load from the parchment first.')
}
function pickupOffset(id,fromBoard,el,e) {
  const shape=deck.loads[id].turns[rotations[id]]
  const box=(fromBoard?deckEl:el.querySelector('.piece')).getBoundingClientRect()
  const x=(e.clientX-box.left)/box.width*(fromBoard?deck.cols:shape.width)-(fromBoard?placed[id].x:0)
  const y=(e.clientY-box.top)/box.height*(fromBoard?deck.rows:shape.height)-(fromBoard?placed[id].y:0)
  let best=Infinity, dx=0, dy=0
  for(const [a,b] of shape.cells) {
    const d=(x-a-.5)**2+(y-b-.5)**2
    if (d<best) {best=d;dx=a;dy=b}
  }
  return {dx,dy}
}
function handTile() {
  const id=drag.id, hand=$('in-hand')
  const load=deck.loads[id], r=rotations[id], shape=load.turns[r]
  const box=deckEl.getBoundingClientRect()
  drag.unit=box.width/deck.cols
  hand.style.width=drag.unit*shape.width+'px'
  hand.style.height=drag.unit*shape.height+'px'
  hand.innerHTML=tile(load,r,'width:100%;height:100%')
}
function trackDrag(x,y) {
  drag.x=x
  drag.y=y
  const target=coordinates(x,y,true)
  const hand=$('in-hand')
  hand.hidden=!!target
  if (!target) {
    const px=x-(drag.dx+.5)*drag.unit
    const py=y-(drag.dy+.5)*drag.unit
    hand.style.transform='translate('+px+'px,'+py+'px)'
  }
  showPreview(target)
}
let suppressClick = false
$('table').addEventListener('pointerdown',e=>{
  if (!movable()||e.button!==0||!e.isPrimary||drag) return
  suppressClick=false
  const slot=e.target.closest('[data-load]'), square=e.target.closest('.cell')
  if (!slot && !square) return
  const id=slot?Number(slot.dataset.load):owner(Number(square.dataset.cell))
  if (id<0) return
  drag={
    active:false, id, pointer:e.pointerId, x:e.clientX, y:e.clientY, prevSel:selected,
    prevTurn:rotations[id],fromBoard:!!square,
    ...pickupOffset(id,!!square,slot,e),
  }
})
document.addEventListener('pointermove',e=>{
  if (!drag || e.pointerId!==drag.pointer || !movable()) return
  if (!drag.active) {
    if (Math.hypot(e.clientX-drag.x, e.clientY-drag.y)<6) return
    drag.active=true
    $('table').setPointerCapture(e.pointerId)
    suppressClick=true
    hint=null
    selected=drag.id
    hideToast()
    paintDeck()
    paintTray()
    handTile()
    chime('grab')
  }
  trackDrag(e.clientX,e.clientY)
})
function endDrag() {
  $('in-hand').hidden=true
  $('in-hand').replaceChildren()
  if (drag && $('table').hasPointerCapture(drag.pointer)) $('table').releasePointerCapture(drag.pointer)
  drag=null
  hover=null
}
function cancelDrag() {
  if(!drag) return
  const wasActive=drag.active
  if(wasActive) {
    selected=drag.prevSel
    rotations[drag.id]=drag.prevTurn
  }
  endDrag()
  if(wasActive) {paintDeck();paintTray()}
}
document.addEventListener('pointerup',e=>{
  if (!drag||e.pointerId!==drag.pointer) return
  if (!drag.active) {drag=null;return}
  trackDrag(e.clientX,e.clientY)
  const {id,prevTurn,fromBoard}=drag, to=preview
  const overQuay=tray.getBoundingClientRect()
  const returnToQuay=fromBoard && e.clientX>=overQuay.left && e.clientX<=overQuay.right
    && e.clientY>=overQuay.top && e.clientY<=overQuay.bottom
  if(to&&!to.invalid) {
    endDrag()
    rotations[id]=prevTurn
    commit(id,to)
  } else if (returnToQuay) {
    endDrag()
    commit(id,null)
  } else {
    cancelDrag()
    if (to?.invalid) { chime('no');toast('No room here. Try rotating the load.') }
  }
})
document.addEventListener('pointercancel',cancelDrag)
// A brisk drag should never start a browser fling. In particular, some
// touch browsers otherwise consume the next tap as a command to stop it.
$('table').addEventListener('touchmove',e=>{
  if (drag?.active && e.cancelable) e.preventDefault()
},{passive:false})
window.addEventListener('blur',cancelDrag)
window.addEventListener('resize',()=>{cancelDrag();hover=null;if(!hint) clearPreview()})
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) {
    cancelDrag()
    releaseSound()
  }
})
$('table').addEventListener('click',e=>{
  if (suppressClick && e.detail) {e.stopPropagation();e.preventDefault();suppressClick=false}
},true)
tray.addEventListener('click',e=>{
  const slot=e.target.closest('[data-load]')
  if (!slot || !movable()) return
  choose(Number(slot.dataset.load))
  if (!e.detail) focusCell(cell)
})
deckEl.addEventListener('pointermove',e=>{
  if(drag?.active||e.pointerType==='touch'||!movable()) return
  hover=coordinates(e.clientX,e.clientY)
  showPreview(hover)
})
deckEl.addEventListener('pointerleave',()=>{
  hover=null
  if(!drag?.active&&!hint) clearPreview()
})
deckEl.addEventListener('focusout',()=>{
  if(!drag?.active&&!hint) clearPreview()
})
deckEl.addEventListener('click',e=>{
  const square=e.target.closest('.cell')
  if(!square || !movable()) return
  useCell(Number(square.dataset.cell))
})
$('table').addEventListener('contextmenu',e=>{
  if (!movable()||selected<0) return
  e.preventDefault()
  rotate()
})

function closeDialog() {
  activeDialog=''
  if (modal.open) modal.close()
}
function showDialog(name,title,content,canClose=true) {
  cancelDrag()
  hideToast()
  activeDialog=name
  modal.className=name
  modal.innerHTML='<div class="modal-head"><h2 id="modal-title" tabindex="-1">'+title+'</h2>'+
    (canClose?'<button class="dismiss" data-action="close" aria-label="Close">'+icon('close')+'</button>':'')+
    '</div><div class="modal-body">'+content+'</div>'
  if(!modal.open) modal.showModal()
  modal.scrollTop=0
  modal.querySelector('.modal-body').scrollTop=0
  $('modal-title').focus({preventScroll:true})
}
function dismiss() {
  if (activeDialog==='confirm') return journal()
  if (activeDialog==='arrival' || activeDialog==='end') return
  if (run.phase==='end') return ending()
  closeDialog()
}

function guide() {
  const keys = [
    ['1–6','Choose cargo'],['Arrows','Move'],['Enter','Place or lift'],['R','Rotate'],
    ['Z','Undo'],['H','Hint or apply'],['Esc','Deselect'],['J','Journal'],['S','Set sail'],['M','Sound'],
  ]
  showDialog('guide','How to play',
    '<div class="intro"><span class="portrait p0" aria-hidden="true"></span><p><b>Welcome to Portus, AD 120.</b> Rome needs supplies. Load a river barge each day for ten days and send it up the Tiber. Take about ten minutes, or play at your own pace.</p></div>'+
    '<ol class="rules">'+
    '<li><b>Pack every load.</b> Drag cargo onto the deck or tap a load and then a square. Keep the pieces apart and leave the rope posts clear.</li>'+
    '<li><b>Turn and move.</b> Tap the same load twice or use Rotate. Tap a load on deck to lift it. Drag it back to the parchment to put it away.</li>'+
    '<li><b>Collect coins.</b> Cover up to three coins with cargo before you set sail. You can leave gaps. Only your best score for each day counts.</li>'+
    '<li><b>Need a hand?</b> Hint shows one move toward all three coins. Apply makes that move. Neither costs you anything.</li>'+
    '<li><b>Earn seals.</b> Listen to the dockworkers. Every other day, a correct answer wins a wax seal. A missed answer never blocks the next trip.</li></ol>'+
    '<details class="keys"><summary>Keyboard controls</summary><div>'+keys.map(([k,v])=>'<span><kbd>'+k+'</kbd> '+v+'</span>').join('')+'</div></details>'+
    '<p class="aside">'+(storageAvailable?'Progress saves in this browser when local storage is available.':'Saving is unavailable in this browser. Keep this tab open to finish your game.')+'</p>'+
    button('close','Back to the harbor'))
}

function dayCoins(n) {
  return '<span class="scores" aria-label="'+n+' of 3 coins">'+[0,1,2].map(k=>'<span class="sprite s6 '+(n>k?'':'missed')+'" aria-hidden="true"></span>').join('')+'</span>'
}
function sealReward(n) {
  return days[n].quiz && run.seals & (1<<n) ? '<span class="seal" aria-label="Seal earned">'+sprite(8)+'</span>' : ''
}
function routes() {
  return '<details class="routes"><summary>'+icon('map')+' Explore the trade routes</summary>'+
    '<p>Select a port to trace a shipment to Portus.</p>'+
    '<div class="chart" id="atlas">'+chart(ports,true)+
    ports.map((p,i)=>'<button class="port-pin" aria-pressed="false" data-action="route-'+i+'" style="left:'+p.labelX+'%;top:'+p.labelY+'%">'+p.name+'</button>').join('')+
    '</div><div class="route-note" role="status"></div>'+
    '<small>Illustrative routes on a modern coastline. <a target="_blank" rel="noopener noreferrer" href="https://www.ancientportsantiques.com/ancient-trade/ancient-trade-hubs/">Port history</a> · <a target="_blank" rel="noopener noreferrer" href="https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/">Natural Earth</a></small></details>'
}
function explore(index) {
  const atlas=$('atlas'), port=ports[index]
  if(!atlas || !port)return
  atlas.classList.add('exploring')
  atlas.querySelectorAll('.port-pin').forEach((pin,i)=>pin.setAttribute('aria-pressed',String(index===i)))
  atlas.querySelectorAll('.route').forEach((line,i)=>line.classList.toggle('chosen',index===i))
  modal.querySelector('.route-note').innerHTML=sprite(port.symbol)+'<p>'+port.text+'</p>'
  chime('grab')
}
function journal() {
  const rows = days.map((day,i)=>{
    const best=run.best[i]
    if(best===null) {
      return '<div class="journal-item unopened"><span class="num">'+(i+1)+'</span><span>'+(i===run.day?day.title:'Day '+(i+1))+'</span><span class="chapter-status">'+(i===run.day?'In progress':icon('lock'))+'</span></div>'
    }
    const [label,url]=sources[day.source]
    return '<details class="entry"><summary class="journal-item"><span class="num">'+(i+1)+'</span><span>'+day.title+'</span>'+
      '<span class="chapter-status">'+sealReward(i)+dayCoins(best)+'</span><span class="fold">'+icon('right')+'</span></summary>'+
      '<div class="entry-body"><div class="speaker">'+portrait(day.speaker)+'<div><b>'+people[day.speaker][0]+'</b><p>“'+day.line+'”</p></div></div>'+
      '<p>'+day.note+'</p><a class="facts-link" target="_blank" rel="noopener noreferrer" href="'+url+'">'+label+icon('out')+'</a>'+
      (complete() ? button('replay-'+i,'Replay day '+(i+1),'minor') : '')+'</div></details>'
  }).join('')
  showDialog('journal','Harbor journal',
    '<div class="end-stats"><span>'+sprite(6)+' '+sumCoins()+' / 30 coins</span><span>'+sprite(8)+' '+sumSeals()+' / 5 seals</span></div>'+
    '<p class="journal-note">'+(complete()?'Open a day to revisit its story or replay the puzzle.':run.best.some(v=>v!==null)?'Open a completed delivery for its story and sources.':'Each delivery unlocks a story and its historical source.')+'</p>'+
    routes()+'<div class="entries">'+rows+'</div>'+
    '<p class="aside">Portus and its trade routes were real. The speakers, shipments and rewards are fictional. The artwork and deck puzzles are stylized.</p>'+
    '<div class="foot-links">'+button('restart','Start over','minor')+button('close',run.phase==='end'?'Results':'Back to game')+'</div>')
}

function sail() {
  if (!movable() || !placed.every(Boolean)) return
  hideToast()
  hint=null
  clearPreview()
  inTransit=true
  run.best[run.day]=Math.max(run.best[run.day]??0,coinCount())
  run.phase='arrival'
  run.answer=-1
  save()
  paintHeader()
  chime('sail')
  $('sail').disabled=true
  $('barge').classList.add('departing')
  const finish=()=>{
    inTransit=false
    arrival()
    $('barge').classList.remove('departing')
  }
  if (still.matches) finish()
  else setTimeout(finish,520)
}
function answerChoices(q) {
  if (q.type==='map') {
    return '<div class="chart map-quiz">'+chart(ports)+q.options.map((option,i)=>
      button('answer-'+i,option,'answer pin pin-'+i)
    ).join('')+'</div>'
  }
  return '<div class="answers '+(q.type||'')+'">'+q.options.map((option,i)=>{
    const picture=q.type==='goods'?sprite([0,1,3][i]):q.type==='basins'?basin(i):''
    return button('answer-'+i,picture+option,'answer')
  }).join('')+'</div>'
}
function arrival() {
  const day=days[run.day], [name,role]=people[day.speaker], q=day.quiz
  const score=coinCount()
  const question=q && run.answer===-1
  const right=q && run.answer===q.answer
  let extra=''
  if(question) {
    extra='<section class="question"><div class="subtitle">'+sprite(8)+' Earn a seal</div><h3>'+q.prompt+'</h3>'+answerChoices(q)+'</section>'
  } else if(q) {
    extra='<section class="feedback '+(right?'correct':'')+'" role="status">'+(right?sprite(8):icon('book'))+'<p><b>'+(right?'Seal earned! ':'The crew explains. ')+'</b>'+q.why+'</p></section>'
  }
  const continueLabel=complete()?'See results':'Day '+(run.best.indexOf(null)+1)
  showDialog('arrival','Delivered to Rome',
    '<div class="receipt">'+dayCoins(score)+'<span>Day '+(run.day+1)+' · '+(score===3?'Perfect load':score+' of 3 coins')+'</span></div>'+
    '<div class="speaker">'+portrait(day.speaker)+'<div><h3>'+name+' <span>· '+role+'</span></h3><p>“'+day.line+'”</p></div></div>'+
    extra+
    (question?'':'<div class="foot-links">'+(score<3?button('retry','Repack','minor'):'')+button('advance',continueLabel+icon('right'))+'</div>'),false)
}

function answer(index) {
  const quiz=days[run.day].quiz
  if (!quiz||run.answer!==-1||!quiz.options[index]) return
  run.answer=index
  if(index===quiz.answer) {
    run.seals|=1<<run.day
    chime('yes')
  } else chime('undo')
  save()
  arrival()
}

function ending() {
  const coins=sumCoins(), seals=sumSeals()
  const rank=coins===30 && seals===5?'Master of Portus':coins>=26?'Harbor master':coins>=18?'River captain':'Barge skipper'
  showDialog('end','Rome is fed!',
    '<div class="crew">'+people.map((_,i)=>portrait(i)).join('')+'</div>'+
    '<h3>'+rank+'</h3>'+
    '<p>Ten barges made it up the Tiber. Tertia’s ovens are hot, the warehouses are stocked, and Felix has saved you a seat on the next trip.</p>'+
    '<div class="end-stats"><span>'+sprite(6)+' '+coins+' / 30 coins</span><span>'+sprite(8)+' '+seals+' / 5 seals</span></div>'+
    '<p class="aside">'+(coins===30 && seals===5?'Every coin and seal is yours. Your journal holds all ten stories.':'Replay any delivery in your journal to collect missing coins and seals.')+'</p>'+
    '<div class="foot-links">'+button('journal',icon('book')+' Journal','minor')+button('restart','Play again')+'</div>',false)
}

function newGame() {
  showDialog('confirm','A new voyage?',
    '<p>Starting over clears this voyage’s coins, seals and journal. You’ll return to day one.</p><div class="foot-links">'+
    button('keep','Keep playing','minor')+button('new','Start over')+'</div>')
}
modal.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
modal.addEventListener('click',e=>{
  if (e.target===modal) {
    const b=modal.getBoundingClientRect()
    if (e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom) dismiss()
    return
  }
  const btn=e.target.closest('[data-action]')
  if(!btn) return
  const [action,n]=btn.dataset.action.split('-')
  switch(action) {
    case 'close': dismiss(); break
    case 'answer': answer(Number(n)); break
    case 'route': explore(Number(n)); break
    case 'retry': goToDay(run.day);break
    case 'advance':
      if (complete()) {run.phase='end';save();chime('end');ending()}
      else goToDay(run.best.indexOf(null))
      break
    case 'journal': journal();break
    case 'replay': if (complete()) goToDay(Number(n));break
    case 'restart': newGame();break
    case 'keep': run.phase==='end'?ending():closeDialog();break
    case 'new': run={...blank(),sound:run.sound};goToDay(0);break
  }
})

function toggleSound() {
  run.sound=!run.sound
  if (!run.sound) releaseSound()
  paintHeader()
  save()
  chime('grab')
  announce(run.sound?'Sound enabled':'Sound muted')
}
for(const [id,fn] of Object.entries({
  undo, rotate, reset:resetDeck, hint:showHint, sail, sound:toggleSound, help:guide, journal,
})) {
  $(id).addEventListener('click',()=>{if(movable())fn()})
}

document.addEventListener('keydown',e=>{
  if (!movable() || e.metaKey || e.altKey) return
  const key=e.key.toLowerCase()
  if (e.ctrlKey && key!=='z') return
  if (e.key==='Escape') {
    cancelDrag()
    selected=-1
    hint=null
    hideToast()
    paintDeck()
    paintTray()
    return
  }
  if (key==='r') { e.preventDefault();rotate();return }
  if (drag) return
  if (e.repeat && !key.startsWith('arrow')) return
  const commands={z:undo, h:showHint, m:toggleSound, s:sail, j:journal, '?':guide}
  if (Object.hasOwn(commands,key)) {
    e.preventDefault()
    commands[key]()
    return
  }
  if (/^[1-6]$/.test(key) && Number(key)<=placed.length) {
    e.preventDefault()
    choose(Number(key)-1)
    focusCell(cell)
    return
  }
  if (key.startsWith('arrow') && (selected>=0 || e.target.matches('.cell'))) {
    e.preventDefault()
    const x=cell%deck.cols, y=Math.floor(cell/deck.cols)
    const dx=key==='arrowleft'?-1:key==='arrowright'?1:0
    const dy=key==='arrowup'?-1:key==='arrowdown'?1:0
    focusCell(clamp(y+dy,0,deck.rows-1)*deck.cols+clamp(x+dx,0,deck.cols-1))
  } else if (key==='enter' || key===' ') {
    if (e.target.matches('button,a,summary')) return
    e.preventDefault()
    if (hint) applyHint()
    else if (placed.every(Boolean) && e.target===document.body) sail()
    else if (e.target.matches('.cell') || selected!==-1) useCell(cell)
  }
})

restore()

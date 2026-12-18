// Optional integration check. It needs the Playwright library only when run.
// One offline page at a time. No server, browser profile or network access.
import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { makeDeck, solve, goods, occupied } from '../src/puzzles.mjs'
import { days } from '../src/story.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PORTUS_PLAYWRIGHT || 'playwright')
const compact = process.argv.includes('--inline')
const path = fileURLToPath(new URL(compact?'../output/inline.html':'../index.html',import.meta.url))
const url = pathToFileURL(path).href
const folder = fileURLToPath(new URL('../output/playwright',import.meta.url))
if (process.argv.includes('--screenshots')) mkdirSync(folder,{recursive:true})
const browser = await chromium.launch({
  headless:true, executablePath:process.env.PORTUS_CHROME || undefined,
  args:['--disable-gpu','--renderer-process-limit=1'],
})
const problems = []
const saveImage = async (page,name) => {
  if (process.argv.includes('--screenshots')) {
    await page.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
    await page.screenshot({path:resolve(folder,name+'.png'),fullPage:true})
  }
}
const pageFor = async (viewport, mobile=false, reduced=false, blockStorage=false) => {
  const p=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile,offline:true,
    reducedMotion:reduced?'reduce':'no-preference'})
  p.setDefaultTimeout(3500)
  p.on('pageerror',error=>{problems.push(error.message);console.error(error)})
  p.on('console',msg=>{if(msg.type()==='error')problems.push(msg.text().slice(0,300))})
  p.on('request',req=>{if(!req.url().startsWith('file:')&&!req.url().startsWith('data:')) problems.push('Unexpected request to '+req.url().slice(0,100))})
  if(blockStorage)await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Storage unavailable')}}))
  await p.goto(url)
  await p.evaluate(()=>document.fonts.ready)
  await p.locator('[data-load="0"]').waitFor()
  return p
}

async function checkBoxes(page,description) {
  const issues = await page.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect()
    const errors=[]
    const all=sel=>Array.from(document.querySelectorAll(sel))
    const box=sel=>rect(document.querySelector(sel))
    const collides=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1
    const pairs=(a,b)=>{if(collides(box(a),box(b)))errors.push(a+' overlaps '+b)}
    for(const id of ['.hud','.identity','.utility','.calendar','#deck','#barge','.actions','.manifest','#mission','.instruction','#quay','#sail','.load-btn','.mini .piece','.actions button','.load-name','.instruction b','.instruction span']){
      for(const el of all(id)) {
        const r=rect(el)
        if (Math.round(r.bottom)>box('#portus').bottom+1 || r.left<-.5 || r.right>box('#portus').right+.5 || r.top<0) errors.push(id+' outside screen')
        if(el.scrollWidth>el.clientWidth+1 && !el.matches('.mini .piece,.load-btn,.hud'))errors.push(id+' overflows '+(el.scrollWidth-el.clientWidth)+'px horizontally')
        if(el.scrollHeight>el.clientHeight+2 && !el.matches('.load-btn,.hud,.actions,.mini .piece,.load-name'))errors.push(id+' overflows '+(el.scrollHeight-el.clientHeight)+'px vertically')
      }
    }
    for(const [a,b] of [['.hud','#barge'],['.hud','.manifest'],['.calendar','.identity'],['.calendar','.utility'],['#barge','.manifest'],['.actions','.manifest'],['#barge','.actions'],['.instruction','#mission'],['.instruction','#quay'],['#quay','#sail']])pairs(a,b)
    for(const b of all('.load-btn')) {
      const r=rect(b.querySelector('.piece'))
      if(r.width<12||r.height<12)errors.push('tiny piece')
      if(r.bottom>rect(b).bottom+.5)errors.push('piece outside button')
      if (Math.round(rect(b.querySelector('.load-name')).bottom)>box('#sail').top)errors.push('label crosses sail')
    }
    return [...new Set(errors)]
  })
  if(issues.length)problems.push(description+' '+issues.join(', '))
}

async function inputChecks() {
  const page=await pageFor({width:1366,height:768})
  const get=sel=>page.locator(sel)
  const press=k=>page.keyboard.press(k)
  const clicked=sel=>get(sel).click()
  const pick=i=>get('.load-btn').nth(i)
  const cell=n=>get('[data-cell="'+n+'"]')
  const loaded=()=>get('.loaded').count()
  const canSail=()=>get('#sail').isEnabled()
  const storage=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('portus-v1')))
  assert.equal(await canSail(),false)
  assert.equal(await get('.cell').count(),24)
  await clicked('#help')
  await saveImage(page,'guide')
  await press('Escape')
  assert.equal(await get('#modal').isVisible(),false)
  await clicked('#sound')
  assert.equal((await storage()).sound,false)
  await clicked('#sound')
  await pick(0).dragTo(cell(1),{steps:10})
  assert.equal(await loaded(),1,'Drag did not load grain')
  assert.equal(await get('#stowed .coin-mark').count(),1)
  await saveImage(page,'pickup')
  await page.reload()
  assert.equal(await loaded(),1,'Board did not persist')
  await clicked('#undo')
  assert.equal(await loaded(),0,'Saved undo failed')
  await press('2');await press('r');await press('ArrowRight');await press('Enter')
  assert.equal(await loaded(),1)
  assert.equal((await storage()).board.turns[1],1)
  await clicked('#reset')
  assert.equal(await loaded(),0)
  await press('z')
  assert.equal(await loaded(),1,'Reset cannot be undone')
  await clicked('#reset')
  await pick(0).click()
  await cell(7).click()
  assert.equal(await loaded(),1)
  await pick(2).click()
  await cell(7).click()
  assert.equal(await loaded(),1,'Overlapping cargo was placed')
  await press('Escape')
  await cell(7).dragTo(cell(23),{steps:12})
  assert.equal(await loaded(),1)
  assert.match(await cell(23).getAttribute('aria-label'),/Grain/)
  await cell(23).dragTo(pick(0),{steps:8})
  assert.equal(await loaded(),0)
  // A valid two-coin delivery can sail. Retrying it must keep those two
  // coins in the bank and award just the extra coin on a perfect repack.
  for (const [id,n] of [0,20,3,22].entries()) {
    await pick(id).click()
    await cell(n).click()
  }
  assert.equal(await get('#stowed .coin-mark').count(),2)
  await press('s')
  await page.waitForSelector('.arrival[open]')
  assert.equal((await storage()).best[0],2)
  await clicked('[data-action="retry"]')
  assert.equal(await loaded(),0)
  assert.equal(await get('#total').innerText(),'2 / 30')
  await clicked('#hint')
  assert.ok(await get('.hinted').isVisible())
  await clicked('#hint')
  assert.equal(await loaded(),1)
  const id=(await storage()).board.pieces.findIndex(Boolean)
  await pick(id).click()
  assert.equal(await loaded(),0)
  await press('Escape')
  await clicked('#undo')
  assert.equal(await loaded(),1)
  for (let i=0;i<6;i++)await press('h')
  assert.equal(await canSail(),true)
  await clicked('#sail')
  await page.waitForSelector('.arrival[open]')
  assert.equal((await storage()).best[0],3)
  assert.equal(await get('#total').innerText(),'3 / 30')
  await page.reload()
  await page.waitForSelector('.arrival[open]')
  await clicked('[data-action="advance"]')
  await clicked('#journal')
  await clicked('.routes summary')
  for (const [index,expected] of ['Cádiz','Tunis','Nile'].entries()) {
    await clicked('[data-action="route-'+index+'"]')
    assert.ok((await get('.route-note').innerText()).includes(expected))
  }
  await clicked('.routes summary')
  await clicked('summary.journal-item')
  await press('Escape')
  // An incomplete write or an unrecognizable set of turns must be recoverable.
  await page.evaluate(()=>localStorage.setItem('portus-v1','{'))
  await page.reload()
  assert.equal(await get('#mission').innerText(),days[0].title)
  await press('h')
  await press('h')
  assert.equal(await loaded(),1)
  await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('portus-v1'))
    data.board.turns[2]=700
    localStorage.setItem('portus-v1', JSON.stringify(data))
  })
  await page.reload()
  assert.equal(await loaded(),0)
  await page.close()
  console.log('Passed mouse drag, keyboard, loading and unloading, repacking, undo, hints, save, restore, damaged saves and guide checks')
}

async function touchDrag() {
  const page=await pageFor({width:390,height:844},true,true,true)
  const cdp=await page.context().newCDPSession(page)
  const src=await page.locator('.load-btn .piece').first().boundingBox(), dst=await page.locator('[data-cell="1"]').boundingBox()
  const dispatch=(type,ratio=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
    {x:(src.x+src.width*.75)*(1-ratio)+(dst.x+dst.width*.5)*ratio,y:(src.y+src.height*.25)*(1-ratio)+(dst.y+dst.height*.5)*ratio}
  ]})
  await dispatch('touchStart')
  for (let i=1;i<=8;i++)await dispatch('touchMove',i/8)
  await dispatch('touchEnd')
  assert.equal(await page.locator('.loaded').count(),1,'Touch drag failed')
  await page.locator('#undo').tap()
  assert.equal(await page.locator('.loaded').count(),0)
  await page.locator('#help').tap()
  assert.match(await page.locator('#modal .aside').innerText(),/unavailable/)
  await page.close()
  console.log('Passed actual touch drag with local storage disabled')
}

function centerCell(deck,spot) {
  const {cells,width,height}=deck.loads[spot.id].turns[spot.r]
  const distance=([x,y])=>(x-(width-1)/2)**2+(y-(height-1)/2)**2
  const [dx,dy]=cells.toSorted((a,b)=>distance(a)-distance(b)||b[1]-a[1]||b[0]-a[0])[0]
  return (spot.y+dy)*deck.cols+spot.x+dx
}

async function campaign(mobile=false) {
  const viewport = compact ? {width:mobile?360:728,height:844} : mobile?{width:390,height:844}:{width:1440,height:900}
  const page=await pageFor(viewport,mobile,mobile)
  const prefix=mobile?'mobile':'desktop'
  const use=async sel=>{
    const locator=page.locator(sel)
    await (mobile?locator.tap():locator.click())
  }
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('portus-v1')))
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const metrics=async()=>{
    const {metrics}=await cdp.send('Performance.getMetrics')
    return Object.fromEntries(metrics.map(m=>[m.name,m.value]))
  }
  const info=m=>({heapMiB:(m.JSHeapUsedSize/1048576).toFixed(1),nodes:m.Nodes,jsSeconds:m.ScriptDuration.toFixed(3),layoutSec:m.LayoutDuration.toFixed(3),listeners:m.JSEventListeners})
  const first=await metrics()
  for(let i=0;i<days.length;i++){
    const deck=makeDeck(i), plan=solve(deck)
    const title=await page.locator('#mission').innerText()
    assert.equal(title,days[i].title)
    await checkBoxes(page,prefix+' day '+(i+1))
    if([0,2,7,9].includes(i))await saveImage(page,prefix+'-'+(i+1))
    for (const p of plan) {
      await use('[data-load="'+p.id+'"]')
      for(let j=0;j<p.r;j++){
        if(mobile) await use('#rotate')
        else await page.keyboard.press('r')
      }
      const n=centerCell(deck,p)
      await use('[data-cell="'+n+'"]')
      const board=(await state()).board
      assert.equal(board.pieces[p.id],p.mask,'Day '+(i+1)+', '+goods[deck.loads[p.id].kind][0]+' was not placed at '+n)
      assert.equal(board.pieces.filter(Boolean).length,p.id+1)
      assert.ok(occupied(plan.slice(0,p.id+1)) >= 1)
    }
    assert.equal(await page.locator('.coin-mark').count(),3)
    if (i===9||i===4)await saveImage(page,prefix+'-'+(i+1)+'-loaded')
    await use('#sail')
    await page.waitForSelector('.arrival[open]')
    if(days[i].quiz){
      await saveImage(page,prefix+'-quiz-'+(i+1))
      const q=days[i].quiz
      const wrong=i===3 && mobile
      await use('[data-action="answer-'+(wrong?(q.answer+1)%q.options.length:q.answer)+'"]')
      if(i===1)await page.reload()
      assert.equal(await page.locator('.feedback.correct').count(),wrong?0:1)
    }
    await use('[data-action="advance"]')
    console.log(prefix,'day '+(i+1), 'passed')
  }
  await page.waitForSelector('.end[open]')
  assert.equal((await state()).best.reduce((a,b)=>a+b,0),30)
  assert.match(await page.locator('.end-stats').innerText(),mobile?/4 \/ 5 seals/:/5 \/ 5 seals/)
  await saveImage(page,prefix+'-end')
  await page.reload()
  assert.equal(await page.locator('.end[open]').count(),1)
  await use('[data-action=journal]')
  assert.equal(await page.locator('details.entry').count(),10)
  await page.locator('summary.journal-item').nth(3).click()
  await saveImage(page,prefix+'-journal')
  await use('[data-action="replay-3"]')
  for(let i=0;i<8;i++) await page.keyboard.press('h')
  await use('#sail')
  await use('[data-action="answer-0"]')
  await use('[data-action="advance"]')
  assert.match(await page.locator('.end-stats').innerText(),/5 \/ 5 seals/)
  await use('[data-action=restart]')
  await use('[data-action=keep]')
  assert.equal(await page.locator('.end[open]').count(),1)
  await use('[data-action=restart]')
  await use('[data-action=new]')
  assert.equal(await page.locator('#mission').innerText(),days[0].title)
  assert.equal((await state()).best.filter(n=>n!==null).length,0)
  await page.waitForTimeout(600)
  const after=await metrics()
  await page.waitForTimeout(1500)
  const idle=await metrics()
  console.log(prefix,'measured',info(first),info(after),'idle page script ms',((idle.ScriptDuration-after.ScriptDuration)*1000).toFixed(2))
  await page.close()
}
async function sizeChecks() {
  const p=await pageFor({width:1280,height:800},false,true)
  const sizes=[
    [320,568], [360,640], [375,667], [390,760], [393,852], [414,896], [432,922], [480,700],
    [535,776], [560,780], [600,820], [640,480], [667,375], [680,450], [712,840], [728,570],
    [728,860], [768,1024], [810,690], [820,1180], [844,390], [852,540], [896,414], [914,690],
    [960,600], [1024,768], [1024,1366], [1080,900], [1100,720], [1280,720], [1366,768], [1440,900],
    [1536,864], [1680,1050], [1920,1080], [2000,880]
  ]
  for (let i=0;i<10;i++) {
    if ([0,2,9].includes(i)) {
      for(const [width,height] of sizes) {
        await p.setViewportSize({width,height})
        await checkBoxes(p,width+'x'+height+' day '+(i+1))
      }
    }
    if (i===9) break
    await p.setViewportSize({width:1080,height:780})
    for(let n=0;n<makeDeck(i).loads.length*2;n++)await p.keyboard.press('h')
    await p.locator('#sail').click()
    if(days[i].quiz)await p.locator('[data-action="answer-'+days[i].quiz.answer+'"]').click()
    await p.locator('[data-action=advance]').click()
  }
  await p.close()
  console.log(sizes.length*3,'layout checks')
}
try {
  if(process.argv.includes('--sizes')){
    await sizeChecks()
  } else {
  if(!process.argv.includes('--skip-mouse')) await inputChecks()
  await touchDrag()
  if (!process.argv.includes('--quick')) {
    await campaign(false)
    await campaign(true)
  }
  }
  if (problems.length)throw Error(problems.join('\n'))
  console.log('All browser checks passed')
} finally {
  await browser.close()
}

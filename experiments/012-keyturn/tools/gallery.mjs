// Photographs every screen at the phone's sizes, for looking at the interface as a whole.
//   node tools/gallery.mjs <out dir> [--only title,results] [--vp open,closed,open-tall] [--sheets 0]
// 'title' means that scene and every title-...; 'title=' only the one. Needs the browser daemon (tools/ktd.mjs). Pictures are <scene>@<size>.png, contact sheets are sheet-<size>-<n>.png.
import fs from 'node:fs';
import path from 'node:path';
const PORT = process.env.KT_PORT || 4790, ENGINE = process.env.KT_ENGINE || 'chrome', [, , dir = 'shots/gallery', ...rest] = process.argv, flag = {};
for (let i = 0; i < rest.length; i += 2) flag[rest[i].slice(2)] = rest[i + 1];
const VPS = (flag.vp || 'open,closed,open-tall').split(','), SIZE = { open: [890, 626], 'open-tall': [626, 890], closed: [466, 678], 'open-safari': [890, 540], 'closed-safari': [382, 580] };
const kt = async (op, id, body = {}) => { const r = await fetch(`http://127.0.0.1:${PORT}/_/${op}/${id}`, { method: 'POST', body: JSON.stringify(body) }).then((q) => q.json()); if (r.error) throw new Error(`${op} ${id}: ${r.error}`); return r.value ?? r; };
const M = (q, js) => ({ url: `game/dev/menus.html?portraits=1&${q}`, ready: 'window.portraitsDone', js });
const TIP = (s, q) => ({ ...M('p=mid&s=' + s, `[...document.querySelectorAll('${q}')].find((e)=>e.getClientRects().length).click()`), each: true }); // a tip closes when the window changes size
// The real game, with a hand-made moment in it.
const BOOTED = 'window.__booted&&__kt.app.portraits.size>0'; // the cards show the rendered units
const G = (js, tut) => ({ url: 'game/index.html?dev=1&manual=1', ready: BOOTED, js: `(()=>{const k=window.__kt,a=k.app;${tut ? '' : 'k.unlockAll();a.profile.deck=["rifle","rocket","bastion","hailstorm","dingo","kestrel"];'}${js}})()` });
const FIGHT = `k.start('op7','veteran');k.step(200);const m=a.match,s=m.sim,I=(c)=>s.issue(0,c);m.me.credits=900;for(const b of ['barracks','factory','airfield'])I({t:'build',structure:b});k.step(9000);
  for(const u of ['harvester','rifle','bastion','rocket','dingo','kestrel']){m.me.credits=900;I({t:'deploy',unit:u});k.step(4000);}
  const ks=s.map.keys;s.army(0).forEach((u,i)=>I({t:'move',ids:[u.id],cell:ks[i%ks.length]}));k.step(9000);m.me.credits=75;`;
// The loading screen, saying one of the things it can say.
const CURTAIN = (text, button, stuck) => `const c=document.getElementById('curtain');c.style.cssText='transition:none;--done:.4';c.classList.remove('off');c.classList.toggle('stuck',${!!stuck});document.getElementById('curtain-note').textContent='${text}';document.getElementById('curtain-reload').hidden=${!button};`;
const SCENES = {
  'title-new': M('p=new&s=title'), 'title-returning': M('p=mid&s=title'), 'title-saved': M('p=mid&s=title&saved=1'), 'title-unsaved': M('p=new&s=title', `app.progressOk=false;menus.show('title')`),
  campaign: M('p=mid&s=campaign'), 'campaign-locked': M('p=mid&s=campaign', `[...document.querySelectorAll('[data-op=op9]')].find((e)=>e.offsetParent)?.click()`), 'campaign-saved': M('p=mid&s=campaign&saved=1'), 'campaign-new': M('p=new&s=campaign'),
  'campaign-first': M('p=mid&s=campaign', `document.querySelector('[data-op=op1]').click()`), 'campaign-map': TIP('campaign', '.d-name .more'), 'campaign-rival': TIP('campaign', '.rival-row'), 'campaign-restart': M('p=mid&s=campaign&saved=1', `document.querySelector('.dossier .btn').click()`),
  loadout: M('p=mid&s=loadout'), 'loadout-swap': M('p=mid&s=loadout', `document.querySelector('.tile[data-id=marksman]')?.click()`), 'loadout-commander': M('p=mid&s=loadout', `document.querySelector('.tile[data-id=okoro]')?.click()`), 'loadout-locked': M('p=mid&s=loadout', `document.querySelector('.tile.locked')?.click()`), 'loadout-armed': M('p=mid&s=loadout', `document.querySelectorAll('.slot')[2].click()`), 'loadout-back': M('p=mid&s=results&case=win', `menus.go('loadout',{back:true,pick:{unit:'aegis'}})`), 'loadout-new': M('p=new&s=loadout'), 'loadout-tip': TIP('loadout', '.clash,.name .more'),
  ladder: M('p=mid&s=ladder'), 'ladder-new': M('p=new&s=ladder'), 'ladder-one': M('p=mid&s=title', `app.profile.ladder.history=app.profile.ladder.history.slice(-1);menus.show('ladder')`), 'ladder-rival': TIP('ladder', '.facing button'), 'ladder-saved': M('p=mid&s=title&saved=1', `app.savedInfo={mode:'ladder',opp:{rating:1190,rivalId:'kozlov',mapId:'flats'}};menus.show('ladder')`), settings: M('p=mid&s=settings&hub=1'), 'settings-back': M('p=mid&s=settings'), 'settings-erase': M('p=mid&s=settings&hub=1', `[...document.querySelectorAll('button')].find((b)=>/reset|erase/i.test(b.textContent))?.click()`),
  howto: M('p=mid&s=howto'), ...Object.fromEntries(['credits', 'units', 'controls'].map((t) => ['howto-' + t, M('p=mid&s=howto', `document.querySelectorAll('[data-tab=${t}]').forEach((b)=>b.offsetParent&&b.click())`)])),
  pause: G(FIGHT + `m.pause('user');`), 'pause-ask': G(FIGHT + `m.pause('user');setTimeout(()=>document.querySelectorAll('.pause .btn')[1].click(),450);`), 'pause-ladder': M('p=mid&s=pause&ladder=1'),
  'results-board': G(FIGHT + `k.step(100);s.hurtBase(1,5000,0,'missile');k.step(6000);`), 'results-defeat': G(FIGHT + `k.step(100);a.profile.ops.op7={medals:[0,0,0],best:0,tries:1,losses:1};s.hurtBase(0,5000,1,'missile');k.step(6000);`),
  'results-win': M('p=mid&s=results&case=win'), 'results-again': M('p=mid&s=results&case=again'), 'results-loss': M('p=mid&s=results&case=loss'), 'results-easier': M('p=mid&s=results&case=loss&losses=2'), 'results-last': M('p=complete&s=results&case=last'), 'results-ladder-win': M('p=mid&s=results&case=ladder-win'), 'results-ladder-loss': M('p=mid&s=results&case=ladder-loss'),
  ask: M('p=mid&s=campaign&saved=1', `menus.ask({title:'Match ended',text:'It was ended in another tab.',yes:'Open campaign',no:'Close'},()=>{})`),
  loading: G(CURTAIN('Loading')), 'loading-slow': G(CURTAIN('Still loading.', 1)), 'loading-failed': G(CURTAIN('Part of the game did not load. Check your connection, then reload.', 1, 1)),
  'no-picture': G(`k.start('op7','veteran');k.step(4000);Object.defineProperty(a.view,'lost',{value:true});a.picture();`),
  versus: G(`k.start('op7','veteran');a.match.pause=()=>{};a.intro.t=99;`), tutorial: G(`k.start('op1','veteran');k.step(4000);`, 1), 'tutorial-key': G(`k.start('op1','veteran');k.step(1000);a.match.playCard('rifle');k.step(9000);`, 1), 'tutorial-icons': G(`k.start('op1','veteran');k.step(400);const m=a.match,t=a.tutorial;m.me.credits=300;m.playCard('rifle');k.step(9000);m.clearSelection();t.i=t.steps.length;t.start({hold:1,...t.tips.find((q)=>q.id==='icons')});k.step(300);`, 1),
  battle: G(FIGHT + `k.step(100);`), 'battle-selected': G(FIGHT + `m.selectAll?.();k.step(100);`), 'battle-info': G(FIGHT + `a.hud.showInfo('rocket');k.step(100);`), 'battle-income': G(FIGHT + `a.hud.toggleIncome();k.step(100);`), 'battle-start': G(`k.start('op7','veteran');k.step(500);`), 'battle-next': G(`k.start('op7','veteran');k.step(500);a.match.me.credits=60;a.match.playCard('bastion');k.step(1500);`), 'battle-aim': G(FIGHT + `m.me.credits=300;m.me.abilityCd=0;m.tapAbility();k.step(100);`),
  'battle-last-seconds': G(FIGHT + `s.s.silo.t=6;k.step(300);`), 'battle-launch': G(FIGHT + `s.s.keys.forEach((q,i)=>q.owner=i<3?0:1);s.s.silo.t=0.05;k.step(1400);`), 'battle-hit': G(FIGHT + `s.s.keys.forEach((q,i)=>q.owner=i<3?1:0);s.s.silo.t=0.05;for(let i=0;i<60&&m.me.baseHp===m.me.baseMax;i++)k.step(200);k.step(700);`),
  'battle-alarm': G(FIGHT + `s.s.keys.forEach((q,i)=>q.owner=i<3?0:1);s.s.keys[1].turner=1;s.s.keys[1].turn=.5;s.s.keys[4].jam=5;m.me.abilityCd=12.4;m.me.baseHp=700;a.hud.toast('Your base is under attack',2.2,'bad');k.step(50);`), 'battle-tied': G(FIGHT + `s.s.keys.forEach((q,i)=>q.owner=i<2?0:i<4?1:-1);k.step(50);`),
  'battle-toast': G(FIGHT + `a.hud.toast('There is no room beside your base');k.step(200);`),
};
const names = Object.keys(SCENES).filter((n) => !flag.only || flag.only.split(',').some((o) => n === o.replace(/=$/, '') || n.startsWith(o + '-') || (o.endsWith('*') && n.startsWith(o.slice(0, -1)))));
fs.mkdirSync(dir, { recursive: true });
const bad = [];
async function worker(id, list) {
  await kt('open', id, { vp: VPS[0], engine: ENGINE });
  for (let n; (n = list.shift()); ) {
    const s = SCENES[n];
    try {
      await kt('resize', id, { vp: VPS[0] });
      await kt('eval', id, { js: `(localStorage.clear(),setTimeout(()=>location.href='/${s.url}&n=${n}',20),1)` }); await kt('wait', id, { ms: 400 });
      for (let i = 0; i < 60; i++) { if (await kt('eval', id, { js: `!!(location.search.includes('n=${n}')&&(${s.ready}))` }).catch(() => false)) break; await kt('wait', id, { ms: 250 }); }
      const act = () => kt('eval', id, { js: `(()=>{${s.js};return 1})()` });
      if (s.js && !s.each) await act();
      await kt('wait', id, { ms: /results/.test(n) ? 4200 : 500 });
      for (const vp of VPS) {
        await kt('resize', id, { vp });
        if (s.ready === BOOTED) await kt('eval', id, { js: `(()=>{const a=window.__kt.app;if(a.match?.paused&&${!/pause/.test(n)}){a.match.resume();a.hud?.update?.(0.01);}window.__kt.render();return 1})()` }).catch(() => {});
        if (s.each) await act();
        await kt('wait', id, { ms: 450 });
        await kt('shot', id, { path: path.resolve(dir, `${n}@${vp}.png`) });
      }
      const { logs } = await kt('logs', id); if (logs?.length) bad.push(n + ': ' + logs.join(' | ').slice(0, 300));
    } catch (e) { bad.push(n + ': ' + e.message.slice(0, 300)); }
  }
  await kt('close', id);
}
const todo = [...names]; await Promise.all(['gal1', 'gal2'].map((id) => worker(id + process.pid, todo)));
if (flag.sheets !== '0') {
  const id = 'sheet' + process.pid, rel = path.relative(process.cwd(), path.resolve(dir));
  await kt('open', id, { vp: '1500x1100' });
  for (const vp of VPS) {
    const [w, hgt] = SIZE[vp] || vp.split('x').map(Number), cols = w > hgt ? 3 : 5, tw = Math.floor(1500 / cols) - 8, th = Math.round((tw * hgt) / w) + 20, rows = Math.max(1, Math.floor(1300 / th)), per = cols * rows;
    for (let p = 0; p * per < names.length; p++) {
      const html = names.slice(p * per, (p + 1) * per).map((n) => `<figure style="margin:0"><figcaption style="height:20px">${n}</figcaption><img width="${tw}" src="/${rel}/${n}@${vp}.png?${Date.now()}"></figure>`).join('');
      await kt('resize', id, { vp: `1500x${rows * (th + 6)}` });
      await kt('eval', id, { js: `(async()=>{document.head.innerHTML='';document.body.innerHTML=${JSON.stringify(`<div style="position:fixed;inset:0;background:#fff;color:#000;font:14px sans-serif;display:grid;grid-template-columns:repeat(${cols},${tw}px);gap:6px 8px;align-content:start">${html}</div>`)};await Promise.all([...document.images].map((i)=>i.decode().catch(()=>{})));return 1})()` });
      await kt('shot', id, { path: path.resolve(dir, `sheet-${vp}-${p + 1}.png`) });
    }
  }
  await kt('close', id);
}
console.log(`${names.length} scenes at ${VPS.join(', ')} in ${dir}` + (bad.length ? '\nPROBLEMS\n' + bad.join('\n') : ''));

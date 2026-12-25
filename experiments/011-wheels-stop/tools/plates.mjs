// Makes the still pictures behind the pages after a flight in dev/ui.html: real landings and real crashes in the real game, one in every shape of a window. Anew whenever the camera or the look of these pages has changed.
// node tools/plates.mjs [land|bright|crash|night ...] [--shape desk,open,hand,book,low]      half a minute for one flight in all shapes
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHAPES, words } from './ui-pages.mjs';

/** A concrete runway at dawn, white letters. A lakebed at noon, ink ones. A crash by day, and one by night, where the buttons need the lighter fill. */
const FLIGHTS = {
  land: { id: 'sts-41b', from: 'final', bot: '"expert"', seed: 1 }, bright: { id: 'sts-26', timeOfDay: 12.5, bot: '"novice"', seed: 9 },
  crash: { id: 'sts-49', from: 'final', timeOfDay: 9, bot: '(s, c) => { c.pitch = 0; }' }, night: { id: 'sts-8', bot: '(s, c) => { c.pitch = -0.2; }' },
};
const PLAY = fileURLToPath(new URL('./play.mjs', import.meta.url)), DIR = new URL('../dev/plates/', import.meta.url), QUALITY = 0.7;
function play(...cmd) { const r = spawnSync(process.execPath, [PLAY, '--name', 'plates', ...cmd], { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status || r.stdout.startsWith('ERROR')) throw new Error(r.stderr || r.stdout); return r.stdout.trim(); }
const fly = ({ id, from, timeOfDay, bot, seed }) => `(async () => {
  const { missionById, flownFrom } = await import('/src/game/missions.js'), m = { ...missionById('${id}')${timeOfDay ? `, timeOfDay: ${timeOfDay}` : ''} }, { app } = __ws; __ws.manual(true); if (app.mode !== 'menu') { app.quit(); __ws.advance(0.1); }
  app.fly(${from ? `flownFrom(m, '${from}')` : 'm'}); for (let i = 0; i < 60 && app.loading; i++) app.loop.advance(1 / 60, { render: false }); await __ws.bot(${bot}, ${seed}); __ws.until((s, a) => a.mode === 'ended' || a.mode === 'result');
  app.loop.advance(9); if (app.mode === 'ended') app.showResult(); app.loop.advance(0.1); return app.ui.screen; })()`;
const picture = `(() => { const { app } = __ws, stage = app.stage(); for (let i = 0; i < 4; i++) app.loop.advance(0.5); if (stage.freeze.active) stage.freeze.render(stage.renderer); else stage.draw(); return stage.renderer.domElement.toDataURL('image/jpeg', ${QUALITY}); })()`;

const { names, shapes } = words(), wanted = names.length ? names : Object.keys(FLIGHTS), all = shapes.length ? shapes : Object.keys(SHAPES);
for (const group of [all.filter((s) => s !== 'desk'), all.filter((s) => s === 'desk')].filter((g) => g.length)) {
  const desk = group[0] === 'desk'; play('start', '--size', SHAPES[group[0]].join('x'), '--url', `?q=high${desk ? '' : '&touch=1'}`, '--dpr', desk ? '1' : '1.5', ...(desk ? [] : ['--touch']));
  try {
    for (const name of wanted) {
      const page = play('eval', fly(FLIGHTS[name]));
      for (const shape of group) { play('size', SHAPES[shape].join('x'), ',', 'wait', '300'); const jpg = Buffer.from(play('eval', picture).split(',')[1], 'base64'); fs.writeFileSync(new URL(`${name}-${shape}.jpg`, DIR), jpg); console.log(`${name}-${shape}.jpg ${page} ${Math.round(jpg.length / 1024)} KB`); }
    }
    const errors = play('logs').split('\n').filter((l) => /^\[(error|pageerror)/.test(l)); if (errors.length) { console.log(errors.join('\n')); process.exitCode = 1; }
  } finally { play('stop'); }
}

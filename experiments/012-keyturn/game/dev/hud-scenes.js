// Repeatable HUD situations for screenshots: import and call from the sandbox.
export const scenes = {
  start(k) { k.step(1500); },
  mid(k) {
    k.build(); k.rich(75); const m = k.match, s = m.sim.s;
    for (const [t, c] of [['rifle', 24], ['bastion', 45], ['wasp', 36], ['rocket', 55]]) k.spawn(t, c);
    for (const [t, c] of [['rifle', 50], ['dingo', 60], ['bastion', 29]]) k.spawn(t, c, 1);
    k.spawn('harvester', 12);
    s.keys[0].owner = 0; s.keys[1].owner = 1; if (s.keys[2]) { s.keys[2].owner = 0; }
    if (s.keys[3]) { s.keys[3].turner = 1; s.keys[3].turn = 0.6; } if (s.keys[4]) s.keys[4].jam = 5;
    m.foe.baseHp = 1000; m.me.baseHp = 1640; s.silo.t = 37; m.me.cd.barracks = 1.2; m.me.cdMax.barracks = 2.5;
    m.issue({ t: 'queue', unit: 'kestrel', to: -1 }); k.hud.update(0); k.hud.update(0.3); k.render();
  },
  hot(k) { scenes.mid(k); k.match.sim.s.silo.t = 6.4; k.match.sim.s.keys[0].owner = 1; k.match.me.abilityCd = 0; k.rich(200); k.hud.update(0.3); k.render(); },
  coach(k, at, text, button) { k.step(1500); k.hud.coach({ at, text, button, onButton() { k.log.push('button'); } }); k.match.ui.hint = at.startsWith('cell') ? { cells: [+at.slice(5)] } : null; k.render(); },
  flight(k) { scenes.mid(k); const q = k.match.sim.s.silo; k.match.sim.s.keys[0].owner = 1; q.t = 0.01; k.step(150); },
  build(k) { k.step(500); k.rich(75); k.match.playCard('bastion'); k.step(1200); k.match.playCard('rifle'); k.step(100); k.hud.showInfo('rocket'); k.hud.update(0.3); },
  armed(k) { scenes.hot(k); k.step(1500); k.match.tapAbility(); k.render(); },
  over(k) { scenes.mid(k); const s = k.match.sim; s.hurtBase(1, 5000, 0, 'missile'); k.step(700); },
};

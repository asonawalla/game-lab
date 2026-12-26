// Hooks for automated playtests (?dev=1). With &manual=1 the game only moves when told to.
import { UNITS, RULES } from './sim/data.js';
import { OPS, opById } from './meta/campaign.js';
import { COMBAT_UNITS, COMMANDERS } from './sim/data.js';

export function attachDev(app, manual) {
  const r = (p) => (p ? [Math.round(p.x), Math.round(p.y)] : null);
  const mid = (el) => { const b = el?.getBoundingClientRect(); return b && b.width ? [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] : null; };
  const kt = (window.__kt = {
    app,
    get match() { return app.match; },
    render() { if (manual) { app.dirty = true; app.frame(0); } },
    // Advance the clock in small frames, drawing only the last one.
    step(ms) {
      const n = Math.max(1, Math.round(ms / 50)), v = app.view;
      for (let i = 0; i < n; i++) { v.mute = i < n - 1; app.frame(ms / n / 1000); }
      v.mute = false;
      return kt.brief();
    },
    cellXY(id) { return r(app.view.project(id)); },
    brief() {
      const m = app.match; if (!m) return 'screen: ' + app.menus.current;
      const s = m.sim.s;
      return `t=${m.sim.time.toFixed(1)} ${s.silo.phase} ${s.silo.t.toFixed(1)}s keys us/them ${m.sim.keyCount(0)}/${m.sim.keyCount(1)} of ${s.keys.length} base ${Math.round(m.me.baseHp)}/${Math.round(m.foe.baseHp)} credits ${Math.floor(m.me.credits)} (+${m.sim.incomeRate(0).toFixed(1)}/s)${m.paused ? ' PAUSED:' + m.pauseReason : ''}${s.over ? ' OVER winner=' + s.over.winner : ''}`;
    },
    // What a player can see, with the screen position of everything tappable.
    state() {
      const m = app.match;
      const buttons = [...document.querySelectorAll('button, [role=button], a[href], input, .versus')].filter((b) => b.offsetParent !== null || b.getClientRects().length)
        .map((b) => ({ label: (b.getAttribute('aria-label') || b.textContent || b.type || '').trim().replace(/\s+/g, ' ').slice(0, 60), at: mid(b), off: b.disabled || undefined })).filter((b) => b.at);
      const out = { screen: m ? (m.paused ? 'pause' : 'match') : app.menus.current, size: [app.size.w, app.size.h, app.size.layout], buttons };
      if (!m) return JSON.stringify(out);
      const sim = m.sim, s = sim.s, unit = (u) => ({ id: u.id, type: u.type, hp: Math.round((100 * u.hp) / u.maxHp) + '%', cell: u.cell, at: r(app.view.projectUnit(u.id)), doing: u.stun > 0 ? 'stunned' : u.order.k + (u.order.k === 'attack' ? ':' + u.order.id : u.to >= 0 ? '->' + u.order.cell : ''), ...(m.selection.has(u.id) ? { selected: true } : {}), ...(u.rank ? { rank: u.rank } : {}) });
      Object.assign(out, {
        brief: kt.brief(),
        keys: s.keys.map((k) => ({ cell: k.cell, at: kt.cellXY(k.cell), owner: ['ours', 'theirs'][k.owner] || 'nobody', ...(k.turn ? { turning: k.turner ? 'to them' : 'to us' } : {}), ...(k.jam ? { jammed: +k.jam.toFixed(1) } : {}) })),
        ours: s.units.filter((u) => u.side === 0).map(unit), theirs: s.units.filter((u) => u.side === 1).map(unit),
        cards: m.me.deck.map((t) => { const c = m.cardState(t); return { unit: t, cost: c.cost, state: c.state, queued: c.queued || undefined }; }),
        harvesters: `${sim.harvesters(0)}/${RULES.harvester.max}`, ability: { name: m.commander.abilityName, cost: m.commander.cost, ...m.abilityState() },
        bases: sim.map.bases.map((b) => ({ cell: b, at: kt.cellXY(b) })), crate: s.crate.cell >= 0 ? { cell: s.crate.cell, at: kt.cellXY(s.crate.cell) } : null,
        overlay: [...document.querySelectorAll('[data-coach], .coach, .toast')].map((e) => e.textContent.trim()).filter(Boolean),
      });
      return JSON.stringify(out);
    },
    rules: () => JSON.stringify(Object.values(UNITS).map((u) => ({ id: u.id, name: u.name, cost: u.cost, hp: u.hp, range: u.range, secPerHex: u.move, dps: +(u.dmg / u.reload).toFixed(0), vs: u.vs, from: u.from, note: u.blurb }))),
    start(opId, diff) { app.startOp(opById(opId), diff); return kt.brief(); },
    ladder(rating) { app.profile.ladder.rating = rating; app.startLadder(); return kt.brief(); },
    unlockAll() { const p = app.profile; p.units = [...COMBAT_UNITS]; p.commanders = Object.keys(COMMANDERS); for (const o of OPS) p.ops[o.id] ||= { medals: [1, 0, 0], best: 150, tries: 1 }; app.save(); return 'ok'; },
  });
  window.__ktExpected = true;
}

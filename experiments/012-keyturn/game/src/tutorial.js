// The first mission, taught by doing. While a step holds, the enemy and the launch clock wait, but only so long:
// a player who overlooks the lesson, or fights on without it, gets a real match all the same.
//   steps: the way to the first launch, in order.
//   tips:  things worth knowing once the moment for them comes, in any order. A tip marked `now` may cut in, one whose
//          moment passes comes back once, and one the player has found out alone is never told.
import { dist } from './sim/hex.js';
import { COMMANDERS, UNITS } from './sim/data.js';

const READ = 12;     // seconds a tip with a button stays when nobody presses it
const PATIENCE = 45; // seconds the lesson may hold the match, all steps together
const SQUAD = 3;     // fighting units that show the player has got the idea
const SEEN = 3;      // seconds after which a tip whose moment passed has been read

export class Tutorial {
  constructor(match, hud) {
    this.m = match; this.hud = hud;
    const sim = match.sim, { bases, keys } = sim.map, power = COMMANDERS[match.me.commander].abilityName;
    this.home = [...keys].sort((a, b) => dist(a, bases[0]) - dist(b, bases[0]))[0];
    this.mid = keys.find((k) => dist(k, bases[0]) === dist(k, bases[1]));
    const held = () => sim.keyCount(0) > 0, first = () => ({ at: 'card:rifle', text: `Tap this card to buy a ${match.cardState('rifle').state === 'structure' ? 'Barracks and a ' : ''}Rifle Squad.` });
    this.steps = [
      { hold: 1, look: first, done: () => this.squad() || this.coming() || held() },
      { hold: 1, look: () => this.send(), done: held },
      { hold: 1, look: () => ({ at: 'clock', text: 'When the clock reaches zero, the side with more keys launches a missile.', button: 'Got it' }), max: READ },
      { hold: 1, look: () => (match.mode ? null : { at: 'harvester', text: 'Buy a harvester to earn credits faster.' }), // a question about the tap just made comes first
        done: () => sim.harvesters(0) > 0 || match.me.queue?.unit === 'harvester', max: 25 },
    ];
    this.tips = [
      { id: 'mid', max: 40, known: () => sim.keyCount(0) >= 2, when: () => !!this.squad() && match.mode?.k !== 'ability' && match.strike < 0 && this.leads(this.mid), look: () => ({ at: `cell:${this.mid}`, hint: this.mid, text: 'Take this key too, so that you hold more keys than the enemy.' }), done: () => sim.keyCount(0) >= 2 || this.sent(this.mid) != null },
      { id: 'power', now: 1, max: 14, known: () => match.me.stats.abilities > 0, when: () => match.abilityState().ready && this.foesOut() && sim.s.silo.phase === 'count' && sim.s.silo.t > 12, look: () => ({ at: 'ability', text: `Tap ${power}, then tap an enemy unit.` }), done: () => match.me.stats.abilities > 0 || match.abilityState().armed },
      { id: 'icons', hold: 1, max: READ, when: () => sim.s.silo.phase === 'count' && sim.s.silo.t > 14 && !match.mode && match.strike < 0 && match.cardState('rocket').state !== 'structure', look: () => ({ at: 'card:rocket', text: 'The green icons show what a unit is good against.', button: 'Got it' }) },
      // The first hit is worth watching, so this waits until the smoke clears and the news about it has been read.
      { id: 'keep', now: 1, max: 6, when: () => !match.mode && match.me.stats.missiles > 0 && sim.s.silo.phase === 'count' && sim.time - this.hitAt() > 6, look: () => ({ at: 'keys', text: 'Hold more keys at zero to launch again.', button: 'Got it' }) },
    ];
    this.i = match.info.tut || 0; this.told = match.info.tips ||= [];
    this.ai = match.info.ai || sim.s.ai[1];
    match.info.ai = this.ai; // kept with the save, so resuming mid-lesson still has an opponent
    this.start(this.steps[this.i] || null);
  }
  squad() { return this.m.sim.army(0)[0]; }
  // Something worth using the power on: a few enemies, or one that has come out to the keys.
  foesOut() { const { keys } = this.m.sim.map, l = this.m.sim.army(1); return l.length > 2 || l.some((u) => keys.some((k) => dist(k, u.cell) <= 2)); }
  // Would taking this key put us ahead, when we are not?
  leads(cell) { const { sim } = this.m, by = sim.keyCount(0) - sim.keyCount(1); return by <= 0 && by + (sim.s.keys.find((k) => k.cell === cell)?.owner === 1 ? 2 : 1) > 0; }
  coming() { const q = this.m.me.queue; return !!q && q.unit !== 'harvester'; }
  hitAt() { return this.m.sim.s.log.find((l) => l[0] === 'hit' && l[2] === 1)?.[1] ?? 0; }
  // Is one of ours on its way to this key, or waiting to be?
  sent(cell) {
    const q = this.m.me.queue, to = (c) => (cell == null ? this.m.sim.map.keys.includes(c) : c === cell);
    if (q && to(q.to)) return q.to;
    const u = this.m.sim.army(0).find((w) => to(w.order.cell) || to(w.order.take) || (to(w.cell) && w.to < 0));
    return u ? (to(u.order.cell) ? u.order.cell : to(u.order.take) ? u.order.take : u.cell) : null;
  }
  // The second step follows the player: they may aim the unit before it exists, after it arrives, or drag it.
  send() {
    const u = this.squad(), q = this.m.me.queue, unit = UNITS[u ? u.type : q?.unit]?.name;
    const to = this.sent(), at = `cell:${to ?? this.home}`, hint = to ?? this.home;
    if (to != null) return { at, hint, text: u ? 'A unit takes a key by standing on it.' : `The ${unit} goes there when it is ready.` };
    if (!u && !this.coming()) return this.steps[0].look();
    if (!u) return { at, hint, text: this.m.mode?.k === 'dest' ? `Tap this key to send the ${unit} there when it is ready.` : `Send the ${unit} to this key when it is ready.` };
    return { at, hint, text: this.m.selection.has(u.id) ? `Tap this key to send your ${unit}.` : `Drag your ${unit} to this key.` };
  }

  start(s) {
    this.now = s; this.t = 0; this.sig = null;
    this.m.info.tut = this.i;
    this.hold();
    this.show();
  }
  // Stops the enemy and the launch clock, or lets them go. How long they have waited is kept with the save.
  hold() {
    const { info, sim } = this.m, q = sim.s.silo, on = !!this.now?.hold && !(info.held >= PATIENCE);
    if (on === this.holding) return;
    this.holding = on; sim.s.ai[1] = on ? null : this.ai;
    this.clock = on && q.phase === 'count' ? q.t : 0;
  }
  // Draws the current step, and again whenever what it says has changed.
  show() {
    const l = this.now?.look() || null, sig = l ? l.at + l.text : '';
    if (sig === this.sig) return;
    this.sig = sig;
    this.hud.coach(l && { ...l, onButton: () => this.finish() });
    this.m.ui.hint = l?.hint != null ? { cells: [l.hint] } : null;
  }
  finish() {
    const s = this.now;
    if (s?.id) { this.told.push(s.id); this.start(null); }
    else if (s) { this.i++; this.start(this.steps[this.i] || null); }
  }
  // A tip whose moment has passed may come back once, unless it was up long enough to be read.
  miss(s) { s.up = (s.up || 0) + this.t; if (s.again || s.up >= SEEN) this.told.push(s.id); s.again = true; }
  update(dt) {
    const m = this.m, q = m.sim.s.silo, busy = this.hud.loud || q.phase === 'flight'; // something bigger is going on
    if (m.paused) return;
    if (m.sim.s.over) { if (this.now) this.start(null); return; }
    const s = this.now;
    if (this.i >= this.steps.length && !s?.now && !busy) {
      for (const t of this.tips) if (t.known?.() && t !== s && !this.told.includes(t.id)) this.told.push(t.id);
      const due = this.tips.filter((t) => (!s || t.now) && !this.told.includes(t.id) && (t.when?.() ?? true)), next = due.find((t) => t.now) || due[0];
      if (next) { if (s) this.miss(s); return this.start(next); }
    }
    if (!s) return;
    if (this.holding) m.info.held = m.sim.army(0).length >= SQUAD ? PATIENCE : (m.info.held || 0) + dt;
    this.hold();
    if (this.clock && q.phase === 'count') q.t = this.clock;
    if (!this.hud.loud) this.t += dt;
    if (s.done?.() || (s.max && this.t > s.max)) this.finish(); else if (s.when && !s.when()) { this.miss(s); this.start(null); } else this.show();
  }
}

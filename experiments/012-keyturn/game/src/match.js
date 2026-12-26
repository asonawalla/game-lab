// One running battle: owns the sim, the clock, the player's selection and what the view should highlight.
// HUD and Input call its methods; main.js calls advance() once per frame.
import { Sim } from './sim/sim.js';
import { TICK, UNITS, COMMANDERS, STRUCTURES } from './sim/data.js';
import { dist } from './sim/hex.js';

const EARLY = 5;     // seconds before a power is ready that it can already be aimed
const NERVOUS = 0.45; // seconds in which a second tap on the same control is a twitch

export class Match {
  // info: {mode:'campaign'|'ladder', opId?, diff?, opp?, rivalId, title}
  constructor({ cfg, saved, info, view, audio, haptic }) {
    this.sim = saved ? Sim.restore(saved) : new Sim(cfg);
    this.info = info; this.view = view; this.audio = audio; this.haptic = haptic || (() => {});
    this.side = 0;
    this.selection = new Set();
    this.mode = null;            // null | {k:'ability'} | {k:'dest', unit}: a tapped control waiting for a hex
    this.strike = -1;            // hex a power still charging has been promised to
    this.ui = { selection: this.selection, preview: null, ability: null, deploy: null, hint: null };
    this.paused = false; this.pauseReason = '';
    this.acc = 0; this.rate = 1; this.ended = 0; this.finished = false;
    this.listeners = {};
    this.clock = 0; this.lastPress = { what: '', t: -9 };
    const q = this.me.queue; if (saved && q && q.to < 0 && q.unit !== 'harvester') this.mode = { k: 'dest', unit: q.unit }; // still waiting to hear where
  }
  get me() { return this.sim.s.sides[0]; }
  get foe() { return this.sim.s.sides[1]; }
  get commander() { return COMMANDERS[this.me.commander]; }
  on(name, fn) { (this.listeners[name] ||= []).push(fn); return this; }
  fire(name, data) { for (const f of this.listeners[name] || []) f(data); }

  // ---------- time ----------
  // A match that is already decided cannot be paused: the finale plays out and the result is recorded.
  pause(reason = 'user') {
    if (this.paused || this.finished || this.sim.s.over) return;
    this.paused = true; this.pauseReason = reason;
    // A lined-up card keeps asking where it should go after the break. Everything else half done is dropped.
    if (this.mode?.k === 'dest') this.ui.ability = this.ui.deploy = this.ui.preview = null; else this.cancelMode();
    this.fire('pause', reason);
  }
  resume() { if (!this.paused) return; this.paused = false; this.pauseReason = ''; this.fire('resume'); }
  // Runs the sim forward by real time `dt` (seconds). Returns events for the view.
  advance(dt) {
    const sim = this.sim;
    if (!this.paused && !sim.s.over) {
      this.clock += dt;
      this.acc += Math.min(dt, 0.25) * this.rate;
      while (this.acc >= TICK && !sim.s.over) { sim.step(); this.acc -= TICK; }
    }
    const events = sim.events; sim.events = [];
    for (const e of events) {
      if (e.type === 'dequeued' && e.side === 0) this.onDequeued(e);
      this.fire('event', e);
    }
    for (const id of this.selection) if (!sim.unit(id)) { this.selection.delete(id); this.fire('selection'); }
    if (this.strike >= 0 && !this.paused && !sim.s.over) this.keepStrike();
    if (sim.s.over && !this.finished) {
      if (!this.ended) { this.strike = -1; this.cancelMode(); this.clearSelection(); this.view?.finale?.(sim.s.over.winner); this.fire('ending', sim.s.over); }
      this.ended += dt;
      if (this.ended > 4.2) { this.finished = true; this.fire('finished', sim.s.over); }
    }
    return events;
  }
  get alpha() { return this.paused ? 1 : Math.min(1, this.acc / TICK); }

  // ---------- orders ----------
  issue(cmd) {
    const r = this.paused ? { ok: false, reason: 'paused' } : this.sim.issue(0, cmd);
    this.fire('command', { cmd, r });
    return r;
  }
  deny(reason, about) { this.audio?.ui('deny'); this.haptic('deny'); this.fire('deny', { reason, about }); }

  select(ids, { add = false } = {}) {
    this.cancelMode(); // picking units answers a different question than the one a lit button was asking
    if (!add) this.selection.clear();
    for (const id of ids) { const u = this.sim.unit(id); if (u && u.side === 0 && u.type !== 'harvester') this.selection.add(id); }
    if (this.selection.size) { this.audio?.ui('select'); this.haptic('tap'); }
    this.fire('selection');
  }
  // Units standing guard on a key that is already ours.
  guards() { const ks = this.sim.s.keys; return this.sim.army(0).filter((u) => UNITS[u.type].layer !== 'air' && u.to < 0 && ks.some((k) => k.cell === u.cell && k.owner === 0)); }
  // First tap: everyone who is free to go. Second tap: the key guards as well.
  selectAll() {
    const all = this.sim.army(0), stay = new Set(this.guards().map((u) => u.id)), free = all.filter((u) => !stay.has(u.id));
    const same = (list) => list.length === this.selection.size && list.every((u) => this.selection.has(u.id));
    const pick = !free.length || same(free) ? all : free;
    if (!pick.length) return this.deny('empty');
    this.select(pick.map((u) => u.id));
    if (pick === free && stay.size) this.fire('notice', { k: 'guards-stay', n: stay.size });
  }
  // The unit best placed to answer trouble at a key: nearest, on foot or wheels, not already holding another key.
  nearestFree(cell) {
    const stay = new Set(this.guards().map((u) => u.id));
    const near = (list) => list.filter((u) => UNITS[u.type].layer !== 'air' && u.cell !== cell).sort((a, b) => dist(a.cell, cell) - dist(b.cell, cell) || b.hp - a.hp)[0] || null;
    return near(this.sim.army(0).filter((u) => !stay.has(u.id))) || near(this.sim.army(0));
  }
  selectType(type) { this.select(this.sim.army(0).filter((u) => u.type === type).map((u) => u.id)); }
  clearSelection() { if (this.selection.size) { this.selection.clear(); this.fire('selection'); } }

  // What releasing on this spot would mean for these units.
  // key: the enemy stands on a key, so the squad takes the key once it is gone.
  // relieve: id of our own unit holding that key; a fresh unit swaps in and it steps back.
  targetAt(cell, unitId, ids = null) {
    const v = unitId ? this.sim.unit(unitId) : null, onKey = (c) => this.sim.s.keys.some((k) => k.cell === c);
    if (v && v.side === 1) return { target: v.id, cell: v.cell, key: UNITS[v.type].layer !== 'air' && onKey(v.cell) };
    if (cell === this.sim.map.bases[1]) return { target: 'base', cell };
    const own = onKey(cell) ? this.sim.unit(this.sim.occ[0][cell]) : null;
    const relieve = own && own.side === 0 && own.to < 0 && ids && !ids.includes(own.id) ? own.id : 0;
    return { target: null, cell, relieve };
  }
  order(ids, cell, unitId) {
    if (cell < 0 || !ids.length) return false;
    this.lastPress.t = -9;
    const t = this.targetAt(cell, unitId, ids);
    let r;
    if (t.target != null) {
      const v = t.target === 'base' ? null : this.sim.unit(t.target);
      if (v && !ids.some((id) => this.sim.unit(id) && this.sim.canTarget(this.sim.unit(id), v))) { this.deny('cannot-hit', { unit: ids[0], target: t.target }); return false; }
      r = this.issue({ t: 'attack', ids, target: t.target });
    } else {
      r = this.issue({ t: 'move', ids, cell, relief: !!t.relieve });
    }
    if (r.ok) { this.audio?.ui('order'); this.haptic('tap'); this.fire('order', { ids, ...t }); }
    return r.ok;
  }

  // A nervous second tap on the same control is not a new decision.
  again(what) { const l = this.lastPress, twice = l.what === what && this.clock - l.t < NERVOUS; if (!twice) this.lastPress = { what, t: this.clock }; return twice; }

  // ---------- cards ----------
  // state: 'ready' | 'credits' | 'cooldown' | 'structure' | 'building' | 'limit' | 'queued'
  cardState(type) {
    const sd = this.me, from = UNITS[type].from;
    const state = this.sim.deployBlock(0, type);
    const s = state === 'structure' && sd.building[from] > 0 ? 'building' : state || 'ready';
    return { state: s, queued: sd.queue?.unit === type, from, cost: UNITS[type].cost, structureCost: from ? STRUCTURES[from].cost : 0,
      progress: s === 'building' ? 1 - sd.building[from] / STRUCTURES[from].time : from || type === 'harvester' ? 1 - (sd.cd[from || 'harvester'] / (sd.cdMax[from || 'harvester'] || 1)) : 1 };
  }
  // Tap on a card, or drop it on a hex. Builds the structure first when that is what is missing.
  playCard(type, cell = -1) {
    const c = this.cardState(type);
    if (this.paused || this.sim.s.over) return false;
    if (this.again(type) && cell < 0) return true;
    if (c.queued && cell < 0) {
      this.issue({ t: 'queue', unit: null }); if (this.mode?.k === 'dest') this.cancelMode();
      this.audio?.ui('close'); this.fire('notice', { k: 'queue-cancelled', unit: type }); return true;
    }
    if (c.state === 'limit') { this.deny('limit', { unit: type }); return false; }
    if (c.state === 'ready') {
      const r = this.issue({ t: 'deploy', unit: type, to: cell >= 0 ? cell : undefined });
      if (!r.ok) { this.deny(r.reason, { unit: type }); return false; }
      this.cancelMode();
      this.audio?.ui('deploy'); this.haptic('confirm');
      if (type !== 'harvester' && cell < 0) this.select([r.id]);
      return true;
    }
    // Not possible yet: line it up. The sim builds the structure and deploys as soon as it can.
    const old = this.me.queue?.unit;
    this.issue({ t: 'queue', unit: type, to: cell });
    this.audio?.ui('tap'); this.haptic('tap');
    if (old && old !== type) this.fire('notice', { k: 'queue-replaced', unit: type, old });
    // The next tap on the board says where it should go, so the old squad must not answer it.
    if (cell < 0 && type !== 'harvester') { this.clearSelection(); this.ui.ability = null; this.mode = { k: 'dest', unit: type }; this.fire('mode'); }
    else if (this.mode?.k === 'dest') this.cancelMode();
    return true;
  }
  // The card we lined up has just been fielded. If nobody said where it should go, it waits, selected, for the next tap.
  onDequeued(e) {
    const waiting = this.mode?.k === 'dest' && this.mode.unit === e.unit;
    if (waiting) this.cancelMode();
    if (waiting || (!this.selection.size && !this.mode && this.sim.unit(e.id)?.order.k === 'idle')) this.select([e.id]);
  }
  // wait: seconds until it can be used, charge and credits both. soon: close enough to be aimed already.
  abilityState() {
    const sd = this.me, c = this.commander, afford = sd.credits >= c.cost, wait = Math.max(sd.abilityCd, afford ? 0 : (c.cost - sd.credits) / this.sim.incomeRate(0));
    return { ready: wait <= 0, wait, soon: wait > 0 && wait <= EARLY && c.radius >= 0, cd: sd.abilityCd, cdMax: c.cd, cost: c.cost, afford, armed: this.mode?.k === 'ability' || this.strike >= 0 };
  }
  // Tap: global abilities fire at once, targeted ones wait for a hex.
  tapAbility() {
    if (this.paused || this.sim.s.over || this.again('ability')) return;
    if (this.mode?.k === 'ability') return this.cancelMode();
    if (this.strike >= 0) { this.strike = -1; this.ui.ability = null; this.audio?.ui('close'); return this.fire('notice', { k: 'strike-cancelled' }); }
    const a = this.abilityState();
    if (!a.ready && !a.soon) return this.deny(a.cd > 0 ? 'cooldown' : 'credits', { ability: true });
    if (this.commander.radius < 0) return this.castAbility(-1);
    this.mode = { k: 'ability' }; this.audio?.ui('open'); this.fire('mode');
  }
  castAbility(cell) {
    const r = this.issue({ t: 'ability', cell });
    this.ui.ability = null; if (this.mode?.k === 'ability') this.cancelMode(); // a lined-up card keeps asking its own question
    if (!r.ok) { this.deny(r.reason, { ability: true }); return false; }
    this.haptic('confirm'); return true;
  }
  // The hex a power is meant for. One that is almost ready keeps it, like a card that is lined up, and goes off by itself.
  aimAbility(cell) {
    if (!this.abilityState().soon) return this.castAbility(cell);
    this.cancelMode(); this.strike = cell;
    this.audio?.ui('order'); this.haptic('tap'); this.fire('notice', { k: 'strike-set', wait: this.abilityState().wait });
    return true;
  }
  keepStrike() {
    const a = this.abilityState(), cell = this.strike;
    if (a.cd > 0 || a.soon) { if (!this.ui.ability) this.previewAbility(cell); return; } // the board shows where it will land
    this.strike = -1; this.castAbility(cell); // or says why not, when the credits have gone elsewhere
  }
  abilityOk(cell) {
    const c = this.commander;
    if (cell < 0) return false;
    if (c.ability === 'lockout') return this.sim.s.keys.some((k) => dist(k.cell, cell) <= 1);
    return true;
  }
  previewAbility(cell) {
    const c = this.commander;
    if (c.ability === 'lockout' && cell >= 0) cell = this.sim.s.keys.find((k) => dist(k.cell, cell) <= 1)?.cell ?? cell;
    this.ui.ability = cell >= 0 ? { cell, radius: Math.max(0, c.radius), ok: this.abilityOk(cell) } : null;
  }
  cancelMode() { this.ui.ability = this.ui.deploy = this.ui.preview = null; if (this.mode) { this.mode = null; this.fire('mode'); } }

  // One tap on the battlefield.
  tap(cell, unitId) {
    if (this.paused || this.sim.s.over) return;
    this.lastPress.t = -9; // something happened in between, so the same card again is a new decision
    if (this.mode?.k === 'ability') { if (this.abilityOk(cell)) this.aimAbility(cell); else this.deny(this.commander.ability === 'lockout' ? 'key' : 'cell', { ability: true }); return; }
    const u = unitId ? this.sim.unit(unitId) : null;
    if (this.mode?.k === 'dest') {
      const { unit } = this.mode, to = u ? u.cell : cell; this.cancelMode();
      if (to >= 0 && this.me.queue?.unit === unit) {
        this.issue({ t: 'queue', unit, to });
        this.audio?.ui('order'); this.haptic('tap'); this.fire('order', { ids: [], cell: to, queued: unit });
        // A tap on one of ours sends the new unit there to join it, and still selects it as a tap always does.
        if (!u || u.side !== 0 || u.type === 'harvester') return;
      }
    }
    if (u && u.side === 0 && u.type !== 'harvester') {
      if (this.selection.size === 1 && this.selection.has(u.id)) this.clearSelection(); else this.select([u.id]);
      return;
    }
    if (this.selection.size) return this.order([...this.selection], cell, unitId);
    this.fire('idleTap', { cell, unitId });
  }
}

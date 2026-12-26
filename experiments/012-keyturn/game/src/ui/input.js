// Fingers to orders. Every pointer gets its own gesture; at most one of them drags at a time, so a
// second thumb can tap a card mid-drag and stray fingers are ignored.
//   field: tap, order drag from a unit, lasso from empty ground, aiming an armed ability or a lined-up card
//   card / ability: tap, or drag out onto the board
// Two rules keep it honest. When it is unclear what a finger meant, it selects and never orders.
// A tap commands everyone selected; a drag commands the one unit it started on, selected or not.
import { UNITS, STRUCTURES } from '../sim/data.js';
import { WITHIN } from '../sim/hex.js';

const SLOP = 9;            // px before a press becomes a drag
const DOUBLE = 330;        // ms between taps on the same unit
const SPOT = 16;           // px the second of the two may be off the unit's way
const SMUDGE = 22;         // px a quick tap may slide
const HOLD = 520;          // ms before a held card explains itself
const LASSO_PAD = 12;      // forgiving edge around the lasso box
const QUIET = 350;         // ms for which the second half of a double tap means nothing
const AGAIN = 25;          // px around a spot that has just been answered
const LEDGE = 14;          // px into the top band a finger still finds the aircraft hovering at its edge
const DECK = '[data-card],[data-ability],[data-all],[data-credits]';
const AIMS = { lance: 'enemy', emp: 'enemy', repair: 'own' }; // what an ability is meant for; the rest take the bare hex
const NOTHING = { text: 'Cancel', tone: 'no' };
const PLURAL = { inf: 'infantry', veh: 'vehicles', air: 'aircraft' };

export class Input {
  constructor(canvas, match, hud) {
    this.canvas = canvas; this.match = match; this.hud = hud;
    this.live = new Map();   // pointerId -> gesture
    this.dragger = null;     // the one gesture allowed to draw previews
    this.lastTap = { id: 0 }; // {id, at, x, y, was}: the last tap on one of ours, and where the unit was drawn
    this.quietUntil = 0; this.quietAt = null;
    this.handled = 0; this.through = -1e4; this.tickIn = 0; this.over = false;
    this.off = [];
    const on = (t, n, f, o) => { t.addEventListener(n, f, o); this.off.push(() => t.removeEventListener(n, f, o)); };
    on(canvas, 'pointerdown', (e) => this.fieldDown(e));
    on(hud.root, 'pointerdown', (e) => this.deckDown(e), { capture: true }); // before the HUD's own listeners
    on(hud.root, 'click', (e) => this.deckClick(e), { capture: true });
    on(window, 'pointermove', (e) => this.move(e));
    on(window, 'pointerup', (e) => this.up(e));
    on(window, 'pointercancel', (e) => this.drop(e.pointerId));
    // Losing capture without a pointerup means the system took the finger away.
    on(window, 'lostpointercapture', (e) => { const g = this.live.get(e.pointerId); if (g && !g.done) setTimeout(() => { if (this.live.get(e.pointerId) === g) this.drop(e.pointerId); }, 0); });
    // And sometimes it takes one without a word. The touch list knows who is really left.
    for (const n of ['touchstart', 'touchend', 'touchcancel']) on(window, n, (e) => this.census(e), { capture: true, passive: true });
    on(window, 'blur', () => this.cancelAll());
    on(document, 'visibilitychange', () => { if (document.hidden) this.cancelAll(); });
    // Whatever lies over the board and takes a touch may be gone a moment later: the greeting, the pause menu.
    for (const n of ['pointerdown', 'pointerup']) on(window, n, (e) => { if (e.target.closest && e.target !== canvas && !hud.root.contains(e.target)) this.quiet(); }, { capture: true });
    hud.onRelayout = () => this.cancelAll();
    hud.onFrame = (dt) => this.frame(dt);
    hud.onDismiss = () => this.quiet();
    match.on('resume', () => this.quiet());
    // A paused board is a still picture, so the preview of a drag has to be painted out of it.
    match.on('pause', () => { const was = this.dragger; this.cancelAll(); if (was) match.view.frame(match.sim, 0, { ui: match.ui }); });
    match.on('ending', () => { this.over = true; this.cancelAll(); });
  }
  destroy() { this.cancelAll(); for (const f of this.off) f(); this.off = []; this.over = true; this.hud.onRelayout = this.hud.onFrame = this.hud.onDismiss = null; }

  get blocked() { return this.over || this.match.paused || !!this.match.sim.s.over; }
  at(e) { return { x: e.clientX - this.hud.origin.x, y: e.clientY - this.hud.origin.y }; }
  // Presses mean nothing for a moment, everywhere or just around one spot. What counts is when the finger came down:
  // closing a menu can keep the page busy, and the press is heard late.
  quiet(ms = QUIET, spot = null) { this.quietUntil = performance.now() + ms; this.quietAt = spot; }
  deaf(e) {
    const now = performance.now(), late = now - e.timeStamp, at = late > 0 && late < 1000 ? e.timeStamp : now, p = this.at(e), q = this.quietAt;
    const deaf = at < this.quietUntil && (!q || Math.hypot(p.x - q.x, p.y - q.y) < AGAIN);
    if (!deaf && q) this.quietUntil = 0; // a press elsewhere came in between, so whatever follows is no double tap
    return deaf;
  }
  buried(x, y) { return this.hud.isOver(x, y) && this.hud.isOver(x, y + LEDGE); }
  pick(x, y, prefer) {
    const p = this.buried(x, y) ? null : this.match.view.pick(x, y, { prefer });
    return p && (p.unit || !this.hud.isOver(x, y)) ? p : { cell: -1, unit: null };
  }
  unitOf(p) { const id = p.unit && typeof p.unit === 'object' ? p.unit.id : p.unit; return id ? this.match.sim.unit(id) || null : null; }

  begin(e, g) {
    const p = this.at(e);
    this.drop(e.pointerId); // same id again: the last one never said goodbye
    Object.assign(g, { id: e.pointerId, touch: e.pointerType === 'touch', x0: p.x, y0: p.y, x: p.x, y: p.y, t0: performance.now(), stamp: e.timeStamp, drag: false });
    this.live.set(e.pointerId, g);
    try { (g.node || this.canvas).setPointerCapture(e.pointerId); } catch { /* finger already gone */ }
    return g;
  }

  // ---------- presses ----------
  fieldDown(e) {
    if (e.button > 0) return;
    if (e.cancelable) e.preventDefault();
    this.hud.showInfo(null);
    const p = this.at(e);
    if (this.blocked || this.deaf(e)) return;
    // One finger works the field. A thumb that was merely resting there gives way to a new touch, and two
    // thumbs rolling over each other both count: the first has picked its unit, the second says where.
    for (const g of [...this.live.values()]) if (g.kind === 'field') {
      // A resting thumb rolls a little. That is no selection box.
      if (g.mode === 'lasso' && !g.caught?.length && Math.hypot(g.x - g.x0, g.y - g.y0) < SMUDGE && performance.now() - g.t0 > 250) { this.drop(g.id); continue; }
      if (g.drag) return;
      if (g.spent || performance.now() - g.t0 >= 250) g.stale = true;
      else if (!this.match.mode && this.mine(g.tap.unit)) this.tapField(g); else return;
    }
    const hit = this.pick(p.x, p.y), k = this.match.mode?.k;
    // A drag starts from the unit the finger is on; a tap is more forgiving and goes by what the view thinks is meant.
    const g = this.begin(e, { kind: 'field', unit: this.buried(p.x, p.y) ? 0 : this.match.view.grab(p.x, p.y), tap: { cell: hit.cell, unit: this.unitOf(hit)?.id || 0 } });
    if (!this.dragger && (k === 'ability' || (k === 'dest' && !this.mine(g.tap.unit)))) this.aim(g, k);
  }
  mine(id) { const u = id ? this.match.sim.unit(id) : null; return !!u && u.side === 0 && u.type !== 'harvester'; }
  aim(g, k) { g.aim = k; g.dest = this.match.mode.unit; g.drag = true; this.dragger = g; this.refresh(g); }
  deckDown(e) {
    if (e.button > 0) return;
    const node = e.target.closest?.(DECK), type = node && this.typeOf(node), p = this.at(e), deaf = this.deaf(e);
    if (type !== 'credits') this.hud.showInfo(null); // the credits close their own tip
    this.through = -1e4;
    // A finger already on the board was down before this press changed anything, so it is read now, or not at all
    // when it was only resting there. Dragging is still open to it.
    if (!this.blocked) for (const g of this.live.values()) if (g.kind === 'field' && !g.drag && !g.spent) { if (performance.now() - g.t0 < 250) this.tapField(g); else g.spent = true; }
    if (!node) {
      if (this.blocked) return;
      if (deaf) e.stopPropagation(); // the key marks
      else if (e.target.closest?.('button,.h-keys,.h-top')?.classList.contains('h-top') && this.pick(p.x, p.y).unit) { this.through = performance.now(); this.fieldDown(e); } // the bare band, and an aircraft right behind it
      return;
    }
    if (this.blocked) return;
    for (const g of this.live.values()) if (g.node === node) return;
    const g = this.begin(e, { kind: node.dataset.card ? 'card' : type, type, node, stale: deaf });
    if (deaf) return;
    this.hud.press(node, true);
    if (type === 'all' || type === 'credits') return;
    g.hold = setTimeout(() => { if (!g.drag && this.live.get(g.id) === g) { g.held = true; this.hud.showInfo(g.type); this.match.haptic('tap'); } }, HOLD);
  }
  // Keyboard and assistive tech arrive as clicks with no pointer behind them.
  deckClick(e) {
    if (performance.now() - this.through < 700) { e.stopPropagation(); return; } // that press went to the board; browsers like to hand its click to the nearest button
    const node = e.target.closest?.(DECK);
    if (!node || this.blocked || performance.now() - this.handled < 700 || this.deaf(e)) return;
    this.tapDeck(this.typeOf(node));
  }
  typeOf({ dataset: d }) { return d.card || (d.ability ? 'ability' : d.credits != null ? 'credits' : 'all'); }
  tapDeck(type) { if (type === 'all') this.hud.toggleAll(); else if (type === 'credits') this.hud.toggleIncome(); else if (type === 'ability') this.match.tapAbility(); else this.match.playCard(type); }

  // ---------- movement ----------
  move(e) {
    const g = this.live.get(e.pointerId);
    if (!g) return;
    const p = this.at(e); g.x = p.x; g.y = p.y;
    if (this.blocked) return this.cancelAll();
    if (!g.drag) {
      if (Math.hypot(p.x - g.x0, p.y - g.y0) < SLOP) return;
      g.moved = true;
      if (this.dragger || g.stale) return; // another finger is at work
      if (!this.startDrag(g)) return;
    }
    this.refresh(g);
  }
  startDrag(g) {
    const m = this.match;
    if (g.kind === 'field') {
      g.before = [...m.selection];
      if (g.unit && m.sim.unit(g.unit)) {
        g.mode = 'order'; g.from = m.sim.unit(g.unit).cell; g.group = m.selection.size > 1 && m.selection.has(g.unit);
        g.took = !m.selection.has(g.unit) && m.mode?.k !== 'dest'; // a lined-up card keeps waiting for its hex
        if (g.took) m.select([g.unit]);
      } else if (m.mode?.k === 'dest') { this.aim(g, 'dest'); return true; } else g.mode = 'lasso';
    } else {
      clearTimeout(g.hold); this.hud.showInfo(null);
      if (g.type === 'harvester' || g.type === 'all' || g.type === 'credits' || g.dead) return false; // harvesters pick their own field
      if (g.kind === 'ability') {
        if (!m.abilityState().ready && !m.abilityState().soon) { g.dead = true; m.cancelMode(); m.tapAbility(); return false; }
        m.cancelMode();
        g.mode = m.commander.radius < 0 ? 'global' : 'aim';
      } else {
        if (m.cardState(g.type).state === 'limit') { g.dead = true; m.playCard(g.type); return false; }
        g.mode = 'deploy';
      }
      m.audio?.ui('open');
    }
    g.drag = true; this.dragger = g;
    return true;
  }

  // Bring previews in line with the finger and the current state of the match.
  refresh(g) {
    const m = this.match, ui = m.ui, hud = this.hud;
    if (g.aim === 'ability') return m.mode?.k === 'ability' ? this.aimAt(g) : this.drop(g.id); // the other thumb switched it off
    if (g.aim) {
      const p = this.pick(g.x, g.y, 1), live = p.cell >= 0, type = this.awaited(g);
      ui.deploy = live && type ? { unit: type, cell: this.landing(type, p.cell) } : null;
      return hud.dragTag(type && { x: g.x, y: g.y, ...(live ? this.sendTag(type, ui.deploy.cell, `Send ${UNITS[type].name}`) : NOTHING) });
    }
    if (g.mode === 'lasso') { hud.lasso({ x0: g.x0, y0: g.y0, x1: g.x, y1: g.y }); return this.lassoSelect(g); }
    if (g.mode === 'order') {
      if (!m.sim.unit(g.unit)) return this.drop(g.id);
      const plan = this.planOrder(g);
      ui.preview = plan.cell < 0 ? null : { ids: [g.unit], cell: plan.cell, target: plan.target, ok: plan.ok };
      return hud.dragTag({ x: g.x, y: g.y, ...plan.tag });
    }
    const p = this.pick(g.x, g.y, 1), live = p.cell >= 0;
    if (g.mode === 'deploy') {
      const cell = live ? this.landing(g.type, p.cell) : -1;
      ui.deploy = live ? { unit: g.type, cell } : null;
      hud.dragGhost(live ? null : g.type, g.x, g.y, false); // over the board the picture moves into the label, or it would hide the hex
      return hud.dragTag({ x: g.x, y: g.y, lift: live ? 60 : 86, ...this.deployTag(g.type, cell) });
    }
    if (g.mode === 'global') {
      hud.dragGhost('ability', g.x, g.y, live);
      return hud.dragTag({ x: g.x, y: g.y, lift: 86, ...(live ? { text: `Use ${m.commander.abilityName}`, tone: 'go' } : NOTHING) });
    }
    this.aimAt(g);
  }
  frame(dt) {
    if (!this.dragger || (this.tickIn -= dt) > 0) return;
    this.tickIn = 0.1; this.refresh(this.dragger); // the world moves under a still finger
  }

  // The card a finger is choosing a hex for. It may arrive, selected, while the finger is still down, and the tap
  // then sends it all the same; if anything else ended the wait, there is nobody left to send.
  awaited(g) {
    const m = this.match, [id] = m.selection;
    return m.mode?.k === 'dest' ? (g.dest = m.mode.unit) : !m.mode && m.selection.size === 1 && m.sim.unit(id)?.type === g.dest ? g.dest : null;
  }
  // Where a unit sent to `cell` will really end up: rock and parked allies push it to the next free hex,
  // an enemy on the very hex we want is waited out.
  landing(type, cell, id = 0) {
    const sim = this.match.sim, L = UNITS[type].layer === 'air' ? 1 : 0;
    if (cell === sim.map.bases[0]) cell = sim._spawnCell(0, L) ?? cell;
    for (const c of WITHIN[6][cell]) {
      if (!sim.passable(c, L)) continue;
      const o = sim.occ[L][c], v = o && o !== id ? sim.unit(o) : null;
      if (v && (v.side !== 0 ? c !== cell : v.to < 0 && v.order.k !== 'move')) continue;
      return c;
    }
    return cell;
  }
  planOrder(g) {
    const plan = this.planFor(g), { tag } = plan;
    // One of a selected group goes alone, so say who.
    if (g.group && plan.ok && tag.tone !== 'no') tag.text = `${UNITS[this.match.sim.unit(g.unit).type].name}: ${tag.text[0].toLowerCase()}${tag.text.slice(1)}`;
    return plan;
  }
  planFor(g) {
    const m = this.match, sim = m.sim, me = sim.unit(g.unit), d = UNITS[me.type], walks = d.layer !== 'air';
    const p = this.pick(g.x, g.y, 1), v = this.unitOf(p), none = { cell: -1, target: null, ok: false, tag: NOTHING };
    if (p.cell < 0 || v?.id === g.unit || (!v && p.cell === g.from && me.cell === g.from)) return none;
    const t = m.targetAt(p.cell, v?.id, [g.unit]);
    if (t.target === 'base') return d.vs.base ? { ...t, ok: true, tag: { text: 'Attack base', tone: 'hit' } } : { ...t, ok: false, tag: { text: 'Cannot attack a base', tone: 'no' } };
    if (t.target != null) {
      const foe = sim.unit(t.target);
      return sim.canTarget(me, foe) ? { ...t, ok: true, tag: { text: t.key && walks ? 'Attack and take key' : `Attack the ${UNITS[foe.type].name}`, tone: 'hit' } }
        : { ...t, ok: false, tag: { text: `Cannot hit ${PLURAL[UNITS[foe.type].cls]}`, tone: 'no' } };
    }
    if (t.relieve && walks) return { cell: p.cell, target: null, ok: true, tag: { text: 'Swap units', tone: 'key' } };
    const cell = this.landing(me.type, p.cell, me.id), key = sim.s.keys.find((k) => k.cell === cell);
    let tag = { text: 'Move', tone: 'go' };
    if (p.cell === sim.map.bases[0]) tag = { text: 'Repair at base', tone: 'go' };
    else if (key) tag = !walks ? { text: 'Aircraft cannot take keys', tone: 'no' } : this.keyTag(key);
    else if (cell === sim.s.crate.cell && walks) tag = { text: 'Take crate', tone: 'key' };
    else if (sim.map.terrain[cell] === '+' && d.cls === 'inf') tag = { text: 'Take cover', tone: 'go' };
    return { cell, target: null, ok: true, tag };
  }
  deployTag(type, cell) {
    if (cell < 0) return NOTHING;
    const c = this.match.cardState(type);
    if (c.state === 'structure') return { text: `Buys the ${STRUCTURES[c.from].name} first`, tone: 'go' };
    if (c.state === 'building') return { text: `Waits for the ${STRUCTURES[c.from].name}`, tone: 'go' };
    if (c.state === 'credits') return { text: `Waits for ${c.cost} credits`, tone: 'go' };
    if (c.state === 'cooldown') return { text: 'Waits until ready', tone: 'go' };
    return this.sendTag(type, cell, 'Send');
  }
  sendTag(type, cell, text) {
    const key = UNITS[type].layer !== 'air' && this.match.sim.s.keys.find((k) => k.cell === cell);
    return key ? this.keyTag(key) : { text, tone: 'go' };
  }
  keyTag(key) { return key.jam > 0 ? { text: 'Nobody can take this key yet', tone: 'no' } : { text: key.owner === 0 ? 'Hold key' : 'Take key', tone: 'key' }; }
  aimAt(g) {
    const m = this.match, c = m.commander, p = this.pick(g.x, g.y, AIMS[c.ability] ?? 'cell');
    m.previewAbility(p.cell);
    const a = m.ui.ability;
    if (a && c.ability === 'pod' && !m.sim.free(a.cell)) { const near = WITHIN[1][a.cell].find((q) => m.sim.free(q)); if (near == null) a.ok = false; else a.cell = near; }
    if (g.kind === 'ability') this.hud.dragGhost(a ? null : 'ability', g.x, g.y, false); // never hide the blast area
    this.hud.dragTag({ x: g.x, y: g.y, lift: g.kind === 'ability' && !a ? 86 : 64, ...(!a ? NOTHING : a.ok ? { text: `Use ${c.abilityName}`, tone: 'go' } : { text: c.ability === 'lockout' ? 'Needs a key' : 'No room', tone: 'no' }) });
  }
  lassoSelect(g) {
    const m = this.match, x0 = Math.min(g.x0, g.x) - LASSO_PAD, x1 = Math.max(g.x0, g.x) + LASSO_PAD, y0 = Math.min(g.y0, g.y) - LASSO_PAD, y1 = Math.max(g.y0, g.y) + LASSO_PAD;
    g.caught = m.sim.army(0).filter((u) => { const p = m.view.projectUnit(u.id); return p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; }).map((u) => u.id);
    const want = g.caught.length ? g.caught : g.before.filter((id) => m.sim.unit(id)), sig = want.join();
    if (sig === g.sig) return;
    g.sig = sig; m.selection.clear(); for (const id of want) m.selection.add(id);
    m.fire('selection');
  }

  // ---------- release ----------
  up(e) {
    const g = this.live.get(e.pointerId);
    if (!g) return;
    const p = this.at(e); g.x = p.x; g.y = p.y;
    if (this.blocked) return this.drop(e.pointerId);
    const other = this.dragger && this.dragger !== g;
    g.done = true; this.live.delete(g.id); this.release(g);
    if (g.node) this.handled = performance.now();
    if (g.drag) { this.finish(g); return; }
    if (g.stale || g.dead || g.spent || (g.moved && !g.node) || (other && performance.now() - g.t0 > 400)) return; // a resting or sliding second finger is not a tap
    // On a busy page a short tap can be heard late. What counts is how long the finger was really down.
    if (g.node) { if ((!g.held || e.timeStamp - g.stamp < HOLD) && this.within(g)) this.tapDeck(g.type); return; }
    this.tapField(g);
  }
  within(g) { const b = g.node.getBoundingClientRect(), x = g.x + this.hud.origin.x, y = g.y + this.hud.origin.y; return x > b.left - 12 && x < b.right + 12 && y > b.top - 12 && y < b.bottom + 12; }
  tapField(g) {
    if (g.spent) return; // one finger, one tap
    g.spent = true;
    const m = this.match, now = performance.now(), u = g.tap.unit ? m.sim.unit(g.tap.unit) : null, was = this.lastTap, old = m.sim.unit(was.id), asked = !!m.mode;
    if (g.tap.unit && !u && !asked) return; // destroyed under the finger: the tap was about that unit, not about its hex
    this.lastTap = { id: 0 };
    if (m.mode?.k !== 'ability') {
      // A second tap close to the first means the same unit, wherever it has driven since.
      if (old && now - was.at < DOUBLE && (u === old || this.chased(g, was) < SPOT)) { m.selectType(old.type); return; }
      if (this.mine(u?.id)) this.lastTap = { id: u.id, at: now, x: g.x0, y: g.y0, was: m.view.projectUnit(u.id) };
    }
    // A unit seen at touch-down may have walked on; order it, not the hex it left.
    const foe = u && u.side === 1 ? u : null, ids = [...m.selection];
    if (foe && ids.length && !m.mode && !ids.some((id) => m.sim.canTarget(m.sim.unit(id), foe))) { m.deny('cannot-hit', { unit: ids[0], target: foe.id }); return; }
    if (asked) this.answer(g, foe ? foe.cell : g.tap.cell, u ? u.id : null); else m.tap(foe ? foe.cell : g.tap.cell, u ? u.id : null);
  }
  // How far a second tap is from the first, wherever between then and now the finger expected the unit to be.
  chased(g, { id, x, y, was }) {
    const now = this.match.view.projectUnit(id), dx = now.x - was.x, dy = now.y - was.y, f = Math.max(0, Math.min(1, ((g.x0 - x) * dx + (g.y0 - y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(g.x0 - x - dx * f, g.y0 - y - dy * f);
  }
  // The hex an armed power or a lined-up card was waiting for. A nervous second tap on it is not an order for the units.
  answer(g, cell, id) { this.match.tap(cell, id); this.quiet(QUIET, { x: g.x, y: g.y }); }
  finish(g) {
    const m = this.match, ui = m.ui, quick = performance.now() - g.t0 < 350, smudge = quick && Math.hypot(g.x - g.x0, g.y - g.y0) < SMUDGE;
    if (g.aim === 'dest') {
      const p = this.pick(g.x, g.y, 1), v = this.unitOf(p);
      ui.deploy = null;
      if (p.cell >= 0 && this.awaited(g)) this.answer(g, p.cell, v?.side === 1 ? v.id : null); // released on the band: still lined up
      return;
    }
    if (g.mode === 'lasso') {
      this.lassoSelect(g);
      if (g.caught.length) m.select(g.caught);
      else if (smudge) this.tapField(g);
      return;
    }
    if (g.mode === 'order') {
      ui.preview = null;
      if (smudge) { this.restore(g); this.tapField(g); return; }
      if (!m.sim.unit(g.unit)) return;
      const plan = this.planOrder(g);
      if (plan.cell < 0) return;
      if (!plan.ok) m.deny('cannot-hit', { unit: g.unit, target: plan.target });
      // Pulled out of a group, it stays out: the next tap must not call it back.
      else if (m.order([g.unit], plan.cell, typeof plan.target === 'number' ? plan.target : null) && g.group && m.selection.delete(g.unit)) m.fire('selection');
      return;
    }
    if (g.node && quick && this.within(g)) { ui.deploy = ui.ability = null; this.tapDeck(g.type); return; }
    const p = this.pick(g.x, g.y, 1);
    if (g.mode === 'deploy') { ui.deploy = null; if (p.cell >= 0) m.playCard(g.type, p.cell); return; }
    if (g.mode === 'global') { if (p.cell >= 0) m.castAbility(-1); return; }
    this.aimAt(g); this.hud.dragTag(null); this.hud.dragGhost(null);
    const a = ui.ability; ui.ability = null;
    if (g.aim) { if (a && m.mode?.k === 'ability') this.answer(g, a.cell, null); return; } // released on the band: stays armed
    if (!a) return;
    if (a.ok) m.aimAbility(a.cell); else m.deny(m.commander.ability === 'lockout' ? 'key' : 'cell', { ability: true });
  }

  // ---------- tidying up ----------
  release(g) {
    clearTimeout(g.hold);
    if (g.node) { this.hud.press(g.node, false); if (g.held) this.hud.showInfo(null); }
    if (this.dragger === g) { this.dragger = null; this.hud.lasso(null); this.hud.dragTag(null); this.hud.dragGhost(null); }
  }
  // Abandon one gesture and leave no trace of it.
  drop(id) {
    const g = this.live.get(id);
    if (!g) return;
    g.done = true; this.live.delete(id);
    const m = this.match, was = this.dragger === g;
    this.release(g);
    if (!was) return;
    m.ui.preview = m.ui.deploy = m.ui.ability = null;
    this.restore(g);
  }
  // Put back the selection this drag changed, unless somebody else has changed it since.
  restore(g) {
    const m = this.match, s = m.selection;
    if (g.mode !== 'lasso' && !(g.took && s.size === 1 && s.has(g.unit))) return;
    s.clear(); for (const q of g.before) if (m.sim.unit(q)) s.add(q);
    m.fire('selection');
  }
  census(e) {
    const left = e.touches.length, now = performance.now();
    if (left === 0 || (left === 1 && e.type === 'touchstart')) setTimeout(() => { for (const g of [...this.live.values()]) if (g.touch && g.t0 < now - 40) this.drop(g.id); }, 60);
  }
  cancelAll() { for (const id of [...this.live.keys()]) this.drop(id); this.lastTap.id = 0; }
}

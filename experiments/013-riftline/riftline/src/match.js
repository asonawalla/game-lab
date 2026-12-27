import { Battle, effectiveCell } from './battle.js';
import { Commander } from './commander.js';
import { STEP, UNIT, BASE, HEX, LOCK_TIME, mission, skirmish, daily } from './rules.js';
import { HUD } from './hud.js';
import { Field } from './field.js';
import { stash, unStash, clearStash, validConfig } from './profile.js';

export function loadMatch(raw) {
  if (!raw || raw.version !== 1 || !validConfig(raw.battle?.config)) return null;
  try {
    const cfg = raw.battle.config;
    // Only retain names and instructions from the built-in catalog.
    const config =
      cfg.mode === 'campaign'
        ? mission(cfg.index)
        : cfg.mode === 'daily'
          ? daily(new Date(cfg.date))
          : skirmish(
              {
                map: cfg.map,
                bot: cfg.bot,
                mod: cfg.mod,
                power: cfg.power,
                style: cfg.style,
              },
              cfg.seed,
            );
    const battle = Battle.restore({ ...raw.battle, config });
    const bot = new Commander(1, config.bot, config.style, config.seed);
    for (const key of ['seed', 'next', 'saving', 'moves', 'focus', 'forTarget']) {
      const value = raw.cpu?.[key];
      if (!Number.isFinite(value) || value < 0) continue;
      if (key !== 'next' && !Number.isSafeInteger(value)) continue;
      if (key === 'focus' && value >= battle.zones.length) continue;
      if (key === 'seed' && (value === 0 || value > 0xffffffff)) continue;
      if (key === 'forTarget' && value >= battle.nextId) continue;
      if (key === 'saving' && !battle.allowed(value)) continue;
      if (key === 'next' && value > battle.time + 6) continue;
      bot[key] = value;
    }
    const queue = raw.queue;
    const pending =
      queue?.kind === 'card' &&
      battle.allowed(queue.id) &&
      Number.isInteger(queue.queue?.cell) &&
      HEX[queue.queue.cell] &&
      Number.isSafeInteger(queue.queue.target) &&
      queue.queue.target >= 0
        ? queue
        : null;
    return { battle, bot, pending, stamp: typeof raw.stamp === 'string' ? raw.stamp : null };
  } catch {
    return null;
  }
}

export class Match {
  constructor(root, cfg, host, restore = null) {
    this.host = host;
    this.root = root;
    this.audio = host.audio;
    this.settings = host.profile.settings;
    this.g = restore?.battle || new Battle(cfg);
    this.cpu = restore?.bot || new Commander(1, cfg.bot, cfg.style, cfg.seed);
    this.g.emit = (kind, event) => this.event(kind, event);
    this.ui = new HUD(root, this.g, this.settings);
    this.canvas = this.ui.el.board;
    this.field = new Field(this.canvas, this.g, this.settings);
    this.paused = true;
    this.elapsed = 0;
    this.simTime = 0;
    this.lastSave = -1;
    this.lockMark = 0;
    this.supportReady = this.g.sides[0].support <= this.g.time;
    this.raided = this.g.mineBlocked(0);
    this.ack = 0;
    this.frameId = 0;
    // A confirmed order belongs to the factory. Changing selection, moving
    // a scout or cancelling a touch must never replace or replay that order.
    this.pending = restore?.pending || null;
    this.selection = null;
    this.feedbackTimer = 0;
    this.gesture = null;
    this.persisted = true;
    this.slot = restore?.stamp ?? null;
    this.destroyed = false;
    this.handlers = new AbortController();
    this.input();
    this.resize = new ResizeObserver(() => {
      this.reflow();
    });
    this.resize.observe(this.canvas);
    this.paint();
    this.loop = this.loop.bind(this);
    if (!restore) {
      this.resume(true);
      this.audio.say('standby', 1, 6, 0.085);
    }
  }

  event(kind, e) {
    this.field.event(kind, e);
    const g = this.g;
    if (
      (kind === 'ore' && e.team === 0) ||
      (kind === 'zone' && e.owner >= 0) ||
      ['power', 'launch', 'impact', 'prepare', 'destroy', 'fire'].includes(kind) ||
      (kind === 'deploy' && e.unit.team === 0)
    )
      this.audio.play(kind, e);
    if (kind === 'ore' && e.team === 0) this.audio.say('ore', 1, 17);
    if (kind === 'lock') this.audio.say(e.team === 0 ? 'lock' : 'break', 4, 8);
    if (kind === 'launch') this.audio.say(e.team === 0 ? 'strike' : 'warning', 5, 1);
    if (kind === 'steal')
      this.ui.announce(e.team === 0 ? 'You took the lead' : 'Enemy took the lead', e.team, 1.1);
    if (kind === 'impact' && g.hits[e.team] === 1) {
      this.audio.say(e.team === 0 ? 'ahead' : 'behind', 6, 4, 0.35);
      this.ui.announce(e.team === 0 ? 'Enemy base hit' : 'Your base was hit', e.team, 2);
    }
    if (kind === 'double') this.ui.announce('Missiles now charge twice as fast', -1, 1.6);
    if (kind === 'prepare' && e.kind === 0 && e.team === 1) {
      this.ui.notice('Move out of the red circle', 1.7);
      this.audio.say('warning', 3, 6);
    }
    if (kind === 'end') {
      this.ended = true;
      this.audio.setBattle(false);
      this.audio.play(e.team === 0 ? 'won' : 'lost');
      this.audio.say(e.team === 0 ? 'victory' : 'defeat', 7, 1, 0.53);
    }
  }

  loop(timestamp) {
    this.frameId = 0;
    if (this.paused || this.destroyed) return;
    const interval =
      !this.g.started && !this.gesture ? 1000 / 24 : this.settings.battery ? 1000 / 30 : 1000 / 60;
    // Accept two 16 ms frames as one draw interval. This keeps Battery
    // saver on every other refresh when the clock rounds down.
    const threshold = interval - Math.max(1.25, interval * 0.05);
    if (timestamp - this.lastDraw < threshold) {
      this.request();
      return;
    }
    const gap = Math.min(0.18, Math.max(0, (timestamp - this.lastDraw) / 1000));
    this.lastDraw = timestamp;
    this.elapsed += gap;
    const g = this.g;
    let dirty = false;
    if (g.started && !this.ended) {
      this.simTime += gap * this.settings.speed;
      while (this.simTime + 1e-8 >= STEP && !this.ended) {
        this.simTime -= STEP;
        if (this.pending && g.time + 1e-6 >= g.sides[0].ready) this.dispatch();
        this.cpu.think(g);
        g.step();
        dirty = true;
      }
      // Commit a ready order before exposing this frame to input. Otherwise
      // a drag released on the exact ready tick could jump the queue.
      if (!this.ended && this.pending && g.time + 1e-6 >= g.sides[0].ready) this.dispatch();
      if (dirty && g.full && g.leader !== -1) {
        const lock = Math.ceil(LOCK_TIME - g.lock);
        if (lock !== this.lockMark) {
          this.audio.play('warn');
          this.lockMark = lock;
        }
      } else if (!g.full || g.leader === -1) this.lockMark = 0;
      if (dirty && !this.ended) {
        const ready = g.time >= g.sides[0].support,
          interrupted = g.mineBlocked(0);
        if (ready && !this.supportReady) this.audio.say('support', 1, 16);
        if (interrupted && !this.raided) this.audio.say('raid', 2, 12);
        this.supportReady = ready;
        this.raided = interrupted;
      }
      if (!this.ended && g.time - this.lastSave > 4) this.save();
    }
    if ((this.selection?.kind === 'unit' || this.selection?.kind === 'info') && !g.actor(this.selection.id))
      this.select(null);
    if (dirty) this.updateHUD();
    if (this.ended) {
      if (!this.slotChanged()) clearStash();
      this.cancelGesture();
      this.paused = true;
      this.pending = null;
      this.selection = null;
      this.field.selection = null;
      this.field.draw();
      const celebrate = this.settings.motion && g.finish === 'cannon';
      // Save the win now so closing the app during the blast can't lose it.
      this.host.complete(g, celebrate);
      if (celebrate) {
        let drawn = timestamp;
        const finish = (now) => {
          this.frameId = 0;
          if (this.destroyed) return;
          const seconds = (now - timestamp) / 1000;
          if (now - drawn >= threshold) {
            this.field.draw(Math.min(1.1, seconds));
            drawn = now;
          }
          if (seconds < 1.1) this.frameId = requestAnimationFrame(finish);
        };
        this.frameId = requestAnimationFrame(finish);
      }
      return;
    }
    if (g.started || this.settings.motion || this.gesture) this.field.draw(this.simTime, this.elapsed);
    this.request();
  }
  request() {
    if (
      !this.frameId &&
      !this.destroyed &&
      !this.paused &&
      (this.g.started || this.settings.motion || this.gesture)
    )
      this.frameId = requestAnimationFrame(this.loop);
  }
  updateHUD() {
    this.field.selection = this.selection || this.pending;
    this.ui.update(this.field.selection, this.pending);
  }
  paint() {
    this.updateHUD();
    this.field.draw(this.simTime, this.elapsed);
  }
  reflow() {
    if (this.destroyed) return;
    this.cancelGesture(true);
    this.field.reflow();
    this.paint();
  }
  // A second window can take over a paused battle. Never replace its newer
  // checkpoint when the previous owner wakes from the back/forward cache.
  slotChanged() {
    return this.slot !== undefined && this.slot !== (unStash()?.stamp ?? null);
  }
  save() {
    if (!this.g.started || this.g.winner >= 0 || this.destroyed) return null;
    this.lastSave = this.g.time;
    if (this.slotChanged()) {
      this.replaced = true;
      return unStash();
    }
    this.stamp ??= Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const snapshot = {
      version: 1,
      stamp: this.stamp,
      battle: this.g.snapshot(),
      cpu: { ...this.cpu },
      queue: this.pending,
    };
    this.persisted = stash(snapshot);
    if (this.persisted) this.slot = this.stamp;
    else snapshot.stamp = this.slot ?? null;
    return snapshot;
  }
  pause() {
    if (this.paused || this.destroyed) return;
    this.paused = true;
    this.cancelGesture(true);
    this.save();
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.audio.quiet();
    this.audio.setBattle(false);
    this.paint();
  }
  resume(fresh = false) {
    if (!this.paused || this.ended || this.destroyed) return;
    this.paused = false;
    this.audio.setBattle(this.g.started, fresh);
    this.lastDraw = performance.now();
    this.request();
    this.paint();
  }
  dispose() {
    this.pause();
    this.audio.quiet();
    this.destroyed = true;
    clearTimeout(this.feedbackTimer);
    cancelAnimationFrame(this.frameId);
    this.handlers.abort();
    this.resize.disconnect();
    this.field.dispose();
    this.root.replaceChildren();
    this.root.hidden = true;
  }

  invalid(text) {
    clearTimeout(this.feedbackTimer);
    this.ui.feedback = text;
    this.updateHUD();
    this.feedbackTimer = setTimeout(() => {
      this.ui.feedback = '';
      if (!this.destroyed) this.updateHUD();
    }, 1650);
    this.audio.play('reject');
  }
  select(value) {
    this.ui.feedback = '';
    this.selection = value;
    this.paint();
  }
  cancelSelection() {
    this.cancelGesture();
    if (!this.selection && this.pending) {
      this.pending = null;
      this.save();
    }
    this.select(null);
  }
  dispatch() {
    const order = this.pending;
    if (!order) return;
    this.pending = null;
    const { cell, target } = order.queue;
    if (!this.issue(cell, this.g.actor(target), order)) this.save();
  }
  card(id) {
    const g = this.g;
    const reject = (msg) => {
      this.select(null);
      this.invalid(msg);
      return false;
    };
    if (id === 'power') {
      if (g.sides[0].support > g.time + 1e-6) {
        return reject(g.ability.name + ' ready in ' + Math.ceil(g.sides[0].support - g.time) + 's');
      }
      this.select({ kind: 'power' });
    } else {
      const reason = g.canDeploy(0, id);
      if (reason && reason !== 'Factory recharging') return reject(!g.allowed(id) ? 'No fly zone' : reason);
      if (g.sides[0].supply + 1e-6 < UNIT[id].cost) {
        return reject('Need ' + Math.ceil(UNIT[id].cost - g.sides[0].supply - 1e-6) + ' more supply');
      }
      this.select({ kind: 'card', id });
    }
    this.audio.play('choose');
    return true;
  }
  issue(cell, unit = null, selected = this.selection) {
    const g = this.g;
    if (this.paused || !selected || g.winnerPending || cell === -1) return false;
    const power = selected.kind === 'power';
    let targetId = 0;
    if (unit) {
      cell = effectiveCell(unit);
      if (!power && unit.team === 1) targetId = unit.id;
    }
    if (BASE.includes(cell)) {
      this.invalid('Only missiles can damage bases');
      return false;
    }
    if (power) {
      if (cell === g.map.silo) {
        this.invalid('Target beside the silo');
        return false;
      }
      if (!g.cast(0, cell)) {
        this.invalid(g.ability.target ? 'Choose a target hex' : 'Target your blue units');
        return false;
      }
    } else {
      const building = selected.kind === 'card';
      const actor = building ? null : g.actor(selected.id);
      const type = building ? selected.id : actor?.type;
      if (type == null || (!building && (!actor || actor.team !== 0))) return false;
      if (targetId && !UNIT[type].hit[UNIT[unit.type].type]) {
        this.invalid('Use a Rocket against a Wasp');
        return false;
      }
      if (!targetId && !g.passable(type, cell)) {
        this.invalid(
          cell === g.map.silo
            ? 'Hold the relays to control the silo'
            : g.allowed(4)
              ? 'Only Wasps cross rocks'
              : 'Rocks block this route',
        );
        return false;
      }
      if (building) {
        const reason = g.canDeploy(0, type);
        // Supply and the unit count can change under a finger when an
        // earlier purchase finishes while the player is still dragging.
        const shortage = UNIT[type].cost - g.sides[0].supply;
        if (shortage > 1e-6 || (reason && reason !== 'Factory recharging')) {
          if (!selected.queue) this.select(null);
          this.invalid(shortage > 1e-6 ? 'Need ' + Math.ceil(shortage - 1e-6) + ' more supply' : reason);
          return false;
        }
        if (reason === 'Factory recharging') {
          this.pending = { kind: 'card', id: type, queue: { cell, target: targetId } };
          this.select(null);
          this.save();
          this.audio.play('order');
          return true;
        }
        const first = !g.started;
        const result = g.deploy(0, type, cell, targetId);
        if (!result) {
          this.invalid('No room on this relay');
          return false;
        }
        this.field.orderFeedback(result);
        if (first) {
          this.lastDraw = performance.now();
          this.request();
          this.audio.setBattle(true, true);
          this.audio.say('start', 1, 6);
        }
      } else {
        if (!g.order(0, actor.id, cell, targetId)) {
          this.invalid('No room on this relay');
          return false;
        }
        this.audio.play('order');
        this.field.orderFeedback(actor);
        this.audio.say(targetId ? 'enemy' : this.ack++ % 2 ? 'gotit' : 'onway', 0, 8);
      }
      this.field.add('order', 0.52, { cell, team: 0 });
    }
    if (!selected.queue) this.select(null);
    this.save();
    return true;
  }
  tap(point) {
    const sel = this.selection,
      g = this.g,
      { cell, unit } = point;
    if (!point.inside || cell === -1) {
      this.select(null);
      return;
    }
    if (sel && (sel.kind === 'card' || sel.kind === 'power' || (sel.kind === 'unit' && unit?.team !== 0))) {
      this.issue(cell, unit);
      return;
    }
    if (unit) {
      if (sel?.id === unit.id) this.select(null);
      else {
        this.audio.play('choose');
        this.select({ kind: unit.team === 0 ? 'unit' : 'info', id: unit.id });
      }
      return;
    }
    if (sel) {
      this.select(null);
      return;
    }
    const z = g.map.zoneAt[cell];
    if (z >= 0) this.invalid(g.started ? 'Select a unit to send here' : 'Tap a unit card first');
    else if (BASE.includes(cell)) this.invalid('Two missile hits destroy a base');
    else if (g.crystals.some((c) => c.cell === cell && c.at <= g.time))
      this.invalid('Move here for +' + (g.config.mod === 1 ? 45 : 25) + ' supply');
    else if (cell === g.map.silo) this.invalid('Hold the relays to control the silo');
    else if (g.crystals.some((c) => c.cell === cell)) {
      const mine = g.crystals.find((c) => c.cell === cell);
      const raid = g.edition !== 1 && mine === g.crystals[1];
      this.invalid(
        raid ? 'Occupy to disrupt enemy income' : 'Crystals return in ' + Math.ceil(mine.at - g.time) + 's',
      );
    } else if (g.map.terrain[cell] === 1)
      this.invalid(g.allowed(4) ? 'Only Wasps cross rocks' : 'Rocks block this route');
    else if (!g.started) this.invalid('Tap a unit card first');
  }
  cancelGesture(revert = false) {
    const gest = this.gesture;
    if (!gest) return;
    this.gesture = null;
    if (gest.el.hasPointerCapture?.(gest.pointer)) gest.el.releasePointerCapture(gest.pointer);
    this.field.hover = -1;
    this.field.hoverTarget = 0;
    this.field.dragPos = null;
    this.field.dragType = -1;
    if (revert) this.select(gest.prev);
  }
  input() {
    const root = this.root,
      opt = { signal: this.handlers.signal };
    const start = (e) => {
      if (this.paused || this.g.winnerPending || this.gesture || !e.isPrimary || e.button !== 0) return;
      const card = e.target.closest('[data-card]'),
        isField = e.target === this.canvas;
      if (!card && !isField) return;
      e.preventDefault();
      const source = card || this.canvas;
      const origin = this.field.pointer(e.clientX, e.clientY);
      const prev = this.selection;
      const id = card ? (card.dataset.card === 'power' ? 'power' : Number(card.dataset.card)) : null;
      if (card && !this.card(id)) return;
      this.gesture = {
        pointer: e.pointerId,
        el: source,
        x: e.clientX,
        y: e.clientY,
        prev,
        id,
        origin,
        drag: false,
      };
      if (isField && prev?.kind === 'power') {
        this.field.hover = origin.unit ? effectiveCell(origin.unit) : origin.cell;
        this.gesture.aim = origin;
        this.paint();
      }
      if (!this.g.started && !this.frameId) {
        this.lastDraw = performance.now();
        this.request();
      }
      source.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      const state = this.gesture;
      if (this.paused || state?.pointer !== e.pointerId) return;
      if (!state.drag && Math.hypot(e.clientX - state.x, e.clientY - state.y) > 8) {
        state.drag = true;
        if (
          state.id == null &&
          state.origin.unit?.team === 0 &&
          state.prev?.kind !== 'power' &&
          state.prev?.kind !== 'card'
        ) {
          this.select({ kind: 'unit', id: state.origin.unit.id });
        }
      }
      if (state.drag) {
        const p = this.field.pointer(e.clientX, e.clientY);
        this.field.hover = p.unit ? effectiveCell(p.unit) : p.cell;
        this.field.hoverTarget = p.unit?.id || 0;
        if (this.selection?.kind === 'power') state.aim = p;
        if (Number.isInteger(state.id)) {
          this.field.dragType = state.id;
          this.field.dragPos = p;
        }
      }
    };
    const end = (e) => {
      const state = this.gesture;
      if (this.paused || state?.pointer !== e.pointerId) return;
      const p = this.field.pointer(e.clientX, e.clientY);
      const preview = this.field.hover;
      this.cancelGesture();
      // A power targets the painted area, not the actor that passed through
      // it. Keep the last visible aim point when the finger hasn't moved.
      if (
        state.aim &&
        this.selection?.kind === 'power' &&
        p.inside &&
        preview >= 0 &&
        Math.hypot(p.x - state.aim.x, p.y - state.aim.y) <= 8
      ) {
        this.issue(preview);
      } else if (state.id != null) {
        if (p.inside && p.cell >= 0) this.issue(p.cell, p.unit);
        else if (state.drag) this.select(state.prev);
        else if (
          state.id === 'power'
            ? state.prev?.kind === 'power'
            : state.prev?.kind === 'card' && state.prev.id === state.id
        )
          this.select(null);
      } else if (state.drag) {
        if (p.inside && p.cell >= 0 && this.selection?.kind !== 'info') this.issue(p.cell, p.unit);
        else this.select(state.prev);
      } else {
        // Target the unit first touched, even when it has moved during a tap.
        if (state.origin.unit && this.g.actor(state.origin.unit.id)) this.tap(state.origin);
        else this.tap(p);
      }
      this.paint();
    };
    root.addEventListener('pointerdown', start, opt);
    root.addEventListener('pointermove', move, opt);
    root.addEventListener('pointerup', end, opt);
    for (const name of ['lostpointercapture', 'pointercancel'])
      root.addEventListener(
        name,
        (e) => {
          if (this.gesture?.pointer === e.pointerId) this.cancelGesture(true);
        },
        opt,
      );
    root.addEventListener('contextmenu', (e) => e.preventDefault(), opt);
    root.addEventListener(
      'click',
      (e) => {
        const card = e.target.closest('[data-card]');
        if (this.paused || !card || e.detail !== 0) return;
        this.card(card.dataset.card === 'power' ? 'power' : Number(card.dataset.card));
      },
      opt,
    );
  }
  key(key) {
    if (this.paused || this.gesture) return;
    if (/^[1-6]$/.test(key)) this.card(Number(key) - 1);
    else if (key === 'q') this.card('power');
    else if (/^[abc]$/.test(key) && this.selection) {
      const area = this.g.map.zones['abc'.indexOf(key)];
      const cell = area.find((k) => !this.g.occupied(k)) ?? area[1];
      this.issue(cell, this.g.occupied(cell));
    } else return false;
    return true;
  }
}

import { BASE, CELLS, DIST, ADJ, UNIT, LOCK_TIME } from './rules.js';
import { effectiveCell } from './battle.js';
import { model } from './assets.js';
import {
  Layout,
  canvasSize,
  clamp,
  max,
  PI,
  TAU,
  cos,
  sin,
  dot,
  tint,
  label,
  poly,
  path,
} from './projection.js';
import { ground, hardware, anchor, mine, launcher, siloAt, relayFlags, tabSize } from './theater.js';
import { pose, footprints, drawActor, health, bar } from './formation.js';
import { Effects, exhaust } from './effects.js';
export { Layout } from './projection.js';
export { drawMapPreview } from './theater.js';

export class Field {
  constructor(canvas, g, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.g = g;
    this.base = document.createElement('canvas');
    this.fx = new Effects(g);
    this.steering = new Map();
    this.confirmed = null;
    this.hover = -1;
    this.selection = null;
    this.dragType = -1;
    this.dragPos = null;
    this.reflow();
  }
  reflow() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    const vertical = getComputedStyle(this.canvas).getPropertyValue('--vertical').trim() === '1';
    const scale = this.settings.battery ? 1.4 : 2.25;
    this.ctx = canvasSize(this.canvas, w, h, scale);
    this.bg = canvasSize(this.base, w, h, scale);
    this.layout = new Layout(w, h, vertical);
    this.flagPositions = null;
    this.baked = '';
    this.hover = -1;
    this.hoverTarget = 0;
    this.dragPos = null;
    this.steering.clear();
  }
  dispose() {
    this.canvas.width = this.canvas.height = this.base.width = this.base.height = 1;
    this.fx.list.length = 0;
    this.steering.clear();
  }
  event(kind, e) {
    this.fx.event(kind, e);
  }
  add(kind, life, e) {
    this.fx.add(kind, life, e);
  }
  pointer(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect(),
      l = this.layout;
    const x = ((clientX - rect.left) * l.w) / rect.width,
      y = ((clientY - rect.top) * l.h) / rect.height;
    const inside = x >= 0 && y >= 0 && x < l.w && y < l.h;
    let cell = inside ? l.nearest(x, y, 0.09) : -1;
    let unit = null,
      dmin = Infinity;
    if (inside) {
      for (const u of this.g.units) {
        const p = l.at(u),
          d = Math.hypot(x - p.x, y - p.y + l.size * (u.type === 4 ? 0.208 : 0.046));
        if (d < dmin && d < max(18, l.size * 0.448)) {
          dmin = d;
          unit = u;
        }
      }
      // The letter sits just outside the perimeter. A press on it reinforces
      // that relay, even if the underlying terrain is a different hex.
      if (this.flagPositions) {
        const margin = Math.ceil(tabSize(l) * 0.47) + 2;
        for (const [i, p] of this.flagPositions.entries()) {
          const z = this.g.zones[i];
          if (z.owner === -1 && !z.count[0]) continue;
          if (Math.abs(x - Math.round(p.x)) > margin || Math.abs(y - Math.round(p.y)) > margin) continue;
          const group = this.g.map.zones[i];
          const distance = (id) => Math.hypot(l.point[id].x - x, l.point[id].y - y);
          const open = group.filter((id) => !this.g.occupied(id));
          const enemies = group.filter((id) => this.g.occupied(id)?.team === 1);
          const choices = open.length ? open : enemies.length ? enemies : group;
          cell = choices.reduce((a, b) => (distance(a) < distance(b) ? a : b));
          return { x, y, inside, cell, unit: !open.length && enemies.length ? this.g.occupied(cell) : null };
        }
      }
      if (!unit) {
        for (let i = 0; i < 2; i++) {
          const p = anchor(l, i);
          if (Math.hypot(x - p.x, y - p.y) < l.size * 0.38) cell = BASE[i];
        }
      }
    }
    return { x, y, cell, unit, inside };
  }
  background() {
    const owners = this.g.zones.map((z) => (z.owner === -1 && z.count[0] ? -2 : z.owner));
    const key = owners.join('/');
    if (key === this.baked) return;
    ground(this.bg, this.layout, this.g.map, owners);
    this.baked = key;
    this.owners = owners;
  }
  area(cell, team, progress, kind) {
    const l = this.layout,
      p = l.point[cell],
      s = l.size,
      ctx = this.ctx;
    const color = team === 1 ? '#ff3f29' : kind === 0 ? '#fbd349' : '#62ff9f';
    for (const k of [cell, ...ADJ[cell]])
      poly(ctx, l.inner(k, 0.94), color + (cell === k ? '79' : '38'), color + 'df', max(1, s * 0.025));
    if (progress === null) return;
    const r = s * max(0.11, 1.48 * (1 - progress));
    dot(ctx, p.x, p.y, r, null, color, max(2, s * 0.049), 0.78);
    dot(ctx, p.x, p.y, s * 0.206, '#1e1624ce', color, max(1.2, s * 0.031));
    label(ctx, kind === 0 ? '!' : '+', p.x, p.y, max(14, s * 0.327), color);
  }
  route(start, cell, actor, type, time, valid) {
    const l = this.layout,
      g = this.g,
      ctx = this.ctx;
    const s = l.size,
      end = l.point[cell];
    // Use the same pathfinder as the issuer, including in-flight reservations.
    const itinerary = [start];
    if (valid && actor && actor.team === 0) {
      const probe = { ...actor };
      if (actor.next >= 0) {
        itinerary.push(l.point[actor.next]);
        probe.cell = actor.next;
      }
      for (let i = 0; i < 13 && probe.cell !== cell; i++) {
        const step = g.path(probe, cell);
        if (step < 0 || itinerary.includes(l.point[step])) break;
        itinerary.push(l.point[step]);
        probe.cell = step;
      }
    }
    if (itinerary.at(-1) !== end) itinerary.push(end);
    const color = valid ? '#fff6b3' : '#ff4734';
    ctx.save();
    ctx.lineWidth = max(3, s * 0.068);
    ctx.strokeStyle = '#3328267a';
    ctx.beginPath();
    for (const p of itinerary) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([s * 0.091, s * 0.104]);
    ctx.lineDashOffset = -time * 0.534 * s;
    ctx.strokeStyle = color;
    ctx.lineWidth = max(1.6, s * 0.031);
    ctx.stroke();
    ctx.restore();
    dot(ctx, end.x, end.y, s * 0.19, color + '63', color, max(1.3, s * 0.032), 0.74);
  }
  orderFeedback(u) {
    this.confirmed = { id: u.id, until: this.g.time + 1.32 };
  }
  // Briefly trace the last issued route so players can verify a tap before
  // the squad has crossed the first tile or reaches a bend behind cover.
  feedback(time) {
    if (!this.confirmed) return;
    const { id, until } = this.confirmed,
      actor = this.g.actor(id);
    if (!actor || time >= until || (!actor.focus && actor.next < 0 && actor.goal === actor.cell)) {
      this.confirmed = null;
      return;
    }
    if (this.selection) return;
    const p = this.layout.at(actor),
      target = this.g.actor(actor.focus);
    const cell = target ? effectiveCell(target) : actor.goal;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = clamp((until - time) * 2) * 0.74;
    this.route(p, cell, actor, actor.type, time, true);
    ctx.restore();
  }
  countdown(time) {
    const l = this.layout,
      g = this.g,
      ctx = this.ctx,
      team = g.leader;
    if (!g.full || team < 0 || g.shot || g.winner !== -1) return;
    const p = siloAt(l, g.map),
      s = l.size,
      f = g.lock / LOCK_TIME;
    const r = clamp(s * 0.201, 10.7, 31);
    const x = p.x,
      y = clamp(p.y - s * 0.6, r + 3, l.h - r - 2);
    dot(ctx, x, y, r, '#091015e9', '#5f646f', max(2, r * 0.174));
    ctx.beginPath();
    ctx.arc(x, y, r, -PI / 2, TAU * f - PI / 2);
    ctx.strokeStyle = tint(team);
    ctx.lineWidth = max(2.4, r * 0.23);
    ctx.stroke();
    label(ctx, Math.max(1, Math.ceil(LOCK_TIME - g.lock - 1e-6)), x, y, r * 1.56, '#fff8e9');
  }
  hints(time) {
    const l = this.layout,
      g = this.g,
      ctx = this.ctx,
      sel = this.selection,
      s = l.size;
    if (!sel) return;
    const actor = sel.kind === 'unit' || sel.kind === 'info' ? g.actor(sel.id) : null;
    if (sel.kind === 'info' && actor) {
      const current = effectiveCell(actor);
      for (const k of CELLS)
        if (DIST[current][k] <= UNIT[actor.type].range)
          poly(ctx, l.inner(k, 0.915), '#ff44242b', '#ff795578', 1.5);
      return;
    }
    if (sel.kind === 'power' && this.hover < 0) {
      const enemy = g.config.power === 0,
        color = enemy ? '#ffc36a' : '#61ffb0';
      for (const u of g.units) {
        if (u.team !== Number(enemy)) continue;
        const p = l.at(u);
        dot(ctx, p.x, p.y + s * 0.046, s * 0.475, color + '18', color + 'db', max(1.6, s * 0.037), 0.752);
      }
    }
    const type = actor?.type ?? sel.id;
    if (sel.kind !== 'power' && UNIT[type]) {
      for (const k of CELLS) {
        if (!g.passable(type, k) || g.map.zoneAt[k] !== -1) continue;
        const p = l.point[k];
        dot(ctx, p.x, p.y, max(1.25, s * 0.025), '#fffad8a9', '#2814115a', 0.7, 0.8);
      }
      for (const ore of g.crystals) {
        if (g.occupied(ore.cell) && this.hover !== ore.cell) continue;
        const p = l.point[ore.cell],
          active = g.time >= ore.at,
          size = clamp(s * 0.217, 12, 25);
        const text = active ? (g.config.mod === 1 ? '45' : '25') : Math.ceil(ore.at - g.time) + 's';
        const y = clamp(p.y + s * 0.374, size * 0.67, l.h - size * 0.65);
        const w = size * (active ? 1.37 : 1.68);
        ctx.fillStyle = '#0a171ae0';
        ctx.fillRect(p.x - w / 2, y - size * 0.582, w, size * 1.095);
        label(ctx, text, p.x, y - 0.025 * size, size, active ? '#baff72' : '#fffdf1');
      }
      for (const group of g.map.zones)
        for (const k of group) {
          if (!g.occupied(k))
            dot(ctx, l.point[k].x, l.point[k].y, 0.082 * s, '#fffade59', '#fffadaac', s * 0.014, 0.76);
        }
    }
    if (this.hover < 0 && !sel.queue) {
      if (actor && (actor.next >= 0 || actor.goal !== actor.cell))
        this.route(l.at(actor), actor.goal, actor, type, time, true);
      return;
    }
    const id = this.hover >= 0 ? this.hover : sel.queue.cell;
    if (sel.kind === 'power') {
      this.area(id, 0, null, g.config.power);
      return;
    }
    if (!UNIT[type]) return;
    const enemy = g.actor(this.hover >= 0 ? this.hoverTarget : sel.queue?.target);
    const valid = enemy?.team === 1 ? !!UNIT[type].hit[UNIT[enemy.type].type] : g.passable(type, id);
    const col = valid ? '#fff3a1' : '#ff4633';
    poly(ctx, l.inner(id, 0.97), col + '54', col, max(2, s * 0.042));
    this.route(actor ? l.at(actor) : l.point[BASE[0]], id, actor, type, time, valid);
  }
  baseHealth(team) {
    const ctx = this.ctx,
      l = this.layout,
      g = this.g;
    const p = anchor(l, team),
      s = l.size,
      h = clamp(s * 0.082, 4.5, 10);
    const w = s * (l.vertical ? 1.54 : 1.63);
    let x = p.x,
      y = p.y - s * 1.157;
    if (l.vertical) {
      x = p.x + (team ? 1 : -1) * s * 1.77;
      y = p.y - s * 0.27;
    }
    x = clamp(x, w / 2 + 4, l.w - w / 2 - 4);
    y = clamp(y, 5, l.h - h - 4);
    bar(ctx, x, y, w, h, team, 1 - g.hits[1 - team] * 0.5, 2);
    ctx.fillStyle = '#111219';
    ctx.fillRect(x - 1.13, y - 1.5, 2.26, h + 3);
  }
  draw(delta = 0, idle = 0) {
    const ctx = this.ctx,
      l = this.layout,
      g = this.g;
    if (!ctx || !l) return;
    const motion = this.settings.motion,
      time = g.time + delta,
      ambient = motion ? (g.started ? time : idle) : 0;
    const s = l.size;
    this.background();
    ctx.clearRect(0, 0, l.w, l.h);
    ctx.save();
    const impact = this.fx.flash - time;
    if (impact > 0 && motion) {
      const shake = impact * impact * s * 0.321;
      ctx.translate(sin(time * 116) * shake, cos(time * 83) * shake);
    }
    ctx.drawImage(this.base, 0, 0, l.w, l.h);
    const actors = new Map(),
      selected = this.selection;
    const focus = selected?.kind === 'unit' || selected?.kind === 'info' ? selected.id : -1;
    for (const u of g.units) {
      const p = l.at(u, g.winner >= 0 ? 0 : delta, g.time);
      actors.set(u.id, pose(l, u, p, time, this.steering, motion));
    }
    for (const id of this.steering.keys()) if (!actors.has(id)) this.steering.delete(id);
    const poses = Array.from(actors.values()).sort((a, b) => a.y - b.y);
    this.fx.behind(ctx, l, poses, time, motion);
    for (let team = 0; team < 2; team++) {
      const c = g.crystals[team],
        hits = g.hits[1 - team];
      mine(
        ctx,
        l,
        c,
        team,
        ambient,
        c.at <= g.time,
        g.mineBlocked(team),
        g.edition !== 1,
        !!g.occupied(c.cell),
      );
      hardware(ctx, l, g.map, ambient, team);
      exhaust(ctx, l, team, ambient, hits, motion);
    }
    launcher(ctx, l, g.map, g);
    this.feedback(time);
    this.hints(ambient);
    if (!this.exhibition)
      for (const e of g.powers) this.area(e.cell, e.team, 1 - clamp((e.at - time) / g.ability.delay), e.kind);
    for (const p of poses) footprints(ctx, l, p, p.u.id === focus, p.u.boost > g.time);
    for (const p of poses) drawActor(ctx, l, p, time, motion);
    this.fx.draw(ctx, l, actors, time, motion);
    if (!this.exhibition) {
      this.baseHealth(0);
      this.baseHealth(1);
      this.countdown(time);
      this.flagPositions = relayFlags(ctx, l, g.map, this.owners, this.flagPositions);
      const tabs = this.flagPositions?.filter((p, i) => this.owners[i] !== -1);
      health(ctx, l, poses, time, this.settings.contrast, focus, tabs, tabSize(l));
    }
    if (this.dragPos && this.dragType >= 0) {
      ctx.globalAlpha = 0.88;
      const k = this.dragType;
      model(ctx, 0, k, this.dragPos.x, this.dragPos.y - 0.38 * s, k < 2 ? s * 1.53 : s, 0.55);
    }
    ctx.restore();
  }
}

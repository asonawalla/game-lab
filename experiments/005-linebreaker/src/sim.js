/* Linebreaker — battle simulation. Pure data in, pure data out; no DOM. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const { TYPES, MATCH, ARROW, ABIL, clamp, angDiff } = LB;
  const STEP = (LB.STEP = 1 / 30);
  const BREAK = (LB.BREAK = 0.3);
  const ARC_DMG = [1, 1.3, 1.6]; // front, flank, rear
  const ARC_MOR = [1, 1.4, 1.8]; // morale weight of casualties by arc
  const PRESS = [0.9, 6, 10]; // morale drain per second from an attacker in each arc
  const XP_AT = [70, 170, 300];
  const seg = { x1: 0, y1: 0, x2: 0, y2: 0, d: 0 };
  const ter = { hill: false, forest: false, river: 0 };

  // ---------- lookups ----------
  function byId(b, id) {
    const U = b.units;
    for (let i = 0; i < U.length; i++) if (U[i].id === id) return U[i];
    return null;
  }
  LB.unitById = byId;
  const live = (u) => u && u.alive && !u.gone;
  const fighter = (u) => u && u.alive && !u.gone && !u.routing;
  LB.isFighter = fighter;
  const sf = (u) => 0.35 + 0.65 * (u.men / TYPES[u.type].men); // strength factor
  const vetAtk = (u) => 1 + 0.08 * u.vet;

  // which arc of `d` does attacker `a` sit in? 0 front, 1 flank, 2 rear
  function arcOf(d, a) {
    const ang = Math.atan2(a.y - d.y, a.x - d.x);
    const off = Math.abs(angDiff(d.f, ang));
    return off <= 1.05 ? 0 : off <= 2.2 ? 1 : 2;
  }
  LB.arcOf = arcOf;

  // ---------- terrain ----------
  LB.riverY = function (rv, x) {
    return rv.y0 + rv.slope * (x - rv.cx) + rv.a1 * Math.sin(rv.k1 * x + rv.p1) + rv.a2 * Math.sin(rv.k2 * x + rv.p2);
  };
  LB.terrainAt = function (b, x, y, out) {
    const t = b.terrain;
    out = out || {};
    out.hill = false;
    out.forest = false;
    out.river = 0;
    for (let i = 0; i < t.hills.length; i++) {
      const h = t.hills[i];
      const dx = x - h.x, dy = y - h.y;
      if (dx * dx + dy * dy < h.r * h.r) { out.hill = true; break; }
    }
    for (let i = 0; i < t.forests.length; i++) {
      const h = t.forests[i];
      const dx = x - h.x, dy = y - h.y;
      if (dx * dx + dy * dy < h.r * h.r) { out.forest = true; break; }
    }
    if (t.river) {
      const ry = LB.riverY(t.river, x);
      if (Math.abs(y - ry) < t.river.hw) {
        out.river = 2;
        for (const f of t.river.fords) if (x >= f[0] && x <= f[1]) out.river = 1;
      }
    }
    return out;
  };

  // tags: {hills:n, forests:n, river:bool, heights:bool}
  LB.genTerrain = function (R, W, H, tags) {
    const t = { hills: [], forests: [], river: null, tags };
    if (tags.river) {
      const fords = [];
      const n = W > 850 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const c = W * ((i + 0.5) / n) + R.range(-W * 0.07, W * 0.07);
        const w = R.range(105, 135);
        fords.push([c - w / 2, c + w / 2]);
      }
      t.river = {
        y0: H * R.range(0.44, 0.52), cx: W / 2, slope: R.range(-0.1, 0.1),
        a1: R.range(12, 26), k1: (Math.PI * 2) / R.range(380, 620), p1: R.range(0, 6.28),
        a2: R.range(4, 10), k2: (Math.PI * 2) / R.range(140, 220), p2: R.range(0, 6.28),
        hw: 21, fords,
      };
    }
    const addBlob = (list, x, y, r, gi) => {
      list.push({ x, y, r, g: gi, main: true });
      const lobes = R.int(1, 2);
      for (let i = 0; i < lobes; i++) {
        const a = R.range(0, 6.28);
        list.push({ x: x + Math.cos(a) * r * 0.62, y: y + Math.sin(a) * r * 0.5, r: r * R.range(0.55, 0.75), g: gi });
      }
    };
    let gi = 0;
    if (tags.heights) {
      addBlob(t.hills, W * R.range(0.38, 0.62), H * R.range(0.24, 0.31), R.range(125, 150), gi++);
    }
    for (let i = 0; i < (tags.hills || 0); i++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = W * R.range(0.12, 0.88), y = H * R.range(0.3, 0.7), r = R.range(85, 125);
        if (t.hills.every((h) => Math.hypot(h.x - x, h.y - y) > h.r + r + 30)) { addBlob(t.hills, x, y, r, gi++); break; }
      }
    }
    for (let i = 0; i < (tags.forests || 0); i++) {
      for (let tries = 0; tries < 12; tries++) {
        const x = W * R.range(0.08, 0.92), y = H * R.range(0.27, 0.73), r = R.range(58, 88);
        const clearH = t.hills.every((h) => !h.main || Math.hypot(h.x - x, h.y - y) > h.r * 0.7 + r);
        const clearF = t.forests.every((h) => Math.hypot(h.x - x, h.y - y) > h.r + r + 50);
        if (clearH && clearF) { addBlob(t.forests, x, y, r, gi++); break; }
      }
    }
    return t;
  };

  // ---------- setup ----------
  function mkUnit(b, R, side, spec, x, y, f) {
    const T = TYPES[spec.type];
    return {
      id: b.nextId++, uid: spec.uid || 0, side, type: spec.type, name: spec.name || T.name,
      x, y, px: x, py: y, f, pf: f, holdFace: f,
      men: spec.men == null ? T.men : spec.men, men0: spec.men == null ? T.men : spec.men,
      morale: 100, vet: spec.vet || 0, xp: spec.xp || 0,
      order: null, routing: false, alive: true, gone: false, disengage: false,
      primary: 0, contacts: [], prevC: [], inMelee: false, moving: false,
      run: 0, reload: T.reload ? R.range(0.4, T.reload) : 0, settle: 0, aim: 0,
      lastHit: -99, flash: 0, dealt: 0, kills: 0, surge: 0, brace: 0, steadied: false,
      luck: R.range(0.85, 1.15), luckT: R.range(0.3, 1.4), flankT: -99,
      tf: false, th: false, tr: 0, fleeDx: 0,
    };
  }

  function deploy(b, R, side, army, anchor) {
    const W = b.W, H = b.H;
    const dir = side === 0 ? -1 : 1;
    const face = side === 0 ? -Math.PI / 2 : Math.PI / 2;
    let cx = W / 2;
    let fy = side === 0 ? H - 150 : 150;
    if (anchor) { cx = anchor.x; fy = anchor.y; }
    const line = [], wing = [], back = [];
    for (const s of army) {
      const role = TYPES[s.type].role;
      (role === 'line' ? line : role === 'ranged' ? back : wing).push(s);
    }
    const rank = { guards: 0, blades: 1, pikes: 2 };
    line.sort((a, c) => rank[a.type] - rank[c.type]);
    const mid = [];
    line.forEach((s, i) => (i % 2 ? mid.push(s) : mid.unshift(s)));
    const left = [], right = [];
    wing.sort((a, c) => (a.type === 'horse' ? 1 : 0) - (c.type === 'horse' ? 1 : 0));
    wing.forEach((s, i) => (i % 2 ? right.push(s) : left.unshift(s)));
    const row = left.concat(mid, right);
    const maxW = W - 96;
    let sp = 74;
    if ((row.length - 1) * sp > maxW) sp = maxW / (row.length - 1);
    const half = ((row.length - 1) * sp) / 2;
    cx = clamp(cx, half + 48, W - half - 48);
    row.forEach((s, i) => b.units.push(mkUnit(b, R, side, s, cx + (i - (row.length - 1) / 2) * sp, fy, face)));
    const bsp = back.length > 1 ? Math.min(100, maxW / (back.length - 1)) : 0;
    back.forEach((s, i) => b.units.push(mkUnit(b, R, side, s, cx + (i - (back.length - 1) / 2) * bsp, fy - dir * 66, face)));
  }

  const toMap = (arr) => {
    const m = {};
    (arr || []).forEach((k) => (m[k] = true));
    return m;
  };

  /* cfg: {seed,W,H,terrain,player:[spec],enemy:[spec],perks,enemyPerks,abil,enemyAbil,enemyAI:{style,hold},playerAI} */
  LB.createBattle = function (cfg) {
    const b = {
      v: 1, rs: { s: cfg.seed | 0 }, W: cfg.W, H: cfg.H, t: 0, nextId: 1,
      units: [], shots: [], zones: [], events: [],
      terrain: cfg.terrain, started: false, over: false, winner: -1, overT: 0,
      ink: [0, 0], abil: [cfg.abil || [], cfg.enemyAbil || []],
      perks: [toMap(cfg.perks), toMap(cfg.enemyPerks)],
      ai: [cfg.playerAI ? LB.mkAI(cfg.playerAI) : null, LB.mkAI(cfg.enemyAI || { style: 'line', hold: 4 })],
      init: [0, 0], lost: [0, 0], timeLimit: 240,
      tally: { flanks: 0, rears: 0, charges: 0, routs: [0, 0], kills: [0, 0] },
    };
    const R = LB.makeRng(b.rs);
    let anchor = null;
    const est = cfg.enemyAI && cfg.enemyAI.style;
    if (est === 'hold') {
      const hill = b.terrain.hills.find((h) => h.main && h.y < b.H * 0.45);
      if (hill) anchor = { x: hill.x, y: clamp(hill.y - 6, 120, b.H * 0.36) };
    }
    deploy(b, R, 0, cfg.player, null);
    deploy(b, R, 1, cfg.enemy, anchor);
    for (const u of b.units) {
      b.init[u.side] += u.men;
      LB.terrainAt(b, u.x, u.y, ter);
      u.tf = ter.forest; u.th = ter.hill; u.tr = ter.river;
    }
    b.ink[0] = b.perks[0].salvo ? 100 : 35;
    b.ink[1] = 20;
    return b;
  };

  LB.strength = function (b, side) {
    let cur = 0;
    for (const u of b.units) if (u.side === side && fighter(u)) cur += u.men;
    return cur / (b.init[side] || 1);
  };

  // ---------- orders ----------
  function fightersInContact(b, u) {
    let n = 0;
    for (const id of u.contacts) if (fighter(byId(b, id))) n++;
    return n;
  }
  LB.orderMove = function (b, id, path, face) {
    const u = byId(b, id);
    if (!fighter(u) || !path.length) return false;
    const p = path.map((q) => [clamp(q[0], 18, b.W - 18), clamp(q[1], 18, b.H - 18)]);
    if (face == null) {
      const n = p.length;
      const ax = n >= 2 ? p[n - 2][0] : u.x, ay = n >= 2 ? p[n - 2][1] : u.y;
      const dx = p[n - 1][0] - ax, dy = p[n - 1][1] - ay;
      face = Math.hypot(dx, dy) > 4 ? Math.atan2(dy, dx) : null;
    }
    u.order = { k: 'move', path: p, i: 0, face, tid: 0 };
    u.disengage = fightersInContact(b, u) > 0;
    return true;
  };
  LB.orderAttack = function (b, id, tid, path) {
    const u = byId(b, id), t = byId(b, tid);
    if (!fighter(u) || !live(t) || t.side === u.side) return false;
    u.order = { k: 'attack', path: (path || []).map((q) => [q[0], q[1]]), i: 0, face: null, tid };
    u.disengage = fightersInContact(b, u) > 0 && u.contacts.indexOf(tid) < 0;
    if (u.contacts.indexOf(tid) >= 0) u.primary = tid;
    return true;
  };
  LB.orderHalt = function (b, id) {
    const u = byId(b, id);
    if (!fighter(u)) return false;
    u.order = null;
    u.disengage = false;
    return true;
  };

  // ---------- powers ----------
  function inSmoke(b, x, y) {
    for (const z of b.zones) {
      if (z.k !== 'smoke' || !z.fired) continue;
      const dx = x - z.x, dy = y - z.y;
      if (dx * dx + dy * dy < z.r * z.r) return z;
    }
    return null;
  }
  LB.inSmoke = inSmoke;
  LB.castAbility = function (b, side, k, x, y) {
    const A = ABIL[k];
    if (!A || b.abil[side].indexOf(k) < 0 || b.ink[side] < A.cost || b.over) return false;
    b.ink[side] -= A.cost;
    const delay = A.delay * (side === 1 && k === 'barrage' ? 1.45 : 1);
    b.zones.push({ k, side, x, y, r: A.r, t: 0, delay, dur: A.dur || 0, fired: false });
    b.events.push({ k: 'cast', a: k, side, x, y, r: A.r });
    return true;
  };
  function applyZone(b, z) {
    b.events.push({ k: 'zone', a: z.k, side: z.side, x: z.x, y: z.y, r: z.r });
    for (const u of b.units) {
      if (!live(u)) continue;
      const d = Math.hypot(u.x - z.x, u.y - z.y);
      if (d > z.r + 12) continue;
      if (z.k === 'barrage') {
        const f = 1 - 0.4 * Math.min(1, d / z.r);
        let dmg = 25 * f * (u.type === 'guards' ? 0.6 : 1) * (u.tf ? 0.6 : 1);
        if (inSmoke(b, u.x, u.y)) dmg *= 0.5;
        hit(b, u, dmg, null, 0, 2, 1);
        if (u.alive && !u.routing) u.morale -= 11 * f * moraleTaken(b, u);
      } else if (u.side !== z.side) {
        continue;
      } else if (z.k === 'rally') {
        if (u.routing) {
          u.routing = false;
          u.morale = 55;
          u.order = null;
          u.holdFace = u.side === 0 ? -Math.PI / 2 : Math.PI / 2;
          b.events.push({ k: 'rallied', id: u.id, side: u.side, x: u.x, y: u.y });
        } else u.morale = Math.min(100, u.morale + 45);
      } else if (z.k === 'surge') u.surge = z.dur;
      else if (z.k === 'brace') u.brace = z.dur;
    }
  }

  // ---------- damage, morale ----------
  function moraleTaken(b, u) {
    let m = 1 - 0.08 * u.vet;
    if (u.type === 'guards') m *= 0.8;
    if (u.brace > 0) m *= 0.5;
    if (b.perks[u.side].standard) {
      for (const o of b.units) {
        if (o !== u && o.side === u.side && fighter(o) && Math.abs(o.x - u.x) < 135 && Math.abs(o.y - u.y) < 135) { m *= 0.75; break; }
      }
    }
    return m;
  }
  function defOf(b, u) {
    let d = TYPES[u.type].def * (1 + 0.08 * u.vet);
    if (b.perks[u.side].plate && TYPES[u.type].role === 'line') d *= 1.12;
    return d;
  }
  // kind: 0 melee, 1 arrow, 2 blast, 3 charge. mm: morale multiplier
  function hit(b, v, dmg, src, arc, kind, mm) {
    if (!v.alive || v.gone) return 0;
    let d = dmg;
    if (kind === 0 || kind === 3) d /= defOf(b, v);
    if (v.brace > 0) d *= 0.55;
    if (d > v.men) d = v.men;
    v.men -= d;
    v.lastHit = b.t;
    if (kind !== 0) v.flash = 0.25;
    b.lost[v.side] += d;
    if (src && src.alive) {
      src.dealt += d;
      src.xp += d;
      if (src.vet < 3 && src.xp >= XP_AT[src.vet]) {
        src.vet++;
        b.events.push({ k: 'promoted', id: src.id, side: src.side, x: src.x, y: src.y });
      }
    }
    if (!v.routing) v.morale -= (d / TYPES[v.type].men) * 100 * 0.7 * ARC_MOR[arc] * (mm || 1) * moraleTaken(b, v);
    if (v.men <= 0.5) kill(b, v, src);
    return d;
  }
  function ripple(b, u, friendDelta, foeDelta, radius) {
    for (const o of b.units) {
      if (o === u || !fighter(o)) continue;
      if (Math.hypot(o.x - u.x, o.y - u.y) > radius) continue;
      if (o.side === u.side) o.morale += friendDelta * moraleTaken(b, o);
      else o.morale = Math.min(100, o.morale + foeDelta);
    }
  }
  function kill(b, v, src) {
    v.alive = false;
    v.men = 0;
    v.order = null;
    if (src) src.kills++;
    b.tally.kills[1 - v.side]++;
    b.ink[1 - v.side] = Math.min(100, b.ink[1 - v.side] + 10);
    b.events.push({ k: 'destroyed', id: v.id, side: v.side, x: v.x, y: v.y, type: v.type });
    ripple(b, v, -13, 10, 200);
  }
  function rout(b, u, quiet) {
    if (u.routing || !u.alive) return;
    if (!quiet && b.perks[u.side].steady && !u.steadied) {
      u.steadied = true;
      u.morale = 45;
      b.events.push({ k: 'steadied', id: u.id, side: u.side, x: u.x, y: u.y });
      return;
    }
    u.routing = true;
    u.order = null;
    u.disengage = false;
    u.fleeDx = ((u.id * 37) % 90) - 45;
    if (!quiet) {
      b.tally.routs[1 - u.side]++;
      b.ink[1 - u.side] = Math.min(100, b.ink[1 - u.side] + 8);
      b.events.push({ k: 'rout', id: u.id, side: u.side, x: u.x, y: u.y });
      ripple(b, u, -10, 8, 190);
    }
  }

  function matchMult(b, u, t, arc) {
    let m = (MATCH[u.type] && MATCH[u.type][t.type]) || 1;
    if (u.type === 'horse' && t.type === 'pikes') m = arc === 0 ? 0.6 : 1.1;
    if (u.type === 'pikes' && t.type === 'horse') m = arcOf(u, t) === 0 ? 1.7 : 1.0;
    const P = b.perks[u.side];
    if (u.th && !t.th) m *= P.heights ? 1.4 : 1.2;
    if (t.tr === 2) m *= 1.3;
    if (u.tf && P.ambush) m *= 1.3;
    if (arc > 0 && P.hammer) m *= 1.3;
    if (u.surge > 0) m *= 1.3;
    const z = inSmoke(b, u.x, u.y);
    if (z && z.side !== u.side) m *= 0.75;
    return m;
  }

  function chargeImpact(b, u, v) {
    const T = TYPES[u.type];
    if (!T.charge || u.run < 100 || u.routing || !u.alive || !v.alive) return;
    const ang = Math.atan2(v.y - u.y, v.x - u.x);
    if (Math.abs(angDiff(u.f, ang)) > 0.95) return;
    if (u.tf || u.tr === 2) return;
    u.run = 0;
    const arc = arcOf(v, u);
    if (u.type === 'horse' && v.type === 'pikes' && arc === 0 && !v.routing) {
      hit(b, u, 15 * sf(v), v, 0, 3, 1);
      if (u.alive) u.morale -= 16 * moraleTaken(b, u);
      b.events.push({ k: 'impaled', id: u.id, side: v.side, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 });
      return;
    }
    let imp = T.charge * sf(u) * [1, 1.4, 1.8][arc];
    if (u.type === 'horse' && b.perks[u.side].lances) imp *= 1.4;
    if (u.surge > 0) imp *= 1.2;
    if (v.type === 'guards' && arc === 0) imp *= 0.6;
    hit(b, v, imp, u, arc, 3, 1);
    if (v.alive && !v.routing) v.morale -= imp * [0.5, 0.9, 1.2][arc] * moraleTaken(b, v);
    if (T.charge >= 7) {
      b.tally.charges++;
      if (arc === 1) b.tally.flanks++;
      if (arc === 2) b.tally.rears++;
      b.events.push({ k: 'charge', id: u.id, side: u.side, arc, x: (u.x + v.x) / 2, y: (u.y + v.y) / 2, big: u.type === 'horse' });
    }
  }

  // ---------- geometry: capsule vs capsule ----------
  function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    const d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy, rx = ax - cx, ry = ay - cy;
    const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
    let s, t;
    if (a <= 1e-9 && e <= 1e-9) s = t = 0;
    else if (a <= 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
    else {
      const c = d1x * rx + d1y * ry;
      if (e <= 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
      else {
        const bb = d1x * d2x + d1y * d2y, den = a * e - bb * bb;
        s = den > 1e-6 ? clamp((bb * f - c * e) / den, 0, 1) : 0.5;
        t = (bb * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
        else if (t > 1) { t = 1; s = clamp((bb - c) / a, 0, 1); }
      }
    }
    seg.x1 = ax + d1x * s; seg.y1 = ay + d1y * s;
    seg.x2 = cx + d2x * t; seg.y2 = cy + d2y * t;
    seg.d = Math.hypot(seg.x1 - seg.x2, seg.y1 - seg.y2);
  }

  function pairs(b) {
    const U = b.units, n = U.length;
    for (let i = 0; i < n; i++) { const u = U[i]; u.prevC = u.contacts; u.contacts = []; }
    for (let i = 0; i < n; i++) {
      const a = U[i];
      if (!live(a)) continue;
      const Ta = TYPES[a.type], ha = (Ta.w - Ta.h) / 2, ra = Ta.h / 2;
      const apx = -Math.sin(a.f) * ha, apy = Math.cos(a.f) * ha;
      for (let j = i + 1; j < n; j++) {
        const c = U[j];
        if (!live(c)) continue;
        const cdx = a.x - c.x, cdy = a.y - c.y;
        if (cdx * cdx + cdy * cdy > 9400) continue;
        const same = a.side === c.side;
        if (same && (a.routing || c.routing)) continue;
        const Tc = TYPES[c.type], hc = (Tc.w - Tc.h) / 2, rc = Tc.h / 2;
        const cpx = -Math.sin(c.f) * hc, cpy = Math.cos(c.f) * hc;
        segSeg(a.x - apx, a.y - apy, a.x + apx, a.y + apy, c.x - cpx, c.y - cpy, c.x + cpx, c.y + cpy);
        const d = seg.d, minD = ra + rc;
        let nx = seg.x1 - seg.x2, ny = seg.y1 - seg.y2;
        if (!same && d < minD + 7) {
          a.contacts.push(c.id);
          c.contacts.push(a.id);
          if (a.prevC.indexOf(c.id) < 0) { chargeImpact(b, a, c); chargeImpact(b, c, a); }
        }
        if (a.routing || c.routing) continue;
        if (d < minD) {
          let l = Math.hypot(nx, ny);
          if (l < 0.01) { nx = cdx; ny = cdy; l = Math.hypot(nx, ny) || 1; if (l === 1 && nx === 0) nx = 1; }
          const ov = (minD - d) * (same ? 0.4 : 1);
          const wa = a.inMelee && !a.moving ? 0.25 : 1, wc = c.inMelee && !c.moving ? 0.25 : 1;
          const s = ov / (l * (wa + wc));
          a.x += nx * s * wa; a.y += ny * s * wa;
          c.x -= nx * s * wc; c.y -= ny * s * wc;
        }
      }
    }
  }

  // ---------- movement ----------
  function speedMods(b, u) {
    let m = 1;
    const P = b.perks[u.side];
    const role = TYPES[u.type].role;
    if (u.tf) m *= u.type === 'horse' ? 0.45 : u.type === 'raiders' ? 1 : u.type === 'cannon' ? 0.5 : 0.68;
    if (u.tr && !(P.scouts && (role === 'cav' || role === 'light'))) m *= u.tr === 2 ? 0.4 : 0.8;
    if (P.march) m *= 1.15;
    if (u.surge > 0) m *= 1.4;
    if (u.brace > 0) m *= 0.4;
    const z = inSmoke(b, u.x, u.y);
    if (z && z.side !== u.side) m *= 0.65;
    if (u.disengage) m *= 0.9;
    return m;
  }
  function nearestFoe(b, u, maxD) {
    let best = null, bd = maxD;
    for (const e of b.units) {
      if (e.side === u.side || !fighter(e)) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  LB.nearestFoe = nearestFoe;
  function pickPrimary(b, u) {
    const o = u.order;
    if (o && o.k === 'attack' && u.contacts.indexOf(o.tid) >= 0 && fighter(byId(b, o.tid))) { u.primary = o.tid; return; }
    const cur = byId(b, u.primary);
    if (fighter(cur) && u.contacts.indexOf(cur.id) >= 0) return;
    let best = 0, bs = 99;
    for (const id of u.contacts) {
      const e = byId(b, id);
      if (!fighter(e)) continue;
      const off = Math.abs(angDiff(u.f, Math.atan2(e.y - u.y, e.x - u.x)));
      if (off < bs) { bs = off; best = id; }
    }
    u.primary = best;
  }
  function rangeOf(b, u) {
    const T = TYPES[u.type];
    let r = T.range || 0;
    if (u.th && u.type !== 'raiders') r *= b.perks[u.side].heights ? 1.3 : 1.15;
    return r;
  }
  LB.rangeOf = rangeOf;

  function moveUnit(b, u, dt) {
    const T = TYPES[u.type];
    const P = b.perks[u.side];
    u.moving = false;
    let tx = 0, ty = 0, go = false, face = null, spMul = 1;
    let turn = T.turn * (P.scouts && (T.role === 'cav' || T.role === 'light') ? 1.4 : 1);
    if (u.routing) {
      tx = u.x + u.fleeDx;
      ty = u.side === 0 ? b.H + 120 : -120;
      go = true;
      spMul = 1.2;
      turn *= 2.5;
      u.inMelee = false;
    } else {
      let o = u.order;
      if (o && o.k === 'attack') {
        const t = byId(b, o.tid);
        if (!fighter(t)) u.order = o = null;
      }
      const nf = fightersInContact(b, u);
      u.inMelee = nf > 0;
      if (nf > 0 && !u.disengage) {
        pickPrimary(b, u);
        if (o && o.k === 'move') u.order = null;
        const p = byId(b, u.primary);
        if (p) face = Math.atan2(p.y - u.y, p.x - u.x);
        u.run = 0;
      } else {
        if (nf === 0) u.disengage = false;
        if (o) {
          let wp = null;
          while (o.i < o.path.length) {
            const q = o.path[o.i];
            if (Math.hypot(q[0] - u.x, q[1] - u.y) < 13) o.i++;
            else { wp = q; break; }
          }
          if (o.k === 'attack') {
            const t = byId(b, o.tid);
            const d = Math.hypot(t.x - u.x, t.y - u.y);
            if (wp && d < 150) { o.i = o.path.length; wp = null; }
            if (wp) { tx = wp[0]; ty = wp[1]; go = true; }
            else if (T.range && T.role === 'ranged') {
              const rng = rangeOf(b, u);
              if (d > rng * 0.92) { tx = t.x; ty = t.y; go = true; }
              else face = Math.atan2(t.y - u.y, t.x - u.x);
            } else { tx = t.x; ty = t.y; go = true; }
          } else if (wp) { tx = wp[0]; ty = wp[1]; go = true; }
          else {
            if (o.face != null) u.holdFace = o.face;
            u.order = null;
          }
        }
        if (!u.order && !go) {
          const e = nearestFoe(b, u, 300);
          const aimed = T.range ? byId(b, u.aim) : null;
          if (fighter(aimed)) face = Math.atan2(aimed.y - u.y, aimed.x - u.x);
          else if (e) face = Math.atan2(e.y - u.y, e.x - u.x);
          else if (u.holdFace != null) face = u.holdFace;
          if (e && T.aggro && Math.hypot(e.x - u.x, e.y - u.y) < T.aggro) {
            u.order = { k: 'attack', path: [], i: 0, face: null, tid: e.id, auto: true };
          }
        }
      }
    }
    if (go) {
      const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
      if (d > 0.5) {
        const want = Math.atan2(dy, dx);
        u.f += clamp(angDiff(u.f, want), -turn * dt, turn * dt);
        const align = Math.cos(angDiff(u.f, want));
        let sp = T.speed * spMul * speedMods(b, u);
        if (!u.routing) sp *= align > 0.2 ? 0.3 + 0.7 * align : 0.12;
        const len = Math.min(sp * dt, d);
        u.x += (dx / d) * len;
        u.y += (dy / d) * len;
        u.moving = true;
        if (align > 0.85 && !u.tf && u.tr !== 2) u.run += len;
        else u.run = Math.max(0, u.run - 150 * dt);
      }
    } else {
      if (face != null) u.f += clamp(angDiff(u.f, face), -turn * dt, turn * dt);
      u.run = Math.max(0, u.run - 220 * dt);
    }
    if (!u.routing) {
      u.x = clamp(u.x, 18, b.W - 18);
      u.y = clamp(u.y, 18, b.H - 18);
    } else if (u.y > b.H + 70 || u.y < -70) {
      u.gone = true;
      b.events.push({ k: 'fled', id: u.id, side: u.side });
    }
    LB.terrainAt(b, u.x, u.y, ter);
    u.tf = ter.forest; u.th = ter.hill; u.tr = ter.river;
  }

  // ---------- combat ----------
  const hitQ = [];
  function melee(b, dt) {
    // gather every blow first, then land them together, so neither side gets the first swing
    hitQ.length = 0;
    for (const u of b.units) {
      if (!fighter(u) || !u.contacts.length) continue;
      let t = byId(b, u.primary);
      if (!fighter(t) || u.contacts.indexOf(t.id) < 0) {
        t = null;
        if (!u.inMelee) {
          for (const id of u.contacts) { const e = byId(b, id); if (live(e) && e.routing) { t = e; break; } }
        }
        if (!t) continue;
      }
      const ang = Math.atan2(t.y - u.y, t.x - u.x);
      if (Math.abs(angDiff(u.f, ang)) > 1.4) continue;
      const arc = arcOf(t, u);
      let dps = TYPES[u.type].atk * sf(u) * matchMult(b, u, t, arc) * ARC_DMG[arc] * vetAtk(u) * u.luck;
      if (t.routing) dps *= 1.5;
      hitQ.push(u, t, dps * dt, arc, PRESS[arc] * sf(u) * dt);
    }
    for (let i = 0; i < hitQ.length; i += 5) {
      const u = hitQ[i], t = hitQ[i + 1], arc = hitQ[i + 3];
      if (!t.alive) continue;
      hit(b, t, hitQ[i + 2], u, arc, 0, 1);
      if (t.alive && !t.routing) {
        t.morale -= hitQ[i + 4] * moraleTaken(b, t);
        if (arc > 0) {
          if (b.t - t.flankT > 2) b.events.push({ k: 'flanked', id: t.id, side: u.side, arc, x: t.x, y: t.y });
          t.flankT = b.t;
        }
      }
    }
  }

  function pickShot(b, u) {
    const T = TYPES[u.type];
    const rng = rangeOf(b, u), minR = T.minRange || 0;
    const o = u.order;
    if (o && o.k === 'attack') {
      const t = byId(b, o.tid);
      if (live(t)) {
        const d = Math.hypot(t.x - u.x, t.y - u.y);
        if (d <= rng && d >= minR && !inSmoke(b, t.x, t.y)) return t;
      }
    }
    let best = null, bs = 0;
    const br = T.blastR ? T.blastR * (b.perks[u.side].shot ? 1.35 : 1) : 0;
    for (const e of b.units) {
      if (e.side === u.side || !live(e)) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      if (d > rng || d < minR || inSmoke(b, e.x, e.y)) continue;
      let s;
      if (br) {
        s = 0;
        for (const o2 of b.units) {
          if (!live(o2)) continue;
          const dd = Math.hypot(o2.x - e.x, o2.y - e.y);
          if (o2.side === u.side) { if (dd < br + 26 && !o2.routing) s -= 2.5; }
          else if (dd < br + 8) s += o2.routing ? 0.2 : 1;
        }
        s *= e.moving ? 0.8 : 1;
      } else {
        s = ARROW[e.type] * (e.inMelee ? 0.4 : 1) * (e.routing ? 0.25 : 1) * (1.25 - 0.5 * (d / rng)) * (e.tf ? 0.6 : 1);
        if (e.type === 'guards' && arcOf(e, u) !== 0) s *= 2;
      }
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  }

  function ranged(b, dt) {
    for (const u of b.units) {
      const T = TYPES[u.type];
      if (!T.range || !fighter(u)) continue;
      const q = b.perks[u.side].quivers && u.type !== 'cannon' ? 1.25 : 1;
      if (u.reload > 0) u.reload -= dt * q;
      if (u.inMelee) continue;
      if (u.moving && u.type !== 'raiders') { u.settle = 0.3; continue; }
      if (u.settle > 0) { u.settle -= dt; continue; }
      if (inSmoke(b, u.x, u.y)) { u.aim = 0; continue; }
      const t = pickShot(b, u);
      u.aim = t ? t.id : 0;
      if (!t || u.reload > 0) continue;
      const ang = Math.atan2(t.y - u.y, t.x - u.x);
      if (u.type === 'cannon' && Math.abs(angDiff(u.f, ang)) > 0.4) continue;
      u.reload = T.reload;
      const d = Math.hypot(t.x - u.x, t.y - u.y);
      const hb = u.th ? (b.perks[u.side].heights ? 1.3 : 1.15) : 1;
      if (u.type === 'cannon') {
        const dur = 0.55 + d / 620;
        const lead = t.moving ? 0.8 : 0;
        b.shots.push({
          k: 'ball', side: u.side, src: u.id, tid: 0, sx: u.x, sy: u.y,
          tx: t.x + ((t.x - t.px) / STEP) * dur * lead, ty: t.y + ((t.y - t.py) / STEP) * dur * lead,
          t: 0, dur, dmg: T.blast * sf(u) * vetAtk(u) * hb,
        });
        b.events.push({ k: 'boom', side: u.side, x: u.x, y: u.y });
      } else {
        const dur = 0.3 + d / 540;
        let dmg = T.volley * sf(u) * vetAtk(u) * hb;
        if (t.inMelee) dmg *= 0.6;
        b.shots.push({ k: u.type === 'raiders' ? 'jav' : 'arrow', side: u.side, src: u.id, tid: t.id, sx: u.x, sy: u.y, tx: t.x, ty: t.y, t: 0, dur, dmg });
        b.events.push({ k: 'loose', side: u.side, x: u.x, y: u.y, jav: u.type === 'raiders' });
      }
    }
  }

  function shots(b, dt) {
    for (let i = b.shots.length - 1; i >= 0; i--) {
      const s = b.shots[i];
      s.t += dt;
      if (s.tid) { const v = byId(b, s.tid); if (live(v)) { s.tx = v.x; s.ty = v.y; } }
      if (s.t < s.dur) continue;
      b.shots.splice(i, 1);
      const src = byId(b, s.src);
      if (s.k === 'ball') {
        const R = TYPES.cannon.blastR * (b.perks[s.side].shot ? 1.35 : 1);
        b.events.push({ k: 'blast', side: s.side, x: s.tx, y: s.ty, r: R });
        for (const u of b.units) {
          if (!live(u)) continue;
          const d = Math.hypot(u.x - s.tx, u.y - s.ty);
          if (d > R + 14) continue;
          const f = 1 - 0.5 * Math.min(1, d / R);
          hit(b, u, s.dmg * f, src, 0, 2, 1.2);
          if (u.alive && !u.routing) u.morale -= 6 * f * moraleTaken(b, u);
        }
      } else {
        const v = byId(b, s.tid);
        if (!live(v) || inSmoke(b, v.x, v.y)) continue;
        let m = ARROW[v.type];
        if (v.type === 'guards' && arcOf(v, { x: s.sx, y: s.sy }) !== 0) m = 0.9;
        if (v.tf) m *= 0.5;
        const barbed = b.perks[s.side].barbed ? 1.6 : 1;
        hit(b, v, s.dmg * m, src, 0, 1, barbed);
        if (v.alive && !v.routing) v.morale -= 1.2 * barbed * moraleTaken(b, v);
        b.events.push({ k: 'thud', side: s.side, x: v.x, y: v.y });
      }
    }
  }

  // ---------- main step ----------
  LB.step = function (b, dt) {
    const U = b.units;
    const R = LB.makeRng(b.rs);
    for (const u of U) { u.px = u.x; u.py = u.y; u.pf = u.f; }
    if (!b.started) return;
    b.t += dt;
    if (b.over) b.overT += dt;
    else {
      if (b.ai[0]) LB.aiThink(b, 0, dt);
      if (b.ai[1]) LB.aiThink(b, 1, dt);
    }
    for (const u of U) if (live(u)) moveUnit(b, u, dt);
    pairs(b);
    melee(b, dt);
    ranged(b, dt);
    shots(b, dt);
    // zones
    for (let i = b.zones.length - 1; i >= 0; i--) {
      const z = b.zones[i];
      z.t += dt;
      if (!z.fired && z.t >= z.delay) { z.fired = true; applyZone(b, z); }
      if (z.t > z.delay + (z.dur || 0.5)) b.zones.splice(i, 1);
    }
    // morale, timers
    for (const u of U) {
      if (!live(u)) continue;
      if (u.flash > 0) u.flash -= dt;
      u.luckT -= dt;
      if (u.luckT <= 0) { u.luckT = R.range(0.9, 1.7); u.luck = R.range(0.72, 1.28); }
      if (u.surge > 0) u.surge -= dt;
      if (u.brace > 0) u.brace -= dt;
      if (u.routing) continue;
      if (!u.inMelee && b.t - u.lastHit > 2.5 && u.morale < 100) {
        u.morale = Math.min(100, u.morale + 4 * dt * (b.perks[u.side].drummers ? 2 : 1));
      }
      if (u.morale > 100) u.morale = 100;
      if (u.morale <= 0) rout(b, u, false);
    }
    if (!b.over) {
      for (let s = 0; s < 2; s++) {
        b.ink[s] = Math.min(100, b.ink[s] + (s === 0 ? 4 : 2.6) * (b.perks[s].reserves ? 1.4 : 1) * dt);
      }
      const f0 = LB.strength(b, 0), f1 = LB.strength(b, 1);
      let loser = -1;
      if (f0 < BREAK || f1 < BREAK) loser = f0 < BREAK && f1 < BREAK ? (f0 <= f1 ? 0 : 1) : f0 < BREAK ? 0 : 1;
      else if (b.t > b.timeLimit) loser = f0 < f1 ? 0 : 1;
      if (loser >= 0) {
        b.over = true;
        b.winner = 1 - loser;
        b.overT = 0;
        for (const u of U) if (u.side === loser && fighter(u)) rout(b, u, true);
        b.events.push({ k: 'broken', side: loser });
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

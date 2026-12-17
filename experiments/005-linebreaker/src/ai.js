/* Linebreaker — army AI. Works for either side; Red always uses it, Blue uses it for demos and tests. */
(function (g) {
  'use strict';
  const LB = g.LB;
  const { TYPES, ABIL, ARROW, clamp } = LB;
  const fighter = LB.isFighter;
  const arcOf = LB.arcOf;
  const THINK = 0.4;

  LB.mkAI = function (p) {
    return {
      style: p.style || 'line', holdUntil: p.hold || 0, phase: 'hold', timer: 0.2,
      cavGo: false, shotT: 0, abilT: 2.5, dodge: !!p.dodge,
    };
  };

  // how much does `a` like meeting `d` in melee
  function value(a, d) {
    let m = 1;
    if (TYPES[d].role === 'ranged') m = 1.5;
    if (a === 'blades') m = d === 'pikes' ? 1.3 : m;
    else if (a === 'pikes') m = d === 'horse' ? 1.5 : d === 'blades' || d === 'guards' ? 0.8 : m;
    else if (a === 'horse') m = d === 'bows' ? 1.8 : d === 'cannon' ? 2.0 : d === 'raiders' ? 1.3 : d === 'guards' ? 0.6 : d === 'pikes' ? 0.7 : 1;
    else if (a === 'raiders') m = d === 'bows' ? 1.6 : d === 'cannon' ? 1.8 : d === 'horse' ? 0.6 : 0.8;
    if (d === 'guards' && a !== 'guards') m *= 0.85;
    return m;
  }

  LB.matchValue = value;

  function bestTarget(b, u, theirs, com) {
    const T = TYPES[u.type];
    let best = null, bs = -1e9;
    for (const e of theirs) {
      const d = Math.hypot(e.x - u.x, e.y - u.y);
      let s = 100 * value(u.type, e.type) - d * 0.24;
      const arc = arcOf(e, u);
      if (e.inMelee) s += [6, 28, 42][arc];
      if (e.morale < 35) s += 18;
      s -= (com[e.id] || 0) * 13;
      if (!e.inMelee && TYPES[e.type].role !== 'ranged' && TYPES[e.type].speed > T.speed * 1.3) s -= 40;
      if (u.type === 'horse' && e.type === 'pikes' && arc === 0) s -= e.inMelee ? 25 : 70;
      if (u.order && u.order.k === 'attack' && u.order.tid === e.id) s += 12; // stick with it
      if (s > bs) { bs = s; best = e; }
    }
    return best;
  }

  function cast(b, side, ai, k, x, y) {
    if (LB.castAbility(b, side, k, clamp(x, 30, b.W - 30), clamp(y, 30, b.H - 30))) { ai.abilT = 3.2; return true; }
    return false;
  }

  function useAbilities(b, side, ai, mine, theirs, infGap) {
    ai.abilT -= THINK;
    if (ai.abilT > 0) return;
    for (const k of b.abil[side]) {
      const A = ABIL[k];
      if (b.ink[side] < A.cost) continue;
      if (k === 'barrage') {
        let best = null, bs = 1.6;
        for (const e of theirs) {
          let s = 0, cx = 0, cy = 0, n = 0;
          for (const o of theirs) {
            const d = Math.hypot(o.x - e.x, o.y - e.y);
            if (d < A.r * 0.85) { s += (o.moving ? 0.55 : 1) * (o.type === 'guards' ? 0.6 : 1); cx += o.x; cy += o.y; n++; }
          }
          for (const m of mine) if (Math.hypot(m.x - e.x, m.y - e.y) < A.r + 24) s -= 1.6;
          if (s > bs) { bs = s; best = [cx / n, cy / n]; }
        }
        if (best && cast(b, side, ai, k, best[0], best[1])) return;
      } else if (k === 'rally') {
        let pick = null;
        for (const u of b.units) {
          if (u.side !== side || !u.alive || u.gone || !u.routing || u.men < 32) continue;
          if (u.y < 30 || u.y > b.H - 30) continue;
          if (!pick || u.men > pick.men) pick = u;
        }
        if (!pick) {
          const low = mine.filter((m) => m.morale < 30 && m.men > 30);
          if (low.length >= 2) pick = low[0];
        }
        if (pick && cast(b, side, ai, k, pick.x, pick.y + (side === 0 ? 12 : -12))) return;
      } else if (k === 'surge') {
        const inf = mine.filter((m) => TYPES[m.type].role !== 'ranged');
        if (inf.length >= 2 && infGap < 170 && infGap > 50) {
          let best = null, bn = 1;
          for (const c of inf) {
            let n = 0, cx = 0, cy = 0;
            for (const o of inf) if (Math.hypot(o.x - c.x, o.y - c.y) < A.r * 0.9) { n++; cx += o.x; cy += o.y; }
            if (n > bn) { bn = n; best = [cx / n, cy / n]; }
          }
          if (best && cast(b, side, ai, k, best[0], best[1])) return;
        }
      } else if (k === 'brace') {
        let best = null, bn = 1;
        for (const c of mine) {
          if (!c.inMelee) continue;
          let n = 0, cx = 0, cy = 0;
          for (const o of mine) if (o.inMelee && o.morale < 70 && Math.hypot(o.x - c.x, o.y - c.y) < A.r * 0.9) { n++; cx += o.x; cy += o.y; }
          if (n > bn) { bn = n; best = [cx / n, cy / n]; }
        }
        if (best && cast(b, side, ai, k, best[0], best[1])) return;
      } else if (k === 'smoke') {
        let best = null, bn = 0;
        for (const c of theirs) {
          if (!TYPES[c.type].range || TYPES[c.type].role !== 'ranged' || c.inMelee) continue;
          let n = 0, cx = 0, cy = 0;
          for (const o of theirs) if (TYPES[o.type].role === 'ranged' && Math.hypot(o.x - c.x, o.y - c.y) < A.r * 0.85) { n++; cx += o.x; cy += o.y; }
          if (n > bn) { bn = n; best = [cx / n, cy / n]; }
        }
        if (best && bn >= 1 && mine.some((m) => b.t - m.lastHit < 1.5 && !m.inMelee) && cast(b, side, ai, k, best[0], best[1])) return;
      }
    }
  }

  LB.aiThink = function (b, side, dt) {
    const ai = b.ai[side];
    ai.timer -= dt;
    if (ai.timer > 0) return;
    ai.timer = THINK;
    const mine = [], theirs = [];
    for (const u of b.units) if (fighter(u)) (u.side === side ? mine : theirs).push(u);
    if (!mine.length || !theirs.length) return;
    const dir = side === 0 ? -1 : 1;
    const W = b.W, H = b.H;

    let minD = 1e9;
    for (const m of mine) for (const e of theirs) { const d = Math.hypot(m.x - e.x, m.y - e.y); if (d < minD) minD = d; }
    const inf = mine.filter((u) => TYPES[u.type].role === 'line');
    let lineY = 0, infGap = 1e9;
    for (const u of inf) {
      lineY += u.y / inf.length;
      for (const e of theirs) { const d = Math.hypot(u.x - e.x, u.y - e.y); if (d < infGap) infGap = d; }
    }
    if (!inf.length) infGap = minD;

    if (ai.phase === 'hold') {
      let trig = b.t >= ai.holdUntil || minD < 240;
      let underFire = false, myR = 0, thR = 0;
      for (const m of mine) { if (!m.inMelee && b.t - m.lastHit < 1.2) underFire = true; if (TYPES[m.type].role === 'ranged') myR += TYPES[m.type].cost; }
      for (const e of theirs) if (TYPES[e.type].role === 'ranged') thR += TYPES[e.type].cost;
      if (underFire) ai.shotT += THINK;
      if (ai.shotT > (myR > thR ? 7 : 2.4)) trig = true;
      if (trig) ai.phase = 'attack';
    }
    const attack = ai.phase === 'attack';
    useAbilities(b, side, ai, mine, theirs, infGap);
    if (!ai.cavGo) ai.cavGo = attack && (!inf.length || infGap < 235 || b.t > ai.holdUntil + 16);

    // dodge telegraphed barrages (enemy barrages only threaten after the delay)
    const danger = [];
    for (const z of b.zones) if (z.k === 'barrage' && !z.fired && (z.side !== side || true)) danger.push(z);

    const com = {};
    for (const m of mine) if (m.order && m.order.k === 'attack' && !m.order.auto) com[m.order.tid] = (com[m.order.tid] || 0) + 1;

    for (const u of mine) {
      const T = TYPES[u.type];
      if (u.inMelee && !u.disengage) {
        // cavalry stuck on a bad front pulls out
        if (T.role === 'cav' && u.contacts.length === 1) {
          const p = LB.unitById(b, u.primary);
          if (p && (p.type === 'pikes' || p.type === 'guards') && arcOf(p, u) === 0 && !p.routing && p.morale > 30) {
            const sx = u.x < W / 2 ? -1 : 1;
            LB.orderMove(b, u.id, [[clamp(u.x + sx * 90, 30, W - 30), clamp(u.y - dir * 190, 30, H - 30)]]);
            u.aiRest = b.t + 2.2;
          }
        }
        continue;
      }
      if (u.aiRest && b.t < u.aiRest) continue;
      if (ai.dodge && !u.inMelee && danger.length) {
        let moved = false;
        for (const z of danger) {
          const d = Math.hypot(u.x - z.x, u.y - z.y);
          if (d < z.r + 20 && z.delay - z.t > 0.25) {
            const ax = d > 1 ? (u.x - z.x) / d : 1, ay = d > 1 ? (u.y - z.y) / d : 0;
            LB.orderMove(b, u.id, [[clamp(z.x + ax * (z.r + 60), 30, W - 30), clamp(z.y + ay * (z.r + 60), 30, H - 30)]]);
            u.aiRest = b.t + 1.0;
            moved = true;
            break;
          }
        }
        if (moved) continue;
      }

      if (T.role === 'line') {
        if (!attack) continue;
        const t = bestTarget(b, u, theirs, com);
        if (!t) continue;
        const d = Math.hypot(t.x - u.x, t.y - u.y);
        if (d > 225 && inf.length > 1 && ai.style !== 'aggro') {
          const ahead = (u.y - lineY) * dir;
          const k = Math.min(1, 115 / d);
          let gx = u.x + (t.x - u.x) * k, gy = u.y + (t.y - u.y) * k;
          if (ahead > 24) { gy = u.y; gx = u.x + (t.x - u.x) * 0.12; }
          LB.orderMove(b, u.id, [[gx, gy]]);
        } else {
          if (u.order && u.order.k === 'attack' && u.order.tid === t.id && !u.order.auto) continue;
          let path = [];
          if (t.inMelee && arcOf(t, u) === 0 && d > 80) {
            const px = -Math.sin(t.f), py = Math.cos(t.f);
            const sgn = (u.x - t.x) * px + (u.y - t.y) * py >= 0 ? 1 : -1;
            const wx = t.x + px * sgn * 80, wy = t.y + py * sgn * 80;
            if (wx > 30 && wx < W - 30 && wy > 30 && wy < H - 30) path = [[wx, wy]];
          }
          LB.orderAttack(b, u.id, t.id, path);
          com[t.id] = (com[t.id] || 0) + 1;
        }
      } else if (T.role === 'cav' || T.role === 'light') {
        if (!ai.cavGo) {
          const e = LB.nearestFoe(b, u, 175);
          if (e && value(u.type, e.type) >= 1 && !(e.type === 'pikes' && arcOf(e, u) === 0)) {
            if (!(u.order && u.order.k === 'attack' && u.order.tid === e.id)) LB.orderAttack(b, u.id, e.id, []);
          } else if (attack && inf.length) {
            const gy = lineY - dir * 26;
            if ((gy - u.y) * dir > 36) LB.orderMove(b, u.id, [[u.x, gy]], side === 0 ? -Math.PI / 2 : Math.PI / 2);
          }
          continue;
        }
        const t = bestTarget(b, u, theirs, com);
        if (!t) continue;
        if (u.order && u.order.k === 'attack' && u.order.tid === t.id && !u.order.auto && b.t - (u.order.at || 0) < 3.2) continue;
        const d = Math.hypot(t.x - u.x, t.y - u.y);
        let path = [];
        if (arcOf(t, u) === 0 && d > 135 && (t.inMelee || TYPES[t.type].role === 'ranged' || t.type === 'pikes' || ai.style === 'flank')) {
          let sgn = u.x >= t.x ? 1 : -1;
          let wx = t.x + sgn * 150;
          if (wx < 34 || wx > W - 34) { sgn = -sgn; wx = t.x + sgn * 150; }
          wx = clamp(wx, 34, W - 34);
          const bx = clamp(t.x + sgn * 62, 30, W - 30), by = clamp(t.y + dir * 100, 30, H - 30);
          path = [[wx, u.y + (t.y - u.y) * 0.72], [bx, by]];
        }
        LB.orderAttack(b, u.id, t.id, path);
        if (u.order) u.order.at = b.t;
        com[t.id] = (com[t.id] || 0) + 1;
      } else if (u.type !== 'cannon') {
        // bows: kite, keep behind the line, walk into range
        let threat = null, td = 135;
        for (const e of theirs) {
          if (TYPES[e.type].role === 'ranged' || e.inMelee) continue;
          const d = Math.hypot(e.x - u.x, e.y - u.y);
          if (d < td) { td = d; threat = e; }
        }
        if (threat) {
          const ax = (u.x - threat.x) / (td || 1), ay = (u.y - threat.y) / (td || 1);
          LB.orderMove(b, u.id, [[clamp(u.x + ax * 130, 30, W - 30), clamp(u.y + ay * 130 - dir * 70, 30, H - 30)]]);
          u.aiRest = b.t + 0.8;
          continue;
        }
        if (!attack) continue;
        const rng = LB.rangeOf(b, u);
        let near = null, nd = 1e9;
        for (const e of theirs) {
          const d = Math.hypot(e.x - u.x, e.y - u.y) / (0.6 + 0.4 * ARROW[e.type]);
          if (d < nd) { nd = d; near = e; }
        }
        if (!near) continue;
        const real = Math.hypot(near.x - u.x, near.y - u.y);
        if (real < rng * 0.95) {
          if (u.order && u.order.k === 'move') LB.orderHalt(b, u.id);
          continue;
        }
        if (inf.length && (u.y - lineY) * dir > -34 && infGap > 150) {
          if (u.order) LB.orderHalt(b, u.id);
          continue;
        }
        if (!(u.order && u.order.k === 'attack' && u.order.tid === near.id)) LB.orderAttack(b, u.id, near.id, []);
      }
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

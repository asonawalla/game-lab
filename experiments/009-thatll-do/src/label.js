/* label.js: the care label sewn into the edge of the quilt. What they said, and what happened.
   White satin, folded over where it comes out of the seam, and printed, not embroidered. Somebody has cut the end off, so the layer underneath shows.
   Everything is made once, in a few small steps, one a frame, while the label is still inside the seam. After that it is only moved, and uncovered. */
'use strict';
const Label = (() => {
  const SANS = '"Avenir Next Condensed", "Roboto Condensed", "sans-serif-condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const INK = '#23274f', PALE = '#3f4475', RED = '#a8242b', FIRST = 1.35, ROW = .25;
  const soft = t => { t = clamp(t); return t * t * (3 - 2 * t); }, step = (a, b, v) => soft((v - a) / (b - a)), bell = (v, at, w) => Math.exp(-((v - at) / w) * ((v - at) / w));
  let K = null; // everything that belongs to one label at one size

  // ---------------------------------------------------------------- printing
  const RULER = mk(4, 4).getContext('2d'), font = (size, wt) => `${wt} ${size}px ${SANS}`, SET = new Map();
  function letters(s, wt) { // where each letter goes in type one unit high, kerning and all. Measured once: every size has the same shape
    s = curl(s); const key = wt + s; let q = SET.get(key); if (q) return q; RULER.font = font(100, wt); const at = [], w = v => RULER.measureText(v).width; let x = 0;
    for (let i = 0; i < s.length; i++) { at.push(x / 100); x += i + 1 < s.length ? w(s[i] + s[i + 1]) - w(s[i + 1]) : w(s[i]); } q = { at, w: x / 100 }; SET.set(key, q); return q;
  }
  const wide = (s, size, wt = 600, sp = .03) => (letters(s, wt).w + sp * Math.max(0, s.length - 1)) * size;
  function print(x, s, px, py, size, wt = 600, sp = .03, ink = INK) { s = curl(s); const q = letters(s, wt); x.font = font(size, wt); x.textBaseline = 'alphabetic'; x.fillStyle = ink; for (let i = 0; i < s.length; i++) if (s[i] !== ' ') x.fillText(s[i], px + (q.at[i] + sp * i) * size, py); }
  function wrap(s, w, size, wt, sp) { // a line that is too long is broken after a full stop if it has one, otherwise between words
    if (wide(s, size, wt, sp) <= w) return [s]; const out = []; let cur = ''; const add = bits => { for (const b of bits) { const n = cur ? cur + ' ' + b : b; if (wide(n, size, wt, sp) <= w) cur = n; else { if (cur) out.push(cur); cur = b; } } };
    for (const q of s.match(/[^.]+\.?/g).map(v => v.trim()).filter(Boolean)) { if (wide(cur ? cur + ' ' + q : q, size, wt, sp) <= w) add([q]); else { if (cur) out.push(cur); cur = ''; add(wide(q, size, wt, sp) <= w ? [q] : q.split(' ')); } }
    if (cur) out.push(cur); return out;
  }
  function name(x, s, size, ink) { // the name of the game as it is on the front, in one flat colour: the same strands of yarn, only printed
    const u = size / 10, strands = []; let cx = 0; for (const ch of s.toUpperCase()) { if (ch === ' ') { cx += 5 * u; continue; } const g = YARN[ch] || YARN['?']; for (let k = 1; k < g.length; k++) { const p = g[k].map(([a, b]) => [cx + a * u, b * u]); strands.push(SHARP.includes(ch) ? corner(p, u * .9) : smooth(p, false, size * .05)); } cx += (g[0] + 3.4) * u; }
    x.save(); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = ink; x.lineWidth = size * .2; for (const p of strands) { trace(x, p, false); x.stroke(); } x.globalCompositeOperation = 'destination-out'; x.lineCap = 'butt'; x.lineWidth = Math.max(.9, size * .034); x.setLineDash([size * .12, size * .085]); for (const p of strands) { trace(x, p, false); x.stroke(); } x.restore();
  }

  // ---------------------------------------------------------------- laundry symbols, in a box one unit wide and high
  const MARKS = {
    wash(x, d) { x.beginPath(); x.moveTo(.01, .22); x.lineTo(.15, .9); x.lineTo(.85, .9); x.lineTo(.99, .22); x.stroke(); x.beginPath(); x.moveTo(.045, .37); for (let i = 0; i < 3; i++) { const a = .045 + i * .3033; x.bezierCurveTo(a + .09, .25, a + .12, .25, a + .155, .35); x.bezierCurveTo(a + .19, .45, a + .22, .45, a + .3033, .37); } x.stroke(); if (d) word(x, d, .805, .38, 700); },
    bleach(x) { x.beginPath(); x.moveTo(.5, .1); x.lineTo(.97, .9); x.lineTo(.03, .9); x.closePath(); x.stroke(); MARKS.no(x); },
    spin(x) { x.strokeRect(.09, .09, .82, .82); x.beginPath(); x.arc(.5, .5, .31, 0, TAU); x.stroke(); MARKS.no(x); },
    iron(x) { x.beginPath(); x.moveTo(0, .84); x.bezierCurveTo(.03, .6, .2, .46, .44, .46); x.lineTo(.86, .46); x.lineTo(.98, .84); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(.33, .2); x.lineTo(.76, .2); x.quadraticCurveTo(.82, .2, .835, .28); x.lineTo(.865, .46); x.stroke(); x.beginPath(); x.arc(.52, .655, .06, 0, TAU); x.fill(); },
    clean(x, d) { x.beginPath(); x.arc(.5, .5, .41, 0, TAU); x.stroke(); if (d) word(x, d, .68, .5, 600); },
    no(x) { x.beginPath(); x.moveTo(.06, .1); x.lineTo(.94, .94); x.moveTo(.94, .1); x.lineTo(.06, .94); x.stroke(); },
  };
  function word(x, s, y, size, wt) { x.save(); x.scale(.01, .01); print(x, s, 50 - wide(s, size * 100, wt, 0) / 2, y * 100, size * 100, wt, 0, x.fillStyle); x.restore(); }
  function mark(x, k, px, py, s, ink) { const [n, d] = k.split(':'); x.save(); x.translate(px, py); x.scale(s, s); x.strokeStyle = x.fillStyle = ink; x.lineWidth = .064; x.lineJoin = x.lineCap = 'round'; MARKS[n](x, d); x.restore(); }
  const FIVE = ['wash:24', 'bleach', 'spin', 'iron', 'clean:P']; // wash, bleach, dry, iron, dry clean: always in that order on a real one

  // ---------------------------------------------------------------- where everything goes
  /* Three ways to set it: 'one' has a row on one line, 'two' puts what it is about above what was said (a phone held upright), 'pair' is a
     label with two pages (a phone on its side). The largest type that fits wins; when even 12 px is tight the lines move closer (q from 1 to 0).
     Units are screen pixels; y = 0 is the seam. */
  function lay(mode, f, w, h, d, q = 1, z = 1) {
    const two = mode === 'two', pair = mode === 'pair', B = Math.round(clamp(h * .037, 15, 36)), side = w < 500 ? 15 : 26, pad = f * (two ? 1.3 : 1.7), a = Math.max(12, two ? f * .8 : f * .92), c = Math.max(12, f * .88), sub = Math.max(12, f * .86), hd = Math.max(12, f * .78), R = d.rows, g = (least, more) => f * (least + more * q);
    const P = { mode, f, q, B, w, h, text: [], marks: [], rules: [], bands: [], cells: [], pad, page: 0 }, max = (l, ...o) => Math.max(...l.map(s => wide(s, ...o))), say = (s, x, y, size, wt, sp, ink) => P.text.push({ s, x, y, size, wt, sp, ink });
    const said = Math.max(max(R.map(r => r.said), f, 600, .02), wide('REPORTED', hd, 600, .1)), was = Math.max(max(R.map(r => r.was), f, 700, .02), wide('ACTUAL', hd, 600, .1)), room = w - side * 2; let x1, x2, inner;
    if (two) { inner = Math.min(room - pad * 2, f * 25); x1 = 0; x2 = Math.max(inner * .42, said + f); if (x2 + was > inner) return null; }
    else { const gap = f * 1.75, A = max(R.map(r => r.what), a, 500, .04); x1 = A + gap; x2 = x1 + said + gap; inner = x2 + was; if (!pair) { const need = wide(d.sub, sub, 500, .06); if (need > inner) { x2 += need - inner; inner = need; } } if (inner + pad * 2 > room) return null; }
    // the first page: the name, and the table
    const T = Math.min(pair ? g(1.6, .3) : two ? g(1.7, .4) : g(2, .45), inner * .86 * 10 / yarnW(d.title, 10)); let y = pair ? g(1.3, .2) : g(1.4, .5); P.name = { s: d.title, x: T * .1, y, size: T }; y += T * 1.02 + sub * (1.5 + .25 * q); say(d.sub, 0, y, Math.min(sub, sub * inner / wide(d.sub, sub, 500, .06)), 500, .06, PALE); y += hd * (pair ? 1.6 + .3 * q : 1.7 + .5 * q); say('REPORTED', x1, y, hd, 600, .1, PALE); say('ACTUAL', x2, y, hd, 600, .1, PALE); y += hd * .55; P.rules.push([0, y, inner, 1.5]); P.bands.push({ x: -pad, y: -4, w: inner + pad * 2, h: y + 8, t: -1, d: .01 }); y += 4;
    const line = two ? a * (1.02 + .1 * q) + g(1.26, .36) : pair ? g(1.3, .16) : g(1.38, .28), top = y, up = two ? f * .08 : 0; R.forEach((r, i) => {
      const t = FIRST + i * ROW, y0 = top + i * line; if (two) { const b = y0 + a * (1.04 + .1 * q), v = b + g(1, .1); say(r.what, 0, b, a, 500, .05, PALE); say(r.said, 0, v, f, 600, .02, INK); say(r.was, x2, v, f, 700, .02, INK); P.cells.push({ x: 0, y: v, size: f, w: x2 - f * .5, y0, y1: y0 + line }); } else { const b = y0 + line * .5 + f * .36; say(r.what, 0, b, a, 500, .04, PALE); say(r.said, x1, b, f, 600, .02, INK); say(r.was, x2, b, f, 700, .02, INK); P.cells.push({ x: x1, y: b, size: f, w: x2 - x1 - f * .6, y0, y1: y0 + line }); }
      if (i) P.rules.push([0, y0 + up, inner, .7, 1]); P.bands.push({ x: -pad, y: y0 + up - .5, w: inner + pad * 2, h: line - .5, t, d: ROW });
    }); y = top + R.length * line; let t = FIRST + R.length * ROW + .15, X = 0, cw = inner;
    // the second page, or the rest of the first
    if (pair) { P.page = inner + pad * 2; X = P.page; cw = Math.min(room - P.page - pad * 2, max(d.care, c, 500, .03) + 1, f * 30); if (cw < f * 14) return null; P.left = y + g(.8, .3); y = g(1.4, .3); } else { const ry = y + (two ? f * .3 : f * .1); P.rules.push([0, ry, inner, 1.5]); P.bands.push({ x: -pad, y: ry - 2, w: inner + pad * 2, h: 4, t: t - .15, d: ROW }); y += g(.95, two ? .3 : .25); }
    const ms = pair ? g(1.6, .3) : g(1.75, .4); FIVE.forEach((k, i) => { const x = X + (cw - ms) * i / 4; P.marks.push({ k, x, y, s: ms }); P.bands.push({ x: x - ms * .3, y: y - ms * .15, w: ms * 1.6, h: ms * 1.3, t: t + i * .09, d: .12 }); }); y += ms + g(.35, .25); t += .6;
    const cl = c * (pair ? 1.24 + .1 * q : 1.25 + .17 * q); for (const s of d.care) for (const v of wrap(s, cw, c, 500, .03)) { say(v, X, y + cl * .74, c, 500, .03, INK); P.bands.push({ x: X - pad, y, w: cw + pad * 2, h: cl, t, d: .16 }); t += .16; y += cl; }
    P.H1 = y + g(.7, .25); // this is where the scissors went
    const fl = wrap(d.foot, cw, c, 600, .05), y2 = P.H1 + g(.75, .3); fl.forEach((s, i) => { say(s, X, y2 + (i + .74) * cl, c, 600, .05, INK); P.bands.push({ x: X - pad, y: y2 + i * cl - 2, w: cw + pad * 2, h: cl + 3, t: t + .7 + i * .5, d: .7 }); }); P.H2 = y2 + fl.length * cl + g(.65, .3); P.told = t + .7 + fl.length * .5;
    P.m = 34; P.H = Math.max(P.H2, P.left || 0); P.W = pair ? P.page + cw + pad * 2 : inner + pad * 2;
    const th = Math.max(50 / z, Math.min(f * 3.5, 66)), need = B + P.H2 + g(.7, .2) + th + g(.7, pair ? 0 : .4); if (P.W > room + .5 || need > h || pair && B + P.left + f * .8 > h) return null;
    const free = h - (B + P.H2 + th); P.tape = { h: th, y: B + P.H2 + Math.min(free * .46, f * 2.6) + th / 2 }; P.lx = Math.round((w - P.W) / 2); P.tape.x = P.lx + (pair ? (P.page + P.W) / 2 : P.W / 2); return P; // the red tape goes under the label, or under its second page
  }
  function plan(w, h, d) {
    const most = clamp(Math.min(h / 46, w / 24), 13, 26), all = [['one', 1.08, most], ['two', 1, most], ['pair', h < 540 ? .97 : .6, clamp(Math.min(h / 25, w / 50), 12, 18)]]; let best = null; for (const [m, k, big] of all) for (let f = big; f >= 12; f -= .25) { const P = lay(m, f, w, h, d); if (P) { if (!best || f * k > best.k) { P.k = f * k; best = P; } break; } } if (best) return Object.assign(best, { z: 1 });
    for (let q = .9; q > -.01; q -= .1) for (const [m] of all) { const P = lay(m, 12, w, h, d, q); if (P) return Object.assign(P, { z: 1 }); }
    for (let z = .97; z > .3; z -= .03) for (const [m] of all) { const P = lay(m, 12, w / z, h / z, d, 0, z); if (P) return Object.assign(P, { z }); } return null; // smaller than any phone: the whole thing shrinks
  }

  // ---------------------------------------------------------------- the cloth it lies on, at night
  const larger = (img, n) => { const b = mk(img.width * n, img.height * n), x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, b.width, b.height); return b; }; // a tiny picture made a few times larger, smoothly. The rest of the way it can be stretched the quick way; smoothly all the way takes ten times as long
  const cool = hex => { const p = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), l = p[0] * .3 + p[1] * .59 + p[2] * .11 - 153; return '#' + p.map((v, i) => Math.round(clamp(lerp(v, [127, 155, 214][i] + l, .46), 0, 255)).toString(16).padStart(2, '0')).join(''); }; // the moon takes about half the colour out of things
  const FIELDS = [[17, [['plain', '#92606a'], ['gingham', '#8a5862', '#9a6973'], ['sprig', '#a0674f', '#b07a62', '#e2bd92'], ['herring', '#85525f', '#936070'], ['dots', '#9c6350', '#ac7563', 3]]], [8, [['plain', '#8c9048'], ['gingham', '#81873f', '#8e944b'], ['sprig', '#868b43', '#999d58', '#e0d48e'], ['ticking', '#90944c', '#858a42'], ['dots', '#7b813b', '#8a9049', 3]]]];
  function ground(P, w, h, S) { // two blocks of the quilt with a strip between them: the one on the left, the one on the right, then the night. Each is a step
    const q = Math.min(S, Math.sqrt(1.9e6 / (w * h))), cv = mk(w * q, h * q), x = cv.getContext('2d'), F = new Felt(x, q), m = w / 2 + 30, y0 = P.B + 50, run = cool('#c8d0e2'); x.scale(q, q);
    const side = n => () => {
      const [seed, hues] = FIELDS[n], bx = n ? m + 60 : m - 1040; if (!n) { x.save(); x.scale(1.5, 1.5); x.fillStyle = x.createPattern(cloth('label-slate', FAB.dots(cool('#56658a'), cool('#6d7ba0'), 2)), 'repeat'); x.fillRect(0, 0, w, h); x.restore(); }
      for (const by of [y0, y0 + 1100]) {
        if (by > h) continue; for (const [o, a] of [[7, .12], [4, .18], [2, .25]]) { x.fillStyle = `rgba(10,4,26,${a})`; x.fillRect(bx - o + 2, by - o + 3, 980 + o * 2, 980 + o * 2); } x.save(); x.translate(bx, by); x.beginPath(); x.rect(0, 0, 980, 980); x.clip(); const R = rng(seed + by - y0); let prev = -1;
        fields(980, 980, seed + by - y0, 52000).forEach((p, i) => {
          let k = (i * 3 + R.int(0, 2)) % hues.length; if (k === prev) k = (k + 1) % hues.length; prev = k; const turn = R.range(-.4, .4), X = p.map(v => v[0] + bx), Y = p.map(v => v[1] + by); if (Math.max(...X) < 0 || Math.min(...X) > w || Math.max(...Y) < 0 || Math.min(...Y) > h) return; // off the screen
          const [kind, ...o] = hues[k]; patch(x, p, cloth('label-' + hues[k].join(), FAB[kind](...o.map(v => v[0] === '#' ? cool(v) : v))), turn, { S: q, print: 1.1, puff: 44, stitch: run });
        }); x.restore(); trace(x, box(bx, by, 980, 980)); x.lineWidth = 4; x.strokeStyle = INKY + '.4)'; x.stroke();
      }
    };
    const night = () => {
      for (const o of [-32, 32]) F.run([[m + o, y0 - 20], [m + o, h + 20]], run, { w: 1.6, dash: [9, 7] }); F.run([[-9, y0 - 14], [w + 9, y0 - 14]], run, { w: 1.6, dash: [9, 7] });
      // the day's thread comes in from the left, goes through the red tape and out again on the right
      const T = P.tape, l = w / 2 - P.W / 2, r = w / 2 + P.W / 2; F.run(smooth([[-40, T.y - h * .34], [l - Math.max(40, w * .12), T.y - h * .2], [l - Math.max(16, w * .03), T.y - h * .03], [T.x - T.h * 1.5, T.y + 2], [T.x, T.y], [T.x + T.h * 1.5, T.y - 1], [r + Math.max(12, w * .05), T.y + T.h * .5], [w + 50, T.y - h * .1]], false, 8), '#c0343c', { w: 3.4, dash: [10, 8] });
      x.globalCompositeOperation = 'multiply'; const m0 = moonlight(P, w, h); P.moon = larger(m0, 4); P.moon.w = m0.width * 14; P.moon.h = m0.height * 14; x.drawImage(P.moon, 0, 0, P.moon.w, P.moon.h); x.globalCompositeOperation = 'source-over'; P.bed = cv;
    };
    return [side(0), side(1), night];
  }
  function moonlight(P, w, h) { // the same window as before, only nearer: two panes by three on the slant, and dark towards the corners. One dot of this is 14 pixels
    const n = 14, c = mk(w / n + 2, h / n + 2), x = c.getContext('2d'), I = x.createImageData(c.width, c.height), pw = Math.max(P.W * .74, 250), ph = h * .42, b = Math.max(13, pw * .045), s = Math.max(15, pw * .055), pane = (u, size) => step(b - s, b + s, u) * (1 - step(size - b - s, size - b + s, u));
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) { const X = (i + .5) * n - w / 2, Y = (j + .5) * n - h * .46, v = (Y - .1 * X) / 1.03, u = X + .3 * v; let a = 0; for (let e = -1; e < 1; e++) for (let k = -1; k < 2; k++) a += pane(u - e * pw, pw) * pane(v - (k - .5) * ph, ph); const g = 1 - .5 * step(Math.min(w, h) * .3, Math.hypot(w, h) * .62, Math.hypot(X, Y)), p = (j * c.width + i) * 4; [[62, 206, 14], [70, 222, 12], [116, 255, 40]].forEach(([lo, hi, off], k) => { I.data[p + k] = lerp(off, lerp(lo, hi, Math.min(1, a)), g); }); I.data[p + 3] = 255; } x.putImageData(I, 0, 0); return c;
  }
  function binding(P, w, S) { // the folded strip round the edge of the quilt. The label comes out from under it
    const B = P.B, cv = mk(w * S, (B + 16) * S), x = cv.getContext('2d'); x.scale(S, S); let g = x.createLinearGradient(0, B - 2, 0, B + 13); g.addColorStop(0, 'rgba(8,6,28,.62)'); g.addColorStop(.35, 'rgba(8,6,28,.28)'); g.addColorStop(1, 'rgba(8,6,28,0)'); x.fillStyle = g; x.fillRect(0, B - 2, w, 16);
    x.save(); x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); for (let i = w + 4; i >= -4; i -= 4) x.lineTo(i, B + Math.sin(i * .045) * .5 + Math.sin(i * .011 + 1) * .9); x.closePath(); x.clip(); x.scale(1.2, 1.2); x.fillStyle = x.createPattern(cloth('label-bind', FAB.plain('#33406a')), 'repeat'); x.fillRect(0, 0, w, B + 4); x.scale(1 / 1.2, 1 / 1.2); g = x.createLinearGradient(0, 0, 0, B); g.addColorStop(0, 'rgba(8,6,30,.55)'); g.addColorStop(.3, 'rgba(8,6,30,.18)'); g.addColorStop(.62, 'rgba(150,170,230,.26)'); g.addColorStop(.86, 'rgba(8,6,30,.1)'); g.addColorStop(1, 'rgba(6,4,24,.62)'); x.fillStyle = g; x.fillRect(0, 0, w, B + 3); x.restore();
    new Felt(x, S).run([[-6, B - 6.5], [w + 6, B - 6.5]], '#9fb0dc', { w: 1.7, dash: [7, 5.5] }); return cv;
  }

  // ---------------------------------------------------------------- satin
  let THREADS = null; function threads() { // the weave: fine, close, and only just there
    if (THREADS) return THREADS; const n = 192, c = mk(n, n), x = c.getContext('2d'), R = rng(31); for (let i = 0; i < n; i += 2) { x.fillStyle = `rgba(40,42,90,${.012 + R() * .03})`; x.fillRect(i, 0, 1, n); x.fillStyle = `rgba(255,255,255,${.02 + R() * .05})`; x.fillRect(i + 1, 0, 1, n); }
    for (let j = 0; j < n; j += 4) { x.fillStyle = 'rgba(40,42,90,.035)'; x.fillRect(0, j, n, 1); } for (let i = 0; i < 1100; i++) { x.fillStyle = R() < .55 ? `rgba(255,255,255,${.04 + R() * .1})` : `rgba(40,42,90,${.02 + R() * .04})`; x.fillRect(Math.floor(R() * n), Math.floor(R() * n), 1, 2 + R() * 7); } return THREADS = c;
  }
  const TONE = (() => { const l = [[0, 82, 84, 124], [.3, 138, 141, 178], [.55, 186, 188, 212], [.78, 218, 218, 231], [.92, 240, 239, 244], [1, 255, 253, 249]], o = new Uint8ClampedArray(256 * 3); for (let v = 0; v < 256; v++) { let i = 1; while (i < l.length - 1 && v / 255 > l[i][0]) i++; const a = l[i - 1], b = l[i], t = (v / 255 - a[0]) / (b[0] - a[0]); for (let k = 0; k < 3; k++) o[v * 3 + k] = lerp(a[k + 1], b[k + 1], t); } return o; })();
  function face(x, P, ring, x0, y0, x1, y1, tilt, tint = 1) { // tilt(x, y): how steeply the satin falls away from the light there. It shines where the tilt is just right, and fades in and out along the way
    const n = 4, w = Math.ceil((x1 - x0) / n), h = Math.ceil((y1 - y0) / n), c = mk(w, h), q = c.getContext('2d'), I = q.createImageData(w, h), d = I.data; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const X = x0 + (i + .5) * n, Y = y0 + (j + .5) * n, t = tilt(X, Y), v = .74 - .31 * Math.tanh(t * 1.2) + .19 * (.6 + .4 * Math.sin(X / 118 + Y / 83 + 1)) * bell(t, -.23, .1) - .06 * bell(t, .26, .13), k = Math.round(clamp(v * tint) * 255) * 3, p = (j * w + i) * 4; d[p] = TONE[k]; d[p + 1] = TONE[k + 1]; d[p + 2] = TONE[k + 2]; d[p + 3] = 255; } q.putImageData(I, 0, 0);
    x.save(); trace(x, ring); x.clip(); x.drawImage(larger(c, 3), x0, y0, w * n, h * n); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = x.createPattern(threads(), 'repeat'); x.fillRect(0, 0, x.canvas.width, x.canvas.height); x.restore(); if (P.moon) { x.globalCompositeOperation = 'multiply'; x.globalAlpha = .12; x.drawImage(P.moon, -P.lx, -P.B, P.moon.w, P.moon.h); } x.restore();
  }
  function sides(W, y0, y1, o) { const l = [], r = []; for (let y = y0; y <= y1; y += 5) { const pin = 1.6 * Math.exp(-Math.max(0, y) / 10); l.push([o + pin + Math.sin(y * .0125 + o) * 1.3 + Math.sin(y * .031 + 2) * .5, y]); r.push([W + o - pin + Math.sin(y * .0105 + 2.2 + o) * 1.4 + Math.sin(y * .034) * .5, y]); } return [l, r]; }
  function satin(P, S) { // the picture, and the steps that paint it
    const M = P.m, W = P.W, cv = mk((W + M * 2) * S, (P.H + M * 2) * S), x = cv.getContext('2d'), x0 = P.page, wd = W - x0, at = l => l.map(p => [p[0] + x0, p[1]]); x.scale(S, S); x.translate(M, M); P.edge = [];
    const shade = (ring, dx, dy, blur, a) => { const q = .3, c = mk((W + M * 2) * q, (P.H + M * 2) * q), y = c.getContext('2d'); y.scale(q, q); y.translate(M - 4000, M); y.shadowColor = `rgba(6,4,28,${a})`; y.shadowBlur = blur * q; y.shadowOffsetX = (4000 + dx) * q; y.shadowOffsetY = dy * q; trace(y, ring); y.fill(); x.drawImage(c, -M, -M, c.width / q, c.height / q); }; // only the shadow, and small: it has no detail
    const fold = y => -.95 * bell(y, 5, 7) + .46 * bell(y, 24, 12) - .16 * bell(y, 58, 22), roll = (px, a, b) => -.2 * Math.exp(-(px - a) / 7) + .34 * Math.exp(-(b - px) / 8), crease = (px, y, yc, m, a) => { const e = (y - yc - px * m) / 7.5; return a * e * Math.exp(-e * e); }; // a crease rises on one side and falls on the other
    const waves = (px, y, k) => { const u = px / 420; return .17 * Math.sin(y / 49 + u * 1.5 + .7 + k + .5 * Math.sin(u * 2.6 + .4)) + .075 * Math.sin(y / 21 - u * 2.2 + 2.1 + k * 2) * (.55 + .45 * Math.sin(u * 2.3 + y / 120)) + .06 * Math.sin(u * 5 + y / 150 + k); }, flat = (px, y) => waves(px, y, 0) * clamp(y / 70) + fold(y) + .09 * Math.sin(px * .31 + Math.sin(px * .07) * 2) * Math.exp(-Math.max(0, y) / 10);
    const below = () => { // the layer underneath. It is a loop, so its end is a soft fold and not a cut
      const [l, r] = sides(wd, -M, P.H2 - 3, 2.2), e = P.H2, u = [...at(l), [x0 + 2.4, e], [x0 + 4.4, e + 2], [x0 + 8, e + 2.8], [x0 + wd * .4, e + 3.6], [W - 6, e + 1.9], [W - .4, e + 1], [W + 1.6, e - 1], ...at(r).reverse()];
      shade(u, 4, 8, 14, .62); face(x, P, u, x0 - 6, P.H1 - 40, W + 8, e + 6, (px, y) => waves(px, y, 4) * .7 + roll(px, x0 + 2, W + 2) - .26 * bell(y, e - 11, 9) + .8 * Math.exp(-(e + 4 - y) / 3.2) + .42 * Math.exp(-Math.abs(y - P.H1) / 15), .955); x.save(); trace(x, u); x.clip(); x.fillStyle = '#a9acc9'; x.fillRect(x0 - 6, -M, wd + 14, P.H1 - 39 + M); x.restore(); selvedge(x, u, at(l), at(r)); P.edge.push(u);
    }, first = () => { // the first page of two
      const b = P.left, [l, r] = sides(P.page, -M, b - 3, 0), pg = [...l, [.6, b - .4], [2.6, b + 1.6], [7, b + 2.2], [P.page * .5, b + 3], [P.page - 5, b + 1.9], [P.page - 1, b + .6], ...r.reverse()];
      shade(pg, 4, 8, 14, .62); face(x, P, pg, -6, -M, P.page + 6, b + 6, (px, y) => flat(px, y) + crease(px, y, b * .62, -.12, .34) + roll(px, 0, P.page + 40) - .24 * bell(y, b - 12, 9) + .8 * Math.exp(-(b + 3 - y) / 3.2) + .5 * Math.exp(-(P.page - px) / 10)); selvedge(x, pg, l, null); P.edge.push(pg);
    }, above = () => { // the top layer, as far as the scissors. They stopped once on the way across
      const cut = P.H1, R = rng(12), [l, r] = sides(wd, -M, cut - 6, 0), jag = []; for (let i = 0; i <= 46; i++) { const u = i / 46; jag.push([x0 + u * wd, cut + snip(u) + Math.sin(u * 8) * .45 + R.range(-.35, .35)]); } const top = [...at(l), ...jag, ...at(r).reverse()];
      x.save(); x.beginPath(); x.rect(x0 - 20, cut - 70, wd + 40, P.H2 - cut + 72); x.clip(); shade(top, 2, 5, 9, .6); x.restore(); x.save(); x.beginPath(); x.rect(x0 - 60, -M, W + 120, cut + 3 + M); x.clip(); shade(top, 4, 7, 14, .55); x.restore();
      face(x, P, top, x0 - 6, -M, W + 6, cut + 6, (px, y) => flat(px, y) + crease(px, y, cut * .8, -.16, .42) + crease(px, y, cut * .5, .1, .2) * clamp((px - W * .45) / 120) + roll(px, x0 ? x0 - 30 : 0, W) - .26 * bell(y, cut - 17, 12) + .22 * bell(y, cut - 1, 6) - (x0 ? .42 * Math.exp(-(px - x0) / 13) : 0)); selvedge(x, top, x0 ? null : at(l), at(r)); P.edge.push(top);
      x.lineCap = 'round'; for (let i = 0; i < 40; i++) { const u = R(), px = x0 + u * wd, py = cut + snip(u) - 1, n = i < 4 ? 11 + R() * 10 : 1.4 + R() * 3.6, b = R.range(-.5, .5) * n; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + b * .2, py + n * .6, px + b, py + n); x.lineWidth = .5 + R() * .45; x.strokeStyle = R() < .6 ? 'rgba(232,233,244,.9)' : 'rgba(160,164,196,.9)'; x.stroke(); } // threads coming loose along the cut
    };
    return { cv, steps: P.page ? [below, first, above] : [below, above] };
  }
  function selvedge(x, ring, l, r) { // down each side the weave is tighter
    x.save(); trace(x, ring); x.clip(); for (const [p, s] of [[l, 1], [r, -1]]) { if (!p) continue; const off = d => p.map(q => [q[0] + d * s, q[1]]); trace(x, off(1.6), false); x.lineWidth = 3.2; x.strokeStyle = 'rgba(70,74,124,.11)'; x.stroke(); trace(x, off(3.4), false); x.lineWidth = .7; x.strokeStyle = 'rgba(50,54,110,.2)'; x.stroke(); trace(x, off(1.5), false); x.lineWidth = 2; x.setLineDash([.8, 1.5]); x.strokeStyle = 'rgba(255,255,255,.28)'; x.stroke(); x.setLineDash([]); } x.restore();
  }

  // ---------------------------------------------------------------- everything printed, on nothing: it is laid over the satin so that the weave comes through
  let WORN = null; function worn() { if (WORN) return WORN; const n = 255, c = mk(n, n), x = c.getContext('2d'), R = rng(5); x.fillStyle = 'rgba(0,0,0,.13)'; for (let j = 0; j < n; j += 3) x.fillRect(0, j, n, 1); x.fillStyle = 'rgba(0,0,0,.4)'; for (let i = 0; i < 72; i++) x.fillRect(Math.floor(R() * n), Math.floor(R() * n), 1, 1 + R() * 2); return WORN = c; } // not quite all of the ink took
  function ink(P, S) {
    const M = P.m, cv = mk((P.W + M * 2) * S, (P.H + M * 2) * S), x = cv.getContext('2d'); x.scale(S, S); x.translate(M + P.pad, M); x.save(); x.translate(P.name.x, P.name.y); name(x, P.name.s, P.name.size, INK); x.restore();
    for (const [a, y, w, t, dots] of P.rules) { x.save(); x.beginPath(); x.moveTo(a, y); x.lineTo(a + w, y); x.lineWidth = t; x.strokeStyle = dots ? PALE : INK; x.globalAlpha = dots ? .55 : .9; if (dots) x.setLineDash([1.2, 2.6]); x.stroke(); x.restore(); }
    for (const q of P.text) print(x, q.s, q.x, q.y, q.size, q.wt, q.sp, q.ink); for (const q of P.marks) mark(x, q.k, q.x, q.y, q.s, INK);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-out'; x.fillStyle = x.createPattern(worn(), 'repeat'); x.fillRect(0, 0, cv.width, cv.height); return cv;
  }
  // ---- once it is all there it can be asked again: which row is this, print something else in it, and let the name swell for a moment
  function row(x, y) { const k = K; if (!k || !k.done) return -1; const P = k.P, X = x / P.z - P.lx, Y = y / P.z - P.B; if (X >= P.page && X <= P.W && Y > P.H1 - 14 && Y < P.H2 + 4) { k.at = X; return P.cells.length; } /* the torn end comes after the last row */ return X < 0 || X > (P.page || P.W) ? -1 : P.cells.findIndex(q => Y >= q.y0 && Y < q.y1); }
  function reprint(i, s) {
    const k = K, q = k && k.P.cells[i]; if (!q || !k.ink) return; k.d.rows[i].said = s; const P = k.P, x = k.ink.getContext('2d'), size = Math.min(q.size, q.size * q.w / wide(s, q.size, 600, .02)), r = [q.x - 1.5, q.y - q.size * .84, q.w + 1.5, q.size * 1.1]; x.save(); x.globalCompositeOperation = 'source-over'; x.setTransform(k.s, 0, 0, k.s, (P.m + P.pad) * k.s, P.m * k.s); x.beginPath(); x.rect(...r); x.clip(); x.clearRect(...r); print(x, s, q.x, q.y, size, 600, .02, INK);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-out'; x.fillStyle = x.createPattern(worn(), 'repeat'); x.fillRect(0, 0, k.ink.width, k.ink.height); x.restore(); k.pop = { r, t: k.t, d: .24, big: u => 1 + .5 * (1 - u) * (1 - u), see: u => clamp(u * 3), x: 0 };
  }
  function swell() { const k = K; if (!k || !k.ink) return; const n = k.P.name, w = yarnW(n.s, n.size); k.pop = { r: [-n.size * .2, n.y - n.size * .12, w + n.size * .4, n.size * 1.24], t: k.t, d: .9, big: u => 1 + .07 * Math.sin(Math.PI * u), see: () => 1, x: .5 }; }
  function printed(c, k, M, w, h, t) { // all of it; and if something has just been stamped on, that bit by itself, a little larger
    const o = k.pop, u = o ? (t - o.t) / o.d : 1; if (!(u < 1)) { k.pop = null; c.drawImage(k.ink, -M, -M, w, h); return; } const [x, y, a, b] = o.r, X = x + k.P.pad, z = o.big(Math.max(0, u)), cx = X + a * o.x, cy = y + b / 2; c.save(); c.beginPath(); c.rect(-M, -M, w, h); c.rect(X, y, a, b); c.clip('evenodd'); c.drawImage(k.ink, -M, -M, w, h); c.restore();
    c.save(); c.globalAlpha *= o.see(Math.max(0, u)); c.translate(cx, cy); c.scale(z, z); c.translate(-cx, -cy); c.beginPath(); c.rect(X, y, a, b); c.clip(); c.drawImage(k.ink, -M, -M, w, h); c.restore();
  }
  // ---- the torn end. It gives a little under a finger, a thread or two comes away; and every second time what is left of the next line looks out, and folds itself back
  const snip = u => u < .435 ? lerp(4.6, .2, u / .435) : lerp(-2.6, -7, (u - .435) / .565), NEXT = 'DO NOT REMOVE THIS LABEL', SHOWN = 2; // snip: how far the scissors strayed on the way across
  function tug() { // how often it has been touched, or 0 if it is not there yet
    const k = K; if (!k || !k.done) return 0; const P = k.P, u = k.torn || (k.torn = { n: 0, open: -99, loose: [] }), R = rng(60 + ++u.n), way = u.n % 2 ? -1 : 1; u.t = k.t; u.x = k.at; if (way > 0 && k.t - u.open > SHOWN + .4) u.open = k.t;
    for (const off of [0, 1]) u.loose.push({ off, t: k.t, x: clamp(u.x + (off ? -way : way) * (7 + R() * 19), P.page + 9, P.W - 9), L: 13 + R() * 8, b: (R() < .5 ? -1 : 1) * (4 + R() * 6) }); u.loose = u.loose.filter(q => !q.off || k.t - q.t < 2).slice(-6); return u.n;
  }
  function flap(c, k, M, t) { // the strip as it lies at this moment. Gives back its outline, unless it is at rest, because the ink has to know
    const { P, s, torn: u } = k, x0 = P.page, wd = P.W - x0, so = t - u.open, st = t - u.t, o = REDUCED ? +(so < SHOWN) : soft(so / .22) * (1 - soft((so - SHOWN) / .3)), foot = P.text.find(q => q.y > P.H1 && q.x >= x0), cap = foot.size * .72; let D = 7 + cap * .6; if (D > foot.y - cap - P.H1 - 3) D = foot.y + 2.5 - P.H1; // it comes out as far as there is room for it. Where there is none it covers the line underneath, all of it
    const shake = (v, d) => v < 0 || REDUCED ? 0 : clamp(v * 12) * Math.exp(-v * 4) * (Math.sin(v * 31 - d * .06) * 3 * Math.exp(-d / wd * 2) + 2.6 * Math.exp(-d * d / 1800));
    u.edge = x => { const q = (x - x0) / wd, d = Math.abs(x - u.x), e = P.H1 + snip(q) + Math.sin(q * 8) * .45; return [e, lerp(e, P.H1 + D + Math.sin(q * 23) * .7 + Math.sin(q * 61) * .5, o) + shake(st, d) + shake(so - SHOWN - .3, d) * .5]; }; // where it was cut, and where that is now
    if (st > 1.6 && so > SHOWN + 1.6) return null; const al = c.globalAlpha, a = clamp(o * 3), n = Math.max(2, Math.round(2.8 * s)), g = Math.round(4 * s), h = Math.round(14 * s), end = Math.round((P.W + 2 + M) * s), cols = [], bit = (x, w, y, m, to, as, from = x) => c.drawImage(k.blank.cv, from, y, w, m, x / s - M, to, w / s, as);
    for (let x = Math.round((x0 - 2 + M) * s); x < end; x += n) { const w = Math.min(n, end - x), X = (x + w / 2) / s - M; cols.push([x, w, X, ...u.edge(X)]); } const up = P.H1 - 10, [[l], [r]] = sides(wd, up, up, 0), A = x0 - .4, B = P.W + .4, line = [A, ...cols.map(q => q[2]).filter(x => x > x0 && x < P.W), B].map(x => [x, u.edge(x)[1]]), ring = [[x0 + l[0], up], [A, Math.min(P.H1 + 4.6, line[0][1])], ...line, [B, P.H1 - 7], [x0 + r[0], up]];
    if (a < 1) for (const [x, w, , e, y] of cols) { // the picture of it flutters, in narrow upright slices, and fades into the layer underneath
      if (!a && Math.abs(y - e) < .12) continue; const q = Math.round((e - 9 + M) * s), to = q / s - M + y - e; if (y > e) bit(x, w, q - 2, 2, q / s - M - 1, y - e + 1.5); bit(x, w, q, h, to, h / s); for (let i = 0; i < 4 && to + (h + i * g + g) / s < P.H2 - 1; i++) { c.globalAlpha = al * (.8 - i * .2); bit(x, w, q + h + i * g, g, to + (h + i * g) / s, g / s); } c.globalAlpha = al;
    }
    if (a) { // and when it comes out there is more of it: a shadow, the satin from above the cut drawn long, the weave, the crease it was folded along, and its own loose ends
      const q = Math.round((P.H1 - 13 + M) * s), R = rng(9), f = c.createLinearGradient(0, up, 0, P.H1 + D), in0 = x0 + Math.max(0, l[0]) + 1.2, in1 = P.W + Math.min(0, r[0] - wd) - 1.2; c.save(); c.globalAlpha = al * a; for (let i = 5; i >= 0; i--) { trace(c, line.map(p => [p[0] + i * .3, p[1] + .4 + i * .5]), false); c.lineWidth = 1.6 + i * 2.2; c.strokeStyle = 'rgba(16,14,50,' + (.17 - i * .02) + ')'; c.stroke(); }
      c.save(); trace(c, ring); c.clip(); for (const [x, w, X, , y] of cols) bit(x, w, q, Math.round(5 * s), q / s - M, y + 2 - q / s + M, Math.round((clamp(X, in0, in1) + M) * s - w / 2)); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = k.weave || (k.weave = c.createPattern(threads(), 'repeat')); c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
      for (const [at, col] of [[0, 'rgba(44,46,100,.26)'], [.14, 'rgba(44,46,100,.08)'], [.32, 'rgba(255,255,255,.3)'], [.7, 'rgba(255,255,255,0)'], [1, 'rgba(44,46,100,.16)']]) f.addColorStop(at, col); c.globalAlpha = al * o; c.fillStyle = f; c.fillRect(x0 - 3, up, wd + 6, D + 14); c.restore();
      c.lineCap = 'round'; for (let i = 0; i < 34; i++) { const x = x0 + 3 + (i + R() * .8) / 34 * (wd - 6), y = u.edge(x)[1] - .8, n = i % 9 ? 1.4 + R() * 3.2 : 5 + R() * 5, b = (R() - .5) * n; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + b * .2, y + n * .6, x + b, y + n); c.lineWidth = .5 + R() * .45; c.strokeStyle = R() < .6 ? 'rgba(236,237,247,.95)' : 'rgba(160,164,196,.9)'; c.stroke(); } c.restore();
    }
    u.o = o; u.y = P.H1 + lerp(0, D, o) + cap * .4; u.foot = foot; return ring;
  }
  function remnant(c, k, ring, M, w, h, t) { // the ink: none where the strip lies over it, and on the strip the tops of the letters
    const { P, torn: u } = k; c.save(); c.beginPath(); c.rect(-M, -M, w, h); ring.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.clip('evenodd'); printed(c, k, M, w, h, t); c.restore();
    if (u.o > .3) { c.save(); trace(c, ring); c.clip(); c.globalAlpha *= soft((u.o - .3) / .5); print(c, NEXT, u.foot.x + P.pad, u.y, u.foot.size, 500, .03, INK); c.restore(); }
  }
  function fray(c, k, t) { // the threads that came away. One stays, and one goes
    const u = k.torn, al = c.globalAlpha; c.save(); c.globalCompositeOperation = 'source-over'; c.lineCap = 'round';
    for (const q of u.loose) {
      const v = t - q.t, g = soft(v / .18), L = q.L * g; let x = q.x, y = u.edge(x)[1] - 1, b = (q.b + (REDUCED ? 0 : Math.sin(t * 1.9 + x) * 1.3)) * g, a = 1; if (q.off) { if (REDUCED || v > 1.8) continue; const f = v / 1.8; x += q.b * 4 * f + Math.sin(v * 5 + q.x) * 4 * f; y += 2 * g + 18 * f + 44 * f * f; b = q.b * Math.cos(v * 4) * 1.5 * g; a = 1 - f * f; }
      c.globalAlpha = al * a; for (const [d, w, col] of [[.8, 1.3, 'rgba(24,24,66,.32)'], [0, .85, '#f2f2fa']]) { c.beginPath(); c.moveTo(x + d * .7, y + d); c.bezierCurveTo(x + b * .1 + d * .7, y + L * .4 + d, x + b * 1.5 + d * .7, y + L * .55 + d, x + b + d * .7, y + L + d); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
    } c.restore();
  }
  function again(P, d, S) { // the same woven tape as every other control, in the colour of the way on
    const h = P.tape.h, T = tape(d.again || 'AGAIN', h / 1.62, { ink: '#f8ecd6', bg: RED, S }), M = 14, w = T.tw, cv = mk((w + M * 2) * S, (h + M * 2) * S), x = cv.getContext('2d'); x.scale(S, S); x.translate(M, M); x.save(); x.shadowColor = 'rgba(6,2,20,.7)'; x.shadowBlur = 9 * S; x.shadowOffsetX = 3 * S; x.shadowOffsetY = 5 * S; x.fillStyle = RED; x.fillRect(0, 0, w, h); x.restore(); x.drawImage(T.img, -2, -2, T.w, T.h); const F = new Felt(x, S); for (const px of [h * .17, w - h * .17]) F.run([[px, h * .2], [px, h * .82]], '#f8ecd6', { w: 1.8, dash: [4.4, 3.6] }); P.tape.w = w; return cv;
  }

  // ---------------------------------------------------------------- one frame
  const SPOT = mk(1, 1).getContext('2d'), look = img => SPOT.drawImage(img, 0, 0, 1, 1); // a browser puts painting off until somebody looks. Looking at once keeps the work in the step it belongs to
  const same = (w, h, S, d) => K && K.w === w && K.h === h && K.S === S && K.d === d;
  function draw(c, w, h, d, t) {
    const m = c.getTransform(), S = Math.max(.5, Math.hypot(m.a, m.b)); if (!same(w, h, S, d)) { const P = plan(w, h, d); if (!P) return; const W = w / P.z, H = h / P.z, s = S * P.z, k = K = { w, h, S, d, P, W, H, s, show: 0 }; k.blank = satin(P, s); k.todo = [...ground(P, W, H, s), ...k.blank.steps.map(f => () => { f(); look(k.blank.cv); }), () => look(k.seam = binding(P, W, s)), () => look(k.ink = ink(P, s)), () => look(k.tape = again(P, d, s))]; }
    const k = K, P = k.P; if (k.todo.length) do k.todo.shift()(); while (k.todo.length && t > .5); // one a frame, unless the window has just been turned round: then all at once
    c.save(); c.scale(P.z, P.z); const a0 = c.globalAlpha; if (P.bed) { c.globalAlpha = a0 * soft(t / .6); c.drawImage(P.bed, 0, 0, k.W, k.H); }
    if (k.ink) {
      const M = P.m, e = ease.out((t - .16) / 1.04), dot = v => Math.round((v - M) * k.s) / k.s + M, sw = k.blank.cv.width / k.s, sh = k.blank.cv.height / k.s, y = P.H * (.5 + .5 * Math.sin(t * .22 - 1.5 + 2.1 * e)), b = 46 + P.H * .07; // dot: on whole pixels, or the small print goes soft
      c.globalAlpha = a0; c.save(); c.beginPath(); c.rect(0, P.B - 2, k.W, k.H); c.clip(); c.translate(dot(P.lx), dot(P.B - (1 - e) * (P.H + 60))); c.drawImage(k.blank.cv, -M, -M, sw, sh); const ring = k.torn ? flap(c, k, M, t) : null;
      // the moon does not move, but satin never quite lies still: one slow glint goes up and down it, under the print
      if (!k.glint) { k.glint = c.createLinearGradient(0, -b, 0, b); for (const [at, a] of [[0, 0], [.2, .06], [.38, .26], [.5, .46], [.62, .26], [.8, .06], [1, 0]]) k.glint.addColorStop(at, `rgba(255,253,247,${a})`); }
      c.save(); c.beginPath(); for (const p of P.edge) { p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); } c.clip(); c.transform(1, -.13, 0, 1, 0, y + P.W * .065); c.fillStyle = k.glint; c.fillRect(-20, -b, P.W + 40, b * 2); c.restore();
      c.globalCompositeOperation = 'multiply'; k.t = t; if (t >= P.told + .8) { k.done = 1; if (ring) remnant(c, k, ring, M, sw, sh, t); else printed(c, k, M, sw, sh, t); if (k.torn) fray(c, k, t); } else for (const q of P.bands) { const p = (t - q.t) / q.d; if (p > 0) strip(c, k.ink, q.x + P.pad, q.y, q.w, q.h, M, k.s, p); }
      c.restore(); c.globalAlpha = a0 * soft(t / .3); c.drawImage(k.seam, 0, 0, k.W, k.seam.height / k.s);
    }
    k.show = soft((t - (d.againAt === undefined ? 10 : d.againAt)) / .8); if (k.tape && k.show > 0) { const T = P.tape, tw = k.tape.width / k.s, th = k.tape.height / k.s, whole = v => Math.round(v * k.s) / k.s; c.globalAlpha = a0 * k.show; const hot = d.hot || 0; if (hot < .01) c.drawImage(k.tape, whole(T.x - tw / 2), whole(T.y - th / 2), tw, th); else { const z = 1 + hot * .06; c.save(); c.translate(T.x, T.y); c.rotate(-.012 * hot); c.scale(z, z); c.globalAlpha = a0 * k.show * hot; c.fillStyle = '#ffcf4d'; c.fillRect(-T.w / 2 - 4, -T.h / 2 - 4, T.w + 8, T.h + 8); c.globalAlpha = a0 * k.show; c.drawImage(k.tape, -tw / 2, -th / 2, tw, th); c.restore(); } }
    c.restore();
  }
  function strip(c, img, x, y, w, h, M, S, p) { // one line coming out of the printer: from left to right with a soft front
    const f = 22, to = p >= 1 ? w : p * (w + f) - f, cut = (a, b, al) => { a = Math.max(0, a); b = Math.min(w, b); if (b - a < .5) return; const sx = Math.round((x + a + M) * S), sy = Math.round((y + M) * S), sw = Math.round((x + b + M) * S) - sx, sh = Math.round((y + h + M) * S) - sy, g = c.globalAlpha; if (sw < 1 || sh < 1) return; c.globalAlpha = g * al; c.drawImage(img, sx, sy, sw, sh, sx / S - M, sy / S - M, sw / S, sh / S); c.globalAlpha = g; };
    cut(0, to, 1); if (p < 1) for (let i = 0; i < 5; i++) cut(Math.max(0, to + i * f / 5), to + (i + 1) * f / 5, 1 - (i + .5) / 5);
  }
  function hit(x, y) { if (!K || !K.tape || K.show < .3) return false; const { P } = K, T = P.tape; return Math.abs(x / P.z - T.x) < T.w / 2 + 18 && Math.abs(y / P.z - T.y) < T.h / 2 + 16; }
  return { draw, hit, row, say: reprint, swell, tug, plan: () => K && K.P, drop: () => { K = null; } }; // plan: the layout in use, for checking. drop: let go of the pictures (15 to 23 MB) when a new day starts
})();

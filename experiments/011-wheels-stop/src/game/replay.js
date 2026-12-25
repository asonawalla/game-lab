// The flight recorder. Thirty times a second it writes one row of numbers; playback turns rows back into a view state, so cameras, HUD, sound
// and smoke cannot tell a replay from a flight. Ghosts are the same recording squeezed into a few kilobytes and kept between visits.
import { createState, PHASE, EV } from '../shared/state.js';
import { clamp } from '../shared/math.js';

export const RATE = 30;
const EVERY = 4;                     // sim steps (1/120 s) per row
const BLOCK = 900;                   // rows per block: 30 s. Growing means one new block, never a copy.
const PHASES = Object.values(PHASE), SURFACES = ['runway', 'overrun', 'shoulder', 'grass', 'lakebed', 'sand', 'water', 'trees'];
const CAUTIONS = ['', 'GEAR', 'SINK RATE', 'PULL UP', 'TAIL SCRAPE', 'BANK', 'SPEED', 'LOW ENERGY'];

// Plain numbers that are stored and blended as they are. Position, velocity and attitude come first and are treated separately.
const FIELDS = ['eas', 'tas', 'mach', 'qbar', 'nz', 'accelX', 'radAlt', 'alpha', 'beta', 'p', 'q', 'r', 'elevon', 'aileron', 'rudder', 'bodyFlap', 'speedbrake', 'speedbrakeCmd', 'gearPos',
  'strutL', 'strutR', 'strutN', 'wheelSpeed', 'chutePos', 'brake', 'buffet', 'scrape'];
const GUID = ['gammaCmd', 'trackCmd', 'bankCmd', 'hErr', 'gammaRef', 'xtrack', 'rangeToGo', 'flareCue', 'easRef', 'energy', 'sbAuto'];
const F0 = 10, G0 = F0 + FIELDS.length, W0 = G0 + GUID.length, H0 = W0 + 2, BITS = H0 + 4;
const WIDTH = BITS + 1;
const num = (x) => (x - x === 0 ? x : 0);

export class Recorder {
  constructor() { this.blocks = []; this.reset(); }
  /** Blocks are kept for the next run: a restart allocates nothing. */
  reset() { this.n = 0; this.tick = 0; this.events = []; this.end = 0; this.closed = false; this.failures = []; }
  /** Call after every sim step, and once before the first. */
  step(s) { if (this.tick++ % EVERY === 0) this.write(s); }
  write(s) {
    const b = (this.n / BLOCK) | 0; if (b >= this.blocks.length) this.blocks.push(new Float32Array(BLOCK * WIDTH));
    const d = this.blocks[b], o = (this.n % BLOCK) * WIDTH; this.n++;
    d[o] = s.pos.x; d[o + 1] = s.pos.y; d[o + 2] = s.pos.z; d[o + 3] = s.vel.x; d[o + 4] = s.vel.y; d[o + 5] = s.vel.z;
    d[o + 6] = s.quat.x; d[o + 7] = s.quat.y; d[o + 8] = s.quat.z; d[o + 9] = s.quat.w;
    for (let i = 0; i < FIELDS.length; i++) d[o + F0 + i] = num(s[FIELDS[i]]);
    const g = s.guid; for (let i = 0; i < GUID.length; i++) d[o + G0 + i] = num(g[GUID[i]]);
    d[o + W0] = s.wind.x; d[o + W0 + 1] = s.wind.z; d[o + H0] = g.hac.x; d[o + H0 + 1] = g.hac.z; d[o + H0 + 2] = g.hac.r; d[o + H0 + 3] = g.hac.turnRemaining;
    // 24 bits survive in a float: phase 4, gear 2, chute 3, tyres 3, surface 3, caution 3, and six flags.
    d[o + BITS] = Math.max(0, PHASES.indexOf(s.phase)) | s.gear << 4 | s.chute << 6 | Math.min(7, s.tireBlown) << 9 | Math.max(0, SURFACES.indexOf(s.surface)) << 12 | Math.max(0, CAUTIONS.indexOf(s.caution)) << 15
      | (s.wowMain ? 1 : 0) << 18 | (s.wowNose ? 1 : 0) << 19 | (s.speedbrakeAuto ? 1 : 0) << 20 | (s.autopilot ? 1 : 0) << 21 | (g.hac.active ? 1 : 0) << 22 | (g.hac.dir > 0 ? 1 : 0) << 23;
  }
  event(ev) { this.events.push({ type: ev.type, t: ev.t, data: ev.data }); if (ev.type === EV.FAILURE && ev.data) this.failures.push({ t: ev.t, code: ev.data.code }); }
  /** The run is over: the very last state gets its own row, however little time after the previous one. */
  close(s) { if (this.closed) return; this.closed = true; this.end = s.t; this.write(s); }
  get duration() { return this.closed ? this.end : Math.max(0, this.n - 1) / RATE; }
  row(i) { return this.blocks[(i / BLOCK) | 0]; }
  time(i) { return this.closed && i === this.n - 1 ? this.end : i / RATE; }
}

/** Reads a recording at any time into a view state. */
export class Playback {
  constructor(rec) { this.rec = rec; this.t = 0; this.ev = 0; this.out = createState(); this.out.failures = []; this.out.scrape = 0; this.pick = 0; }
  get duration() { return this.rec.duration; }
  /** Move the clock. emit(event) gets everything that happened in between, when moving forward. */
  advance(dt, emit) {
    const E = this.rec.events, to = clamp(this.t + num(dt), 0, this.duration);
    while (this.ev < E.length && E[this.ev].t <= to) { if (emit && dt > 0) emit(E[this.ev]); this.ev++; }
    this.t = to;
  }
  /** Jump without firing anything. */
  seek(t) { this.t = clamp(num(t), 0, this.duration); const E = this.rec.events; this.ev = 0; while (this.ev < E.length && E[this.ev].t <= this.t) this.ev++; }
  sample(t = this.t, out = this.out) {
    const R = this.rec, last = R.n - 1; if (last < 0) return out;
    let i = clamp(Math.floor(t * RATE + 1e-6), 0, Math.max(0, last - 1)); if (R.closed && i > 0 && R.time(i) > t) i--;
    const j = Math.min(i + 1, last), t0 = R.time(i), h = Math.max(1e-6, R.time(j) - t0), k = j === i ? 0 : clamp((t - t0) / h, 0, 1);
    const A = R.row(i), B = R.row(j), a = (i % BLOCK) * WIDTH, b = (j % BLOCK) * WIDTH, m = 1 - k, near = k >= 1 ? B : A, n = k >= 1 ? b : a;
    // Position by cubic from position and velocity: at 30 rows a second a straight line would already show as a tremble next to the camera.
    const k2 = k * k, k3 = k2 * k, h00 = 2 * k3 - 3 * k2 + 1, h10 = (k3 - 2 * k2 + k) * h, h01 = 3 * k2 - 2 * k3, h11 = (k3 - k2) * h;
    const p = out.pos, v = out.vel, q = out.quat;
    p.x = h00 * A[a] + h10 * A[a + 3] + h01 * B[b] + h11 * B[b + 3]; p.y = h00 * A[a + 1] + h10 * A[a + 4] + h01 * B[b + 1] + h11 * B[b + 4]; p.z = h00 * A[a + 2] + h10 * A[a + 5] + h01 * B[b + 2] + h11 * B[b + 5];
    v.x = m * A[a + 3] + k * B[b + 3]; v.y = m * A[a + 4] + k * B[b + 4]; v.z = m * A[a + 5] + k * B[b + 5];
    blend(q, A[a + 6], A[a + 7], A[a + 8], A[a + 9], B[b + 6], B[b + 7], B[b + 8], B[b + 9], k);
    for (let f = 0; f < FIELDS.length; f++) out[FIELDS[f]] = m * A[a + F0 + f] + k * B[b + F0 + f];
    const g = out.guid; for (let f = 0; f < GUID.length; f++) g[GUID[f]] = m * A[a + G0 + f] + k * B[b + G0 + f];
    out.wind.x = m * A[a + W0] + k * B[b + W0]; out.wind.y = 0; out.wind.z = m * A[a + W0 + 1] + k * B[b + W0 + 1];
    g.hac.x = near[n + H0]; g.hac.z = near[n + H0 + 1]; g.hac.r = near[n + H0 + 2]; g.hac.turnRemaining = near[n + H0 + 3];
    const bits = near[n + BITS] | 0;
    out.phase = PHASES[bits & 15] || PHASE.OGS; out.gear = bits >> 4 & 3; out.chute = bits >> 6 & 7; out.tireBlown = bits >> 9 & 7; out.surface = SURFACES[bits >> 12 & 7]; out.caution = CAUTIONS[bits >> 15 & 7];
    out.wowMain = !!(bits >> 18 & 1); out.wowNose = !!(bits >> 19 & 1); out.speedbrakeAuto = !!(bits >> 20 & 1); out.autopilot = !!(bits >> 21 & 1); g.hac.active = !!(bits >> 22 & 1); g.hac.dir = bits >> 23 & 1 ? 1 : -1;
    out.t = clamp(t, 0, this.duration); fillAngles(out); g.hRef = out.alt - g.hErr;
    let c = 0; const F = R.failures; while (c < F.length && F[c].t <= out.t) { out.failures[c] = F[c].code; c++; } out.failures.length = c;
    return out;
  }
}

function blend(q, ax, ay, az, aw, bx, by, bz, bw, k) {
  const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -k : k, m = 1 - k, x = m * ax + s * bx, y = m * ay + s * by, z = m * az + s * bz, w = m * aw + s * bw, n = 1 / (Math.hypot(x, y, z, w) || 1);
  q.x = x * n; q.y = y * n; q.z = z * n; q.w = w * n;
}
/** What follows from position, velocity and attitude need not be stored. */
function fillAngles(s) {
  const q = s.quat, v = s.vel, gs = Math.hypot(v.x, v.z);
  const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  s.pitch = Math.asin(clamp(fy, -1, 1)); s.hdg = Math.atan2(fx, -fz); s.roll = Math.atan2(-2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
  s.alt = s.pos.y; s.vs = v.y; s.gs = gs; s.gamma = gs > 0.5 || Math.abs(v.y) > 0.5 ? Math.atan2(v.y, gs) : 0; s.track = gs > 3 ? Math.atan2(v.x, -v.z) : s.hdg;
}

const SEEN_M = 15000 * 0.3048;   // from higher up she is a dot in a tower camera
/** Facts a director needs, read from the events. */
export function runFacts(rec, record) {
  const at = (type) => rec.events.find((e) => e.type === type)?.t ?? null;
  const last = new Playback(rec).sample(rec.duration), crash = record?.crash?.t ?? null;
  // Where the runway-side camera waits. Without a touchdown: at the spot where it ended, if that was at ground level and beside the runway.
  const low = crash !== null && last.radAlt < 40 && Math.abs(last.pos.x) < 260;
  // Where the long part of it can be found again: Mach 1, the turn, and the height below which a camera on the ground has something to see.
  let near = 0; if (rec.n > 8) { const p = new Playback(rec); for (near = rec.duration; near > 0 && p.sample(near).pos.y < SEEN_M; near -= 1); }
  return { end: rec.duration, near: Math.max(0, near), mach1: at(EV.MACH1), turn: at(EV.HAC_START), low, td: record?.td?.t ?? null, tdZ: record?.td ? -record.td.downrange : low ? last.pos.z : null, nose: record?.nose?.t ?? null, chute: at(EV.CHUTE_DEPLOY), stop: record?.stop?.t ?? null, crash };
}

// ------------------------------------------------------------------------------------------------ ghosts
export const GHOST = { prefix: 'wheels-stop.ghost.', every: 6, rows: 1950, unit: 0.05, total: 1000000 /* characters over all ghosts: a browser gives a page five million */, each: 40000 };
const G_WIDTH = 7; // position step x y z, attitude x y z (w follows), and one word of configuration

/** Squeeze a finished recording into a short string. */
export function packGhost(rec, meta = {}) {
  const every = Math.max(GHOST.every, Math.ceil(rec.n / GHOST.rows)), n = Math.floor((rec.n - 1) / every) + 1; if (n < 4) return null;
  const w = new Int16Array(n * G_WIDTH), first = rec.row(0), at = [first[0], first[1], first[2]], cur = [0, 0, 0], u = GHOST.unit;
  for (let i = 0; i < n; i++) {
    const r = i * every, d = rec.row(r), o = (r % BLOCK) * WIDTH, k = i * G_WIDTH;
    for (let a = 0; a < 3; a++) { const goal = Math.round((d[o + a] - at[a]) / u), step = clamp(goal - cur[a], -32767, 32767); w[k + a] = step; cur[a] += step; } // integer steps: errors do not pile up
    const sg = d[o + 9] < 0 ? -32767 : 32767; w[k + 3] = d[o + 6] * sg; w[k + 4] = d[o + 7] * sg; w[k + 5] = d[o + 8] * sg;
    const q = (x) => Math.round(clamp(x, 0, 1) * 15), f = (name) => d[o + F0 + FIELDS.indexOf(name)];
    w[k + 6] = q(f('gearPos')) | q(f('speedbrake')) << 4 | q(f('chutePos')) << 8 | ((d[o + BITS] | 0) >> 6 & 7) << 12;
  }
  const text = JSON.stringify({ v: 1, ...meta, every, n, at: at.map((x) => Math.round(x * 100) / 100), d: toText(new Uint8Array(w.buffer)) });
  return text.length <= GHOST.each ? text : null;
}

export class Ghost {
  /** Returns null for anything that is not a sound ghost. */
  static from(text) {
    try {
      const o = JSON.parse(text); if (!o || o.v !== 1 || !(o.n >= 4 && o.n <= 4000) || !(o.every >= 1 && o.every <= 120) || !Array.isArray(o.at) || !o.at.every((x) => Number.isFinite(x))) return null;
      const bytes = fromText(o.d); if (bytes.length !== o.n * G_WIDTH * 2) return null;
      return new Ghost(o, new Int16Array(bytes.buffer));
    } catch { return null; }
  }
  constructor(o, w) {
    this.meta = o; this.n = o.n; this.h = o.every / RATE; this.w = w; const P = this.p = new Float32Array(o.n * 3), c = [0, 0, 0];
    for (let i = 0; i < o.n; i++) for (let a = 0; a < 3; a++) { c[a] += w[i * G_WIDTH + a]; P[i * 3 + a] = o.at[a] + c[a] * GHOST.unit; }
    this.out = createState(); this.out.failures = []; this.out.scrape = 0;
  }
  get duration() { return (this.n - 1) * this.h; }
  sample(t) {
    const s = this.out, x = clamp(t / this.h, 0, this.n - 1), i = Math.min(this.n - 2, Math.floor(x)), k = x - i, P = this.p, W = this.w, a = i * 3, z = Math.max(0, i - 1) * 3, b = a + 3, e = Math.min(this.n - 1, i + 2) * 3, k2 = k * k, k3 = k2 * k;
    const c0 = -0.5 * k3 + k2 - 0.5 * k, c1 = 1.5 * k3 - 2.5 * k2 + 1, c2 = -1.5 * k3 + 2 * k2 + 0.5 * k, c3 = 0.5 * k3 - 0.5 * k2, p = s.pos;
    p.x = c0 * at(P, z, a, b) + c1 * P[a] + c2 * P[b] + c3 * at(P, e, b, a); p.y = c0 * at(P, z + 1, a + 1, b + 1) + c1 * P[a + 1] + c2 * P[b + 1] + c3 * at(P, e + 1, b + 1, a + 1); p.z = c0 * at(P, z + 2, a + 2, b + 2) + c1 * P[a + 2] + c2 * P[b + 2] + c3 * at(P, e + 2, b + 2, a + 2);
    const v = s.vel; v.x = (P[b] - P[a]) / this.h; v.y = (P[b + 1] - P[a + 1]) / this.h; v.z = (P[b + 2] - P[a + 2]) / this.h;
    const u = i * G_WIDTH, w = u + G_WIDTH, f = 1 / 32767, ax = W[u + 3] * f, ay = W[u + 4] * f, az = W[u + 5] * f, bx = W[w + 3] * f, by = W[w + 4] * f, bz = W[w + 5] * f;
    blend(s.quat, ax, ay, az, Math.sqrt(Math.max(0, 1 - ax * ax - ay * ay - az * az)), bx, by, bz, Math.sqrt(Math.max(0, 1 - bx * bx - by * by - bz * bz)), k);
    const c = W[u + 6]; s.gearPos = (c & 15) / 15; s.speedbrake = (c >> 4 & 15) / 15; s.chutePos = (c >> 8 & 15) / 15; s.chute = c >> 12 & 7; s.t = t; s.radAlt = p.y;
    fillAngles(s); return s;
  }
}

/** Neighbour for the spline; where the recording ends the line simply goes on straight. */
const at = (P, i, end, inner) => (i === end ? 2 * P[end] - P[inner] : P[i]);

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toText(b) { let s = ''; for (let i = 0; i < b.length; i += 3) { const n = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += CHARS[n >> 18] + CHARS[n >> 12 & 63] + (i + 1 < b.length ? CHARS[n >> 6 & 63] : '=') + (i + 2 < b.length ? CHARS[n & 63] : '='); } return s; }
function fromText(s) { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }

/** Best runs in localStorage. Never trusted, never fatal: what a full or forbidden storage does not take is kept in memory, and is gone with the page. */
export function createGhostStore(storage = (() => { try { return globalThis.localStorage || null; } catch { return null; } })()) {
  // Dailies share one slot for each place to begin: yesterday's ghost is of no use to anybody.
  const mem = new Map(), slot = (id) => GHOST.prefix + String(id).replace(/^daily[^@]*/, 'daily'), far = (k) => (k.endsWith('@long') ? 0 : 1), all = () => { const l = [...mem.keys()]; try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(GHOST.prefix) && !mem.has(k)) l.push(k); } } catch { /* none */ } return l; };
  const read = (k) => { if (mem.has(k)) return mem.get(k); try { return storage ? storage.getItem(k) : null; } catch { return null; } }, drop = (k) => { mem.delete(k); try { storage?.removeItem(k); } catch { /* gone */ } };
  const age = (text) => { const m = /"saved":(\d+)/.exec(text || ''); return m ? Number(m[1]) : 0; };
  return {
    load(id) { const g = Ghost.from(read(slot(id))); return g && g.meta.id === id ? g : null; },
    save(id, rec, { total = 0, assist = 'pilot', medal, epoch } = {}, now = Date.now()) {
      const text = packGhost(rec, { id, total, assist, medal, epoch, saved: now }); if (!text) return false;
      drop(slot(id));
      const others = all().map((k) => { const t = read(k); return { k, n: (t || '').length, at: age(t) }; }).sort((a, b) => far(a.k) - far(b.k) || a.at - b.at);   // the big ones first: thirteen of them must not cost anybody the short ones
      let sum = text.length + others.reduce((a, o) => a + o.n, 0);
      while (sum > GHOST.total && others.length) { const o = others.shift(); drop(o.k); sum -= o.n; }
      const stored = others.filter((o) => !mem.has(o.k));
      for (;;) { try { storage.setItem(slot(id), text); return true; } catch { if (!stored.length) break; drop(stored.shift().k); } } // full: the next in line makes room
      mem.set(slot(id), text); return true;
    },
    remove(id) { drop(slot(id)); },
    clear() { for (const k of all()) drop(k); },
    size() { return all().reduce((a, k) => a + (read(k) || '').length, 0); },
  };
}

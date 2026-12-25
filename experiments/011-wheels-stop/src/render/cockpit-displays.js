// The glowing screens of the forward panel. Text and tapes live in small canvases, one repainted and uploaded at a time (each at most
// 8 times a second, and twice where only their upper edge is in the picture: strip()); the attitude ball and its needles are drawn by the shader every frame, so the one thing that must be smooth is.
//   0 commander's flight display   1 VERT SIT (altitude against range)   2 HORIZ SIT (the turn seen from above)   3 systems
import * as THREE from 'three';
import { clamp } from '../shared/math.js';
import { CHUTE, GEAR, PHASE } from '../shared/state.js';
import { DEG, M2FT, M2NM, MS2KT } from '../shared/units.js';
import { DISPLAYS, displayQuad, PANEL } from './cockpit-interior.js';
import { lightChunk } from './cockpit-shaders.js';

const N = 256, SOURCE = [0, 1, 2, 3, 0, 1]; // which picture each of the six screens shows
const FONT = '"Liberation Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace', num = (x, d = 0) => (Number.isFinite(x) ? x : d);
const BALL = { x: 128, y: 88, r: 60 };
const REPAINT = { low: 1 / 8, full: 1 / 16, strip: 1 / 4 }; // s from one screen to the next
// Numbers become strings through this table, so repainting makes no garbage worth mentioning.
const STR = Array.from({ length: 1000 }, (_, i) => String(i)), P3 = Array.from({ length: 1000 }, (_, i) => String(i).padStart(3, '0'));
const str = (n) => (n >= 0 && n < 1000 ? STR[n | 0] : String(Math.round(n)));

const GREEN = '#58ff9a', DIM = '#2a8f55', WHITE = '#f0f4f2', AMBER = '#ffc04a', MAG = '#ff5ae0', CYAN = '#6fd8ff';

function paintFlight(g, vs) {
  g.fillStyle = '#04070a'; g.fillRect(0, 0, N, N); const kt = num(vs.eas) * MS2KT, ft = Math.max(0, num(vs.radAlt, vs.alt) * M2FT), cy = BALL.y;
  // tapes: speed left, altitude right
  g.fillStyle = '#0e1519'; g.fillRect(6, 14, 44, 150); g.fillRect(200, 14, 50, 150); g.fillStyle = WHITE; g.strokeStyle = WHITE; g.lineWidth = 1.5; g.font = `600 13px ${FONT}`; g.textAlign = 'right';
  const k0 = Math.round(kt / 10); for (let i = k0 - 4; i <= k0 + 4; i++) { const y = cy + (kt / 10 - i) * 17; if (i < 0 || y < 20 || y > 160) continue; g.fillRect(44, y - 0.75, 6, 1.5); if (i % 2 === 0) g.fillText(str(i * 10), 40, y + 4.5); }
  const step = ft > 2000 ? 1000 : ft > 400 ? 100 : 20, a0 = Math.round(ft / step); for (let i = a0 - 4; i <= a0 + 4; i++) { const y = cy + (ft / step - i) * 19; if (i < 0 || y < 20 || y > 160) continue; g.fillRect(200, y - 0.75, 6, 1.5); if (step === 1000 || i % 2 === 0) g.fillText(step === 1000 ? str(i) + 'K' : str(i * step), 247, y + 4.5); }
  g.fillStyle = '#000'; g.fillRect(2, cy - 13, 50, 26); g.fillRect(196, cy - 13, 58, 26); g.strokeRect(2.5, cy - 12.5, 49, 25); g.strokeRect(196.5, cy - 12.5, 57, 25);
  g.fillStyle = WHITE; g.font = `bold 19px ${FONT}`; g.fillText(str(kt), 48, cy + 6.5); g.font = `bold 17px ${FONT}`; g.fillText(ft >= 1000 ? str(Math.round(ft / 100) * 100) : str(ft >= 100 ? Math.round(ft / 10) * 10 : ft), 251, cy + 6);
  g.font = `600 13px ${FONT}`; g.textAlign = 'left'; g.fillStyle = vs.autopilot ? GREEN : CYAN; g.fillText(vs.autopilot ? 'AUTO' : 'CSS', 56, 14); g.textAlign = 'right'; g.fillStyle = WHITE; g.fillText('MM305', 197, 14); g.fillStyle = CYAN; g.fillText('KEAS', 48, 12); g.fillText('FT', 246, 12);
  // lower half: heading arc, load factor, vertical speed
  const hdg = ((num(vs.hdg) * DEG) % 360 + 360) % 360; g.save(); g.beginPath(); g.rect(50, 168, 156, 88); g.clip(); g.translate(128, 262); g.strokeStyle = WHITE; g.beginPath(); g.arc(0, 0, 72, 0, 7); g.stroke();
  for (let i = 0; i < 36; i++) { const a = (i * 10 - hdg) / DEG; if (Math.cos(a) < -0.1) continue; g.save(); g.rotate(a); g.fillStyle = WHITE; g.fillRect(-0.7, -72, 1.4, i % 3 ? 5 : 10); g.restore(); } g.strokeStyle = MAG; g.lineWidth = 2.5; g.rotate(-hdg / DEG); g.beginPath(); g.moveTo(0, 58); g.lineTo(0, -58); g.lineTo(-5, -48); g.moveTo(0, -58); g.lineTo(5, -48); g.stroke(); g.restore();
  g.textAlign = 'left'; g.fillStyle = WHITE; g.font = `bold 15px ${FONT}`; g.fillText(num(vs.nz, 1).toFixed(1) + ' G', 6, 190); g.fillStyle = CYAN; g.fillText('M ' + num(vs.mach).toFixed(2), 6, 212); g.fillStyle = WHITE; g.textAlign = 'right'; g.fillText(str(Math.abs(Math.round(num(vs.vs) * M2FT))) + ' FPS', 252, 190); g.fillStyle = CYAN; g.fillText((num(vs.guid?.rangeToGo) * M2NM).toFixed(1) + ' NM', 252, 212);
}

// Nominal altitude (ft) against range to go (nm), from docs/research/flight.md
const TRACK = [[60, 83000], [25, 50000], [20, 40000], [9, 20000], [6.4, 12000], [5, 10000], [2.3, 2000], [0, 0]];
function paintVertical(g, vs) {
  const nm = Math.max(0, num(vs.guid?.rangeToGo) * M2NM), ft = Math.max(0, num(vs.alt) * M2FT), far = nm > 24, R = far ? 64 : nm > 7 ? 26 : 8, H = far ? 90000 : nm > 7 ? 56000 : 14000;
  g.fillStyle = '#020803'; g.fillRect(0, 0, N, N); g.fillStyle = GREEN; g.font = `600 14px ${FONT}`; g.textAlign = 'left'; g.fillText(far ? 'ENTRY TRAJ' : nm > 7 ? 'VERT SIT 1' : 'VERT SIT 2', 8, 18); g.textAlign = 'right'; g.fillText('3051/' + (far ? '041' : '050') + '/', 248, 18);
  const X = (r) => 22 + r / R * 212, Y = (h) => 168 - h / H * 138; g.strokeStyle = DIM; g.lineWidth = 1; for (let i = 0; i <= 4; i++) { const y = 30 + i * 34.5; g.beginPath(); g.moveTo(22, y); g.lineTo(234, y); g.stroke(); }
  for (const [k, c, w] of [[1, GREEN, 2], [1.28, DIM, 1.4], [0.76, DIM, 1.4]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < TRACK.length; i++) { const x = X(TRACK[i][0]), y = Y(TRACK[i][1] * k); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  g.fillStyle = '#020803'; g.fillRect(0, 22, N, 7); g.fillRect(236, 20, 20, 160);
  const x = clamp(X(nm), 12, 240), y = clamp(Y(ft), 34, 168); g.save(); g.translate(x, y); g.rotate(clamp(num(vs.gamma), -0.8, 0.5)); g.scale(-1, 1); g.strokeStyle = WHITE; g.fillStyle = WHITE; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 0); g.lineTo(-5, -3); g.lineTo(-11, -10); g.lineTo(-10, 2.5); g.lineTo(6, 3); g.closePath(); g.fill(); g.restore();
  g.fillStyle = GREEN; g.textAlign = 'left'; g.font = `600 14px ${FONT}`; const e = num(vs.guid?.energy); g.fillText('SPD BK', 8, 196); g.fillText('CMD', 8, 216); g.fillText('NY', 8, 236); g.textAlign = 'right'; g.fillText(str(num(vs.speedbrake) * 100), 112, 196); g.fillText(str(num(vs.speedbrakeCmd) * 100), 112, 216); g.fillText('.0', 112, 236);
  g.fillText('E/W', 180, 196); g.strokeStyle = GREEN; g.beginPath(); g.moveTo(206, 184); g.lineTo(206, 246); g.stroke(); const ey = 215 - clamp(e, -1, 1) * 28; g.fillStyle = Math.abs(e) > 0.5 ? AMBER : GREEN; g.beginPath(); g.moveTo(208, ey); g.lineTo(220, ey - 6); g.lineTo(220, ey + 6); g.fill();
}

function paintHorizontal(g, vs) {
  const G = vs.guid || {}, h = G.hac || {}; g.fillStyle = '#020803'; g.fillRect(0, 0, N, N); g.fillStyle = GREEN; g.font = `600 14px ${FONT}`; g.textAlign = 'left'; g.fillText('HORIZ SIT', 8, 18); g.textAlign = 'right'; g.fillText('PASS', 248, 18);
  const d = Math.max(2500, Math.hypot(num(vs.pos.x), num(vs.pos.z)), h.active ? Math.hypot(num(h.x) - num(vs.pos.x), num(h.z) - num(vs.pos.z)) : 0), k = 118 / d, t = num(vs.track);
  g.save(); g.beginPath(); g.rect(4, 26, 248, 180); g.clip(); g.translate(128, 178); g.rotate(-t); g.scale(k, k); g.translate(-num(vs.pos.x), -num(vs.pos.z)); g.lineWidth = 2 / k; g.strokeStyle = GREEN;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 13000); g.stroke(); g.lineWidth = 5 / k; g.strokeStyle = WHITE; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -4572); g.stroke(); if (num(h.r) > 0 && (h.active || num(vs.pos.z) > 12000)) { g.lineWidth = 2 / k; g.strokeStyle = GREEN; g.beginPath(); g.arc(num(h.x), num(h.z), num(h.r), 0, 7); g.stroke(); }
  const v = num(vs.gs), om = Math.tan(clamp(num(vs.roll), -1, 1)) * 9.81 / Math.max(60, num(vs.tas, 100)); g.fillStyle = GREEN; for (let i = 1; i <= 3; i++) { let x = num(vs.pos.x), z = num(vs.pos.z), a = t; for (let s = 0; s < i * 4; s++) { a += om * 5; x += Math.sin(a) * v * 5; z -= Math.cos(a) * v * 5; } g.beginPath(); g.arc(x, z, 3.2 / k, 0, 7); g.fill(); } g.restore();
  g.strokeStyle = WHITE; g.lineWidth = 2; g.beginPath(); g.moveTo(128, 168); g.lineTo(136, 188); g.lineTo(120, 188); g.closePath(); g.stroke();
  g.fillStyle = GREEN; g.textAlign = 'left'; g.fillText('XTRK', 8, 226); g.fillText('RNG', 8, 246); g.textAlign = 'right'; g.fillText(str(Math.abs(Math.round(num(G.xtrack) * M2FT / 10) * 10)), 112, 226); g.fillText((num(G.rangeToGo) * M2NM).toFixed(1), 112, 246); g.fillText('dALT', 180, 226); g.fillText(str(Math.abs(Math.round(num(G.hErr) * M2FT / 10) * 10)), 248, 226);
}

function paintSystems(g, vs, chute) {
  g.fillStyle = '#04070a'; g.fillRect(0, 0, N, N); g.fillStyle = CYAN; g.font = `600 14px ${FONT}`; g.textAlign = 'center'; g.fillText('APU / HYD', 128, 18); g.strokeStyle = '#31424a'; g.lineWidth = 1.5;
  const bars = [['FUEL', [0.62, 0.58, 0.66], GREEN], ['OIL', [0.44, 0.47, 0.42], GREEN], ['HYD', [0.80, 0.79, 0.81], CYAN]]; let x = 18;
  for (const [t, v, c] of bars) { g.fillStyle = WHITE; g.fillText(t, x + 32, 38); v.forEach((q, i) => { g.fillStyle = '#10181c'; g.fillRect(x + i * 24, 46, 14, 78); g.fillStyle = c; g.fillRect(x + i * 24, 124 - q * 78, 14, q * 78); g.fillStyle = WHITE; g.fillText(STR[i + 1], x + i * 24 + 7, 140); }); x += 78; }
  g.fillStyle = CYAN; g.fillText('SURF / GEAR', 128, 168); const row = (y, t, v, c) => { g.textAlign = 'left'; g.fillStyle = WHITE; g.fillText(t, 12, y); g.textAlign = 'right'; g.fillStyle = c; g.fillText(v, 244, y); };
  row(190, 'SPD BK', str(num(vs.speedbrake) * 100) + ' %', GREEN); row(210, 'LDG GEAR', vs.gear === GEAR.DOWN ? 'DN' : vs.gear === GEAR.FAILED ? 'FAIL' : vs.gear === GEAR.TRANSIT ? 'BARBER' : 'UP', vs.gear === GEAR.FAILED ? AMBER : GREEN); if (chute) row(230, 'CHUTE', vs.chute === CHUTE.STOWED ? 'STOW' : vs.chute === CHUTE.JETTISONED ? 'JETT' : vs.chute === CHUTE.FAILED ? 'FAIL' : 'DPLY', vs.chute === CHUTE.FAILED ? AMBER : GREEN); g.textAlign = 'left';
}
const PAINTERS = [paintFlight, paintVertical, paintHorizontal, paintSystems];

export function createDisplays(light, layout, { quality = 'high', chute = true } = {}) {
  const res = quality === 'low' ? 256 : quality === 'medium' ? 320 : 384, usual = quality === 'low' ? REPAINT.low : REPAINT.full;
  const tex = PAINTERS.map((_, i) => {
    const c = document.createElement('canvas'); c.width = c.height = res; const g = c.getContext('2d', { alpha: false, willReadFrequently: true }); // kept in main memory: uploads need no read-back
    g.scale(res / N, res / N); const t = new THREE.CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.name = 'cockpit-screen-' + i; return { t, g };
  });
  const pos = [], uv = [], id = [], idx = []; DISPLAYS.forEach(({ i }) => { const o = pos.length / 3; displayQuad(i, 0.0035).forEach((p, k) => { pos.push(p.x, p.y, p.z); uv.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 1 : 0); id.push(SOURCE[i]); }); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('source', new THREE.Float32BufferAttribute(id, 1)); geo.setIndex(idx);
  const u = { ...light, uS0: { value: tex[0].t }, uS1: { value: tex[1].t }, uS2: { value: tex[2].t }, uS3: { value: tex[3].t }, uAtt: { value: new THREE.Vector4(0, 1, 0, 1) }, uNeedle: { value: new THREE.Vector3() }, uPower: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    name: 'cockpit-screens', uniforms: u, defines: quality === 'low' ? { LITE: 1 } : {},
    vertexShader: 'in float source; flat out int vS; out vec2 vU; out vec3 vP; void main(){ vS = int(source + 0.5); vU = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: lightChunk(layout) + /* glsl */`
      uniform sampler2D uS0, uS1, uS2, uS3; uniform vec4 uAtt; uniform vec3 uNeedle; uniform float uPower;
      flat in int vS; in vec2 vU; in vec3 vP;
      float ln(float d, float w, float a) { return smoothstep(w + a, w - a, abs(d)); }
      vec3 ball(vec3 bg, vec2 px) {
        vec2 q = (px - vec2(${BALL.x}.0, ${BALL.y}.0)) / ${BALL.r}.0; q.y = -q.y; float r = length(q), aa = 1.6 / ${BALL.r}.0; if (r > 1.12) return bg;
        vec3 v = vec3(q, sqrt(max(1.0 - r * r, 0.0)));                                   // on the face of the ball, x right y up z toward the eye
        v.xy = vec2(v.x * uAtt.y + v.y * uAtt.x, v.y * uAtt.y - v.x * uAtt.x);           // undo roll
        v.yz = vec2(v.y * uAtt.w + v.z * uAtt.z, v.z * uAtt.w - v.y * uAtt.z);           // then pitch
        float lat = degrees(asin(clamp(v.y, -1.0, 1.0))), lon = degrees(atan(v.x, v.z)), w = 1.1 / max(0.25, sqrt(max(1.0 - r * r, 0.05)));
        vec3 c = lat > 0.0 ? vec3(0.50, 0.55, 0.57) : vec3(0.030, 0.034, 0.040); vec3 ink = lat > 0.0 ? vec3(0.02) : vec3(0.75);
        float l10 = ln(abs(fract(lat / 10.0 + 0.5) - 0.5) * 10.0, 0.42, w * 0.7) * step(abs(lon), 17.0) * step(3.0, abs(lat)), l5 = ln(abs(fract(lat / 10.0) - 0.5) * 10.0, 0.35, w * 0.7) * step(abs(lon), 8.0);
        c = mix(c, ink, max(l10, l5) * 0.9); c = mix(c, vec3(0.95, 0.9, 0.6), ln(lat, 0.7, w)); c *= 0.55 + 0.45 * sqrt(max(1.0 - r * r, 0.0));
        float s = ln(q.y - uNeedle.y, 0.014, aa) * step(abs(q.x), 0.62) + ln(q.x - uNeedle.x, 0.014, aa) * step(abs(q.y), 0.62); c = mix(c, vec3(1.0, 0.10, 0.75), min(s, 1.0) * 0.95);
        float m = ln(q.y, 0.022, aa) * step(0.20, abs(q.x)) * step(abs(q.x), 0.52) + ln(length(q), 0.030, aa); c = mix(c, vec3(0.20, 1.0, 0.42), min(m, 1.0));
        c = mix(bg, c, 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)); return mix(c, vec3(0.5), ln(r - 1.02, 0.018, aa) * 0.7);
      }
      void main() {
        vec3 c = vS == 0 ? textureLod(uS0, vU, 0.0).rgb : vS == 1 ? textureLod(uS1, vU, 0.0).rgb : vS == 2 ? textureLod(uS2, vU, 0.0).rgb : textureLod(uS3, vU, 0.0).rgb;   // they have one level only: no gradients needed
        if (vS == 0) c = ball(c, vU * 256.0);
        vec2 e = min(vU, 1.0 - vU); c = c * uPower * smoothstep(-0.004, 0.02, min(e.x, e.y)) + vec3(0.0022, 0.0026, 0.0030) * uPower;
        #ifdef LITE
        c += uSky * 0.0027;                                                                    // the glass in front, evenly dull
        #else
        vec3 E = normalize(cameraPosition - vP), Nn = vec3(${PANEL.n.x.toFixed(5)}, ${PANEL.n.y.toFixed(5)}, ${PANEL.n.z.toFixed(5)});
        float sun = uWinN > 0 ? sunAt(vP) : 0.0; c += (uSunCol * sun * 0.010 + uSky * 0.004) * (0.6 + 0.8 * texture(uDetail, vU * 0.7).a);   // washed out and smudgy in direct sun
        c += windowGlint(vP, reflect(-E, Nn), 0.05) * (0.03 + 0.6 * pow(1.0 - max(dot(Nn, E), 0.0), 5.0));
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; let rate = usual, acc = 9, turn = 0, fresh = true;
  const paint = (i, vs) => { PAINTERS[i](tex[i].g, vs, chute); tex[i].t.needsUpdate = true; };
  return {
    mesh, reset() { fresh = true; },
    /** Above the flight deck of a phone they are a strip half a per cent of the picture high: no reason to send a texture sixteen times a second. */
    strip(on) { rate = on ? REPAINT.strip : usual; },
    update(vs, dt, night) {
      const roll = num(vs.roll), pitch = num(vs.pitch); u.uAtt.value.set(Math.sin(roll), Math.cos(roll), Math.sin(pitch), Math.cos(pitch)); u.uPower.value = 0.95 - 0.58 * night;
      const g = vs.guid; if (g && vs.phase !== PHASE.ROLLOUT && vs.phase !== PHASE.STOPPED) u.uNeedle.value.set(clamp((num(g.bankCmd) - roll) / 0.44, -1, 1) * 0.55, clamp((num(g.gammaCmd) - num(vs.gamma)) / 0.087, -1, 1) * 0.55, 1);
      if (fresh) { fresh = false; for (let i = 0; i < 4; i++) paint(i, vs); acc = 0; return; }
      acc += dt; if (acc < rate) return; acc = Math.min(acc - rate, rate); turn = (turn + 1) % 12;
      paint(turn & 1 ? 1 + ((turn >> 1) % 3) : 0, vs);
    },
    dispose() { geo.dispose(); mat.dispose(); tex.forEach((x) => x.t.dispose()); },
  };
}

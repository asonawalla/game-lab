// "Sim freeze". The instructor stops the clock and the picture turns, from left to right, into a technical drawing of itself: ink edges on
// desaturated paper, with one orange line doing the work. It copies the finished frame once and then draws one rectangle per frame, so the
// world need not be rendered while frozen, and letting go is instant: clear() and render the next frame as usual.
//
//   freeze.start(renderer)      right after the last pass of the frame to hold, in the same task (the drawing buffer is still valid)
//   freeze.update(dt)           while freeze.active
//   freeze.render(renderer)     instead of the world, cockpit and HUD passes. If !freeze.captured (copy failed) render the world first.
//   freeze.light                0.7..1.3: the drawing a little darker or brighter, for the words that stand on it. 1 again with every start
//   freeze.finished(fn)         fn() with the drawing as it will be at the end; then it goes on where it was. freeze.finish(): it is there already
//   freeze.clear()              restart;   freeze.dispose()
import * as THREE from 'three';

const FREEZE_TUNE = { sweep: 0.8, fade: 0.25, tilt: 0.10, dim: 0.84 };      // dim: half way between a paper for ink words and a ground for white ones

export function createFreezeEffect({ reducedMotion = false } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size = new THREE.Vector2(); let tex = null, active = false, captured = false, time = 0, calm = !!reducedMotion;
  const u = { uFrame: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uP: { value: 0 }, uFade: { value: 1 }, uHave: { value: 1 }, uTilt: { value: FREEZE_TUNE.tilt }, uDim: { value: FREEZE_TUNE.dim } }; let light = 1;
  const mat = new THREE.ShaderMaterial({
    name: 'effects-freeze', depthTest: false, depthWrite: false, transparent: true, toneMapped: false, uniforms: u,
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uFrame; uniform vec2 uSize; uniform float uP, uFade, uHave, uTilt, uDim; varying vec2 vU;
      float luma(vec2 q) { return dot(texture2D(uFrame, q).rgb, vec3(0.30, 0.59, 0.11)); }
      // Edge strength at a radius of r pixels.
      float edge(vec2 q, float r) { vec2 e = r / uSize; float a = luma(q + e * vec2(-1.0, 1.0)), b = luma(q + e * vec2(1.0, 1.0)), c = luma(q + e * vec2(-1.0, -1.0)), d = luma(q + e * vec2(1.0, -1.0)), l = luma(q + e * vec2(-1.4, 0.0)), g = luma(q + e * vec2(1.4, 0.0)), t = luma(q + e * vec2(0.0, 1.4)), m = luma(q + e * vec2(0.0, -1.4)); return length(vec2(b + d + 1.4 * g - a - c - 1.4 * l, a + b + 1.4 * t - c - d - 1.4 * m)); }
      void main() {
        float asp = uSize.x / uSize.y, px = uSize.y / 720.0, x = vU.x * asp + (vU.y - 0.5) * uTilt, end = asp + uTilt, front = mix(-0.5 * uTilt - 0.02, end + 0.02, uP), d = front - x;       // d > 0: already drawn; unit = picture height
        float line = (1.0 - smoothstep(0.0012, 0.0030, abs(d))), glow = exp(-abs(d) * 60.0) * 0.30, tick = step(0.0, d) * step(d, 0.016) * step(fract(vU.y * 24.0), 0.055 );
        float on = step(0.0, d) * uFade; vec3 orange = vec3(1.0, 0.31, 0.0); float mark = max(line, tick) * step(uP, 0.999);
        if (uHave < 0.5) { gl_FragColor = vec4(mix(vec3(0.10, 0.11, 0.12), orange, mark), max(0.55 * on, mark)); return; }
        vec3 src = texture2D(uFrame, vU).rgb; float lum = dot(src, vec3(0.30, 0.59, 0.11));
        float ink = clamp(edge(vU, 0.9 * px) * 1.5 - 0.10, 0.0, 1.0); ink = max(ink, 0.55 * clamp(edge(vU, 2.2 * px) * 0.8 - 0.14, 0.0, 1.0));
        // Three tones of paper and a ruled hatch in the shadows; at night the paper is dark and the ink is light.
        float soft = 0.5 * lum + 0.125 * (luma(vU + 3.0 * px / uSize) + luma(vU - 3.0 * px / uSize) + luma(vU + vec2(3.0, -3.0) * px / uSize) + luma(vU - vec2(3.0, -3.0) * px / uSize)), q5 = soft * 5.0 + 0.5, tone = (floor(q5) - 0.5 + smoothstep(0.35, 0.65, fract(q5)) ) / 5.0, flatLum = mix(lum, tone, 0.42 * smoothstep(0.12, 0.40, soft)), hatch = (1.0 - smoothstep(0.18, 0.42, lum)) * smoothstep(0.08, 0.20, lum) * step(fract((gl_FragCoord.x + gl_FragCoord.y) / (7.0 * px)), 0.24);
        vec3 paper = mix(vec3(0.085, 0.10, 0.125), vec3(0.905, 0.895, 0.865), smoothstep(0.0, 0.92, flatLum)); paper = mix(paper, src, 0.10); paper *= 1.0 - 0.16 * hatch;
        vec3 pen = lum > 0.30 ? vec3(0.09, 0.10, 0.12) : vec3(0.80, 0.80, 0.78); vec3 drawn = mix(paper, pen, ink * 0.85);
        vec2 grid = abs(fract(vec2(vU.x * asp, vU.y) * 9.0) - 0.5); float g = smoothstep(0.5 - 0.008, 0.5, max(grid.x, grid.y)); drawn = mix(drawn, pen, 0.07 * g);
        vec2 c = vU - 0.5; drawn *= uDim * (1.0 - 0.32 * dot(c, c) * 2.0);
        drawn += orange * glow * step(0.0, d) * step(uP, 0.999);
        gl_FragColor = vec4(mix(mix(src, drawn, on), orange, mark), 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; scene.add(quad);
  const pose = () => { const k = Math.min(1, time / (calm ? FREEZE_TUNE.fade : FREEZE_TUNE.sweep)); u.uP.value = calm ? 1 : k * k * (3 - 2 * k); u.uFade.value = calm ? k : 1; };
  return {
    get active() { return active; }, get captured() { return captured; }, get progress() { return Math.min(1, time / (calm ? FREEZE_TUNE.fade : FREEZE_TUNE.sweep)); },
    setReducedMotion(on) { calm = !!on; pose(); },
    start(renderer) {
      renderer.getDrawingBufferSize(size); const w = Math.max(1, Math.floor(size.x)), h = Math.max(1, Math.floor(size.y)); active = true; captured = false; time = 0; this.light = 1; pose();
      try {
        if (!tex || tex.image.width !== w || tex.image.height !== h) { tex?.dispose(); tex = new THREE.FramebufferTexture(w, h); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.name = 'effects-freeze'; }
        renderer.setRenderTarget(null); renderer.copyFramebufferToTexture(tex); captured = !renderer.getContext().isContextLost();
      } catch { captured = false; }
      u.uFrame.value = tex; u.uSize.value.set(w, h); u.uHave.value = captured ? 1 : 0;
    },
    get light() { return light; }, set light(k) { light = k; u.uDim.value = FREEZE_TUNE.dim * k; },
    finished(fn) { const was = time; time = 9; pose(); try { fn(); } finally { time = was; pose(); } }, finish() { time = 9; pose(); },
    update(dt) { if (active) { time = Math.min(9, time + (dt - dt === 0 ? Math.min(Math.max(dt, 0), 0.1) : 0)); pose(); } },
    render(renderer) { if (!active) return; const a = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.autoClear = a; },
    /** Back to flying. The copy is let go too: it is as large as the screen. */
    clear() { active = captured = false; time = 0; u.uFrame.value = null; tex?.dispose(); tex = null; pose(); },
    dispose() { this.clear(); quad.geometry.dispose(); mat.dispose(); scene.clear(); },
  };
}

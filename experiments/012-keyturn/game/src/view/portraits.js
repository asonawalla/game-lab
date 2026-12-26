// Card art: every unit and structure shot in a small warm studio with the game's own models.
import { Scene, WebGLRenderer, WebGLRenderTarget, PerspectiveCamera, DirectionalLight, HemisphereLight, Color, SRGBColorSpace, Vector4, PCFSoftShadowMap } from '../../vendor/three.module.min.js';
import { UNITS, STRUCTURES } from '../sim/data.js';
import { makeUnit, makeStructure } from './models.js';
import { shared } from './models-kit.js';

const FOV = 18;
// Framing per subject: how wide a view, where its middle sits, how high the camera stands (e) and how it is caught.
const SHOTS = {
  rifle: { w: 1.5, y: 0.47, e: 0.3 }, rocket: { w: 1.62, y: 0.55, x: 0.04, e: 0.3 }, scorcher: { w: 1.58, y: 0.5, x: 0.06, e: 0.3 }, marksman: { w: 1.62, y: 0.48, x: 0.25, e: 0.3 }, runner: { w: 1.32, y: 0.55, e: 0.34, run: 1 },
  dingo: { w: 1.74, y: 0.5, e: 0.42, aim: 0.25 }, bastion: { w: 1.86, y: 0.46, x: 0.05, e: 0.42, aim: 0.3 }, hailstorm: { w: 1.72, y: 0.62, e: 0.42 }, longbow: { w: 1.85, y: 0.62, e: 0.42, aim: 0 }, aegis: { w: 1.74, y: 0.58, e: 0.36 }, colossus: { w: 2.12, y: 0.9, x: 0.12, e: 0.36, aim: 0.2 },
  wasp: { w: 1.5, y: 1.52, e: 0.5 }, kestrel: { w: 1.66, y: 1.58, x: -0.05, e: 0.42 }, swift: { w: 1.76, y: 1.52, x: 0.08, e: 0.62 }, anvil: { w: 1.78, y: 1.52, x: -0.02, e: 0.6 }, tender: { w: 1.42, y: 1.42, e: 0.42 }, harvester: { w: 1.92, y: 0.5, x: 0.04, e: 0.46 },
  barracks: { w: 1.98, y: 0.54, e: 0.46 }, factory: { w: 2.08, y: 0.68, e: 0.46 }, airfield: { w: 1.94, y: 0.6, e: 0.46 },
};
const AZIM = 0.72;
function studio() {
  const scene = new Scene();
  const key = new DirectionalLight('#ffe9c4', 3.3), rim = new DirectionalLight('#ffd9a0', 1.7), fill = new HemisphereLight('#e8f3f6', '#d8a468', 1.5);
  key.position.set(5, 12, 9); rim.position.set(-2.4, 1.4, -2.2);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 2;
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 1, far: 30 });
  scene.add(key, key.target, rim, fill);
  return { scene, key };
}
function subject(kind, side) {
  const shot = SHOTS[kind];
  if (!UNITS[kind]) { const m = makeStructure(kind, side); m.update(0.1); return { m, shot }; }
  const m = makeUnit(kind, side, shot.seed ?? 1), state = { moving: !!shot.run, speed: 1, aim: shot.aim ?? null, hp: 1, stunned: false, fired: false };
  for (let i = 0; i < 30; i++) m.update(0.05, state);
  return { m, shot };
}

// Resolves to Map<type, canvas>, `size` device pixels square, transparent. A canvas needs no image request,
// which some hosts refuse; show a copy, as each can be in one place only. Pass a renderer to borrow it; otherwise a small one is
// made and its context released afterwards.
export async function renderPortraits(renderer, side = 0, size = 152) {
  const own = !renderer, R = renderer || new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  const { scene, key } = studio(), camera = new PerspectiveCamera(FOV, 1, 0.5, 40), out = new Map();
  const N = size * 2, target = own ? null : new WebGLRenderTarget(N, N, { samples: 4 });
  const raw = own ? null : document.createElement('canvas'), pixels = own ? null : new Uint8Array(N * N * 4);
  if (own) { R.shadowMap.enabled = true; R.shadowMap.type = PCFSoftShadowMap; R.setPixelRatio(1); R.setSize(N, N, false); R.outputColorSpace = SRGBColorSpace; R.setClearColor(0, 0); } else raw.width = raw.height = N;
  const was = { color: new Color(), port: new Vector4() };
  for (const kind of [...Object.keys(UNITS), ...Object.keys(STRUCTURES)]) {
    const { m, shot } = subject(kind, side);
    scene.add(m.root);
    const d = (shot.w * 0.54) / Math.tan((FOV * Math.PI) / 360), x = shot.x || 0; key.target.position.y = shot.y; key.position.y = shot.y + 12;
    camera.position.set(x + Math.sin(AZIM) * Math.cos(shot.e) * d, shot.y + Math.sin(shot.e) * d, Math.cos(AZIM) * Math.cos(shot.e) * d); camera.lookAt(x, shot.y, 0);
    const card = document.createElement('canvas'); card.width = card.height = size;
    const pen = card.getContext('2d'); pen.imageSmoothingQuality = 'high';
    if (own) { R.render(scene, camera); pen.drawImage(R.domElement, 0, 0, size, size); } else {
      R.getClearColor(was.color); const alpha = R.getClearAlpha(), rt = R.getRenderTarget(); R.getViewport(was.port);
      R.setRenderTarget(target); R.setClearColor(0, 0); R.clear(); shared.uEncode.value = 1; R.render(scene, camera); shared.uEncode.value = 0;
      R.readRenderTargetPixels(target, 0, 0, N, N, pixels);
      R.setRenderTarget(rt); R.setClearColor(was.color, alpha); R.setViewport(was.port);
      const img = new ImageData(N, N), row = N * 4; for (let y = 0; y < N; y++) img.data.set(pixels.subarray((N - 1 - y) * row, (N - y) * row), y * row);
      for (let i = 0; i < img.data.length; i += 4) { const a = img.data[i + 3]; if (a && a < 255) for (let c = 0; c < 3; c++) img.data[i + c] = Math.min(255, (img.data[i + c] * 255) / a); }
      raw.getContext('2d').putImageData(img, 0, 0); pen.drawImage(raw, 0, 0, size, size);
    }
    out.set(kind, card);
    scene.remove(m.root); m.dispose();
    if (out.size % 3 === 0) await new Promise((r) => setTimeout(r)); // keep the title screen alive while cards develop
  }
  key.shadow.map?.dispose(); target?.dispose();
  if (own) { R.dispose(); R.forceContextLoss(); }
  return out;
}

// Lets the game open without a connection. One release is one cache, named after what is in it: all files are fetched
// before it counts, and a page gets every file from the same one, so old and new are never mixed. A new release waits
// until the game has been closed everywhere, then takes over. CACHE and CORE are written by tools/release.mjs.
const CACHE = 'keyturn-5b898cb0b1fc';
const CORE = [
  'css/base.css', 'css/campaign.css', 'css/hud.css', 'css/loadout.css', 'css/shell.css', 'css/system.css', 'css/title.css', 'css/ui.css',
  'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-700.woff2', 'fonts/stencil.woff2', 'icons/icon-180.png', 'icons/icon-512.png',
  'index.html', 'manifest.webmanifest', 'src/audio/audio.js', 'src/audio/band.js', 'src/audio/bank.js', 'src/audio/dsp.js', 'src/audio/kit.js',
  'src/audio/score.js', 'src/audio/sounds.js', 'src/dev.js', 'src/haptics.js', 'src/main.js', 'src/match.js', 'src/meta/campaign.js',
  'src/meta/ladder.js', 'src/meta/save.js', 'src/sim/ai-ability.js', 'src/sim/ai-build.js', 'src/sim/ai-dream.js', 'src/sim/ai-fight.js',
  'src/sim/ai-geo.js', 'src/sim/ai-look.js', 'src/sim/ai-mind.js', 'src/sim/ai-plan.js', 'src/sim/ai-units.js', 'src/sim/ai.js', 'src/sim/data.js',
  'src/sim/hex.js', 'src/sim/maps.js', 'src/sim/matchup.js', 'src/sim/sim.js', 'src/tutorial.js', 'src/ui/hud.js', 'src/ui/icons.js',
  'src/ui/input.js', 'src/ui/menus.js', 'src/ui/menus/campaign.js', 'src/ui/menus/dom.js', 'src/ui/menus/howto.js', 'src/ui/menus/ladder.js',
  'src/ui/menus/loadout.js', 'src/ui/menus/mapthumb.js', 'src/ui/menus/matchups.js', 'src/ui/menus/parts.js', 'src/ui/menus/results.js',
  'src/ui/menus/rocket.js', 'src/ui/menus/system.js', 'src/ui/menus/terrain.js', 'src/ui/menus/tips.js', 'src/ui/menus/title.js',
  'src/view/arena-camera.js', 'src/view/arena-geo.js', 'src/view/arena-landmarks.js', 'src/view/arena-themes.js', 'src/view/arena.js',
  'src/view/fx-kit.js', 'src/view/fx-launch.js', 'src/view/fx-pools.js', 'src/view/fx-props.js', 'src/view/fx.js', 'src/view/models-aircraft.js',
  'src/view/models-infantry.js', 'src/view/models-kit.js', 'src/view/models-props.js', 'src/view/models-vehicles.js', 'src/view/models.js',
  'src/view/overlay.js', 'src/view/pace.js', 'src/view/portraits.js', 'src/view/view.js', 'vendor/three.core.min.js', 'vendor/three.module.min.js',
];
// The browser's own cache may hold yesterday's copy, so it is not asked. One missing file and nothing is installed.
const fill = async () => {
  const c = await caches.open(CACHE);
  await Promise.all(CORE.map(async (f) => {
    const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw new Error(`${r.status} ${f}`);
    await c.put(f, r.redirected ? new Response(await r.blob(), { headers: r.headers }) : r); // a page may not be answered with a redirected reply
  }));
};
self.addEventListener('install', (e) => e.waitUntil(fill().catch(async (err) => { await caches.delete(CACHE); throw err; })));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('keyturn-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url), home = new URL('./', self.registration.scope).pathname;
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const page = e.request.mode === 'navigate' && (url.pathname === home || url.pathname === home + 'index.html');
  if (e.request.mode === 'navigate' && !page) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(page ? 'index.html' : e.request, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit || fetch(e.request)));
});

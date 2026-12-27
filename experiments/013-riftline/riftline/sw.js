const cacheName = 'riftline-631c0f9699cd57';
const files = JSON.parse('["./","./index.html","./command.html","./play.html","./manifest.webmanifest","./play.css","./play.js","./assets/OFL.txt","./assets/abilities.webp","./assets/arsenal.mp3","./assets/avatar.png","./assets/barlow-condensed-latin-600-normal.woff2","./assets/barlow-condensed-latin-700-normal.woff2","./assets/barlow-condensed-latin-800-normal.woff2","./assets/barlow-latin-500-normal.woff2","./assets/barlow-latin-700-normal.woff2","./assets/basin-tall.webp","./assets/basin.webp","./assets/cards.webp","./assets/delta-tall.webp","./assets/delta.webp","./assets/glacier-tall.webp","./assets/glacier.webp","./assets/home-icon.png","./assets/installations.webp","./assets/leaders.webp","./assets/legion.webp","./assets/line.mp3","./assets/opening-tall.webp","./assets/opening.webp","./assets/outcrops.webp","./assets/radio.mp3","./assets/smoke.webp","./assets/steel.webp","./assets/vanguard.webp"]');
const match = new Set(files.map((f) => new URL(f, self.registration.scope).href));
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('riftline-') && k !== cacheName).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // A browser can pass the current #battle or setup address along with
  // the navigation. Fragments are handled by the game after the HTML loads.
  url.hash = '';
  if (req.mode === 'navigate') url.search = '';
  if (!match.has(url.href)) return;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => {
      const response = await cache.match(url.href);
      if (!response) return fetch(req);
      // Safari requests media slices even for small, fully cached audio files.
      const range = req.headers.get('Range');
      if (!range) return response;
      const bounds = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!bounds) return fetch(req);
      const data = await response.arrayBuffer();
      const start = +bounds[1],
        end = bounds[2] ? Math.min(+bounds[2], data.byteLength - 1) : data.byteLength - 1;
      if (start > end)
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': 'bytes */' + data.byteLength },
        });
      return new Response(data.slice(start, end + 1), {
        status: 206,
        headers: {
          'Content-Type': response.headers.get('Content-Type'),
          'Content-Range': 'bytes ' + start + '-' + end + '/' + data.byteLength,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
        },
      });
    }),
  );
});

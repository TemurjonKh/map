// Offline: the app shell + data are saved at install; app files stay network-first (fresh when online),
// map tiles are cache-first (every area you've looked at, or saved with "Save this area", works without internet).
const CACHE = 'tashkent-v4', TILES = 'tiles-v1', MAX_TILES = 4000;
const SHELL = ['./', 'index.html', 'style.css', 'manifest.json', 'icon.svg', 'icon-192.png', 'apple-touch-icon.png', 'js/app.js', 'js/i18n.js', 'js/transit.js', 'js/hours.js', 'js/icons.js',
  'data/places.js', 'data/transit.json', 'data/places.json', 'data/cameras.json', 'data/exits.json',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css', 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js', 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js'];
const TILE_HOSTS = /tiles\.openfreemap\.org|tile\.openstreetmap\.org|arcgisonline\.com/; // tiles, fonts, sprites, styles

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// ponytail: oldest-first trim by insertion order, not true LRU.
async function trimTiles() {
  const c = await caches.open(TILES), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await c.delete(k);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Tiles/fonts/sprites never change at a URL → cache-first. Styles and the tile index change → network-first (below).
  if (TILE_HOSTS.test(url.host) && /\.(pbf|png|jpe?g|webp|json)$|\/tile\//.test(url.pathname) && !/\/styles\/|\/planet$/.test(url.pathname)) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request.url);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') { await c.put(e.request.url, res.clone()); if (Math.random() < .02) trimTiles(); }
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin && url.host !== 'unpkg.com' && !TILE_HOSTS.test(url.host)) return; // routing etc. need the network
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

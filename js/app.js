import { demoPlaces, categories } from '../data/places.js';
import { t, tr, lang, setLang } from './i18n.js';
import { fmt, dist, headwayAt, nextArrivals, planTrip, loadTransit, FARE } from './transit.js';
import { parseHours, isOpenAt } from './hours.js';
import { sticker, metroEmblem, cameraSign, CAMERA_ICON, FLAGS } from './icons.js';

const [transitJson, osmPlaces, CAMERAS, EXITS] = await Promise.all(['data/transit.json', 'data/places.json', 'data/cameras.json', 'data/exits.json'].map(u => fetch(u).then(r => r.json())));
const LINES = loadTransit(transitJson);
const places = [...demoPlaces, ...osmPlaces];

const CENTER = [41.3111, 69.2797];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase().replace(/[ʻʼ'’`‘"«»]/g, '');
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const money = n => n.toLocaleString('ru-RU') + ' ' + t('sum');
const fmtDist = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} ${t('km')}`;
const dur = m => { m = Math.max(1, Math.round(m)); const h = Math.floor(m / 60); return h ? `${h} ${t('hour')} ${m % 60} ${t('min')}` : `${m} ${t('min')}`; };
const inMin = tm => { const d = Math.round(tm - nowMin()); return d <= 0 ? t('now') : `${t('in')} ${d} ${t('min')}`.trim(); };
const badge = l => `<span class="badge" style="background:${l.color}">${{ metro: 'M', tram: 'T', bus: '', minibus: '🚐' }[l.type]}${esc(l.ref)}</span>`;
const catIcon = c => sticker(c, categories[c].color);
const BUS_ICON = sticker('bus', '#1e88e5', 'sq'), METRO_ICON = metroEmblem('#1e88e5');
const stopIcon = s => isMetroStop(s) ? metroEmblem(s.lines.find(l => l.line.type === 'metro').line.color) : BUS_ICON;
const lineTitle = l => l.type === 'metro' ? tr(l.name) : `${t(l.type)} ${l.ref}`;
const lineRoute = l => `${tr(l.stops[0][1])} → ${tr(l.stops.at(-1)[1])}`;
const placeName = p => tr(p.name) || tr(categories[p.cat]);
// Center a point in the part of the map you can see (above the phone's bottom sheet), not behind the sheet.
function flyTo(ll, z, quick = false) {
  const off = isDesktop() ? [-200, 0] : [0, (sheetH || 0) / 2]; // desktop: the left panel covers ~400 px
  const c = map.unproject(map.project(ll, z).add(off), z);
  quick ? map.setView(c, z, { animate: true }) : map.flyTo(c, z);
}
const here = () => { const c = map.getCenter(); return [c.lat, c.lng]; };
const isDesktop = () => matchMedia('(min-width: 800px)').matches;
const pad = () => isDesktop()
  ? { paddingTopLeft: [440, 60], paddingBottomRight: [40, 40] }
  : { paddingTopLeft: [20, 60], paddingBottomRight: [20, (sheetH || innerHeight * .5) + 20] };

// ---------- Indexes ----------
const STOPS = new Map(); // stop id → { stop, lines: [{ line, idx }] }
for (const line of LINES) line.stops.forEach((s, idx) => {
  if (!STOPS.has(s[0])) STOPS.set(s[0], { stop: s, lines: [] });
  STOPS.get(s[0]).lines.push({ line, idx });
});
const LINE = new Map(LINES.map(l => [l.id, l]));
const PLACES = new Map(places.map(p => [p.id, p]));
const isMetroStop = s => s.lines.some(l => l.line.type === 'metro');
const weekOf = p => (p._week ??= parseHours(p.oh) || 0) || null;
const openState = p => isOpenAt(weekOf(p));
// A "station" = stops with the same name within 250 m (OSM maps each side of the road / each track separately).
function stationOf(id) {
  const s = STOPS.get(id), key = norm(tr(s.stop[1])), ll = [s.stop[2], s.stop[3]];
  return [...STOPS.values()].filter(o => o === s || (norm(tr(o.stop[1])) === key && dist(ll, [o.stop[2], o.stop[3]]) < 250));
}
// Departing lines at a station, soonest first: [{ line, idx, arr: [min…] }]
function departuresAt(station, n = 3) {
  const now = nowMin(), out = [];
  for (const s of station) for (const { line, idx } of s.lines) {
    if (idx === line.stops.length - 1) continue;
    out.push({ line, idx, arr: nextArrivals(line, idx, now, n) });
  }
  return out.sort((a, b) => (a.arr[0] ?? 1e9) - (b.arr[0] ?? 1e9));
}
function nearbyStops(ll, { max = 6, radius = 800, metro } = {}) {
  const seen = new Set(), out = [];
  for (const s of [...STOPS.values()].map(s => ({ ...s, d: dist(ll, [s.stop[2], s.stop[3]]) })).sort((a, b) => a.d - b.d)) {
    if (s.d > radius || out.length >= max) break;
    if (metro !== undefined && isMetroStop(s) !== metro) continue;
    const key = norm(tr(s.stop[1]));
    if (seen.has(key)) continue; // one row per station name
    seen.add(key); out.push(s);
  }
  return out;
}

// ---------- Map ----------
const map = L.map('map', { zoomControl: false, preferCanvas: true }).setView(CENTER, 14);
L.control.zoom({ position: 'topright' }).addTo(map);
const esri = path => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${path}/MapServer/tile/{z}/{y}/{x}`,
  { maxZoom: 19, crossOrigin: true, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
const baseLayers = {
  // Clean Kakao-like default: OpenFreeMap vector map (free, no key, no limits) with its own shop/café icons hidden so
  // our markers stand out, and labels in the app language. OSM's detailed raster style as an option.
  // ponytail: OSM's public raster tiles are for light use — switch to Yandex tiles before launch if needed.
  map: L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © OpenMapTiles © OpenStreetMap contributors' }),
  osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, crossOrigin: true, attribution: '© OpenStreetMap contributors' }),
  sat: esri('World_Imagery'),
  hybrid: L.layerGroup([esri('World_Imagery'), esri('Reference/World_Transportation'), esri('Reference/World_Boundaries_and_Places')]),
};
map.attributionControl.addAttribution('Transit & places © OpenStreetMap contributors (ODbL)');
// Vector map: hide built-in POI icons, label streets/places in the app language (falls back to Latin, then local name).
function tuneVector() {
  const gl = baseLayers.map.getMaplibreMap?.();
  if (!gl?.isStyleLoaded() || gl._tunedLang === lang) return;
  gl._tunedLang = lang;
  for (const l of gl.getStyle().layers) {
    if (l.id.startsWith('poi')) gl.setLayoutProperty(l.id, 'visibility', 'none');
    else if (l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name'))
      gl.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:' + lang], ['get', 'name:latin'], ['get', 'name']]);
  }
}
baseLayers.map.on('add', () => baseLayers.map.getMaplibreMap()?.on('idle', tuneVector)); // cheap: returns at once when already tuned
const metroLayer = L.layerGroup(), busLayer = L.layerGroup(), placesLayer = L.layerGroup();
const focus = L.layerGroup().addTo(map);
let currentBase = store.get('base', 'map');
baseLayers[currentBase].addTo(map);
map.on('baselayerchange', e => { currentBase = Object.keys(baseLayers).find(k => baseLayers[k] === e.layer); store.set('base', currentBase); });

let layerCtl;
function buildLayerControl() {
  layerCtl?.remove();
  layerCtl = L.control.layers(
    Object.fromEntries([['map', 'mapLayer'], ['osm', 'osmLayer'], ['sat', 'satLayer'], ['hybrid', 'hybridLayer']]
      .map(([k, n]) => [`<img class="lthumb" src="img/base-${k}.png" alt="">${t(n)}`, baseLayers[k]])),
    { [t('linesLayer')]: metroLayer, [t('busLayer')]: busLayer, [t('placesLayer')]: placesLayer, [t('cameras')]: camLayer },
    { position: 'topright' }).addTo(map);
}

const stopDot = (s, color, r) => L.circleMarker([s[2], s[3]], { radius: r, color, weight: 3, fillColor: '#fff', fillOpacity: 1, bubblingMouseEvents: false })
  .bindTooltip(() => tr(s[1])).on('click', () => go(viewStop, s[0]));
const pathOf = l => l.path || l.stops.map(s => [s[2], s[3]]);
for (const l of LINES) if (l.type !== 'metro') L.polyline(pathOf(l), { color: l.color, weight: 2.5, opacity: .6 }).addTo(busLayer);

// ---------- Map markers: metro emblem, bus stop signs, place pins, cameras — drawn only for the visible area ----------
// Detail grows with zoom: metro from 12, bus stops from 16, labels from 17 (CSS keys off data-z on the map).
// pin: anchored at the bottom tip; sel: the place/stop whose page is open (bounces, always drawn).
const stickerMarker = (ll, html, label, onClick, { size = 26, z = 0, pin = false, sel = false } = {}) => L.marker(ll, {
  icon: L.divIcon({ className: 'mk' + (sel ? ' sel' : ''), iconSize: [size, size], iconAnchor: [size / 2, pin ? size + 6 : size / 2],
    html: html + (label ? `<b class="lbl">${esc(label)}</b>` : '') }),
  title: label || '', keyboard: false, zIndexOffset: sel ? 2000 : z, riseOnHover: true,
}).on('click', onClick);
const METRO_ST = new Map(); // one emblem per station name
for (const s of STOPS.values()) if (isMetroStop(s)) {
  const k = norm(s.stop[1].uz);
  if (!METRO_ST.has(k)) METRO_ST.set(k, { s, ll: [s.stop[2], s.stop[3]], colors: new Set() });
  s.lines.forEach(l => l.line.type === 'metro' && METRO_ST.get(k).colors.add(l.line.color));
}
// Metro exits (OSM subway_entrance) → nearest station within 400 m, numbered clockwise from north.
// ponytail: Tashkent exits have no official numbers, ours are positional; OSM ref wins once mappers add it.
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
for (const m of METRO_ST.values()) m.exits = [];
for (const [lat, lon, ref] of EXITS) {
  let best = null, bd = 400;
  for (const m of METRO_ST.values()) { const d = dist(m.ll, [lat, lon]); if (d < bd) { bd = d; best = m; } }
  best?.exits.push({ ll: [lat, lon], ref, deg: bearing(best.ll, [lat, lon]) });
}
for (const m of METRO_ST.values()) m.exits.sort((a, b) => a.deg - b.deg).forEach((e, i) => { e.n = e.ref || String(i + 1); e.arrow = ARROWS[Math.round(e.deg / 45) % 8]; });
// The exit of a metro stop closest to where you're heading next.
const bestExit = (stop, target) => METRO_ST.get(norm(stop[1].uz))?.exits.reduce((a, e) => !a || dist(e.ll, target) < dist(a.ll, target) ? e : a, null);
// Platform body: the stretch of track ±70 m around the station, drawn thick at street zoom (like Kakao/Naver).
function stationBody(m) {
  return m.body ??= m.s.lines.filter(l => l.line.type === 'metro').map(({ line }) => {
    const p = pathOf(line);
    let i = 0;
    p.forEach((q, j) => { if (dist(q, m.ll) < dist(p[i], m.ll)) i = j; });
    const walk = step => { const out = []; let d = 0; for (let j = i; j >= 0 && j < p.length && d < 70; j += step) { if (out.length) d += dist(out.at(-1), p[j]); out.push(p[j]); } return out; };
    return { color: line.color, ll: [...walk(-1).reverse(), ...walk(1).slice(1)] };
  });
}
// Kakao-style exit corridor: out of the platform at a right angle, one 90° turn, then along the track to the exit.
// Local metres around the station: u = track direction, v = perpendicular.
function corridor(m, e) {
  const body = stationBody(m)[0]?.ll, k = Math.cos(m.ll[0] * Math.PI / 180), M = 111320;
  const xy = ll => [(ll[1] - m.ll[1]) * M * k, (ll[0] - m.ll[0]) * M];
  const ll = ([x, y]) => [m.ll[0] + y / M, m.ll[1] + x / (M * k)];
  if (!body || body.length < 2) return [m.ll, e.ll];
  const [ax, ay] = xy(body[0]), [bx, by] = xy(body.at(-1)), n = Math.hypot(bx - ax, by - ay) || 1, u = [(bx - ax) / n, (by - ay) / n];
  const [ex, ey] = xy(e.ll), a = ex * u[0] + ey * u[1], d = ex * -u[1] + ey * u[0];
  const a0 = Math.max(-40, Math.min(40, a * 0.4)); // leave the platform near its middle, never past its ends
  const at = (s, t) => ll([s * u[0] - t * u[1], s * u[1] + t * u[0]]);
  return [at(a0, 0), at(a0, d), e.ll];
}
const stationDot = colors => `<i class="sdot st" style="--c:${colors[0]};--c2:${colors[1] || colors[0]}"></i>`;
const exitSign = n => `<i class="exs">${esc(n)}</i>`;
const stationsLayer = L.layerGroup().addTo(map), camLayer = L.layerGroup();
const metroPolys = LINES.filter(l => l.type === 'metro').map(l => L.polyline(pathOf(l), { color: l.color, interactive: false }).addTo(metroLayer));
let curTab = null;
let catFilter = null, placesAuto = true, syncing = false, selected = null, camUser = false;
function renderStickers() {
  const z = map.getZoom(), b = map.getBounds().pad(0.15), c = here();
  map.getContainer().dataset.z = z >= 18 ? 'max' : z >= 17 ? 'hi' : z >= 14 ? 'mid' : 'lo';
  stationsLayer.clearLayers(); placesLayer.clearLayers(); camLayer.clearLayers();
  // Kakao-style declutter: icons get smaller as you zoom in, so more fit. Each marker reserves its icon box and,
  // if there's room, its name box; no room for the name → icon only; no room for the icon → skipped.
  // Order = priority: selected, metro, bus stops, bookable places, then places nearest the centre.
  const S = z >= 18 ? 17 : z >= 17 ? 18 : z >= 16 ? 19 : 20, boxes = [];
  const hit = r => boxes.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
  // → null: skip it, '': icon only, label: icon + name. force: always draw (selected, metro).
  const place = (ll, size, label, force = false) => {
    const p = map.latLngToContainerPoint(ll), h = size / 2 + 1, icon = [p.x - h, p.y - h, p.x + h, p.y + h];
    if (!force && hit(icon)) return null;
    boxes.push(icon);
    if (!label) return '';
    const lab = [p.x + h, p.y - 8, p.x + h + 6 + label.length * (z >= 18 ? 6.2 : z >= 17 ? 6.5 : 7), p.y + 8];
    if (hit(lab)) return '';
    boxes.push(lab);
    return label;
  };
  const selP = PLACES.get(selected);
  if (selP) { place([selP.lat, selP.lon], 30, placeName(selP), true); stickerMarker([selP.lat, selP.lon], sticker(selP.cat, categories[selP.cat].color, 'pin'), placeName(selP), () => {}, { size: 26, pin: true, sel: true }).addTo(placesLayer); }
  // Metro, Kakao-style: thin coloured lines + small ring stations from afar; the "M" emblem only when zoomed in
  // (or on the Subway tab); at street zoom the platform body, "legs" to each exit and numbered exit signs.
  const subway = curTab === 'subway';
  metroPolys.forEach(p => p.setStyle({ weight: subway ? 6 : z >= 15 ? 5 : 3, opacity: subway ? .9 : .55 }));
  if (z >= 11) for (const m of METRO_ST.values()) if (b.contains(m.ll)) {
    const sel = !!selected && STOPS.has(selected) && stationOf(m.s.stop[0]).some(o => o.stop[0] === selected);
    const colors = [...m.colors], name = tr(m.s.stop[1]), big = z >= 16 || subway || sel, size = big ? 24 : 13;
    const lbl = place(m.ll, size, z >= 13 || subway ? name : '', true);
    if (z >= 17) {
      for (const e of m.exits) {
        const path = corridor(m, e);
        L.polyline(path, { color: '#fff', weight: 9, opacity: .9, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(stationsLayer);
        L.polyline(path, { color: colors[0], weight: 5, opacity: .8, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(stationsLayer);
        const el = place(e.ll, 20, z >= 18 ? `${t('exit')} ${e.n} ${e.arrow}` : '', true);
        stickerMarker(e.ll, exitSign(e.n), el, () => toast(`${name} · ${t('exit')} ${e.n} ${e.arrow}`), { size: 20, z: 600 }).addTo(stationsLayer);
      }
      for (const seg of stationBody(m)) L.polyline(seg.ll, { color: seg.color, weight: 20, opacity: .55, lineCap: 'round', interactive: false }).addTo(stationsLayer);
    }
    stickerMarker(m.ll, big ? metroEmblem(colors[0], 'st') : stationDot(colors), lbl, () => go(viewStop, m.s.stop[0]), { size, z: 500, sel }).addTo(stationsLayer);
  }
  if (z >= 16 && !catFilter) for (const s of STOPS.values()) {
    const ll = [s.stop[2], s.stop[3]], sel = s.stop[0] === selected;
    if (isMetroStop(s) || !b.contains(ll)) continue;
    const lbl = place(ll, S, z >= 17 || sel ? tr(s.stop[1]) : '', sel);
    if (lbl !== null) stickerMarker(ll, BUS_ICON, lbl, () => go(viewStop, s.stop[0]), { size: S, z: 300, sel }).addTo(stationsLayer);
  }
  if (placesAuto && z >= (catFilter ? 12 : 15)) {
    const ok = p => p !== selP && (catFilter ? p.cat === catFilter : categories[p.cat].poi) && b.contains([p.lat, p.lon]);
    const vis = osmPlaces.filter(ok).sort((p, q) => dist(c, [p.lat, p.lon]) - dist(c, [q.lat, q.lon])); // nearest to the centre win
    for (const p of [...demoPlaces.filter(ok), ...vis]) {
      const lbl = place([p.lat, p.lon], S, p.name ? placeName(p) : '');
      if (lbl !== null) stickerMarker([p.lat, p.lon], sticker(p.cat, categories[p.cat].color), lbl, () => go(viewPlace, p.id), { size: S, z: p.demo ? 400 : 0 }).addTo(placesLayer);
    }
  }
  if (z >= 12) for (const [lat, lon, kind, limit] of CAMERAS) if ((!['cctv', 'bump'].includes(kind) || z >= 15) && b.contains([lat, lon]))
    stickerMarker([lat, lon], cameraSign(kind, limit), z >= 17 && kind !== 'bump' ? t('cam_' + kind) + (limit ? ` ${limit} ${t('kmh')}` : '') : '', () => toast(t('cam_' + kind) + (limit ? ` · ${limit} ${t('kmh')}` : '')), { size: kind === 'cctv' || kind === 'bump' ? 20 : 26, z: kind === 'bump' ? 800 : 900 }).addTo(camLayer);
}
map.on('moveend', renderStickers);

// Metro lines: thin on the city map, bold on the Subway tab; the layer control can hide them.
// Cameras: for drivers — car directions, the Cameras chip, or the layer control.
let metroUser = true; // thin lines always on (Kakao-style); bold on the Subway tab
function syncLayer(layer, want) {
  syncing = true;
  if (want !== map.hasLayer(layer)) want ? layer.addTo(map) : layer.remove();
  syncing = false;
}
const syncMetro = want => syncLayer(metroLayer, want || metroUser);
const syncCams = () => syncLayer(camLayer, camUser || (current?.view === viewDirections && dir.mode === 'car'));
map.on('overlayremove', e => { if (syncing) return; if (e.layer === placesLayer) placesAuto = false; if (e.layer === metroLayer) metroUser = false; if (e.layer === camLayer) { camUser = false; renderChips(); } });
map.on('overlayadd', e => { if (syncing) return; if (e.layer === placesLayer) { placesAuto = true; renderStickers(); } if (e.layer === metroLayer) metroUser = true; if (e.layer === camLayer) { camUser = true; renderChips(); } });
placesLayer.addTo(map);

// Cameras within ~35 m of a driving route (direction of travel not checked — OSM rarely has it).
function camerasAlong(ll, kinds = ['speed', 'redlight', 'traffic']) {
  const out = [], kx = 111320 * Math.cos(41.3 * Math.PI / 180), ky = 110540;
  for (const cam of CAMERAS) {
    if (!kinds.includes(cam[2])) continue;
    const px = cam[1] * kx, py = cam[0] * ky;
    for (let i = 1; i < ll.length; i++) {
      const ax = ll[i - 1][1] * kx, ay = ll[i - 1][0] * ky, bx = ll[i][1] * kx - ax, by = ll[i][0] * ky - ay;
      const u = Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / (bx * bx + by * by || 1)));
      if (Math.hypot(ax + u * bx - px, ay + u * by - py) < 35) { out.push(cam); break; }
    }
  }
  return out;
}

// ---------- View router ----------
let current = null;
function go(view, ...args) {
  current = { view, args };
  focus.clearLayers();
  $('#panel').innerHTML = view(...args) ?? '';
  view.mount?.(...args);
  $('#panel').scrollTop = 0;
  const tab = view.tabOf?.(...args) ?? view.tab;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  curTab = tab;
  syncMetro(false);
  syncCams();
  selected = view === viewPlace || view === viewStop ? args[0] : null;
  renderStickers();
  renderChips(tab);
}
const rerender = () => { if (!current) return; const top = $('#panel').scrollTop; go(current.view, ...current.args); $('#panel').scrollTop = top; };
// Live views re-render fully; home views with a search box only refresh their body so typing isn't interrupted.
const refreshBody = () => { const v = current?.view; if (v?.body && $('#' + v.bodyId)) $('#' + v.bodyId).innerHTML = v.body(); };
setInterval(() => { if (current?.view.live) rerender(); else refreshBody(); }, 30000);
map.on('moveend', () => { if (current?.view.followsMap) refreshBody(); });

const toast = msg => { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('show'), 2500); };

// ---------- Favorites / my places ----------
const favs = () => store.get('favs', []);
const isFav = (kind, id) => favs().some(f => f.kind === kind && f.id === id);
const favBtn = (kind, id) => `<button class="star" data-act="fav" data-kind="${kind}" data-id="${esc(id)}" aria-label="${t('favorites')}">${isFav(kind, id) ? '★' : '☆'}</button>`;
let myPick = null; // 'home' | 'work' while the user is choosing one

// ---------- Search ----------
const search = { q: '', geo: [] };
const allNames = n => typeof n === 'string' ? n : n ? [...new Set(Object.values(n))].join(' ') : '';
const searchIndex = [
  ...places.filter(p => p.name).map(p => ({ kind: 'place', id: p.id, label: () => placeName(p), sub: () => tr(p.addr) || tr(categories[p.cat]), icon: catIcon(p.cat), ll: [p.lat, p.lon], key: norm(allNames(p.name) + ' ' + (p.brand || '')) })),
  ...[...STOPS.values()].map(s => ({ kind: 'stop', id: s.stop[0], label: () => tr(s.stop[1]), sub: () => [...new Set(s.lines.map(l => l.line.ref))].join(', '), icon: stopIcon(s), ll: [s.stop[2], s.stop[3]], key: norm(allNames(s.stop[1])) })),
];
function localSearch(q, { kinds, max = 12 } = {}) {
  const n = norm(q.trim()), out = [];
  if (!n) return out;
  if (!kinds || kinds.includes('line')) for (const l of LINES) if (norm(l.ref) === n) out.push({ kind: 'line', id: l.id, label: () => lineTitle(l), sub: () => lineRoute(l), icon: l.type === 'metro' ? METRO_ICON : BUS_ICON, badge: l });
  const c = here(), seen = new Set();
  const hits = searchIndex.filter(r => (!kinds || kinds.includes(r.kind)) && r.key.includes(n));
  hits.sort((a, b) => (b.key.startsWith(n) - a.key.startsWith(n)) || dist(c, a.ll) - dist(c, b.ll));
  for (const h of hits) { // collapse the many same-named stop positions into one result
    const k = h.kind + norm(h.label());
    if (h.kind === 'stop' && seen.has(k)) continue;
    seen.add(k); out.push(h);
    if (out.length >= max) break;
  }
  return out;
}
let results = [];
const resultRows = list => list.map(r => { const i = results.push(r) - 1; return `<li data-act="result" data-i="${i}"><span class="ico">${r.icon}</span><div><b>${r.badge ? badge(r.badge) : ''}${esc(r.label())}</b><small>${esc(r.sub())}</small></div></li>`; }).join('');
// Yandex keys (client-side by design; restrict them by HTTP Referer in the Yandex developer console).
const YA_GEO = '7fddec37-e23e-48f5-b43a-9ac29d5f6b6a', YA_PLACES = '0ace166f-61d2-4454-9eb8-d6c15920175d';
const YA_AREA = 'll=69.27,41.31&spn=0.4,0.3&rspn=1';
const yaLang = () => ({ uz: 'uz_UZ', ru: 'ru_RU' })[lang] || 'en_US';
async function yaPlaces(q) {
  const res = await fetch(`https://search-maps.yandex.ru/v1/?apikey=${YA_PLACES}&type=biz&results=8&lang=${yaLang()}&${YA_AREA}&text=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  return (await res.json()).features.map(f => { const m = f.properties.CompanyMetaData || {};
    return { kind: 'geo', label: () => m.name || f.properties.name, sub: () => [m.Categories?.[0]?.name, m.address, m.Hours?.text, m.Phones?.[0]?.formatted].filter(Boolean).join(' · '), icon: '🏪', ll: [f.geometry.coordinates[1], f.geometry.coordinates[0]] }; });
}
async function yaGeocode(q) {
  const res = await fetch(`https://geocode-maps.yandex.ru/1.x/?apikey=${YA_GEO}&format=json&results=6&lang=${yaLang()}&${YA_AREA}&geocode=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(res.status);
  return (await res.json()).response.GeoObjectCollection.featureMember.map(({ GeoObject: g }) => { const [lon, lat] = g.Point.pos.split(' ').map(Number);
    return { kind: 'geo', label: () => g.name, sub: () => g.description || '', icon: '📍', ll: [lat, lon] }; });
}
async function geocode(q) {
  // Only called on explicit Enter / search button. Yandex first (businesses + addresses), OSM Nominatim as fallback.
  const [biz, addr] = await Promise.all([yaPlaces(q).catch(() => []), yaGeocode(q).catch(() => null)]);
  if (addr) return [...biz, ...addr];
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&bounded=1&viewbox=69.10,41.45,69.45,41.15&accept-language=${lang}&q=${encodeURIComponent(q)}`);
  return [...biz, ...(await res.json()).map(g => ({ kind: 'geo', label: () => g.name || g.display_name.split(',')[0], sub: () => g.display_name, icon: '📍', ll: [+g.lat, +g.lon] }))];
}

const NEARBY_ICONS = ['food', 'cafe', '#bus', '#subway', 'hotel', 'bank', 'mart', 'parking', 'fuel', 'ev', 'pharmacy', 'health', 'office', 'edu', 'sight', 'shop', 'park', 'beauty', 'fun', 'toilets'];
// One-tap category chips floating over the top of the map (Kakao/Naver style).
function renderChips(tab = renderChips.tab) {
  renderChips.tab = tab;
  $('#chips').innerHTML = `<button class="chip ${camUser ? 'on' : ''}" data-act="cams" style="--c:#37474f">${CAMERA_ICON} ${t('cameras')}</button>` + NEARBY_ICONS.map(k => k[0] === '#'
    ? `<button class="chip ${tab === k.slice(1) ? 'on' : ''}" data-act="tab" data-tab="${k.slice(1)}">${k === '#bus' ? BUS_ICON : METRO_ICON} ${t(k === '#bus' ? 'busTab' : 'subwayTab')}</button>`
    : `<button class="chip ${catFilter === k ? 'on' : ''}" data-act="cat" data-v="${k}" style="--c:${categories[k].color}">${catIcon(k)} ${tr(categories[k])}</button>`).join('');
}
function viewSearch() {
  return `<form class="searchbox" data-form="search"><input id="q" type="search" autocomplete="off" value="${esc(search.q)}" placeholder="${t('search')}"><button aria-label="Search">🔍</button></form>
    ${myPick ? `<p class="tag est">${t('pickFor')} — ${t(myPick)}</p>` : ''}
    <div id="searchBody">${viewSearch.body()}</div>`;
}
viewSearch.tab = 'search'; viewSearch.bodyId = 'searchBody'; viewSearch.followsMap = true;
viewSearch.body = () => {
  results = [];
  if (search.q.trim()) {
    const local = localSearch(search.q);
    return `<ul class="list">${resultRows(local)}${search.geo.length ? `<li class="head">${t('addresses')}</li>${resultRows(search.geo)}` : ''}</ul>
      ${!local.length && !search.geo.length ? `<p class="muted">${t('nothingFound')} — Enter ↵</p>` : ''}`;
  }
  const cats = NEARBY_ICONS.map(k => k[0] === '#'
    ? `<button class="cat" data-act="tab" data-tab="${k.slice(1)}"><span>${k === '#bus' ? BUS_ICON : METRO_ICON}</span>${t(k === '#bus' ? 'busTab' : 'subwayTab')}</button>`
    : `<button class="cat ${catFilter === k ? 'on' : ''}" data-act="cat" data-v="${k}"><span>${catIcon(k)}</span>${tr(categories[k])}</button>`).join('');
  const c = here();
  const list = places.filter(p => catFilter ? p.cat === catFilter : categories[p.cat].poi && p.name)
    .map(p => ({ p, d: dist(c, [p.lat, p.lon]) })).sort((a, b) => a.d - b.d).slice(0, 40);
  return `<h3>${t('nearbyExplore')} ${catFilter ? `<button class="btn small" data-act="cat" data-v="">✕ ${tr(categories[catFilter])}</button>` : ''}</h3>
    <div class="cats">${cats}</div>
    ${catFilter ? '' : `<div class="sep"></div><h3>${t('myPlaces')}</h3>${myPlaceRow('home')}${myPlaceRow('work')}`}
    <div class="sep"></div>
    <ul class="list">${list.map(({ p, d }) => placeRow(p, d)).join('')}</ul>`;
};
const myPlaceRow = k => {
  const m = store.get(k);
  return `<div class="myplace" data-act="${m ? 'routeTo' : 'setMy'}" data-v="${k}"><span class="ico">${k === 'home' ? '🏠' : '💼'}</span>
    <div><b>${t(k)}</b><small>${m ? esc(m.label) : t(k === 'home' ? 'setHome' : 'setWork')}</small></div>
    ${m ? `<button class="btn small" data-act="setMy" data-v="${k}">${t('edit')}</button>` : ''}</div>`;
};
const openBadge = p => ({ true: `<span class="ok">${t('openNow')}</span>`, false: `<span class="bad">${t('closedNow')}</span>` })[openState(p)] ?? '';
// Row subtitle: the useful facts for that kind of place (unnamed parking/ATMs otherwise all look identical).
const placeSub = p => [p.name ? (p.cuisine ? esc(p.cuisine) : tr(categories[p.cat])) : '', openBadge(p),
  p.fee ? (p.fee === 'no' ? t('free') : t('fee')) : '', p.cap ? `${t('capacity')} ${esc(p.cap)}` : '', p.fuels ? esc(p.fuels) : '',
  p.brand ? esc(p.brand) : '', p.addr ? esc(tr(p.addr)) : ''].filter(Boolean).join(' · ') || tr(categories[p.cat]);
const placeRow = (p, d) => `<li data-act="place" data-id="${p.id}">
  <span class="ico">${catIcon(p.cat)}</span>
  <div><b>${esc(placeName(p))}</b> ${p.demo ? `<span class="tag">${t('demo')}</span> 📅` : ''}
  <small>${placeSub(p)}</small></div>
  ${d != null ? `<small>${fmtDist(d)}</small>` : ''}</li>`;

function pickResult(r) {
  if (myPick && r.ll) return setMyPlace(myPick, r.ll, r.label());
  if (r.kind === 'place') go(viewPlace, r.id);
  else if (r.kind === 'stop') go(viewStop, r.id);
  else if (r.kind === 'line') go(viewLine, r.id);
  else dropPin(r.ll, r.label());
}

// ---------- Place page ----------
// ---------- Photos ----------
// Free-licence Wikimedia Commons photo from OSM/Wikidata + photos users add (kept in this browser for now).
// ponytail: localStorage photos (~5 MB total); move to the booking backend's storage before launch.
const commonsUrl = (f, w = 640) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f)}?width=${w}`;
const userPhotos = id => store.get('photos', {})[id] || [];
function photoStrip(p) {
  const mine = userPhotos(p.id);
  const items = [
    ...(p.img ? [`<figure><img src="${commonsUrl(p.img)}" alt="" loading="lazy" data-act="photo"><figcaption><a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(p.img)}" target="_blank" rel="noopener">© Wikimedia Commons</a></figcaption></figure>`] : []),
    ...mine.map((src, i) => `<figure><img src="${src}" alt="" data-act="photo"><button class="del" data-act="delPhoto" data-id="${p.id}" data-i="${i}" aria-label="Delete">✕</button></figure>`),
  ];
  return `<div class="photos">${items.join('')}<label class="addph"><input type="file" accept="image/*" data-photo="${p.id}" hidden><span>📷</span>${t('addPhoto')}</label></div>
    ${items.length ? '' : `<p class="muted small">${t('noPhotos')}</p>`}`;
}
async function addPhoto(id, file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const all = store.get('photos', {});
  (all[id] ??= []).push(c.toDataURL('image/jpeg', 0.8));
  try { store.set('photos', all); } catch { toast(t('photoTooBig')); }
  rerender();
}
// Outside sources with real photos and reviews (opened in their own app/site).
function moreLinks(p) {
  const q = encodeURIComponent(placeName(p) + ' Tashkent');
  const ig = p.ig ? (p.ig.startsWith('http') ? p.ig : 'https://instagram.com/' + p.ig.replace(/^@/, '')) : `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(placeName(p))}`;
  return `<div class="more"><span class="muted small">${t('morePhotos')}:</span>
    <a class="btn small ig" href="${esc(ig)}" target="_blank" rel="noopener">Instagram</a>
    <a class="btn small" href="https://yandex.uz/maps/?ll=${p.lon},${p.lat}&z=18&text=${q}" target="_blank" rel="noopener">Yandex</a>
    <a class="btn small" href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">Google</a></div>`;
}

function viewPlace(id) {
  const p = PLACES.get(id);
  const reviews = store.get('reviews', {})[id] || [];
  const near = nearbyStops([p.lat, p.lon], { max: 4 });
  const name = esc(placeName(p));
  const web = p.web && (/^https?:\/\//.test(p.web) ? p.web : 'https://' + p.web);
  const ig = p.ig && (p.ig.startsWith('http') ? p.ig : 'https://instagram.com/' + p.ig.replace(/^@/, ''));
  const fact = (icon, html) => html ? `<li><span>${icon}</span><span>${html}</span></li>` : '';
  return `<button class="back" data-act="back">← ${t('back')}</button>
    <h2>${catIcon(p.cat)} <span class="nm">${name}</span> ${p.demo ? `<span class="tag">${t('demo')}</span>` : ''} ${favBtn('place', id)}</h2>
    <p class="muted">${[p.cuisine && esc(p.cuisine), tr(categories[p.cat]), openBadge(p)].filter(Boolean).join(' · ')}</p>
    ${p.demo ? '' : photoStrip(p)}
    ${p.demo ? '' : moreLinks(p)}
    ${p.desc ? `<p>${esc(tr(p.desc))}</p>` : ''}
    <div class="row">
      <button class="btn primary" data-act="dirTo" data-lat="${p.lat}" data-lon="${p.lon}" data-label="${name}">${t('directionsHere')}</button>
      <button class="btn" data-act="dirFrom" data-lat="${p.lat}" data-lon="${p.lon}" data-label="${name}">${t('fromHere')}</button>
    </div>
    <ul class="facts">
      ${fact('📍', p.addr ? esc(tr(p.addr)) : near[0] ? `${t('near')} ${esc(tr(near[0].stop[1]))}` : `${p.lat}, ${p.lon}`)}
      ${fact('🕒', p.oh ? `<code>${esc(p.oh)}</code>` : `<span class="muted">${t('hoursUnknown')}</span>`)}
      ${fact('📞', p.phone && p.phone.split(/[;,]/).map(n => `<a href="tel:${esc(n.replace(/[^\d+]/g, ''))}">${esc(n.trim())}</a>`).join(', '))}
      ${fact('🌐', [web && `<a href="${esc(web)}" target="_blank" rel="noopener">${t('website')}</a>`, ig && `<a href="${esc(ig)}" target="_blank" rel="noopener">Instagram</a>`].filter(Boolean).join(' · '))}
      ${fact('🏷️', p.brand && esc(p.brand))}
      ${fact('💳', p.fee && (p.fee === 'no' ? t('free') : t('fee')))}
      ${fact('🚗', p.cap && `${t('capacity')}: ${esc(p.cap)}${p.ptype ? ` · ${esc(p.ptype)}` : ''}`)}
      ${fact('⛽', p.fuels && `${t('fuels')}: ${esc(p.fuels)}`)}
      ${fact('🔌', p.sockets && `${t('sockets')}: ${esc(p.sockets)}`)}
      ${fact('⭐', p.stars && `${t('stars')}: ${esc(p.stars)}`)}
      ${fact('💵', p.cash && t('cashIn'))}
    </ul>
    ${p.menu ? `<h3>${t('menu')}</h3><ul class="menu">${p.menu.map(([n, pr]) => `<li><span>${esc(n)}</span><b>${money(pr)}</b></li>`).join('')}</ul>` : ''}
    ${p.booking ? bookingForm(p) : ['food', 'cafe', 'beauty', 'health', 'hotel', 'fun'].includes(p.cat) ? `<p class="muted small">${t('noOnlineBooking')}</p>` : ''}
    <h3>${t('nearbyStops')}</h3><ul class="list">${near.map(stopRow).join('') || '<li class="muted">—</li>'}</ul>
    <h3>${t('reviews')} (${reviews.length})</h3>
    <form class="review" data-form="review" data-id="${id}">
      <select name="stars">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select>
      <input name="text" maxlength="500" required placeholder="${t('writeReview')}">
      <button class="btn">${t('post')}</button>
    </form>
    <ul class="reviews">${reviews.map(r => `<li><span class="stars">${'★'.repeat(r.stars)}</span> ${esc(r.text)} <small>${esc(r.date)}</small></li>`).join('') || `<li class="muted">${t('noReviews')}</li>`}</ul>`;
}
viewPlace.tab = 'search';
viewPlace.mount = id => {
  const p = PLACES.get(id);
  flyTo([p.lat, p.lon], Math.max(map.getZoom(), 16));
  if (p.booking) renderSlots(p);
};

// ---------- Booking (demo venues only) ----------
const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in local time
function bookingForm(p) {
  return `<h3>📅 ${t('book')}</h3>
  <form class="booking" data-form="book" data-id="${p.id}">
    <label>${t('date')} <input type="date" name="date" min="${today()}" value="${today()}" required></label>
    <label>${t('party')} <select name="party">${Array.from({ length: p.booking.partyMax }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
    <div class="slots" id="slots"></div>
    <input type="hidden" name="time">
    <label>${t('name')} <input name="who" autocomplete="name" maxlength="60"></label>
    <label>${t('phone')} <input name="phone" type="tel" autocomplete="tel" placeholder="+998 90 123 45 67" maxlength="20"></label>
    <button class="btn primary">${t('confirm')}</button>
  </form>`;
}
function renderSlots(p) {
  const form = document.querySelector('form[data-form="book"]');
  const date = form.elements.date.value;
  const ranges = weekOf(p)?.[new Date(date + 'T00:00').getDay()] || [];
  const box = $('#slots');
  form.elements.time.value = '';
  if (!ranges.length) { box.innerHTML = `<p class="bad">${t('closedDay')}</p>`; return; }
  const taken = store.get('bookings', []).filter(b => b.placeId === p.id && b.date === date && b.status === 'active');
  const isToday = date === today();
  const slots = [];
  for (const [o, c] of ranges) for (let m = o; m + p.booking.slotMin <= c; m += p.booking.slotMin) {
    if (isToday && m < nowMin() + 15) continue;
    // ponytail: capacity counts only this browser's bookings — real availability needs a backend.
    const full = taken.filter(b => b.time === fmt(m)).length >= p.booking.capacity;
    slots.push(`<button type="button" class="slot" data-act="slot" data-v="${fmt(m)}" ${full ? 'disabled' : ''}>${fmt(m)}${full ? `<small>${t('full')}</small>` : ''}</button>`);
  }
  box.innerHTML = `<p class="muted">${t('pickSlot')}</p>` + (slots.join('') || `<p class="bad">${t('closedDay')}</p>`);
}
function submitBooking(form) {
  const p = PLACES.get(form.dataset.id);
  const f = form.elements, name = f.who.value.trim(), digits = f.phone.value.replace(/\D/g, '');
  if (!name || !f.time.value || !digits) return toast(t('fillAll'));
  if (!(digits.length === 9 || (digits.length === 12 && digits.startsWith('998')))) return toast(t('badPhone'));
  const all = store.get('bookings', []);
  all.push({
    id: Date.now().toString(36), placeId: p.id, date: f.date.value, time: f.time.value,
    party: +f.party.value, name, phone: '+998' + digits.slice(-9), status: 'active', created: new Date().toISOString(),
  });
  store.set('bookings', all);
  toast(t('booked'));
  go(viewMy);
}

// ---------- Bus tab ----------
const busSearch = { q: '' };
const stopRow = s => {
  const deps = departuresAt(stationOf(s.stop[0]), 1).filter(d => d.arr.length).slice(0, 4);
  return `<li data-act="stop" data-id="${s.stop[0]}"><span class="ico">${stopIcon(s)}</span>
  <div><b>${esc(tr(s.stop[1]))}</b>${s.d != null ? ` <span class="muted small">${fmtDist(s.d)}</span>` : ''}
  <small>${deps.map(d => `${badge(d.line)}${inMin(d.arr[0])}`).join(' ') || t('noService')}</small></div></li>`;
};
function viewBus() {
  return `<form class="searchbox" data-form="bus"><input id="busQ" type="search" autocomplete="off" value="${esc(busSearch.q)}" placeholder="${t('searchBus')}"><button aria-label="Search">🔍</button></form>
    <div id="busBody">${viewBus.body()}</div>`;
}
viewBus.tab = 'bus'; viewBus.bodyId = 'busBody'; viewBus.followsMap = true;
viewBus.body = () => {
  const q = norm(busSearch.q.trim());
  const buses = LINES.filter(l => l.type !== 'metro');
  results = [];
  if (q) {
    const lines = buses.filter(l => norm(l.ref).startsWith(q));
    const stops = localSearch(busSearch.q, { kinds: ['stop'], max: 15 }).filter(r => !isMetroStop(STOPS.get(r.id)));
    return `<ul class="list">${lines.map(l => `<li data-act="line" data-id="${l.id}">${badge(l)}<div><b>${esc(lineRoute(l))}</b><small>${l.first}–${l.last} · ${t('interval')} ~${headwayAt(l, nowMin())} ${t('min')}</small></div></li>`).join('')}
      ${stops.length ? `<li class="head">${t('nearbyBusStops')}</li>${resultRows(stops)}` : ''}</ul>
      ${!lines.length && !stops.length ? `<p class="muted">${t('nothingFound')}</p>` : ''}`;
  }
  const near = nearbyStops(here(), { max: 6, radius: 1000, metro: false });
  const refs = [...new Map(buses.map(l => [l.type + l.ref, l])).values()];
  return `<h3>${t('nearbyBusStops')}</h3><ul class="list">${near.map(stopRow).join('') || `<li class="muted">—</li>`}</ul>
    <h3>${t('busRoutes')} (${refs.length})</h3>
    <div class="row">${refs.map(l => `<button class="btn small" data-act="line" data-id="${l.id}">${badge(l)}</button>`).join('')}</div>
    <p class="muted small">${t('fare')}: ${money(FARE.card)} (${t('card')}) / ${money(FARE.qr)} (QR) · <span class="tag est">${t('intervalsEstimated')}</span></p>`;
};

// ---------- Subway tab ----------
const metroMain = [...new Map(LINES.filter(l => l.type === 'metro').sort((a, b) => b.stops.length - a.stops.length).map(l => [l.ref, l])).values()]
  .sort((a, b) => a.ref - b.ref);
const subSearch = { q: '' };
function viewSubway() {
  return `<button class="btn primary block" data-act="metroOpen">🗺️ ${t('openSubwayMap')}</button>
    <h3>${t('lines')}</h3>
    <ul class="list">${metroMain.map(l => `<li data-act="line" data-id="${l.id}">${badge(l)}<div><b>${esc(tr(l.name))}</b>
      <small>${esc(tr(l.stops[0][1]))} ↔ ${esc(tr(l.stops.at(-1)[1]))} · ${l.stops.length} ${t('stations')} · ${l.first}–${l.last}</small></div></li>`).join('')}</ul>
    <form class="searchbox" data-form="sub"><input id="subQ" type="search" autocomplete="off" value="${esc(subSearch.q)}" placeholder="${t('searchStation')}"><button aria-label="Search">🔍</button></form>
    <div id="subBody">${viewSubway.body()}</div>`;
}
viewSubway.tab = 'subway'; viewSubway.bodyId = 'subBody'; viewSubway.followsMap = true;
viewSubway.body = () => {
  results = [];
  if (subSearch.q.trim()) {
    const hits = localSearch(subSearch.q, { kinds: ['stop'], max: 10 }).filter(r => isMetroStop(STOPS.get(r.id)));
    return `<ul class="list">${resultRows(hits) || `<li class="muted">${t('nothingFound')}</li>`}</ul>`;
  }
  const near = nearbyStops(here(), { max: 4, radius: 3000, metro: true });
  return `<h3>${t('nearbyStations')}</h3><ul class="list">${near.map(stopRow).join('') || `<li class="muted">—</li>`}</ul>
    <p class="muted small">${t('fare')}: ${money(FARE.card)} (${t('card')}) / ${money(FARE.qr)} (QR) · 05:00–24:00 · <span class="tag est">${t('intervalsEstimated')}</span></p>`;
};

// ---------- Line & station pages ----------
function viewLine(id) {
  const l = LINE.get(id), now = nowMin();
  const reverse = LINES.find(x => x !== l && x.type === l.type && x.ref === l.ref && x.stops[0][0] !== l.stops[0][0]);
  const xfers = s => l.type !== 'metro' ? '' : [...new Set(stationOf(s[0]).flatMap(o => o.lines.map(x => x.line))
    .concat(nearbyStops([s[2], s[3]], { radius: 400, metro: true }).flatMap(o => o.lines.map(x => x.line)))
    .filter(x => x.type === 'metro' && x.ref !== l.ref).map(x => x.ref))].map(ref => badge(metroMain.find(m => m.ref === ref))).join('');
  return `<button class="back" data-act="back">← ${t('back')}</button>
    <h2>${badge(l)} ${esc(lineTitle(l))} ${favBtn('line', id)}</h2>
    <p><b>${esc(lineRoute(l))}</b></p>
    <p class="muted small">${t('firstLast')}: ${l.first} / ${l.last} ${l.hoursReal || l.type === 'metro' ? '' : `<span class="tag est">${t('estimated')}</span>`}
    · ${t('interval')}: ~${headwayAt(l, now)} ${t('min')} <span class="tag est">${t('estimated')}</span>
    · ${t('fare')}: ${money(l.fare)}${l.operator ? ` · ${esc(l.operator)}` : ''}</p>
    ${reverse ? `<button class="btn small" data-act="line" data-id="${reverse.id}">⇄ ${t('reverseDir')}</button>` : ''}
    <ul class="stations" style="--lc:${l.color}">${l.stops.map((s, i) => {
      const a = i < l.stops.length - 1 ? nextArrivals(l, i, now, 1)[0] : null;
      return `<li data-act="stop" data-id="${s[0]}"><i></i><div>${esc(tr(s[1]))} ${xfers(s)}</div>
        <div>${a == null ? (i < l.stops.length - 1 ? `<span class="bad small">${t('noService')}</span>` : '') : `<b>${fmt(a)}</b><small>${inMin(a)}</small>`}</div></li>`;
    }).join('')}</ul>`;
}
viewLine.tabOf = id => LINE.get(id).type === 'metro' ? 'subway' : 'bus'; viewLine.live = true;
viewLine.mount = id => {
  const l = LINE.get(id);
  const pl = L.polyline(pathOf(l), { color: l.color, weight: 7, opacity: .95 }).addTo(focus);
  l.stops.forEach(s => stopDot(s, l.color, 5).addTo(focus));
  map.fitBounds(pl.getBounds(), pad());
};

const exitsHtml = s => { const ex = isMetroStop(s) && METRO_ST.get(norm(s.stop[1].uz))?.exits; return ex?.length ? `<h3>${t('exit')}</h3><div class="exits">${ex.map(e => `<button class="chip" data-act="exitGo" data-lat="${e.ll[0]}" data-lon="${e.ll[1]}">${exitSign(e.n)} ${e.arrow}</button>`).join('')}</div><p class="muted small">${t('exitsNote')}</p>` : ''; };
function viewStop(id) {
  const s = STOPS.get(id), station = stationOf(id);
  const rows = departuresAt(station, 3).map(({ line, arr }) => `<li data-act="line" data-id="${line.id}">${badge(line)}<div><b>→ ${esc(tr(line.stops.at(-1)[1]))}</b>
      <small>${arr.length ? arr.map((a, i) => i ? fmt(a) : `<b>${fmt(a)}</b>`).join(' · ') : `<span class="bad">${t('noService')}</span>`}</small></div>
      ${arr.length ? `<span class="arr">${inMin(arr[0])}</span>` : ''}</li>`);
  const near = nearbyStops([s.stop[2], s.stop[3]], { max: 6, radius: 400 }).filter(n => norm(tr(n.stop[1])) !== norm(tr(s.stop[1])));
  const name = esc(tr(s.stop[1]));
  return `<button class="back" data-act="back">← ${t('back')}</button>
    <h2>${stopIcon(s)} ${name} ${favBtn('stop', id)}</h2>
    <div class="row">
      <button class="btn primary" data-act="dirTo" data-lat="${s.stop[2]}" data-lon="${s.stop[3]}" data-label="${name}">${t('directionsHere')}</button>
      <button class="btn" data-act="dirFrom" data-lat="${s.stop[2]}" data-lon="${s.stop[3]}" data-label="${name}">${t('fromHere')}</button>
    </div>
    <p class="muted small">${t('next')} · <span class="tag est">${t('intervalsEstimated')}</span></p>
    <ul class="list">${rows.join('') || `<li class="muted">—</li>`}</ul>
    ${exitsHtml(s)}
    ${near.length ? `<h3>${t('nearbyStops')}</h3><ul class="list">${near.map(stopRow).join('')}</ul>` : ''}`;
}
viewStop.tabOf = id => isMetroStop(STOPS.get(id)) ? 'subway' : 'bus'; viewStop.live = true;
viewStop.mount = id => {
  for (const o of stationOf(id)) L.circleMarker([o.stop[2], o.stop[3]], { radius: 14, color: '#ffb300', weight: 3, fillOpacity: .2 }).addTo(focus);
  const s = STOPS.get(id).stop;
  flyTo([s[2], s[3]], Math.max(map.getZoom(), isMetroStop(STOPS.get(id)) ? 17 : 16));
};

// ---------- Full subway map (schematic SVG laid out from real station positions) ----------
let metroZoom = 1;
function renderMetroMap() {
  const z = Math.sqrt(metroZoom), W = 1300 * metroZoom, P = 120 * metroZoom;
  // Fisheye around the centre (Amir Temur): distance d → d^0.55, so the crowded core gets room like a real metro diagram.
  const C = [41.3111, 69.2797], cos = Math.cos(C[0] * Math.PI / 180);
  const warp = s => {
    const x = (s[3] - C[1]) * cos * 111320, y = (C[0] - s[2]) * 110540, d = Math.hypot(x, y);
    const f = d ? Math.pow(d / 1000, 0.55) * 1000 / d : 1;
    return [x * f, y * f];
  };
  const raw = metroMain.flatMap(l => l.stops).map(warp);
  const x0 = Math.min(...raw.map(p => p[0])), x1 = Math.max(...raw.map(p => p[0]));
  const y0 = Math.min(...raw.map(p => p[1])), y1 = Math.max(...raw.map(p => p[1]));
  const k = (W - 2 * P) / (x1 - x0), H = (y1 - y0) * k + 2 * P;
  const xy = s => { const [x, y] = warp(s); return [P + (x - x0) * k, P + (y - y0) * k]; };
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  for (const l of metroMain) svg += `<polyline points="${l.stops.map(s => xy(s).join(',')).join(' ')}" fill="none" stroke="${l.color}" stroke-width="${8 * z}" stroke-linejoin="round" stroke-linecap="round"/>`;
  // Transfer connectors between stations of different lines within 400 m, drawn over the lines.
  for (const a of metroMain) for (const b of metroMain) if (a.ref < b.ref) for (const sa of a.stops) for (const sb of b.stops) {
    if (dist([sa[2], sa[3]], [sb[2], sb[3]]) > 400) continue;
    const [p1, q1] = xy(sa), [p2, q2] = xy(sb);
    svg += `<line x1="${p1}" y1="${q1}" x2="${p2}" y2="${q2}" stroke="#333" stroke-width="${16 * z}" stroke-linecap="round"/><line x1="${p1}" y1="${q1}" x2="${p2}" y2="${q2}" stroke="#fff" stroke-width="${10 * z}" stroke-linecap="round"/>`;
  }
  for (const l of metroMain) l.stops.forEach((s, i) => {
    const [x, y] = xy(s), right = i % 2 === 0; // alternate label sides to reduce overlaps
    svg += `<g class="st" data-act="stop" data-id="${s[0]}"><circle cx="${x}" cy="${y}" r="${6 * z}" fill="#fff" stroke="${l.color}" stroke-width="3"/>
      <text x="${right ? x + 10 * z : x - 10 * z}" y="${y + 4}" text-anchor="${right ? 'start' : 'end'}" style="font-size:${Math.round(12 * z)}px">${esc(tr(s[1]))}</text></g>`;
  });
  $('#metroCanvas').innerHTML = svg + '</svg>' + `<div class="legend">${metroMain.map(l => `<div>${badge(l)} ${esc(tr(l.name))}</div>`).join('')}</div>`;
}

// ---------- Directions ----------
const dir = { from: null, to: null, mode: 'transit', result: null, error: null, rtab: 'all', sel: 0, field: null, q: '', geo: [] };
const MODES = { car: '🚗', transit: '🚌', walk: '🚶', bike: '🚲' };
function viewDirections() {
  return `<div class="od">
      <div class="od-pins"><i></i><b></b><i class="t"></i></div>
      <div class="od-box">
        <input data-od="from" autocomplete="off" value="${esc(dir.from?.label ?? '')}" placeholder="${t('from')}">
        <input data-od="to" autocomplete="off" value="${esc(dir.to?.label ?? '')}" placeholder="${t('to')}">
      </div>
      <div class="od-side"><button data-act="swap" title="${t('swap')}">⇅</button><button data-act="clearOd" title="${t('clear')}">✕</button></div>
    </div>
    <div class="modes">${Object.entries(MODES).map(([m, i]) => `<button class="${dir.mode === m ? 'on' : ''}" data-act="mode" data-v="${m}" title="${t('mode' + m[0].toUpperCase() + m.slice(1))}">${i}</button>`).join('')}</div>
    <ul class="list suggest" id="odSuggest" hidden></ul>
    <div id="dirOut">${dirResults()}</div>`;
}
viewDirections.tab = 'directions';
viewDirections.mount = () => drawDirections();

function odSuggest() {
  const box = $('#odSuggest');
  if (!box) return;
  if (!dir.field) { box.hidden = true; return; }
  results = [];
  const quick = [{ kind: 'me', icon: '◎', label: () => t('myLocation'), sub: () => '' }];
  for (const k of ['home', 'work']) { const m = store.get(k); if (m) quick.push({ kind: 'geo', icon: k === 'home' ? '🏠' : '💼', label: () => m.label, sub: () => t(k), ll: m.ll }); }
  const list = dir.q.trim() ? [...localSearch(dir.q, { kinds: ['place', 'stop'], max: 8 }), ...dir.geo] : quick;
  box.innerHTML = resultRows(list) || `<li class="muted">${t('nothingFound')} — Enter ↵</li>`;
  box.hidden = false;
}

function dirResults() {
  if (!dir.from || !dir.to) return `<p class="muted">${t('setBoth')}</p>`;
  if (dir.error) return `<p class="bad">${dir.error}</p>`;
  const r = dir.result;
  if (!r) return `<p class="muted">${t('searching')}</p>`;
  if (dir.mode !== 'transit') return r.map((route, i) => `<div class="route ${i === dir.sel ? 'on' : ''}" data-act="selTrip" data-v="${i}">
      <div class="route-h"><b>${dur(route.duration / 60)}</b><span>${fmtDist(route.distance)}</span><span>${t('arrive')} ${fmt(nowMin() + route.duration / 60)}</span>${route.cams ? `<span class="camct">${CAMERA_ICON} ${route.cams.length}</span>` : ''}</div>
      ${i === dir.sel && route.cams?.length ? `<p class="small">${t('camsOnRoute')}: ${route.cams.map(c => c[2] === 'speed' && c[3] ? `<b class="lim">${c[3]}</b>` : '').join(' ') || route.cams.length}</p>` : ''}
      ${i === dir.sel ? navBtn() : ''}
      ${i === dir.sel ? `<ol class="steps">${route.legs.flatMap(l => l.steps).map(stepHtml).join('')}</ol>` : ''}</div>`).join('');
  if (!r.length) return `<p class="bad">${t('noRoute')}</p>`;
  const count = k => r.filter(x => k === 'all' || x.kind === k).length;
  const tabs = [['all', 'routesAll'], ['bus', 'routesBus'], ['metro', 'routesSubway'], ['mixed', 'routesMixed']]
    .map(([k, label]) => `<button class="${dir.rtab === k ? 'on' : ''}" data-act="rtab" data-v="${k}">${t(label)} ${count(k)}</button>`).join('');
  const shown = r.map((trip, i) => ({ trip, i })).filter(({ trip }) => dir.rtab === 'all' || trip.kind === dir.rtab);
  return `<div class="rtabs">${tabs}</div>` + shown.map(({ trip, i }) => tripCard(trip, i)).join('')
    + `<p class="muted small"><span class="tag est">${t('intervalsEstimated')}</span> · ${t('fare')}: ${t('card')}</p>`;
}
const navBtn = () => `<button class="btn primary navgo" data-act="navStart">▶ ${t('startNav')}</button>`;
function tripCard(trip, i) {
  const sel = i === dir.sel;
  const part = l => l.kind === 'walk' ? l.dur : (l.wait || 0) + (l.dur || 0);
  const total = trip.legs.reduce((a, l) => a + part(l), 0) || 1;
  const bar = trip.legs.filter(l => l.kind !== 'walk' || l.m >= 30).map(l => l.kind === 'walk'
    ? `<div class="w" style="width:${part(l) / total * 100}%">${Math.round(l.dur)}</div>`
    : `<div style="width:${part(l) / total * 100}%;background:${l.line.color}">${esc(l.line.ref)}</div>`).join('');
  const tl = [];
  trip.legs.forEach((l, li) => {
    if (l.kind === 'walk') { if (l.m >= 30) tl.push(`<li class="walk"><i></i>🚶 ${t('walkShort')} ${fmtDist(l.m)} · ${Math.ceil(l.dur)} ${t('min')}</li>`); return; }
    if (l.noService) { tl.push(`<li style="--lc:${l.line.color}"><i></i>${badge(l.line)} <span class="bad">${t('noService')}</span></li>`); return; }
    tl.push(`<li style="--lc:${l.line.color}"><i></i><b>${esc(tr(l.stops[0][1]))}</b> ${badge(l.line)}${(l.alts || []).map(badge).join('')} <span class="arr">${inMin(l.start)}</span>
      <small>${t('towards').replace('{x}', esc(tr(l.headsign)))}${sel ? ` · ${t('next')}: ${l.upcoming.map(fmt).join(', ')} · ${l.stops.length - 1} ${t('stopsCount')} · ${Math.round(l.dur)} ${t('min')}` : ''}</small></li>`);
    const nx = trip.legs[li + 1], ex = l.line.type === 'metro' && nx?.kind === 'walk' && bestExit(l.stops.at(-1), nx.to);
    tl.push(`<li class="walk"><i style="border-color:${l.line.color}"></i>${esc(tr(l.stops.at(-1)[1]))} <small>${t('getOff')}</small>${ex ? ` <span class="exhint">${exitSign(ex.n)} ${t('useExit').replace('{n}', ex.n)} ${ex.arrow}</span>` : ''}</li>`);
  });
  tl.push(`<li><i style="border-color:#e53935"></i><b>${esc(dir.to.label)}</b> <small>${t('arrive')} ${fmt(trip.arrive)}</small></li>`);
  return `<div class="route ${sel ? 'on' : ''}" data-act="selTrip" data-v="${i}">
    <div class="route-h"><b>${dur(trip.total)}</b>
      <span>${t('walkShort')} ${Math.round(trip.walkMin)} ${t('min')}</span>
      <span>${trip.transfers ? `${t('transfers')} ${trip.transfers}` : t('noTransfer')}</span>
      ${trip.fare ? `<span>${money(trip.fare)}</span>` : ''}<span>${fmtDist(trip.distance)}</span></div>
    <div class="pbar">${bar}</div>
    ${sel ? navBtn() : ''}
    <ol class="tl">${tl.join('')}</ol></div>`;
}
const ARROW = { uturn: '↩️', 'sharp right': '↪️', right: '➡️', 'slight right': '↗️', straight: '⬆️', 'slight left': '↖️', left: '⬅️', 'sharp left': '↩️' };
function stepHtml(s) {
  const m = s.maneuver;
  const icon = m.type === 'depart' ? '🟢' : m.type === 'arrive' ? '🏁' : /roundabout|rotary/.test(m.type) ? '🔄' : ARROW[m.modifier] || '⬆️';
  const text = m.type === 'depart' ? `${t('depart')}: ${esc(s.name || t('unnamedRoad'))}` : m.type === 'arrive' ? t('arrived') : esc(s.name || s.ref || t('unnamedRoad'));
  return `<li><span>${icon}</span><span>${text}</span>${s.distance ? `<small>${fmtDist(s.distance)}</small>` : ''}</li>`;
}

async function computeDirections() {
  dir.result = null; dir.error = null; dir.sel = 0;
  if (!dir.from || !dir.to) return;
  const req = dir.req = Symbol();
  const [a, b] = [dir.from.ll, dir.to.ll];
  if (dir.mode === 'transit') {
    dir.result = planTrip(LINES, a, b, nowMin());
    if (dir.rtab !== 'all' && !dir.result.some(x => x.kind === dir.rtab)) dir.rtab = 'all';
  } else {
    rerenderDir();
    const profile = { car: 'car', walk: 'foot', bike: 'bike' }[dir.mode];
    try {
      const res = await fetch(`https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson&steps=true&alternatives=${dir.mode === 'car'}`);
      const j = await res.json();
      if (req !== dir.req) return;
      if (j.code !== 'Ok' || !j.routes?.length) dir.error = t('noRoute');
      else { dir.result = j.routes; if (dir.mode === 'car') for (const r of j.routes) r.cams = camerasAlong(r.geometry.coordinates.map(([x, y]) => [y, x])); }
    } catch { if (req === dir.req) dir.error = t('routeError'); }
  }
  rerenderDir();
}
function rerenderDir() { if (current?.view === viewDirections) { $('#dirOut').innerHTML = dirResults(); drawDirections(); } }
function drawDirections() {
  focus.clearLayers();
  const pts = [];
  const r = dir.result;
  if (r && dir.mode !== 'transit') {
    r.forEach((route, i) => {
      if (i === dir.sel) return;
      L.polyline(route.geometry.coordinates.map(([x, y]) => [y, x]), { color: '#90a4ae', weight: 5, opacity: .7 })
        .on('click', () => { dir.sel = i; rerenderDir(); }).addTo(focus);
    });
    const ll = r[dir.sel].geometry.coordinates.map(([x, y]) => [y, x]);
    L.polyline(ll, { color: '#fff', weight: 10 }).addTo(focus);
    L.polyline(ll, { color: dir.mode === 'car' ? '#1a73e8' : dir.mode === 'bike' ? '#2e7d32' : '#555', weight: 6, dashArray: dir.mode === 'walk' ? '2 8' : null }).addTo(focus);
    pts.push(...ll);
  } else if (r?.[dir.sel]) {
    for (const l of r[dir.sel].legs) {
      if (l.kind === 'walk') { L.polyline(l.path, { color: '#555', weight: 4, dashArray: '2 8' }).addTo(focus); pts.push(...l.path); continue; }
      if (!l.path) continue;
      L.polyline(l.path, { color: '#fff', weight: 11 }).addTo(focus);
      L.polyline(l.path, { color: l.line.color, weight: 7 }).addTo(focus);
      [l.stops[0], l.stops.at(-1)].forEach(s => stopDot(s, l.line.color, 6).addTo(focus));
      pts.push(...l.path);
    }
  }
  for (const [k, color] of [['from', '#1a73e8'], ['to', '#e53935']]) if (dir[k]) {
    L.circleMarker(dir[k].ll, { radius: 9, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).addTo(focus);
    pts.push(dir[k].ll);
  }
  if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), pad());
  else if (pts.length) flyTo(pts[0], 15);
}
function setEndpoint(k, ll, label) {
  dir[k] = { ll, label };
  dir.field = null; dir.q = ''; dir.geo = [];
  reroute();
}
// Clear the stale result before rendering, then fetch the new one.
function reroute() {
  dir.result = null; dir.error = null;
  go(viewDirections);
  computeDirections();
}

// ---------- My tab ----------
function viewMy() {
  const fav = favs().map(f => {
    if (f.kind === 'place' && PLACES.has(f.id)) return placeRow(PLACES.get(f.id));
    if (f.kind === 'stop' && STOPS.has(f.id)) return stopRow(STOPS.get(f.id));
    if (f.kind === 'line' && LINE.has(f.id)) { const l = LINE.get(f.id); return `<li data-act="line" data-id="${l.id}">${badge(l)}<div><b>${esc(lineTitle(l))}</b><small>${esc(lineRoute(l))}</small></div></li>`; }
    return '';
  }).join('');
  const all = store.get('bookings', []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return `<h3>${t('myPlaces')}</h3>${myPlaceRow('home')}${myPlaceRow('work')}
    <div class="sep"></div><h3>☆ ${t('favorites')}</h3><ul class="list">${fav || `<li class="muted">${t('noFavorites')}</li>`}</ul>
    <div class="sep"></div><h3>📅 ${t('bookings')}</h3>
    <ul class="list">${all.map(b => {
      const p = PLACES.get(b.placeId);
      return `<li class="${b.status}"><span class="ico">${p ? catIcon(p.cat) : '📅'}</span>
        <div data-act="place" data-id="${esc(b.placeId)}"><b>${esc(p ? placeName(p) : b.placeId)}</b>
        <small>${esc(b.date)} · ${esc(b.time)} · 👤${b.party} · ${esc(b.name)} ${esc(b.phone)}</small>
        ${b.status === 'cancelled' ? `<small class="bad">${t('cancelled')}</small>` : ''}</div>
        ${b.status === 'active' ? `<button class="btn small" data-act="cancelBooking" data-id="${esc(b.id)}">${t('cancel')}</button>` : ''}</li>`;
    }).join('') || `<li class="muted">${t('noBookings')}</li>`}</ul>
    <div class="sep"></div><h3>📥 ${t('offline')}</h3><p class="small">${t('offlineNote')}</p>
    <button class="btn block" data-act="saveArea">📥 ${t('saveArea')}</button>
    <p class="muted small">Transit & places © OpenStreetMap contributors (ODbL) · <span class="tag est">${t('intervalsEstimated')}</span></p>`;
}
viewMy.tab = 'my';
function setMyPlace(k, ll, label) {
  store.set(k, { ll, label });
  myPick = null; search.q = '';
  toast(t('saved'));
  go(viewMy);
}

// ---------- Map interactions ----------
function dropPin(ll, label = t('droppedPin')) {
  focus.clearLayers();
  flyTo(ll, Math.max(map.getZoom(), 15));
  L.marker(ll).addTo(focus).bindPopup(`<b>${esc(label)}</b><br>${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}<div class="row">
    <button class="btn small" data-act="dirFrom" data-lat="${ll[0]}" data-lon="${ll[1]}" data-label="${esc(label)}">${t('fromHere')}</button>
    <button class="btn small primary" data-act="dirTo" data-lat="${ll[0]}" data-lon="${ll[1]}" data-label="${esc(label)}">${t('directionsHere')}</button></div>`).openPopup();
}
map.on('click', e => {
  const ll = [e.latlng.lat, e.latlng.lng], label = `${ll[0].toFixed(4)}, ${ll[1].toFixed(4)}`;
  if (myPick) return setMyPlace(myPick, ll, label);
  if (dir.field && current?.view === viewDirections) return setEndpoint(dir.field, ll, label);
  dropPin(ll);
});

// ---------- Offline: save all of Tashkent's vector map (zoom 10–14; deeper zooms reuse z14 data) ----------
// The service worker keeps every tile fetched, so after this the map works with no internet. ~450 tiles, ~25 MB.
async function saveArea() {
  const btn = $('[data-act="saveArea"]'); if (btn) btn.disabled = true;
  try {
    const tpl = (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0], urls = [];
    const T = (lat, lon, z) => [Math.floor((lon + 180) / 360 * 2 ** z), Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z)];
    for (let z = 10; z <= 14; z++) {
      const [x0, y0] = T(41.45, 69.10, z), [x1, y1] = T(41.15, 69.45, z);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    }
    let done = 0;
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(u => fetch(u).then(r => r.ok && done++, () => {})));
      toast(`📥 ${Math.round(done / urls.length * 100)}%`);
    }
    toast(`${t('areaSaved')} (${done}/${urls.length})`);
  } catch { toast(t('routeError')); }
  if (btn) btn.disabled = false;
}

// ---------- Live location + Navigate mode ----------
// Blue dot follows you (watchPosition). Navigate: a banner with the current instruction, voice + vibration when you
// near a turn / your stop, speed-camera and speed-bump warnings for drivers. Metro has no GPS underground, so the
// "get off" alert also fires by the timetable, 1 min before the planned arrival.
// ponytail: no automatic re-routing when you go off the route; tap the route again to re-plan.
let me = null, meAcc = null, myLL = null, watchId = null;
const meIcon = h => L.divIcon({ className: 'me', iconSize: [22, 22], html: `<i></i>${h == null || isNaN(h) ? '' : `<b style="rotate:${h}deg"></b>`}` });
function onFix(p) {
  myLL = [p.coords.latitude, p.coords.longitude];
  if (!me) { meAcc = L.circle(myLL, { radius: p.coords.accuracy, color: '#1e88e5', weight: 1, fillOpacity: .1, interactive: false }).addTo(map); me = L.marker(myLL, { icon: meIcon(p.coords.heading), zIndexOffset: 3000, interactive: false }).addTo(map); }
  else { me.setLatLng(myLL).setIcon(meIcon(p.coords.heading)); meAcc.setLatLng(myLL).setRadius(p.coords.accuracy); }
  if (nav) navTick();
}
function watchMe() {
  if (watchId != null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(onFix, () => { toast(t('locError')); navigator.geolocation.clearWatch(watchId); watchId = null; }, { enableHighAccuracy: true, maximumAge: 2000 });
}
function locate() {
  if (!navigator.geolocation) { toast(t('locError')); return Promise.reject(); }
  watchMe();
  if (myLL) return Promise.resolve(myLL);
  return new Promise((ok, fail) => navigator.geolocation.getCurrentPosition(p => { onFix(p); ok(myLL); }, () => { toast(t('locError')); fail(); }, { enableHighAccuracy: true, timeout: 10000 }));
}

const TURN = { left: 'turnLeft', 'sharp left': 'turnLeft', 'slight left': 'slightLeft', right: 'turnRight', 'sharp right': 'turnRight', 'slight right': 'slightRight', uturn: 'uturn', straight: 'goStraight' };
const VOICE = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US', ko: 'ko-KR' };
function say(text) {
  navigator.vibrate?.([200, 100, 200]);
  toast(text);
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = VOICE[lang]; speechSynthesis.speak(u);
}
let nav = null; // { pts: [{ ll, icon, text, say, warn, adv, at? }], i, alerts: [{ ll, text, r, done }] }
function buildNav() {
  const r = dir.result?.[dir.sel], pts = [], alerts = [];
  if (!r) return null;
  if (dir.mode === 'transit') r.legs.forEach((l, li) => {
    const nx = r.legs[li + 1];
    if (l.kind === 'walk') {
      const tgt = nx?.line ? tr(nx.stops[0][1]) : dir.to.label;
      pts.push({ ll: l.to, icon: '🚶', text: `${t('walkTo')} ${tgt}`, say: nx?.line ? `${t('take')} ${nx.line.ref} → ${tr(nx.headsign)}` : t('arrived'), warn: 40, adv: 25 });
    } else if (l.line) {
      const end = l.stops.at(-1), ex = l.line.type === 'metro' && nx?.kind === 'walk' && bestExit(end, nx.to);
      const off = `${t('getOff')} ${tr(end[1])}` + (ex ? ` · ${t('useExit').replace('{n}', ex.n)} ${ex.arrow}` : '');
      pts.push({ ll: [end[2], end[3]], icon: l.line.type === 'metro' ? 'Ⓜ️' : '🚌', text: `${l.line.ref} → ${tr(l.headsign)} · ${off}`, say: `${t('nextStopOff')} ${tr(end[1])}`, warn: 450, adv: 80, at: l.start + l.dur - 1 });
    }
  });
  else {
    for (const s of r.legs.flatMap(l => l.steps)) {
      const m = s.maneuver; if (m.type === 'depart') continue;
      const arrive = m.type === 'arrive', name = s.name || s.ref || '';
      const what = arrive ? t('arrived') : /roundabout|rotary/.test(m.type) ? t('roundabout') : t(TURN[m.modifier] || 'goStraight');
      pts.push({ ll: [m.location[1], m.location[0]], icon: arrive ? '🏁' : /roundabout|rotary/.test(m.type) ? '🔄' : ARROW[m.modifier] || '⬆️',
        text: arrive ? t('arrived') : `${what}${name ? ' · ' + name : ''}`, say: `${what}${name && !arrive ? ', ' + name : ''}`,
        warn: dir.mode === 'car' ? 250 : 40, adv: dir.mode === 'car' ? 35 : 15 });
    }
    if (dir.mode === 'car') {
      const ll = r.geometry.coordinates.map(([x, y]) => [y, x]);
      for (const c of r.cams || []) alerts.push({ ll: [c[0], c[1]], r: 350, text: t('cam_' + c[2]) + (c[3] ? `, ${c[3]} ${t('kmh')}` : '') });
      for (const c of camerasAlong(ll, ['bump'])) alerts.push({ ll: [c[0], c[1]], r: 120, text: t('bump') });
    }
  }
  pts.push({ ll: dir.to.ll, icon: '🏁', text: dir.to.label, say: t('arrived'), warn: 60, adv: 30, last: true });
  return { pts, i: 0, alerts, said: -1 };
}
function navTick() {
  if (myLL) {
    flyTo(myLL, Math.max(map.getZoom(), dir.mode === "car" ? 16 : 17), true);
    for (const a of nav.alerts) if (!a.done && dist(myLL, a.ll) < a.r) { a.done = true; say(a.text); }
    // Reached a step (or skipped ahead past some, e.g. a GPS jump)? Continue after the furthest one reached.
    for (let j = nav.pts.length - 1; j >= nav.i; j--) if (dist(myLL, nav.pts[j].ll) < nav.pts[j].adv) {
      if (nav.pts[j].last) return stopNav(t('arrived'));
      nav.i = j + 1; break;
    }
  }
  const p = nav.pts[nav.i], d = myLL ? dist(myLL, p.ll) : Infinity, late = p.at != null && nowMin() >= p.at;
  if ((d < p.warn || late) && nav.said !== nav.i) { nav.said = nav.i; say(p.say); }
  renderNav(d);
}
function renderNav(d = Infinity) {
  const p = nav.pts[nav.i];
  $('#nav').innerHTML = `<span class="nv-i">${p.icon}</span><div><b>${esc(p.text)}</b><small>${isFinite(d) ? fmtDist(d) : t('waitingGps')} · ${nav.i + 1}/${nav.pts.length}</small></div><button data-act="navStop" aria-label="${t('stop')}">✕</button>`;
}
function startNav() {
  nav = buildNav(); if (!nav) return;
  $('#nav').hidden = false; document.body.classList.add('navigating');
  watchMe(); renderNav();
  // Every 5 s: ask for a fresh fix (some phones deliver watch updates slowly) and tick, so timetable-based metro alerts fire without GPS.
  nav.timer = setInterval(() => { if (!nav) return; navigator.geolocation?.getCurrentPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 3000, timeout: 4000 }); navTick(); }, 5000);
  if (myLL) navTick();
  say(nav.pts[0].text);
}
function stopNav(msg) {
  if (msg) say(msg);
  clearInterval(nav?.timer); nav = null;
  $('#nav').hidden = true; document.body.classList.remove('navigating');
}

// ---------- Event delegation ----------
const navStack = []; // where detail pages were opened from, for "Back"
const TABS = { search: viewSearch, directions: viewDirections, bus: viewBus, subway: viewSubway, my: viewMy };
const actions = {
  tab: d => { navStack.length = 0; go(TABS[d.tab]); },
  back: () => { const h = navStack.pop(); h ? go(h.view, ...h.args) : go(TABS[current.view.tabOf?.(...current.args) ?? current.view.tab]); },
  cat: d => { catFilter = d.v && d.v !== catFilter ? d.v : null; renderStickers(); if (catFilter && map.getZoom() > 15) map.setZoom(15); go(viewSearch); },
  place: d => go(viewPlace, d.id),
  stop: d => { $('#metroMap').hidden = true; go(viewStop, d.id); },
  line: d => go(viewLine, d.id),
  result: d => {
    const r = results[+d.i];
    if (current.view === viewDirections && dir.field) {
      const field = dir.field;
      if (r.kind === 'me') return locate().then(ll => setEndpoint(field, ll, t('myLocation')), () => {});
      return setEndpoint(field, r.ll, r.label());
    }
    pickResult(r);
  },
  dirTo: d => { map.closePopup(); setEndpoint('to', [+d.lat, +d.lon], d.label); },
  dirFrom: d => { map.closePopup(); setEndpoint('from', [+d.lat, +d.lon], d.label); },
  swap: () => { [dir.from, dir.to] = [dir.to, dir.from]; reroute(); },
  clearOd: () => { dir.from = dir.to = null; reroute(); },
  mode: d => { dir.mode = d.v; reroute(); },
  photo: (d, el) => el.closest('figure').classList.toggle('zoom'),
  delPhoto: d => { const all = store.get('photos', {}); all[d.id]?.splice(+d.i, 1); store.set('photos', all); rerender(); },
  exitGo: d => flyTo([+d.lat, +d.lon], 18),
  cams: () => { camUser = !camUser; syncCams(); renderChips(); if (camUser && map.getZoom() < 12) map.setZoom(13); toast(t('cameras') + (camUser ? ' ✓' : ' ✕')); },
  rtab: d => { dir.rtab = d.v; dir.sel = Math.max(0, dir.result.findIndex(x => d.v === 'all' || x.kind === d.v)); rerenderDir(); },
  selTrip: d => { dir.sel = +d.v; rerenderDir(); },
  navStart: () => startNav(),
  saveArea: () => saveArea(),
  navStop: () => stopNav(),
  slot: (d, el) => {
    document.querySelectorAll('.slot').forEach(b => b.classList.toggle('on', b === el));
    el.closest('form').elements.time.value = d.v;
  },
  cancelBooking: d => {
    store.set('bookings', store.get('bookings', []).map(b => b.id === d.id ? { ...b, status: 'cancelled' } : b));
    toast(t('cancelled')); go(viewMy);
  },
  fav: d => {
    const list = favs(), i = list.findIndex(f => f.kind === d.kind && f.id === d.id);
    i >= 0 ? list.splice(i, 1) : list.push({ kind: d.kind, id: d.id });
    store.set('favs', list); rerender();
  },
  setMy: d => { myPick = d.v; search.q = ''; go(viewSearch); toast(t('pickFor')); $('#q').focus(); },
  routeTo: d => {
    const m = store.get(d.v);
    dir.to = { ll: m.ll, label: m.label };
    locate().then(ll => { dir.from = { ll, label: t('myLocation') }; reroute(); }, () => { dir.from = null; reroute(); });
  },
  metroOpen: () => { $('#metroMap').hidden = false; renderMetroMap(); },
  metroClose: () => { $('#metroMap').hidden = true; },
  metroZoom: d => { metroZoom = Math.min(3, Math.max(.6, metroZoom * (d.v > 0 ? 1.3 : 1 / 1.3))); renderMetroMap(); },
  locate: () => locate().then(ll => flyTo(ll, 16), () => {}), // also starts the live blue dot
};
// ---------- Phone bottom sheet: fixed at 45% of the screen (user choice: no dragging) ----------
let sheetH = 0;
const measureSheet = () => { sheetH = isDesktop() ? 0 : $('#sheet').getBoundingClientRect().height; };
addEventListener('resize', measureSheet);
measureSheet();

const DETAIL = new Set(['place', 'stop', 'line', 'result']);
document.addEventListener('click', e => {
  // Leaflet's own map-click handler runs first, so a map click can still fill the focused From/To field.
  if (dir.field && !e.target.closest('.od, #odSuggest')) { dir.field = null; odSuggest(); }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  e.preventDefault();
  if (DETAIL.has(el.dataset.act) && current && current.view !== viewDirections) navStack.push(current);
  actions[el.dataset.act]?.(el.dataset, el);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'q') { search.q = el.value; search.geo = []; refreshBody(); }
  else if (el.id === 'busQ') { busSearch.q = el.value; refreshBody(); }
  else if (el.id === 'subQ') { subSearch.q = el.value; refreshBody(); }
  else if (el.dataset.od) { dir.field = el.dataset.od; dir.q = el.value; dir.geo = []; odSuggest(); }
});
document.addEventListener('focusin', e => { if (e.target.dataset?.od) { dir.field = e.target.dataset.od; dir.q = ''; dir.geo = []; odSuggest(); } });
document.addEventListener('keydown', async e => {
  if (e.key === 'Escape') { dir.field = null; myPick = null; odSuggest(); }
  if (e.key === 'Enter' && e.target.dataset?.od && dir.q.trim()) {
    e.preventDefault();
    try { dir.geo = await geocode(dir.q); } catch { dir.geo = []; }
    odSuggest();
  }
});
document.addEventListener('change', e => {
  if (e.target.dataset.photo && e.target.files[0]) addPhoto(e.target.dataset.photo, e.target.files[0]);
  if (e.target.name === 'date' && e.target.form?.dataset.form === 'book') renderSlots(PLACES.get(e.target.form.dataset.id));
});
document.addEventListener('submit', async e => {
  const f = e.target.dataset.form;
  if (!f) return;
  e.preventDefault();
  if (f === 'search' && search.q.trim()) { try { search.geo = await geocode(search.q); } catch { search.geo = []; } refreshBody(); }
  if (f === 'book') submitBooking(e.target);
  if (f === 'review') {
    const all = store.get('reviews', {});
    (all[e.target.dataset.id] ||= []).unshift({ stars: +e.target.elements.stars.value, text: e.target.elements.text.value.trim().slice(0, 500), date: today() });
    store.set('reviews', all);
    rerender();
  }
});

// ---------- i18n ----------
function applyLang() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $('#langBtn').innerHTML = FLAGS[lang].svg + '<span>▾</span>';
  $('#langMenu').innerHTML = Object.entries(FLAGS).map(([k, f]) => `<button data-lang="${k}" class="${k === lang ? 'on' : ''}" title="${f.name}" aria-label="${f.name}">${f.svg}</button>`).join('');
  buildLayerControl();
}
// Compact pill (current flag ▾) → tap → horizontal row of flags.
$('#langBtn').addEventListener('click', e => { e.stopPropagation(); $('#langMenu').hidden = !$('#langMenu').hidden; });
document.addEventListener('click', e => { if (!e.target.closest('#lang')) $('#langMenu').hidden = true; });
$('#langMenu').addEventListener('click', e => { const b = e.target.closest('[data-lang]'); if (!b) return; $('#langMenu').hidden = true; if (b.dataset.lang === lang) return; setLang(b.dataset.lang); applyLang(); tuneVector(); rerender(); if (!$('#metroMap').hidden) renderMetroMap(); });

setLang(lang);
applyLang();
renderStickers();
go(viewSearch);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

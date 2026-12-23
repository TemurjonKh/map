// Pulls real Tashkent transit routes + places from OpenStreetMap (Overpass API) into data/*.json.
// Run: node scripts/import-osm.js   (add --cached to reuse the last download)
// Data © OpenStreetMap contributors, ODbL — keep the attribution in the app.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { names } from './names.js';

const BBOX = '41.15,69.10,41.45,69.45';
const CACHE = new URL('./.cache/', import.meta.url);
const OUT = new URL('../data/', import.meta.url);

const TRANSIT_Q = `[out:json][timeout:180];rel["route"~"^(bus|subway|tram)$"](${BBOX})->.r;.r out geom;node(r.r);out;`;
// Marshrutkas: OSM maps them as share_taxi/minibus routes (often sparse — whatever volunteers added).
const MINIBUS_Q = `[out:json][timeout:180];rel["route"~"^(share_taxi|minibus)$"](${BBOX})->.r;.r out geom;node(r.r);out;`;
// Speed bumps/humps for drivers.
const BUMPS_Q = `[out:json][timeout:120];node["traffic_calming"~"^(bump|hump|table|cushion|yes)$"](${BBOX});out body;`;
const STOPS_Q = `[out:json][timeout:120];(node["highway"="bus_stop"](${BBOX});node["public_transport"="platform"](${BBOX}););out;`;
const PLACES_Q =`[out:json][timeout:180];(
nwr["amenity"~"^(restaurant|cafe|fast_food|dentist|clinic|hospital|pharmacy|theatre|cinema|marketplace)$"]["name"](${BBOX});
nwr["shop"~"^(hairdresser|beauty|mall)$"]["name"](${BBOX});
nwr["tourism"~"^(attraction|museum|theme_park|zoo)$"]["name"](${BBOX});
nwr["leisure"="park"]["name"](${BBOX});
nwr["historic"~"^(monument|memorial)$"]["name"](${BBOX});
nwr["tourism"~"^(hotel|hostel|guest_house)$"]["name"](${BBOX});
nwr["shop"~"^(convenience|supermarket)$"]["name"](${BBOX});
nwr["office"~"^(company|it|government|ngo|telecommunication|financial|insurance|diplomatic|association)$"]["name"](${BBOX});
nwr["amenity"~"^(school|university|college|kindergarten)$"]["name"](${BBOX});
nwr["amenity"~"^(parking|fuel|charging_station|bank|atm|toilets)$"]["access"!~"^(private|no)$"](${BBOX}););out center tags;`;

// Speed cameras + traffic/CCTV cameras for drivers.
const EXITS_Q = `[out:json][timeout:120];node["railway"="subway_entrance"](${BBOX});out body;`;
const CAMERA_Q = `[out:json][timeout:120];(node["highway"="speed_camera"](${BBOX});node["man_made"="surveillance"](${BBOX}););out body;`;

async function overpass(name, q) {
  const file = new URL(name + '.json', CACHE);
  if (process.argv.includes('--cached')) try { return JSON.parse(await readFile(file)); } catch {} // not cached yet → download
  // Public Overpass servers take turns; each retry goes to the next one, with exponential backoff when all are busy.
  const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  for (let wait = 5, n = 0; ; wait *= 2, n++) {
    try {
      const res = await fetch(SERVERS[n % SERVERS.length], {
        method: 'POST', headers: { 'User-Agent': 'tashkent-map-dev/0.1' }, body: new URLSearchParams({ data: q }),
      });
      const text = await res.text();
      if (res.ok && text.startsWith('{')) {
        await mkdir(CACHE, { recursive: true });
        await writeFile(file, text);
        return JSON.parse(text);
      }
      console.log(`${name}: HTTP ${res.status} from ${new URL(SERVERS[n % SERVERS.length]).host}, retrying in ${wait}s`);
    } catch (e) { console.log(`${name}: ${e.message}, retrying in ${wait}s`); }
    if (wait > 300) throw new Error('Overpass unavailable');
    await new Promise(r => setTimeout(r, wait * 1000));
  }
}

const r5 = x => Math.round(x * 1e5) / 1e5;
const dist = (a, b) => {
  const R = 6371000, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2));
};

// ---------- Transit ----------
const METRO_COLORS = { red: '#e53935', blue: '#1e88e5', green: '#43a047' };
const PALETTE = ['#8e24aa', '#f4511e', '#00897b', '#6d4c41', '#3949ab', '#c0ca33', '#d81b60', '#546e7a', '#00acc1', '#7cb342', '#fb8c00', '#5e35b1'];
const SPEED_KMH = { metro: 45, bus: 18, tram: 14, minibus: 22 };
const DWELL_MIN = { metro: 0.4, bus: 0.5, tram: 0.5, minibus: 0.3 };
// OSM metro relation names are inconsistent, so lines are named by ref.
const METRO_NAMES = {
  1: { uz: 'Chilonzor liniyasi', ru: 'Чиланзарская линия', en: 'Chilonzor Line' },
  2: { uz: "O'zbekiston liniyasi", ru: 'Узбекистанская линия', en: "O'zbekiston Line" },
  3: { uz: 'Yunusobod liniyasi', ru: 'Юнусабадская линия', en: 'Yunusobod Line' },
  4: { uz: 'Halqa liniyasi', ru: 'Кольцевая линия', en: 'Circle Line' },
};

// Joins OSM way pieces (in route order, each possibly reversed) into one continuous polyline.
function chain(ways) {
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  let path = ways[0].slice();
  if (ways[1] && (same(path[0], ways[1][0]) || same(path[0], ways[1].at(-1)))) path.reverse();
  for (const w of ways.slice(1)) {
    const end = path.at(-1);
    const fwd = dist(end, w[0]) <= dist(end, w.at(-1)) ? w : w.slice().reverse();
    path.push(...(same(end, fwd[0]) ? fwd.slice(1) : fwd));
  }
  return path;
}
// For each stop (in order), the index of the nearest path point at or after the previous stop's index.
function snapStops(path, pts) {
  let from = 0;
  return pts.map(p => {
    let best = from, bd = Infinity;
    for (let i = from; i < path.length; i++) { const d = dist(p, path[i]); if (d < bd) { bd = d; best = i; } }
    return (from = best);
  });
}

// OSM stop_positions sit on the road centreline, where nobody can stand. Move each on-road bus/tram stop
// to its kerbside platform: the nearest platform/bus_stop node within 40 m on the right of travel
// (right-hand traffic). None mapped → shift 10 m right. Route snapping (si) is already done, so it's unaffected.
function placeAtKerb(stops, lines, nodeList) {
  const key = (a, b) => `${r5(a)},${r5(b)}`;
  const onRoad = new Set();
  for (const l of lines) if (l.type !== 'metro') for (const p of l.path) onRoad.add(key(p[0], p[1]));
  const kerb = nodeList.filter(n => n.tags && (n.tags.highway === 'bus_stop' || n.tags.public_transport === 'platform')
    && !n.tags.railway && !onRoad.has(key(n.lat, n.lon)));
  const done = new Set();
  for (const l of lines) {
    if (l.type === 'metro') continue;
    l.stops.forEach((id, j) => {
      const s = stops[id];
      if (done.has(id) || !onRoad.has(key(s.lat, s.lon))) return;
      done.add(id);
      const i = l.si[j];
      const p0 = i < l.path.length - 1 ? l.path[i] : l.path[i - 1], p1 = i < l.path.length - 1 ? l.path[i + 1] : l.path[i];
      const k = Math.cos(s.lat * Math.PI / 180), M = 111320;
      const dx = (p1[1] - p0[1]) * k * M, dy = (p1[0] - p0[0]) * M, len = Math.hypot(dx, dy) || 1;
      const rx = dy / len, ry = -dx / len; // unit normal pointing right of travel
      let best = null, bd = 40;
      for (const n of kerb) {
        const ex = (n.lon - s.lon) * k * M, ey = (n.lat - s.lat) * M, d = Math.hypot(ex, ey);
        if (d < bd && ex * rx + ey * ry > 2) { bd = d; best = n; }
      }
      if (best) { s.lat = r5(best.lat); s.lon = r5(best.lon); }
      else { s.lat = r5(s.lat + ry * 10 / M); s.lon = r5(s.lon + rx * 10 / (M * k)); }
    });
  }
}

function buildTransit(raw, extra = []) {
  const nodes = new Map(raw.elements.filter(e => e.type === 'node').map(n => [n.id, n]));
  const named = [...nodes.values()].filter(n => n.tags?.name);
  const stopName = n => {
    if (n.tags?.name) return names(n.tags);
    let best = null, bd = 80; // unnamed stop_position → borrow name of a platform within 80 m
    for (const m of named) { const d = dist([n.lat, n.lon], [m.lat, m.lon]); if (d < bd) { bd = d; best = m; } }
    return best && names(best.tags);
  };
  const stops = {}, lines = [];
  for (const rel of raw.elements.filter(e => e.type === 'relation')) {
    const t = rel.tags, type = { subway: 'metro', share_taxi: 'minibus' }[t.route] || t.route;
    const nodeMembers = rel.members.filter(m => m.type === 'node' && nodes.has(m.ref));
    let picked = nodeMembers.filter(m => m.role.startsWith('stop'));
    if (picked.length < 2) picked = nodeMembers.filter(m => m.role === 'platform');
    const seq = [];
    for (const m of picked) {
      const n = nodes.get(m.ref), nm = stopName(n);
      if (!nm) continue;
      const id = 'n' + n.id;
      stops[id] ??= { name: nm, lat: r5(n.lat), lon: r5(n.lon) };
      if (seq.at(-1) !== id) seq.push(id);
    }
    if (seq.length < 2) continue;
    const ways = rel.members.filter(m => m.type === 'way' && m.role === '' && m.geometry).map(m => m.geometry.map(p => [r5(p.lat), r5(p.lon)]));
    const path = chain(ways.length ? ways : [seq.map(id => [stops[id].lat, stops[id].lon])]);
    const [first, last] = (t.opening_hours || '').match(/^(\d{1,2}:\d\d)-(\d{1,2}:\d\d)$/)?.slice(1) ?? [];
    const pad = s => s && s.padStart(5, '0');
    const ref = t.ref || '?';
    lines.push({
      id: 'r' + rel.id, type, ref,
      color: type === 'metro' ? (METRO_COLORS[t.colour] || t.colour || '#9933ff')
        : PALETTE[[...ref].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % PALETTE.length],
      name: type === 'metro' ? (METRO_NAMES[ref] || names(t)) : null,
      from: names({ name: t.from, 'name:ru': t['from:ru'] }), to: names({ name: t.to, 'name:ru': t['to:ru'] }),
      first: pad(first) || null, last: pad(last) || null, // null → app fills the estimated default
      duration: +t.duration || null,
      operator: t.operator || null,
      stops: seq, path, si: snapStops(path, seq.map(id => [stops[id].lat, stops[id].lon])),
    });
  }
  // Segment minutes: proportional to distance, scaled to the route's real trip duration when OSM has it.
  for (const l of lines) {
    const d = l.stops.slice(1).map((s, i) => dist([stops[l.stops[i]].lat, stops[l.stops[i]].lon], [stops[s].lat, stops[s].lon]));
    const total = d.reduce((a, b) => a + b, 0);
    const mins = l.duration || (total / 1000) / SPEED_KMH[l.type] * 60 + d.length * DWELL_MIN[l.type];
    l.seg = d.map(x => Math.max(0.5, Math.round(x / total * mins * 10) / 10));
    delete l.duration;
  }
  placeAtKerb(stops, lines, [...nodes.values(), ...extra]);
  const order = { metro: 0, tram: 1, bus: 2, minibus: 3 };
  lines.sort((a, b) => order[a.type] - order[b.type] || (parseInt(a.ref) || 999) - (parseInt(b.ref) || 999) || a.ref.localeCompare(b.ref));
  return { stops, lines };
}

// ---------- Places ----------
const CAT = {
  restaurant: 'food', fast_food: 'food', cafe: 'cafe', hairdresser: 'beauty', beauty: 'beauty',
  dentist: 'health', clinic: 'health', hospital: 'health', pharmacy: 'pharmacy',
  parking: 'parking', fuel: 'fuel', charging_station: 'ev', bank: 'bank', atm: 'bank', toilets: 'toilets',
  hotel: 'hotel', hostel: 'hotel', guest_house: 'hotel', convenience: 'mart', supermarket: 'mart',
  museum: 'sight', attraction: 'sight', monument: 'sight', memorial: 'sight',
  company: 'office', it: 'office', government: 'office', ngo: 'office', telecommunication: 'office', financial: 'office',
  insurance: 'office', diplomatic: 'office', association: 'office',
  school: 'edu', university: 'edu', college: 'edu', kindergarten: 'edu',
  mall: 'shop', marketplace: 'shop', park: 'park', zoo: 'park', theme_park: 'park', theatre: 'fun', cinema: 'fun',
};
function buildPlaces(raw) {
  const out = [];
  for (const e of raw.elements) {
    const t = e.tags, kind = t.amenity || t.office || t.shop || t.tourism || t.leisure || t.historic, cat = CAT[kind];
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!cat || lat == null) continue;
    const label = t.name || t.brand || t.operator; // parking/ATMs are often unnamed → app shows the category name
    const p = { id: 'o' + e.type[0] + e.id, cat, kind, lat: r5(lat), lon: r5(lon) };
    if (label) p.name = t.name ? names(t) : label;
    const st = t['addr:street'], hn = t['addr:housenumber'] ? ', ' + t['addr:housenumber'] : '';
    if (st) { const n = names({ name: st }); p.addr = { uz: n.uz + hn, ru: n.ru + hn, en: n.en + hn }; }
    const opt = { oh: t.opening_hours, phone: t.phone || t['contact:phone'], web: t.website || t['contact:website'],
      ig: t['contact:instagram'], cuisine: t.cuisine?.replace(/_/g, ' ').replace(/;/g, ', '),
      brand: t.name && t.brand !== t.name ? t.brand : undefined,
      fee: t.fee, cap: t.capacity, ptype: t.parking, stars: t.stars,
      fuels: Object.keys(t).filter(k => k.startsWith('fuel:') && t[k] === 'yes').map(k => k.slice(5).replace(/_/g, ' ')).join(', '),
      sockets: Object.keys(t).filter(k => k.startsWith('socket:') && !k.includes(':output')).map(k => k.slice(7)).join(', '),
      cash: t.cash_in === 'yes' ? 'in' : undefined };
    for (const k in opt) if (opt[k]) p[k] = opt[k];
    const img = commonsFile(t);
    if (img) p.img = img; else if (t.wikidata) p._wd = t.wikidata;
    out.push(p);
  }
  return out;
}

// Photos: only freely licensed Wikimedia Commons files (other image URLs may be copyrighted).
function commonsFile(t) {
  if (t.wikimedia_commons?.startsWith('File:')) return t.wikimedia_commons.slice(5);
  const m = t.image?.match(/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?\w\/\w\w\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}
async function wikidataImages(ids) { // Wikidata P18 "image" → Commons file name
  const file = new URL('wikidata.json', CACHE);
  if (process.argv.includes('--cached')) try { return JSON.parse(await readFile(file)); } catch {}
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const url = 'https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids=' + ids.slice(i, i + 50).join('|');
    const j = await (await fetch(url, { headers: { 'User-Agent': 'tashkent-map-dev/0.1' } })).json();
    for (const [id, e] of Object.entries(j.entities || {})) { const v = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value; if (v) out[id] = v; }
  }
  await writeFile(file, JSON.stringify(out));
  return out;
}
function buildCameras(raw) {
  return raw.elements.map(e => {
    const t = e.tags, st = t['surveillance:type'] || '', zone = t.surveillance || '';
    const kind = t.highway === 'speed_camera' || zone === 'maxspeed' ? 'speed'
      : zone === 'red_light' ? 'redlight' : st === 'ALPR' || zone === 'traffic' ? 'traffic' : 'cctv';
    const c = [r5(e.lat), r5(e.lon), kind];
    if (t.maxspeed) c.push(parseInt(t.maxspeed) || null);
    return c;
  });
}

const rawT = await overpass('transit', TRANSIT_Q), rawM = await overpass('minibus', MINIBUS_Q);
const transit = buildTransit({ elements: [...rawT.elements, ...rawM.elements] }, (await overpass('busstops', STOPS_Q)).elements);
const places = buildPlaces(await overpass('places', PLACES_Q));
const wd = await wikidataImages([...new Set(places.filter(p => p._wd).map(p => p._wd))]);
for (const p of places) { if (p._wd && wd[p._wd]) p.img = wd[p._wd]; delete p._wd; }
const cameras = buildCameras(await overpass('cameras', CAMERA_Q));
const bumps = (await overpass('bumps', BUMPS_Q)).elements.map(n => [r5(n.lat), r5(n.lon), 'bump']);
cameras.push(...bumps);
await writeFile(new URL('cameras.json', OUT), JSON.stringify(cameras));
// Metro exits: [lat, lon, ref|null]. The app links each to the nearest station.
const exits = (await overpass('exits', EXITS_Q)).elements.map(n => [r5(n.lat), r5(n.lon), n.tags.ref || null]);
await writeFile(new URL('exits.json', OUT), JSON.stringify(exits));
await writeFile(new URL('transit.json', OUT), JSON.stringify(transit));
await writeFile(new URL('places.json', OUT), JSON.stringify(places));
console.log(`transit: ${transit.lines.length} lines, ${Object.keys(transit.stops).length} stops · places: ${places.length} (${places.filter(p => p.img).length} with photo) · cameras: ${cameras.length} · metro exits: ${exits.length} · marshrutka lines: ${transit.lines.filter(l => l.type === 'minibus').length} · speed bumps: ${bumps.length}`);

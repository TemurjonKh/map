// Pure schedule + transit routing logic (no DOM) — runs in browser and in node for tests.
const WALK_M_PER_MIN = 75;       // ~4.5 km/h
const WALK_DETOUR = 1.3;         // streets aren't straight lines
const BOARD_PENALTY = 2;         // every boarding: getting to the platform, paying
const TRANSFER_PENALTY = 5;      // each extra boarding: the hassle and risk of a missed connection, so one longer ride wins
const MAX_ACCESS_WALK_M = 1200;
const MAX_TRANSFER_WALK_M = 400;

// ESTIMATES — OSM has no frequencies. Sources (2026): city requires evening bus gaps ≤15–20 min; metro "every few minutes".
// [fromHour, toHour, minutes]
export const HEADWAYS = {
  metro: [[7, 10, 3], [17, 20, 3], [5, 7, 6], [10, 17, 5], [20, 24, 7]],
  bus: [[7, 10, 10], [17, 20, 10], [5, 7, 15], [10, 17, 12], [20, 24, 18]],
  tram: [[7, 10, 12], [17, 20, 12], [5, 7, 20], [10, 17, 15], [20, 24, 20]],
  minibus: [[7, 10, 6], [17, 20, 6], [5, 7, 10], [10, 17, 8], [20, 24, 12]], // marshrutkas leave when full: frequent, irregular
};
// Metro 05:00–24:00 per 2026 guides; bus/tram default only when the OSM route has no opening_hours.
export const DEFAULT_HOURS = { metro: ['05:00', '24:00'], bus: ['06:00', '22:30'], tram: ['06:00', '22:00'], minibus: ['06:30', '22:00'] };
// Fares from 1 Oct 2026: card/ATTO/app 2 500, paper QR 3 000 so'm.
// ponytail: ATTO bus→metro transfer discount (4 000 total within 60 min) not modelled.
// ponytail: marshrutka fare is cash and set by operators; 4 000 so'm is an estimate.
export const FARE = { card: 2500, qr: 3000, minibus: 4000 };

export const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const fmt = min => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

export function dist(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const walkMin = m => (m * WALK_DETOUR) / WALK_M_PER_MIN;
const coord = stop => [stop[2], stop[3]];

// Turns data/transit.json into line objects with stop tuples [id, name{uz,ru,en}, lat, lon].
export function loadTransit({ stops, lines }) {
  return lines.map(l => {
    const [df, dl] = DEFAULT_HOURS[l.type];
    return {
      ...l,
      first: l.first || df, last: l.last || dl, hoursReal: !!l.first,
      headways: HEADWAYS[l.type], fare: l.type === 'minibus' ? FARE.minibus : FARE.card,
      stops: l.stops.map(id => [id, stops[id].name, stops[id].lat, stops[id].lon]),
    };
  });
}

export function headwayAt(line, minuteOfDay) {
  const h = Math.floor(minuteOfDay / 60) % 24;
  const row = line.headways.find(([a, b]) => h >= a && h < b);
  return row ? row[2] : line.headways[line.headways.length - 1][2];
}

// Cumulative minutes from the first stop to each stop.
export function offsets(line) {
  if (line._off) return line._off;
  const off = [0];
  line.seg.forEach((s, i) => off.push(off[i] + s));
  return (line._off = off);
}

// Departure minutes from the first stop, first..last, stepping by time-of-day headway.
export function departures(line) {
  if (line._dep) return line._dep;
  const dep = [];
  let last = toMin(line.last);
  const first = toMin(line.first);
  if (last <= first) last += 1440; // runs past midnight
  for (let t = first; t <= last; t += headwayAt(line, t)) dep.push(t);
  return (line._dep = dep);
}

// Next n arrival times (minutes of day, may exceed 1440 after midnight) at stop idx.
export function nextArrivals(line, idx, nowMin, n = 3) {
  const o = offsets(line)[idx], out = [];
  for (const d of departures(line)) {
    const t = d + o;
    if (t >= nowMin) { out.push(t); if (out.length === n) break; }
  }
  return out;
}

// ---------- Trip planner ----------
class Heap {
  a = [];
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], end = a.pop();
    if (a.length) { a[0] = end; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r;
      if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

// Static graph: stop nodes 's:id', ride nodes 'r:line:idx'. Lines are one-way (OSM has a relation per direction).
const graphs = new WeakMap();
function baseGraph(lines) {
  if (graphs.has(lines)) return graphs.get(lines);
  const adj = new Map(), stops = new Map();
  const add = (a, e) => { let l = adj.get(a); if (!l) adj.set(a, l = []); l.push(e); };
  for (const line of lines) {
    const off = offsets(line);
    line.stops.forEach((s, i) => {
      stops.set(s[0], s);
      const r = `r:${line.id}:${i}`;
      if (i < line.stops.length - 1) add('s:' + s[0], { to: r, kind: 'board', line, idx: i });
      if (i > 0) {
        add(r, { to: 's:' + s[0], cost: 0, kind: 'alight' });
        add(`r:${line.id}:${i - 1}`, { to: r, cost: off[i] - off[i - 1], kind: 'ride', idx: i });
      }
    });
  }
  // Transfer walks between nearby stops, via a ~450 m grid so this stays O(n).
  const cell = s => `${Math.floor(s[2] / 0.004)},${Math.floor(s[3] / 0.005)}`;
  const grid = new Map();
  for (const s of stops.values()) { const k = cell(s); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  for (const a of stops.values()) {
    const [gy, gx] = cell(a).split(',').map(Number);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const b of grid.get(`${gy + dy},${gx + dx}`) || []) {
      if (a === b) continue;
      const m = dist(coord(a), coord(b));
      if (m <= MAX_TRANSFER_WALK_M) add('s:' + a[0], { to: 's:' + b[0], cost: walkMin(m), kind: 'walk', a: coord(a), b: coord(b), m });
    }
  }
  const g = { adj, stops: [...stops.values()] };
  graphs.set(lines, g);
  return g;
}

// State = node#k, k = boardings so far (≤ maxK), so a limit on transfers yields its own best route.
function search(lines, from, to, nowMin, allow, maxK = 4) {
  const { adj, stops } = baseGraph(lines);
  const extra = new Map([['O', []]]);
  const md = dist(from, to);
  extra.get('O').push({ to: 'D', cost: walkMin(md), kind: 'walk', a: from, b: to, m: md });
  for (const s of stops) {
    const m1 = dist(from, coord(s)), m2 = dist(coord(s), to);
    if (m1 <= MAX_ACCESS_WALK_M) extra.get('O').push({ to: 's:' + s[0], cost: walkMin(m1), kind: 'walk', a: from, b: coord(s), m: m1 });
    if (m2 <= MAX_ACCESS_WALK_M) extra.set('s:' + s[0], [{ to: 'D', cost: walkMin(m2), kind: 'walk', a: coord(s), b: to, m: m2 }]);
  }
  const d = new Map([['O#0', 0]]), prev = new Map(), heap = new Heap();
  heap.push([0, 'O#0', 'O', 0]);
  let goal = null;
  while (heap.size) {
    const [du, key, u, k] = heap.pop();
    if (du > d.get(key)) continue;
    if (u === 'D') { goal = key; break; }
    for (const list of [adj.get(u), extra.get(u)]) for (const e of list || []) {
      let cost = e.cost, nk = k;
      if (e.kind === 'board') {
        if (k >= maxK || !allow(e.line)) continue;
        nk = k + 1;
        cost = headwayAt(e.line, nowMin + du) / 2 + BOARD_PENALTY + (k ? TRANSFER_PENALTY : 0);
      }
      const nd = du + cost, nkey = e.to + '#' + nk;
      if (nd < (d.get(nkey) ?? Infinity)) { d.set(nkey, nd); prev.set(nkey, { from: key, e }); heap.push([nd, nkey, e.to, nk]); }
    }
  }
  if (!goal) return null;
  const path = [];
  for (let k = goal; prev.has(k); k = prev.get(k).from) path.unshift(prev.get(k).e);
  return path;
}

// Turns a graph path into legs and simulates real waits against the timetable.
function toLegs(path, nowMin) {
  const legs = [];
  for (const e of path) {
    const last = legs[legs.length - 1];
    if (e.kind === 'walk') {
      if (last?.kind === 'walk') { last.to = e.b; last.m += e.m; last.path.push(e.b); }
      else legs.push({ kind: 'walk', from: e.a, to: e.b, m: e.m, path: [e.a, e.b] });
    } else if (e.kind === 'board') legs.push({ kind: 'ride', line: e.line, fromIdx: e.idx, toIdx: e.idx });
    else if (e.kind === 'ride') last.toIdx = e.idx;
  }
  let t = nowMin, ok = true;
  for (const leg of legs) {
    if (leg.kind === 'walk') { leg.dur = walkMin(leg.m); leg.start = t; t += leg.dur; leg.end = t; continue; }
    const { line, fromIdx, toIdx } = leg, off = offsets(line);
    const next = nextArrivals(line, fromIdx, t, 3);
    leg.stops = line.stops.slice(fromIdx, toIdx + 1);
    leg.path = legPath(line, fromIdx, toIdx);
    leg.headsign = line.stops.at(-1)[1];
    if (!next.length) { ok = false; leg.noService = true; leg.start = leg.end = t; continue; }
    leg.wait = next[0] - t; leg.upcoming = next; leg.start = next[0];
    leg.dur = off[toIdx] - off[fromIdx];
    t = leg.end = leg.start + leg.dur;
  }
  return { legs, depart: nowMin, arrive: t, total: t - nowMin, ok };
}

// ponytail: fare = each bus ride + one metro fare per metro group (metro↔metro transfers inside the gates are free).
export function fareOf(trip) {
  let fare = 0, inMetro = false;
  for (const l of trip.legs) {
    if (l.kind !== 'ride') continue;
    if (l.line.type === 'metro') { if (!inMetro) fare += l.line.fare; inMetro = true; }
    else { fare += l.line.fare; inMetro = false; }
  }
  return fare;
}

// Road-following geometry of a ride between stop indexes a..b.
export const legPath = (line, a, b) => line.path ? line.path.slice(line.si[a], line.si[b] + 1) : line.stops.slice(a, b + 1).map(coord);

// Trip kind for the Bus / Subway / Bus+Subway filters.
export const tripKind = trip => {
  const types = new Set(trip.legs.filter(l => l.kind === 'ride').map(l => l.line.type === 'metro' ? 'metro' : 'bus'));
  return types.size === 0 ? 'walk' : types.size === 2 ? 'mixed' : [...types][0];
};

// Several distinct options: best overall, metro-only, bus-only, then alternatives that ban one line of each
// earlier result (a cheap k-shortest-paths). Drops options much slower than the best.
export function planTrip(lines, from, to, nowMin, max = 8) {
  const seen = new Set(), out = [];
  const tryAllow = (allow, maxK) => {
    const path = search(lines, from, to, nowMin, allow, maxK);
    if (!path) return null;
    const trip = toLegs(path, nowMin);
    const sig = trip.legs.map(l => l.kind === 'ride' ? l.line.type + l.line.ref : 'w').join('-');
    if (seen.has(sig)) return null;
    seen.add(sig);
    const rides = trip.legs.filter(l => l.kind === 'ride' && !l.noService);
    trip.fare = fareOf(trip);
    trip.walkMin = trip.legs.filter(l => l.kind === 'walk').reduce((a, l) => a + l.dur, 0);
    trip.transfers = Math.max(0, rides.length - 1);
    trip.distance = trip.legs.reduce((a, l) => a + (l.kind === 'walk' ? l.m : pathLen(legPath(l.line, l.fromIdx, l.toIdx))), 0);
    trip.kind = tripKind(trip);
    out.push(trip);
    return trip;
  };
  const any = () => true, metro = l => l.type === 'metro', bus = l => l.type !== 'metro';
  // Best overall, then the best with at most 1 and 2 boardings (direct bus, one transfer), metro-only, bus-only.
  const base = [tryAllow(any), tryAllow(any, 1), tryAllow(any, 2), tryAllow(metro), tryAllow(bus), tryAllow(bus, 1)].filter(Boolean);
  for (const t of base.slice()) for (const leg of t.legs) {
    if (out.length >= max + 4) break;
    if (leg.kind !== 'ride') continue;
    const banned = leg.line.type + leg.line.ref;
    const alt = tryAllow(l => l.type + l.ref !== banned);
    if (alt) base.push(alt);
  }
  // Rank like Kakao/Naver: minutes, plus a few minutes of hassle per transfer — a direct bus 5 min slower wins.
  out.forEach(t => { t.score = t.total + TRANSFER_PENALTY * t.transfers; });
  out.sort((a, b) => (b.ok - a.ok) || a.score - b.score);
  // Trips riding between the same stops on different route numbers (bus 44 / 46) become one option listing both.
  const merged = new Map();
  for (const trip of out) {
    const rides = trip.legs.filter(l => l.kind === 'ride');
    const key = rides.map(l => `${l.stops[0][1].uz}>${l.stops.at(-1)[1].uz}`).join('|') || 'walk';
    const first = merged.get(key);
    if (!first) { merged.set(key, trip); continue; }
    first.legs.filter(l => l.kind === 'ride').forEach((l, i) => {
      l.alts ??= [];
      const alt = rides[i].line;
      if (alt.ref !== l.line.ref && !l.alts.some(a => a.ref === alt.ref)) l.alts.push(alt);
    });
  }
  const list = [...merged.values()];
  const best = Math.min(...list.filter(t => t.ok).map(t => t.total));
  // Drop slow options and ones another option beats on both time and transfers.
  const dominated = t => list.some(o => o !== t && o.ok && o.total < t.total - 2 && o.transfers < t.transfers);
  return list.filter(t => !t.ok || (t.total <= best * 1.6 + 10 && !dominated(t))).slice(0, max);
}
const pathLen = pts => pts.slice(1).reduce((a, p, i) => a + dist(pts[i], p), 0);

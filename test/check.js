// Run: node test/check.js
import assert from 'node:assert';
import transitJson from '../data/transit.json' with { type: 'json' };
import places from '../data/places.json' with { type: 'json' };
import { toMin, fmt, nextArrivals, departures, planTrip, headwayAt, loadTransit } from '../js/transit.js';
import { parseHours, isOpenAt } from '../js/hours.js';
import { toEn, names } from '../scripts/names.js';

const lines = loadTransit(transitJson);
const metro = lines.filter(l => l.type === 'metro');

assert.equal(fmt(toMin('05:07')), '05:07');
assert.equal(fmt(1500), '01:00');
assert.equal(new Set(metro.map(l => l.ref)).size, 4, 'all 4 metro lines');
assert.ok(lines.filter(l => l.type === 'bus').length > 100, 'real bus routes loaded');

const M1 = metro.find(l => l.ref === '1');
assert.equal(headwayAt(M1, toMin('08:00')), 3);
assert.equal(departures(M1)[0], toMin('05:00'));
assert.ok(departures(M1).at(-1) <= 1440);
assert.equal(nextArrivals(M1, 0, toMin('05:00'), 1)[0], toMin('05:00'));
assert.deepEqual(nextArrivals(M1, 0, 1440 + 60), []); // no trains at 01:00 next day
// Bus 17 has real OSM hours 05:30–23:45.
const b17 = lines.find(l => l.ref === '17' && l.type === 'bus');
assert.equal(b17.first, '05:30');
assert.ok(b17.hoursReal);

// Chorsu → Amir Temur square: metro should win, well under 40 min.
const chorsu = [41.3266, 69.2346], amir = [41.3111, 69.2797];
let t0 = performance.now();
const trips = planTrip(lines, chorsu, amir, toMin('09:00'));
const ms = performance.now() - t0;
assert.ok(trips[0].ok && trips[0].total < 40, 'trip too long: ' + trips[0].total);
assert.ok(trips[0].legs.some(l => l.kind === 'ride'));
assert.ok(trips[0].fare > 0);
// Rides never go backwards along a one-way route.
for (const tr of trips) for (const l of tr.legs) if (l.kind === 'ride') assert.ok(l.toIdx > l.fromIdx);
// Far trip across the city also resolves.
const far = planTrip(lines, [41.3720, 69.2880], [41.2250, 69.2200], toMin('12:00'));
assert.ok(far.length && far[0].ok && far[0].total < 120, 'Yunusobod → Sergeli: ' + far[0]?.total);
assert.ok(far[0].transfers <= 2, 'top option should not make you change 3+ times: ' + far[0].transfers);
assert.ok(far.every((t, i) => !i || t.score >= far[i - 1].score || !t.ok), 'sorted by score');
// Short hop → just walk.
assert.ok(planTrip(lines, amir, [41.3115, 69.2810], toMin('09:00'))[0].legs.every(l => l.kind === 'walk'));

// Opening hours.
const at = (d, h, m = 0) => new Date(2026, 0, 4 + d, h, m); // 2026-01-04 is a Sunday → d = weekday
assert.equal(isOpenAt(parseHours('24/7'), at(3, 4)), true);
const late = parseHours('Mo-Su 09:00-03:00');
assert.equal(isOpenAt(late, at(2, 2)), true);   // Tue 02:00, Monday's session
assert.equal(isOpenAt(late, at(2, 5)), false);
const wk = parseHours('Mo-Sa 08:00-22:00; Su 08:00-20:00');
assert.equal(isOpenAt(wk, at(0, 21)), false);
assert.equal(isOpenAt(wk, at(1, 21)), true);
assert.equal(isOpenAt(parseHours('Mo-Fr 08:00-12:00, 13:00-17:00; Sa 08:00-13:00'), at(3, 12, 30)), false);
assert.equal(isOpenAt(parseHours('Mo-Su 09:00-18:00; Su off'), at(0, 10)), false);
assert.equal(parseHours('sunrise-sunset'), null);
const parsed = places.filter(p => p.oh).filter(p => parseHours(p.oh)).length / places.filter(p => p.oh).length;
assert.ok(parsed > 0.9, 'hours parse rate ' + parsed);

// names: Uzbek/Russian → English + Latin
assert.equal(toEn('237-sonli maktab'), 'School No. 237');
assert.equal(toEn('279 maktab'), 'School No. 279');
assert.equal(toEn("Bog'ishamol ko'chasi"), "Bog'ishamol Street");
assert.ok(!/[а-я]/i.test(names({ name: 'Аптека 5' }).en));
assert.ok(!places.some(p => p.name?.en && /[а-я]/i.test(p.name.en)), 'no Cyrillic in English names');

console.log(`all checks passed · ${lines.length} lines · plan ${ms.toFixed(0)} ms · hours parsed ${(parsed * 100).toFixed(0)}% ·`,
  [trips, far].map(ts => ts.map(t => `${Math.round(t.total)}min ${t.transfers}x ${t.legs.filter(l => l.kind === "ride").map(l => l.line.type[0] + l.line.ref).join(">")}`).join(" | ")).join("  ##  "));

// Minimal OSM opening_hours parser: "24/7", "Mo-Fr 09:00-18:00; Sa 10:00-16:00", "Mo-Su 09:00-03:00", "10:00-22:00", "Su off".
// ponytail: covers ~95% of Tashkent data; anything else → null (shown raw, status unknown). Use the opening_hours npm lib if needed.
const DAY = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
const tm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

// → week[0=Sun..6] = [[openMin, closeMin], …] with closeMin > 1440 for past-midnight, or null if unparsable.
export function parseHours(str) {
  if (!str) return null;
  str = str.trim();
  if (str === '24/7') return Array.from({ length: 7 }, () => [[0, 1440]]);
  const week = Array.from({ length: 7 }, () => []);
  for (let rule of str.split(';').map(s => s.trim()).filter(Boolean)) {
    rule = rule.replace(/,?\s*PH\s+off$/, '').replace(/^PH\s.*$/, '');
    if (!rule) continue;
    const m = rule.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?)(?:\s*,\s*[A-Z][a-z](?:-[A-Z][a-z])?)*)?\s*(.*)$/);
    const days = new Set();
    if (m[1]) for (const part of m[1].split(',').map(s => s.trim())) {
      const [a, b = a] = part.split('-');
      if (!(a in DAY) || !(b in DAY)) return null;
      for (let d = DAY[a]; ; d = (d + 1) % 7) { days.add(d); if (d === DAY[b]) break; }
    } else for (let d = 0; d < 7; d++) days.add(d);
    const times = m[2].trim();
    let ranges = [];
    if (!/^(off|closed)$/i.test(times)) {
      for (const r of times.split(',').map(s => s.trim())) {
        const t = r.match(/^(\d{1,2}:\d\d)\s*-\s*(\d{1,2}:\d\d)$/);
        if (!t) return null;
        let [o, c] = [tm(t[1]), tm(t[2])];
        if (c <= o) c += 1440;
        ranges.push([o, c]);
      }
    }
    for (const d of days) week[d] = ranges; // later rules override earlier ones, as in the OSM spec
  }
  return week;
}

// true / false, or null when hours are unknown.
export function isOpenAt(week, date = new Date()) {
  if (!week) return null;
  const now = date.getHours() * 60 + date.getMinutes(), d = date.getDay();
  if (week[d].some(([o, c]) => now >= o && now < c)) return true;
  return week[(d + 6) % 7].some(([, c]) => c > 1440 && now + 1440 < c); // yesterday's late session
}

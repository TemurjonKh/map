// ---------- Names in three languages ----------
// OSM names are mostly Uzbek (Latin) or Russian (Cyrillic) only. Cyrillic gets transliterated for uz/en,
// and common Uzbek name patterns get an English rendering ("237-sonli maktab" → "School No. 237").
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: "'", ы: 'i', ь: '', э: 'e',
  ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h' };
const isCyr = s => /[а-яёўқғҳ]/i.test(s);
const translit = s => s.replace(/[а-яёўқғҳ]/gi, (c, i) => {
  const lo = c.toLowerCase();
  let r = lo === 'е' && (i === 0 || /[\s\-"«(]/.test(s[i - 1])) ? 'ye' : CYR[lo] ?? c;
  return c !== lo ? r.charAt(0).toUpperCase() + r.slice(1) : r;
});
const EN = [ // [pattern, replacement] applied in order to the Uzbek-Latin name
  [/(\d+)\s*-?\s*sonli\s+(umumta'lim\s+)?maktab(i)?/i, 'School No. $1'],
  [/(\d+)\s*-?\s*sonli\s+(bolalar\s+)?bog['‘’ʻ]?cha(si)?/i, 'Kindergarten No. $1'],
  [/(\d+)\s*-?\s*sonli\s+(oilaviy\s+)?poliklinika(si)?/i, 'Polyclinic No. $1'],
  [/(\d+)\s*-?\s*sonli\s+tug['‘’ʻ]?ruqxona(si)?/i, 'Maternity Hospital No. $1'],
  [/(\d+)\s*-?\s*sonli\s+(shahar\s+)?(klinik\s+)?(kasalxona|shifoxona)(si)?/i, 'Hospital No. $1'],
  [/(\d+)\s*-?\s*maktab(i)?/i, 'School No. $1'], [/(shkola|maktab)\s*№?\s*(\d+)/i, 'School No. $2'],
  [/(\d+)\s*-?\s*sonli/i, 'No. $1'],
  [/apteka/i, 'Pharmacy'], [/kafe/i, 'Cafe'], [/restoran/i, 'Restaurant'], [/gostinitsa|mehmonxona/i, 'Hotel'],
  [/oshxona(si)?/i, 'Canteen'], [/choyxona(si)?/i, 'Teahouse'], [/bolnitsa/i, 'Hospital'], [/rinok/i, 'Market'],
  [/(\d+)\s*-\s*mavze(si)?/i, 'Block $1'],
  [/metro\s+bekati/i, 'Metro Station'], [/bekati/i, 'Stop'], [/avtobus\s+bekati/i, 'Bus Stop'],
  [/dehqon\s+bozori/i, "Farmers' Market"], [/bozori/i, 'Bazaar'],
  [/savdo\s+markazi/i, 'Shopping Center'], [/savdo\s+majmuasi/i, 'Shopping Complex'],
  [/mahallasi/i, 'Neighbourhood'], [/mavzesi/i, 'Microdistrict'], [/dahasi/i, 'District'], [/massivi/i, 'Estate'],
  [/ko['‘’ʻ]?chasi/i, 'Street'], [/shoh\s+ko['‘’ʻ]?chasi/i, 'Avenue'], [/maydoni/i, 'Square'], [/chorrahasi/i, 'Crossroads'],
  [/ko['‘’ʻ]?prigi/i, 'Bridge'], [/mehmonxonasi/i, 'Hotel'], [/universiteti/i, 'University'], [/instituti/i, 'Institute'],
  [/kolleji/i, 'College'], [/litseyi/i, 'Lyceum'], [/shifoxonasi/i, 'Hospital'], [/kasalxonasi/i, 'Hospital'],
  [/aeroporti/i, 'Airport'], [/vokzali/i, 'Station'], [/avtovokzali/i, 'Bus Terminal'], [/zavodi/i, 'Factory'],
  [/masjidi/i, 'Mosque'], [/bog['‘’ʻ]?i/i, 'Park'], [/stadioni/i, 'Stadium'], [/teatri/i, 'Theatre'], [/muzeyi/i, 'Museum'],
  [/hokimiyati/i, 'Administration'], [/maktab/i, 'School'], [/magazin/i, 'Store'], [/poliklinika/i, 'Polyclinic'],
  [/dorixona/i, 'Pharmacy'], [/bank/i, 'Bank'], [/bekat/i, 'Stop'],
];
// whole words only, so "Bog'ishamol" doesn't become "Parkshamol"
export const EN_W = EN.map(([re, to]) => [new RegExp(`(?<![\\p{L}'‘’ʻ])(?:${re.source})(?![\\p{L}])`, 'iu'), to]);
export const toEn = uz => EN_W.reduce((s, [re, to]) => s.replace(re, to), uz).replace(/\s+/g, ' ').trim();
const latin = s => s && (isCyr(s) ? translit(s) : s);
export const names = t => {
  const raw = t.name;
  const uz = latin(t['name:uz'] || raw);
  const en = t['name:en'] && !isCyr(t['name:en']) ? t['name:en'] : uz && toEn(uz);
  return { uz, ru: t['name:ru'] || raw, en };
};

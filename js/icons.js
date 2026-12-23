// Map "stickers": small white line icons on a coloured badge, drawn here so every category has a matching sign.
// Plain string = stroked path; F: = filled path; T: = bold letter(s); <…> = raw SVG.
const G = {
  food: 'M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21V3c-2.5 1.5-3.5 4.5-3.5 8H17',
  cafe: 'M4 9h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10.5h1.5a2.25 2.25 0 0 1 0 4.5H16M8 3.5v2.5M12 3.5v2.5M3 21h14',
  hotel: 'M3 19V6M3 15h18v4M21 15v-2.5a3 3 0 0 0-3-3h-7V15M7 12.5a1.6 1.6 0 1 0 0-.01',
  bank: 'M3 9.5 12 4l9 5.5M5 10v7M9.7 10v7M14.3 10v7M19 10v7M3 20h18',
  mart: 'M3 4h2.2l2.4 11h10l2.2-8H6.3M9 19.5a1 1 0 1 0 0-.01M17 19.5a1 1 0 1 0 0-.01',
  parking: 'T:P',
  fuel: 'M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M3 21h13M7 8h5M14 10h2a2 2 0 0 1 2 2v3.5a1.5 1.5 0 0 0 3 0V8l-3-3',
  ev: 'F:M13.5 2 4.5 13.5h6.5L10 22l9.5-12H13z',
  pharmacy: 'M10.6 20.4a4.9 4.9 0 0 1-7-7l6.8-6.8a4.9 4.9 0 0 1 7 7zM7 10l7 7',
  health: 'F:M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z',
  sight: 'M4 8h3.2L9 5h6l1.8 3H20v11H4zM12 16.2a3 3 0 1 0 0-.01',
  shop: 'M5 8h14l-1.2 13H6.2zM9 10V6.5a3 3 0 0 1 6 0V10',
  park: '<path d="M12 2 5.5 11H9l-4 6h14l-4-6h3.5z" fill="#fff"/><path d="M12 17v5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
  beauty: 'M6.5 6a2.5 2.5 0 1 0 0 .01M6.5 18a2.5 2.5 0 1 0 0-.01M8.5 7.6 20 18M8.5 16.4 20 6',
  fun: 'F:M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z',
  toilets: 'T:WC',
  office: 'M5 21V4h10v17M15 9h4v12M3 21h18M8 7.5h1.5M11 7.5h1.5M8 11h1.5M11 11h1.5M8 14.5h1.5M11 14.5h1.5M9 21v-3h2.5v3',
  edu: 'M2 9.5 12 4.5l10 5-10 5zM6.5 12v4.5c3 2 8 2 11 0V12M22 9.5V15',
  bus: 'M6.5 3h11A2.5 2.5 0 0 1 20 5.5V18H4V5.5A2.5 2.5 0 0 1 6.5 3zM4 11.5h16M7 18v2.5M17 18v2.5M7.5 15h.01M16.5 15h.01',
  metro: 'T:M',
};
export function glyph(k) {
  const g = G[k] || G.sight;
  const inner = g[0] === '<' ? g
    : g.startsWith('F:') ? `<path d="${g.slice(2)}" fill="#fff"/>`
    : g.startsWith('T:') ? `<text x="12" y="17.5" text-anchor="middle" font-size="${g.length > 3 ? 11 : 17}" font-weight="800" font-family="system-ui,sans-serif" fill="#fff">${g.slice(2)}</text>`
    : `<path d="${g}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}
// Round coloured badge. cls: "sq" rounded square (bus stops), "x" transfer station ring (--c2), "big" bookable venue.
export const sticker = (k, color, cls = '', style = '') => `<i class="stk ${cls}" style="--c:${color};${style}">${glyph(k)}</i>`;

// Tashkent metro emblem: the bare "M" shape (no badge), filled with the line colour, white outline for contrast.
const M_PATH = 'M2.5 19 7.6 5.5 12 12.2l4.4-6.7L21.5 19h-4.3l-2.3-4.6L12 19.6l-2.9-5.2L6.8 19z';
export const metroEmblem = (color, cls = '') =>
  `<i class="emb ${cls}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${M_PATH}" fill="${color}" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke"/></svg></i>`;

// Road-sign style camera markers: speed camera = speed-limit disc + camera badge; others = dark camera badge.
const CAM = 'M3 8h3.5l1.8-2.5h7.4L17.5 8H21v11H3zM12 16.4a3.1 3.1 0 1 0 0-.01';
const camSvg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CAM}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
const CAM_DARK = camSvg.replace('stroke="#fff"', 'stroke="#222"');
const TRAFFIC_LIGHT ='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2.5" width="8" height="19" rx="3" fill="#333"/><circle cx="12" cy="7" r="2" fill="#e53935"/><circle cx="12" cy="12" r="2" fill="#fbc02d"/><circle cx="12" cy="17" r="2" fill="#43a047"/></svg>';
// Speed bump: red-bordered warning triangle with a bump.
const BUMP = '<svg viewBox="0 0 24 24"><path d="M12 2.5 23 21.5H1z" fill="#fff" stroke="#d32f2f" stroke-width="2.4" stroke-linejoin="round"/><path d="M5.5 18h3c1-3.2 6-3.2 7 0h3" fill="none" stroke="#111" stroke-width="1.8" stroke-linecap="round"/></svg>';
export const cameraSign =(kind, limit) => kind === 'bump' ? `<i class="bump">${BUMP}</i>` : kind === 'speed' || kind === 'redlight'
  ? `<i class="cam ${kind}"><b>${kind === 'redlight' ? TRAFFIC_LIGHT : limit || CAM_DARK}</b><i class="cb">${camSvg}</i></i>`
  : `<i class="stk sq cctv" style="--c:#37474f">${camSvg}</i>`;
export const CAMERA_ICON = `<i class="stk sq" style="--c:#37474f">${camSvg}</i>`;

// Language flags as SVG (emoji flags don't render on Windows).
export const FLAGS = {
  uz: { name: "O'zbekcha", svg: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><rect width="30" height="6.4" fill="#0099b5"/><rect y="13.6" width="30" height="6.4" fill="#1eb53a"/><rect y="6.4" width="30" height=".6" fill="#ce1126"/><rect y="13" width="30" height=".6" fill="#ce1126"/><circle cx="5" cy="3.2" r="2.3" fill="#fff"/><circle cx="5.9" cy="3.2" r="2" fill="#0099b5"/><circle cx="9.2" cy="1.8" r=".45" fill="#fff"/><circle cx="10.6" cy="1.8" r=".45" fill="#fff"/><circle cx="12" cy="1.8" r=".45" fill="#fff"/><circle cx="9.2" cy="3.2" r=".45" fill="#fff"/><circle cx="10.6" cy="3.2" r=".45" fill="#fff"/><circle cx="12" cy="3.2" r=".45" fill="#fff"/><circle cx="10.6" cy="4.6" r=".45" fill="#fff"/><circle cx="12" cy="4.6" r=".45" fill="#fff"/></svg>' },
  ru: { name: 'Русский', svg: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><rect y="6.67" width="30" height="6.67" fill="#0039a6"/><rect y="13.33" width="30" height="6.67" fill="#d52b1e"/></svg>' },
  en: { name: 'English', svg: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#012169"/><path d="M0 0 30 20M30 0 0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 30 20M30 0 0 20" stroke="#c8102e" stroke-width="1.4"/><path d="M15 0v20M0 10h30" stroke="#fff" stroke-width="6"/><path d="M15 0v20M0 10h30" stroke="#c8102e" stroke-width="3.4"/></svg>' },
  ko: { name: '한국어', svg: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><g transform="rotate(33.7 15 10)"><path d="M10 10a5 5 0 0 1 10 0z" fill="#cd2e3a"/><path d="M10 10a5 5 0 0 0 10 0z" fill="#0047a0"/><circle cx="12.5" cy="10" r="2.5" fill="#cd2e3a"/><circle cx="17.5" cy="10" r="2.5" fill="#0047a0"/></g><g transform="translate(6.2 4.6) rotate(-56.3)" fill="#000"><rect x="-1.8" y="-1.3" width="3.6" height=".55"/><rect x="-1.8" y="-.28" width="3.6" height=".55"/><rect x="-1.8" y=".75" width="3.6" height=".55"/></g><g transform="translate(23.8 4.6) rotate(56.3)" fill="#000"><rect x="-1.8" y="-1.3" width="3.6" height=".55"/><rect x="-1.8" y="-.28" width="3.6" height=".55"/><rect x="-1.8" y=".75" width="3.6" height=".55"/></g><g transform="translate(6.2 15.4) rotate(56.3)" fill="#000"><rect x="-1.8" y="-1.3" width="3.6" height=".55"/><rect x="-1.8" y="-.28" width="3.6" height=".55"/><rect x="-1.8" y=".75" width="3.6" height=".55"/></g><g transform="translate(23.8 15.4) rotate(-56.3)" fill="#000"><rect x="-1.8" y="-1.3" width="3.6" height=".55"/><rect x="-1.8" y="-.28" width="3.6" height=".55"/><rect x="-1.8" y=".75" width="3.6" height=".55"/></g></svg>' },
};

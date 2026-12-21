# Toshkent Xarita

Map, transit and booking web app for Tashkent. Works on phone and desktop and can be installed to the home screen.

## Run
```
node server.js                    # open http://localhost:5173
node test/check.js                # logic self-check
node scripts/import-osm.js        # refresh real data from OpenStreetMap (takes ~1 min)
```

## Features
- **Map icons:** each category has its own icon (`js/icons.js`), M signs in line colours for metro stations, and small bus signs for stops from zoom 16. Names appear from zoom 17. Overlapping icons are thinned out so the map stays readable.
- **For drivers:** 145 speed cameras (shown as speed-limit signs), red-light and traffic cameras, and CCTV. They appear automatically in car directions, or via the Cameras chip. Each car route lists the cameras along it.
- **Place photos:** free-licence Wikimedia Commons photos (60 places so far), photos users add (stored in the browser for now), and one-tap Instagram, Yandex and Google links for more photos and reviews.
- **Category chips** along the top of the map: one tap shows that category on the map and lists the nearest ones. Tap again to clear it. Metro lines appear only on the Subway tab, or when you tick them in the layers button.
- **Search:** places, addresses and stops, plus a "Nearby" icon grid with 16 categories: restaurants, cafés, hotels, banks and ATMs, stores, parking, gas stations, EV charging, pharmacies, clinics and more.
- **Directions:** car, public transport, walking and bike. Transit options can be filtered by All, Bus, Subway or Bus+Subway. Each option shows walking time, transfers, fare and distance, with a step-by-step timeline drawn along real roads. Car routes include turn-by-turn steps and alternative routes.
- **Route ranking:** every extra transfer counts as about 5 minutes (`TRANSFER_PENALTY` in `js/transit.js`). A single bus that is a little slower beats two or three changes. The planner also searches separately for the best direct route and the best route with one transfer.
- **Bus:** search by route number or stop, nearby stops with arrival countdowns, and a timeline page for each route.
- **Subway:** a full-screen metro map you can zoom (tap a station for its next trains), plus line timelines and nearby stations.
- **My:** home and work addresses, favorites (☆) and bookings.

## Data
| What | Source | Real or estimated |
|---|---|---|
| 4 metro lines (incl. Circle line, Chilonzor line to Chinor), 115 bus routes, 2 tram routes, 1 818 stops, route shapes | OpenStreetMap → `data/transit.json` | Real |
| Bus operating hours (first/last), trip durations, operators | OpenStreetMap | Real (on ~85% of routes; the rest use 06:00–22:30) |
| Metro hours 05:00–24:00, fares 2 500 (card/ATTO/app) / 3 000 (QR) so'm since 1 Oct 2026 | 2026 travel and fare guides | Real (double-check at the gate) |
| Intervals (metro ~3–7 min, bus ~10–18 min) | `HEADWAYS` in `js/transit.js` | **Estimated**: no public timetable exists |
| Time between metro stations | Distance-based (~2 min each) | **Estimated** |
| 10 300 places: 2 049 parking, 259 gas stations, 183 EV chargers, 1 001 banks/ATMs, 384 hotels, 2 145 stores, 1 271 restaurants, 984 cafés, pharmacies, clinics, sights, parks, toilets | OpenStreetMap → `data/places.json` | Real (details vary per place) |
| English and Latin names and addresses | `scripts/names.js`: Cyrillic is transliterated, and common words are translated ("237-sonli maktab" becomes "School No. 237", "ko'chasi" becomes "Street") | Automatic. An OSM `name:en` tag overrides it |
| Cameras (speed limit where tagged) | OpenStreetMap → `data/cameras.json` | Real, but incomplete. Which way a camera faces isn't checked |
| Place photos | Wikimedia Commons, via OSM `wikimedia_commons` / `wikidata` tags | Real, free licence. Restaurant photos need owners or users to add them, or a paid API (Google Places, Yandex) |
| Marshrutkas (minibuses) | Not in OSM. easyway.info blocks automated access | **Missing**: needs an EasyWay data partnership or a tashtrans.uz feed |
| 8 bookable venues (marked Demo) | `data/places.js` | Invented samples |

Real data is © OpenStreetMap contributors, under the ODbL licence. Keep the attribution on the map.

To fix wrong data, edit it on openstreetmap.org and then re-run the import. Everyone benefits, and the next import picks it up.

## Before a public launch
- Swap the map tiles and car/walk routing to Yandex (or another paid provider). Tile URLs are in `js/app.js` under `baseLayers`.
- Add a backend for bookings. Right now they're saved only in the browser.
- Add real intervals once Toshshahartransxizmat publishes them, by editing `HEADWAYS`.

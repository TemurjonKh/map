# Toshkent Xarita

Map, transit and booking web app for Tashkent. Works on phone and desktop and can be installed to the home screen.

## Run
```
node server.js                    # open http://localhost:5173
node test/check.js                # logic self-check
node scripts/import-osm.js        # refresh real data from OpenStreetMap (takes ~1 min)
```

## Features
- **Map:** a clean vector map from OpenFreeMap (free, no key), with its built-in shop icons hidden and labels in the app's language. The detailed OpenStreetMap style and satellite are in the layers button.
- **Map icons and names (like Kakao Map):** each category has its own icon (`js/icons.js`). Icons and names get smaller as you zoom in, and a name is shown wherever it doesn't overlap another, so zooming in reveals more names.
- **Metro:** thin coloured lines and small ring stations from far away, M signs from zoom 16 or on the Subway tab. Up close, each station shows its platform, "legs" to each exit, and numbered exit signs. Directions say which exit to use. Exit numbers are the app's own (clockwise from north), because Tashkent's exits have no official numbers.
- **Live location and Navigate:** a blue dot that follows you. "▶ Start" on any route opens a banner with the next instruction, voice and vibration before each turn, and a "get off at the next stop" alert. Underground in the metro, where there's no GPS, that alert goes by the timetable. There is no automatic re-routing yet.
- **Offline:** the app, stops, timetables and every map area you've viewed work without internet. My → "Download the Tashkent map" saves the whole city map (~450 tiles, ~25 MB).
- **For drivers:** 145 speed cameras (shown as speed-limit signs), red-light and traffic cameras, CCTV, and 121 speed bumps (warning triangles). They appear automatically in car directions, or via the Cameras chip. Each car route lists its cameras, and Navigate warns by voice about 350 m before a camera and 120 m before a bump.
- **Place photos:** free-licence Wikimedia Commons photos (60 places so far), photos users add (stored in the browser for now), and one-tap Instagram, Yandex and Google links for more photos and reviews.
- **Category chips** along the top of the map: one tap shows that category on the map and lists the nearest ones. Tap again to clear it.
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
| Cameras (speed limit where tagged) and speed bumps | OpenStreetMap → `data/cameras.json` | Real, but incomplete. Which way a camera faces isn't checked |
| 144 metro entrances | OpenStreetMap → `data/exits.json` | Real positions. Numbers are the app's own |
| Place photos | Wikimedia Commons, via OSM `wikimedia_commons` / `wikidata` tags | Real, free licence. Restaurant photos need owners or users to add them, or a paid API (Google Places, Yandex) |
| Marshrutkas (minibuses) | OSM has none for Tashkent yet (checked Dec 2026). easyway.info blocks automated access | **Missing**. The app and importer already support them (`share_taxi`/`minibus` routes, 🚐 badge, estimated 4 000 so'm fare): add them to OSM, or get an EasyWay/tashtrans.uz feed, and re-run the import |
| 8 bookable venues (marked Demo) | `data/places.js` | Invented samples |

Real data is © OpenStreetMap contributors, under the ODbL licence. Keep the attribution on the map.

To fix wrong data, edit it on openstreetmap.org and then re-run the import. Everyone benefits, and the next import picks it up.

## Before a public launch
- Car/walk routing uses the free public OSRM demo server, which is not for production. Swap it for Yandex or a self-hosted OSRM. The OSM raster style is for light use only; OpenFreeMap has no limits. Map sources are in `js/app.js` under `baseLayers`.
- Add a backend for bookings. Right now they're saved only in the browser.
- Add real intervals once Toshshahartransxizmat publishes them, by editing `HEADWAYS`.

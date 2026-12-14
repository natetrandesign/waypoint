# Waypoint

Turn a trip into a short animated map video. Add your stops, set the dates, pick how you travelled between them, and export a vertical video for Reels or Stories.

The project started as a study of [mult.dev](https://mult.dev/) and keeps five ideas from it: a transport mode per leg, an animated route between stops, a camera that follows the vehicle, place names on screen, and a video you can share. The look, the code and the globe are original.

## What it does

- **Phone first.** On a phone the trip and the video each take the whole screen, switched by two tabs. The add-a-stop field stays in reach while the list scrolls. Touch targets are 44 px or more.
- **Three styles on trial.** Chart (paper, square corners, serif), Night (navy room, pale yellow actions) and Studio (cool white, bold grotesk, soft lift). One palette under all three: a navy close to black as the primary and a pale yellow accent. Switch at the foot of the page or with `?style=night`. The switcher goes once one is chosen.
- **Stops and dates.** Search 24,000 cities, add them in order, give each an arrival date. Drag to reorder, or sort by date in one click. Search forgives one or two slips in spelling and knows common short names (NYC, München). Same-named US cities show their state.
- **Mode per leg.** Plane, car, train or boat between each pair of stops. The first guess flies long hops and sea crossings, and keeps a road or rail trip on the ground for legs up to 1,600 km. A boat leg over land or a car leg over water gets a plain warning and still renders.
- **Miles over a span.** Pick 3, 6, 9 or 12 months. The window ends at your latest dated stop. Stops before it are left out, and the film counts the miles up leg by leg, then closes on the total with a split by mode.
- **Terrain.** Shaded relief, contour lines, forest, dry land and snow painted over the country colours, plus lakes, rivers, main roads and state lines that fade in as the camera comes down.
- **Chase camera.** The film opens on the whole globe, dives to the first stop, then follows each vehicle from behind and to one side. The side alternates per leg.
- **Where am I.** A ticker shows the country or sea under the vehicle and the nearest city, updated along the leg.
- **Dates in the film.** Each arrival shows the stop number, the city, the date and the country. The closing card shows the route, total miles and days.
- **Export.** Frame by frame in the browser, no upload. A 35 second 1080p film took about 7 seconds in Chrome on a recent Mac.
- **Export settings.** Size (720p, 1080p, 2K, 4K, all vertical 9:16), frames a second (24, 30, 60), clip length (half to one and a half times the natural length, shorter plays faster, and the preview follows), and file type (MP4, MOV, WebM). Options the browser cannot encode are greyed out. Choices are remembered on the device.

## Run it

```bash
corepack pnpm install
corepack pnpm dev
```

Then open http://localhost:5183. Add `?tune` to the URL for the tuning panel (camera distance, pitch, speed streaks, palette).

```bash
corepack pnpm test
corepack pnpm build
```

## How it works

The whole film is a pure function of time. `buildTimeline(trip)` lays out the segments (intro, a hold at each stop, a leg between stops, outro) and `sampleTimeline(timeline, t)` returns everything one frame needs: camera, vehicle position and heading, route progress, overlay text. The live preview and the exporter call the same function, so the exported video matches the preview.

| Area | Path |
| --- | --- |
| Sphere math, great circles | `src/geo/math.ts` |
| Country, sea and city lookup | `src/geo/places.ts` |
| Trip state, sample trip, formatting | `src/state/trip.ts` |
| Timeline and camera | `src/scene/timeline.ts` |
| Globe geometry, palette, vehicles | `src/scene/globe.ts`, `palette.ts`, `vehicles.ts` |
| Terrain shader and map detail loader | `src/scene/landMaterial.ts`, `detail.ts` |
| Renderer and on-screen text | `src/scene/stage.ts`, `overlay.ts` |
| Video export and its settings | `src/export/exportVideo.ts`, `settings.ts` |
| Editor, preview, export dialog | `src/ui/` |

No backend, no account, no API key. The trip is saved in the browser's local storage and nothing leaves the device.

## Known limits

- Export needs WebCodecs H.264 encoding. Chrome and Edge have it. Safari and Firefox are untested, and the export dialog says so when the encoder is missing.
- Terrain is shaded relief on a smooth globe, not raised 3D mountains. The height data is about 10 km per pixel, so close shots are soft.
- Forest, dry land and snow are estimated from the colours of a satellite image. They are a sketch, not a land cover survey.
- Roads are main highways only, and coverage is thin in Africa and South America in the source data.
- Distances are in miles only.
- Every export option is open to everyone. `settings.ts` marks 2K, 4K and 60 fps as `premium` for a later paid tier, and nothing reads that mark yet.
- 4K files are large. A 53 second 4K clip came out at 245 MB and is held in memory until downloaded.
- No sound. The whooshes are visual only (a field of view kick and speed streaks).
- Ground legs follow a great circle, not real roads or rails.
- Towns under 15,000 people are not in the search.
- Legs under 250 km ignore water, because the coarse coastline cannot tell a coast road from a crossing. A short ferry hop defaults to car with no warning.
- Same-named cities outside the US, UK and a few other countries have no region to tell them apart.
- The phone layout is checked at 375 by 812 in desktop Chrome only. No real iPhone or Safari run yet.
- The main bundle is about 2 MB before gzip. The exporter is not lazy loaded yet.
- Not yet tested with real users. See `PROJECT-BRIEF.md` for what is verified and what is not.

## Map data

The files in `public/detail/` are built by a script from open data. The raw files are not in the repo. To rebuild, put these in `data-src/` and run the script.

| File | Source |
| --- | --- |
| `ne_10m_roads.geojson`, `ne_50m_lakes.geojson`, `ne_50m_rivers_lake_centerlines.geojson`, `ne_50m_admin_1_states_provinces_lines.geojson` | [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector), `geojson/` folder |
| `elev_bump_4k.jpg` | [turban/webgl-earth](https://github.com/turban/webgl-earth), `images/` folder |
| `earth-blue-marble.jpg` | [vasturiano/three-globe](https://github.com/vasturiano/three-globe), `example/img/` folder (NASA Blue Marble) |

```bash
python3 -I scripts/build_map_detail.py
```

## Data and credits

- Country shapes: [Natural Earth](https://www.naturalearthdata.com/) (public domain) through [world-atlas](https://github.com/topojson/world-atlas).
- Roads, lakes, rivers and state lines: Natural Earth (public domain).
- Elevation and land cover: derived from NASA imagery. Check the licence notes in the two repos above before commercial use.
- Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0) through [all-the-cities](https://github.com/zeke/all-the-cities).
- Fonts: Instrument Serif and Hanken Grotesk (SIL Open Font License), self hosted through Fontsource.
- Video muxing: [Mediabunny](https://mediabunny.dev/).
- Inspiration: [mult.dev](https://mult.dev/). No code or assets were taken from it.

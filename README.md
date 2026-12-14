# Slipstream

Turn a trip into a short animated map video. Add your stops, set the dates, pick how you travelled between them, and export a vertical 1080 by 1920 MP4 for Reels or Stories.

Slipstream is a working name. The project started as a study of [mult.dev](https://mult.dev/) and keeps five ideas from it: a transport mode per leg, an animated route between stops, a camera that follows the vehicle, place names on screen, and a video you can share. The look, the code and the globe are original.

## What it does

- **Stops and dates.** Search 24,000 cities, add them in order, give each an arrival date. Drag to reorder, or sort by date in one click.
- **Mode per leg.** Plane, car, train or boat between each pair of stops. A long leg defaults to plane. A boat leg over land or a car leg over water gets a plain warning and still renders.
- **Chase camera.** The film opens on the whole globe, dives to the first stop, then follows each vehicle from behind and to one side. The side alternates per leg.
- **Where am I.** A ticker shows the country or sea under the vehicle and the nearest city, updated along the leg.
- **Dates in the film.** Each arrival shows the stop number, the city, the date and the country. The closing card shows the route, total distance and days.
- **Export.** Frame by frame in the browser, 30 fps, H.264, no upload. A 34 second film took under 10 seconds in Chrome on a recent Mac.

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
| Renderer and on-screen text | `src/scene/stage.ts`, `overlay.ts` |
| MP4 export | `src/export/exportVideo.ts` |
| Editor, preview, export dialog | `src/ui/` |

No backend, no account, no API key. The trip is saved in the browser's local storage and nothing leaves the device.

## Known limits

- Export needs WebCodecs H.264 encoding. Chrome and Edge have it. Safari and Firefox are untested, and the export dialog says so when the encoder is missing.
- No sound. The whooshes are visual only (a field of view kick and speed streaks).
- Ground legs follow a great circle, not real roads or rails.
- Towns under 15,000 people are not in the search.
- The main bundle is about 2 MB before gzip. The exporter is not lazy loaded yet.
- Not yet tested with real users. See `PROJECT-BRIEF.md` for what is verified and what is not.

## Data and credits

- Country shapes: [Natural Earth](https://www.naturalearthdata.com/) (public domain) through [world-atlas](https://github.com/topojson/world-atlas).
- Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0) through [all-the-cities](https://github.com/zeke/all-the-cities).
- Fonts: Instrument Serif and Hanken Grotesk (SIL Open Font License), self hosted through Fontsource.
- Video muxing: [Mediabunny](https://mediabunny.dev/).
- Inspiration: [mult.dev](https://mult.dev/). No code or assets were taken from it.

# Waypoint

Turn a trip into a short animated map video. Add your stops, pick how you travelled between them, and export a vertical video for Reels or Stories.

The project started as a study of [mult.dev](https://mult.dev/) and keeps five ideas from it: a transport mode per leg, an animated route between stops, a camera that follows the vehicle, place names on screen, and a video you can share. The look, the code and the globe are original.

Live: https://waypoint-topaz-iota.vercel.app

## What it does

- **Phone first.** On a phone the route, the cities and sharing each take the whole screen, switched by three tabs. The add-a-stop field stays in reach while the list scrolls. Touch targets are 44 px or more.
- **Look.** A calm night flight: the live globe at night fills the screen, with town lights and a band of dusk, and the controls float over it on dark glass that picks up the colour of the map. The film itself is in daylight. See `DESIGN.md`.
- **Stops.** Search 24,000 cities, add them in order, and move a stop earlier or later. Search forgives one or two slips in spelling and knows common short names (NYC, München). Same-named US cities show their state.
- **Plan by voice.** Tap the mic in the search bar and describe the trip the way you would tell a friend: "um, we started in Lisbon, took the train up to Porto, then flew to Barcelona". Filler words are dropped and pauses of up to 6 seconds are fine. Greyed-out examples show what to say. The stops and modes it heard are shown for checking before anything is added, and the words can be corrected by hand. Typing works too, for browsers without speech recognition.
- **Mode per leg.** Plane, car, train or boat between each pair of stops. The first guess flies long hops and sea crossings, and keeps a road or rail trip on the ground for legs up to 1,600 km. A boat leg over land or a car leg over water gets a plain warning and still renders.
- **Miles in the video.** The film counts the miles up leg by leg, then closes on the total with a split by mode. The editor only shows the distance of each leg.
- **The world.** NASA satellite land and sea floor on a globe with raised mountains, drifting cloud and a band of air, with main roads and borders that fade in as the camera comes down. Sharp tiles load along the route.
- **Chase camera.** The film opens on the whole globe, dives to the first stop, then follows each vehicle from behind and to one side. The side alternates per leg.
- **Where am I.** A ticker shows the country or sea under the vehicle and the nearest city, updated along the leg.
- **Words in the film.** Each arrival shows the country over the city, and the miles travelled run through the whole film. The closing shot shows the route, the miles for each way of travelling and the number of places.
- **Export.** Frame by frame in the browser, no upload. The 38 second 1080p sample film took about 8 seconds in Chrome on a recent Mac.
- **Clip length.** A slider under the preview, from half to one and a half times the natural length. Shorter plays faster, and the export matches the preview.
- **Export settings.** Size (720p, 1080p, 2K, 4K, all vertical 9:16), frames a second (24, 30, 60), and file type (MP4, MOV, WebM). Options the browser cannot encode are greyed out. Choices are remembered on the device.

## Run it

The app is viewed and tested in the iOS Simulator. A small native shell in `ios/` shows the built site from inside the app, so nothing is served on localhost. It needs Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```bash
corepack pnpm install
corepack pnpm test
corepack pnpm build
cd ios && xcodegen && open Waypoint.xcodeproj
```

Run `corepack pnpm build` again after changing the site, then run the app from Xcode.

### Audits

Two test suites run in the simulator. `LayoutAudit` measures every screen: type sizes, the 8 point grid, touch targets, safe areas and contrast. `InteractionAudit` taps through the features and runs Apple's accessibility audit.

```bash
cd ios
xcodebuild build-for-testing -project Waypoint.xcodeproj -scheme Waypoint -destination 'platform=iOS Simulator,name=iPhone 17e' -derivedDataPath build -quiet
./audit.sh "iPhone 17e" layout LayoutAudit
./audit.sh "iPhone 17e" taps InteractionAudit
```

## How it works

The whole film is a pure function of time. `buildTimeline(trip)` lays out the segments (intro, a hold at each stop, a leg between stops, outro) and `sampleTimeline(timeline, t)` returns everything one frame needs: camera, vehicle position and heading, route progress, overlay text. The live preview and the exporter call the same function, so the exported video matches the preview.

| Area | Path |
| --- | --- |
| Sphere math, great circles | `src/geo/math.ts` |
| Country, sea and city lookup | `src/geo/places.ts` |
| Trip state, sample trip, formatting | `src/state/trip.ts` |
| Timeline and camera | `src/scene/timeline.ts` |
| The film's satellite world | `src/scene/world.ts` |
| Vehicles, the tools they are built with, and how they are lit | `src/scene/vehicles.ts`, `modelKit.ts`, `hangar.ts` |
| Night map: globe geometry, terrain shader, map detail | `src/scene/globe.ts`, `landMaterial.ts`, `detail.ts` |
| Colours | `src/scene/palette.ts` |
| Renderer and on-screen text | `src/scene/stage.ts`, `overlay.ts` |
| Video export and its settings | `src/export/exportVideo.ts`, `settings.ts` |
| Voice: listening, reading a spoken trip, accuracy tests | `src/voice/` |
| Editor, preview, export and voice dialogs | `src/ui/` |
| Night map behind the app | `src/ui/Hero.tsx`, `heroView.ts` |
| iOS shell and audits | `ios/` |

No backend, no account, no API key. The trip is saved in the browser's local storage. The one thing that leaves the device is voice audio, and only when the mic is used: the browser's own speech recognition sends it to Google (Chrome) or Apple (Safari) to turn into text. Waypoint reads the text on the device with rules, against the same city list as the search (`src/voice/parse.ts`).

### Voice accuracy

`src/voice/accuracy.test.ts` scores two sets of ten spoken three-stop trips, each written blind by a separate agent: one the parser was fixed against, one held out. Each set is read as clean text and as whisper.cpp heard it when macOS voices spoke the scripts with real pauses. Regenerate the audio transcripts with:

```bash
python3 -I scripts/voice_sim_audio.py src/voice/fixtures/holdout-cases.json --model ggml-base.en.bin --out src/voice/fixtures/holdout-transcripts.json
```

Results on 2026-12-20 (perfect trips, out of 10): tuned set 10 as text and 7 from audio. Held-out set 5 as text before two logic fixes and 6 after, 2 from audio. Most audio misses are cities the recogniser misheard. The held-out number is the honest one.

#### Rules compared with a model

`src/voice/model.ts` reads the same trips with a language model instead of rules. The model gets the system prompt and JSON schema in `src/voice/model-spec.json` and answers with city names, country codes and modes, which are then looked up in the same city list. The app does not use it yet: it would need a server function and an API key, and transcripts would go to the model provider.

`scripts/voice_model_run.py` sent all 40 readings (20 trips, text and audio) to the model once and recorded the answers in `src/voice/fixtures/model-claude-opus-5-5.json`. `src/voice/model-accuracy.test.ts` replays them with no network. The prompt was written once and not tuned, so both sets are unseen for the model.

| Held-out set, perfect trips of 10 | Text | Audio |
|---|---|---|
| Rules (`parse.ts`) | 6 | 2 |
| Claude Opus 5.5, medium effort | 10 | 6 |

On the tuned set the model got 10 as text and 9 from audio. Every audio miss traces back to the recogniser: "K-Town" for Cape Town, "close over" for drove over, Kuala Lumpur dropped. The model left those out and said why in its notes instead of guessing. Median answer time was 1.9 seconds, slowest 6.2, about $0.013 a trip at list price. One run only, so small differences between runs are possible.

## Known limits

- Export needs WebCodecs H.264 encoding. Chrome and Edge have it. Safari and Firefox are untested, and the export dialog says so when the encoder is missing.
- The satellite picture is about 1.9 km per pixel. The closest shots add made-up grain so the ground does not look soft, and mountains are drawn 3.6 times their real height. Clouds are generated, not real weather.
- The satellite world adds about 48 MB of files to the app. A film loads about 6.5 MB of it first, then the tiles along its route.
- On the night map, forest, dry land and snow are estimated from the colours of a satellite image. They are a sketch, not a land cover survey.
- Roads are main highways only, and coverage is thin in Africa and South America in the source data.
- Distances are in miles only.
- Every export option is open to everyone. `settings.ts` marks 2K, 4K and 60 fps as `premium` for a later paid tier, and nothing reads that mark yet.
- 4K files are large. A 53 second 4K clip came out at 245 MB and is held in memory until downloaded.
- No sound.
- Ground legs follow a great circle, not real roads or rails.
- Towns under 15,000 people are not in the search.
- Legs under 250 km ignore water, because the coarse coastline cannot tell a coast road from a crossing. A short ferry hop defaults to car with no warning.
- Same-named cities outside the US, UK and a few other countries have no region to tell them apart.
- The phone layout is checked at 375 by 812 in desktop Chrome only. No real iPhone or Safari run yet.
- The main bundle is about 2 MB before gzip. The exporter is not lazy loaded yet.
- Voice planning reads speech with rules, not a language model. On trips phrased in ways it was not tuned on it got 5 or 6 of 10 exactly right as text, against 10 of 10 for a model in the comparison above. It misses nicknames it does not know (Joburg), Canadian provinces as hints ("London, Ontario"), and places named in passing ("on the border with Detroit"). Everything it hears is shown for checking first.
- Voice needs Chrome or Safari. Firefox and the Claude desktop app's browser have no working speech recognition, so the panel offers typing there. It has not been tried with a real voice on a real phone yet.
- Dates are out of the app for now. A trip saved with dates keeps them, but they are not shown or changed anywhere.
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
The files in `public/world/` are the film's world. Put these three in `data-src/` and run the second script. It takes about 75 seconds.

| File | Folder on `assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/` |
| --- | --- |
| `world.200407.3x21600x10800.jpg` | `bmng-base/july/` |
| `gebco_08_rev_elev_21600x10800.jpg` | `topography/` |
| `gebco_08_rev_bath_21600x10800.jpg` | `bathymetry/` |

```bash
python3 scripts/build_world.py
```

- Roads, lakes, rivers and state lines: Natural Earth (public domain).
- Elevation and land cover: derived from NASA imagery. Check the licence notes in the two repos above before commercial use.
- The film's satellite land, heights and sea floor: Blue Marble Next Generation, NASA Earth Observatory. Heights and depths are from GEBCO.

- Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0) through [all-the-cities](https://github.com/zeke/all-the-cities).
- Fonts: Piazzolla and Archivo (SIL Open Font License), self hosted through Fontsource.
- Video muxing: [Mediabunny](https://mediabunny.dev/).
- Inspiration: [mult.dev](https://mult.dev/). No code or assets were taken from it.

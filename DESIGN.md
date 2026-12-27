# Design

## Intent

A calm night flight. The app is a dark cabin with the lit globe below: towns glow, the horizon holds a thin band of dusk, and the route is the brightest thing in view. The map is the app's own live 3D globe, drawn at night, never a stock picture.

The film is the opposite, and it stays that way: daylight, deep leaf green land with real relief, clear blue sea, near-black sky with stars. Lime marks the route in both. Calm when the camera holds on a stop, fast when it moves.

## Colour

All colours are OKLCH so lightness stays even across hues. The sea and land sit about 78 degrees apart on the hue wheel at similar lightness, which is why they read as a pair. The accent is a near white yellow that sits opposite the ink blue.

Editor tokens, in `src/ui/styles.css`:

| Token | Use |
| --- | --- |
| `--glass`, `--glass-edge`, `--glass-shadow` | The one glass surface: dark translucent fill over a blur, a thin light edge, one soft shadow |
| `--raised` | Quiet buttons and the chosen tab, sitting on glass |
| `--well` | Fields and trays sunk into glass |
| `--light` | The colour of the map right now, measured from its pixels and cast softly onto the glass |
| Paper cream | The one primary button on each screen |

Film and shared colours:

| Token | OKLCH | Use |
| --- | --- | --- |
| Film sea | 0.8 0.075 232 | Ocean |
| Film land | 0.7 0.115 143 | Lowland. Forest 0.53 0.105 147, high ground 0.66 0.055 70, rock 0.56 0.02 75, snow 0.985 0.008 220 are painted over it from the height and cover maps |
| Lime | 0.93 0.2 121 | Route line, pins, destination beacon, vehicle trim. In the app: the open stop, the chosen transport mode, the play button and progress |
| Film sky | 0.12 0.028 262 to 0.18 0.045 255 | Sky behind the globe, and the page behind the film |
| Film glass | 0.985 0.008 90 at 0.46 over the blurred picture, 0.8 where black space can show behind (opening title, flights, closing cards of a wide trip) | Frosted cards behind the words in the film only. |
| Film glass text | 0.21 0.04 255, muted 0.36 0.035 255 | Words on the frosted cards |
| Atmosphere | 0.86 0.07 232 | Thin blue rim around the globe |

The film values and the `NIGHT` palette for the map live in `src/scene/palette.ts`.

Rules:

- One accent. Lime means "the route" and "the thing you chose". Text is never lime: lime is a fill with navy on it.
- No pure white and no pure black.
- Text on the film is navy and sits on a frosted card: the picture behind it blurred, under a pale tint, with a thin bright edge. Cards are only as big as their words. Labels on a card are navy with light text. Measured contrast of the smallest text on a card is 5.5 to 1 or better on the sample trip.
- While a leg plays, the rest of that leg is drawn as a faint lime line and a beam of light with a turning marker and ground rings stands on the destination, so the eye can see where the vehicle is going.
- Stop names on the closing map have a dark outline, because they sit on the map itself.
- The sea is shaded by the sun with a soft glint. The land is lit at two sizes of slope, valleys are shaded, and fine creases appear near the camera. Nothing dark is laid over the middle of the frame.
- A second palette, Dusk, exists in the tuning panel. Daylight is the default and the only one tested.

## Type

- **Piazzolla** (an angular book serif) for the wordmark, headings, the trip title and city names. Its own space is narrow, so words set in it get a wider gap: `--display-gap` in the app, `DISPLAY_GAP` in the film.
- **Archivo** (a plain, sturdy sans) for everything else.
- **Four sizes, no others.** Weight and colour do the rest. The film's text is separate and has its own sizes.
  - 14 for supporting facts: country, distances under a stop, labels, times.
  - 16 for anything to read or press.
  - 20 for names: the wordmark, stops and the trip title above the list.
  - 32 for the one thing each screen is about: the opening question, the city that was tapped on Map, the open stop on Cities, a dialog's heading.
- Both are self-hosted. The site's content security policy does not allow font CDNs.

## Spacing

Apple's layout grid, measured from UIKit on iOS:

- **Screen margin** (`--margin`): 16 px, and 20 px on screens 414 px wide or more, which covers the large iPhones and iPad.
- **Panel content** (`--inset`): starts 20 px inside the panel, as in a grouped list.
- **Between controls:** 8 px, the system's standard gap.

Everything else is on an 8 point grid: 8, 16, 24, 32 px (`--g1` to `--g4`), plus the phone's own safe area where there is one. Controls are 40 px with a mouse and 48 px on touch screens. Pins are 24 px.

## Shape and depth

- Three layers and no more: the map, glass on the map, and controls on the glass. Glass never sits on glass, except a dialog over a dimmed screen.
- **Corners follow Apple's three shapes.** Nested corners share a centre, so nothing looks pinched or flared.
  - Fixed: a panel or dialog has a 26 px corner, the same as a grouped section in iOS. A card in the film has 44 units.
  - Concentric: a box inside a panel (a text box, the film, a search result) has the panel's corner less the space between them, and never under 8 px. A label in a film card is 36 units in, so it has 8 units.
  - Capsule: every button, search, the tabs, segmented controls and sliders. Every UIKit button measured is a capsule at every size.
  - Sources: [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass), [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/).
- Stops have no cards. They share one panel, and space does the grouping inside it.
- Light comes from the picture. `--light` is measured from the map, and on Share the film's or the photo's own colours spill out behind it. There are no decorative gradients.
- When the system asks for less transparency, or the browser cannot blur, the glass becomes solid.
- On a phone a dialog comes up from the bottom, so its buttons stay at the thumb. On a laptop it sits in the middle.
- Hover colours only apply on devices that hover, so a tap never leaves a button looking chosen.

## Layout

- The map fills the window behind everything, on every size.
- Laptop and tablet: search and the list of stops on the left, the film on the right, the route in the clear map between them, Export photo and Export video top right, with Export video the primary one. The film is never wider than 30% of the window, so it cannot cover the list.
- Under 900 px wide, or under 500 px tall, there are three screens, switched by three tabs at the thumb. **Map** is the route, each stop named, on a map that can be dragged and pinched. The ten largest towns in view are named quietly, and a tap on any town offers it as the next stop. A finger covers about 60 miles at this size, so the town is named first and added second. A panel then says it is in Cities, and leads there. **Cities** is where the trip is put in order: search at the top, and under it one panel, which scrolls, with the trip's name, its stops and miles, and the line of stops. **Share** is where the trip leaves the app: Video or Photo, chosen at the top left, shown large, with its settings under it and one Export button at the top right. The settings panel is two rows of 48 with 8 between and 16 above and below. Both sliders start and end on the same lines. There is 16 above the film and 24 under it. A trip with no stops opens on Cities. The phone is the first screen this is designed for.
- A phone on its side keeps the tabs and puts the panel in a column beside the map.
- **Edges.** Text, pins and icons start and end on the column's edges as drawn, not as boxes. Glass sits on the screen margin.
- Wherever stops are listed, every word shares the column with the city names.
- The preview is always a 9:16 frame at its real aspect ratio.

## Motion in the film

The signature effect is the handoff between holding and moving.

- **Hold.** At each stop the camera sits close, pitched about 52 degrees, and the arrival card fades in.
- **Launch.** The field of view widens by up to 16 degrees and radial speed streaks appear as the vehicle accelerates. This is the whoosh.
- **Chase.** The camera follows from behind and about 24 degrees to one side. The side alternates each leg so two legs in a row never look the same.
- **Planes** pull the camera back and climb, so long legs show the curve of the earth. Ground and sea vehicles stay low.
- **Intro and outro.** The film opens on the whole globe and dives in. It ends pulled back far enough to fit the whole route, up to the width of the whole globe, with the title and totals.
- Camera distance moves on a log scale and is tested for continuity so there are no jumps between segments.
- `prefers-reduced-motion` stops the preview from autoplaying. The export is unchanged because the video is the thing the user asked for.

Tunable values live in `DEFAULT_TUNING` in `src/scene/timeline.ts` and can be changed live with `?tune`.

## Motion in the app

Calm and exact. Things arrive slowing down, leave faster than they came, and never go past their mark.

- **Three times:** 160 ms for a press or a small swap, 320 ms for a panel, 560 ms for the map or a whole screen. The values are tokens in `styles.css` and the same numbers are in `src/ui/motion.ts`.
- **Tabs.** The lit pane slides to the tab that was tapped. Panels move sideways in the order of the tabs, so Cities is always to the right of Map. The old one is gone before the new one settles.
- **The map is one place.** It glides when the open area changes, flies to a new route, and draws only the legs that are new. Map and film cross-fade.
- **Stops** slide to their new places when the order changes, so a move can be followed by eye.
- **Dialogs** rise from the bottom edge and go back the same way.
- Nothing waits for an animation. Every control works while things are moving.
- `prefers-reduced-motion` turns all of it off.

## Content rules

- Sentence case. Plain verbs on buttons: "Export video", "Load the sample trip".
- No emoji and no decorative symbols anywhere, in the editor or the film.
- Warnings say what is true and stop. "This boat leg runs mostly over land."
- Distances are whole miles with a thousands separator.

## Components

| Component | Notes |
| --- | --- |
| Line of stops | One numbered pin for each stop, joined by a line that carries the transport icon. One stop is open at a time, and a new stop opens itself. The line always runs down the page and the stop opens in place. |
| Open stop | Name, country, transport for the way on, Earlier and Later to change the order, remove. The last stop has the transport for the way in, since nothing leaves from it. Moving a stop is announced to screen readers and keeps keyboard focus |
| Mode picker | Four radio buttons shown as pictograms only. The chosen one is lime. Each has a hidden name for screen readers and a tooltip |
| Place search | Combobox with arrow key selection. Enter adds the top result. The keyboard stays up for the next city, and Return with nothing typed puts it away |
| Export photo | The route on the night map with place names, title, stops and miles. Story, Post or Square, as a JPEG. On a phone it is part of Share, already made when Export photo is pressed. On a laptop it is a dialog. Share on a phone, Download with a mouse |
| Map panel | Phone only. A tapped city with Add as stop and Not now, then word that it was added with Open Cities and Keep adding. It never blocks the map. A tap counts at its click, so the panel it opens cannot take the same touch. Whole trip appears at the top right once the map has been moved |
| Preview | Play or pause, scrubber, timecode, clip length slider. Restart is on a laptop only, where there is room |
| Export dialog | Ready, running with progress and cancel, done with playback, error. On a phone that can share files, done leads with Share and Download comes second. Clip length is set on the preview, not here |

## Acceptance checks

- [ ] Land, sea and accent are distinguishable in greyscale
- [ ] Every text block on the film is readable over both land and sea
- [ ] Nothing on the film sits in the top 12% or bottom 15% where Instagram draws its own interface
- [ ] No two neighbouring legs use the same camera side
- [ ] `ios/audit.sh` passes: four type sizes, 8 point spacing, Apple's screen margin, 44 px touch targets, safe areas, capsule buttons, concentric corners, and text contrast measured on the real pixels (4.5 to 1, or 3 to 1 for large text)
- [ ] Tab order in the editor follows the visual order
- [ ] No emoji, no arrows used as decoration

The safe area check is not verified against a real Instagram upload yet.

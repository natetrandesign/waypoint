# Design

## Intent

A calm night flight. The app is a dark cabin with the lit globe below: towns glow, the horizon holds a thin band of dusk, and the route is the brightest thing in view. The map is the app's own live 3D globe, drawn at night, never a stock picture.

The film is the opposite, and it stays that way: daylight over a satellite world, with raised mountains, clear blue sea and near-black sky with stars, graded toward the app's green, blue and navy. Lime marks the route in both. Calm when the camera holds on a stop, purposeful when it moves.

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
| Film sea | shallow 0.8 0.085 202, open 0.57 0.11 234, deep 0.38 0.095 247 | Water, by the real depth of the sea floor |
| Film land | NASA satellite picture, plants leaned toward 0.7 0.13 138 | Ground. Sand and snow keep their own colour. Air at the edge is 0.84 0.065 236 |
| Fleet | cream 0.9 0.032 86, navy 0.32 0.065 258, glass 0.2 0.04 255, lime trim | Plane, train, car and boat are one family: warm cream paint, navy glass, one thin lime line |
| Lime | 0.93 0.2 121 | Route line, pins, rings and name tag on the destination, vehicle trim. In the app: the open stop, the chosen transport mode, the play button and progress |
| Film sky | 0.12 0.028 262 to 0.18 0.045 255 | Sky behind the globe, and the page behind the film |
| Atmosphere | 0.86 0.07 232 | Thin blue rim around the globe |

The film values and the `NIGHT` palette for the map live in `src/scene/palette.ts`.

Rules:

- One accent. Lime means "the route" and "the thing you chose". Text is never lime: lime is a fill with navy on it.
- No pure white and no pure black.
- Text on the film is cream and stands on the picture itself, which darkens toward the bottom edge and a little toward the top. No boxes. Measured contrast of the large words is 3.7 to 1 or better and of the smallest 7.2 to 1 or better, on three test trips.
- While a leg plays, the rest of that leg is a faint lime line, rings spread on the ground at the destination, and its name tag stands on the place. No beams, floating markers or speed lines.
- Stop names on the closing map have a dark outline, because they sit on the map itself.
- The sea is shaded by the sun with a soft glint. The land is lit at two sizes of slope, valleys are shaded, and fine creases appear near the camera. Nothing dark is laid over the middle of the frame.
- A second palette, Dusk, exists in the tuning panel. Daylight is the default and the only one tested.
- One sun, in the north west, lights the ground and the vehicles, so a shadow always agrees with the mountains round it. Models have real proportions and moving parts (fans, wheels, sails), never plain boxes.

## Type

- **Piazzolla** (an angular book serif) for the wordmark, headings, the trip title and city names. Its own space is narrow, so words set in it get a wider gap: `--display-gap` in the app, `DISPLAY_GAP` in the film.
- **Archivo** (a plain, sturdy sans) for everything else.
- **Four sizes, no others.** Weight and colour do the rest. The film's text is separate, see Words in the film.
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

## Words in the film

One grid, in 1080 by 1920 units. The place stands at the lower left and the miles at the right, on one line.

- **No boxes.** Two gradients carry the words: the bottom one reaches as high as the words do and moves with them, the top one is lighter and works as a vignette.
- **One left edge.** Words start 80 in, measured from the ink of the first letter. Nothing is centred.
- **One line.** The place and the miles both stand on 1540, and the miles end at 920. This keeps clear of roughly where Instagram and TikTok draw captions and buttons. Not yet checked in a real post.
- **Country over city.** The country is 56, the city 136 down to 76. A place that is only passed is 92 down to 64. A name too long for its line steps down first and breaks second.
- **Miles.** One running total that comes in with the first leg and never leaves. It is 112, with its unit over it as the country is over the city, and takes the place of the stop number. Digits have equal slots, so the count does not shake.
- **Title.** The trip's own, a name made from its stops when that is empty, or none. It is set in Share, for the video and the photo together, and touching it holds the film on its opening. With none, the opening is the globe alone and the rest stays where it was.
- **Closing shot.** Title, then one row with the miles for each way of travelling and the number of places. The route sits in the middle of the open space.
- **In motion.** A country that stays never blinks: it glides up when a city comes under it and back when the city goes. A city passed in under 1.4 seconds is left out. The name of the next stop fades once, before the vehicle gets there.

## Shape and depth

- Three layers and no more: the map, glass on the map, and controls on the glass. Glass never sits on glass, except a dialog over a dimmed screen.
- **Corners follow Apple's three shapes.** Nested corners share a centre, so nothing looks pinched or flared.
  - Fixed: a panel or dialog has a 26 px corner, the same as a grouped section in iOS.
  - Concentric: a box inside a panel (a text box, the film, a search result) has the panel's corner less the space between them, and never under 8 px.
  - Capsule: every button, search, the tabs, segmented controls and sliders. Every UIKit button measured is a capsule at every size.
  - Sources: [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass), [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/).
- Stops have no cards. They share one panel, and space does the grouping inside it.
- Light comes from the picture. `--light` is measured from the map, and on Share the film's or the photo's own colours spill out behind it. The only gradients are the two that carry the words in the film.
- When the system asks for less transparency, or the browser cannot blur, the glass becomes solid.
- On a phone a dialog comes up from the bottom, so its buttons stay at the thumb. On a laptop it sits in the middle.
- Hover colours only apply on devices that hover, so a tap never leaves a button looking chosen.

## Layout

- The map fills the window behind everything, on every size.
- Laptop and tablet: search and the list of stops on the left, the film on the right, the route in the clear map between them, Export photo and Export video top right, with Export video the primary one. The film is never wider than 30% of the window, so it cannot cover the list.
- Under 900 px wide, or under 500 px tall, there are three screens, switched by three tabs at the thumb. **Map** is the route, each stop named, on a map that can be dragged and pinched. The ten largest towns in view are named quietly, and a tap on any town offers it as the next stop. A finger covers about 60 miles at this size, so the town is named first and added second. A panel then says it is in Cities, and leads there. **Cities** is where the trip is put in order: search at the top, and under it one panel, which scrolls, with the trip's name, its stops and miles, and the line of stops. **Share** is where the trip leaves the app: Video or Photo, chosen at the top centre, with export as an icon at the top right. The video fills the screen and fades out at the top and bottom edges. A tap on it brings up play, length and title in the place of the tabs, and another tap puts them away. The film rises 40 to make room, and picture and panel rise over the keyboard while a title is typed. For a photo it is one row, with no label since Story, Post and Square explain themselves, and the photo is larger for it. Both sliders start and end on the same lines. There is 16 above the film and 24 under it. A trip with no stops opens on Cities. The phone is the first screen this is designed for.
- A phone on its side keeps the tabs and puts the panel in a column beside the map.
- **Edges.** Text, pins and icons start and end on the column's edges as drawn, not as boxes. Glass sits on the screen margin.
- Wherever stops are listed, every word shares the column with the city names.
- The preview is always a 9:16 frame at its real aspect ratio.

## Motion in the film

It moves like a camera on an aircraft: it carries weight, so nothing starts, stops or turns suddenly.

- **Hold.** At each stop the camera sits close, pitched about 52 degrees, and the name of the place fades in.
- **Launch.** The vehicle grows in and gathers speed, holds a steady pace, then slows into the stop. The camera pulls out before it is up to speed. The field of view widens by up to 6 degrees.
- **Chase.** The camera starts well to one side and swings slowly toward the tail, so the vehicle is seen in the round. The side alternates each leg.
- **Turns.** The turn toward the next city begins before the vehicle arrives and ends after the next one is away. It never passes 100 degrees a second, and a test holds it there.
- **Planes** pull the camera back and climb, so long legs show the curve of the earth. Ground and sea vehicles stay low. They pitch and bank as they climb and settle, and fold their wheels away. Boats heel and lift to the swell, and leave a wake.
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

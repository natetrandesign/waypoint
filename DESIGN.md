# Design

## Intent

A globe with real relief hanging in a near-black sky with stars. The land is a deep leaf green with lit and shaded slopes, bare rock and snow. The sea is a clear blue. Lime marks the route and the place it leads to. Calm when the camera holds on a stop, fast when it moves.

The interface is frosted glass lying on the map: pale, see-through panels and pills, navy ink, heavy headings and plenty of empty space. On a phone the map is the page and everything else floats over it. The film is the product, so the map is never fully covered.

## Colour

All colours are OKLCH so lightness stays even across hues. The sea and land sit about 78 degrees apart on the hue wheel at similar lightness, which is why they read as a pair. The accent is a near white yellow that sits opposite the ink blue.

| Token | OKLCH | Use |
| --- | --- | --- |
| Navy | 0.21 0.04 255 | Editor text, primary button, chosen mode |
| Canvas | 0.965 0.012 90 | Page background |
| Field | 0.925 0.014 90 | Search field, segmented control tray |
| Ink muted | 0.44 0.03 255 | Secondary text |
| Highlight | 0.95 0.07 98 | Active search result, dragged stop |
| Warn ink | 0.4 0.075 75 | Leg warnings |
| Error ink | 0.45 0.14 28 | Errors only |
| Film sea | 0.8 0.075 232 | Ocean |
| Film land | 0.7 0.115 143 | Lowland. Forest 0.53 0.105 147, high ground 0.66 0.055 70, rock 0.56 0.02 75, snow 0.985 0.008 220 are painted over it from the height and cover maps |
| Lime | 0.93 0.2 121 | Route line, pins, destination beacon, vehicle trim. In the editor: the chosen transport mode and the play button |
| Leaf deep | 0.56 0.15 143 | The thin line between two stops in the editor |
| Film sky | 0.12 0.028 262 to 0.18 0.045 255 | Sky behind the globe, and the page behind the film |
| Glass | 0.985 0.008 90 at 0.72 over the blurred picture | Frosted cards behind the words in the film. In the editor the same pale tint at 0.74 with a 26 px blur |
| Glass text | 0.21 0.04 255, muted 0.36 0.035 255 | Words on the frosted cards |
| Atmosphere | 0.86 0.07 232 | Thin blue rim around the globe |

The film values live in `src/scene/palette.ts`, the editor values in `src/ui/styles.css`.

Rules:

- One accent. Lime means "the route" and "the thing you chose". Text is never lime: lime is a fill with navy on it.
- No pure white and no pure black.
- Text on the film is navy and sits on a frosted card: the picture behind it blurred, under a pale tint, with a thin bright edge. Cards are only as big as their words. Pills on a card are navy with light text. Measured contrast of the smallest text on a card is 5.5 to 1 or better on the sample trip.
- While a leg plays, the rest of that leg is drawn as a faint lime line and a beam of light with a turning marker and ground rings stands on the destination, so the eye can see where the vehicle is going.
- Stop names on the closing map have a dark outline, because they sit on the map itself.
- The sea is shaded by the sun with a soft glint. The land is lit at two sizes of slope, valleys are shaded, and fine creases appear near the camera. Nothing dark is laid over the middle of the frame.
- A second palette, Dusk, exists in the tuning panel. Daylight is the default and the only one tested.

## Type

- **National Park** (drawn from US trail signs) for the wordmark, the trip title, city names and big numbers, at weight 750 to 800. Headings are large: 34 px for the trip title on a phone.
- **Overpass** (highway sign lettering) for everything else, at weights 450 (body) and 600 (labels and buttons).
- Both are self-hosted. The site's content security policy does not allow font CDNs.

## Spacing

One scale: 2, 4, 8, 12, 16, 24, 32 px (`--s-0` to `--s-6`). Every padding, gap and margin in the stylesheet is one of these. Control heights are 40 and 32 px with a mouse and 44 px on touch screens.

## Shape and depth

- Controls are pills. Panels, the film frame and the dialog have 28 px corners, fields 14 px.
- Stops have no cards. On a phone the whole itinerary is one frosted sheet over the map. Space does the grouping inside it.
- Floating pieces (the pills, the tab tray, the sheet, the dialog) carry one soft shadow and a thin bright edge. Nothing else has a shadow.
- Blur is only used on pieces that stay still over a still picture. The film itself is never under a live blur.

## Layout

- Desktop: editor on the left in a fixed column, preview on the right, one primary action (Export video) top right.
- Under 900 px the map fills the screen. Trip shows the finished route behind a frosted sheet that slides up over it. Video shows the film on black. The wordmark, Export and a two pill tab tray at the thumb float over both. The phone is the first screen this is designed for.
- The preview is always a 9:16 frame at its real aspect ratio.

## Motion

The signature effect is the handoff between holding and moving.

- **Hold.** At each stop the camera sits close, pitched about 52 degrees, and the arrival card fades in.
- **Launch.** The field of view widens by up to 16 degrees and radial speed streaks appear as the vehicle accelerates. This is the whoosh.
- **Chase.** The camera follows from behind and about 24 degrees to one side. The side alternates each leg so two legs in a row never look the same.
- **Planes** pull the camera back and climb, so long legs show the curve of the earth. Ground and sea vehicles stay low.
- **Intro and outro.** The film opens on the whole globe and dives in. It ends pulled back far enough to fit the whole route, with the title and totals.
- Camera distance moves on a log scale and is tested for continuity so there are no jumps between segments.
- `prefers-reduced-motion` stops the preview from autoplaying. The export is unchanged because the video is the thing the user asked for.

Tunable values live in `DEFAULT_TUNING` in `src/scene/timeline.ts` and can be changed live with `?tune`.

## Content rules

- Sentence case. Plain verbs on buttons: "Export video", "Sort stops by date", "Load the sample trip".
- No emoji and no decorative symbols anywhere, in the editor or the film.
- Warnings say what is true and stop. "This boat leg runs mostly over land."
- Dates read "May 6, 2026". Ranges read "May 3 to 18, 2026".
- Distances are whole miles with a thousands separator.

## Components

| Component | Notes |
| --- | --- |
| Stop row | Grip, number, name, country, date field, remove. The grip is a real button and works with space and arrow keys |
| Mode picker | Four radio buttons shown as round pictograms only. The chosen one is lime. Each has a hidden name for screen readers and a tooltip |
| Place search | Combobox with arrow key selection. Enter adds the top result |
| Preview | Play or pause, restart, scrubber, timecode, clip length slider |
| Export dialog | Ready, running with progress and cancel, done with playback and download, error |

## Acceptance checks

- [ ] Land, sea and accent are distinguishable in greyscale
- [ ] Every text block on the film is readable over both land and sea
- [ ] Nothing on the film sits in the top 12% or bottom 15% where Instagram draws its own interface
- [ ] No two neighbouring legs use the same camera side
- [ ] Tab order in the editor follows the visual order
- [ ] No emoji, no arrows used as decoration

The safe area check is not verified against a real Instagram upload yet.

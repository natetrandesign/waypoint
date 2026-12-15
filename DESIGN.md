# Design

## Intent

A pastel globe hanging in a near-black sky with stars. The blue sea and green land are the brightest things in the frame, so the eye goes to the map. Pale yellow marks anything the eye should follow. Calm when the camera holds on a stop, fast when it moves.

The editor stays out of the way: warm paper, navy ink, no boxes inside boxes. The film is the product, so the preview gets the most space.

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
| Film sea | 0.83 0.065 230 | Ocean |
| Film land | 0.875 0.085 152 | Land. Each country shifts a little so borders read without heavy lines |
| Film accent | 0.975 0.075 100 | Route line, pins, city dots, vehicle trim |
| Film sky | 0.12 0.028 262 to 0.18 0.045 255 | Sky behind the globe, and the bands behind text |
| Film text | 0.97 0.02 98 | Words on the dark bands |
| Atmosphere | 0.86 0.07 232 | Thin blue rim around the globe |

The film values live in `src/scene/palette.ts`, the editor values in `src/ui/styles.css`.

Rules:

- One accent. Yellow means "the route". It is never used for decoration in the editor.
- No pure white and no pure black.
- Text on the film is light and sits on a dark band in the sky colour, with a few stars, at up to 0.9 opacity. The band is only as tall as the words on screen need. The date pill is light with navy text.
- Stop names on the closing map have a dark outline, because they sit on the map itself.
- The sea is shaded by the sun with a soft glint, and the land keeps its hill shading and contour lines. Nothing dark is laid over the middle of the frame.
- A second palette, Dusk, exists in the tuning panel. Daylight is the default and the only one tested.

## Type

- **National Park** (drawn from US trail signs) for the wordmark, the trip title, city names and big numbers, at weight 600 to 700.
- **Overpass** (highway sign lettering) for everything else, at weights 450 (body) and 600 (labels and buttons).
- Both are self-hosted. The site's content security policy does not allow font CDNs.

## Spacing

One scale: 2, 4, 8, 12, 16, 24, 32 px (`--s-0` to `--s-6`). Every padding, gap and margin in the stylesheet is one of these. Control heights are 40 and 32 px with a mouse and 44 px on touch screens.

## Shape and depth

- Corners are small: 8 px on the stage and dialog, 4 to 6 px on controls.
- The editor has no panel around it and stops have no cards. Space and one rule under the title do the grouping.
- No shadows except the dialog. A hairline where two same colour surfaces meet.

## Layout

- Desktop: editor on the left in a fixed column, preview on the right, one primary action (Export video) top right.
- Under 900 px, Trip and Video are two tabs and each takes the whole screen. The phone is the first screen this is designed for.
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
| Mode picker | Four radio buttons shown as pictograms only. The chosen one is filled. Each has a hidden name for screen readers and a tooltip |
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

# Design

## Intent

A soft daytime globe you would want to look at for thirty seconds. Pastel sea and land, pale butter yellow for anything the eye should follow, deep ink for text. Calm when the camera holds on a stop, fast when it moves.

The editor stays out of the way. The film is the product, so the preview gets the most space and the only saturated colour.

## Colour

All colours are OKLCH so lightness stays even across hues. The sea and land sit about 78 degrees apart on the hue wheel at similar lightness, which is why they read as a pair. The accent is a near white yellow that sits opposite the ink blue.

| Token | OKLCH | Use |
| --- | --- | --- |
| Sea | 0.83 0.065 230 | Ocean, field tint in the editor |
| Leaf | 0.875 0.085 152 | Land. Each country shifts a little in lightness and hue so borders read without heavy lines |
| Sun | 0.975 0.075 100 | Route line, pins, city dots, vehicle trim, the one accent |
| Canvas | 0.975 0.022 98 | Page background, sky top, haze |
| Ink | 0.29 0.045 235 | Text, primary button, pills |
| Ink muted | 0.47 0.035 235 | Secondary text |
| Warn ink | 0.42 0.08 75 | Leg warnings |
| Error ink | 0.47 0.14 28 | Errors only |

Rules:

- One accent. Yellow means "the route". It is never used for decoration in the editor.
- No pure white and no pure black.
- Text on the film always sits on a soft scrim or an ink pill so it holds over any part of the map.
- A second palette, Dusk, exists in the tuning panel. Daylight is the default and the only one tested.

## Type

- **Instrument Serif** for the wordmark, the trip title, city names and big numbers. It gives the film a travel journal feel.
- **Hanken Grotesk** for everything else, at weights 450 (body), 650 (labels and buttons) and 300 (large quiet text).
- On the film, labels are small uppercase with tracking. Names are large serif.

## Shape and depth

- Panels use a 24px radius with 12px padding. Inner cards use 12px, so the curves stay concentric.
- Buttons, mode pickers and date fields are full pills.
- Shadows are two soft layers in ink at low opacity. No hard borders except a hairline where two same colour surfaces meet.
- Depth in the editor comes from a three step tint ladder (canvas, surface, tint), not from lines.

## Layout

- Desktop: editor on the left in a fixed column, preview on the right, one primary action (Export video) top right.
- Under 900px the preview stacks above the editor.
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
- Distances are whole kilometres with a thousands separator.

## Components

| Component | Notes |
| --- | --- |
| Stop row | Grip, number, serif name, country, date field, remove. The grip is a real button and works with space and arrow keys |
| Mode picker | Four radio buttons styled as one segmented pill with icon and label |
| Place search | Combobox with arrow key selection. Enter adds the top result |
| Preview | Play or pause, restart, scrubber, timecode |
| Export dialog | Ready, running with progress and cancel, done with playback and download, error |

## Acceptance checks

- [ ] Land, sea and accent are distinguishable in greyscale
- [ ] Every text block on the film is readable over both land and sea
- [ ] Nothing on the film sits in the top 12% or bottom 15% where Instagram draws its own interface
- [ ] No two neighbouring legs use the same camera side
- [ ] Tab order in the editor follows the visual order
- [ ] No emoji, no arrows used as decoration

The safe area check is not verified against a real Instagram upload yet.

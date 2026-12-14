# Project brief

## User

Someone who just got back from a trip and wants to post a recap. They have the stops and rough dates in their head or their camera roll. They are on a laptop, they are not a video editor, and they want something to post tonight.

## Task

Go from a list of places to a vertical video they would post, in one sitting, without reading instructions.

## The question this prototype answers

Can a first-time user build a five stop trip and export a video they would share, in under five minutes, with no help?

That is a target. It has not been measured with real users yet.

## What must be true

1. Adding a stop takes one search and one keypress.
2. The mode for each leg is visible and changeable in one click.
3. Dates are editable, and moving a stop or a date never loses data.
4. The preview is the video. What plays is what exports.
5. The film reads with the sound off: where we are, where we are going, when.

## States covered

| State | What the user sees |
| --- | --- |
| Empty | A spinning globe, a search field and a "Load the sample trip" button |
| One stop | The stop on the globe and a hint to add a second |
| Normal | Stop list with a mode picker between stops, live preview |
| Dates out of order | A notice naming the stop, with "Sort stops by date" |
| Leg does not suit the mode | A one line warning under the leg (boat over land, car or train over water) |
| No search result | "No city found" with a suggestion to try the nearest larger town |
| Exporting | Progress with a cancel button |
| Export done | The video playing in the dialog and a download button |
| Export not supported | A plain message naming the browsers that work |
| Reduced motion | Preview does not autoplay |

## Out of scope for version one

- Accounts, saving trips to a server, sharing links
- Real road, rail or ferry routing
- Photos or video clips inside the film
- Music and sound effects
- Landscape and square formats
- More vehicles than plane, car, train and boat
- A mobile editor polished enough to be the main way in (it works, it is not the focus)

## Evidence status

| Claim | Status |
| --- | --- |
| Unit tests for math, places, trip state and timeline | 23 pass |
| Type check and production build | Pass |
| Sample trip renders start to finish in Chrome | Checked by eye, still frames |
| Export produces a playable 1080 by 1920 MP4 | Checked once in Chrome, 34 s film, 33.8 MB |
| Add stop, change mode, sort by date, warnings | Checked in the browser |
| Keyboard reorder | Works with scripted key events, not yet with a real keyboard or screen reader |
| Motion feels smooth at full speed | Not verified, only stills were reviewed |
| Safari, Firefox, phones | Not tested |
| Instagram accepts the file as is | Not tested |
| Five minute target with real users | Not tested |

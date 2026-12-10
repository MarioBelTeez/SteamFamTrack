# Start screen chart: real family, avatars in bars (design)

Date: 2026-12-10. Status: approved by Mario in chat (mockup shown).

## Intent
The sample "Games added to the family" chart on the start screen reads as AI clip art, mainly because of the emoji faces. Replace it with the real Abou Ali family so it looks like the product, and drop header filler.

## Goals
- Sample family = Abou Ali, real Steam names and profile pictures, counts from the contribution board "Total" column, sorted high to low: MarioBelTeez 68, adam_bel_khara 48, hello33368 43, Smoky 28, Amo 23, Rocker6600 20.
- Bars: flat colors, square corners. First (MVP) bar gold with an "MVP" label above it; middle three in the theme accent; last two red, with "bro..." above the lowest.
- Each profile picture sits inside its bar at the bottom, count at the top.
- Link preview image (`src/app/opengraph-image.tsx`) shows the same chart.
- Remove the header "LIVE STEAM API" badge and the "MAX 6 SLOTS // REAL-TIME STEAM PRICING" line.

## Non-goals
- No live data: the sample is a static snapshot.
- No change to the start screen copy, buttons, layout or the feature cards.

## Constraints
- Avatars are downloaded once into `public/sample-family/` (no runtime Steam calls; the OG renderer reads them from disk).
- Mario confirmed his friends are fine being shown, including Amo and Rocker6600 as the red bars.
- No em-dashes in copy.

## Approaches
1. Steam-style initial tiles: rejected after Mario asked for real profile pictures.
2. No faces: rejected, loses the "who's slacking" joke.
3. **Real avatars inside the bars (picked by Mario):** matches the signed-in product.

## Left to the builder
Exact sizes per breakpoint, how the OG renderer loads the images, whether the faces/crown helpers are deleted (they are unused afterwards: delete them).

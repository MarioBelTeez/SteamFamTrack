# Start Screen Extra Elements

**Why:** the start screen still read as bland after the chart redesign. Mario wants more elements around it, in the same style as the headline copy (tilted display font, hard offset shadow, slanted color banners), not just a restyled graph.

**Picked from the Canvas mockup (2, 3, 5):**

1. **Stickers on the sample chart.** Three tilted badges with a hard dark offset shadow, stamped in after the bars grow:
   - theme red (top left): `230 GAMES` / `shared by 6 people` (sum of the sample family)
   - gold (top right, small): `MVP CARRIES 30%` (MVP's share of the sample library; `6/6 seats` was dropped as obvious to anyone on a Steam Families site)
   - white (bottom right): `SEAT FREE IN 23 DAYS` / `Rocker6600's lock ends` (static: the whole card is labelled a sample)
2. **Two crossing banners** between the hero and the feature cards, full viewport width, slanted opposite ways, scrolling slowly in opposite directions. Theme red band and a white band. Text is site facts only: shared library, who owns what, who's carrying, seats lock for a year, know when they open, find a family, free. Reduced motion: static.
3. **Feature cards:** big outlined `01/02/03` numerals behind each card, titles in the display font with a theme red offset shadow and a slight tilt. Body copy unchanged.

**Cut after seeing it live:** the crossing banners and the 230 games / seat-free stickers. Only the gold `MVP CARRIES 30%` sticker stays.

**Rejected:** background ghost word (hurts headline legibility on phones), game shelf (adds a whole section).

**Constraints:** follow the theme variables (`bt-red`, accent) so every theme works; no horizontal scroll on phones; no em-dashes in copy; decorative elements are `aria-hidden`.

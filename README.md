# Kadenz meme generator

A single static web page: a flight case lid with a chart made of gaffer tape. Change the
title, the five labels and values and the source line, then share, download or copy the
picture as a PNG in feed (1080 x 1350) or story (1080 x 1920) format. Choose how worn the
case is, the pen, the handwriting and the colour of the label tape. The interface is German or English.

Plain JavaScript (ES modules), no framework, no build step. Everything happens in your
browser: no upload, no cookies, no storage, no analytics, no requests to other hosts.

## Run

    python3 -m http.server --directory site

Then open http://localhost:8000. Opening `index.html` as a file does not work, because
browsers do not load ES modules that way.

## Test

    npm ci
    npm test            # pure logic, node --test
    npm run test:e2e    # Playwright, Chromium

If Chromium for Playwright is missing: `npx playwright install chromium`.

## How the picture is built

`site/js/rack.js` draws on a canvas, in this order:

1. the empty flight case (`img/case-*.webp`),
2. the title in Antonio, sprayed through a stencil (`stencil.js`),
3. per row: a strip of tape cut (never stretched) to the length of the value, the number,
   and the label on white or black tape (`pen.js`),
4. the lead lying across the lid (`img/cable-*.webp`),
5. the source line and a sticker with `kadenz.live` and the end repeat of the Kadenz logo
   (`sticker.js`).

If a picture layer is missing, a plain shape is drawn instead. If the last bar would run into
the sticker, all bars are shortened by the same factor.

**Stencil.** The bridges are found on the letter itself: every closed part has to be held by
the plate, otherwise it would fall out. Then comes the wear: scratches, rubbed paint, a
ratchet strap, a label that was pulled off. It belongs to the case and not to the text, so it
stays where it is while you type. Scratches in the photo also go through the paint. The paint
has a little body: its edges catch the light from the upper left and throw a thin shadow. The
three degrees are set in `WEAR`, here and in `sticker.js`.

**Pen and hand.** The capitals are drawn as pen movements, with up to four forms per letter
(`lettering.js`); the same form never comes twice in a row. A hand (`HANDS`: quick, neat,
loose) sets slant, width, spacing and how far a stroke misses its place. A pen (`PENS` in
`pen.js`: fine, fat, white paint marker) sets the line, which stays even and has round ends.
The room between two letters follows their outlines, a letter typed as a capital at the start
of a word gets taller, and the last letters get tight when the tape runs out. White paint
needs black tape, so choosing the one brings the other along (`choose` in `rack.js`).

All chance comes from seeded numbers (`noise.js`), so the same text always gives the same
picture. The picture is redrawn at most once per frame, and only the pieces that changed are
made again.

## Deployment

`.github/workflows/pages.yml` publishes the `site` folder to GitHub Pages from `main`,
after the tests have passed. It is started by hand. In the repository settings, set the Pages source to
"GitHub Actions".

The page asks search engines not to index it (`noindex`). Its footer says that GitHub hosts
it; change that sentence if you host it elsewhere.

## License and rights

The code is under the MIT license, see `LICENSE`.

Not covered by it: the pictures in `site/img`, the name Kadenz and the logo. They belong
to Kadenz. If you run your own version, use your own pictures and your own name.

The fonts Antonio and Inter are under the SIL Open Font License 1.1; the licence texts are
next to the font files in `site/fonts`.

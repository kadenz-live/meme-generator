# Kadenz meme generator

A single static web page: a flight case lid with a chart made of gaffer tape. Change the
title, the five labels and values and the source line, then share, download or copy the
picture as a PNG in feed (1080 x 1350) or story (1080 x 1920) format. The interface is
German or English.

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
2. the title in Antonio, with stencil bridges through the closed letters: they get no paint,
   so the case shows through,
3. per row: a strip of tape cut (never stretched) to the length of the value, the number,
   and the label on black tape,
4. the lead lying across the lid (`img/cable-*.webp`),
5. the source line and the `kadenz.live` watermark with the end repeat of the Kadenz logo.

The hand-written capitals are single strokes defined in `site/js/lettering.js`. Their
slight unsteadiness is seeded, so the picture does not flicker while you type. If the last
bar would run into the watermark, all bars are shortened by the same factor.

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

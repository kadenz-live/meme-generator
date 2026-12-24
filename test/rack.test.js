import assert from "node:assert/strict";
import { test } from "node:test";
import { TEXTS, pickLanguage, translate } from "../site/js/i18n.js";
import { HANDS, forms, signs } from "../site/js/lettering.js";
import { noiseTile } from "../site/js/noise.js";
import { INKS, PENS, layoutText, writeText } from "../site/js/pen.js";
import { CAMPAIGN, LOOK, OPTIONS, SIZES, WATERMARK, WATERMARK_GAP, barLength, barUnit, choose, clampValue, cutTape, renderRack, stickerBox } from "../site/js/rack.js";
import { counters, titleLayout } from "../site/js/stencil.js";

/** Records what is drawn; glyphs are half as wide as the font size. */
function fakeContext(canvas = {}) {
  const texts = [];
  const images = [];
  const points = [];
  const filled = [];
  const known = {
    canvas,
    font: "",
    measureText(text) {
      return { width: text.length * Number(/(\d+)px/.exec(this.font)[1]) * 0.5 };
    },
    fillText: (text) => texts.push(text),
    drawImage: (...call) => images.push(call),
    moveTo: (x, y) => points.push([x, y]),
    lineTo: (x, y) => points.push([x, y]),
    fillRect(...box) {
      filled.push([this.fillStyle, ...box]);
    },
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  // Every other drawing command does nothing.
  const ctx = new Proxy(known, { get: (target, name) => (name in target ? target[name] : () => undefined) });
  return { ctx, texts, images, points, filled };
}

/** Canvases that the modules make for themselves. */
const sheets = [];
globalThis.document = {
  createElement() {
    const canvas = {};
    const fake = fakeContext(canvas);
    canvas.getContext = () => fake.ctx;
    sheets.push(fake);
    return canvas;
  },
};

/** Boxes [left, top, right, bottom] of the pieces that are laid on the picture at their own size. */
const pieces = (images) =>
  images.filter((call) => call.length === 3).map(([canvas, x, y]) => [x, y, x + canvas.width, y + canvas.height]);

const long = "Veranstaltungstechnikerin ".repeat(3).trim();
const sizes = Object.keys(SIZES);

test("keeps the dots on every umlaut, also when typed as combining marks", () => {
  const strokes = (text) => {
    sheets.length = 0;
    const layout = layoutText(text, 40, 400, 1, PENS.fine, HANDS.neat);
    writeText({ layout, x: 0, y: 0, pen: PENS.fine, ink: INKS.black, seed: 1 });
    const { points } = sheets[0];
    return { count: points.length, top: Math.min(...points.map(([, y]) => y)) };
  };
  for (const [umlaut, plain] of [["Ä", "A"], ["Ö", "O"], ["Ü", "U"], ["ä", "a"], ["ö", "o"], ["ü", "u"]]) {
    assert.ok(strokes(umlaut).count > strokes(plain).count, umlaut);
    assert.ok(strokes(umlaut).top < strokes(plain).top, umlaut);
    assert.deepEqual(strokes(umlaut.normalize("NFD")), strokes(umlaut));
  }
});

const written = (text) => signs(text).map(({ c }) => c).join("");

test("keeps the sharp s among the capitals", () => {
  assert.equal(written("Straße"), "STRAẞE");
  assert.deepEqual(signs("ẞ"), signs("ß"));
});

test("makes only typed capitals at the start of a word taller", () => {
  const big = (text) => signs(text).filter((sign) => sign.big).map(({ c }) => c).join("");
  assert.equal(big("Kabel, das nicht geht"), "K");
  assert.equal(big("KABEL XLR 10 M"), "KXM");
  assert.equal(big("„Übung“ A\u0308"), "ÜÄ");
});

test("writes accented letters without their own drawing without the accent", () => {
  assert.deepEqual(signs("é ç ñ"), signs("e c n"));
  assert.deepEqual(signs("so…"), signs("so..."));
  assert.deepEqual(signs("Łø"), signs("Lo"));
});

test("has a drawing for every character of the start text and the umlauts", () => {
  const all = [...CAMPAIGN.labels, CAMPAIGN.source, "ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜß0123456789!?-+&/%()=@#*€.,:;'\"„“–"].join("");
  for (const [name, hand] of Object.entries(HANDS)) {
    for (const { c } of signs(all.replace(/ /g, ""))) {
      const ways = forms(c, hand);
      assert.ok(ways, `${name} ${c}`);
      assert.ok(ways.flat(2).every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)), `${name} ${c}`);
    }
  }
});

test("writes neighbours of the same letter differently, but the same text always alike", () => {
  for (const [name, hand] of Object.entries(HANDS)) {
    for (const c of "EANRSTILOD01") assert.ok(forms(c, hand).length >= 3, `${name} ${c}`);
    const write = () => layoutText("EEEE", 40, 784, 1, PENS.fine, hand).items.map(({ strokes }) => strokes);
    const letters = write();
    for (let i = 1; i < letters.length; i += 1) assert.notDeepEqual(letters[i], letters[i - 1]);
    assert.deepEqual(write(), letters);
  }
});

test("leaves the letters that are already there alone while more is typed", () => {
  const strokes = (text) => layoutText(text, 40, 784, 1, PENS.fine, HANDS.quick).items.map((item) => item.strokes);
  assert.deepEqual(strokes("Kabel").slice(0, 3), strokes("Kab"));
});

test("brings white paint and black tape together", () => {
  assert.deepEqual(choose(LOOK, { pen: "paint" }), { ...LOOK, pen: "paint", tape: "black" });
  assert.deepEqual(choose({ ...LOOK, pen: "paint", tape: "black" }, { tape: "white" }), LOOK);
  assert.deepEqual(choose(LOOK, { pen: "thick" }), { ...LOOK, pen: "thick" });
  assert.deepEqual(choose(LOOK, { tape: "black" }), { ...LOOK, tape: "black" });
});

test("clamps values to whole numbers from 0 to 100", () => {
  assert.deepEqual([-5, 0, 49.6, 100, 900, "12", "", "abc", undefined].map(clampValue), [0, 0, 50, 100, 100, 12, 0, 0, 0]);
  assert.equal(barLength(900), barLength(100));
  assert.ok(barLength(0) > 0);
  assert.ok(Math.abs(barLength(50) - 340) < 1e-9);
});

test("shortens all bars alike only when the last one would reach the sticker", () => {
  assert.equal(barUnit(3, 260), 6.8);
  const unit = barUnit(100, 260);
  assert.ok(unit < 6.8);
  assert.ok(112 + barLength(100, unit) < 930 - 260 - 24);
});

for (const size of sizes) {
  // Shared, so that the title is sprayed only once.
  const sprayed = {};
  for (const [pen, hand] of OPTIONS.pen.flatMap((pen) => OPTIONS.hand.map((hand) => [pen, hand]))) {
    const full = { title: long, labels: Array(5).fill(long), values: Array(5).fill(100), source: long };

    test(`keeps the sticker clear of bars and writing in the ${size} picture, ${pen} pen, ${hand} hand`, () => {
      sheets.length = 0;
      const { ctx, images, points } = fakeContext();
      renderRack(ctx, size, { ...full, title: "" }, {}, { ...LOOK, pen, hand });
      const { shift } = SIZES[size];
      const { left, right, top, bottom } = stickerBox(ctx);
      assert.ok(right <= 965, "inside the frame of the case");
      const bars = points.filter(([x, y]) => x < left && y >= 1112 + shift && y <= 1194 + shift).map(([x]) => x);
      assert.ok(Math.max(...bars) < left - WATERMARK_GAP);
      // The sticker comes last; labels and the source line start further left.
      const [value, ...others] = pieces(images).slice(0, -1).filter(([x, y]) => x > 250 && y > 1036 + shift);
      assert.equal(others.length, 0);
      // The sheet of a value has 47 + 14 px of empty room on its right.
      assert.ok(value[2] - 61 <= left - WATERMARK_GAP / 2, `${value[2] - 61} ${left}`);
      // It may lie on the edge of the tape above and below, but not on the writing.
      assert.ok(top >= 1036 + 70 - 15 && bottom <= 1202 + 11);
      assert.ok(sheets.some(({ texts }) => texts.includes(WATERMARK)));
    });

    test(`keeps long text inside the case in the ${size} picture, ${pen} pen, ${hand} hand`, () => {
      const { ctx, images } = fakeContext();
      renderRack(ctx, size, full, sprayed, { ...LOOK, pen, hand });
      const { width, height } = SIZES[size];
      const boxes = pieces(images);
      assert.equal(boxes.length, 13, "title, five values, five labels, source, sticker");
      for (const [left, top, right, bottom] of boxes) assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height);
      const strips = images.filter(([canvas]) => [64, 66, 70, 44].includes(canvas.height));
      assert.equal(strips.length, 6);
      for (const [canvas, x] of strips) assert.ok(x + canvas.width <= 931, `${x + canvas.width}`);
    });
  }
}

test("finds the parts that would fall out of a stencil", () => {
  const letter = (rows) => counters(Uint8Array.from(rows.join(""), (c) => (c === "#" ? 255 : 0)), rows[0].length, rows.length);
  const ring = ["..........", ".########.", ".#......#.", ".#......#.", ".########.", ".........."];
  assert.equal(letter(ring).length, 1);
  assert.equal(letter(ring.with(3, "........#.")).length, 0);
});

test("goes back to the first choice when a look names one that is gone", () => {
  assert.deepEqual(choose({ ...LOOK, hand: "loose", pen: "dry" }, {}), LOOK);
  const { ctx, images } = fakeContext();
  renderRack(ctx, "feed", { ...CAMPAIGN, title: "" }, {}, { ...LOOK, hand: "loose" });
  assert.equal(images.length, 12);
});

test("draws a picture without any layer, with every choice", () => {
  for (const wear of OPTIONS.wear) {
    for (const pen of OPTIONS.pen) {
      for (const tape of OPTIONS.tape) {
        const { ctx, images } = fakeContext();
        renderRack(ctx, "feed", CAMPAIGN, {}, { ...LOOK, wear, pen, tape });
        assert.equal(images.length, 13, "title, five values, five labels, source, sticker");
      }
    }
  }
});

test("makes only the piece again that has changed", () => {
  const layers = {};
  const draw = (chart, look = LOOK, size = "feed") => {
    const { ctx, images } = fakeContext();
    renderRack(ctx, size, chart, layers, look);
    return images.map(([canvas]) => canvas);
  };
  const changed = (before, after) => after.filter((canvas) => !before.includes(canvas)).length;
  const start = draw(CAMPAIGN);
  assert.equal(changed(start, draw(CAMPAIGN)), 0);
  assert.equal(changed(start, draw({ ...CAMPAIGN, source: "Quelle: Bus." })), 1);
  assert.equal(changed(draw(CAMPAIGN), draw(CAMPAIGN, { ...LOOK, wear: "years" })), 2);
  assert.equal(changed(draw(CAMPAIGN), draw(CAMPAIGN, { ...LOOK, tape: "black" })), 6);
  assert.equal(changed(draw(CAMPAIGN), draw(CAMPAIGN, { ...LOOK, pen: "thick" })), 11);
  assert.equal(changed(draw(CAMPAIGN), draw(CAMPAIGN, { ...LOOK, hand: "neat" })), 11);
  assert.equal(changed(draw(CAMPAIGN), draw(CAMPAIGN, LOOK, "story")), 1);
});

test("starts with two festival summers, a fine pen, a quick hand and white tape", () => {
  assert.deepEqual(LOOK, { wear: "summers", pen: "fine", hand: "quick", tape: "white" });
});

test("levels the noise, so that a threshold is a share of the area", () => {
  const tile = noiseTile(64, [8, 16], 1);
  const share = tile.filter((value) => value > 0.9).length / tile.length;
  assert.ok(Math.abs(share - 0.1) < 0.01, `${share}`);
  assert.deepEqual(tile, noiseTile(64, [8, 16], 1));
});

test("fits the torn end of a strip to the height it has where it is cut", () => {
  const { ctx, images } = fakeContext();
  const edges = Array.from({ length: 1420 }, (_, x) => (x < 1200 ? { top: 0, thick: 160 } : { top: 20, thick: 80 }));
  cutTape(ctx, { width: 1420, height: 164, edges, end: { width: 82 } }, { x: 0, y: 0, w: 300, h: 164 });
  const [left, end] = images.map(([, ...rest]) => rest);
  assert.ok(left[2] > 300 - 82, "the strip runs on below the soft end");
  assert.deepEqual([end[5], end[7]], [-40, 328]);
});

test("shrinks a long label instead of leaving the case", () => {
  for (const pen of Object.values(PENS)) {
    assert.equal(layoutText("Gaffa", 40, 784, 1, pen, HANDS.quick).size, 40);
    const fitted = layoutText(long, 40, 784, 1, pen, HANDS.quick);
    assert.ok(fitted.size < 40);
    assert.ok(fitted.width <= 784.01);
    const [first, last] = [fitted.items[0], fitted.items.at(-1)];
    assert.ok(last.sx < first.sx, "it gets tight at the end");
  }
});

test("sets the title in two lines and shrinks long words", () => {
  const { ctx } = fakeContext();
  assert.equal(titleLayout(ctx, CAMPAIGN.title).lines.length, 2);
  assert.ok(titleLayout(ctx, long).size < titleLayout(ctx, "Gaffa").size);
});

test("gives dots on the second line of the title more room", () => {
  const { ctx } = fakeContext();
  const lead = (title) => {
    const { lines, baselines } = titleLayout(ctx, title);
    assert.equal(lines.length, 2);
    return baselines[1] - baselines[0];
  };
  assert.ok(lead("Was wir zum Proben brauchen Übung") > lead("Was wir zum Proben brauchen Ruhe"));
  assert.equal(lead("Was wir zum Proben brauchen Übung"), lead("Was wir zum Proben brauchen Übung".normalize("NFD")));
});

for (const w of [28, 300, 710]) {
  test(`cuts a bar to ${w} without stretching and keeps both torn ends`, () => {
    const { ctx, images } = fakeContext();
    cutTape(ctx, { width: 1420, height: 164 }, { x: 10, y: 0, w, h: 82 });
    for (const [, , , sourceWidth, , , , drawnWidth] of images) assert.ok(Math.abs(drawnWidth - sourceWidth / 2) < 1e-9);
    const [left, right] = images.map(([, ...rest]) => rest);
    assert.equal(left[0], 0);
    assert.equal(right[0] + right[2], 1420);
    assert.ok(Math.abs(right[4] + right[6] - (10 + w)) < 1e-9);
  });
}

test("speaks German and English with the same keys and falls back to English", () => {
  assert.deepEqual(Object.keys(TEXTS.de), Object.keys(TEXTS.en));
  assert.equal(pickLanguage(["de-CH", "en"]), "de");
  assert.equal(pickLanguage(["fr-FR", "de"]), "de");
  assert.equal(pickLanguage(["fr-FR"]), "en");
  assert.equal(translate("de", "fieldValue", { n: 2 }), "Wert 2");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { TEXTS, pickLanguage, translate } from "../site/js/i18n.js";
import { letter, letteringWidth } from "../site/js/lettering.js";
import { CAMPAIGN, SIZES, WATERMARK, WATERMARK_GAP, barLength, barUnit, clampValue, cutTape, labelLayout, renderRack, titleLayout, watermarkWidth } from "../site/js/rack.js";

/** Records what is drawn; glyphs are half as wide as the font size. */
function fakeContext() {
  const texts = [];
  const images = [];
  const points = [];
  const filled = [];
  const ctx = {
    font: "",
    measureText(text) {
      return { width: text.length * Number(/(\d+)px/.exec(this.font)[1]) * 0.5 };
    },
    fillText: (text) => texts.push(text),
    drawImage: (_image, ...rest) => images.push(rest),
    moveTo: (x, y) => points.push([x, y]),
    lineTo: (x, y) => points.push([x, y]),
    fillRect(...box) {
      filled.push([this.fillStyle, ...box]);
    },
    rect() {},
    clip() {},
    arc() {},
    beginPath() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
  };
  return { ctx, texts, images, points, filled };
}

const long = "Veranstaltungstechnikerin ".repeat(3).trim();
const sizes = Object.keys(SIZES);

test("keeps the dots on every umlaut, also when typed as combining marks", () => {
  const strokes = (text) => {
    const { ctx, points } = fakeContext();
    letter(ctx, text, 0, 100, 40, "#fff", 1);
    return { count: points.length, top: Math.min(...points.map(([, y]) => y)) };
  };
  for (const [umlaut, plain] of [["Ä", "A"], ["Ö", "O"], ["Ü", "U"], ["ä", "a"], ["ö", "o"], ["ü", "u"]]) {
    assert.ok(strokes(umlaut).count > strokes(plain).count, umlaut);
    assert.ok(strokes(umlaut).top < strokes(plain).top, umlaut);
    assert.equal(strokes(umlaut.normalize("NFD")).count, strokes(umlaut).count);
  }
});

test("writes sharp s and capital sharp s as SS", () => {
  assert.equal(letteringWidth("ß"), letteringWidth("SS"));
  assert.equal(letteringWidth("ẞ"), letteringWidth("SS"));
});

test("writes accented letters without their own drawing without the accent", () => {
  assert.equal(letteringWidth("é ç ñ"), letteringWidth("e c n"));
  assert.equal(letteringWidth("so…"), letteringWidth("so..."));
});

test("has a drawing for every character of the start text and the umlauts", () => {
  const space = letteringWidth(" ");
  const all = [...CAMPAIGN.labels, CAMPAIGN.source, "ÄÖÜ0123456789!?-+/%()"].join("");
  for (const character of all.replace(/ /g, "")) assert.notEqual(letteringWidth(character), space, character);
});

test("clamps values to whole numbers from 0 to 100", () => {
  assert.deepEqual([-5, 0, 49.6, 100, 900, "12", "", "abc", undefined].map(clampValue), [0, 0, 50, 100, 100, 12, 0, 0, 0]);
  assert.equal(barLength(900), barLength(100));
  assert.ok(barLength(0) > 0);
  assert.ok(Math.abs(barLength(50) - 355) < 1e-9);
});

test("shortens all bars alike only when the last one would reach the watermark", () => {
  assert.equal(barUnit(3, 260), 7.1);
  const unit = barUnit(100, 260);
  assert.ok(unit < 7.1);
  assert.ok(112 + barLength(100, unit) < 930 - 260 - 24);
});

for (const size of sizes) {
  test(`keeps the watermark area free in the ${size} picture`, () => {
    const { ctx, points, texts } = fakeContext();
    renderRack(ctx, size, { title: long, labels: Array(5).fill(long), values: Array(5).fill(100), source: long });
    const { shift } = SIZES[size];
    // Watermark: 74 px type and the sign of the logo, right edge 930, baseline 1182.
    ctx.font = "700 74px Antonio";
    const left = 930 - watermarkWidth(ctx);
    assert.ok(left < 930 - WATERMARK.length * 74 * 0.5);
    const inside = points.filter(([x, y]) => x > left - 8 && x <= 930 && y > 1182 - 74 + shift && y < 1190 + shift);
    assert.deepEqual(inside, []);
    const lastRow = points.filter(([, y]) => y >= 1112 + shift && y <= 1194 + shift).map(([x]) => x);
    assert.ok(Math.max(...lastRow) <= left - WATERMARK_GAP + 8);
    assert.equal(texts.at(-1), WATERMARK);
  });

  test(`keeps long text inside the ${size} picture`, () => {
    const { ctx, points } = fakeContext();
    renderRack(ctx, size, { title: long, labels: Array(5).fill(long), values: Array(5).fill(100), source: long });
    for (const [x, y] of points) {
      assert.ok(x >= 0 && x <= SIZES[size].width, `x ${x}`);
      assert.ok(y >= 0 && y <= SIZES[size].height, `y ${y}`);
    }
  });
}

test("leaves the stencil bridges unpainted instead of painting them over", () => {
  const { ctx, filled } = fakeContext();
  const strip = { image: {}, width: 1420, height: 164 };
  renderRack(ctx, "feed", { ...CAMPAIGN, title: "ABDOPQR 04689" }, { case: { feed: {} }, bars: Array(5).fill(strip), label: strip });
  // Only the two lines of the logo sign are plain rectangles.
  assert.deepEqual(filled.map(([color]) => color), ["#c8a56f", "#c8a56f"]);
});

test("fits the torn end of a strip to the height it has where it is cut", () => {
  const { ctx, images } = fakeContext();
  const edges = Array.from({ length: 1420 }, (_, x) => (x < 1200 ? { top: 0, thick: 160 } : { top: 20, thick: 80 }));
  cutTape(ctx, { width: 1420, height: 164, edges, end: { width: 82 } }, { x: 0, y: 0, w: 300, h: 164 });
  const [left, end] = images;
  assert.ok(left[2] > 300 - 82, "the strip runs on below the soft end");
  assert.deepEqual([end[5], end[7]], [-40, 328]);
});

test("shrinks a long label instead of leaving the case", () => {
  assert.equal(labelLayout("Gaffa", 146, 40).cap, 40);
  const fitted = labelLayout(long, 146, 40);
  assert.ok(fitted.cap < 40);
  assert.ok(146 + fitted.width <= 930.01);
});

test("sets the title in two lines and shrinks long words", () => {
  const { ctx } = fakeContext();
  assert.equal(titleLayout(ctx, CAMPAIGN.title).lines.length, 2);
  assert.ok(titleLayout(ctx, long).size < titleLayout(ctx, "Gaffa").size);
});

for (const w of [28, 300, 710]) {
  test(`cuts a bar to ${w} without stretching and keeps both torn ends`, () => {
    const { ctx, images } = fakeContext();
    cutTape(ctx, { width: 1420, height: 164 }, { x: 10, y: 0, w, h: 82 });
    for (const [, , sourceWidth, , , , drawnWidth] of images) assert.ok(Math.abs(drawnWidth - sourceWidth / 2) < 1e-9);
    const [left, right] = images;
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

/**
 * The flight case with the gaffer tape chart, rebuilt on a canvas.
 * Layers: empty case, sprayed title, tape strips with torn ends, lettering, sticker.
 * All positions are in picture pixels (1080 wide).
 */
import { HANDS } from "./lettering.js";
import { seeded, sheet } from "./noise.js";
import { INKS, PENS, layoutText, writeText } from "./pen.js";
import { sprayTitle } from "./stencil.js";
import { makeSticker, stickOn } from "./sticker.js";

export const SIZES = {
  /** `shift`: how far the case sits lower than in the feed picture. */
  feed: { width: 1080, height: 1350, shift: 0 },
  story: { width: 1080, height: 1920, shift: 214 },
};

export const WATERMARK = "kadenz.live";
const WATERMARK_SIZE = 74;
export const ROWS = 5;

/** The text of the campaign picture. Not translated: it is the picture. */
export const CAMPAIGN = {
  title: "Was Bands zum Gig mitbringen",
  labels: ["Kabel, das geht", "Kabel, das nicht geht", "„Hab ich im Auto“", "Gaffa", "Stimmgerät"],
  values: [12, 88, 64, 100, 3],
  source: "Quelle: jede Tontechnikerin, jeden Abend.",
};

/** The choices of the visitor, the first of each being the one that is set at the start. */
export const OPTIONS = {
  wear: ["summers", "shows", "years"],
  pen: ["fine", "thick", "paint"],
  hand: ["quick", "neat"],
  tape: ["white", "black"],
};
export const LOOK = Object.fromEntries(Object.entries(OPTIONS).map(([name, values]) => [name, values[0]]));

/** Only choices that exist; anything else, such as one from an older version, becomes the first one. */
const known = (look) => Object.fromEntries(Object.entries(OPTIONS).map(([name, values]) => [name, values.includes(look[name]) ? look[name] : values[0]]));

/**
 * The look after one more choice. White paint is made for black tape: the one brings
 * the other along, so that nothing unreadable can be put together.
 */
export function choose(look, change) {
  const next = known({ ...look, ...change });
  if (next.pen === "paint" && next.tape === "white") {
    if (change.pen) next.tape = "black";
    else next.pen = "fine";
  }
  return next;
}

const picture = (name) =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    // A missing picture is drawn instead; the page must not stay empty.
    image.onerror = () => resolve(undefined);
    image.src = new URL(`../img/${name}.webp`, import.meta.url).href;
  });

/** Share of the torn end that blends into the strip below it. */
const BLEND = 0.6;

/**
 * Gets a tape picture ready for cutting: where its edges run, because the strips
 * are stuck on slightly crooked, and its torn end with a soft left side.
 */
function strip(image) {
  const { width, height } = image;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  const solid = (x, y) => data[(y * width + x) * 4 + 3] >= 128;
  const edges = Array.from({ length: width }, (_, x) => {
    let top = 0;
    let bottom = height;
    while (top < height - 1 && !solid(x, top)) top += 1;
    while (bottom > top + 1 && !solid(x, bottom - 1)) bottom -= 1;
    return { top, thick: bottom - top };
  });
  const size = Math.round(height / 2);
  const end = Object.assign(document.createElement("canvas"), { width: size, height });
  const soft = end.getContext("2d");
  soft.drawImage(image, width - size, 0, size, height, 0, 0, size, height);
  const fade = soft.createLinearGradient(0, 0, size * BLEND, 0);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "transparent");
  soft.globalCompositeOperation = "destination-out";
  soft.fillStyle = fade;
  soft.fillRect(0, 0, size, height);
  return { image, width, height, edges, end };
}

/** The label tape in both colours, made from one picture: without its colour cast and the rest of a line at its end. */
function labelTapes(image) {
  const dye = (color) => {
    const [canvas, ctx] = sheet(image.width - 3, image.height);
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = pixels;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = color(data[i] * 0.4 + data[i + 1] * 0.4 + data[i + 2] * 0.2);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
    ctx.putImageData(pixels, 0, 0);
    return strip(canvas);
  };
  return {
    black: dye((light) => [light * 0.92, light * 0.88, light * 0.84]),
    white: dye((light) => [1, 0.98, 0.925].map((part) => (128 + Math.min(1, light / 74) * 90) * part)),
  };
}

/** Picture layers: empty case, tape, label tape and the lead lying across the lid. */
export async function loadLayers() {
  const [feed, story, feedCable, storyCable, label, ...bars] = await Promise.all(
    ["case-feed", "case-story", "cable-feed", "cable-story", "label", "tape-0", "tape-1", "tape-2", "tape-3", "tape-4"].map(picture),
  );
  return {
    case: { feed, story },
    cable: { feed: feedCable, story: storyCable },
    label: label && labelTapes(label),
    bars: bars.every(Boolean) ? bars.map(strip) : undefined,
  };
}

const INK = "#232326";
const PAINT = "#e8e5da";
const BRONZE = "#c8a56f";
const TAPES = ["#e8c25c", "#2b8a9a", "#d8d2c0", "#7758ae", "#6f9a3d"];
/** Label strip [left, top, height] and bar [left, top, height] per row. */
const LABELS = [[148, 407, 64], [146, 563, 64], [136, 719, 66], [112, 878, 66], [104, 1036, 70]];
const BARS = [[142, 470, 78], [140, 627, 84], [128, 785, 84], [122, 949, 86], [112, 1112, 82]];
/** Length of a bar per point: leaves room for the widest "100" in front of the frame. */
const UNIT = 6.8;
const MIN_BAR = 28;
const RIGHT = 930;
/** What "100" takes up at most, with every pen and every hand. */
const NUMBER_ROOM = 120;
/** Clear space between the last bar's value and the sticker. */
export const WATERMARK_GAP = 60;
const LABEL_COLORS = { white: "#cfccc0", black: "#141416" };
const SOURCE = [160, 1202, 44];
/** The sticker: right end, middle, turn, size of its print compared to `watermark()`, margin around the print. */
const STICKER = { right: 936, y: 1154, angle: -0.044, scale: 0.84, margin: [26, 15] };

/** A whole number from 0 to 100; anything else that is typed or passed in is pulled into range. */
export const clampValue = (value) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));

export const barLength = (value, unit = UNIT) => Math.max(MIN_BAR, clampValue(value) * unit);

/**
 * The last bar shares its row with the sticker. If it would run into it, all
 * bars get shorter by the same factor, so they still compare correctly.
 */
export function barUnit(last, stickerWidth) {
  const room = RIGHT - stickerWidth - WATERMARK_GAP - NUMBER_ROOM - 24 - BARS[ROWS - 1][0];
  return Math.min(UNIT, room / Math.max(clampValue(last), 1));
}

/** A strip with torn ends and a few threads, for as long as no layer exists. */
function drawnTape(ctx, { x, y, w, h }, color, seed) {
  const next = seeded(seed);
  const jag = Math.min(9, w / 4);
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  for (let i = 1; i <= 8; i += 1) ctx.lineTo(x + w - next() * jag, y + (h * i) / 8);
  ctx.lineTo(x, y + h);
  for (let i = 7; i > 0; i -= 1) ctx.lineTo(x + next() * jag, y + (h * i) / 8);
  ctx.fill();
  ctx.restore();
}

/**
 * Takes a full-length tape layer down to any length by cutting, never by
 * stretching (that smears weave and wrinkles): the left part stays and the right
 * torn end moves over it, at the height of the strip and without a visible joint.
 */
export function cutTape(ctx, { image, width, height, edges, end }, { x, y, w, h }) {
  const scale = h / height;
  const length = Math.min(w / scale, width);
  const tail = Math.min(height / 2, length / 2);
  const join = length - tail;
  const left = end ? Math.min(join + tail * BLEND, length) : join;
  ctx.drawImage(image, 0, 0, left, height, x, y, left * scale, h);
  // Same upper and lower edge as the strip has where the two meet.
  const here = edges?.[Math.round(join + tail / 2)] ?? { top: 0, thick: height };
  const there = edges?.[Math.round(width - tail / 2)] ?? here;
  const fit = here.thick / there.thick;
  const box = [x + join * scale, y + (here.top - there.top * fit) * scale, tail * scale, h * fit];
  if (end && tail === height / 2) ctx.drawImage(end, 0, 0, end.width, height, ...box);
  else ctx.drawImage(image, width - tail, 0, tail, height, ...box);
}

function tape(ctx, layer, box, color, seed) {
  if (!layer) return drawnTape(ctx, box, color, seed);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 4;
  cutTape(ctx, layer, box);
  ctx.restore();
  // Again without a shadow: the torn end must not cast one onto its own strip.
  cutTape(ctx, layer, box);
}

const titleFont = (size) => `700 ${size}px Antonio, sans-serif`;

/** The end repeat of the Kadenz logo, in units of the logo file: cap height 859, sign 501 wide. */
const SIGN = { cap: 859.3, above: 93.8, gap: 118, width: 500.8, height: 1046.9, dots: [[65.4, 392.6], [65.4, 654.3]], radius: 65.4, lines: [[208.8, 52], [338.8, 162]] };

/** Scale of the sign for type whose capitals are this high. */
const signScale = (size) => (size * 0.8655) / SIGN.cap;

/** "kadenz.live" with the sign behind it, built like the word mark. */
const watermarkWidth = (ctx) => ctx.measureText(WATERMARK).width + (SIGN.gap + SIGN.width) * signScale(WATERMARK_SIZE);

function watermark(ctx, right, baseline) {
  const scale = signScale(WATERMARK_SIZE);
  const x = right - SIGN.width * scale;
  const y = baseline - (SIGN.above + SIGN.cap) * scale;
  ctx.fillStyle = BRONZE;
  for (const [cx, cy] of SIGN.dots) {
    ctx.beginPath();
    ctx.arc(x + cx * scale, y + cy * scale, SIGN.radius * scale, 0, 2 * Math.PI);
    ctx.fill();
  }
  for (const [left, width] of SIGN.lines) ctx.fillRect(x + left * scale, y, width * scale, SIGN.height * scale);
  ctx.font = titleFont(WATERMARK_SIZE);
  ctx.textAlign = "right";
  ctx.fillStyle = PAINT;
  ctx.fillText(WATERMARK, x - SIGN.gap * scale, baseline);
  ctx.textAlign = "left";
}

/** A piece of label tape, torn at both ends. If the text is longer than the layer, a second piece is stuck on below. */
function labelTape(ctx, layer, w, h, color, seed) {
  if (!layer) return drawnTape(ctx, { x: 0, y: 0, w, h }, color, seed);
  const full = (layer.width * h) / layer.height;
  if (w > full) {
    const rest = Math.min(full, w - full + 2 * h);
    cutTape(ctx, layer, { x: w - rest, y: 0, w: rest, h });
  }
  cutTape(ctx, layer, { x: 0, y: 0, w, h });
  // The layer starts with a clean cut: give the left end the outline of the torn right one.
  const torn = Math.min(14, w / 3);
  const [rag, end] = sheet(torn, h);
  const scale = h / layer.height;
  end.translate(torn, 0);
  end.scale(-1, 1);
  end.drawImage(layer.image, layer.width - torn / scale, 0, torn / scale, layer.height, 0, 0, torn, h);
  end.setTransform(1, 0, 0, 1, 0, 0);
  end.globalCompositeOperation = "source-in";
  end.drawImage(ctx.canvas, 0, 0);
  ctx.clearRect(0, 0, rag.width, h);
  ctx.drawImage(rag, 0, 0);
}

/** Tape with writing on it, as one piece: { canvas, x, y } from the upper left corner of the strip. */
function label(text, { cap, widest, h, seed, look, layer, ...marks }) {
  const pen = PENS[look.pen];
  const layout = layoutText(text, cap, widest, seed, pen, HANDS[look.hand]);
  const [canvas, ctx] = sheet(layout.width, h);
  labelTape(ctx, layer, layout.width, h, LABEL_COLORS[look.tape], seed);
  const writing = writeText({
    layout,
    x: layout.pad,
    y: h / 2 + layout.size / 2,
    pen,
    ink: look.tape === "white" ? INKS.black : INKS.white,
    seed,
    used: 1,
    ...marks,
    strip: { x: 0, y: 0, w: layout.width, h },
  });
  ctx.drawImage(writing.canvas, writing.x, writing.y);
  return { canvas, x: 0, y: 0 };
}

function number(value, seed, look) {
  const pen = PENS[look.pen];
  const layout = layoutText(String(value), 47, 400, seed, pen, HANDS[look.hand]);
  return writeText({ layout, x: 0, y: 0, pen, ink: INKS.white, seed, cloth: 0, used: 0.5 });
}

/** The latest state of every written or sprayed piece, so that only what changed is made again. */
const pieces = new WeakMap();

function piece(layers, slot, key, make) {
  if (!pieces.has(layers)) pieces.set(layers, new Map());
  const made = pieces.get(layers);
  if (made.get(slot)?.key !== key) made.set(slot, { key, ...make() });
  return made.get(slot);
}

/** Size of the sticker and the room it takes up on the case, turned as it is. */
export function stickerBox(ctx) {
  ctx.font = titleFont(WATERMARK_SIZE);
  const { right, y, angle, scale, margin } = STICKER;
  const w = (watermarkWidth(ctx) + 2 * margin[0]) * scale;
  const h = (SIGN.height * signScale(WATERMARK_SIZE) + 2 * margin[1]) * scale;
  const [cos, sin] = [Math.cos(angle), Math.abs(Math.sin(angle))];
  const [halfWidth, halfHeight] = [(w * cos + h * sin) / 2, (w * sin + h * cos) / 2];
  return { w, h, angle, left: right - 2 * halfWidth, right, top: y - halfHeight, bottom: y + halfHeight };
}

/** Turned and with its shadow, ready to be laid on the picture. */
function sticker(box, wear) {
  const { scale, margin } = STICKER;
  const flat = makeSticker(box.w, box.h, wear, (ctx) => {
    ctx.save();
    ctx.scale(scale, scale);
    watermark(ctx, box.w / scale - margin[0], margin[1] + (SIGN.above + SIGN.cap) * signScale(WATERMARK_SIZE));
    ctx.restore();
  });
  const room = 14;
  const [x, y] = [Math.floor(box.left) - room, Math.floor(box.top) - room];
  const [canvas, ctx] = sheet(Math.ceil(box.right) + room - x, Math.ceil(box.bottom) + room - y);
  stickOn(ctx, flat, { ...box, x: (box.left + box.right) / 2 - x, y: (box.top + box.bottom) / 2 - y });
  return { canvas, x, y };
}

export function renderRack(ctx, size, chart, layers = {}, wanted = LOOK) {
  const look = known(wanted);
  const { width, height, shift } = SIZES[size];
  const background = layers.case?.[size];
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  if (background) ctx.drawImage(background, 0, 0, width, height);
  else {
    ctx.fillStyle = "#2a2420";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#8d8c89";
    ctx.fillRect(84, 88 + shift, 934, 1222);
    ctx.fillStyle = INK;
    ctx.fillRect(132, 136 + shift, 838, 1124);
  }

  if (chart.title.trim()) {
    const title = piece(layers, "title", [size, look.wear, chart.title].join("|"), () => sprayTitle(chart.title, look.wear, size, background, shift));
    ctx.drawImage(title.canvas, title.x, title.y);
  }

  const stick = (slot, text, x, y, options) => {
    if (!text.trim()) return;
    const made = piece(layers, slot, [look.pen, look.hand, look.tape, text].join("|"), () => label(text, { widest: RIGHT - x, look, layer: layers.label?.[look.tape], ...options }));
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(made.canvas, x, y + shift);
    ctx.restore();
  };

  const box = stickerBox(ctx);
  const unit = barUnit(chart.values[ROWS - 1], RIGHT - box.left);

  for (let row = 0; row < ROWS; row += 1) {
    const [bx, by, bh] = BARS[row];
    const value = clampValue(chart.values[row]);
    const length = barLength(value, unit);
    tape(ctx, layers.bars?.[row], { x: bx, y: by + shift, w: length, h: bh }, TAPES[row], 20 + row);
    const written = piece(layers, `value-${row}`, [look.pen, look.hand, value].join("|"), () => number(value, 40 + row, look));
    ctx.drawImage(written.canvas, Math.round(bx + length + 24) + written.x, by + shift + bh / 2 + 24 + written.y);

    const [lx, ly, lh] = LABELS[row];
    stick(`label-${row}`, chart.labels[row] ?? "", lx, ly, { cap: 40, h: lh, seed: 11 + row * 7 });
  }

  const cable = layers.cable?.[size];
  if (cable) ctx.drawImage(cable, 0, 0, width, height);

  const [sx, sy, sh] = SOURCE;
  stick("source", chart.source, sx, sy, { cap: 23, h: sh, seed: 77, used: 0.4 });

  const stuck = piece(layers, "sticker", look.wear, () => sticker(box, look.wear));
  ctx.drawImage(stuck.canvas, stuck.x, stuck.y + shift);
}

export async function loadFonts() {
  // The sample text makes the browser fetch both subsets before the first drawing,
  // so that rarer letters (capital sharp s, Š, Ł) never appear in a fallback face.
  await document.fonts?.load(titleFont(40), "Aẞ");
}

/**
 * The flight case with the gaffer tape chart, rebuilt on a canvas.
 * Layers: empty case, tape strips with torn ends, lettering, watermark.
 * All positions are in picture pixels (1080 wide).
 */
import { letter, letteringWidth, seeded } from "./lettering.js";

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

/** Picture layers: empty case, tape, label tape and the lead lying across the lid. */
export async function loadLayers() {
  const [feed, story, feedCable, storyCable, label, ...bars] = await Promise.all(
    ["case-feed", "case-story", "cable-feed", "cable-story", "label", "tape-0", "tape-1", "tape-2", "tape-3", "tape-4"].map(picture),
  );
  return {
    case: { feed, story },
    cable: { feed: feedCable, story: storyCable },
    label: label && strip(label),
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
const UNIT = 7.1;
const MIN_BAR = 28;
const RIGHT = 930;
/** Clear space between the last bar's value and the watermark. */
export const WATERMARK_GAP = 60;
const TITLE = { x: 165, width: 760, baselines: [270], size: 102 };
const SOURCE = [160, 1198, 44];

/** A whole number from 0 to 100; anything else that is typed or passed in is pulled into range. */
export const clampValue = (value) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));

export const barLength = (value, unit = UNIT) => Math.max(MIN_BAR, clampValue(value) * unit);

/**
 * The last bar shares its row with the watermark. If it would run into it, all
 * bars get shorter by the same factor, so they still compare correctly.
 */
export function barUnit(last, watermarkWidth) {
  const number = letteringWidth("100") * 47;
  const room = RIGHT - watermarkWidth - WATERMARK_GAP - number - 24 - BARS[ROWS - 1][0];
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

/** A label strip as long as its text; long texts get smaller, not wider than the case. */
export function labelLayout(text, x, cap) {
  const pad = cap * 0.65;
  const widest = RIGHT - x - 2 * pad;
  const size = Math.min(cap, widest / Math.max(letteringWidth(text), 0.01));
  return { cap: size, width: Math.max(letteringWidth(text) * size, cap) + 2 * pad, pad };
}

const titleFont = (size) => `700 ${size}px Antonio, sans-serif`;

/** Up to two lines, as large as the case allows. */
export function titleLayout(ctx, title) {
  const words = title.toLocaleUpperCase("de").split(/\s+/).filter(Boolean);
  for (let size = TITLE.size; ; size -= 2) {
    ctx.font = titleFont(size);
    const lines = [];
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && ctx.measureText(joined).width <= TITLE.width) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    const fits = lines.length <= 2 && lines.every((line) => ctx.measureText(line).width <= TITLE.width);
    if (fits || size <= 24) return { size, lines: lines.slice(0, 2) };
  }
}

/** Where the bridge crosses a closed letter, as a share of its width: the middle of its hole. */
const BRIDGES = { A: 0.5, Ä: 0.5, B: 0.53, D: 0.52, O: 0.5, Ö: 0.5, P: 0.54, Q: 0.5, R: 0.53, 0: 0.5, 4: 0.45, 6: 0.5, 8: 0.5, 9: 0.5 };

/**
 * Sprayed through a stencil: the bridges get no paint, so the case shows through.
 * They are left out while drawing. Painting them over in a dark colour leaves
 * black lines, because the case is not one flat colour.
 */
function stencil(ctx, line, x, y, size) {
  const gap = size * 0.055;
  let cursor = x;
  ctx.fillStyle = PAINT;
  for (const c of line) {
    const width = ctx.measureText(c).width;
    const bridge = BRIDGES[c];
    if (bridge === undefined) ctx.fillText(c, cursor, y);
    else {
      const left = cursor + width * bridge - gap / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cursor - size, y - size * 1.5, left - cursor + size, size * 2);
      ctx.rect(left + gap, y - size * 1.5, size * 2, size * 2);
      ctx.clip();
      ctx.fillText(c, cursor, y);
      ctx.restore();
    }
    cursor += width;
  }
}

/** The end repeat of the Kadenz logo, in units of the logo file: cap height 859, sign 501 wide. */
const SIGN = { cap: 859.3, above: 93.8, gap: 118, width: 500.8, height: 1046.9, dots: [[65.4, 392.6], [65.4, 654.3]], radius: 65.4, lines: [[208.8, 52], [338.8, 162]] };

/** Scale of the sign for type whose capitals are this high. */
const signScale = (size) => (size * 0.8655) / SIGN.cap;

/** "kadenz.live" with the sign behind it, built like the word mark. */
export const watermarkWidth = (ctx) => ctx.measureText(WATERMARK).width + (SIGN.gap + SIGN.width) * signScale(WATERMARK_SIZE);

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

export function renderRack(ctx, size, chart, layers = {}) {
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

  const title = titleLayout(ctx, chart.title);
  ctx.font = titleFont(title.size);
  title.lines.forEach((line, i) => stencil(ctx, line, TITLE.x, TITLE.baselines[0] + i * Math.min(100, title.size) + shift, title.size));

  ctx.font = titleFont(WATERMARK_SIZE);
  const unit = barUnit(chart.values[ROWS - 1], watermarkWidth(ctx));

  for (let row = 0; row < ROWS; row += 1) {
    const [bx, by, bh] = BARS[row];
    const value = clampValue(chart.values[row]);
    const length = barLength(value, unit);
    tape(ctx, layers.bars?.[row], { x: bx, y: by + shift, w: length, h: bh }, TAPES[row], 20 + row);
    letter(ctx, String(value), bx + length + 24, by + shift + bh / 2 + 24, 47, PAINT, 40 + row);

    const [lx, ly, lh] = LABELS[row];
    const text = chart.labels[row] ?? "";
    if (!text.trim()) continue;
    const label = labelLayout(text, lx, 40);
    tape(ctx, layers.label, { x: lx, y: ly + shift, w: label.width, h: lh }, "#141416", 40 + row);
    letter(ctx, text, lx + label.pad, ly + shift + lh / 2 + label.cap / 2, label.cap, PAINT, 11 + row);
  }

  const cable = layers.cable?.[size];
  if (cable) ctx.drawImage(cable, 0, 0, width, height);

  if (chart.source.trim()) {
    const [x, y, h] = SOURCE;
    const label = labelLayout(chart.source, x, 23);
    tape(ctx, layers.label, { x, y: y + shift, w: label.width, h }, "#141416", 61);
    letter(ctx, chart.source, x + label.pad, y + shift + h / 2 + label.cap / 2, label.cap, PAINT, 77);
  }

  watermark(ctx, RIGHT, 1182 + shift);
}

export async function loadFonts() {
  // The sample text makes the browser fetch both subsets before the first drawing,
  // so that rarer letters (capital sharp s, Š, Ł) never appear in a fallback face.
  await document.fonts?.load(titleFont(40), "Aẞ");
}

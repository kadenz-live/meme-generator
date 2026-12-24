/**
 * The writing. The hand (lettering.js) decides how a letter is moved, the pen what line
 * that leaves behind. Felt pens draw an even line with round ends; what makes it look
 * written is the movement: no letter comes out twice, strokes miss each other a little,
 * and the room between letters follows their shape.
 */
import { HAND, forms, hasDots, signs } from "./lettering.js";
import { blur, noise, seeded, sheet, step } from "./noise.js";

export const INKS = {
  /** Opaque paint on black tape and on the case. */
  white: { rgb: [238, 235, 226], stroke: 0.985, thin: 0 },
  /** Permanent ink on light tape: nearly solid, a touch lighter where the pen was fast. */
  black: { rgb: [17, 16, 19], stroke: 0.98, thin: 26 },
};

const round = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 8) * Math.PI), Math.sin((i / 8) * Math.PI)]);
/** A thick felt that has been pressed flat by a lot of tape: a square with very round corners, held at an angle. */
const blunt = round.map(([x, y]) => {
  const k = 0.96 / (x ** 4 + y ** 4) ** 0.25;
  const [a, b] = [x * k, y * k * 0.9];
  return [a * 0.9 + b * 0.43, b * 0.9 - a * 0.43];
});

/**
 * `r`: half the line width in cap heights. `rest`: how much wider the line gets where the
 * pen stands still. `streak`: how much ink is missing in fast strokes. `wide`: width of the letters.
 * `most`: the widest line in cap heights that small writing may get. `dense`: how much bigger
 * signs with many strokes are written, so that they stay open.
 */
export const PENS = {
  fine: { tip: round, r: 0.069, rest: 0.1, streak: 0.07, wide: 1 },
  thick: { tip: blunt, r: 0.1, rest: 0.05, streak: 0.05, wide: 1.07, most: 0.104, dense: 1.34 },
  paint: { tip: round, r: 0.083, rest: 0.14, streak: 0.06, wide: 1.03 },
};
const FINEST = PENS.fine.r;

/** The same pen on smaller writing: its line does not get thinner as fast as the letters get smaller. */
const tipSize = (pen, cap) => Math.min(pen.r * Math.max(1, 40 / cap) ** 0.35, pen.most ?? 0.118);

/* ---------- Movement ---------- */

/** A curve through all points (centripetal, so it never loops between close points); sharp points cut it in two. */
function curve(points, next, bow) {
  const out = [];
  let from = 0;
  for (let to = 1; to < points.length; to += 1) {
    if (!points[to].sharp && to < points.length - 1) continue;
    const p = points.slice(from, to + 1);
    from = to;
    if (p.length === 2) {
      // Nobody draws a straight line.
      const [a, b] = p;
      const side = (next() - 0.5) * 2 * bow;
      p.splice(1, 0, { x: (a.x + b.x) / 2 - (b.y - a.y) * side, y: (a.y + b.y) / 2 + (b.x - a.x) * side });
    }
    const knot = p.slice(1).map((q, i) => Math.sqrt(Math.hypot(q.x - p[i].x, q.y - p[i].y)) || 1e-3);
    const slope = p.map((q, i) => {
      const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]];
      const [ta, tb] = [knot[i - 1] ?? 0, knot[i] ?? 0];
      if (!ta || !tb) return [(b.x - a.x) / (ta + tb), (b.y - a.y) / (ta + tb)];
      const mix = (u, v, w) => (((v - u) / ta) * tb + ((w - v) / tb) * ta) / (ta + tb);
      return [mix(a.x, q.x, b.x), mix(a.y, q.y, b.y)];
    });
    for (let i = 0; i < p.length - 1; i += 1) {
      const [a, b, k] = [p[i], p[i + 1], knot[i]];
      for (let n = 0; n < 12; n += 1) {
        const t = n / 12;
        const [t2, t3] = [t * t, t * t * t];
        const [h0, h1, h2, h3] = [2 * t3 - 3 * t2 + 1, (t3 - 2 * t2 + t) * k, 3 * t2 - 2 * t3, (t3 - t2) * k];
        out.push([h0 * a.x + h1 * slope[i][0] + h2 * b.x + h3 * slope[i + 1][0], h0 * a.y + h1 * slope[i][1] + h2 * b.y + h3 * slope[i + 1][1]]);
      }
    }
  }
  const last = points[points.length - 1];
  out.push([last.x, last.y]);
  return out;
}

/** Points at even distances along a line, both ends included. */
function even(line, gap) {
  const long = line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0);
  const n = Math.max(1, Math.round(long / gap));
  const out = [line[0]];
  let done = 0;
  for (let i = 1; i < line.length; i += 1) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
    const d = Math.hypot(bx - ax, by - ay);
    while (out.length < n && (out.length * long) / n <= done + d) {
      const t = ((out.length * long) / n - done) / d;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
    done += d;
  }
  out.push(line[line.length - 1]);
  return out;
}

const GRAIN = 0.025;

/** The way of the pen for one stroke: turns rounded by the speed of the hand, and a slow drift. */
function movement(stroke, next) {
  let line = even(curve(stroke, next, 0.018 + HAND.stray), GRAIN);
  for (let n = Math.round(2 * (HAND.turn / GRAIN) ** 2); n > 0; n -= 1) {
    line = line.map(([x, y], i) => {
      const [a, b] = [line[i - 1], line[i + 1]];
      return a && b ? [(a[0] + 2 * x + b[0]) / 4, (a[1] + 2 * y + b[1]) / 4] : [x, y];
    });
  }
  const [px, py, qx, qy] = [next() * 6, next() * 6, 4 + next() * 4, 4 + next() * 4];
  const drift = HAND.stray * 0.45;
  return line.map(([x, y], i) => [x + Math.sin(i * GRAIN * qx + px) * drift, y + Math.sin(i * GRAIN * qy + py) * drift]);
}

/** Moves, turns and stretches a stroke as a whole: it misses its place, but it stays a clean stroke. */
function misplace(line, next) {
  const off = (amount) => (next() - 0.5) * 2 * amount * HAND.stray;
  const [ox, oy, turn, size] = [off(1), off(1), off(1.6), 1 + off(1.8)];
  const [mx, my] = line[Math.floor(line.length / 2)];
  return line.map(([x, y]) => [mx + (x - mx) * size - (y - my) * turn + ox, my + (y - my) * size + (x - mx) * turn + oy]);
}

/* ---------- Layout ---------- */

const BANDS = 14;
/** Left and right outline of a letter, in bands from below the baseline to above the dots. */
function outline(strokes) {
  const [left, right] = [Array(BANDS).fill(Infinity), Array(BANDS).fill(-Infinity)];
  for (const [x, y] of strokes.flat()) {
    const at = Math.floor((y + 0.2) * 10);
    // A pen line also takes up room above and below itself.
    for (const band of [at - 1, at, at + 1]) {
      if (band < 0 || band >= BANDS) continue;
      left[band] = Math.min(left[band], x);
      right[band] = Math.max(right[band], x);
    }
  }
  return { left, right, from: Math.min(...left), to: Math.max(...right) };
}

const isFigure = (c) => c >= "0" && c <= "9";
const isLetter = (c) => c.toLowerCase() !== c;
/** Signs with so many strokes that a thick line would fill them. */
const isDense = (c) => "€@%#&*".includes(c);
const isWord = (c) => isFigure(c) || isLetter(c);

/** Writes all letters in units of the cap height, each from its own origin. */
function compose(text, pen, r, seed) {
  const next = seeded(seed);
  const wobble = (amount) => (next() - 0.5) * 2 * amount * HAND.swing;
  const [wave, phase] = [0.012 + next() * 0.014, next() * 6];
  // A thicker line stays inside the same height.
  const inner = 1 - 2 * (r - FINEST);
  const latest = {};
  return signs(text).map(({ c, big }, i) => {
    const more = isDense(c) ? (pen.dense ?? 1) : 1;
    const ways = forms(c);
    if (!ways) return { c };
    // Never the form that this letter had the last time.
    let pick = Math.floor(next() * (latest[c] === undefined ? ways.length : Math.max(1, ways.length - 1)));
    if (pick >= latest[c] && ways.length > 1) pick += 1;
    latest[c] = pick;
    const tall = inner * (isFigure(c) ? (HAND.first + HAND.rest) / 2 : !big ? HAND.rest : hasDots(c) ? 1 : HAND.first) * Math.min(more, 1.18) * (1 + wobble(0.05));
    const wide = HAND.wide * pen.wide * more * (1 + wobble(0.06)) * (isLetter(c) ? 1 - (1 - tall / inner) * 0.4 : 1);
    const lean = HAND.lean + wobble(0.035);
    const lift = r - FINEST + wobble(0.018) + Math.sin(i * 0.7 + phase) * wave * HAND.swing;
    const put = (line, squash = 1) => line.map(([x, y]) => [x * wide + lean * y * tall, y * tall * squash + lift]);
    const strokes = ways[pick].map((stroke) => put(misplace(movement(stroke, next), next), hasDots(c) ? 0.83 - (r - FINEST) * 1.4 : 1));
    if (hasDots(c)) {
      const middle = (outline(strokes).from + outline(strokes).to) / 2 / wide - lean * 0.2 + (c === "Ä" ? 0.02 : 0);
      for (const side of [-0.15, 0.15]) {
        const [x, y] = [middle + side + wobble(0.02), 1.12 + (r - FINEST) * 0.8 + wobble(0.02)];
        strokes.push(put([[x + 0.01, y + 0.03], [x, y], [x - 0.006, y - 0.02]]));
      }
    }
    return { c, strokes, outline: outline(strokes) };
  });
}

/** Sets the way from each letter to the next for a pen of the half width `r`; returns the length of the line. */
function space(items, r, seed) {
  const next = seeded(seed);
  let before;
  let spaced = false;
  let start = 0;
  for (const item of items) {
    item.step = 0;
    const change = (next() - 0.5) * 0.07 * HAND.swing;
    if (!item.strokes) {
      if (before) before.step += HAND.space + change;
      spaced = true;
      continue;
    }
    const { left, from } = item.outline;
    if (before) {
      const { right, to } = before.outline;
      const near = Math.max(...right.map((x, band) => x - left[band]));
      // Letters may reach under and over each other, but not across a space or a comma.
      const nest = spaced || !isWord(before.c) || !isWord(item.c) ? 0.04 : 0.24;
      const figures = isFigure(before.c) && isFigure(item.c) ? 0.05 : 0;
      before.step += Math.max(near, to - from - nest) + Math.max(HAND.gap / 2, HAND.gap + change) + 2 * r + figures;
    } else start = -from;
    before = item;
    spaced = false;
  }
  if (before) before.step += before.outline.to;
  return { start, natural: items.reduce((sum, item) => sum + item.step, start) };
}

/**
 * Where every letter goes. The tape was torn off before writing, so with some
 * texts the end gets tight: the last letters are narrower and a bit smaller.
 */
export function layoutText(text, cap, widest, seed, pen) {
  const items = compose(text, pen, tipSize(pen, cap), seed);
  const pad = 0.55;
  // Letter i shrinks by squeeze * (0 at the front, 1 at the end).
  const late = (i) => step(0.4, 1, (i + 1) / items.length);
  let size = cap;
  let start;
  // Small writing has thicker lines and needs more room: measured again at the size that came out.
  for (let pass = 0; pass < 2; pass += 1) {
    const line = space(items, tipSize(pen, size), seed + 5);
    const spare = items.reduce((sum, item, i) => sum + item.step * late(i), 0);
    let squeeze = 0;
    for (;;) {
      const room = widest / size - 2 * pad;
      squeeze = line.natural > room ? (line.natural - room) / (spare || 1) : 0;
      if (squeeze <= 0.13 || size < 8) break;
      size *= 0.98;
    }
    items.forEach((item, i) => (item.sx = 1 - squeeze * late(i)));
    ({ start } = line);
  }
  const used = items.reduce((sum, item) => sum + item.step * item.sx, start);
  return { items, size, start: start * size, r: tipSize(pen, size) * size, pad: pad * size, width: (Math.max(used, 0.6) + 2 * pad) * size, ink: used * size };
}

/* ---------- Pen ---------- */

/** The area the tip covers between two points: the hull of both positions. */
function sweep(ctx, tip, p, q, rp, rq) {
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  let [hi, lo] = [0, 0];
  let [max, min] = [-Infinity, Infinity];
  for (let i = 0; i < tip.length; i += 1) {
    const side = tip[i][1] * dx - tip[i][0] * dy;
    if (side > max) [max, hi] = [side, i];
    if (side < min) [min, lo] = [side, i];
  }
  const n = tip.length;
  const put = (i, at, r, first) =>
    first ? ctx.moveTo(at.x + tip[i][0] * r, at.y + tip[i][1] * r) : ctx.lineTo(at.x + tip[i][0] * r, at.y + tip[i][1] * r);
  // From lo to hi lies the front (at q), from hi back to lo the rear (at p).
  put(lo, q, rq, true);
  for (let i = lo; i !== hi; ) {
    i = (i + 1) % n;
    put(i, q, rq);
  }
  put(hi, p, rp);
  for (let i = hi; i !== lo; ) {
    i = (i + 1) % n;
    put(i, p, rp);
  }
  ctx.closePath();
}

function stroke(ctx, line, pen, ink, r, flick, next) {
  // Slow at the start, at the end and in turns.
  const last = line.length - 1;
  const points = line.map(([x, y], i) => {
    const [a, b] = [line[Math.max(0, i - 2)], line[Math.min(last, i + 2)]];
    const [ux, uy, vx, vy] = [x - a[0], y - a[1], b[0] - x, b[1] - y];
    const straight = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
    return { x, y, v: step(0, 9, Math.min(i, last - i)) * step(0.2, 0.95, straight) };
  });
  // The hand presses a little harder here and there, and lets go at the end.
  const [phase, off] = [next() * 6, flick * (0.4 + next() * 0.9)];
  const width = (p, i) => r * (1 + pen.rest * (0.5 - p.v) + 0.045 * Math.sin(i * 0.17 + phase) - off * step(last * 0.55, last, i));
  ctx.globalAlpha = ink.stroke;
  ctx.beginPath();
  for (let i = 1; i <= last; i += 1) sweep(ctx, pen.tip, points[i - 1], points[i], width(points[i - 1], i - 1), width(points[i], i));
  ctx.fill();
  // Where the pen is fast, a little less ink arrives, in lines along the way.
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineWidth = r * 0.5;
  for (const side of [-0.45, 0.1, 0.5]) {
    const off = (side + (next() - 0.5) * 0.3) * r;
    ctx.globalAlpha = pen.streak * (0.4 + next() * 0.9);
    const enough = 0.5 + next() * 0.45;
    let down = false;
    ctx.beginPath();
    for (let i = 1; i < last; i += 1) {
      const [p, a, b] = [points[i], points[i - 1], points[i + 1]];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      if (p.v > enough) ctx[down ? "lineTo" : "moveTo"](p.x - ((b.y - a.y) / d) * off, p.y + ((b.x - a.x) / d) * off);
      down = p.v > enough;
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
}

/** Writes the letters of a layout; x, y is the start of the baseline. */
function write(ctx, layout, x, y, pen, ink, seed) {
  const next = seeded(seed + 9);
  const { size: cap, r } = layout;
  const slope = (next() - 0.5) * 0.008;
  let cursor = x + layout.start;
  for (const item of layout.items) {
    const tall = 1 - (1 - item.sx) * 0.4;
    for (const line of item.strokes ?? []) {
      const pressure = 1 + (next() - 0.5) * 0.1;
      const placed = line.map(([u, v]) => [cursor + u * item.sx * cap, y - v * tall * cap - (cursor - x) * slope]);
      stroke(ctx, placed, pen, ink, r * pressure, line.length > 8 ? HAND.flick : 0, next);
    }
    cursor += item.step * item.sx * cap;
  }
}

/* ---------- Ink on tape ---------- */

/**
 * Turns the clean strokes into ink on a surface. `cloth`: 1 on tape, 0 on the case.
 * `used`: rubbed off towards the ends and edges of the tape.
 */
function settle(ctx, w, h, ink, { cloth, used, seed, strip }) {
  const image = ctx.getImageData(0, 0, w, h);
  const { data } = image;
  const { fine, mid, low } = noise();
  const [ox, oy] = [(seed * 53) & 255, (seed * 97) & 255];
  const [R, G, B] = ink.rgb;
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i += 1) a[i] = data[i * 4 + 3] / 255;
  const soft = blur(a, w, h, 1, 1);
  for (let y = 0, o = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, o += 1) {
      const p = o * 4;
      if (soft[o] < 0.01) {
        data[p + 3] = 0;
        continue;
      }
      const f = fine[(((y + oy) & 255) << 8) | ((x + ox) & 255)];
      const m = mid[(((y + oy * 3) & 511) << 9) | ((x + ox * 5) & 511)];
      // The weave only shows as a hint, in the ink and along its edge.
      const thread = cloth * ((x + y) % 3 === 0 ? 0.5 : (x - y + 3000) % 6 === 0 ? 0.3 : -0.16);
      const edge = a[o] * (1 - a[o]) * 4;
      let alpha = (a[o] * 0.7 + soft[o] * 0.3) * (1 - 0.03 * m - 0.05 * Math.max(0, thread)) + edge * (thread * 0.12 + (f - 0.5) * 0.14);
      if (used) {
        const l = low[(((y + oy) & 255) << 8) | ((x + ox) & 255)];
        const ends = strip ? Math.max(0, 1 - (x - strip.x) / 34, 1 - (strip.x + strip.w - x) / 40) : 0;
        const edges = strip ? Math.max(0, 1 - (y - strip.y) / 10, 1 - (strip.y + strip.h - y) / 10) : 0;
        const lost = used * (0.05 * step(0.65, 1, l) + 0.1 * Math.min(1, ends) + 0.08 * Math.min(1, edges));
        alpha *= 1 - 0.6 * step(1 - lost - 0.1, 1 - lost + 0.12, m * 0.5 + f * 0.5);
      }
      alpha = Math.max(0, Math.min(1, alpha));
      const thin = (1 - alpha) * ink.thin;
      data[p] = R + thin * 0.8;
      data[p + 1] = G + thin * 0.7;
      data[p + 2] = B + thin;
      data[p + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

const MARGIN = 14;

/** Writes one text and returns { canvas, x, y } to be laid on the picture. */
export function writeText({ layout, x, y, pen, ink, seed, cloth = 1, used = 0, strip }) {
  const { size: cap } = layout;
  const [left, top] = [Math.floor(x - MARGIN), Math.floor(y - cap * 1.42 - 4)];
  const [canvas, ctx] = sheet(layout.ink + cap + 2 * MARGIN, cap * 1.9 + 8);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  write(ctx, layout, x - left, y - top, pen, ink, seed);
  settle(ctx, canvas.width, canvas.height, ink, {
    cloth,
    used,
    seed,
    strip: strip && { x: strip.x - left, y: strip.y - top, w: strip.w, h: strip.h },
  });
  return { canvas, x: left, y: top };
}

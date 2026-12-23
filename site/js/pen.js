/**
 * The writing: a pen with a real tip is moved along the strokes of lettering.js.
 * Width follows speed, ink collects where the hand stops, strokes overlap,
 * and the cloth of the tape decides where the edge ends up.
 */
import { SPACE, TRACK, characters, glyph } from "./lettering.js";
import { blur, noise, seeded, sheet, step } from "./noise.js";

export const INKS = {
  /** Paint marker on black tape and on the case. */
  white: { rgb: [233, 230, 219], stroke: 0.88, pool: 0.5, full: 0.8, bleed: 0.03 },
  /** Black felt pen on white tape: a little see-through, with a violet edge where it is thin. */
  black: { rgb: [21, 20, 24], stroke: 0.82, pool: 0.34, full: 0.72, bleed: 0.2 },
};

const round = (n) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI)]);
const wedge = (long, short, angle) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [a * long * c - b * short * s, a * long * s + b * short * c]);
};

/** `r`: half the line width in cap heights. `tip`: outline of the tip, half width 1. */
export const PENS = {
  round: { tip: round(10), r: 0.096, speed: 0.25, wide: 1, lean: 0.05, unsteady: 1 },
  chisel: { tip: wedge(1.32, 0.24, -0.72), r: 0.094, speed: 0.1, wide: 1.02, lean: 0.02, unsteady: 0.8 },
  dry: { tip: round(12), r: 0.108, speed: 0.16, wide: 1, lean: 0.07, unsteady: 1.25, hairs: 6 },
};

/* ---------- Layout ---------- */

/**
 * Where every letter goes. The tape was torn off before writing, so with some
 * texts the end gets tight: the last letters are narrower and a bit smaller.
 */
export function layoutText(text, cap, widest, seed, pen) {
  const list = characters(text);
  const next = seeded(seed);
  const items = list.map((c) => {
    const form = glyph(c, next());
    return { c, form, step: (form ? form[0] + TRACK + (next() - 0.5) * 0.06 : SPACE + (next() - 0.5) * 0.08) * pen.wide };
  });
  const natural = items.reduce((sum, item) => sum + item.step, 0);
  const pad = 0.62;
  const guess = list.length > 7 ? 0.955 + next() * 0.07 : 1;
  let size = cap;
  let room;
  let squeeze = 0;
  for (;;) {
    room = Math.min(natural * guess, widest / size - 2 * pad);
    // Letter i shrinks by squeeze * (0 at the front, 1 at the end).
    const late = (i) => step(0.45, 1, (i + 1) / items.length);
    const spare = items.reduce((sum, item, i) => sum + item.step * late(i), 0);
    squeeze = natural > room ? (natural - room) / (spare || 1) : 0;
    if (squeeze <= 0.4 || size < 8) {
      items.forEach((item, i) => (item.sx = 1 - squeeze * late(i)));
      break;
    }
    size *= 0.98;
  }
  const used = items.reduce((sum, item) => sum + item.step * item.sx, 0);
  return { items, size, pad: pad * size, width: (Math.max(used, 1) + 2 * pad) * size, ink: used * size };
}

/* ---------- Pen ---------- */

function curve(points) {
  const p = [points[0], ...points, points[points.length - 1]];
  const out = [];
  for (let i = 1; i < p.length - 2; i += 1) {
    const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    for (let k = 0; k < 8; k += 1) {
      const t = k / 8;
      const at = (n) =>
        0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Straight strokes of a hand: slightly bent, corners rounded by the movement. */
function straight(points, next) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const bow = (next() - 0.5) * 0.07;
    const from = i > 1 ? 0.07 : 0;
    const to = i < points.length - 1 ? 0.93 : 1;
    for (const t of [from, 0.3, 0.5, 0.7, to]) {
      const b = bow * 4 * t * (1 - t);
      out.push([ax + (bx - ax) * t - (by - ay) * b, ay + (by - ay) * t + (bx - ax) * b]);
    }
  }
  return out;
}

/** Points at even distances, with a speed from 0 (standing) to 1 (fast). */
function travel(points, gap, corners, reach) {
  const out = [];
  let [px, py] = points[0];
  let done = 0;
  let due = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [qx, qy] = points[i];
    const length = Math.hypot(qx - px, qy - py);
    while (due <= done + length && length > 0) {
      const t = (due - done) / length;
      out.push({ x: px + (qx - px) * t, y: py + (qy - py) * t, s: due });
      due += gap;
    }
    done += length;
    [px, py] = [qx, qy];
  }
  out.push({ x: px, y: py, s: done });
  for (const p of out) {
    let near = Math.min(p.s, done - p.s);
    for (const [cx, cy] of corners) near = Math.min(near, Math.hypot(p.x - cx, p.y - cy) * 1.2);
    p.v = step(0, reach, near);
  }
  return out;
}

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

function stroke(ctx, points, pen, ink, r, next, supply) {
  const width = (p) => r * (1 + pen.speed * 0.42 - pen.speed * p.v);
  if (pen.hairs) {
    // What is left in the felt stains the cloth; on top of it
    // every fibre writes for itself, and the outer ones give up first.
    const phase = next() * 50;
    // Small writing would fall apart: the fibres lie closer together there.
    const small = r < 3;
    ctx.globalAlpha = ink.stroke * (small ? 0.62 : 0.3);
    ctx.beginPath();
    for (let i = 1; i < points.length; i += 1) sweep(ctx, pen.tip, points[i - 1], points[i], r * 0.92, r * 0.92);
    ctx.fill();
    ctx.globalAlpha = ink.stroke;
    ctx.lineWidth = (2 * r * 1.02) / pen.hairs;
    ctx.beginPath();
    for (let h = 0; h < pen.hairs; h += 1) {
      const o = (h / (pen.hairs - 1)) * 2 - 1;
      const weak = 0.3 + 0.24 * Math.abs(o) + 0.3 * next();
      let down = false;
      for (let i = 0; i < points.length; i += 1) {
        const [p, q] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
        const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        const here = points[i];
        const off = o * r * (0.94 - 0.1 * here.v);
        const [x, y] = [here.x - ((q.y - p.y) / d) * off, here.y + ((q.x - p.x) / d) * off];
        const flow = 0.5 + 0.25 * Math.sin(here.s * 0.19 + phase + h * 2.4) + 0.25 * Math.sin(here.s * 0.083 + h * 5.1 + phase * 1.7);
        const wet = supply + (1 - here.v) * 0.42 + flow * 0.62;
        if (wet > weak + (small ? 0.12 : 0.27)) {
          if (down) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          down = true;
        } else down = false;
      }
    }
    ctx.stroke();
    return;
  }
  ctx.globalAlpha = ink.stroke;
  ctx.beginPath();
  for (let i = 1; i < points.length; i += 1) sweep(ctx, pen.tip, points[i - 1], points[i], width(points[i - 1]), width(points[i]));
  ctx.fill();
  // Ink runs on for a moment where the pen lands, turns and stops.
  ctx.globalAlpha = ink.pool;
  ctx.beginPath();
  for (let i = 1; i < points.length; i += 1) {
    const [p, q] = [points[i - 1], points[i]];
    if (Math.max(p.v, q.v) < 0.42) sweep(ctx, pen.tip, p, q, width(p) * 1.03, width(q) * 1.03);
  }
  ctx.fill();
}

/** Writes the letters of a layout; x, y is the start of the baseline. */
function write(ctx, layout, x, y, pen, ink, seed, only) {
  const next = seeded(seed);
  const wobble = (amount) => (next() - 0.5) * 2 * amount * pen.unsteady;
  const { size: cap } = layout;
  const [slope, wave, phase] = [wobble(0.004), 0.018 + next() * 0.02, next() * 6];
  let cursor = x;
  let supply = 0.5;
  layout.items.forEach((item, i) => {
    if (!item.form) {
      // The hand lifts, fresh ink runs into the tip.
      supply = Math.min(0.5, supply + 0.3);
      cursor += item.step * item.sx * cap;
      return;
    }
    const lean = pen.lean + wobble(0.045);
    const tall = (1 - (1 - item.sx) * 0.34) * (1 + wobble(0.045));
    const wide = item.sx * pen.wide * (1 + wobble(0.05));
    const turn = wobble(0.035);
    const lift = wobble(0.022) + Math.sin(i * 0.62 + phase) * wave + ((cursor - x) / cap) * slope;
    for (const [kind, raw] of item.form[1]) {
      const place = ([gx, gy]) => {
        const [u, v] = [gx * wide + (lean + turn) * gy, gy * tall - turn * gx + lift];
        return [cursor + u * cap, y - v * cap];
      };
      const moved = raw.map(([a, b]) => [a + wobble(0.02), b + wobble(0.02)]);
      const inner = kind === "l" ? moved.slice(1, -1).map(place) : [];
      const line = (kind === "s" ? curve(moved) : straight(moved, next)).map(place);
      const points = travel(line, Math.max(1.6, cap * 0.06), inner, cap * 0.34);
      const pressure = 1 + wobble(0.06);
      if (!only || only(i)) stroke(ctx, points, pen, ink, pen.r * cap * pressure, next, supply);
      supply = Math.max(0.24, supply - 0.022);
    }
    cursor += item.step * item.sx * cap;
  });
}

/* ---------- Ink on cloth ---------- */

/**
 * Turns the clean strokes into ink on a surface. `cloth`: 1 on tape, 0 on the case.
 * `used`: rubbed off towards the ends and edges of the tape. `finger`: [x, y] of a thumb.
 */
function settle(ctx, w, h, ink, { cloth, used, finger, seed, strip, faint }) {
  const image = ctx.getImageData(0, 0, w, h);
  const { data } = image;
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i += 1) a[i] = data[i * 4 + 3] / 255;
  const thumb = finger && smear(a, w, h, finger);
  const soft = blur(a, w, h, 1, 1);
  const wet = ink.bleed > 0.1 ? blur(a, w, h, 2, 1) : soft;
  const { fine, mid, low } = noise();
  const [ox, oy] = [(seed * 53) & 255, (seed * 97) & 255];
  const [R, G, B] = ink.rgb;
  for (let y = 0, o = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, o += 1) {
      const p = o * 4;
      const smudge = thumb ? thumb[o] : 0;
      if (wet[o] < 0.01 && !smudge) {
        data[p + 3] = 0;
        continue;
      }
      const f = fine[(((y + oy) & 255) << 8) | ((x + ox) & 255)];
      const m = mid[(((y + oy * 3) & 511) << 9) | ((x + ox * 5) & 511)];
      // Threads of the tape, 3 px apart, crossing.
      const thread = cloth * ((x + y) % 3 === 0 ? 0.5 : (x - y + 3000) % 6 === 0 ? 0.3 : -0.16);
      const shape = step(0.24, 0.66, soft[o] / (faint ? 0.4 : ink.stroke) + thread * 0.34 + (f - 0.5) * 0.2);
      const depth = faint
        ? 0.24 + 0.72 * step(0.34, 0.72, a[o] * 0.7 + soft[o] * 0.3)
        : ink.full + (a[o] - ink.stroke) * 1.7 + (1 - ink.full) * 0.45;
      let alpha = shape * Math.min(1, depth) * (1 - cloth * 0.1 * (thread > 0.2 ? f : 0)) * (0.93 + 0.07 * m);
      if (used) {
        const l = low[(((y + oy) & 255) << 8) | ((x + ox) & 255)];
        const ends = strip ? Math.max(0, 1 - (x - strip.x) / 46, 1 - (strip.x + strip.w - x) / 60) : 0;
        const edges = strip ? Math.max(0, 1 - (y - strip.y) / 15, 1 - (strip.y + strip.h - y) / 15) : 0;
        const lost = used * (0.02 + 0.16 * step(0.6, 1, l) + 0.3 * Math.min(1, ends) + 0.26 * Math.min(1, edges));
        alpha *= 1 - 0.72 * step(1 - lost - 0.16, 1 - lost + 0.12, m * 0.5 + f * 0.5);
      }
      alpha = Math.max(alpha, wet[o] * ink.bleed * (0.6 + thread + f * 0.5));
      if (smudge) alpha = Math.max(alpha, smudge * (0.8 + 0.4 * f));
      const thin = ink.bleed > 0.1 ? (1 - alpha) * 32 : 0;
      data[p] = R + thin * 0.7;
      data[p + 1] = G + thin * 0.4;
      data[p + 2] = B + thin;
      data[p + 3] = Math.min(1, alpha) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** A thumb on wet ink: drags it to the right and leaves the lines of the skin. */
function smear(a, w, h, [fx, fy]) {
  const out = new Float32Array(a.length);
  const [rx, ry, drag] = [15, 20, 30];
  for (let y = Math.max(0, fy - ry); y < Math.min(h, fy + ry); y += 1) {
    for (let x = Math.max(0, fx - rx); x < Math.min(w, fx + rx + drag); x += 1) {
      const far = Math.min(drag, Math.max(0, x - fx));
      const [u, v] = [(x - fx - far) / rx, (y - fy) / ry];
      const inside = 1 - step(0.6, 1, u * u + v * v);
      if (!inside) continue;
      let pulled = 0;
      for (let k = 2; k <= 26; k += 3) {
        const j = Math.round(y + k * 0.1) * w + x - k;
        if (x >= k && a[j]) pulled += a[j];
      }
      // Ridges of the thumb: rings around a point below the middle.
      const [rx1, ry1] = [x - fx - drag * 0.8, y - fy - 8];
      const rings = 0.5 + 0.5 * Math.sin(Math.hypot(rx1 * 1.25, ry1 * 0.72 + Math.abs(rx1) * 0.35) * 1.8 + Math.sin(rx1 * 0.3) * 0.9);
      const print = step(drag * 0.45, drag, x - fx) * rings;
      out[y * w + x] = inside * (Math.min(1, pulled / 4) * 0.34 * (1 - far / drag * 0.5) + print * 0.22);
    }
  }
  return out;
}

const MARGIN = 14;

/**
 * Writes one text and returns { canvas, x, y } to be laid on the picture.
 * `twice`: the second to last word was gone over again.
 */
export function writeText({ layout, x, y, pen, ink, seed, cloth = 1, used = 0, twice = false, finger = false, strip }) {
  const { size: cap } = layout;
  const [left, top] = [Math.floor(x - MARGIN), Math.floor(y - cap * 1.42 - 4)];
  const [canvas, ctx] = sheet(layout.ink + cap + 2 * MARGIN + 36, cap * 1.9 + 8);
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  write(ctx, layout, x - left, y - top, pen, ink, seed);
  if (twice) {
    const words = [];
    layout.items.forEach((item, i) => {
      if (!item.form) return;
      if (i === 0 || !layout.items[i - 1].form) words.push([i, i]);
      words[words.length - 1][1] = i;
    });
    const [from, to] = words[Math.max(0, words.length - 2)] ?? [0, -1];
    write(ctx, layout, x - left + cap * 0.045, y - top - cap * 0.03, pen, ink, seed + 5, (i) => i >= from && i <= to);
  }
  let thumb;
  if (finger) {
    const letters = layout.items.reduce((n, item) => n + (item.form ? 1 : 0), 0);
    if (letters > 1) thumb = [Math.round(x - left + layout.ink - cap * 0.5), Math.round(y - top - cap * 0.42)];
  }
  settle(ctx, canvas.width, canvas.height, ink, {
    cloth,
    used,
    finger: thumb,
    faint: Boolean(pen.hairs),
    seed,
    strip: strip && { x: strip.x - left, y: strip.y - top, w: strip.w, h: strip.h },
  });
  return { canvas, x: left, y: top };
}

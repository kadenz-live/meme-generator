/**
 * The title: spray paint through a cut stencil, then years of use.
 * The wear belongs to the case, not to the letters: it is built once per degree of wear
 * and stays where it is while somebody types.
 */
import { blur, noise, seeded, sheet, step } from "./noise.js";

const PAINT = [232, 229, 218];
const BOX = { x: 138, y: 142, w: 820, h: 284 };

/** Degrees of wear. `flakes`: share of paint lost where it is rubbed most. */
const WEAR = {
  shows: { flakes: 0.05, specks: 0.012, slides: 5, strap: 0, tape: 0, photo: 0.5, cover: 0.1, pores: 0.3 },
  summers: { flakes: 0.17, specks: 0.026, slides: 15, strap: 0.36, tape: 0, photo: 0.85, cover: 0.17, pores: 0.36 },
  years: { flakes: 0.36, specks: 0.055, slides: 30, strap: 0.56, tape: 0.6, photo: 1.1, cover: 0.24, pores: 0.32 },
};

const font = (size) => `700 ${size}px Antonio, sans-serif`;

/* ---------- Bridges ---------- */

/**
 * How the loose middle of a letter is held: [direction, how far along the hole].
 * The letters are narrow: a bridge from top to bottom would turn a D into "I)" and
 * take the whole bar out of an A. So stems are bridged from the side, and only
 * round letters from above and below.
 */
const SIDE = [["left", 0.5]];
const HOLD = {
  A: [["left", 0.7]], B: SIDE, D: [["left", 0.2], ["left", 0.8]], P: SIDE, R: SIDE,
  4: [["right", 0.6]], 6: [["down", 0.5]], 9: SIDE, "&": SIDE, "%": [["up", 0.5]], "#": SIDE, "@": SIDE,
};
const ROUND = [["up", 0.5], ["down", 0.5]];
const WAYS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const CELL = 100;
const glyphs = new Map();

/** Areas of a letter that would fall out of the stencil: background with no way out. */
export function counters(alpha, w, h) {
  const seen = new Uint8Array(w * h);
  const flood = (start) => {
    const stack = [start];
    const box = { x0: w, x1: 0, y0: h, y1: 0, n: 0 };
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      const [x, y] = [i % w, (i / w) | 0];
      box.n += 1;
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) {
        if (ok && !seen[j] && alpha[j] < 110) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    return box;
  };
  flood(0);
  const found = [];
  for (let i = 0; i < alpha.length; i += 1) if (!seen[i] && alpha[i] < 110) found.push(flood(i));
  return found.filter((box) => box.n > 6).sort((a, b) => a.y0 - b.y0);
}

export function rasterGlyph(c, cuts = []) {
  const [canvas, ctx] = sheet(CELL * 1.4, CELL * 1.7);
  ctx.font = font(CELL);
  ctx.fillText(c, 20, 130);
  ctx.globalCompositeOperation = "destination-out";
  for (const [x, y, w, h] of cuts) ctx.fillRect(20 + x * CELL, 130 + y * CELL, w * CELL, h * CELL);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const alpha = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = data[i * 4 + 3];
  return { alpha, w: canvas.width, h: canvas.height };
}

/** Bridges [x, y, w, h] of a letter in em, y from the baseline. Found on the letter itself. */
export function bridges(c) {
  if (glyphs.has(c)) return glyphs.get(c);
  const { alpha, w, h } = rasterGlyph(c);
  const holes = counters(alpha, w, h);
  const base = c.normalize("NFD")[0];
  const width = 6.2;
  const cuts = [];
  holes.forEach((hole, index) => {
    // An 8 keeps both sides, otherwise it is taken for a 6 or a 9.
    const ways = base === "8" ? [[index ? "down" : "up", 0.5]] : (HOLD[base] ?? ROUND);
    for (const [way, part] of ways) {
      const [dx, dy] = WAYS[way];
      let x = Math.round(hole.x0 + (hole.x1 - hole.x0) * (dy ? part : 0.5));
      let y = Math.round(hole.y0 + (hole.y1 - hole.y0) * (dx ? part : 0.5));
      const [fx, fy] = [x, y];
      const inside = () => x > 1 && x < w - 2 && y > 1 && y < h - 2;
      while (inside() && alpha[y * w + x] < 110) [x, y] = [x + dx, y + dy];
      while (inside() && alpha[y * w + x] >= 60) [x, y] = [x + dx, y + dy];
      // A slanted leg needs a little more than its width at this height.
      [x, y] = [x + dx * 3, y + dy * 3];
      const box = dx
        ? [Math.min(fx, x), fy - width / 2, Math.abs(x - fx), width]
        : [fx - width / 2, Math.min(fy, y), width, Math.abs(y - fy)];
      cuts.push([(box[0] - 20) / CELL, (box[1] - 130) / CELL, box[2] / CELL, box[3] / CELL]);
    }
  });
  glyphs.set(c, cuts);
  return cuts;
}

/* ---------- Layout ---------- */

/** Dots or accents above a capital. */
const marked = (line) => /\p{M}/u.test(line.normalize("NFD"));
const LEFT = 165;
const WIDTH = 760;

/** Up to two lines, as large as the case allows. */
export function titleLayout(ctx, title) {
  const words = title.normalize("NFC").toLocaleUpperCase("de").split(/\s+/).filter(Boolean);
  for (let size = 102; ; size -= 2) {
    ctx.font = font(size);
    const measure = (line) => Array.from(line).reduce((sum, c) => sum + ctx.measureText(c).width, 0);
    const lines = [];
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && measure(joined) <= WIDTH) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    if ((lines.length <= 2 && lines.every((line) => measure(line) <= WIDTH)) || size <= 24) {
      // Dots on the second line need air, otherwise they sit in the first.
      const marks = lines[1] && marked(lines[1]);
      const lead = Math.min(100, size) * (marks ? 1.19 : 1);
      const first = marks ? 270 - Math.min(10, lead - size) : 270;
      return { size, lines: lines.slice(0, 2), baselines: [first, first + lead] };
    }
  }
}

/* ---------- Wear, once per degree and picture size ---------- */

const wears = new Map();

function wearMap(wear, size, photo, shift) {
  const key = `${wear} ${size} ${Boolean(photo)}`;
  if (wears.has(key)) return wears.get(key);
  const set = WEAR[wear];
  const { x: bx, y: by, w, h } = BOX;
  const { fine, mid, low } = noise();
  const [canvas, ctx] = sheet(w, h);

  // The photo tells how the light falls and where the case is already scratched.
  const light = new Float32Array(w * h).fill(1);
  const scratch = new Float32Array(w * h);
  const grain = new Float32Array(w * h);
  if (photo) {
    ctx.drawImage(photo, bx, by + shift, w, h, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const lum = new Float32Array(w * h);
    for (let i = 0; i < lum.length; i += 1) lum[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.6 + data[i * 4 + 2] * 0.1;
    const wide = blur(lum, w, h, 34);
    const near = blur(lum, w, h, 4, 1);
    for (let i = 0; i < lum.length; i += 1) {
      light[i] = Math.min(1.03, Math.max(0.83, 0.83 + (wide[i] - 34) * 0.0065));
      scratch[i] = step(9, 34, lum[i] - near[i]);
      grain[i] = Math.max(-1, Math.min(1, (lum[i] - near[i]) / 14));
    }
  }

  // Scratches from stacking: cases are pushed along the long side, so most run that way.
  const next = seeded(311);
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  for (let g = 0; g < set.slides; g += 1) {
    const along = next() < 0.74;
    const angle = (along ? Math.PI / 2 : 0) + (next() - 0.5) * (along ? 0.5 : 0.22) + (along ? 0.2 : -0.06);
    const [gx, gy] = [next() * w, next() * h];
    const count = 2 + Math.floor(next() * 7);
    const bend = (next() - 0.5) * 26;
    let off = 0;
    for (let i = 0; i < count; i += 1) {
      off += 2 + next() * 8;
      const length = (50 + next() * 170) * (along ? 0.8 : 1.5);
      const start = (next() - 0.5) * 50;
      const at = (t, side) => [
        gx + Math.cos(angle) * (start + t * length) - Math.sin(angle) * (off + side),
        gy + Math.sin(angle) * (start + t * length) + Math.cos(angle) * (off + side),
      ];
      const thick = 0.5 + next() ** 3 * 2.6;
      ctx.globalAlpha = 0.45 + next() * 0.55;
      // Deepest in the middle, running out at both ends.
      for (const [from, to, part] of [[0, 1, 0.45], [0.16, 0.8, 0.75], [0.32, 0.62, 1]]) {
        ctx.lineWidth = thick * part;
        ctx.beginPath();
        ctx.moveTo(...at(from, 0));
        ctx.quadraticCurveTo(...at((from + to) / 2, bend * (to - from)), ...at(to, 0));
        ctx.stroke();
      }
    }
  }
  const { data } = ctx.getImageData(0, 0, w, h);

  // Drops of paint that fly past the plate. They show only where somebody sprays.
  const drops = new Float32Array(w * h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 5200; i += 1) {
    ctx.globalAlpha = 0.35 + next() * 0.65;
    ctx.beginPath();
    ctx.arc(next() * w, next() * h, 0.35 + next() ** 4 * 1.5, 0, 2 * Math.PI);
    ctx.fill();
  }
  const sprayed = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < drops.length; i += 1) drops[i] = sprayed[i * 4] / 255;

  // An old label was pulled off here; it took paint along and left its glue.
  const strip = { x: 520, y: 92, w: 236, h: 50, a: -0.05 };
  const [ca, sa] = [Math.cos(strip.a), Math.sin(strip.a)];
  const lossMap = new Float32Array(w * h);
  const glue = new Float32Array(w * h);
  for (let y = 0, o = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, o += 1) {
      const f = fine[((y & 255) << 8) | (x & 255)];
      // Drawn out along the way the cases are pushed, with a slight slant.
      const m = mid[((((y * 5 + x) >> 4) & 511) << 9) | ((x + (y >> 3)) & 511)];
      const l = low[(((y >> 1) & 255) << 8) | ((x >> 1) & 255)];
      // Rubbed in places, more towards the corners of the case, hardly in between.
      const rim = Math.max(0, 1 - x / 150) * 0.32 + Math.max(0, 1 - (w - x) / 170) * 0.34 + Math.max(0, 1 - y / 80) * 0.16;
      const place = Math.min(1, step(0.48, 0.97, l) + rim * 0.9);
      const lost = set.flakes * (0.02 + 1.05 * place);
      let v = step(1 - lost - 0.1, 1 - lost + 0.07, m * 0.84 + f * 0.16);
      if (f > 1 - set.specks * (0.08 + 1.5 * place)) v = Math.max(v, 0.85);
      if (set.strap) {
        // The ratchet strap runs over the lid and works up and down while driving.
        const d = Math.abs(x - 452 - y * 0.03);
        const s = mid[(((y >> 4) & 511) << 9) | ((x * 3) & 511)] * 0.7 + m * 0.3;
        const amount = set.strap * (1 - step(20, 30, d));
        if (amount) v = Math.max(v, step(1 - amount - 0.12, 1 - amount + 0.12, s) * 0.92);
      }
      if (set.tape) {
        const u = (x - strip.x) * ca + (y - strip.y) * sa;
        const t = -(x - strip.x) * sa + (y - strip.y) * ca;
        const torn = (mid[((y & 511) << 9) | 77] - 0.5) * 12;
        if (u > torn && u < strip.w + torn && t > 0 && t < strip.h) {
          const patch = mid[(((y + 90) & 511) << 9) | ((x + 200) & 511)] * 0.75 + l * 0.25;
          v = Math.max(v, step(1 - set.tape - 0.05, 1 - set.tape + 0.05, patch));
          glue[o] = (f > 0.52 ? 0.3 : 0.1) * (0.4 + m * 0.8);
        }
      }
      v = Math.max(v, data[o * 4] / 255, scratch[o] * set.photo);
      lossMap[o] = Math.min(1, v);
    }
  }
  const result = { loss: lossMap, light, glue, grain, drops };
  wears.set(key, result);
  return result;
}

/* ---------- Drawing ---------- */

/** Sprays the title and returns a canvas to be laid on the case at [x, y]. */
export function sprayTitle(title, wear, format, photo, shift) {
  const set = WEAR[wear];
  const { x: bx, y: by, w, h } = BOX;
  const [canvas, ctx] = sheet(w, h);
  if (!title.trim()) return { canvas, x: bx, y: by + shift };
  const { size, lines, baselines } = titleLayout(ctx, title);
  ctx.font = font(size);
  ctx.fillStyle = "#fff";
  let drip;
  lines.forEach((line, row) => {
    // One plate per line, laid on by eye.
    ctx.setTransform(1, row ? 0.004 : -0.004, 0, 1, LEFT - bx, baselines[row] - by + (row ? -1 : 1.5));
    let cursor = 0;
    Array.from(line).forEach((c, i) => {
      ctx.fillText(c, cursor, 0);
      ctx.globalCompositeOperation = "destination-out";
      for (const [x, y, cw, ch] of bridges(c)) {
        ctx.fillRect(cursor + x * size, y * size, cw * size, ch * size);
      }
      ctx.globalCompositeOperation = "source-over";
      const advance = ctx.measureText(c).width;
      // One run of paint in the whole title, under a letter that stands on a full stem.
      if (!drip && row === lines.length - 1 && i > 0 && "EFHIKLMNPRT".includes(c)) {
        const stem = c === "T" ? advance / 2 : size * 0.135;
        drip = [cursor + stem, size];
      }
      cursor += advance;
    });
    if (drip && row === lines.length - 1) {
      const [dx, s] = drip;
      ctx.beginPath();
      ctx.moveTo(dx - s * 0.05, -2);
      ctx.quadraticCurveTo(dx - s * 0.027, s * 0.03, dx - s * 0.024, s * 0.15);
      ctx.arc(dx, s * 0.16, s * 0.034, Math.PI, 0, true);
      ctx.lineTo(dx + s * 0.024, s * 0.15);
      ctx.quadraticCurveTo(dx + s * 0.027, s * 0.03, dx + s * 0.05, -2);
      ctx.fill();
    }
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const image = ctx.getImageData(0, 0, w, h);
  const { data } = image;
  const mask = new Float32Array(w * h);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4 + 3] / 255;
  const soft = blur(mask, w, h, 1);
  // Spray mist is soft anyway: half the resolution is enough and four times as fast.
  const [mw, mh] = [w >> 1, h >> 1];
  const half = new Float32Array(mw * mh);
  for (let y = 0, o = 0; y < mh; y += 1) for (let x = 0; x < mw; x += 1, o += 1) half[o] = (mask[y * 2 * w + x * 2] + mask[(y * 2 + 1) * w + x * 2 + 1]) / 2;
  const mist = blur(half, mw, mh, 5);
  const { loss, light, glue, grain, drops } = wearMap(wear, format, photo, shift);
  const { fine, mid, low } = noise();
  const [body, shades, alphas] = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
  for (let y = 0, o = 0; y < h; y += 1) {
    // The can passes from side to side; between two passes there is a little less paint.
    const pass = 0.5 + 0.5 * Math.cos((y - 34) * 0.128);
    for (let x = 0; x < w; x += 1, o += 1) {
      const near = mist[(y >> 1) * mw + (x >> 1)];
      if (near < 0.004) continue;
      const f = fine[((y & 255) << 8) | (x & 255)];
      const m = mid[(((y + 300) & 511) << 9) | ((x + 120) & 511)];
      const l = low[((y & 255) << 8) | ((x >> 1) & 255)];
      const core = step(0.2, 0.74, soft[o] + (f - 0.5) * 0.16);
      // Paint piles up against the edge of the stencil, most in the narrow bridges.
      const ridge = core * step(0.98, 0.6, soft[o]);
      const cover = 1 - set.cover * (0.55 * (1 - pass) + 0.75 * l * m + 0.2 * f);
      const w0 = loss[o];
      // The plate slipped a little before the second coat.
      const slip = x > 4 && y > 2 ? soft[o - 4 - 2 * w] : 0;
      // Overspray: a haze close to the edge, single drops further out, both let under the plate.
      const dust = near * (0.12 + 0.12 * near) + drops[o] * step(0.02, 0.4, near) * 0.62 + slip * 0.11;
      const paint = core * cover * (1 - w0 * (ridge > 0.5 ? 0.86 : 1));
      const alpha = Math.max(paint, dust * (1 - core) * (1 - w0 * 0.8), core * w0 * set.pores * (0.6 + 0.8 * f));
      // How thick the paint lies: more at the rim, less where it is rubbed, never quite even.
      body[o] = paint * (0.86 + 0.14 * ridge + 0.1 * f);
      // Rubbed paint is dirty paint; the thick rim keeps its colour. The skin of the lid shows in it.
      shades[o] = light[o] * (0.91 + 0.07 * m + 0.05 * ridge + 0.05 * grain[o] + 0.03 * f) * (1 - 0.5 * w0 * (1 - w0));
      alphas[o] = alpha;
    }
  }
  for (let y = 0, o = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, o += 1) {
      const p = o * 4;
      const inside = x > 1 && y > 1;
      // The light comes from the upper left: rising paint catches it, falling paint loses it.
      const rise = inside ? body[o] - body[o - w - 1] : 0;
      const slope = inside ? body[o] - body[o - 2 * w - 2] : 0;
      const alpha = alphas[o];
      const shade = shades[o] * (1 + (rise > 0 ? 0.1 : 0.2) * rise);
      // The thin shadow the layer throws on the lid, down to the right.
      const shadow = Math.max(0, -slope) * 0.5 * (1 - alpha);
      const g = glue[o] * (1 - alpha * 0.55);
      const cover = alpha + (g + shadow * (1 - g)) * (1 - alpha);
      if (cover < 0.004) {
        data[p + 3] = 0;
        continue;
      }
      const under = g * (1 - alpha);
      data[p] = Math.min(255, (PAINT[0] * shade * alpha + 122 * under) / cover);
      data[p + 1] = Math.min(255, (PAINT[1] * shade * alpha + 112 * under) / cover);
      data[p + 2] = Math.min(255, (PAINT[2] * shade * alpha + 92 * under) / cover);
      data[p + 3] = cover * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, x: bx, y: by + shift };
}

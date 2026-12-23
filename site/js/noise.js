/** Shared helpers: seeded numbers, tiled noise, blur. Everything is deterministic. */
export function seeded(seed) {
  let state = (seed % 2147483646) + 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/**
 * Periodic noise tile (n is a power of two), levelled so that every value from 0
 * to 1 is equally frequent: "value > 0.9" always means a tenth of the area.
 */
export function noiseTile(n, octaves, seed) {
  const out = new Float32Array(n * n);
  const next = seeded(seed);
  let weight = 1;
  for (const cells of octaves) {
    const grid = Float32Array.from({ length: cells * cells }, next);
    const [i0, i1, f] = [new Int32Array(n), new Int32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i += 1) {
      const u = (i * cells) / n;
      i0[i] = u | 0;
      i1[i] = (i0[i] + 1) % cells;
      const t = u - i0[i];
      f[i] = t * t * (3 - 2 * t);
    }
    for (let y = 0, o = 0; y < n; y += 1) {
      const [a, b, fy] = [i0[y] * cells, i1[y] * cells, f[y]];
      for (let x = 0; x < n; x += 1, o += 1) {
        const [p, q, fx] = [i0[x], i1[x], f[x]];
        const top = grid[a + p] + (grid[a + q] - grid[a + p]) * fx;
        const low = grid[b + p] + (grid[b + q] - grid[b + p]) * fx;
        out[o] += (top + (low - top) * fy) * weight;
      }
    }
    weight *= 0.62;
  }
  let [min, max] = [Infinity, -Infinity];
  for (const v of out) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const bins = new Float32Array(2049);
  const scale = 2047 / (max - min);
  for (const v of out) bins[((v - min) * scale + 1) | 0] += 1;
  for (let i = 1; i < bins.length; i += 1) bins[i] += bins[i - 1];
  for (let i = 0; i < out.length; i += 1) out[i] = bins[((out[i] - min) * scale + 1) | 0] / out.length;
  return out;
}

let tiles;
export function noise() {
  tiles ??= {
    fine: noiseTile(256, [64, 128, 256], 5), // specks, 1 to 4 px
    mid: noiseTile(512, [28, 56, 112, 224], 9), // flakes
    low: noiseTile(256, [3, 7, 14], 3), // where it gets rubbed at all
  };
  return tiles;
}

/** Box blur, twice, on one channel. */
export function blur(src, w, h, r, passes = 2) {
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < passes; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      const o = y * w;
      let sum = 0;
      for (let x = 0; x < r; x += 1) sum += a[o + x];
      for (let x = 0; x < w; x += 1) {
        if (x + r < w) sum += a[o + x + r];
        if (x - r - 1 >= 0) sum -= a[o + x - r - 1];
        b[o + x] = sum * k;
      }
    }
    const sums = new Float32Array(w);
    for (let y = 0; y < r; y += 1) for (let x = 0; x < w; x += 1) sums[x] += b[y * w + x];
    for (let y = 0; y < h; y += 1) {
      const [o, add, sub] = [y * w, (y + r) * w, (y - r - 1) * w];
      for (let x = 0; x < w; x += 1) {
        if (y + r < h) sums[x] += b[add + x];
        if (y - r - 1 >= 0) sums[x] -= b[sub + x];
        a[o + x] = sums[x] * k;
      }
    }
  }
  return a;
}

export const step = (a, b, v) => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** Canvas that stays in main memory, because its pixels are read back. */
export function sheet(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return [canvas, canvas.getContext("2d", { willReadFrequently: true })];
}

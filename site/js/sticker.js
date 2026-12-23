/** A vinyl sticker: printed dark, cut with a light border, stuck on by hand and carried around since. */
import { seeded, sheet } from "./noise.js";

const VINYL = "#1c1c1c";
const BORDER = "#dedacd";
/** Scratches and nibbled spots on the edge per degree of wear. */
const WEAR = { shows: [3, 4], summers: [9, 14], years: [20, 34] };
/** Twice the size it is needed in, because it is turned afterwards. */
const FINE = 2;

function outline(ctx, w, h, inset, radius, fold) {
  const [l, t, r, b] = [inset, inset, w - inset, h - inset];
  ctx.beginPath();
  ctx.moveTo(l + radius, t);
  ctx.lineTo(r - radius, t);
  ctx.quadraticCurveTo(r, t, r, t + radius);
  // The lower right corner has come off and stands up.
  ctx.lineTo(r, b - fold);
  ctx.lineTo(r - fold, b);
  ctx.lineTo(l + radius, b);
  ctx.quadraticCurveTo(l, b, l, b - radius);
  ctx.lineTo(l, t + radius);
  ctx.quadraticCurveTo(l, t, l + radius, t);
  ctx.closePath();
}

/** Makes the sticker lying straight; `print` draws the logo on it. */
export function makeSticker(w, h, wear, print) {
  const [canvas, ctx] = sheet(w * FINE, h * FINE);
  const fold = h * (wear === "years" ? 0.25 : 0.19);
  ctx.scale(FINE, FINE);
  outline(ctx, w, h, 0.5, 9, fold);
  ctx.fillStyle = BORDER;
  ctx.fill();
  outline(ctx, w, h, 4.5, 6, fold);
  ctx.fillStyle = VINYL;
  ctx.fill();
  print(ctx);

  // Everything from here on stays on the sticker.
  ctx.globalCompositeOperation = "source-atop";
  const [scratches, spots] = WEAR[wear];
  const next = seeded(907);
  ctx.lineCap = "round";
  for (let i = 0; i < scratches; i += 1) {
    const [x, y] = [next() * w, next() * h];
    const angle = 1.2 + next() * 0.7;
    const length = 14 + next() * 46;
    ctx.strokeStyle = next() < 0.4 ? "rgba(20,20,20,0.5)" : "rgba(222,218,205,0.42)";
    ctx.lineWidth = 0.3 + next() * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(angle) * length * 0.5 + 2, y + Math.sin(angle) * length * 0.5, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  // Light from the upper left on glossy foil.
  const sheen = ctx.createLinearGradient(0, 0, w * 0.62, h * 1.9);
  for (const [at, light] of [[0, 0.13], [0.3, 0.05], [0.42, 0.13], [0.52, 0.03], [1, 0]]) sheen.addColorStop(at, `rgba(255,250,238,${light})`);
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  const dusk = ctx.createLinearGradient(0, 0, w, h);
  dusk.addColorStop(0.3, "rgba(12,10,8,0)");
  dusk.addColorStop(1, "rgba(12,10,8,0.2)");
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, w, h);

  // The cut edge: it catches the light above and lies in the shade below.
  for (const [shift, color] of [[0.5, "rgba(255,255,255,0.55)"], [-0.5, "rgba(0,0,0,0.5)"]]) {
    ctx.save();
    ctx.translate(shift, shift);
    outline(ctx, w, h, 0, 9, fold);
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // Edges get nibbled first; the print is never touched.
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < spots; i += 1) {
    const along = next();
    const side = next() * (w + h);
    const [x, y] = side < w ? [along * w, next() < 0.5 ? 0 : h] : [next() < 0.5 ? 0 : w, along * h];
    ctx.beginPath();
    ctx.arc(x, y, 0.5 + next() * 2.1, 0, 2 * Math.PI);
    ctx.fill();
  }

  // The corner itself, folded over: the back of the foil is paler.
  ctx.globalCompositeOperation = "source-over";
  const back = ctx.createLinearGradient(w - fold, h - fold, w - fold / 2, h - fold / 2);
  back.addColorStop(0, "#f0ece0");
  back.addColorStop(0.55, "#bdb8ab");
  back.addColorStop(1, "#77736a");
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 5;
  ctx.shadowOffsetX = -2;
  ctx.shadowOffsetY = -1;
  ctx.fillStyle = back;
  ctx.beginPath();
  ctx.moveTo(w, h - fold);
  ctx.lineTo(w - fold, h);
  ctx.quadraticCurveTo(w - fold * 0.93, h - fold * 0.5, w - fold * 0.8, h - fold * 0.8);
  ctx.quadraticCurveTo(w - fold * 0.5, h - fold * 0.93, w, h - fold);
  ctx.fill();
  ctx.restore();
  return { canvas, fold };
}

/** Sticks it on, turned around its middle. */
export function stickOn(ctx, { canvas, fold }, { x, y, w, h, angle }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Under the loose corner the shadow is wider and softer.
  ctx.shadowColor = "rgba(0,0,0,0.75)";
  ctx.shadowBlur = 9;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.moveTo(w / 2 - 1, h / 2 - fold * 1.8);
  ctx.lineTo(w / 2 - 1, h / 2 - fold * 0.5);
  ctx.lineTo(w / 2 - fold * 0.5, h / 2 - 1);
  ctx.lineTo(w / 2 - fold * 1.8, h / 2 - 1);
  ctx.fill();
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 1.5;
  ctx.shadowOffsetY = 2.5;
  ctx.drawImage(canvas, -w / 2, -h / 2, w, h);
  ctx.restore();
}

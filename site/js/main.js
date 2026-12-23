import { pickLanguage, translate } from "./i18n.js";
import { CAMPAIGN, ROWS, SIZES, clampValue, loadFonts, loadLayers, renderRack } from "./rack.js";

const $ = (selector) => document.querySelector(selector);
const canvas = $("#picture");
const ctx = canvas.getContext("2d");
const status = $("#status");

const fresh = () => ({ ...CAMPAIGN, labels: [...CAMPAIGN.labels], values: [...CAMPAIGN.values] });
let chart = fresh();
let size = "feed";
let language = pickLanguage(navigator.languages);
let layers;
// Made ahead of the click: phones only open the share sheet or the clipboard
// straight from the tap, not after a wait for the PNG. `pending` covers a tap
// that comes before the PNG of the latest change is finished.
let ready = null;
let pending = null;

const t = (key, values) => translate(language, key, values);

function buildRows() {
  const template = $("#row");
  for (let i = 0; i < ROWS; i += 1) {
    const row = template.content.cloneNode(true);
    const [label, value] = row.querySelectorAll("input");
    label.name = `label-${i}`;
    value.name = `value-${i}`;
    row.querySelectorAll("[data-i18n]").forEach((node) => (node.dataset.n = i + 1));
    label.addEventListener("input", () => {
      chart.labels[i] = label.value;
      draw();
    });
    value.addEventListener("focus", () => value.select());
    value.addEventListener("input", () => {
      chart.values[i] = clampValue(value.value);
      // An empty field stays empty while typing; anything out of range is corrected at once.
      if (value.value !== "" && value.value !== String(chart.values[i])) value.value = chart.values[i];
      draw();
    });
    value.addEventListener("blur", () => (value.value = chart.values[i]));
    $("#rows").append(row);
  }
}

function fill() {
  $("[name=title]").value = chart.title;
  $("[name=source]").value = chart.source;
  chart.labels.forEach((label, i) => ($(`[name=label-${i}]`).value = label));
  chart.values.forEach((value, i) => ($(`[name=value-${i}]`).value = value));
}

function describe() {
  const spoken = [chart.title, ...chart.labels.map((label, i) => `${label} ${chart.values[i]}`), chart.source].join(", ");
  canvas.setAttribute("aria-label", t("previewLabel", { text: spoken }));
}

function draw() {
  describe();
  ready = null;
  if (!layers) return;
  renderRack(ctx, size, chart, layers);
  const name = `kadenz-meme-${size}.png`;
  const next = new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type: "image/png" })) : reject(new Error("no blob"))), "image/png"),
  );
  pending = next;
  next.then(
    (file) => {
      if (next === pending) ready = file;
    },
    () => undefined,
  );
}

function setSize(next) {
  size = next;
  canvas.width = SIZES[size].width;
  canvas.height = SIZES[size].height;
  document.querySelectorAll("[data-size]").forEach((button) => button.setAttribute("aria-pressed", button.dataset.size === size));
  draw();
}

function setLanguage(next) {
  language = next;
  document.documentElement.lang = language;
  document.title = `${t("title")} | Kadenz`;
  $('meta[name="description"]').content = t("intro");
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    node.textContent = t(node.dataset.i18n, { n: node.dataset.n });
  });
  document.querySelectorAll("[data-i18n-label]").forEach((node) => node.setAttribute("aria-label", t(node.dataset.i18nLabel)));
  document.querySelectorAll("[data-language]").forEach((button) => button.setAttribute("aria-pressed", button.dataset.language === language));
  status.textContent = "";
  describe();
}

async function withPicture(action) {
  status.textContent = "";
  try {
    if (!pending) throw new Error("no picture yet");
    await action(ready ?? (await pending));
  } catch (error) {
    if (error.name === "AbortError") return;
    status.textContent = t("failed");
  }
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement("a"), { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

$("#download").addEventListener("click", () => withPicture(download));
$("#share").addEventListener("click", () => withPicture((file) => navigator.share({ files: [file] })));
$("#copy").addEventListener("click", () =>
  withPicture(async (file) => {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
    status.textContent = t("copied");
  }),
);
$("#share").hidden = !(
  typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([], "meme.png", { type: "image/png" })] })
);
$("#copy").hidden = !(typeof ClipboardItem !== "undefined" && navigator.clipboard?.write);

for (const name of ["title", "source"]) {
  $(`[name=${name}]`).addEventListener("input", (event) => {
    chart[name] = event.target.value;
    draw();
  });
}
$("#reset").addEventListener("click", () => {
  chart = fresh();
  fill();
  draw();
});
document.querySelectorAll("[data-size]").forEach((button) => button.addEventListener("click", () => setSize(button.dataset.size)));
document.querySelectorAll("[data-language]").forEach((button) => button.addEventListener("click", () => setLanguage(button.dataset.language)));

buildRows();
fill();
setLanguage(language);
$("#app").hidden = false;

const [loaded] = await Promise.all([loadLayers(), loadFonts().catch(() => undefined)]);
layers = loaded;
draw();
canvas.dataset.ready = "true";

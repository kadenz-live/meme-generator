import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.use({ locale: "de-DE" });

const long = "Veranstaltungstechnikerin ".repeat(3).trim();

/** Every test fails on a Content-Security-Policy violation or a script error. */
test.beforeEach(async ({ page }) => {
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  page.problems = problems;
});
test.afterEach(({ page }) => expect(page.problems).toEqual([]));

async function open(page) {
  await page.goto("./");
  await expect(page.locator("#picture[data-ready]")).toBeVisible();
}

/** Downloads the PNG and returns its bytes. */
async function download(page, name = "PNG laden") {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  const file = await pending;
  return { bytes: readFileSync(await file.path()), name: file.suggestedFilename() };
}

test("exports both formats at the right size", async ({ page }) => {
  await open(page);
  for (const [format, id, height] of [["Feed 4:5", "feed", 1350], ["Story 9:16", "story", 1920]]) {
    await page.getByRole("button", { name: format }).click();
    const { bytes, name } = await download(page);
    expect(name).toBe(`kadenz-meme-${id}.png`);
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, height]);
  }
});

test("asks no other host for anything and stores nothing", async ({ page, context, baseURL }) => {
  const foreign = [];
  context.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("blob:") && !url.startsWith("data:") && new URL(url).origin !== new URL(baseURL).origin) foreign.push(url);
  });
  await open(page);
  await page.getByLabel("Überschrift").fill("Größe ẞ Š");
  await page.getByLabel("Balken 4").fill("Kaffee");
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Story 9:16" }).click();
  await download(page, "Download PNG");
  await page.waitForLoadState("networkidle");
  expect(foreign).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test("keeps long text inside the case", async ({ page }) => {
  await open(page);
  /** The wooden floor left and right of the case; no text belongs there. */
  const margins = () =>
    page.evaluate(() => {
      const canvas = document.querySelector("#picture");
      const ctx = canvas.getContext("2d");
      return [[0, 80], [1040, 40]].map(([x, w]) => ctx.getImageData(x, 0, w, canvas.height).data.join());
    });
  for (const format of ["Feed 4:5", "Story 9:16"]) {
    await page.getByRole("button", { name: format }).click();
    await page.getByRole("button", { name: "Zurücksetzen" }).click();
    const before = await margins();
    await page.getByLabel("Überschrift").fill("Größenwahnsinnige Übungsraumbelegungsplanerinnen und Co");
    for (let i = 1; i <= 5; i += 1) {
      await page.getByLabel(`Balken ${i}`).fill(long.slice(0, 32));
      await page.getByLabel(`Wert ${i}`).fill("100");
    }
    await page.getByLabel("Quellenzeile").fill(long.slice(0, 48));
    expect(await margins()).toEqual(before);
  }
});

test("shows the case through the bridges of the stencil", async ({ page }) => {
  await open(page);
  /** Pixels in the middle of the first letter that differ from the bare case. */
  const column = () =>
    page.evaluate(() => [...document.querySelector("#picture").getContext("2d").getImageData(160, 170, 70, 110).data]);
  const title = page.getByLabel("Überschrift");
  await title.fill("");
  const bare = await column();
  await title.fill("O");
  const painted = await column();
  const untouched = (x) => Array.from({ length: 110 }, (_, y) => (y * 70 + x) * 4).every((i) => painted[i] === bare[i]);
  const free = Array.from({ length: 70 }, (_, x) => untouched(x));
  // Letter, gap, letter: at least one untouched column between two painted ones.
  expect(free.join("")).toMatch(/false(true)+false/);
});

test("shows the logo", async ({ page }) => {
  await open(page);
  const logo = page.getByRole("link", { name: "Kadenz", exact: true });
  await expect(logo).toHaveAttribute("href", /^https:\/\/kadenz\.live\//);
  expect(await logo.locator("img").evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
});

test("clamps typed values", async ({ page }) => {
  await open(page);
  const value = page.getByLabel("Wert 1");
  await value.fill("250");
  await expect(value).toHaveValue("100");
  await value.fill("");
  await value.blur();
  await expect(value).toHaveValue("0");
  await expect(page.getByRole("img", { name: /Kabel, das geht 0,/ })).toBeVisible();
});

test("follows the browser language and can be switched", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ locale: "en-GB", baseURL });
  const page = await context.newPage();
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meme generator");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Deutsch" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meme-Generator");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await context.close();
});

for (const width of [390, 320]) {
  test(`fits a ${width} px wide phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const { bytes } = await download(page);
    expect(bytes.readUInt32BE(16)).toBe(1080);
  });
}

test("works with the keyboard alone, with a visible focus", async ({ page }) => {
  await open(page);
  const tabTo = async (locator) => {
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press("Tab");
      if (await locator.evaluate((node) => node === document.activeElement)) {
        expect(await locator.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe("solid");
        return;
      }
    }
    throw new Error("not reachable by keyboard");
  };
  await tabTo(page.getByRole("button", { name: "PNG laden" }));
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  await pending;
  await tabTo(page.getByRole("button", { name: "Story 9:16" }));
  await page.keyboard.press("Space");
  await expect(page.locator("#picture")).toHaveAttribute("height", "1920");
  await tabTo(page.getByLabel("Balken 1"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Kaffee");
  await expect(page.getByRole("img", { name: /Kaffee 12/ })).toBeVisible();
});

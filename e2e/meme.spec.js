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

/** Waits until the picture shows the latest change. */
const settled = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** The whole picture, for comparing. */
async function look(page) {
  await settled(page);
  return page.evaluate(() => document.querySelector("#picture").toDataURL());
}

const pressed = (page, group) => page.getByRole("group", { name: group }).getByRole("button", { pressed: true });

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
  const margins = async () => {
    await settled(page);
    return page.evaluate(() => {
      const canvas = document.querySelector("#picture");
      const ctx = canvas.getContext("2d");
      return [[0, 80], [1040, 40]].map(([x, w]) => ctx.getImageData(x, 0, w, canvas.height).data.join());
    });
  };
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
  await page.getByRole("button", { name: "Ein paar Shows" }).click();
  /** Brightness of the columns around the first letter, along the upper bridge of an O. */
  const columns = async () => {
    await settled(page);
    return page.evaluate(() => {
      const { data } = document.querySelector("#picture").getContext("2d").getImageData(160, 186, 60, 8);
      return Array.from({ length: 60 }, (_, x) => Array.from({ length: 8 }, (_, y) => data[(y * 60 + x) * 4]).reduce((a, b) => a + b) / 8);
    });
  };
  const title = page.getByLabel("Überschrift");
  await title.fill("");
  const bare = await columns();
  await title.fill("O");
  const paint = (await columns()).map((value, x) => value - bare[x]);
  // Paint, bridge, paint. A little spray mist on the bridge is fine.
  const shape = paint.map((value) => (value > 90 ? "#" : value < 60 ? "." : "")).join("");
  expect(shape).toMatch(/#\.+#/);
});

test("holds every closed letter of the stencil", async ({ page }) => {
  await open(page);
  const loose = await page.evaluate(async () => {
    const { bridges, counters, rasterGlyph } = await import(new URL("js/stencil.js", location.href).href);
    const holes = (c, cuts) => {
      const { alpha, w, h } = rasterGlyph(c, cuts);
      return counters(alpha, w, h).length;
    };
    const all = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜẞ0123456789&%#@€?!ØÅÉ"];
    return { closed: all.filter((c) => holes(c) > 0).join(""), loose: all.filter((c) => holes(c, bridges(c)) > 0).join("") };
  });
  expect(loose.closed).toContain("ABDOPQR");
  expect(loose.loose).toBe("");
});

test("changes the picture with every choice and goes back on reset", async ({ page }) => {
  await open(page);
  const start = await look(page);
  const groups = {
    Abnutzung: ["Ein paar Shows", "Zwei Festivalsommer", "Zehn Jahre Tour"],
    Stift: ["Fein", "Dick", "Lackstift weiß"],
    Handschrift: ["Schnell", "Ordentlich", "Locker"],
    Gaffa: ["Weiß", "Schwarz"],
  };
  for (const [group, preset] of [["Abnutzung", "Zwei Festivalsommer"], ["Stift", "Fein"], ["Handschrift", "Schnell"], ["Gaffa", "Weiß"]]) {
    await expect(pressed(page, group)).toHaveText([preset]);
    const seen = new Set();
    for (const name of groups[group]) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(pressed(page, group)).toHaveText([name]);
      seen.add(await look(page));
    }
    expect(seen.size).toBe(groups[group].length);
    await page.getByRole("button", { name: "Zurücksetzen" }).click();
  }
  await page.getByRole("button", { name: "Zurücksetzen" }).click();
  for (const preset of ["Zwei Festivalsommer", "Fein", "Schnell", "Weiß"]) {
    await expect(page.getByRole("button", { name: preset, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  expect(await look(page)).toBe(start);
});

test("keeps the choice when language or format changes", async ({ page }) => {
  await open(page);
  for (const name of ["Zehn Jahre Tour", "Dick", "Locker", "Schwarz"]) await page.getByRole("button", { name, exact: true }).click();
  const before = await look(page);
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("button", { name: "Story 9:16" }).click();
  await expect(pressed(page, "Wear")).toHaveText(["Ten years on tour"]);
  await expect(pressed(page, "Pen")).toHaveText(["Fat"]);
  await expect(pressed(page, "Handwriting")).toHaveText(["Loose"]);
  await expect(pressed(page, "Gaffer tape")).toHaveText(["Black"]);
  await page.getByRole("button", { name: "Feed 4:5" }).click();
  expect(await look(page)).toBe(before);
});

test("never puts white paint on white tape", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Lackstift weiß" }).click();
  await expect(pressed(page, "Gaffa")).toHaveText(["Schwarz"]);
  await page.getByRole("button", { name: "Weiß", exact: true }).click();
  await expect(pressed(page, "Stift")).toHaveText(["Fein"]);
});

test("exports the latest change even when the tap comes at once", async ({ page }) => {
  await open(page);
  const old = await download(page);
  const pending = page.waitForEvent("download");
  await page.evaluate(() => {
    document.querySelector('[data-value="black"]').click();
    document.querySelector("#download").click();
  });
  const bytes = readFileSync(await (await pending).path());
  expect(bytes.equals(old.bytes)).toBe(false);
  expect(bytes.equals((await download(page)).bytes)).toBe(true);
});

test("draws once per frame, however much is typed", async ({ page }) => {
  await open(page);
  const [once, five] = await page.evaluate(async () => {
    const ctx = document.querySelector("#picture").getContext("2d");
    const field = document.querySelector("[name=title]");
    const drawImage = ctx.drawImage;
    let count = 0;
    ctx.drawImage = (...args) => {
      count += 1;
      drawImage.apply(ctx, args);
    };
    const type = async (texts) => {
      count = 0;
      for (const text of texts) {
        field.value = text;
        field.dispatchEvent(new Event("input"));
      }
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return count;
    };
    return [await type(["G"]), await type(["Ga", "Gaf", "Gaff", "Gaffa", "Gaffa!"])];
  });
  expect(once).toBeGreaterThan(0);
  expect(five).toBe(once);
});

test("still draws a picture when the photo layers are missing", async ({ page }) => {
  await page.route("**/*.webp", (route) => route.fulfill({ status: 200, contentType: "image/webp", body: "" }));
  await open(page);
  const colors = async () => {
    await settled(page);
    return page.evaluate(() => {
      const { data } = document.querySelector("#picture").getContext("2d").getImageData(0, 0, 1080, 1350);
      const seen = new Set();
      for (let i = 0; i < data.length; i += 400) seen.add(data.slice(i, i + 3).join());
      return seen.size;
    });
  };
  expect(await colors()).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Schwarz", exact: true }).click();
  expect(await colors()).toBeGreaterThan(20);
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
  for (const name of ["Zehn Jahre Tour", "Dick", "Ordentlich", "Schwarz"]) {
    const button = page.getByRole("button", { name, exact: true });
    await tabTo(button);
    await page.keyboard.press("Space");
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  await tabTo(page.getByLabel("Balken 1"));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Kaffee");
  await expect(page.getByRole("img", { name: /Kaffee 12/ })).toBeVisible();
});

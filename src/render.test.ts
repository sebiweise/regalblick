import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "./config.js";
import { renderCover, renderPlaceholder } from "./render.js";
import { coversDir, store } from "./store.js";

const { width, height } = config.display;

beforeAll(async () => {
  await store.load();
  await sharp({ create: { width: 600, height: 900, channels: 4, background: { r: 200, g: 60, b: 60, alpha: 0.5 } } })
    .png()
    .toFile(path.join(coversDir, "test.png"));
});

/** Format, das eips auf dem Kindle zuverlässig anzeigt: Displaygröße, ein Graustufen-Kanal, kein Alpha. */
async function expectKindlePng(png: Buffer) {
  const meta = await sharp(png).metadata();
  expect(meta.format).toBe("png");
  expect(meta.width).toBe(width);
  expect(meta.height).toBe(height);
  expect(meta.channels).toBe(1);
  expect(meta.hasAlpha).toBe(false);
}

describe("render", () => {
  it("erzeugt den Platzhalter im Kindle-Format", async () => {
    await expectKindlePng(await renderPlaceholder());
  });

  it("erzeugt ein Cover ohne Alpha-Kanal, auch bei transparentem Ausgangsbild", async () => {
    const cover = { id: "x", title: "Test", file: "test.png", addedAt: new Date().toISOString() };
    await expectKindlePng(await renderCover(cover, false));
  });

  it("blendet Titel und Autor ein, ohne das Format zu ändern", async () => {
    const cover = {
      id: "y",
      title: "Ein sehr langer Titel <mit> Sonderzeichen & mehr, der gekürzt werden muss",
      author: "Autorin",
      file: "test.png",
      addedAt: new Date().toISOString(),
    };
    await expectKindlePng(await renderCover(cover, true));
  });
});

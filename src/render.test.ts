import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "./config.js";
import { encodeBmp1, renderCover, renderPlaceholder, targetFor, thumbnail, wrapText, type RenderTarget } from "./render.js";
import { coversDir, store, type Cover } from "./store.js";

const { width, height } = config.display;

const cover: Cover = { id: "x", kind: "cover", title: "Test", file: "test.png", addedAt: new Date().toISOString() };
const captioned: Cover = {
  id: "y",
  kind: "cover",
  title: "Ein sehr langer Titel <mit> Sonderzeichen & mehr, der gekürzt werden muss",
  author: "Autorin",
  file: "test.png",
  addedAt: new Date().toISOString(),
};

beforeAll(async () => {
  await store.load();
  await sharp({ create: { width: 600, height: 900, channels: 4, background: { r: 200, g: 60, b: 60, alpha: 0.5 } } })
    .png()
    .toFile(path.join(coversDir, "test.png"));
  // Schwarz mit weißem Punkt: normalise() lässt den Kontrast stehen
  await sharp({ create: { width: 600, height: 900, channels: 3, background: "#000" } })
    .composite([{ input: { create: { width: 10, height: 10, channels: 3, background: "#fff" } }, top: 0, left: 0 }])
    .png()
    .toFile(path.join(coversDir, "black.png"));
});

/** Format, das eips auf dem Kindle zuverlässig anzeigt: Displaygröße, ein Graustufen-Kanal, kein Alpha. */
async function expectKindlePng(png: Buffer, w = width, h = height) {
  const meta = await sharp(png).metadata();
  expect(meta.format).toBe("png");
  expect(meta.width).toBe(w);
  expect(meta.height).toBe(h);
  expect(meta.channels).toBe(1);
  expect(meta.hasAlpha).toBe(false);
}

const target = (t: Partial<RenderTarget>): RenderTarget => ({ width, height, rotation: 0, format: "png", ...t });

describe("render", () => {
  it("erzeugt den Platzhalter im Kindle-Format", async () => {
    await expectKindlePng(await renderPlaceholder());
  });

  it("erzeugt ein Cover ohne Alpha-Kanal, auch bei transparentem Ausgangsbild", async () => {
    await expectKindlePng(await renderCover(cover, false));
  });

  it("blendet Titel und Autor ein, ohne das Format zu ändern", async () => {
    await expectKindlePng(await renderCover(captioned, true));
  });

  it.each([90, 180, 270] as const)("liefert bei Drehung um %i° weiter die native Displaygröße", async (rotation) => {
    await expectKindlePng(await renderCover(captioned, true, target({ rotation })));
    await expectKindlePng(await renderPlaceholder(target({ rotation })));
  });

  it("gestaltet bei 90° quer: das Cover steht nach dem Zurückdrehen aufrecht", async () => {
    const png = await renderCover({ ...cover, file: "black.png" }, false, target({ rotation: 90 }));
    // Zurückgedreht ist das Bild quer, das hochformatige Cover sitzt mittig mit weißem Rand links und rechts
    const { data, info } = await sharp(png).rotate(270).raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(height);
    expect(info.height).toBe(width);
    const at = (x: number) => data[(Math.floor(info.height / 2) * info.width + x) * info.channels];
    expect(at(2)).toBe(255); // linker Rand weiß
    expect(at(Math.floor(info.width / 2))).toBeLessThan(255); // Mitte: Cover
  });

  it("rendert andere Displaygrößen, auch quer", async () => {
    await expectKindlePng(await renderCover(cover, true, target({ width: 758, height: 1024 })), 758, 1024);
    await expectKindlePng(await renderCover(captioned, true, target({ width: 1024, height: 600 })), 1024, 600);
  });

  it("erzeugt ein 1-Bit-BMP in Displaygröße", async () => {
    const bmp = await renderCover(captioned, true, target({ width: 800, height: 480, format: "bmp" }));
    expect(bmp.toString("ascii", 0, 2)).toBe("BM");
    expect(bmp.readUInt32LE(2)).toBe(bmp.length);
    expect(bmp.readInt32LE(18)).toBe(800);
    expect(bmp.readInt32LE(22)).toBe(480);
    expect(bmp.readUInt16LE(28)).toBe(1);
    expect(bmp.length).toBe(62 + (800 / 8) * 480);
  });

  it("packt BMP-Zeilen auf 4 Byte und speichert unten zuerst", () => {
    // 3×2: oben schwarz, unten weiß
    const bmp = encodeBmp1(Buffer.from([0, 0, 0, 255, 255, 255]), 3, 2);
    expect(bmp.length).toBe(62 + 4 * 2);
    expect(bmp[62]).toBe(0b1110_0000); // erste gespeicherte Zeile = untere, weiß
    expect(bmp[66]).toBe(0); // obere Zeile schwarz
  });
});

describe("render: Inhaltsarten", () => {
  const quote: Cover = {
    id: "q",
    kind: "quote",
    title: "Die Verwandlung",
    author: "Franz Kafka",
    text: "Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte, fand er sich in seinem Bett zu einem ungeheueren Ungeziefer verwandelt. <&>",
    addedAt: new Date().toISOString(),
  };

  it.each([0, 90] as const)("rendert ein Zitat im Kindle-Format (Drehung %i°)", async (rotation) => {
    await expectKindlePng(await renderCover(quote, true, target({ rotation })));
  });

  it("rendert auch sehr lange Zitate und solche ohne Autor:in", async () => {
    await expectKindlePng(await renderCover({ ...quote, author: undefined, title: "", text: "Wort ".repeat(120) }, false));
    const bmp = await renderCover(quote, false, target({ width: 800, height: 480, format: "bmp" }));
    expect(bmp.readInt32LE(18)).toBe(800);
  });

  it("rendert „Gerade gelesen“ mit und ohne Fortschritt, auch gedreht", async () => {
    const book = await store.addCover({ kind: "cover", title: "Der Schwarm", author: "Frank Schätzing", file: "test.png" });
    const reading: Cover = { id: "r", kind: "reading", title: "", bookId: book.id, progress: 42, addedAt: new Date().toISOString() };
    await expectKindlePng(await renderCover(reading, false));
    await expectKindlePng(await renderCover({ ...reading, progress: undefined }, false, target({ rotation: 270 })));
    await expectKindlePng(await renderCover({ ...reading, bookId: "fehlt" }, false));
    const thumb = await sharp(await thumbnail(reading)).metadata();
    expect([thumb.width, thumb.height]).toEqual([240, 360]);
  });

  it("zeigt bei eigenen Bildern ohne Beschriftung keine leere Leiste", async () => {
    await expectKindlePng(await renderCover({ ...cover, kind: "image", title: "" }, true));
  });
});

describe("wrapText", () => {
  it("bricht an Wörtern, behält Absätze und teilt überlange Wörter", () => {
    expect(wrapText("eins zwei drei vier", 9)).toEqual(["eins zwei", "drei vier"]);
    expect(wrapText("oben\n\nunten", 20)).toEqual(["oben", "", "unten"]);
    expect(wrapText("Donaudampfschifffahrt", 8)).toEqual(["Donauda-", "mpfschi-", "fffahrt"]);
  });
});

describe("targetFor", () => {
  it("nutzt die Drehung des Geräts, solange keine feste eingestellt ist", () => {
    const d = { id: "a", name: "a", groupId: "standard", rotation: "device" as const, reportedRotation: 180 as const };
    expect(targetFor(d, "png").rotation).toBe(180);
    expect(targetFor(d, "png", { rotation: 90 }).rotation).toBe(90);
    expect(targetFor({ ...d, rotation: 270 }, "png", { rotation: 90 }).rotation).toBe(270);
    expect(targetFor(undefined, "bmp")).toMatchObject({ width, height, format: "bmp" });
  });
});
